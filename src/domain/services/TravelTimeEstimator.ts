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

/** 이보다 적은 경로로는 지금 교통 상황을 판단하지 않는다. */
const MIN_ROUTES_FOR_TRAFFIC = 3;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
};

/**
 * 이미 계산한 실제 경로로 지금 교통 상황을 반영해 어림하는 함수를 만듭니다.
 *
 * 실제 시간과 어림 시간의 차이(중앙값)를 경로를 모르는 병원에 똑같이 더합니다.
 * 비율로 곱하면 가까운 병원의 지체가 먼 병원에서 크게 부풀려집니다. 2026-12-26에
 * 관찰한 경로 42건에서 평균 오차는 보정 전 6.5분, 더하기 4.2분이었습니다.
 */
export const createTravelTimeEstimator = (
  hospitals: Hospital[],
  origin: Coordinates
): ((hospital: Hospital) => number) => {
  const delays = hospitals.flatMap((hospital) =>
    hospital.routeDuration == null ? [] : [hospital.routeDuration - estimateTravelSeconds(hospital, origin)]
  );
  const delay = delays.length >= MIN_ROUTES_FOR_TRAFFIC ? median(delays) : 0;
  return (hospital) => Math.max(0, estimateTravelSeconds(hospital, origin) + delay);
};
