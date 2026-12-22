import { describe, expect, it } from 'vitest';
import { GEAR_INFO, GEAR_ORDER, gearPaces, planChaos } from '../src/chaos';
import { LiveCoach } from '../src/coach';
import { createPaceEngine } from '../src/engine';
import { estimateFitness } from '../src/fitness';
import { linesFor, BASE_PACK, type Moment } from '../src/lines';
import type { Cue, Plan, Profile } from '../src/types';
import { NOW, rng, run, simulate } from './helpers';

const mid: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4, restingHr: 55, maxHr: 190 };
const hist = [2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3));
const chaos = (seed = 42, profile = mid, runs = hist) => planChaos(runs, profile, { now: NOW, seed });

function drive(coach: LiveCoach, plan: Plan, pace: (i: number, t: number, target: number) => number): Cue[] {
  const cues = coach.start();
  for (const s of simulate(plan, pace)) cues.push(...coach.push(s));
  return cues;
}
const main = (p: Plan) => p.segments.filter((s) => s.kind !== 'warmup' && s.kind !== 'cooldown');

describe('미친 페이스 룰렛 플랜', () => {
  it('한 러닝 안에서 기어가 여러 번, 크게 바뀐다', () => {
    const p = chaos();
    expect(p.type).toBe('chaos');
    expect(p.segments[0]!.kind).toBe('warmup');
    expect(p.segments[p.segments.length - 1]!.kind).toBe('cooldown');
    expect(p.segments.length).toBeGreaterThanOrEqual(10);
    expect(new Set(p.segments.map((s) => s.gear)).size).toBeGreaterThanOrEqual(4);
    const paces = p.segments.map((s) => s.pace);
    expect(Math.max(...paces) - Math.min(...paces)).toBeGreaterThan(120); // 2분 넘게 차이
    for (let i = 1; i < p.segments.length; i++) expect(p.segments[i]!.gear === p.segments[i - 1]!.gear && p.segments[i]!.kind === p.segments[i - 1]!.kind).toBe(false);
    expect(p.estDurationS).toBeGreaterThan(25 * 60);
    expect(p.estDurationS).toBeLessThan(35 * 60);
    expect(p.reasons[0]!.code).toBe('chaos_intro');
  });

  it('기어 페이스는 느린 순서대로 내 체력 존에서 나온다', () => {
    const g = gearPaces(estimateFitness(hist, mid, { now: NOW }));
    for (let i = 1; i < GEAR_ORDER.length; i++) expect(g[GEAR_ORDER[i]!]).toBeLessThan(g[GEAR_ORDER[i - 1]!]);
    const pro = gearPaces(estimateFitness([], { level: 'advanced', goal: '10k', daysPerWeek: 5, recentRace: { distanceM: 5000, durationS: 17 * 60 } }, { now: NOW }));
    expect(pro.sprint).toBeLessThan(g.sprint - 40);
    expect(pro.sprint).toBeLessThan(200); // 5km 17분 러너는 3분대 전력질주
  });

  it('안전: 빠른 기어 뒤엔 반드시 회복, 빠른 기어 비율 상한, 처음엔 전력질주 없음', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const p = chaos(seed);
      const segs = p.segments;
      for (let i = 0; i < segs.length - 1; i++) {
        if (GEAR_INFO[segs[i]!.gear!].hard) expect(GEAR_INFO[segs[i + 1]!.gear!].hard).toBe(false);
      }
      const m = main(p);
      const total = m.reduce((a, s) => a + s.durationS!, 0);
      const hard = m.filter((s) => GEAR_INFO[s.gear!].hard).reduce((a, s) => a + s.durationS!, 0);
      expect(hard / total).toBeLessThan(0.26 + 0.08);
      let t = 0;
      for (const s of m) { if (s.gear === 'sprint') expect(t).toBeGreaterThanOrEqual(180); t += s.durationS!; }
    }
  });

  it('같은 시드는 같은 플랜, 다른 시드는 다른 플랜 (매번 다른 페이스)', () => {
    expect(chaos(7).segments).toEqual(chaos(7).segments);
    expect(chaos(7).segments.map((s) => s.gear)).not.toEqual(chaos(8).segments.map((s) => s.gear));
  });

  it('컨디션이 바닥이면 전력질주를 빼고 빠른 구간을 줄인다', () => {
    const tired = [0.5, 1, 1.5, 2, 3].map((d) => run(d, 'interval', 10, 300, 5));
    const p = chaos(3, mid, [...hist, ...tired]);
    expect(p.segments.some((s) => s.gear === 'sprint')).toBe(false);
    expect(p.reasons.some((r) => r.code === 'low_readiness')).toBe(true);
  });

  it('지난 룰렛에서 빠른 구간을 놓쳤으면 강도를 낮춘다', () => {
    const missed = run(3, 'chaos', 4, 380, 4, {
      segments: [{ kind: 'work', distanceM: 300, durationS: 300 * 0.36, targetPace: 300 }, { kind: 'work', distanceM: 200, durationS: 200 * 0.33, targetPace: 300 }],
    });
    const p = chaos(5, mid, [...hist, missed]);
    expect(p.reasons.some((r) => r.code === 'chaos_down')).toBe(true);
  });

  it('엔진에서 바로 쓸 수 있다', () => {
    const e = createPaceEngine(mid, hist);
    const p = e.chaos({ now: NOW, seed: 1, minutes: 20 });
    expect(p.estDurationS).toBeLessThan(25 * 60);
    expect(p.segments.every((s) => s.durationS! > 0 && s.distanceM >= 50)).toBe(true);
  });
});

