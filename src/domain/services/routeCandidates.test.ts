import { describe, expect, it } from 'vitest';
import { Hospital } from '../entities/Hospital';
import { Coordinates } from '../valueObjects/Coordinates';
import { selectMissingTopRoutes, selectRouteCandidates } from './routeCandidates';
import { estimateTravelSeconds } from './TravelTimeEstimator';

const origin = new Coordinates(37.5, 127);
const at = (index: number): Hospital =>
  new Hospital(`h${index}`, `h${index}`, new Coordinates(37.5 + index * 0.01, 127), '주소', '02', null,
    5, 0, [], null, true, new Date(), false, false, false);

describe('selectRouteCandidates', () => {
  it('추천 상위 10곳과 가까운 10곳을 겹치지 않게 담는다', () => {
    const ranked = Array.from({ length: 30 }, (_, index) => at(29 - index));
    const ids = selectRouteCandidates(ranked, origin).map((h) => h.id);

    expect(ids).toHaveLength(20);
    expect(ids).toContain('h29');
    expect(ids).toContain('h0');
  });

  it('두 순서가 같으면 10곳만 계산한다', () => {
    const ranked = Array.from({ length: 30 }, (_, index) => at(index));
    expect(selectRouteCandidates(ranked, origin)).toHaveLength(10);
  });
});

describe('selectMissingTopRoutes', () => {
  it('상위 10곳 중 아직 계산해 보지 않은 병원만 고른다', () => {
    const ranked = Array.from({ length: 12 }, (_, index) => at(index));
    const attempted = new Set(['h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']);

    expect(selectMissingTopRoutes(ranked, attempted).map((h) => h.id)).toEqual(['h8', 'h9']);
  });
});

describe('estimateTravelSeconds', () => {
  it('바로 옆은 0초이고 멀수록 길어진다', () => {
    const seconds = [0, 3, 9, 20, 80].map((index) => estimateTravelSeconds(at(index), origin));

    expect(seconds[0]).toBe(0);
    expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
    expect(new Set(seconds).size).toBe(5);
  });
});
