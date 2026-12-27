import { describe, expect, it } from 'vitest';
import { virtualRun } from '../scripts/virtual-runners';
import { LiveCoach, PaceScorer, planChaos, planToday, type Plan, type Sample } from '../src';
import { NOW, simulate } from './helpers';

const profile = { goal: '10k', daysPerWeek: 4 } as const;
const easy = () => planToday([], profile, { now: NOW, forceType: 'easy' });
const chaos = () => planChaos([], profile, { now: NOW, seed: 42 });

const play = (plan: Plan, samples: Sample[]) => {
  const c = new LiveCoach(plan);
  for (const s of samples) c.push(s);
  return c;
};
const score = (plan: Plan, f: (i: number, t: number, p: number) => number) => play(plan, simulate(plan, f)).score()!;

describe('페이스 점수', () => {
  it('기계처럼 정확하면 100.00', () => {
    expect(score(easy(), (_, __, p) => p).total).toBe(100);
    expect(score(chaos(), (_, __, p) => p).total).toBe(100);
  });

  it('벗어난 만큼 끊김 없이 내려가고, 끝은 0', () => {
    const xs = Array.from({ length: 81 }, (_, i) => score(easy(), (_s, _t, p) => p * (1 - i * 0.0025)).total);
    for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeLessThanOrEqual(xs[i - 1]!);
    expect(xs[80]).toBe(0);
    expect(new Set(xs.filter((x) => x > 0 && x < 100)).size).toBeGreaterThan(15);
  });

  it('소수 둘째 자리까지만, 0~100', () => {
    for (let n = 0; n < 200; n++) {
      const x = virtualRun(n).score!.total;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(Math.abs(x * 100 - Math.round(x * 100))).toBeLessThan(1e-6);
    }
  });

  it('평균만 맞춘 지그재그는 안 통한다', () => {
    // 채점 칸(20초)과 박자가 맞는 지그재그. 반 박자 어긋나면 한 칸 안에서 상쇄돼 덜 깎인다 (채점기의 알려진 한계)
    const zig = score(easy(), (_, t, p) => p * (Math.floor((t + 10) / 20) % 2 ? 1.07 : 0.93));
    expect(zig.total).toBeLessThan(30);
    expect(zig.parts.steady).toBeLessThan(zig.parts.drift);
  });

  it('초반에 달리고 후반에 퍼지면 쏠림에서 걸린다', () => {
    const plan = easy();
    const s = score(plan, (_, t, p) => p * (0.94 + 0.12 * (t / plan.estDurationS)));
    expect(s.parts.drift).toBeLessThan(s.parts.steady);
    expect(s.total).toBeLessThan(70);
  });

  it('기어를 바꿔도 한참 뒤에 따라가면 전환에서 걸린다', () => {
    const plan = chaos();
    let at = 0, seg = 0;
    const s = score(plan, (i, t, p) => {
      if (i !== seg) { seg = i; at = t; }
      return i > 0 && t - at < 20 ? plan.segments[i - 1]!.pace : p;
    });
    expect(s.parts.switching).toBeLessThan(s.parts.accuracy);
    expect(s.total).toBeLessThan(80);
  });

  it('언덕에서 같은 힘으로 뛰어도 안 깎이고, 평지에서 똑같이 느리면 깎인다', () => {
    const plan = easy();
    const flat = simulate(plan, (_, __, p) => p * 1.1);
    const hill = flat.map((s) => ({ ...s, alt: s.d * 0.05, altSource: 'baro' as const }));
    expect(play(plan, hill).score()!.total).toBeGreaterThan(85);
    expect(play(plan, flat).score()!.total).toBeLessThan(60);
  });

  it('GPS가 10초씩 끊겨도 거리가 이어지면 점수가 그대로다', () => {
    const plan = easy();
    let held = 0;
    const lossy = simulate(plan, (_, __, p) => p).map((s) => {
      if (s.t % 120 < 110) held = s.d;
      return { ...s, d: held };
    });
    const c = play(plan, lossy);
    expect(c.state().distanceM).toBeGreaterThan(plan.totalDistanceM * 0.95);
    expect(c.score()!.total).toBeGreaterThan(97);
  });

  it('중간에 그만두면 뛴 만큼만 인정, 3분도 안 뛰면 점수 없음', () => {
    const plan = easy();
    const all = simulate(plan, (_, __, p) => p);
    const half = play(plan, all.filter((s) => s.d <= plan.totalDistanceM / 2)).score()!;
    expect(half.total).toBeGreaterThan(70);
    expect(half.total).toBeLessThanOrEqual(80);
    expect(play(plan, all.slice(0, 150)).score()).toBeNull();
  });

  it('화면 시간으로 3분을 넘기면 점수가 나온다 (채점을 쉰 시간 때문에 모자라지 않게)', () => {
    for (const plan of [easy(), chaos()]) {
      const all = simulate(plan, () => 961); // 16'01"로 걷기
      expect(play(plan, all.filter((s) => s.t <= 182)).score()).not.toBeNull();
      expect(play(plan, all.filter((s) => s.t <= 170)).score()).toBeNull();
    }
  });

  it('3분이 지나도 거의 서 있었으면 점수 없음', () => {
    const plan = easy();
    const all = simulate(plan, (_, __, p) => p).filter((s) => s.t <= 300);
    const stop = all[40]!.d;
    expect(play(plan, all.map((s) => ({ ...s, d: Math.min(s.d, stop) }))).score()).toBeNull();
  });

  it('친구이 페이스를 바꾸면 바뀐 목표로 채점한다', () => {
    const ride = (follow: boolean) => {
      const plan = chaos();
      const c = new LiveCoach(plan);
      let d = 0, moved = 0;
      for (let t = 0; t < 3600 && !c.state().finished; t++) {
        c.push({ t, d });
        if (c.friend(moved % 2 ? 'p6' : 'p7', '친구', t).ok) moved++;
        const seg = c.state().segment;
        d += 1000 / (follow || !seg.move ? seg.pace : 330);
      }
      expect(moved).toBeGreaterThan(5);
      return c.score()!.total;
    };
    expect(ride(true)).toBe(100);
    expect(ride(false)).toBeLessThan(90);
  });

  it('일시정지한 시간은 채점하지 않는다', () => {
    const mk = (resume: boolean) => {
      const s = new PaceScorer();
      const band = { fast: 360, slow: 360 };
      let d = 0;
      for (let t = 1; t <= 1500; t++) {
        if (t === 700 && resume) s.resume(t);
        if (t < 640 || t > 700) d += 1000 / 360;
        s.push({ t, d, seg: 0, pace: 360, band, tolerance: 10 });
      }
      return s.result(1)!.total;
    };
    expect(mk(true)).toBe(100);
    expect(mk(false)).toBeLessThan(90);
  });

  it('가상 러너 분포: 100점은 1000명 중 1명쯤, 높을수록 드물다', () => {
    const N = 10_000;
    const xs = Array.from({ length: N }, (_, n) => virtualRun(200_000 + n).score?.total ?? 0);
    const share = (min: number) => xs.filter((x) => x >= min).length / N;
    expect(share(100)).toBeGreaterThan(0.0002);
    expect(share(100)).toBeLessThan(0.0025);
    expect(share(99)).toBeLessThan(0.008);
    expect(share(95)).toBeLessThan(0.035);
    expect(share(90)).toBeGreaterThan(0.04);
    expect(share(90)).toBeLessThan(0.1);
    expect(share(60)).toBeGreaterThan(0.5);
    expect(share(60)).toBeLessThan(0.68);
  }, 60_000);
});
