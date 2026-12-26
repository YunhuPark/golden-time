import { Hospital } from '../entities/Hospital';
import { AIAnalysisContext } from '../types/AIContext';
import { HospitalAICardService } from './HospitalAICardService';
import { Coordinates } from '../valueObjects/Coordinates';
import { createTravelTimeEstimator } from './TravelTimeEstimator';

type TravelSecondsOf = (hospital: Hospital) => number | null;

const routeSecondsOf: TravelSecondsOf = (hospital) => hospital.routeDuration ?? null;

/**
 * 응급 상황에서 최적의 병원을 선택하기 위한 점수 기반 랭킹 알고리즘.
 *
 * RED: 복합 대응 자원 적합도를 가장 강하게 반영합니다.
 * YELLOW/기타: 이동시간과 응급실 가용병상을 상대적으로 크게 반영합니다.
 * 경로를 아직 모르는 병원은 출발 위치가 있으면 직선거리로 어림한 시간을 씁니다.
 * 병상 점수는 E-Gen이 제공하는 실시간 응급실 가용 수(hvec)를 그대로 사용합니다.
 */
export class HospitalRankingService {
  static rankHospitals(
    hospitals: Hospital[],
    aiContext?: AIAnalysisContext | null,
    origin?: Coordinates | null
  ): Hospital[] {
    if (hospitals.length <= 1) return hospitals;

    // 경로는 일부 병원만 계산한다. 나머지를 0점으로 두면 병상만 많은 먼 병원이
    // 앞에 오고, 가까운 병원은 경로를 계산할 후보에도 들지 못한다.
    const estimate = origin ? createTravelTimeEstimator(hospitals, origin) : null;
    const travelSeconds = new Map<Hospital, number | null>(
      hospitals.map((hospital) => [
        hospital,
        hospital.routeDuration ?? (estimate ? estimate(hospital) : null),
      ])
    );
    const travelSecondsOf: TravelSecondsOf = (hospital) => travelSeconds.get(hospital) ?? null;

    const hospitalsWithScore = hospitals.map((hospital) => ({
      hospital,
      score: this.calculateScore(hospital, hospitals, aiContext, travelSecondsOf),
    }));

    hospitalsWithScore.sort((a, b) => {
      if (Math.abs(a.score - b.score) > 0.001) return b.score - a.score;

      const hasRouteA = a.hospital.routeDuration != null;
      const hasRouteB = b.hospital.routeDuration != null;
      if (hasRouteA && !hasRouteB) return -1;
      if (!hasRouteA && hasRouteB) return 1;
      if (hasRouteA && hasRouteB) return a.hospital.routeDuration! - b.hospital.routeDuration!;
      return b.hospital.availableBeds - a.hospital.availableBeds;
    });

    console.log(`🏆 Hospital Ranking Results (Target: ${aiContext?.primaryCondition || 'None'}):`);
    hospitalsWithScore.slice(0, 5).forEach((item, index) => {
      const aiMatch = HospitalAICardService.evaluateMatch(item.hospital, aiContext || null);
      const isMatch = aiMatch && aiMatch.maxScore > 0 && aiMatch.score / aiMatch.maxScore >= 0.5;
      console.log(
        `${index + 1}. ${item.hospital.name}: ${item.score.toFixed(1)}점 ` +
          `(소요: ${item.hospital.getRouteDurationMinutes() || '?'}분, ` +
          `응급실 가용: ${item.hospital.availableBeds}, ICU: ${item.hospital.icuAvailableBeds})` +
          (isMatch ? ` ✨ [Capability Match: ${aiMatch.score}/${aiMatch.maxScore}]` : '')
      );
    });

    return hospitalsWithScore.map((item) => item.hospital);
  }

  private static calculateScore(
    hospital: Hospital,
    allHospitals: Hospital[],
    aiContext?: AIAnalysisContext | null,
    travelSecondsOf: TravelSecondsOf = routeSecondsOf
  ): number {
    const isRed = aiContext?.triage === 'RED';
    const timeWeight = isRed ? 0.75 : 1.0;
    const bedWeight = isRed ? 0.67 : 1.0;
    const traumaWeight = 0.5;
    const conditionMax = isRed ? 50 : 25;

    let score = 0;
    score += this.calculateTimeScore(hospital, allHospitals, travelSecondsOf) * timeWeight;
    score += this.calculateBedAvailabilityScore(hospital) * bedWeight;
    score += this.calculateTraumaLevelScore(hospital) * traumaWeight;
    score += this.calculateOperatingScore(hospital);

    if (aiContext) {
      const matchResult = HospitalAICardService.evaluateMatch(hospital, aiContext);
      if (matchResult && matchResult.maxScore > 0) {
        score += (matchResult.score / matchResult.maxScore) * conditionMax;
      }
    }

    return score;
  }

  private static calculateTimeScore(
    hospital: Hospital,
    allHospitals: Hospital[],
    travelSecondsOf: TravelSecondsOf = routeSecondsOf
  ): number {
    const MAX_SCORE = 40;
    // 0초는 경로를 모르는 것이 아니라 바로 옆이라는 뜻이다. falsy로 판단하면
    // 가장 가까운 병원이 시간 점수 0점을 받고 기본 정렬에서 밀린다.
    const seconds = travelSecondsOf(hospital);
    if (seconds == null) return 0;

    const known = allHospitals.map(travelSecondsOf).filter((value): value is number => value != null);
    if (known.length <= 1) return MAX_SCORE;

    const minDuration = Math.min(...known);
    const maxDuration = Math.max(...known);
    if (minDuration === maxDuration) return MAX_SCORE;

    const normalizedScore = 1 - (seconds - minDuration) / (maxDuration - minDuration);
    return normalizedScore * MAX_SCORE;
  }

  /**
   * 실시간 응급실 가용병상 수를 직접 점수화합니다.
   * '총병상 대비 비율'은 정확히 알 수 없어 쓰지 않습니다.
   *
   * 환자 한 명에게 필요한 병상은 하나이므로 5개부터는 모두 충분하다고 보고,
   * 그 이상은 이동시간으로 순서를 정합니다. 1~4개는 도착하기 전에 찰 수 있어
   * 적을수록 점수를 낮춥니다.
   */
  private static calculateBedAvailabilityScore(hospital: Hospital): number {
    const beds = hospital.availableBeds;
    if (beds <= 0) return 0;
    if (beds < 5) return 11 + beds * 4;
    return 30;
  }

  private static calculateTraumaLevelScore(hospital: Hospital): number {
    const MAX_SCORE = 20;
    if (hospital.traumaLevel === 1) return MAX_SCORE;
    if (hospital.traumaLevel === 2) return MAX_SCORE * 0.75;
    if (hospital.traumaLevel === 3) return MAX_SCORE * 0.5;
    return MAX_SCORE * 0.25;
  }

  private static calculateOperatingScore(hospital: Hospital): number {
    return hospital.isOperating ? 10 : 0;
  }

  static analyzeHospitalScore(hospital: Hospital, allHospitals: Hospital[]): {
    totalScore: number;
    timeScore: number;
    bedScore: number;
    traumaScore: number;
    operatingScore: number;
  } {
    return {
      totalScore: this.calculateScore(hospital, allHospitals, null),
      timeScore: this.calculateTimeScore(hospital, allHospitals),
      bedScore: this.calculateBedAvailabilityScore(hospital),
      traumaScore: this.calculateTraumaLevelScore(hospital),
      operatingScore: this.calculateOperatingScore(hospital),
    };
  }
}
