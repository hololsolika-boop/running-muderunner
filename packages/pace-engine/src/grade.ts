import { clamp } from './util';

/**
 * 오르막·내리막 경사.
 *
 * 1) AltitudeTrack: 기압계(정확)와 GPS 고도(출렁임)를 끊김 없이 한 줄로 잇는다.
 * 2) GradeMeter: 최근 달린 거리의 고도를 직선으로 맞춰 지금 경사를 구한다.
 * 3) paceFactor: 같은 힘으로 달릴 때 평지보다 몇 배 느려지는지(오르막 >1, 내리막 <1).
 * 4) paceBand: 경사에서 '맞음'으로 볼 페이스 범위.
 */

/** 고도를 어디서 쟀는지. baro = 기압계, gps = GPS */
export type AltSource = 'baro' | 'gps';

/**
 * 같은 힘으로 달릴 때의 페이스 배수. grade는 비율(0.05 = 5%).
 * - 내리막: 심박 기반 연구(Strava 2017)처럼 -9%에서 0.88로 제일 빠르고, 더 가팔라지면 브레이크 때문에 다시 느려져 -18%에서 1.0.
 *   이 세 점(0%·-9%·-18%)을 지나는 이차식이다. 에너지 소모만 보는 Minetti 식(-10%에서 0.6)은 사람이 실제로 못 따라간다.
 * - 오르막: 완만하면 같은 이차식, 가파르면 Minetti(2002)를 2%만큼 옮긴 값. 둘 중 큰 쪽(더 느긋한 쪽)을 쓴다.
 */
export function paceFactor(grade: number): number {
  const g = clamp(grade, -0.18, 0.25);
  const p = g * 100;
  const quad = 1 + (0.24 / 9) * p + (0.12 / 81) * p * p;
  return g > 0 ? Math.max(quad, minetti(g - 0.02) / minetti(0)) : quad;
}

/** 경사별 달리기 에너지 소모 J/(kg·m), Minetti et al. 2002 */
const minetti = (i: number): number => ((((155.4 * i - 30.4) * i - 43.3) * i + 46.3) * i + 19.5) * i + 3.6;

export interface PaceBand { fast: number; slow: number }

/**
 * 경사에서 맞다고 볼 페이스 범위 (여기에 허용 오차가 더 붙는다). 평지면 fast = slow = target.
 * - 오르막: 늦춘 목표(slow)와, 평지 목표 쪽으로 절반 되돌린 값(fast) 사이. 언덕을 힘차게 넘는 정도는 안 말린다.
 * - 내리막: 빨라지는 건 봐주지만 더 빨리 뛰라고는 안 한다 (무릎 보호, 목표를 빠르게 올리지 않는 원칙).
 */
export function paceBand(target: number, grade: number): PaceBand {
  const f = paceFactor(grade);
  return f >= 1 && grade > 0
    ? { fast: target * (1 + (f - 1) / 2), slow: target * f }
    : { fast: target * Math.min(1, f), slow: target };
}

/** 지금 페이스에서 제일 가까운, 맞다고 볼 페이스 */
export const bandTarget = (cur: number, b: PaceBand): number => clamp(cur, b.fast, b.slow);

const TUNE: Record<AltSource, { windowM: number; minM: number; fade: [number, number] }> = {
  // fade: 이 경사 아래는 평지로 보고, 위로 갈수록 온전히 반영 (경계에서 목표가 툭 튀지 않게)
  baro: { windowM: 60, minM: 30, fade: [0.01, 0.025] },
  gps: { windowM: 120, minM: 80, fade: [0.02, 0.04] },
};
const BIN_M = 5;
/** 이보다 가파르면 길이 아니라 고도 튐 */
const MAX_GRADE = 0.4;

/** 거리와 고도를 넣으면 지금 경사를 주는 계산기 */
export class GradeMeter {
  private pts: Array<{ d: number; alt: number }> = [];
  private bin: { d0: number; d: number; alt: number; n: number } | null = null;
  private source: AltSource | null = null;
  private g = 0;
  private gNear = 0;

  /** 일시정지처럼 고도가 이어지지 않을 때 */
  reset(): void { this.pts = []; this.bin = null; this.g = 0; this.gNear = 0; }

  /** 측정값이 아직 모자라거나 평지면 0 */
  get grade(): number { return this.g; }

  /** 방금 20m만 본 경사. 언덕에 막 들어서거나 벗어날 때 grade보다 먼저 바뀐다 (GPS 고도로는 못 믿어서 grade와 같다) */
  get near(): number { return this.gNear; }

