import { unitM, type Unit } from './util';

/**
 * 지금 페이스를 재는 곳. 화면 숫자와 코치의 판단이 모두 여기서 나온다.
 *
 * 달리기 앱과 시계들이 공통으로 쓰는 방식을 우리 식으로 짰다 (다른 앱의 코드를 옮긴 것은 없다).
 * 1) 거리가 늘어난 순간끼리만 견준다. 1초 시계가 GPS보다 먼저 와서 거리가 그대로인 샘플을 섞으면,
 *    고르게 뛰어도 페이스가 톱니처럼 오르내린다.
 * 2) 이웃한 세 값의 가운데 값을 써서 한 번 튄 값을 버린다.
 * 3) 고르게 뛸 때는 길게 평균하고(slowS), 짧은 평균이 확 벌어지면 짧게 평균해서(fastS) 빨리 따라간다.
 * 4) 화면에는 5초 단위로, 충분히 달라졌을 때만 바꿔 보여 준다 (SteadyPace).
 */
export const PACE_RULES = {
  /** 고르게 뛸 때 평균의 길이(초). 길수록 덜 흔들리고 늦게 따라간다 */
  slowS: 20,
  /** 룰렛처럼 구간이 30초~2분으로 짧을 때 */
  shortS: 8,
  /** 페이스를 바꾼 것 같을 때 */
  fastS: 5,
  /** 짧은 평균이 이 비율 넘게, 이 시간(초) 이상 한쪽으로 벌어져 있으면 페이스를 바꾼 것 */
  change: 0.17,
  changeS: 5,
  /** 이만큼은 모아야 페이스를 말한다 */
  minS: 6,
  minM: 15,
  /** 거리가 이만큼 안 늘면 서 있거나 신호가 끊긴 것. 페이스를 비운다(초) */
  stillS: 6,
  /** 이보다 느리면 페이스가 뜻이 없다 (m/s) */
  minSpeed: 0.5,
} as const;
const P = PACE_RULES;

export class PaceMeter {
  /** 마지막으로 거리가 늘어난 때 */
  private at: { t: number; d: number } | null = null;
  private from: { t: number; d: number } | null = null;
  private raw: number[] = [];
  private slow = new Mean();
  private quick = new Mean();
  private offT = 0;
  private offDir = 0;
  private now = 0;

  constructor(private slowS: number = P.slowS) {}

  reset(): void {
    this.at = null; this.from = null; this.raw = [];
    this.slow = new Mean(); this.quick = new Mean();
    this.offT = 0; this.offDir = 0;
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
    this.raw.push((d - this.at.d) / dt);
    if (this.raw.length > 3) this.raw.shift();
    this.at = { t, d };
    const v = this.raw.length < 3 ? this.raw[this.raw.length - 1]! : [...this.raw].sort((a, b) => a - b)[1]!;

    this.quick.push(v, dt, P.fastS);
    const gap = this.quick.v / (this.slow.v || this.quick.v) - 1;
    const dir = Math.abs(gap) > P.change ? Math.sign(gap) : 0;
    this.offT = dir !== 0 && dir === this.offDir ? this.offT + dt : 0;
    this.offDir = dir;
    // 정말 바꾼 것이면 앞의 긴 평균은 버리고 짧은 평균에서 이어 간다
    if (dir !== 0 && this.offT >= P.changeS) { this.slow.restart(this.quick.v, P.fastS); this.offT = 0; this.offDir = 0; }
    else this.slow.push(v, dt, this.slowS);
  }

  /** 초/km. 아직 모르거나 서 있으면 null */
  pace(): number | null {
    if (!this.at || !this.from || this.now - this.at.t >= P.stillS) return null;
    if (this.at.t - this.from.t < P.minS || this.at.d - this.from.d < P.minM) return null;
    return this.slow.v >= P.minSpeed ? 1000 / this.slow.v : null;
  }
}

/** 오래된 값일수록 덜 치는 평균. 막 시작했을 때는 지금까지 들어온 값의 고른 평균과 같다 */
class Mean {
  v = 0;
  private seen = 0;
  push(x: number, dt: number, tau: number): void {
    this.seen += dt;
    this.v += (x - this.v) * Math.max(1 - Math.exp(-dt / tau), dt / this.seen);
  }
  restart(v: number, seen: number): void { this.v = v; this.seen = seen; }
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
