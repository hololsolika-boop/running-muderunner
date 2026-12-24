import { describe, expect, it } from 'vitest';
import { QuickPace } from '../src/index';

const fix = (s: number, m: number, speed: number | null) => ({ lat: 37.5 + m / 111_195, lng: 127, ts: 1000 * s, speed });

describe('출발 직후 페이스', () => {
  it('기기 속도가 있으면 2초 안에 나온다', () => {
    const q = new QuickPace();
    q.push(fix(0, 0, 2.5));
    expect(q.pace()).toBeNull();
    q.push(fix(1, 2.5, 2.5));
    expect(q.pace()).toBeCloseTo(400, 0);
  });
  it('기기 속도가 없으면 움직인 거리로 5초쯤 뒤에 나온다', () => {
    const q = new QuickPace();
    for (let s = 0; s <= 4; s++) q.push(fix(s, s * 2.5, -1));
    expect(q.pace()).toBeNull();
    q.push(fix(5, 12.5, -1));
    expect(Math.round(q.pace()!)).toBe(400);
  });
  it('서 있거나 막 멈췄으면 안 보여 준다', () => {
    const q = new QuickPace();
    for (let s = 0; s < 5; s++) q.push(fix(s, 0, 0.1));
    expect(q.pace()).toBeNull();
    for (let s = 5; s < 10; s++) q.push(fix(s, (s - 5) * 3, 3));
    expect(q.pace()).not.toBeNull();
    q.push(fix(10, 12, 0));
    expect(q.pace()).toBeNull();
  });
  it('서 있다가 뛰면 서 있던 시간은 안 섞는다', () => {
    for (const has of [true, false]) {
      const q = new QuickPace();
      for (let s = 0; s < 20; s++) q.push(fix(s, 0, has ? 0 : null));
      for (let s = 20; s < 26; s++) q.push(fix(s, (s - 19) * 2.5, has ? 2.5 : null));
      expect(Math.round(q.pace()!)).toBe(400);
    }
  });
  it('GPS가 튄 속도는 안 보여 준다', () => {
    const q = new QuickPace();
    q.push(fix(0, 0, null));
    q.push(fix(6, 500, null));
    expect(q.pace()).toBeNull();
  });
});
