import { Hospital } from '../entities/Hospital';
import { Coordinates } from '../valueObjects/Coordinates';

const CANDIDATES_PER_ORDER = 10;

/**
 * 경로를 계산하는 최대 횟수(첫 계산 포함). 길이 막히면 어림한 시간이 실제보다 짧아,
 * 순위를 다시 매길 때 아직 계산하지 않은 병원이 첫 화면에 올라올 수 있다.
 */
export const MAX_ROUTE_ROUNDS = 3;

/** 추천순 첫 화면에 있지만 아직 경로를 계산해 보지 않은 병원을 고릅니다. */
export const selectMissingTopRoutes = (ranked: Hospital[], attemptedIds: ReadonlySet<string>): Hospital[] =>
  ranked
    .slice(0, CANDIDATES_PER_ORDER)
    .filter((hospital) => hospital.routeDuration === undefined && !attemptedIds.has(hospital.id));

/**
 * 실제 경로를 계산할 병원을 고릅니다.
 *
 * 추천순 첫 화면(추천 상위 10곳)과 시간순 첫 화면(가까운 10곳)을 함께 담아,
 * 어느 순서로 봐도 가까운 병원의 이동시간이 빠지지 않게 합니다.
 */
export const selectRouteCandidates = (ranked: Hospital[], origin: Coordinates): Hospital[] => {
  const nearest = [...ranked]
    .sort((a, b) => a.distanceFrom(origin) - b.distanceFrom(origin))
    .slice(0, CANDIDATES_PER_ORDER);
  return [...new Set([...ranked.slice(0, CANDIDATES_PER_ORDER), ...nearest])];
};
