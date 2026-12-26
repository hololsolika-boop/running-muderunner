import { describe, expect, it } from 'vitest';
import { LiveCoach } from '../src/coach';
import { createPaceEngine } from '../src/engine';
import { estimateFitness } from '../src/fitness';
import { planToday } from '../src/planner';
import type { Cue, Profile } from '../src/types';
import { NOW, rng, run, simulate } from './helpers';

const mid: Profile = { goal: '10k', daysPerWeek: 4, restingHr: 55, maxHr: 190 };
const easyPlan = () => planToday([2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3)), mid, { now: NOW, weekday: 3, forceType: 'easy' });

function drive(coach: LiveCoach, samples: ReturnType<typeof simulate>): Cue[] {
  const cues = coach.start();
  for (const s of samples) cues.push(...coach.push(s));
  return cues;
}

describe('실시간 코치', () => {
  it('계획대로 달리면 잔소리 없이 구간 안내·스플릿·완주만', () => {
    const plan = easyPlan();
    const r = rng(7);
    const cues = drive(new LiveCoach(plan), simulate(plan, (_i, _t, target) => target + (r() - 0.5) * 6));
    const types = new Set(cues.map((c) => c.type));
    expect(types.has('too_fast')).toBe(false);
    expect(types.has('too_slow')).toBe(false);
    expect(cues.filter((c) => c.type === 'segment_start')).toHaveLength(plan.segments.length);
    expect(cues.filter((c) => c.type === 'split').length).toBe(Math.floor(plan.totalDistanceM / 1000));
    expect(cues[cues.length - 1]!.type).toBe('finish');
  });

  it('워밍업을 너무 빨리 나가면 "너무 빨라요" (구간 시작 직후엔 참음)', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan);
    const cues = drive(coach, simulate(plan, (i, _t, target) => (i === 0 ? target - 45 : target)));
    const fast = cues.filter((c) => c.type === 'too_fast');
    expect(fast.length).toBeGreaterThan(0);
    expect(fast[0]!.text).toContain('워밍업');
    expect(fast[0]!.t).toBeGreaterThanOrEqual(15);
  });

  it('classic 모드: 같은 경고를 쿨다운(45초) 안에 반복하지 않음', () => {
    const plan = easyPlan();
    const cues = drive(new LiveCoach(plan, { feedback: 'classic' }), simulate(plan, (_i, _t, target) => target - 40));
    const fast = cues.filter((c) => c.type === 'too_fast').map((c) => c.t);
    for (let i = 1; i < fast.length; i++) expect(fast[i]! - fast[i - 1]!).toBeGreaterThanOrEqual(45);
  });

  it('페이스로 돌아오면 칭찬 한 번', () => {
    const plan = easyPlan();
    const cues = drive(new LiveCoach(plan), simulate(plan, (i, t, target) => (i === 2 && t < 900 ? target + 40 : target)));
    expect(cues.some((c) => c.type === 'too_slow')).toBe(true);
    expect(cues.some((c) => c.type === 'on_pace')).toBe(true);
  });

  it('계속 힘들어하면 목표를 늦춰줌 (빠르게 올리진 않음)', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan);
    const main = plan.segments.findIndex((s) => s.kind === 'steady');
    const cues = drive(coach, simulate(plan, (i, _t, target) => (i === main ? plan.segments[main]!.pace + 30 : target)));
    const adj = cues.filter((c) => c.type === 'adjusted');
    expect(adj.length).toBeGreaterThan(0);
    expect(adj.length).toBeLessThanOrEqual(2);
    expect(Number(adj[0]!.data!.to)).toBeGreaterThan(Number(adj[0]!.data!.from));
  });

  it('autoAdjust를 끄면 목표 유지', () => {
    const plan = easyPlan();
    const cues = drive(new LiveCoach(plan, { autoAdjust: false }), simulate(plan, (_i, _t, target) => target + 30));
    expect(cues.some((c) => c.type === 'adjusted')).toBe(false);
  });

  it('GPS가 튀어도 구간을 건너뛰지 않음', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan);
    const cues = drive(coach, simulate(plan, (_i, _t, target) => target, { gpsGlitchAt: [100, 101, 400] }));
    expect(cues.filter((c) => c.type === 'segment_start')).toHaveLength(plan.segments.length);
    expect(coach.state().finished).toBe(true);
  });

  it('워밍업 중 심박이 너무 높으면 경고', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan, { profile: mid });
    const cues = drive(coach, simulate(plan, (_i, _t, target) => target, { hr: (t) => (t < 300 ? 160 : 140) }));
    expect(cues.some((c) => c.type === 'hr_high' && c.t < 330)).toBe(true);
  });

  it('인터벌: 앞 구간에서 늦춘 만큼 다음 빠른 구간 목표도 절반 늦춤', () => {
    const runs = [3, 5, 7, 9].map((d) => run(d, 'easy', 6, 360, 2));
    const plan = planToday(runs, mid, { now: NOW, weekday: 3, forceType: 'interval' });
    const coach = new LiveCoach(plan, { sustainS: 5 });
    const works = plan.segments.map((s, i) => [s, i] as const).filter(([s]) => s.kind === 'work').map(([, i]) => i);
    const first = works[0]!;
    const samples = simulate(plan, (i, _t, target) => (i === first ? target + 35 : target));
    let nextTarget = 0;
    coach.start();
    for (const s of samples) {
      coach.push(s);
      const st = coach.state();
      if (st.segmentIndex === works[1]) { nextTarget = st.targetPace; break; }
    }
    // 첫 빠른 구간은 800m라 2분 넘게 느리면 조정이 일어남 → 다음 구간도 늦춰짐
    expect(nextTarget).toBeGreaterThan(plan.segments[works[1]!]!.pace);
  });
});