/** 이 말이 기본 말투의 그 순간 대사에서 나왔는지 (앞뒤 숫자 안내는 무시) */
const saidFrom = (text: string, moment: Moment) => linesFor([BASE_PACK], 'roast', moment).some((l) => text.includes(l.text));

describe('미친 페이스 실시간 코치 (놀리는 말투)', () => {
  it('잘 따라가면 기어 바뀌기 전에 미리 알려주고, 잔소리 없이 칭찬으로 끝난다', () => {
    const p = chaos();
    const r = rng(3);
    const cues = drive(new LiveCoach(p), p, (_i, _t, target) => target + (r() - 0.5) * 6);
    expect(cues.filter((c) => c.type === 'segment_start')).toHaveLength(p.segments.length);
    expect(cues.filter((c) => c.type === 'countdown').length).toBeGreaterThanOrEqual(5);
    const warnings = cues.filter((c) => c.type === 'too_slow' || c.type === 'too_fast');
    expect(warnings.length).toBeLessThanOrEqual(2);
    const fin = cues[cues.length - 1]!;
    expect(fin.type).toBe('finish');
    expect(fin.text).toMatch(/^완주! 평균 \d+분/);
    expect(saidFrom(fin.text, 'finish_good')).toBe(true);
  });

  it('카운트다운은 다음 기어 이름과 페이스를 알려준다', () => {
    const p = chaos();
    const cues = drive(new LiveCoach(p), p, (_i, _t, target) => target);
    for (const c of cues.filter((x) => x.type === 'countdown')) {
      const next = p.segments[(cues.filter((x) => x.type === 'segment_start' && x.t <= c.t).length)]!;
      expect(c.data?.gear).toBe(next.gear);
      expect(c.data?.inS).toBeLessThanOrEqual(10);
    }
  });

  it('느리게 뛰어도 혼내지 않고, 마지막은 다독이며 끝난다', () => {
    const p = chaos();
    const cues = drive(new LiveCoach(p), p, (i, _t, target) => (p.segments[i]!.kind === 'work' || p.segments[i]!.gear === 'cruise' ? target + 45 : target));
    const slow = cues.filter((c) => c.type === 'too_slow');
    expect(slow.length).toBeGreaterThanOrEqual(3);
    expect(cues.map((c) => c.text).join(' ')).not.toMatch(/엘 |가져가|또 느/);
    for (const c of slow) expect(c.text).not.toMatch(/\d+초|느려|느림/);
    const last = cues[cues.length - 1]!.text;
    expect(saidFrom(last, 'finish_mid') || saidFrom(last, 'finish_hard')).toBe(true);
  });

  it('빠른 구간을 못 따라가면 같은 기어 다음 구간 목표를 실시간으로 늦춘다 (빨라지진 않음)', () => {
    let seed = 1, p = chaos(seed);
    while (p.segments.filter((s) => s.gear === 'tempo').length < 2) p = chaos(++seed);
    const coach = new LiveCoach(p);
    const cues = drive(coach, p, (i, _t, target) => (p.segments[i]!.gear === 'tempo' ? target + 30 : target));
    const adj = cues.filter((c) => c.type === 'adjusted');
    expect(adj.length).toBeGreaterThanOrEqual(1);
    for (const a of adj) expect(Number(a.data!.to)).toBeGreaterThan(Number(a.data!.from));
  });

  it('너무 빠르면 아끼라고, 쉬는 기어에선 쉬라고 한다', () => {
    const p = chaos();
    const cues = drive(new LiveCoach(p), p, (_i, _t, target) => target - 40);
    const fast = cues.filter((c) => c.type === 'too_fast');
    expect(fast.length).toBeGreaterThanOrEqual(3);
    expect(cues.some((c) => c.type === 'too_slow')).toBe(false);
  });

  it('심박 경고는 웃겨도 진짜로 늦추라고 말한다', () => {
    const p = chaos();
    const cues = drive(new LiveCoach(p, { profile: mid }), p, (_i, _t, target) => target);
    expect(cues.some((c) => c.type === 'hr_high')).toBe(false);
    const coach = new LiveCoach(p, { profile: mid });
    const hot: Cue[] = coach.start();
    for (const s of simulate(p, (_i, _t, target) => target, { hr: () => 186 })) hot.push(...coach.push(s));
    const hr = hot.filter((c) => c.type === 'hr_high');
    expect(hr.length).toBeGreaterThanOrEqual(1);
    expect(hr[0]!.text).toMatch(/늦|천천히/);
  });

  it('calm 말투도 고를 수 있다', () => {
    const p = chaos();
    const cues = drive(new LiveCoach(p, { voice: 'calm' }), p, (i, _t, target) => (p.segments[i]!.kind === 'work' ? target + 45 : target));
    expect(cues.every((c) => c.mood === 'neutral' || c.mood === 'urgent')).toBe(true);
    expect(cues.every((c) => linesFor([BASE_PACK], 'roast', 'slow_warn').every((l) => !c.text.includes(l.text)))).toBe(true);
  });

  it('러닝 후 분석에 기어 체인지 성공 횟수가 나오고, 기록이 체력 추정을 부풀리지 않는다', () => {
    const e = createPaceEngine(mid, hist);
    const p = e.chaos({ now: NOW, seed: 42 });
    const coach = e.coach(p);
    drive(coach, p, (_i, _t, target) => target);
    const before = e.fitness(NOW).vdot;
    const { report, record } = e.complete(coach, { id: 'c1', startedAt: NOW - 3600_000, effort: 4 });
    expect(record.type).toBe('chaos');
    expect(report.highlights[0]).toMatch(/기어 체인지 \d+번 중 \d+번 성공/);
    expect(Math.abs(e.fitness(NOW).vdot - before)).toBeLessThan(3);
  });
});

