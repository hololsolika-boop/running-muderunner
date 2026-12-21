import { describe, expect, it } from 'vitest';
import { BEAT_BASE_BPM, beatFor, cadenceForPace } from '../src/beat';
import { gearPaces, GEAR_ORDER } from '../src/chaos';
import { estimateFitness } from '../src/fitness';
import type { Profile } from '../src/types';
import { NOW, run } from './helpers';

describe('기어별 비트', () => {
  it('빠를수록 BPM이 오르고 150~190 근처에 머문다', () => {
    expect(cadenceForPace(450)).toBe(155); // 7'30" = 8km/h
    expect(cadenceForPace(360)).toBeGreaterThan(cadenceForPace(450));
    expect(cadenceForPace(200)).toBeLessThanOrEqual(192);
    expect(cadenceForPace(900)).toBeGreaterThanOrEqual(148);
    expect(cadenceForPace(NaN)).toBe(160);
  });

  it('미친 페이스 기어마다 스타일이 다르고 느린 기어 → 빠른 기어 순으로 BPM이 오른다', () => {
    const mid: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4 };
    const pace = gearPaces(estimateFitness([2, 4, 6].map((d) => run(d, 'easy', 5, 380, 3)), mid, { now: NOW }));
    let prev = 0;
    for (const g of GEAR_ORDER) {
      const b = beatFor({ gear: g, kind: 'steady' }, pace[g]);
      expect(b.bpm).toBeGreaterThanOrEqual(prev);
      expect(b.rate).toBeGreaterThanOrEqual(0.88);
      expect(b.rate).toBeLessThanOrEqual(1.12);
      expect(Math.abs(b.rate * BEAT_BASE_BPM[b.style] - b.bpm)).toBeLessThan(1);
      prev = b.bpm;
    }
  });

  it('기어가 없는 일반 플랜은 BPM이 가장 가까운 스타일을 쓴다', () => {
    const b = beatFor({ kind: 'steady' }, 300);
    expect(b.style).toBeDefined();
    expect(Math.abs(BEAT_BASE_BPM[b.style] - b.bpm)).toBeLessThanOrEqual(5);
  });
});
