import { describe, expect, it } from 'vitest';
import { LiveCoach } from '../src/coach';
import { PaceCorrector, severityOf, type Correction } from '../src/corrector';
import { planToday } from '../src/planner';
import type { Cue, Profile } from '../src/types';
import { NOW, run, simulate } from './helpers';

/** 1초마다 pace(t)를 넣고 나온 교정을 모은다 */
function feed(paceAt: (t: number) => number, until: number, target = 360, tol = 10, c = new PaceCorrector()) {
  const out: Array<Correction & { t: number }> = [];
  for (let t = 0; t <= until; t++) {
    const r = c.update(t, paceAt(t), target, tol);
    if (r) out.push({ ...r, t });
  }
  return out;
}
const gaps = (xs: { t: number }[]) => xs.slice(1).map((x, i) => x.t - xs[i]!.t);

describe('적응형 교정 루프', () => {
  it('벗어난 정도로 심각도를 나눈다 (허용 오차 10초 기준)', () => {
    expect(severityOf(8, 10)).toBeNull();
    expect(severityOf(15, 10)).toBe('mild');
    expect(severityOf(30, 10)).toBe('medium');
    expect(severityOf(50, 10)).toBe('severe');
  });

  it('많이 벗어나면 5초, 좀이면 7초, 살짝이면 9초마다 다시 말한다', () => {
    expect(new Set(gaps(feed(() => 410, 60)))).toEqual(new Set([5]));
    expect(new Set(gaps(feed(() => 390, 60)))).toEqual(new Set([7]));
    expect(new Set(gaps(feed(() => 375, 60)))).toEqual(new Set([9]));
  });

  it('첫 경고는 3초 이상 벗어나 있어야 한다 (GPS 흔들림 무시)', () => {
    const blip = feed((t) => (t >= 10 && t < 12 ? 420 : 360), 40);
    expect(blip).toHaveLength(0);
    const real = feed((t) => (t >= 10 ? 420 : 360), 20);
    expect(real[0]!.t).toBe(13);
    expect(real[0]!.kind).toBe('warn');
    expect(real[0]!.dir).toBe('slow');
  });

  it('목표 쪽으로 다가오고 있으면 다그치지 않고 "조금만 더"', () => {
    // 60초 느리다가 매초 3초씩 좋아짐
    const out = feed((t) => Math.max(360, 420 - Math.max(0, t - 5) * 3), 30);
    expect(out[0]!.kind).toBe('warn');
    expect(out.some((x) => x.kind === 'closing')).toBe(true);
  });

  it('느리다고 했더니 너무 빨라지면 바로 "너무 갔어"', () => {
    const out = feed((t) => (t < 10 ? 420 : 320), 20);
    const o = out.find((x) => x.kind === 'overshoot')!;
    expect(o.dir).toBe('fast');
    expect(o.t).toBeLessThanOrEqual(13);
  });

  it('다시 맞으면 4초 뒤 한 번만 칭찬', () => {
    const out = feed((t) => (t < 10 ? 420 : 362), 60);
    const back = out.filter((x) => x.kind === 'back');
    expect(back).toHaveLength(1);
    expect(back[0]!.t).toBe(14);
  });

  it('더 나빠지면 차례를 안 기다리고 바로 말한다', () => {
    const out = feed((t) => (t < 10 ? 375 : 420), 20);
    expect(out[0]!.severity).toBe('mild');
    expect(out[1]!.severity).toBe('severe');
    expect(out[1]!.t - out[0]!.t).toBeLessThan(9);
  });

  it('간격은 바꿀 수 있다', () => {
    const c = new PaceCorrector({ intervals: { mild: 15, medium: 10, severe: 4 } });
    expect(new Set(gaps(feed(() => 420, 40, 360, 10, c)))).toEqual(new Set([4]));
  });
});

