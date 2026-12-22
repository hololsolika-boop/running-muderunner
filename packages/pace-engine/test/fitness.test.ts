import { describe, expect, it } from 'vitest';
import { estimateFitness, PRIOR_VDOT } from '../src/fitness';
import type { Profile } from '../src/types';
import { NOW, run } from './helpers';

const mid: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4 };

describe('체력 추정', () => {
  it('기록이 없으면 레벨 기본값', () => {
    const f = estimateFitness([], mid, { now: NOW });
    expect(f.vdot).toBe(PRIOR_VDOT.intermediate);
    expect(f.source).toBe('prior');
    expect(f.confidence).toBe(0);
  });

  it('직접 입력한 최근 기록(5km 25분)이 있으면 그걸로 시작', () => {
    const f = estimateFitness([], { ...mid, recentRace: { distanceM: 5000, durationS: 1500, at: NOW - 10 * 864e5 } }, { now: NOW });
    expect(f.vdot).toBeGreaterThan(37.5);
    expect(f.vdot).toBeLessThan(39);
  });

  it('기록이 쌓일수록 신뢰도가 오르고 실제 체력으로 수렴', () => {
    // 실제 VDOT ≈ 45 인 사람(편한 페이스 약 5'40")이 '적당(3)'으로 달린 기록들
    const runs = [1, 3, 5, 8, 10, 12, 15].map((d) => run(d, 'easy', 6, 343, 3));
    const few = estimateFitness(runs.slice(0, 2), mid, { now: NOW });
    const many = estimateFitness(runs, mid, { now: NOW });
    expect(many.confidence).toBeGreaterThan(few.confidence);
    expect(many.confidence).toBeGreaterThan(0.9);
    expect(Math.abs(many.vdot - 45)).toBeLessThan(2);
    expect(Math.abs(many.easyPace - 343)).toBeLessThan(15);
  });

  it('같은 페이스라도 "쉬움"이었으면 더 높은 체력으로 본다', () => {
    const easy = [1, 3, 5, 7].map((d) => run(d, 'easy', 5, 360, 2));
    const hard = [1, 3, 5, 7].map((d) => run(d, 'easy', 5, 360, 4));
    expect(estimateFitness(easy, mid, { now: NOW }).vdot).toBeGreaterThan(estimateFitness(hard, mid, { now: NOW }).vdot + 3);
  });

  it('대회 기록은 가장 강하게 반영', () => {
    const runs = [run(2, 'easy', 5, 380, 3), run(4, 'easy', 5, 380, 3), run(6, 'tempo', 5, 1200 / 5, 5, { isRace: true })];
    expect(estimateFitness(runs, mid, { now: NOW }).vdot).toBeGreaterThan(45);
  });

  it('GPS 오류 같은 이상치 하나는 무시', () => {
    const base = [1, 2, 4, 6, 8, 10].map((d) => run(d, 'easy', 5, 360, 3));
    const withGlitch = [...base, run(3, 'easy', 5, 200, 3)]; // 3'20" 페이스로 '적당'? 불가능
    const a = estimateFitness(base, mid, { now: NOW }).vdot, b = estimateFitness(withGlitch, mid, { now: NOW }).vdot;
    expect(Math.abs(a - b)).toBeLessThan(0.8);
  });

  it('최근에 빨라졌으면 추세가 +', () => {
    const old = [30, 35, 40, 45].map((d) => run(d, 'easy', 5, 400, 3));
    const recent = [2, 5, 9, 14].map((d) => run(d, 'easy', 5, 370, 3));
    expect(estimateFitness([...old, ...recent], mid, { now: NOW }).trend).toBeGreaterThan(0.03);
  });

  it('심박 데이터가 있으면 심박 기준 강도를 더 믿는다', () => {
    const p: Profile = { ...mid, restingHr: 55, maxHr: 190 };
    // 같은 페이스, 힘듦 미입력, 심박이 낮음 → 체력이 높게
    const low = [1, 3, 5, 7].map((d) => run(d, 'easy', 6, 360, undefined, { avgHr: 135 }));
    const high = [1, 3, 5, 7].map((d) => run(d, 'easy', 6, 360, undefined, { avgHr: 170 }));
    expect(estimateFitness(low, p, { now: NOW }).vdot).toBeGreaterThan(estimateFitness(high, p, { now: NOW }).vdot + 4);
  });

  it('더운 날·오르막 기록은 보정해서 손해 보지 않게', () => {
    const flat = [1, 3, 5].map((d) => run(d, 'easy', 6, 370, 3));
    const hot = [1, 3, 5].map((d) => run(d, 'easy', 6, 370, 3, { temperatureC: 30, elevationGainM: 80 }));
    expect(estimateFitness(hot, mid, { now: NOW }).vdot).toBeGreaterThan(estimateFitness(flat, mid, { now: NOW }).vdot);
  });

  it('미래·120일 넘은 기록과 1km 미만 기록은 무시', () => {
    const runs = [run(-1, 'easy', 5, 300, 3), run(200, 'easy', 5, 300, 3), run(1, 'easy', 0.5, 300, 3)];
    expect(estimateFitness(runs, mid, { now: NOW }).source).toBe('prior');
  });
});
