import { describe, expect, it } from 'vitest';
import { computeLoad } from '../src/load';
import { planToday } from '../src/planner';
import type { Profile } from '../src/types';
import { NOW, run } from './helpers';

const mid: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4 };
const beg: Profile = { level: 'beginner', goal: 'health', daysPerWeek: 3 };
const WED = 3, SAT = 6;

const steadyHistory = () => [
  run(2, 'easy', 5, 380, 3), run(4, 'tempo', 6, 330, 4), run(6, 'easy', 5, 385, 3),
  run(9, 'long', 9, 395, 3), run(11, 'easy', 5, 380, 2), run(13, 'interval', 6, 340, 4),
];

describe('오늘의 플랜', () => {
  it('항상 워밍업으로 시작해 쿨다운으로 끝나고, 워밍업은 편한 페이스보다 35~70초 느림', () => {
    for (const p of [mid, beg]) for (const runs of [[], steadyHistory()]) {
      const plan = planToday(runs, p, { now: NOW, weekday: WED });
      const first = plan.segments[0]!, last = plan.segments[plan.segments.length - 1]!;
      expect(first.kind).toBe('warmup');
      expect(last.kind).toBe('cooldown');
      const gap = first.pace - plan.fitness.easyPace;
      expect(gap).toBeGreaterThanOrEqual(35);
      expect(gap).toBeLessThanOrEqual(70);
    }
  });

  it('처음 쓰는 사람은 편하게 달리기 + 이유 설명', () => {
    const plan = planToday([], beg, { now: NOW, weekday: WED });
    expect(plan.type).toBe('easy');
    expect(plan.reasons.map((r) => r.code)).toContain('cold_start');
    expect(plan.totalDistanceM).toBeGreaterThanOrEqual(1600);
    expect(plan.totalDistanceM).toBeLessThanOrEqual(3500);
  });

  it('어제 "힘듦 5"였으면 회복런', () => {
    const runs = [run(1, 'easy', 8, 360, 5), ...steadyHistory().map((r) => ({ ...r, startedAt: r.startedAt - 2 * 864e5 }))];
    const plan = planToday(runs, mid, { now: NOW, weekday: WED });
    expect(['recovery', 'rest']).toContain(plan.type);
  });

  it('컨디션이 바닥이면 쉬는 날', () => {
    const runs = [0.3, 1, 2, 3].map((d) => run(d, 'interval', 10, 300, 5));
    const plan = planToday(runs, mid, { now: NOW, weekday: WED });
    expect(plan.type).toBe('rest');
    expect(plan.segments).toHaveLength(0);
  });

  it('쉬운 러닝만 이어지면 템포/인터벌로 자극', () => {
    const runs = [3, 5, 7, 9, 11].map((d) => run(d, 'easy', 5, 380, 2));
    const plan = planToday(runs, mid, { now: NOW, weekday: WED });
    expect(['tempo', 'interval']).toContain(plan.type);
    const work = plan.segments.filter((s) => s.kind === 'work');
    expect(work.length).toBeGreaterThan(0);
    for (const w of work) expect(w.pace).toBeLessThan(plan.fitness.easyPace - 40);
  });

  it('템포와 인터벌을 번갈아 고른다', () => {
    const a = [3, 6, 9, 12].map((d) => run(d, 'easy', 5, 380, 2));
    const t1 = planToday([...a, run(10, 'tempo', 6, 330, 4)], mid, { now: NOW, weekday: WED });
    const t2 = planToday([...a, run(10, 'interval', 6, 330, 4)], mid, { now: NOW, weekday: WED });
    expect(t1.type).toBe('interval');
    expect(t2.type).toBe('tempo');
  });

  it('입문·건강 목표는 인터벌 대신 점점 빠르게', () => {
    const runs = [3, 5, 7, 9].map((d) => run(d, 'easy', 3, 470, 2));
    const plan = planToday(runs, beg, { now: NOW, weekday: WED });
    expect(['progression', 'tempo']).toContain(plan.type);
  });

  it('주말엔 롱런, 길이는 평소의 1.2배 이상', () => {
    const runs = [3, 5, 8, 10, 12].map((d) => run(d, 'easy', 5, 380, 3));
    const plan = planToday(runs, mid, { now: NOW, weekday: SAT });
    expect(plan.type).toBe('long');
    expect(plan.totalDistanceM).toBeGreaterThanOrEqual(6000);
  });

  it('이번 주에 이미 많이 달렸으면 주말 롱런 대신 짧은 편한 러닝', () => {
    const runs = [
      ...[1.5, 3, 5].map((d) => run(d, 'easy', 6, 380, 3)),
      ...[8, 10, 12, 15, 17, 19, 22, 24, 26].map((d) => run(d, 'easy', 5, 380, 3)),
    ];
    const plan = planToday(runs, mid, { now: NOW, weekday: SAT });
    expect(plan.type).not.toBe('long');
    expect(plan.reasons.map((r) => r.code)).toContain('weekly_cap');
  });

  it('주간 거리는 지난주의 10% 넘게 늘리지 않음', () => {
    // 지난주 20km, 이번 주 이미 20km
    const runs = [
      run(8, 'easy', 7, 380, 3), run(10, 'easy', 7, 380, 3), run(12, 'easy', 6, 380, 3),
      run(1.5, 'easy', 7, 380, 3), run(3, 'easy', 7, 380, 3), run(5, 'easy', 6, 380, 2),
    ];
    const plan = planToday(runs, mid, { now: NOW, weekday: WED });
    const load = computeLoad(runs, NOW);
    expect(plan.reasons.map((r) => r.code)).toContain('weekly_cap');
    expect(plan.totalDistanceM).toBeLessThanOrEqual(Math.max(load.lastWeekDistanceM * 1.1 - load.weekDistanceM, 6000) + 100);
  });

  it('더운 날엔 모든 구간 페이스가 느려짐', () => {
    const runs = steadyHistory();
    const cool = planToday(runs, mid, { now: NOW, weekday: WED, temperatureC: 12 });
    const hot = planToday(runs, mid, { now: NOW, weekday: WED, temperatureC: 31 });
    expect(hot.type).toBe(cool.type);
    hot.segments.forEach((s, i) => expect(s.pace).toBeGreaterThan(cool.segments[i]!.pace));
    expect(hot.reasons.map((r) => r.code)).toContain('heat');
  });

  it('시간 제한(30분)을 지킴', () => {
    const plan = planToday(steadyHistory(), mid, { now: NOW, weekday: SAT, maxMinutes: 30 });
    expect(plan.estDurationS).toBeLessThanOrEqual(30 * 60 * 1.1);
  });

  it('직접 고른 러닝 종류를 존중', () => {
    expect(planToday(steadyHistory(), mid, { now: NOW, weekday: WED, forceType: 'interval' }).type).toBe('interval');
  });

  it('모든 이유에 한국어 문장이 있음', () => {
    const plan = planToday(steadyHistory(), mid, { now: NOW, weekday: WED, temperatureC: 28 });
    expect(plan.reasons.length).toBeGreaterThan(1);
    for (const r of plan.reasons) expect(r.text).toMatch(/[가-힣]/);
  });

  it('조사가 받침에 맞음 (인터벌을, 점점 빠르게를)', () => {
    const runs = [3, 5, 7, 9, 11].map((d) => run(d, 'easy', 5, 380, 2));
    const t = planToday([...runs, run(10, 'tempo', 6, 330, 4)], mid, { now: NOW, weekday: WED });
    expect(t.reasons.find((r) => r.code === 'goal')!.text).toContain('인터벌을');
  });
});

describe('훈련 부하', () => {
  it('갑자기 많이 달리면 ACWR이 올라가고 컨디션이 떨어짐', () => {
    const base = [8, 11, 14, 17, 20, 23, 26].map((d) => run(d, 'easy', 5, 380, 3));
    const spike = [...base, run(1, 'long', 15, 390, 4), run(2, 'interval', 8, 330, 5), run(4, 'tempo', 8, 330, 4)];
    const a = computeLoad(base, NOW), b = computeLoad(spike, NOW);
    expect(b.acwr).toBeGreaterThan(1.3);
    expect(b.readiness).toBeLessThan(a.readiness);
  });

  it('기록이 없으면 ACWR 1, 컨디션 75', () => {
    const l = computeLoad([], NOW);
    expect(l.acwr).toBe(1);
    expect(l.readiness).toBe(75);
  });
});