describe('코치에 붙은 교정 루프', () => {
  const mid: Profile = { goal: '10k', daysPerWeek: 4 };
  const plan = planToday([2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3)), mid, { now: NOW, weekday: 3, forceType: 'easy' });
  const main = plan.segments.findIndex((s) => s.kind === 'steady');
  const drive = (coach: LiveCoach, pace: (i: number, t: number, target: number) => number): Cue[] => {
    const cues = coach.start();
    for (const s of simulate(plan, pace)) cues.push(...coach.push(s));
    return cues;
  };
  // 본런 앞 2분은 40초 느리다가 그 뒤 정상
  let start = -1;
  const lateThenOk = (i: number, t: number, target: number) => {
    if (i !== main) return target;
    if (start < 0) start = t;
    return t - start < 120 ? target + 40 : target;
  };

  it('느리게 뛰는 동안 5~9초마다 교정하고, 맞추면 칭찬', () => {
    start = -1;
    const cues = drive(new LiveCoach(plan, { autoAdjust: false }), lateThenOk);
    const slow = cues.filter((c) => c.type === 'too_slow' || c.type === 'closing');
    expect(slow.length).toBeGreaterThanOrEqual(8);
    for (const g of gaps(slow)) { expect(g).toBeGreaterThanOrEqual(3); expect(g).toBeLessThanOrEqual(11); }
    expect(cues.some((c) => c.type === 'on_pace')).toBe(true);
  });

  it('교정 멘트에는 효과음 방향과 끊기 표시가 붙는다', () => {
    start = -1;
    const cues = drive(new LiveCoach(plan), lateThenOk);
    const s = cues.find((c) => c.type === 'too_slow')!;
    expect(s.tone).toBe('speed_up');
    expect(s.interrupt).toBe(true);
    expect(cues.find((c) => c.type === 'on_pace')!.tone).toBe('good');
  });

  it('반복 교정은 짧다 (1~2초 안에 말할 길이)', () => {
    start = -1;
    const cues = drive(new LiveCoach(plan, { voice: 'roast' }), lateThenOk);
    const repeats = cues.filter((c) => (c.type === 'too_slow' || c.type === 'closing') && c.data?.kind !== 'warn');
    expect(repeats.length).toBeGreaterThan(3);
    for (const r of repeats) expect(r.text.length).toBeLessThanOrEqual(22);
  });

  it('욕 모드는 고른 사람만: 기본 말투엔 욕이 없다', () => {
    start = -1;
    const roastText = drive(new LiveCoach(plan, { voice: 'roast' }), lateThenOk).map((c) => c.text).join(' ');
    expect(roastText).not.toMatch(/시발|씨|존나/);
    start = -1;
    const spicyText = drive(new LiveCoach(plan, { voice: 'spicy' }), lateThenOk).map((c) => c.text).join(' ');
    expect(spicyText).toMatch(/시발|존나|아 씨/);
  });

  it('워밍업·쿨다운은 느려도 잔소리 안 함', () => {
    const cues = drive(new LiveCoach(plan), (i, _t, target) => (plan.segments[i]!.kind === 'warmup' || plan.segments[i]!.kind === 'cooldown' ? target + 60 : target));
    expect(cues.some((c) => c.type === 'too_slow')).toBe(false);
  });

  it('스스로 맞춰 가는 중이면 잠깐 참고, 계속 안 맞으면 말한다', () => {
    const c = new PaceCorrector();
    const said: number[] = [];
    for (let t = 0; t < 20; t++) if (c.update(t, 380, 330, 10, { soon: 335 })) said.push(t);
    expect(said[0]).toBeGreaterThanOrEqual(6);
    expect(said.length).toBeGreaterThan(0);
  });

  it('GPS가 못 미더우면 조금 벗어난 걸로는 말 안 하다가, 계속 벗어나 있으면 말한다', () => {
    const first = (doubt: number) => {
      const c = new PaceCorrector();
      for (let t = 0; t < 40; t++) if (c.update(t, 345, 330, 10, { doubt })) return t;
      return Infinity;
    };
    expect(first(20)).toBeGreaterThan(first(0));
    expect(first(20)).toBeLessThan(20);
  });
});
