/**
 * 적응형 페이스 교정 루프.
 *
 * 사람은 목표 페이스에 딱 맞춰 뛸 수 없다. 그래서
 * 1) 목표 ± 허용 오차(tolerance) 안이면 '맞음'으로 보고 조용히 둔다.
 * 2) 벗어나면 얼마나 벗어났는지(심각도)에 따라 다시 말하는 간격을 바꾼다.
 *    살짝 = 9초마다, 좀 = 7초마다, 많이 = 5초마다 (기본값, 바꿀 수 있음)
 * 3) 첫 경고는 3초 이상 벗어나 있을 때만 (GPS 흔들림에 반응하지 않게).
 * 4) 다시 말할 때가 됐는데 목표 쪽으로 30% 넘게 다가오고 있으면 다그치지 않고
 *    "그렇지, 조금만 더"(closing)로 바꾸고 간격도 2초 늘린다.
 * 5) 느리다고 했더니 너무 빨라지는 식으로 반대쪽으로 넘어가면 바로 "너무 갔어"(overshoot).
 * 6) 더 나빠져서 심각도가 올라가면 다음 차례를 기다리지 않고 바로 말한다(최소 3초 간격).
 * 7) 허용 오차 안으로 4초 이상 들어오면 한 번만 "그거야"(back).
 *
 * 8) 지금처럼 가면 몇 초 안에 맞을 것 같으면(soon) 잠깐 기다려 준다. 이미 고치고 있는 사람에게 또 말하지 않게.
 * 9) GPS가 떨려서 재는 값이 못 미더우면(doubt) 그만큼 더 벗어나야 말을 꺼낸다. 틀린 잔소리를 줄인다.
 *
 * 순수 상태 기계라서 LiveCoach 말고도 어디서든 쓸 수 있다.
 */

export type Severity = 'mild' | 'medium' | 'severe';
export type CorrectionKind = 'warn' | 'repeat' | 'closing' | 'overshoot' | 'back';

export interface Correction {
  kind: CorrectionKind;
  /** fast = 목표보다 빠름(늦춰야 함), slow = 느림(당겨야 함). back이면 직전 방향 */
  dir: 'fast' | 'slow';
  severity: Severity;
  /** 현재 - 목표 (초/km, +면 느림) */
  deltaS: number;
  /** 이번 벗어남에서 몇 번째 말인지 (1부터) */
  count: number;
  /** 다음에 다시 말할 예정까지 남은 초 (back이면 0) */
  nextInS: number;
}

export interface CorrectorOptions {
  /** 심각도별 다시 말하는 간격(초) */
  intervals?: Record<Severity, number>;
  /** 허용 오차의 몇 배부터 medium / severe 인지 */
  mediumAt?: number;
  severeAt?: number;
  /** 첫 경고 전에 벗어나 있어야 하는 시간(초) */
  firstDelayS?: number;
  /** 다시 맞았다고 칭찬하기 전 안에 머물러야 하는 시간(초) */
  backAfterS?: number;
  /** 목표 쪽으로 이만큼(비율) 다가왔으면 closing */
  closingRatio?: number;
  /** 어떤 말이든 최소 간격(초) */
  minGapS?: number;
  /** 맞춰 가는 중이면 이만큼까지 말을 참는다(초) */
  patienceS?: number;
  /** 이만큼 계속 벗어나 있으면 GPS를 더 의심하지 않는다(초) */
  doubtS?: number;
}

export const DEFAULT_CORRECTOR: Required<CorrectorOptions> = {
  intervals: { mild: 9, medium: 7, severe: 5 },
  mediumAt: 2,
  severeAt: 3.5,
  firstDelayS: 3,
  backAfterS: 4,
  closingRatio: 0.3,
  minGapS: 3,
  patienceS: 6,
  doubtS: 12,
};

export function severityOf(absDelta: number, tolerance: number, o: Pick<Required<CorrectorOptions>, 'mediumAt' | 'severeAt'> = DEFAULT_CORRECTOR): Severity | null {
  if (absDelta <= tolerance) return null;
  if (absDelta > tolerance * o.severeAt) return 'severe';
  if (absDelta > tolerance * o.mediumAt) return 'medium';
  return 'mild';
}

const RANK: Record<Severity, number> = { mild: 1, medium: 2, severe: 3 };

export class PaceCorrector {
  private o: Required<CorrectorOptions>;
  private offDir: 'fast' | 'slow' | null = null;
  private offSince = 0;
  private inSince: number | null = null;
  private lastSaidT = -Infinity;
  private lastSaidDelta = 0;
  private lastSev: Severity = 'mild';
  private nextAt = Infinity;
  private count = 0;
  /** 이번 벗어남에서 한 번이라도 말했는지 */
  private spoke = false;
  private lastDir: 'fast' | 'slow' | null = null;
  /** 재는 값이 허용 범위를 한쪽으로 벗어나 있기 시작한 때 */
  private leanDir: 'fast' | 'slow' | null = null;
  private leanSince = 0;
  /** 맞춰 가는 중이라 참기 시작한 때 */
  private waitSince: number | null = null;

