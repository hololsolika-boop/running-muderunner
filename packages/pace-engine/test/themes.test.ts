import { describe, expect, it } from 'vitest';
import { LiveCoach } from '../src/coach';
import { createPaceEngine } from '../src/engine';
import { planFree, planTheme, RUN_THEMES, runTitle } from '../src/themes';
import type { Profile, RunRecord } from '../src/types';
import { NOW, run, simulate } from './helpers';

const mid: Profile = { goal: '10k', daysPerWeek: 4 };
const ctx = { now: NOW, weekday: 3 };
const steady = () => [2, 4, 6, 9, 11].map((d) => run(d, 'easy', 5, 380, 3));
const tired = () => [run(1, 'interval', 10, 330, 5), ...steady()];

describe('테마 런', () => {
  it('어떤 기록이든 천천히 시작해 천천히 끝나고, 페이스와 거리가 말이 된다', () => {
    for (const t of RUN_THEMES) for (const runs of [[], steady(), tired()] as RunRecord[][]) {
      const p = planTheme(runs, mid, ctx, t.id)!;
      const at = `${t.id} ${runs.length}`;
      expect(p.theme, at).toBe(t.id);
      expect(p.segments[0]!.kind, at).toBe('warmup');
      expect(p.segments.at(-1)!.kind, at).toBe('cooldown');
      expect(p.segments[0]!.pace, at).toBeGreaterThan(p.fitness.easyPace + 30);
      expect(p.totalDistanceM, at).toBe(p.segments.reduce((a, s) => a + s.distanceM, 0));
      expect(p.totalDistanceM, at).toBeGreaterThanOrEqual(1600);
      expect(p.totalDistanceM, at).toBeLessThanOrEqual(12000);
      for (const s of p.segments) { expect(s.distanceM, at).toBeGreaterThan(100); expect(s.pace, at).toBeGreaterThan(180); expect(s.pace, at).toBeLessThan(720); }
      expect(p.reasons.length, at).toBeGreaterThan(0);
    }
  });
  it('지쳐 있으면 빠른 구간을 누르고 이유를 말한다', () => {
    for (const id of ['dumped', 'offwork', 'record']) {
      const p = planTheme(tired(), mid, ctx, id)!;
      expect(p.reasons.map((r) => r.code), id).toContain('theme_soft');
      expect(Math.min(...p.segments.map((s) => s.pace)), id).toBeGreaterThanOrEqual(Math.round((p.fitness.zones.marathon[0] + p.fitness.zones.marathon[1]) / 2));
    }
    expect(planTheme(steady(), mid, ctx, 'dumped')!.reasons.map((r) => r.code)).not.toContain('theme_soft');
  });
  it('기록에 테마 이름이 남고, 모르는 테마는 종류 이름으로 보여 준다', () => {
    const e = createPaceEngine(mid, steady());
    const plan = e.theme('rain', ctx)!;
    const coach = e.coach(plan);
    for (const s of simulate(plan, (_, __, target) => target)) coach.push(s);
    expect(runTitle(coach.toRunRecord({ id: 'a', startedAt: NOW }))).toBe('우중런');
    expect(runTitle({ type: 'easy', theme: '없는것' })).toBe('편하게 달리기');
    expect(e.theme('없는것', ctx)).toBeNull();
  });
});

describe('그냥 뛰기', () => {
  const go = (pace: number | null, actual: number, km: number, unit?: 'mi') => {
    const plan = planFree([], { ...mid, unit }, ctx, pace);
    const coach = new LiveCoach(plan, { profile: { ...mid, unit } });
    const cues = coach.start();
    for (let t = 1; t * (1000 / actual) <= km * 1000; t++) cues.push(...coach.push({ t, d: t * (1000 / actual) }));
    return { coach, cues };
  };
  it('정한 페이스를 끝까지 지키게 하고, 힘들어해도 목표를 바꾸지 않는다', () => {
    const { coach, cues } = go(300, 340, 5);
    expect(cues[0]!.text).toContain('목표 5분.');
    expect(cues.some((c) => c.type === 'too_slow')).toBe(true);
    expect(cues.some((c) => c.type === 'adjusted' || c.type === 'halfway' || c.type === 'finish')).toBe(false);
    expect([coach.state().targetPace, coach.state().finished]).toEqual([300, false]);
  });
  it('잘 지키면 끝이 없는 러닝이어도 점수가 깎이지 않는다', () => {
    const { coach } = go(300, 300, 5);
    expect(coach.report().score!.completion).toBe(1);
    expect(coach.report().score!.total).toBeGreaterThan(95);
    expect(coach.toRunRecord({ id: 'a', startedAt: NOW }).type).toBe('free');
  });
  it('페이스를 안 정하면 빠르다 느리다 안 하고, 목표도 점수도 없다', () => {
    const { coach, cues } = go(null, 260, 3);
    expect(cues.some((c) => ['too_fast', 'too_slow', 'closing', 'on_pace', 'adjusted'].includes(c.type))).toBe(false);
    expect(cues[0]!.text).not.toContain('목표');
    expect(cues.filter((c) => c.type === 'split')).toHaveLength(3);
    const rec = coach.toRunRecord({ id: 'a', startedAt: NOW });
    expect([rec.paceScore, rec.segments![0]!.targetPace, coach.report().score]).toEqual([undefined, undefined, null]);
    expect(coach.report().segments[0]!.anyPace).toBe(true);
  });
  it('마일을 쓰면 목표도 마일로 말한다', () => {
    expect(go(480 / 1.609344, 300, 0.1, 'mi').cues[0]!.text).toContain('목표 8분.');
  });
});
