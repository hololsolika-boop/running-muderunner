import { describe, expect, it } from 'vitest';
import { GEAR_INFO, planChaos } from '../src/chaos';
import { cleanFriendName, FRIEND_RULES, LiveCoach } from '../src/coach';
import { createPaceEngine } from '../src/engine';
import { planToday } from '../src/planner';
import * as roast from '../src/roast';
import type { Cue, Plan, Profile, Sample } from '../src/types';
import { NOW, run } from './helpers';

const mid: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4, restingHr: 55, maxHr: 190 };
const hist = [2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3));
const plan = (): Plan => planChaos(hist, mid, { now: NOW, seed: 42 });

/** 코치가 지금 시키는 목표 페이스를 정확히 따라 뛰는 러너 */
function runner(coach: LiveCoach) {
  let t = 0, d = 0;
  const cues: Cue[] = [...coach.start()];
  const step = (sec: number, hr?: (t: number) => number) => {
    for (let k = 0; k < sec && !coach.state().finished; k++) {
      t += 1;
      d += 1000 / coach.state().targetPace;
      const s: Sample = { t, d };
      if (hr) s.hr = hr(t);
      cues.push(...coach.push(s));
    }
  };
  /** 쉬운 기어(빠른 기어 아님)에 있을 때까지 */
  const toEasy = () => {
    for (let k = 0; k < 1200; k++) {
      const g = coach.state().segment.gear;
      const seg = coach.state().segment;
      if (seg.kind !== 'warmup' && seg.kind !== 'cooldown' && g && !GEAR_INFO[g].hard && coach.friendStatus().attack === null) return;
      step(1);
    }
    throw new Error('쉬운 기어를 못 찾음');
  };
  return { step, toEasy, cues, get t() { return t; } };
}

