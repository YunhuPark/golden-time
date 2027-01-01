import { Hospital, Specialization, TraumaLevel } from '../../../domain/entities/Hospital';
import { Coordinates } from '../../../domain/valueObjects/Coordinates';
import { CombinedHospitalDTO } from '../HospitalDTO';

export class HospitalMapper {
  static toDomain(dto: CombinedHospitalDTO): Hospital | null {
    try {
      const { basicInfo, bedInfo } = dto;
      if (!basicInfo.hpid || !basicInfo.dutyName) return null;

      // 좌표를 확인할 수 없으면 병원을 제외한다. 임의의 기본 좌표를 쓰면 실제로는
      // 먼 곳에 있는 병원이 가까운 것처럼 표시되고 거리 기준 순위 상단에 올라온다.
      const coordinates = this.parseCoordinates(basicInfo.wgs84Lat, basicInfo.wgs84Lon);
      if (!coordinates) return null;

      const resources = this.parseBedInfo(bedInfo);
      const hasCT = bedInfo?.hvctayn === 'Y';
      const hasMRI = bedInfo?.hvmriayn === 'Y';
      const hasSurgery = this.toCount(bedInfo?.hvoc) > 0;
      const phoneNumber = this.sanitizePhoneNumber(basicInfo.dutyTel1)
        || this.sanitizePhoneNumber(basicInfo.dutyTel3)
        || '전화번호 없음';
      const emergencyPhoneNumber = this.sanitizePhoneNumber(basicInfo.dutyTel3);
      const isOperating = basicInfo.dutyEryn === '1';
      const specializations = this.parseSpecializations(basicInfo);
      const traumaLevel = this.parseTraumaLevel(basicInfo.dutyEmcls);
      const lastUpdated = this.parseUpdatedAt(bedInfo?.hvidate) ?? new Date();

      return new Hospital(
        basicInfo.hpid,
        basicInfo.dutyName,
        coordinates,
        basicInfo.dutyAddr || '주소 정보 없음',
        phoneNumber,
        emergencyPhoneNumber,
        resources.emergencyAvailableBeds,
        resources.emergencyAvailableBeds, // legacy compatibility only
        specializations,
        traumaLevel,
        isOperating,
        lastUpdated,
        hasCT,
        hasMRI,
        hasSurgery,
        undefined,
        undefined,
        undefined,
        resources.icuAvailableBeds,
        resources.neuroIcuAvailableBeds
      );
    } catch (error) {
      console.error('Failed to map DTO to Hospital entity:', error, dto);
      return null;
    }
  }

  static toDomainList(dtos: CombinedHospitalDTO[]): Hospital[] {
    const hospitals = dtos
      .map(dto => this.toDomain(dto))
      .filter((h): h is Hospital => h !== null);

    // 몇 건이 빠졌는지 보이지 않으면 데이터 품질 저하를 알아챌 수 없다.
    // 병원명이나 좌표는 남기지 않는다.
    const dropped = dtos.length - hospitals.length;
    if (dropped > 0) {
      console.warn(`⚠️ 좌표 또는 식별자를 확인할 수 없어 병원 ${dropped}건을 목록에서 제외했습니다.`);
    }

    return hospitals;
  }

  /**
   * E-Gen은 입력일시를 20261226091425(한국 시간) 같은 숫자로 준다.
   * 그대로 new Date()에 넣으면 밀리초로 읽혀 먼 미래가 되고, 오래된 정보 경고도 뜨지 않는다.
   */
  private static parseUpdatedAt(value?: string | number): Date | null {
    if (!value) return null;
    const text = String(value).trim();
    const compact = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?$/);
    const spaced = text.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
    const parts = compact ?? spaced;
    const date = parts
      ? new Date(`${parts[1]}-${parts[2]}-${parts[3]}T${parts[4]}:${parts[5]}:${parts[6] ?? '00'}+09:00`)
      : new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private static parseCoordinates(lat?: string | number, lon?: string | number): Coordinates | null {
    const latitude = this.toFiniteNumber(lat);
    const longitude = this.toFiniteNumber(lon);
    if (latitude === null || longitude === null) return null;
    if (latitude === 0 || longitude === 0) return null;
    if (latitude < 33 || latitude > 39 || longitude < 124 || longitude > 132) return null;
    try {
      return new Coordinates(latitude, longitude);
    } catch {
      return null;
    }
  }

  private static toFiniteNumber(value: unknown): number | null {
    if (typeof value === 'string') {
      const text = value.trim();
      // Read the complete decimal value, never a numeric prefix or a hex literal.
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
      value = Number(text);
    }
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  private static toCount(value?: string): number {
    const parsed = this.toFiniteNumber(value);
    return parsed !== null && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  }

  /**
   * getEmrrmRltmUsefulSckbdInfoInqire 응답의 hvec/hvicc/hvcc는
   * 실시간 가용 자원 수치이므로 임의 비율로 다시 추정하지 않습니다.
   */
  private static parseBedInfo(bedInfo?: {
    hvec?: string;
    hvicc?: string;
    hvcc?: string;
  }): {
    emergencyAvailableBeds: number;
    icuAvailableBeds: number;
    neuroIcuAvailableBeds: number;
  } {
    return {
      emergencyAvailableBeds: this.toCount(bedInfo?.hvec),
      icuAvailableBeds: this.toCount(bedInfo?.hvicc),
      neuroIcuAvailableBeds: this.toCount(bedInfo?.hvcc),
    };
  }

  private static sanitizePhoneNumber(phone?: string): string | null {
    if (!phone || typeof phone !== 'string') return null;
    const cleaned = phone.replace(/[\s\-()]/g, '');
    if (!cleaned || cleaned === '0' || cleaned === '-') return null;
    if (/^\d{7,}$/.test(cleaned)) return this.formatPhoneNumber(cleaned);
    return null;
  }

  private static formatPhoneNumber(phone: string): string {
    if (phone.startsWith('02')) {
      if (phone.length === 9) return phone.replace(/^(\d{2})(\d{3})(\d{4})$/, '$1-$2-$3');
      if (phone.length === 10) return phone.replace(/^(\d{2})(\d{4})(\d{4})$/, '$1-$2-$3');
    } else if (phone.startsWith('0')) {
      if (phone.length === 10) return phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3');
      if (phone.length === 11) return phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3');
    } else if (phone.startsWith('1') && phone.length === 8) {
      return phone.replace(/^(\d{4})(\d{4})$/, '$1-$2');
    }
    return phone;
  }

  private static parseSpecializations(dto: {
    MKioskTy1?: string; MKioskTy2?: string; MKioskTy3?: string; MKioskTy4?: string;
    MKioskTy5?: string; MKioskTy6?: string; MKioskTy7?: string; MKioskTy8?: string;
    MKioskTy9?: string; MKioskTy10?: string; MKioskTy11?: string;
  }): Specialization[] {
    const mapping: Record<string, Specialization> = {
      '내과': '내과', '외과': '외과', '정형외과': '정형외과', '신경외과': '신경외과',
      '신경과': '신경과', '소아과': '소아과', '산부인과': '산부인과', '응급의학과': '응급의학과',
    };
    const values = Object.values(dto).filter((v): v is string => typeof v === 'string');
    return Array.from(new Set(values.filter(v => v in mapping).map(v => mapping[v]!)));
  }

  private static parseTraumaLevel(dutyEmcls?: string): TraumaLevel {
    if (!dutyEmcls) return null;
    if (dutyEmcls.startsWith('A')) return 1;
    if (dutyEmcls.startsWith('B')) return 2;
    if (dutyEmcls.startsWith('C')) return 3;
    return null;
  }
}
