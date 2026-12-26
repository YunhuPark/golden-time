import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hospital } from '../entities/Hospital';
import { Coordinates } from '../valueObjects/Coordinates';
import { HospitalRankingService } from './HospitalRankingService';
import { createTravelTimeEstimator, estimateTravelSeconds } from './TravelTimeEstimator';

const origin = new Coordinates(37.5663, 126.9779);
/** 서울시청에서 북쪽으로 km만큼 떨어진 병원 */
const at = (id: string, km: number, minutes?: number, beds = 10): Hospital =>
  new Hospital(id, id, new Coordinates(37.5663 + km / 111.195, 126.9779), '주소', '02', null,
    beds, 0, [], null, true, new Date(), false, false, false, undefined,
    minutes === undefined ? undefined : minutes * 60);

describe('createTravelTimeEstimator', () => {
  const target = at('목표', 8);
  const base = estimateTravelSeconds(target, origin);

  it('실제 경로가 어림보다 늦은 만큼(중앙값) 더한다', () => {
    const late = (id: string, km: number, delayMinutes: number) =>
      at(id, km, estimateTravelSeconds(at(id, km), origin) / 60 + delayMinutes);
    const estimate = createTravelTimeEstimator([late('a', 2, 5), late('b', 4, 7), late('c', 6, 40), target], origin);

    expect(estimate(target)).toBeCloseTo(base + 7 * 60, 0);
  });

  it('경로가 3건보다 적으면 보정하지 않는다', () => {
    const estimate = createTravelTimeEstimator([at('a', 2, 60), at('b', 4, 60), target], origin);
    expect(estimate(target)).toBe(base);
  });

  it('길이 비어 있어도 음수가 되지 않는다', () => {
    const estimate = createTravelTimeEstimator([at('a', 9, 1), at('b', 9, 1), at('c', 9, 1)], origin);
    expect(estimate(at('바로 옆', 0))).toBe(0);
  });
});

describe('추천 순위', () => {
  afterEach(() => vi.restoreAllMocks());

  // 2026-12-26 14:28 실제 사이트에서 본 거리·병상·이동시간.
  // 세 번 계산한 뒤에도 12.9km 삼성서울병원이 경로 없이 10위에 남았다.
  it('길이 막힐 때 계산하지 않은 먼 병원이 계산한 병원보다 앞서지 않는다', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const hospitals = [
      at('세란', 2.0, 12, 10), at('국립중앙', 2.5, 13, 10), at('순천향', 4.3, 20, 9),
      at('고대안암', 4.9, 28, 12), at('중앙대', 6.8, 29, 11), at('여의도성모', 6.5, 22, 8),
      at('이대목동', 8.7, 31, 10), at('서울성심', 6.6, 32, 15), at('성애', 7.8, 26, 8),
      at('보라매', 9.4, 38, 13), at('삼성서울', 12.9, undefined, 10), at('먼 병원', 88.8, undefined, 26),
    ];

    const ids = HospitalRankingService.rankHospitals(hospitals, null, origin).map((h) => h.id);
    expect(ids.slice(0, 9)).not.toContain('삼성서울');
    expect(ids.indexOf('보라매')).toBeLessThan(ids.indexOf('삼성서울'));
  });
});