describe('놀리는 멘트 장치', () => {
  const p = chaos();
  const lazy = (i: number, _t: number, target: number) => (p.segments[i]!.kind === 'work' || p.segments[i]!.gear === 'cruise' ? target + 45 : target);

  it('여러 번 느려지면 더 세게가 아니라 더 부드럽게 말한다', () => {
    const cues = drive(new LiveCoach(p), p, lazy);
    const warns = cues.filter((c) => c.type === 'too_slow' && c.data?.kind === 'warn').map((c) => c.text);
    expect(warns.length).toBeGreaterThanOrEqual(3);
    expect(saidFrom(warns[0]!, 'slow_warn')).toBe(true);
    expect(saidFrom(warns[2]!, 'slow_warn_again')).toBe(true);
  });

  it('느리다가 다시 맞추면 제대로 칭찬한다', () => {
    let segStart = -1, cur = -1;
    const cues = drive(new LiveCoach(p), p, (i, t, target) => {
      if (i !== cur) { cur = i; segStart = t; }
      return p.segments[i]!.kind === 'work' && t - segStart < 30 ? target + 40 : target;
    });
    const back = cues.filter((c) => c.type === 'on_pace' && c.data?.comeback === 1);
    expect(back.length).toBeGreaterThanOrEqual(1);
    expect(saidFrom(back[0]!.text, 'back_from_slow')).toBe(true);
  });

  it('시작 시각에 따라 인사가 붙는다', () => {
    const night = new LiveCoach(p, { startHour: 23 }).start()[0]!.text;
    expect(saidFrom(night, 'hello_night')).toBe(true);
    expect(saidFrom(new LiveCoach(p).start()[0]!.text, 'hello_night')).toBe(false);
  });

  it('스플릿은 직전 1킬로와 비교해서 다르게 말한다', () => {
    const cues = drive(new LiveCoach(p), p, (_i, t, target) => target + t / 20);
    const splits = cues.filter((c) => c.type === 'split').map((c) => c.text);
    expect(splits.length).toBeGreaterThanOrEqual(3);
    expect(saidFrom(splits[0]!, 'split_first')).toBe(true);
    expect(splits.slice(1).every((s) => (['split_faster', 'split_slower', 'split_even'] as const).some((m) => saidFrom(s, m)))).toBe(true);
  });
});
