import { clamp, unitM, type Unit } from './util';

/**
 * 지금 페이스를 재는 곳. 화면 숫자와 코치의 판단이 모두 여기서 나온다.
 *
 * 한 가지 평균으로는 '안 흔들리기'와 '빨리 따라가기'를 같이 할 수 없다. 그래서 두 사람에게 동시에 묻는다.
 *  - 차분한 쪽: "계속 같은 페이스로 뛰고 있다"고 믿는다. 흔들림을 거의 다 지운다.
 *  - 눈치 빠른 쪽: "방금 페이스를 바꿨다"고 믿는다. 몇 초 만에 따라간다.
 * 들어오는 속도를 어느 쪽이 더 잘 맞히는지 매초 견줘서, 맞힌 만큼 섞는다 (IMM 칼만 필터).
 *
 * 1) 거리가 늘어난 순간끼리만 견준다. 1초 시계가 GPS보다 먼저 와서 거리가 그대로인 샘플을 섞으면 톱니처럼 오르내린다.
 * 2) 이웃한 세 값의 가운데 값을 써서 한 번 튄 값을 버린다.
 * 3) 그날 그 폰의 GPS가 얼마나 떨리는지도 같이 재서, 떨리면 더 차분하게, 깨끗하면 더 예민하게 잰다.
 * 4) 구간이 바뀌면(룰렛, 링크) 곧 속도가 바뀔 걸 아니까 미리 눈치 빠른 쪽을 더 믿는다 (expectChange).
 * 5) 화면에는 5초 단위로, 충분히 달라졌을 때만 바꿔 보여 준다 (SteadyPace).
 * 아래 값은 가상 GPS로 맞췄다 (scripts/bench-pace.ts). 실제로 뛴 기록이 쌓이면 다시 맞춘다.
 */
export const PACE_RULES = {
  /** 1초에 속도가 바뀔 수 있는 폭(m/s): 차분한 쪽 / 눈치 빠른 쪽 */
  calm: 0.02,
  quick: 0.45,
  /** 1초 뒤에 페이스를 바꾸기 시작할 가능성 / 바꾸던 걸 끝낼 가능성 */
  start: 0.003,
  settle: 0.08,
  /** GPS 속도의 떨림(m/s). 처음 값과 범위 */
  noise: 0.3,
  noiseRange: [0.08, 0.9],
  /** GPS 오차는 몇 초씩 이어져서, 이웃한 값의 차이로 잰 떨림보다 실제로는 이만큼 크다 (분산의 배수) */
  sticky: 8,
  /** 이만큼은 모아야 페이스를 말한다 */
  minS: 5,
  minM: 12,
  /** 구간이 바뀐 뒤 이만큼은 지나야 이번 구간의 페이스로 친다(초) */
  switchS: 6,
  /** 거리가 이만큼 안 늘면 서 있거나 신호가 끊긴 것. 페이스를 비운다(초) */
  stillS: 6,
  /** 이보다 느리면 페이스가 뜻이 없다 (m/s) */
  minSpeed: 0.5,
  /** 언덕을 견줄 때 돌아보는 시간(초). 페이스가 실제 속도보다 늦는 만큼보다 넉넉하다 */
  slopeS: 12,
  /** 빨라지는·느려지는 중인지 보는 시간(초) */
  trendS: 4,
  /** 코치가 이만큼 앞을 내다보고, 곧 맞을 것 같으면 참는다(초) */
  aheadS: 4,
  /** 코치는 GPS가 틀렸을 가능성의 이만큼 배를 더 벗어나야 말을 꺼낸다. 다만 허용 범위의 maxDoubt배까지만 기다린다 */
  sure: 1.5,
  maxDoubt: 2,
} as const;
const P = PACE_RULES;

interface Belief { v: number; p: number; w: number }

export class PaceMeter {
  /** 마지막으로 거리가 늘어난 때 */
  private at: { t: number; d: number } | null = null;
  private from: { t: number; d: number } | null = null;
  private raw: number[] = [];
  private calm: Belief = { v: 0, p: 1, w: 0.5 };
  private quick: Belief = { v: 0, p: 1, w: 0.5 };
  private noise: number = P.noise ** 2;
  private last: number | null = null;
  private past: Array<{ t: number; v: number }> = [];
  private now = 0;

  reset(): void {
    this.at = null; this.from = null; this.raw = []; this.past = []; this.last = null;
  }

  /** 목표가 바뀌어서 곧 속도가 바뀔 것 같을 때 미리 알려 준다. 눈치 빠른 쪽을 더 믿고 시작한다 */
  expectChange(): void {
    this.quick.w = 0.9; this.calm.w = 0.1;
  }

