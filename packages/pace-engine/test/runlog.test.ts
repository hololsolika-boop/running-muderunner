import { describe, expect, it } from 'vitest';
import { LiveCoach, planChaos, planToday, replay, StopDetector, type Plan, type Profile, type RunEvent, type StopFix } from '../src';
import { NOW, simulate } from './helpers';

const profile: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4 };
const opts = { profile, startHour: 9, voice: 'roast' as const };
const M = 1 / 111_195; // 위도 1m

function fixes(parts: Array<[sec: number, speed: number]>, o: { speed?: boolean; jitterM?: number; from?: number; at?: number } = {}): StopFix[] {
  const out: StopFix[] = [];
  let ts = o.from ?? 0, y = o.at ?? 0, k = 1;
  for (const [sec, v] of parts) for (let i = 0; i < sec; i++) {
    ts += 1000; y += v; k = (k * 16807) % 2147483647;
    const j = ((k / 2147483647) * 2 - 1) * (o.jitterM ?? 0);
    out.push({ lat: 37.5 + (y + j) * M, lng: 127, ts, acc: 8, speed: o.speed === false ? null : v });
  }
  return out;
}
const feed = (d: StopDetector, fs: StopFix[]) => fs.flatMap((f) => { const r = d.push(f); return r ? [[r, f.ts / 1000]] : []; });

describe('자동 일시정지', () => {
  it('신호등에 서면 6초 뒤 멈추고, 다시 뛰면 바로 이어 간다', () => {
    const [stop, go] = feed(new StopDetector(), fixes([[30, 2.8], [40, 0], [20, 2.8]], { jitterM: 1 }));
    expect(stop![0]).toBe('stop');
    expect(stop![1]).toBeLessThanOrEqual(38);
    expect(go![0]).toBe('go');
    expect(go![1]).toBeGreaterThan(70);
    expect(go![1]).toBeLessThanOrEqual(74);
  });
  it('기기 속도가 없어도 된다', () => {
    const r = feed(new StopDetector(), fixes([[30, 2.8], [40, 0], [20, 2.8]], { speed: false, jitterM: 1 }));
    expect(r.map((x) => x[0])).toEqual(['stop', 'go']);
  });
  it('천천히 걸어도 안 멈춘다', () => {
    expect(feed(new StopDetector(), fixes([[30, 2.5], [120, 0.9]]))).toEqual([]);
    expect(feed(new StopDetector(), fixes([[30, 2.5], [120, 0.9]], { speed: false }))).toEqual([]);
  });
  it('출발 전이나 실내처럼 움직인 적이 없으면 안 멈춘다', () => {
    expect(feed(new StopDetector(), fixes([[300, 0]], { jitterM: 3 }))).toEqual([]);
  });
  it('GPS가 끊긴 건 멈춘 게 아니다', () => {
    const d = new StopDetector();
    const run = fixes([[30, 2.8]]);
    expect(feed(d, run)).toEqual([]);
    expect(feed(d, fixes([[20, 2.8]], { from: 60_000, at: 160 }))).toEqual([]);
  });
  it('서 있는 동안 GPS가 조금 흔들려도 다시 출발한 걸로 안 본다', () => {
    expect(feed(new StopDetector(), fixes([[30, 2.8], [300, 0]], { jitterM: 2.5 })).map((x) => x[0])).toEqual(['stop']);
  });
  it('직접 다시 시작하면 움직이기 전까지 다시 안 멈춘다', () => {
    const d = new StopDetector();
    feed(d, fixes([[30, 2.8], [10, 0]]));
    d.reset();
    expect(feed(d, fixes([[60, 0]], { from: 100_000 }))).toEqual([]);
  });
});

describe('꺼진 러닝 되살리기', () => {
  const plans: Array<[string, Plan]> = [
    ['AI 플랜', planToday([], profile, { now: NOW, weekday: 3, forceType: 'interval' })],
    ['룰렛', planChaos([], profile, { now: NOW, seed: 42 })],
  ];
  it.each(plans)('%s: 기록을 다시 들려주면 점수·보고서·다음 말까지 똑같다', (_n, plan) => {
    const samples = simulate(plan, (_i, t, p) => p + Math.sin(t / 40) * 25);
    const cut = Math.floor(samples.length * 0.6);
    const live = new LiveCoach(plan, opts);
    const log: RunEvent[] = [];
    live.start();
    samples.slice(0, cut).forEach((s, i) => {
      live.push(s); log.push(['s', s.t, s.d]);
      log.push(['p', 37.5 + s.d * M, 127, s.t, 8, 10, i % 2 ? 'baro' : 'gps']);
      if (i === 200) { live.breakTrack(); log.push(['b']); }
      if (i === 400 && live.friend('boar', '민수').ok) log.push(['f', 'boar', '민수']);
    });
    const back = new LiveCoach(JSON.parse(JSON.stringify(plan)), opts);
    const r = replay(back, JSON.parse(JSON.stringify(log)));
    expect(r.t).toBe(samples[cut - 1]!.t);
    expect(r.d).toBe(samples[cut - 1]!.d);
    expect(r.track.map((x) => x.length)).toEqual([201, cut - 201]);
    expect(r.altPoints.all).toBe(cut);
    expect(back.state()).toEqual(live.state());
    expect(back.report()).toEqual(live.report());
    for (const s of samples.slice(cut)) expect(back.push(s)).toEqual(live.push(s));
    expect(back.report()).toEqual(live.report());
  });

  it('서 있다가 다시 뛰어도 곧바로 느리다고 하지 않는다', () => {
    const plan = planToday([], profile, { now: NOW, weekday: 3, forceType: 'easy' });
    const pace = plan.segments.find((s) => s.kind === 'steady')?.pace ?? plan.segments[0]!.pace;
    const c = new LiveCoach(plan, opts);
    c.start();
    let t = 0, d = 0;
    const go = (sec: number, p: number | null) => { const out = []; for (let i = 0; i < sec; i++) { t++; if (p) d += 1000 / p; out.push(...c.push({ t, d })); } return out; };
    go(900, pace); go(6, null);
    c.breakTrack();
    expect(go(40, pace).filter((x) => x.type === 'too_slow')).toEqual([]);
  });
});