  constructor(opts: CorrectorOptions = {}) {
    this.o = { ...DEFAULT_CORRECTOR, ...opts, intervals: { ...DEFAULT_CORRECTOR.intervals, ...opts.intervals } };
  }

  /** 구간이 바뀌면 호출 (목표가 바뀌었으니 처음부터) */
  reset(): void {
    this.offDir = null; this.inSince = null; this.nextAt = Infinity; this.count = 0; this.spoke = false; this.lastDir = null; this.waitSince = null; this.leanDir = null;
  }

  /** 지금 말할 게 있으면 Correction, 없으면 null. dt마다 불러도 된다. soon = 지금처럼 가면 몇 초 뒤에 될 페이스, doubt = 재는 값이 틀릴 수 있는 폭(초) */
  update(t: number, current: number | null, target: number, tolerance: number, allow: { fast?: boolean; slow?: boolean; soon?: number | null; doubt?: number } = {}): Correction | null {
    if (current === null) return null;
    const delta = current - target;
    // 말을 꺼낼 때만 의심한 만큼 더 벗어나야 한다. 이미 말한 쪽은 허용 범위에 들어와야 그친다
    // 한쪽으로 오래 벗어나 있으면 GPS 탓이 아니므로 의심을 차츰 거둔다
    const side = delta < -tolerance ? 'fast' : delta > tolerance ? 'slow' : null;
    if (side !== this.leanDir) { this.leanDir = side; this.leanSince = t; }
    const doubt = (allow.doubt ?? 0) * Math.max(0, 1 - (t - this.leanSince) / this.o.doubtS);
    const edge = (d: 'fast' | 'slow') => tolerance + (this.spoke && this.lastDir === d ? 0 : doubt);
    let dir: 'fast' | 'slow' | null = delta < -edge('fast') ? 'fast' : delta > edge('slow') ? 'slow' : null;
    if (dir === 'fast' && allow.fast === false) dir = null;
    if (dir === 'slow' && allow.slow === false) dir = null;
    const abs = Math.abs(delta);
    const gap = t - this.lastSaidT;

    // 허용 범위 안
    if (!dir) {
      this.offDir = null; this.waitSince = null;
      this.inSince ??= t;
      if (this.spoke && this.lastDir && t - this.inSince >= this.o.backAfterS && gap >= this.o.minGapS) {
        const out = this.emit('back', this.lastDir, 'mild', delta, t, 0);
        this.spoke = false; this.count = 0; this.nextAt = Infinity; this.lastDir = null;
        return out;
      }
      return null;
    }
    this.inSince = null;
    const sev = severityOf(abs, tolerance, this.o)!;
    const interval = this.o.intervals[sev];

    // 반대쪽으로 넘어감
    if (this.spoke && this.lastDir && dir !== this.lastDir) {
      if (this.offDir !== dir) { this.offDir = dir; this.offSince = t; }
      if (t - this.offSince >= Math.min(2, this.o.firstDelayS) && gap >= this.o.minGapS) {
        this.count = 0;
        return this.emit('overshoot', dir, sev, delta, t, interval);
      }
      return null;
    }

    if (this.offDir !== dir) { this.offDir = dir; this.offSince = t; }

    // 스스로 맞춰 가는 중이면 끼어들지 않는다. 목표를 지나쳐 버릴 기세면 맞춰 가는 게 아니다
    if (allow.soon != null && Math.abs(allow.soon - target) <= tolerance) {
      this.waitSince ??= t;
      if (t - this.waitSince < this.o.patienceS) return null;
    } else this.waitSince = null;

    // 첫 경고
    if (!this.spoke) {
      if (t - this.offSince >= this.o.firstDelayS && gap >= this.o.minGapS) return this.emit('warn', dir, sev, delta, t, interval);
      return null;
    }

    // 더 나빠짐: 차례를 안 기다림
    if (RANK[sev] > RANK[this.lastSev] && gap >= this.o.minGapS) return this.emit('repeat', dir, sev, delta, t, interval);

    if (t >= this.nextAt) {
      const closing = abs < Math.abs(this.lastSaidDelta) * (1 - this.o.closingRatio);
      return closing ? this.emit('closing', dir, sev, delta, t, interval + 2) : this.emit('repeat', dir, sev, delta, t, interval);
    }
    return null;
  }

  private emit(kind: CorrectionKind, dir: 'fast' | 'slow', sev: Severity, delta: number, t: number, nextIn: number): Correction {
    this.lastSaidT = t;
    this.lastSaidDelta = delta;
    this.lastSev = sev;
    this.nextAt = nextIn > 0 ? t + nextIn : Infinity;
    if (kind !== 'back') { this.spoke = true; this.lastDir = dir; this.count++; }
    return { kind, dir, severity: sev, deltaS: Math.round(delta), count: kind === 'back' ? 0 : this.count, nextInS: nextIn };
  }
}
