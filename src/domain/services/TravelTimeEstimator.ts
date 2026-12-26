import { Hospital } from '../entities/Hospital';
import { Coordinates } from '../valueObjects/Coordinates';

const CITY_RANGE_KM = 10;
const CITY_SECONDS_PER_KM = 180; // 직선거리 기준 시속 20km
const OUTER_SECONDS_PER_KM = 72; // 직선거리 기준 시속 50km

/**
 * 실제 경로를 아직 모르는 병원의 이동시간을 직선거리로 어림합니다.
 *
 * 순위를 정할 때만 쓰고 화면에는 표시하지 않습니다. 계수는 서울시청에서 출발한
 * 실제 Kakao 경로 10건(2026-12-26 오전, 3.3km 13분 ~ 88.8km 116분)과
 * 비교해 정한 대략적인 값입니다.
 */
export const estimateTravelSeconds = (hospital: Hospital, origin: Coordinates): number => {
  const km = hospital.distanceFrom(origin) / 1000;
  const cityKm = Math.min(km, CITY_RANGE_KM);
  return cityKm * CITY_SECONDS_PER_KM + (km - cityKm) * OUTER_SECONDS_PER_KM;
};
