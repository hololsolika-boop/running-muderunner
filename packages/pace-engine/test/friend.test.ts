import { describe, expect, it } from 'vitest';
import { GEAR_INFO, planChaos } from '../src/chaos';
import { cleanFriendName, FRIEND_RULES, LiveCoach } from '../src/coach';
import { createPaceEngine } from '../src/engine';
import { FRIEND_PACES } from '../src/friend-pace';
import { planToday } from '../src/planner';
import type { Cue, FriendMove, Plan, Profile, Sample } from '../src/types';
import { PACES } from '../../../apps/friend-relay/src/paces';
import { NOW, run } from './helpers';

const mid: Profile = { goal: '10k', daysPerWeek: 4, restingHr: 55, maxHr: 190 };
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
      if (seg.kind !== 'warmup' && seg.kind !== 'cooldown' && g && !GEAR_INFO[g].hard && coach.friendStatus().no.p3 === null) return;
      step(1);
    }
    throw new Error('쉬운 기어를 못 찾음');
  };
  return { step, toEasy, cues, get t() { return t; } };
}

describe('친구 조종 모드', () => {
  it('버튼 목록이 웹 페이지와 앱에서 같다', () => {
    expect(PACES).toEqual(FRIEND_PACES.map(({ gear: _gear, ...p }) => p));
  });

  it('3분 페이스: 바로 바뀌고, 이름으로 놀리고, 30초 뒤 회복이 붙고, 원래 구간으로 돌아온다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    const was = coach.state();
    const res = coach.friend('p3', '민수', r.t);
    expect(res.ok).toBe(true);
    expect(res.cues).toHaveLength(1);
    const cue = res.cues[0]!;
    expect(cue.type).toBe('friend');
    expect(cue.text).toContain('민수의 공격!');
    expect(cue.text).toContain('목표 3분.');
    expect(cue.clips![0]).toEqual({ tts: '민수의 공격!' }); // 이름만 기기 음성, 나머지는 녹음
    expect(cue.clips!.slice(1).every((x) => 'id' in x)).toBe(true);
    expect(cue.interrupt).toBe(true);
    expect(cue.data?.gearName).toBe('인간 포기');
    expect(coach.state().targetPace).toBe(180);
    r.step(31);
    expect(coach.state().segment.gear).toBe('crawl');
    expect(coach.state().segment.move).toBeUndefined();
    r.step(62);
    expect(coach.state().segment.label).toBe(was.segment.label);
    expect(coach.state().targetPace).toBe(was.targetPace);
    r.step(4000);
    expect(coach.state().finished).toBe(true);
    expect(r.cues.some((c) => c.type === 'finish')).toBe(true);
  });

  it('무엇을 누르든, 목표보다 느리게 뛰든 빠르게 뛰든 30초에 끝난다', () => {
    for (const { move, pace } of FRIEND_PACES) for (const real of [250, 330, 480, 800]) {
      const coach = new LiveCoach(plan(), { profile: mid });
      const r = runner(coach);
      r.step(200);
      r.toEasy();
      expect(coach.friend(move, '민수', r.t).ok, move).toBe(true);
      expect(coach.state().targetPace).toBe(pace);
      let { distanceM: d } = coach.state();
      let sec = 0;
      while (coach.state().segment.move && sec < 200) { sec++; d += 1000 / real; coach.push({ t: r.t + sec, d }); }
      expect(sec, `${move} ${real}`).toBe(30);
      const sum = coach.plan.segments.reduce((x, s) => x + s.distanceM, 0);
      expect(coach.plan.totalDistanceM).toBeCloseTo(sum, 3);
    }
  });

  it('3분 페이스도 못 따라가면 잡는다 (점수가 깎이니 말해 준다)', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    coach.friend('p3', '민수', r.t);
    let { distanceM: d } = coach.state();
    const said: Cue[] = [];
    for (let k = 1; k <= 29; k++) { d += 1000 / 300; said.push(...coach.push({ t: r.t + k, d })); }
    expect(said.some((c) => c.type === 'too_slow')).toBe(true);
  });

  it('느린 페이스는 선물이고, 러닝 거리를 늘리지 않는다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    const total = coach.plan.totalDistanceM;
    expect(coach.friend('p12', '지민', r.t).text).toContain('지민의 선물!');
    expect(Math.abs(coach.plan.totalDistanceM - total)).toBeLessThanOrEqual(50);
  });

  it('원래 플랜은 건드리지 않는다 (코치가 복사본을 씀)', () => {
    const p = plan();
    const n = p.segments.length;
    const coach = new LiveCoach(p, { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    expect(coach.friend('p4', '지민', r.t).ok).toBe(true);
    expect(p.segments.length).toBe(n);
    expect(coach.state().segment.move).toBe('p4');
  });

  it('워밍업 중, 연속 누르기는 막는다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(30);
    expect(coach.friend('p3', '민수', r.t)).toMatchObject({ ok: false, reason: 'warmup' });
    r.step(200);
    r.toEasy();
    expect(coach.friend('p3', '민수', r.t).ok).toBe(true);
    // 바로 또 누르면: 너무 자주 (전력질주 중이라도 횟수·간격 먼저)
    const again = coach.friend('p3', '민수', r.t + 1);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('too_soon');
    expect(again.text).toMatch(/\d+초 뒤/);
  });

  it('사람들이 쉬지 않고 눌러도: 60초에 하나, 횟수 안에서만 먹히고, 러닝은 끝난다', () => {
    for (const moves of [['p3', 'p4', 'p5', 'p6', 'p7', 'p12'], ['p12'], ['p3']] as FriendMove[][]) {
      const coach = new LiveCoach(plan(), { profile: mid });
      const r = runner(coach);
      const at: number[] = [];
      let k = 0;
      while (!coach.state().finished && r.t < 7200) {
        const free = coach.friendStatus().gapS === 0;
        const left = coach.friendStatus().attacksLeft;
        if (coach.friend(moves[k++ % moves.length]!, '민수', r.t).ok) {
          expect(free).toBe(true);
          expect(left - coach.friendStatus().attacksLeft).toBeLessThanOrEqual(1);
          at.push(r.t);
          expect(coach.friendStatus(r.t).gapS).toBe(FRIEND_RULES.gapS);
        }
        r.step(1);
      }
      expect(coach.state().finished).toBe(true);
      expect(at.length).toBeGreaterThan(2);
      expect(Math.min(...at.slice(1).map((t, i) => t - at[i]!))).toBeGreaterThanOrEqual(FRIEND_RULES.gapS);
      if (moves.length === 1 && moves[0] === 'p3') expect(at.length).toBeLessThanOrEqual(FRIEND_RULES.attacks);
    }
  });

  it('빠른 구간 직후 회복 중이면 빠른 페이스는 무시하고, 12분은 된다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    expect(coach.friend('p3', '민수', r.t).ok).toBe(true);
    r.step(FRIEND_RULES.gapS);
    expect(coach.friendStatus().no.p3).toBe('recovering');
    expect(coach.friendStatus().no.p12).toBeNull();
    const m = coach.friend('p12', '지민', r.t);
    expect(m.ok).toBe(true);
    expect(m.text).toContain('지민');
    expect(coach.state().targetPace).toBe(720);
  });

  it('심박이 높으면 공격을 무시한다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    r.step(25, () => 185); // 최대심박 190의 85% 넘김
    const g = coach.state().segment.gear;
    if (g && !GEAR_INFO[g].hard) expect(coach.friend('p3', '민수', r.t).reason).toBe('hr_high');
  });

  it('빠른 기어 비율 상한을 넘기게 만들면 막는다', () => {
    const p = plan();
    // 빠른 기어가 이미 많은 플랜
    p.segments = p.segments.map((s, i) => (s.kind === 'steady' && i % 2 === 0 ? { ...s, gear: 'tempo' as const } : s));
    const coach = new LiveCoach(p, { profile: mid });
    const st = coach.friendStatus(600);
    expect(['hard_cap', 'hard_now', 'recovering', 'warmup']).toContain(st.no.p3);
  });

  it('AI 추천에서도 된다: 30초 뒤 돌아오고, 뛰기로 한 거리는 안 늘어난다', () => {
    for (const type of ['easy', 'interval', 'long'] as const) for (const move of ['p3', 'p6', 'p12'] as const) {
      const p = planToday(hist, mid, { now: NOW, forceType: type });
      const coach = createPaceEngine(mid, hist).coach(p);
      const r = runner(coach);
      const at = `${type} ${move}`;
      for (let k = 0; k < 2000 && coach.friendStatus().no[move] !== null; k++) r.step(1);
      const was = coach.state();
      expect(coach.friend(move, '민수', r.t).ok, at).toBe(true);
      expect(coach.state().segment.move, at).toBe(move);
      r.step(31);
      expect(coach.state().segment.move, at).toBeUndefined();
      if (move === 'p3') { expect(coach.state().segment.gear, at).toBe('crawl'); r.step(62); }
      expect([coach.state().segment.label, coach.state().targetPace], at).toEqual([was.segment.label, was.targetPace]);
      r.step(20000);
      expect(coach.state().finished, at).toBe(true);
      expect(Math.abs(coach.state().distanceM - p.totalDistanceM), at).toBeLessThan(120);
      const rec = coach.toRunRecord({ id: 'a', startedAt: NOW });
      expect(rec.segments!.filter((s) => s.kind === 'work').length, at).toBeLessThanOrEqual(p.segments.filter((s) => s.kind === 'work').length + 1);
    }
  });

  it('그냥 뛰기에서도 된다. 페이스를 안 정했으면 지금 속도보다 빠를 때 공격이고, 끝나면 다시 조용하다', () => {
    const e = createPaceEngine(mid, hist);
    for (const pace of [330, null]) {
      const coach = e.coach(e.free(pace));
      let t = 0, d = 0;
      const cues: Cue[] = [];
      const go = (sec: number, real: number) => { for (let k = 0; k < sec; k++) { t++; d += 1000 / real; cues.push(...coach.push({ t, d })); } };
      go(100, 330);
      expect(coach.friend('p5', '민수', t).reason).toBe('warmup');
      go(100, 330);
      expect(coach.friend('p5', '민수', t).text).toContain('민수의 공격!');
      go(29, 330);
      expect(coach.state().targetPace).toBe(300);
      cues.length = 0;
      go(120, 330);
      expect(coach.state().segment.anyPace).toBe(pace === null ? true : undefined);
      expect(cues.filter((c) => c.text.includes('출발.'))).toEqual([]);
      if (pace === null) {
        cues.length = 0;
        go(200, 250);
        expect(cues.filter((c) => c.type === 'too_fast')).toEqual([]);
      } else expect(coach.state().targetPace).toBe(330);
    }
  });

  it('calm 말투에서도 친구 이름을 말한다', () => {
    const coach = new LiveCoach(plan(), { profile: mid, voice: 'calm' });
    const r = runner(coach);
    r.step(200);
    r.toEasy();
    const res = coach.friend('p12', '하늘', r.t);
    expect(res.text).toContain('하늘의 선물!');
  });

  it('친구 이름은 짧게 정리하고, 비면 익명', () => {
    expect(cleanFriendName('  김   민수  ')).toBe('김 민수');
    expect(cleanFriendName('아주아주아주긴이름입니다')).toHaveLength(8);
    expect(cleanFriendName('{n}<b>')).toBe('nb');
    expect(cleanFriendName('')).toBe('익명의 친구');
    expect(cleanFriendName(undefined)).toBe('익명의 친구');
  });

  it('예전 앱 기록에 남은 없어진 버튼은 조용히 무시한다', () => {
    const coach = new LiveCoach(plan(), { profile: mid });
    const r = runner(coach);
    r.step(400);
    expect(coach.friend('boar' as FriendMove, '민수', r.t).ok).toBe(false);
  });

  describe('남이 바꾼 페이스도 점수에 들어간다', () => {
    /** 정해진 시각마다 페이스를 바꾸고, 바뀐 구간에서만 목표의 k배로 뛴다 */
    const play = (move: FriendMove, k: number) => {
      const coach = new LiveCoach(planToday(hist, mid, { now: NOW, forceType: 'easy' }), { profile: mid });
      const cues: Cue[] = [...coach.start()];
      let d = 0, ok = 0;
      for (let t = 1; t < 5400 && !coach.state().finished; t++) {
        const seg = coach.state().segment;
        d += 1000 / (coach.state().targetPace * (seg.move ? k : 1));
        cues.push(...coach.push({ t, d }));
        if (t % 240 === 0 && coach.friend(move, '민수', t).ok) ok++;
      }
      expect(ok, move).toBeGreaterThan(2);
      return { total: coach.score()!.total, cues };
    };

    it('3분부터 12분까지 다 맞추면 100, 느려도 빨라도 깎인다', () => {
      for (const { move: id } of FRIEND_PACES) {
        const good = play(id, 1).total;
        expect(good, id).toBe(100);
        expect(play(id, 1.35).total, `${id} 느림`).toBeLessThan(80);
        expect(play(id, 0.75).total, `${id} 빠름`).toBeLessThan(80);
      }
    });

    it('3분을 못 따라가면 코치도 잡는다', () => {
      expect(play('p3', 1).cues.some((c) => c.type === 'too_slow')).toBe(false);
      expect(play('p3', 1.5).cues.some((c) => c.type === 'too_slow')).toBe(true);
    });
  });
});
