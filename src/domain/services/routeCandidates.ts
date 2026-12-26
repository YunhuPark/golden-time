import { Hospital } from '../entities/Hospital';
import { Coordinates } from '../valueObjects/Coordinates';

const CANDIDATES_PER_ORDER = 10;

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