describe('친구 조종 모드', () => {
  it('멧돼지 풀기: 지금 바로 전력질주로 바뀌고, 친구 이름으로 놀리고, 뒤에 회복이 붙는다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    const before = coach.plan.segments.length;
    const res = coach.friend('boar', '민수', r.t);
    expect(res.ok).toBe(true);
    expect(res.cues).toHaveLength(1);
    const cue = res.cues[0]!;
    expect(cue.type).toBe('friend');
    expect(cue.text).toContain('민수');
    expect(cue.interrupt).toBe(true);
    expect(cue.data?.move).toBe('boar');
    const st = coach.state();
    expect(st.segment.gear).toBe('sprint');
    expect(coach.plan.segments.length).toBeGreaterThanOrEqual(before + 2);
    const next = coach.plan.segments[st.segmentIndex + 1]!;
    expect(next.gear).toBe('crawl');
    expect(next.durationS!).toBeGreaterThanOrEqual(FRIEND_RULES.recoveryS - 5);
    // 끝까지 뛰면 정상 완주
    r.step(4000);
    expect(coach.state().finished).toBe(true);
    expect(r.cues.some((c) => c.type === 'finish')).toBe(true);
  });

  it('조사를 받침에 맞게 붙인다', () => {
    expect(roast.josa('민수', '이', '가')).toBe('민수가');
    expect(roast.josa('지민', '이', '가')).toBe('지민이');
    expect(roast.josa('지민', '은', '는')).toBe('지민은');
    expect(roast.josa('Mike', '이', '가')).toBe('Mike가');
  });

  it('원래 플랜은 건드리지 않는다 (코치가 복사본을 씀)', () => {
    const p = plan();
    const n = p.segments.length;
    const coach = new LiveCoach(p, { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    expect(coach.friend('police', '지민', r.t).ok).toBe(true);
    expect(p.segments.length).toBe(n);
    expect(coach.state().segment.gear).toBe('fast');
  });

  it('워밍업 중, 연속 누르기, 횟수 초과는 막는다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(30);
    expect(coach.friend('boar', '민수', r.t)).toMatchObject({ ok: false, reason: 'warmup' });
    r.step(200);
    r.toEasy();
    expect(coach.friend('boar', '민수', r.t).ok).toBe(true);
    // 바로 또 누르면: 너무 자주 (전력질주 중이라도 횟수·간격 먼저)
    const again = coach.friend('boar', '민수', r.t + 1);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('too_soon');
    expect(again.text).toMatch(/\d+초 뒤/);
    let ok = 1;
    for (let k = 0; k < 6 && ok < 3; k++) {
      r.toEasy();
      if (coach.friend('boar', '민수', r.t).ok) ok++;
    }
    expect(ok).toBe(3);
    // 4번째는 횟수 초과 (앞 규칙에 먼저 걸리지 않을 때까지 기다림)
    let res = coach.friend('boar', '민수', r.t);
    for (let k = 0; k < 200 && res.reason !== 'limit'; k++) { r.step(1); res = coach.friend('boar', '민수', r.t); }
    expect(res.reason).toBe('limit');
    expect(coach.friendStatus().attacksLeft).toBe(0);
  });

  it('빠른 기어 중이거나 직후 회복 중이면 공격은 무시하고, 봐주기는 된다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    expect(coach.friend('boar', '민수', r.t).ok).toBe(true);
    expect(coach.friendStatus(r.t + FRIEND_RULES.gapS).attack).toBe('hard_now');
    // 전력질주 끝나고 회복 들어간 직후
    for (let k = 0; k < 200 && coach.state().segment.gear === 'sprint'; k++) r.step(1);
    r.step(FRIEND_RULES.gapS);
    const s = coach.friendStatus();
    expect(['recovering', null]).toContain(s.attack);
    // 봐주기: 지금 바로 쉬는 기어
    const m = coach.friend('mercy', '지민', r.t);
    expect(m.ok).toBe(true);
    expect(m.text).toContain('지민');
    expect(coach.state().segment.gear).toBe('crawl');
  });

  it('심박이 높으면 공격을 무시한다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    r.step(25, () => 185); // 최대심박 190의 85% 넘김
    const g = coach.state().segment.gear;
    if (g && !GEAR_INFO[g].hard) expect(coach.friend('boar', '민수', r.t).reason).toBe('hr_high');
  });

  it('빠른 기어 비율 상한을 넘기게 만들면 막는다', () => {
    const p = plan();
    // 빠른 기어가 이미 많은 플랜
    p.segments = p.segments.map((s, i) => (s.kind === 'steady' && i % 2 === 0 ? { ...s, gear: 'tempo' as const } : s));
    const coach = new LiveCoach(p, { profile: mid });
    const st = coach.friendStatus(600);
    expect(['hard_cap', 'hard_now', 'recovering', 'warmup']).toContain(st.attack);
  });

  it('미친 페이스 룰렛이 아니면 못 쓴다', () => {
    const p = planToday(hist, mid, { now: NOW, forceType: 'easy' });
    const coach = createPaceEngine(mid, hist).coach(p);
    expect(coach.friend('boar', '민수', 500).reason).toBe('not_chaos');
  });

  it('calm 말투에서도 친구 이름을 말한다', () => {
    const coach = new LiveCoach(plan(), { profile: mid, voice: 'calm' });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    const res = coach.friend('mercy', '하늘', r.t);
    expect(res.text).toContain('하늘이');
  });

  it('친구 이름은 짧게 정리하고, 비면 익명', () => {
    expect(cleanFriendName('  김   민수  ')).toBe('김 민수');
    expect(cleanFriendName('아주아주아주긴이름입니다')).toHaveLength(8);
    expect(cleanFriendName('{n}<b>')).toBe('nb');
    expect(cleanFriendName('')).toBe('익명의 친구');
    expect(cleanFriendName(undefined)).toBe('익명의 친구');
  });

  it('친구 멘트도 외모·나이·성별을 건드리지 않는다', () => {
    const all = [...roast.FRIEND_ATTACK.sprint, ...roast.FRIEND_ATTACK.fast, ...roast.FRIEND_MERCY].join(' ');
    expect(all).not.toMatch(/뚱|살 빼|못생|늙|아줌마|아저씨|여자가|남자가/);
  });
});