describe('러닝 후 분석과 학습 루프', () => {
  it('계획대로 달리면 준수 점수가 높고, 워밍업을 무시하면 낮음', () => {
    const plan = easyPlan();
    const good = new LiveCoach(plan); drive(good, simulate(plan, (_i, _t, target) => target));
    const bad = new LiveCoach(plan); drive(bad, simulate(plan, (i, _t, target) => (i <= 1 ? target - 50 : target + 25)));
    expect(good.report().compliance).toBeGreaterThan(85);
    expect(bad.report().compliance).toBeLessThan(good.report().compliance - 30);
    expect(bad.report().highlights.join(' ')).toContain('워밍업');
  });

  it('힘듦을 안 고르면 페이스로 추정 (편하게=1~3, 전력=4~5)', () => {
    const plan = easyPlan();
    const easy = new LiveCoach(plan); drive(easy, simulate(plan, (_i, _t, target) => target));
    const fast = new LiveCoach(plan); drive(fast, simulate(plan, () => plan.fitness.zones.threshold[1]));
    expect(easy.report().estimatedEffort).toBeLessThanOrEqual(3);
    expect(fast.report().estimatedEffort).toBeGreaterThanOrEqual(4);
  });

  it('완주 기록이 쌓이면 다음 플랜이 내 실력에 맞게 바뀜', () => {
    // 실제로는 꽤 빠른 사람(VDOT ~50)이 기본값(32)으로 시작
    const engine = createPaceEngine({ goal: '10k', daysPerWeek: 4 });
    const trueEasy = 322; // VDOT 50 편한 페이스
    const start = estimateFitness([], { goal: '10k', daysPerWeek: 4 }, { now: NOW }).easyPace;
    let now = NOW;
    for (let k = 0; k < 8; k++) {
      const plan = engine.plan({ now, weekday: 3, forceType: 'easy' });
      const coach = engine.coach(plan);
      const samples = simulate(plan, (i, _t, target) => (plan.segments[i]!.kind === 'steady' ? trueEasy : target));
      coach.start();
      for (const s of samples) coach.push(s);
      engine.complete(coach, { id: `k${k}`, startedAt: now, effort: 2 });
      now += 2 * 864e5;
    }
    const end = engine.fitness(now).easyPace;
    expect(start - end).toBeGreaterThan(30); // 편한 페이스 추정이 30초 넘게 빨라짐
    expect(Math.abs(end - trueEasy)).toBeLessThan(20);
  });

  it('toRunRecord는 구간·스플릿·심박을 담는다', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan, { profile: mid });
    drive(coach, simulate(plan, (_i, _t, target) => target, { hr: () => 145 }));
    const rec = coach.toRunRecord({ id: 'x', startedAt: NOW, effort: 3 });
    expect(rec.segments!.length).toBe(plan.segments.length);
    expect(rec.splits!.length).toBe(Math.floor(plan.totalDistanceM / 1000));
    expect(rec.avgHr).toBe(145);
    expect(Math.abs(rec.distanceM - plan.totalDistanceM)).toBeLessThan(10);
  });
});

describe('플랜이 끝난 뒤', () => {
  it('더 뛴 거리, 시간, 1km 기록은 말없이 남는다', () => {
    const plan = easyPlan();
    const coach = new LiveCoach(plan);
    coach.start();
    const v = 1000 / plan.segments[1]!.pace;
    const goal = plan.totalDistanceM + 2500;
    const after: Cue[] = [];
    let t = 0;
    while (t * v < goal) { const over = coach.state().finished; t++; const cues = coach.push({ t, d: t * v }); if (over) after.push(...cues); }
    const rec = coach.toRunRecord({ id: 'x', startedAt: NOW });
    expect(rec.distanceM).toBe(Math.round(t * v));
    expect(rec.durationS).toBe(t);
    expect(rec.splits).toHaveLength(Math.floor((t * v) / 1000));
    expect(after).toHaveLength(0);
    expect(coach.state().currentPace).not.toBeNull();
  });

  it('GPS 거리가 없으면 완주 멘트에서 평균 페이스를 뺀다', () => {
    const engine = createPaceEngine(mid);
    for (const d of [0, 80]) {
      const coach = engine.coach(engine.chase('exf', { now: NOW, seed: 5 }));
      const cues = coach.start();
      for (let t = 1; t <= 2000; t++) cues.push(...coach.push({ t, d: (d * t) / 2000 }));
      const end = cues.find((c) => c.type === 'finish')!;
      expect(end.text).not.toMatch(/평균|Infinity|NaN/);
    }
  });
});
