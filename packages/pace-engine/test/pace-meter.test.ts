import { describe, expect, it } from 'vitest';
import { LiveCoach, PaceMeter, planFree, SteadyPace } from '../src';
import { NOW, rng } from './helpers';

/** 1초마다 pace(t)로 달린다. noise: 속도가 매초 흔들리는 비율 */
function feed(m: PaceMeter, secs: number, pace: (t: number) => number, noise = 0) {
  const r = rng(11), out: Array<number | null> = [];
  let d = 0;
  for (let t = 0; t <= secs; t++) {
    if (t) d += (1000 / pace(t)) * (1 + (r() * 2 - 1) * noise);
    m.push(t, d);
    out.push(m.pace());
  }
  return out;
}

describe('지금 페이스 재기', () => {
  it('고르게 뛰면 그 페이스가 나온다', () => {
    expect(feed(new PaceMeter(), 60, () => 360)[60]).toBeCloseTo(360, 0);
  });
  it('속도가 매초 15%씩 흔들려도 몇 초 안에서만 움직인다', () => {
    const got = feed(new PaceMeter(), 600, () => 360, 0.15).slice(40) as number[];
    expect(Math.max(...got) - Math.min(...got)).toBeLessThan(30);
  });
  it('페이스를 확 바꾸면 15초 안에 따라간다', () => {
    for (const [a, b] of [[420, 270], [270, 420], [180, 360]] as const) {
      const got = feed(new PaceMeter(), 140, (t) => (t <= 100 ? a : b));
      expect(Math.abs(got[115]! - b)).toBeLessThan(Math.abs(a - b) * 0.2);
    }
  });
  it('3분처럼 확 바꾸면 10초 남짓이면 거의 맞게 나온다', () => {
    for (const [a, b] of [[360, 180], [420, 240]] as const) {
      const got = feed(new PaceMeter(), 140, (t) => (t <= 100 ? a : b), 0.05);
      expect(Math.abs(got[112]! - b)).toBeLessThan(b * 0.08);
    }
  });
  it('조금만 바꿔도(6분에서 5분 20초) 25초 안에 따라간다', () => {
    const got = feed(new PaceMeter(), 160, (t) => (t <= 100 ? 360 : 320), 0.05);
    expect(Math.abs(got[125]! - 320)).toBeLessThan(12);
  });
  it('빨라지는 중이면 앞을 내다보고, 고르게 뛰면 그대로다', () => {
    const m = new PaceMeter();
    let d = 0;
    for (let t = 0; t <= 60; t++) { d += 1000 / 360; m.push(t, d); }
    expect(Math.abs(m.ahead(4)! - m.pace()!)).toBeLessThan(2);
    for (let t = 61; t <= 66; t++) { d += 1000 / 240; m.push(t, d); }
    expect(m.ahead(4)!).toBeLessThan(m.pace()!);
  });
  it('거리가 한 번 튀어도 안 흔들린다', () => {
    const m = new PaceMeter();
    let d = 0;
    for (let t = 0; t <= 60; t++) { d += t === 40 ? 9 : 1000 / 360; m.push(t, d); if (t >= 40) expect(Math.abs(m.pace()! - 360)).toBeLessThan(10); }
  });
  it('거리가 안 늘어난 샘플이 사이에 끼어도 안 출렁인다', () => {
    const m = new PaceMeter(), got: number[] = [];
    let d = 0;
    for (let t = 0; t <= 120; t++) {
      d += 1000 / 360;
      m.push(t + 0.2, d);
      m.push(t + 0.9, d); // GPS보다 먼저 온 1초 시계
      if (t > 20) got.push(m.pace()!);
    }
    expect(Math.max(...got) - Math.min(...got)).toBeLessThan(1);
  });
  it('서 있으면 비우고, 다시 뛰면 서 있던 시간은 안 섞는다', () => {
    const m = new PaceMeter();
    for (let t = 0; t <= 30; t++) m.push(t, t * 3);
    for (let t = 31; t <= 60; t++) m.push(t, 90);
    expect(m.pace()).toBeNull();
    for (let t = 61; t <= 75; t++) m.push(t, 90 + (t - 60) * 3);
    expect(m.pace()!).toBeCloseTo(333.3, 0);
  });
});

describe('화면에 보일 페이스', () => {
  it('5초 단위로 보이고, 조금 달라진 걸로는 안 바뀐다', () => {
    const s = new SteadyPace();
    expect([361, 364, 357, 366, 368, 364, 361].map((p) => s.update(p))).toEqual([360, 360, 360, 360, 370, 370, 360]);
  });
  it('마일이면 마일 기준으로 5초씩', () => {
    const shown = new SteadyPace('mi').update(361)! * 1.609344;
    expect(shown).toBeCloseTo(580, 6);
  });
  it('흔들리는 GPS로 고르게 뛰면 숫자가 1분에 몇 번만 바뀐다', () => {
    const coach = new LiveCoach(planFree([], { goal: 'health', daysPerWeek: 3 }, { now: NOW }, 360));
    coach.start();
    const r = rng(3);
    let d = 0, changes = 0, prev: number | null = null;
    for (let t = 1; t <= 600; t++) {
      d += (1000 / 360) * (1 + (r() * 2 - 1) * 0.15);
      coach.push({ t, d });
      const p = coach.state().currentPace;
      if (t > 30 && p !== prev) changes++;
      prev = p;
    }
    expect(changes).toBeLessThan(40);
  });
});