  push(d: number, alt: number | undefined, source: AltSource = 'gps'): number {
    if (alt === undefined || !Number.isFinite(alt)) return this.g;
    if (source !== this.source) { this.reset(); this.source = source; }
    // 5m씩 모아 평균 내서 제자리에 서 있거나 샘플이 잦아도 한 점으로 센다
    if (!this.bin) this.bin = { d0: d, d: 0, alt: 0, n: 0 };
    if (d - this.bin.d0 >= BIN_M) {
      const b = this.bin;
      if (b.n) this.add({ d: b.d / b.n, alt: b.alt / b.n });
      this.bin = { d0: d, d: 0, alt: 0, n: 0 };
    }
    this.bin.d += d; this.bin.alt += alt; this.bin.n++;
    return this.g;
  }

  private add(p: { d: number; alt: number }) {
    const last = this.pts[this.pts.length - 1];
    if (last && Math.abs(p.alt - last.alt) > Math.max(4, (p.d - last.d) * MAX_GRADE)) this.pts = [];
    this.pts.push(p);
    const tune = TUNE[this.source!];
    while (this.pts.length > 2 && p.d - this.pts[0]!.d > tune.windowM) this.pts.shift();
    if (this.pts.length < 4 || p.d - this.pts[0]!.d < tune.minM) { this.g = 0; this.gNear = 0; return; }
    const read = (pts: typeof this.pts) => {
      const raw = clamp(slope(pts), -MAX_GRADE, MAX_GRADE);
      const [lo, hi] = tune.fade;
      return raw * clamp((Math.abs(raw) - lo) / (hi - lo), 0, 1);
    };
    this.g = read(this.pts);
    this.gNear = this.source === 'baro' ? read(this.pts.filter((q) => p.d - q.d <= 20)) : this.g;
  }
}

/** 최소제곱 직선의 기울기 */
function slope(pts: Array<{ d: number; alt: number }>): number {
  const n = pts.length;
  const md = pts.reduce((a, p) => a + p.d, 0) / n, ma = pts.reduce((a, p) => a + p.alt, 0) / n;
  let num = 0, den = 0;
  for (const p of pts) { num += (p.d - md) * (p.alt - ma); den += (p.d - md) ** 2; }
  return den > 0 ? num / den : 0;
}

/** 기압(hPa) → 고도(m), 표준 대기. 날씨에 따라 절대값은 틀려도 높이 차이는 맞다 */
export const altitudeFromPressure = (hPa: number): number => 44_330 * (1 - (hPa / 1013.25) ** 0.1903);

/** 기압계가 이만큼 조용하면 GPS 고도로 바꾼다 (화면이 꺼진 안드로이드 등) */
const BARO_STALE_MS = 5000;

/**
 * 고도 한 줄로 잇기. 기압계가 살아 있으면 기압계, 아니면 GPS.
 * 도중에 바뀌어도 그 자리에서 높이가 툭 튀지 않게 차이를 보정한다.
 */
export class AltitudeTrack {
  private baro: { alt: number; ts: number } | null = null;
  private source: AltSource | null = null;
  private offset = 0;
  private last: number | null = null;

  /** 기압계 측정값. alt는 상대 고도여도 된다 */
  onBaro(alt: number, ts: number): void { if (Number.isFinite(alt)) this.baro = { alt, ts }; }

  /** GPS 점 하나가 왔을 때의 고도. 쓸 게 없으면 null */
  at(gpsAlt: number | null, ts: number): { alt: number; source: AltSource } | null {
    const baro = this.baro && ts - this.baro.ts <= BARO_STALE_MS ? this.baro.alt : null;
    const raw = baro ?? gpsAlt;
    if (raw === null) return null;
    const source: AltSource = baro !== null ? 'baro' : 'gps';
    if (source !== this.source) {
      this.offset = (this.last ?? gpsAlt ?? raw) - raw;
      this.source = source;
    }
    this.last = raw + this.offset;
    return { alt: this.last, source };
  }

  /** 일시정지 뒤: 멈춘 동안 오르내린 높이를 다음 점에 억지로 맞추지 않는다 */
  breakTrack(): void { this.last = null; this.source = null; }
}

/** 누적 상승·하강(m). 흔들림을 빼려고 minStepM 넘게 오르내린 것만 센다 */
export function climb(alts: Array<number | undefined>, minStepM = 3): { gainM: number; lossM: number } {
  let gainM = 0, lossM = 0, base: number | undefined;
  for (const a of alts) {
    if (a === undefined) continue;
    base ??= a;
    if (a - base > minStepM) { gainM += a - base; base = a; }
    else if (base - a > minStepM) { lossM += base - a; base = a; }
  }
  return { gainM, lossM };
}