  /** t: 경과 초, d: 지금까지 달린 거리(m) */
  push(t: number, d: number): void {
    this.now = t;
    if (!this.at) { this.at = { t, d }; this.from = this.at; return; }
    if (d <= this.at.d) return;
    const dt = t - this.at.t;
    if (dt <= 0) return;
    // 서 있었거나 신호가 끊겼던 동안은 섞지 않고 여기서부터 다시 잰다
    if (dt > P.stillS) { this.reset(); this.at = { t, d }; this.from = this.at; return; }
    const now = (d - this.at.d) / dt;
    this.at = { t, d };
    this.raw.push(now);
    if (this.raw.length > 3) this.raw.shift();
    const v = this.raw.length < 3 ? now : [...this.raw].sort((a, b) => a - b)[1]!;

    if (this.last === null) { // 첫 값
      this.calm = { v, p: this.noise, w: 0.5 };
      this.quick = { ...this.calm };
    } else {
      // 이웃한 값의 차이로 떨림을 잰다. 페이스를 바꾸는 동안의 큰 차이에는 끌려가지 않게 자른다
      const jump = Math.min((now - this.last) ** 2 / 2, 9 * this.noise);
      this.noise = clamp(this.noise + (jump - this.noise) * (1 - Math.exp(-dt / 15)), P.noiseRange[0] ** 2, P.noiseRange[1] ** 2);
      this.step(v, dt);
    }
    this.last = now;
    this.past.push({ t, v: this.speed });
    while (this.past.length > 1 && t - this.past[1]!.t >= P.trendS) this.past.shift();
  }

  /** 두 믿음을 서로 조금씩 섞고, 각자 맞혀 보고, 맞힌 만큼 무게를 다시 준다 */
  private step(z: number, dt: number): void {
    const a = this.calm, b = this.quick;
    const go = 1 - (1 - P.start) ** dt, back = 1 - (1 - P.settle) ** dt;
    const wa = a.w * (1 - go) + b.w * back, wb = 1 - wa;
    const mix = (fa: number, fb: number, q: number): { v: number; p: number } => {
      const v = fa * a.v + fb * b.v;
      return { v, p: fa * (a.p + (a.v - v) ** 2) + fb * (b.p + (b.v - v) ** 2) + q * q * dt };
    };
    const r = (this.noise * P.sticky) / Math.min(dt, 3);
    const see = (m: { v: number; p: number }, w: number): Belief => {
      const s = m.p + r, k = m.p / s, e = z - m.v;
      return { v: m.v + k * e, p: (1 - k) * m.p, w: w * Math.max(1e-6, Math.exp((-e * e) / (2 * s)) / Math.sqrt(s)) };
    };
    const na = see(mix((a.w * (1 - go)) / wa, (b.w * back) / wa, P.calm), wa);
    const nb = see(mix((a.w * go) / wb, (b.w * (1 - back)) / wb, P.quick), wb);
    const sum = na.w + nb.w;
    na.w = clamp(na.w / sum, 0.01, 0.99); nb.w = 1 - na.w;
    this.calm = na; this.quick = nb;
  }

  private get speed(): number { return this.calm.w * this.calm.v + this.quick.w * this.quick.v; }

  private get ready(): boolean {
    return !!this.at && !!this.from && this.now - this.at.t < P.stillS
      && this.at.t - this.from.t >= P.minS && this.at.d - this.from.d >= P.minM && this.speed >= P.minSpeed;
  }

  /** 초/km. 아직 모르거나 서 있으면 null */
  pace(): number | null { return this.ready ? 1000 / this.speed : null; }

  /** 지금 페이스가 이만큼(초/km)은 틀릴 수 있다. GPS가 떨리거나 속도를 바꾸는 중이면 커진다 */
  doubt(): number {
    if (!this.ready) return Infinity;
    const v = this.speed;
    const s2 = [this.calm, this.quick].reduce((a, m) => a + m.w * (m.p + (m.v - v) ** 2), 0);
    return (1000 / v ** 2) * Math.sqrt(s2);
  }

  /** 지금처럼 빨라지거나 느려지면 sec초 뒤에 될 페이스(초/km). 모르면 null */
  ahead(sec: number): number | null {
    const old = this.past[0];
    if (!this.ready || !old || this.at!.t - old.t < 2) return null;
    // 고르게 뛸 때의 작은 흔들림을 앞으로 늘려 보지 않게, 바꾸는 중이라고 믿는 만큼만
    const gain = ((this.speed - old.v) / (this.at!.t - old.t)) * sec * this.quick.w;
    return 1000 / Math.max(P.minSpeed, this.speed + gain);
  }
}

/** 화면에 보일 페이스. 5초 단위로 끊고, 경계에서 두 숫자를 오가지 않게 충분히 달라졌을 때만 바꾼다 */
export class SteadyPace {
  static readonly STEP = 5;
  /** 지금 보이는 숫자에서 이만큼(초) 넘게 달라져야 바꾼다 */
  static readonly HOLD = 6;
  private shown: number | null = null;

  constructor(private unit: Unit = 'km') {}

  reset(): void { this.shown = null; }

  /** 초/km를 넣으면 보여 줄 초/km. 마일이면 마일 기준으로 5초씩 끊는다 */
  update(pace: number | null): number | null {
    if (pace === null) { this.shown = null; return null; }
    const k = unitM(this.unit) / 1000, p = pace * k;
    if (this.shown === null || Math.abs(p - this.shown) > SteadyPace.HOLD) this.shown = Math.round(p / SteadyPace.STEP) * SteadyPace.STEP;
    return this.shown / k;
  }
}
