import { tr } from './lang';
import type { PaceBand } from './grade';
import type { PaceScore, ScorePart } from './types';
import { clamp } from './util';

/**
 * 페이스 싱크 점수 (0.00 ~ 100.00).
 *
 * 평균 페이스만 맞으면 되는 점수가 아니다. 빨랐다 느렸다 해서 평균을 맞춘 사람,
 * 초반에 달리고 후반에 퍼진 사람, 딱 한 번 크게 무너진 사람이 각각 다른 항목에서 걸린다.
 *
 * 1) 러닝을 20초 칸으로 자르고, 칸마다 목표에서 벗어난 정도 e를 구한다 (0 = 정확, +면 느림).
 *    e = 벗어난 초 / √(허용 오차 × 페이스의 3%). 느린 조깅과 전력질주를 같은 자로 재기 위해서다.
 * 2) e를 다섯 방향에서 본다: 정확도, 흔들림, 전환, 고비, 쏠림.
 * 3) 다섯 값을 제곱해서 합친다. 하나만 나빠도 전체가 끌려 내려간다. 페이스가 자주 바뀐 플랜은 난이도만큼 봐준다.
 * 4) 합친 값(miss)을 곡선 CURVE로 점수로 바꾼다. 곡선은 가상 러너로 맞췄다 (scripts/calibrate-score.ts).
 *
 * 남이 링크로 바꾼 페이스는 3분이든 12분이든 전부 채점하고, 빨라도 느려도 똑같이 깎는다.
 * 바뀐 직후 몇 초(switchGraceS, jumpGraceS)와 그 뒤에 붙는 1분 회복에서 느린 것만 봐준다.
 *
 * 언덕: 경사로 넓어진 '맞다고 볼 범위' 안이면 e = 0이지만, 범위가 넓은 만큼 그 칸의 무게를 줄인다.
 * 그래서 언덕이 손해도, 공짜 점수도 되지 않는다.
 */

export const SCORE_RULES = {
  cellS: 20,
  /** 칸이 이보다 짧게 끝나면 버린다 */
  minCellS: 5,
  /** 채점을 쉬는 시간(초): 출발 직후, 구간이 바뀐 직후, 일시정지에서 돌아온 직후 */
  startGraceS: 10,
  switchGraceS: 6,
  /** 목표가 크게 뛸수록 더 기다려 준다 (6'00" → 4'00"이면 +4초) */
  jumpGraceS: 10,
  resumeGraceS: 5,
  /** 남이 바꾼 구간(30초)은 이만큼 무겁게 본다. 안 그러면 긴 러닝에 묻혀서 못 맞춰도 티가 안 난다 */
  friendWeight: 2.5,
  /** 남이 바꾼 구간은 30초뿐이라 바뀐 직후를 봐주는 시간도 여기까지 */
  friendGraceS: 10,
  /** 구간이 바뀌고 이 시간 안에 시작한 칸은 '전환'으로도 본다 */
  switchWindowS: 20,
  /** 워밍업·쿨다운·쉬는 기어에서 느린 건 코치도 안 잡으니 절반만 깎는다 */
  laxSlow: 0.5,
  maxMiss: 5,
  /** 허용 오차가 이보다 빡빡한 구간(인터벌)도 이만큼으로 보고 잰다 */
  minTolerance: 8,
  /** 채점한 시간이 이보다 짧으면 점수를 안 낸다 / 이만큼은 돼야 온전한 점수 */
  minScoredS: 180,
  fullScoredS: 720,
  /** 플랜을 이만큼(비율) 채우면 다 뛴 걸로 본다 */
  doneAt: 0.98,
} as const;

/** 항목별 무게와, 평범한 러너에서 다섯 항목의 크기가 비슷해지게 나누는 값 */
const PARTS: Record<ScorePart, { weight: number; norm: number }> = {
  accuracy: { weight: 0.35, norm: 1 },
  steady: { weight: 0.2, norm: 0.92 },
  switching: { weight: 0.15, norm: 1.27 },
  worst: { weight: 0.15, norm: 2.7 },
  drift: { weight: 0.15, norm: 0.48 },
};

export const SCORE_PARTS: Array<{ key: ScorePart; name: string; about: string; tip: string }> = [
  { key: 'accuracy', name: tr('정확도', "Accuracy"), about: tr('목표 페이스와 얼마나 가까웠는지', "How close you stayed to the target pace"), tip: tr('전체적으로 목표에서 조금씩 벗어나 있었어요.', "You were a little off target throughout.") },
  { key: 'steady', name: tr('고르기', "Evenness"), about: tr('빨랐다 느렸다 출렁이지 않았는지', "Whether you ran steady instead of surging"), tip: tr('빨랐다 느렸다 출렁였어요. 평균이 맞아도 이건 깎여요.', "You kept surging and fading. That costs points even if the average is right.") },
  { key: 'switching', name: tr('전환', "Switching"), about: tr('페이스가 바뀔 때 바로 맞췄는지', "How fast you adjusted when the pace changed"), tip: tr('페이스가 바뀐 직후에 헤맸어요.', "You got lost right after pace changes.") },
  { key: 'worst', name: tr('고비', "Worst bit"), about: tr('제일 많이 벗어난 10%를 버텼는지', "How you held up in your worst 10%"), tip: tr('크게 무너진 순간이 있었어요. 그 몇 분이 제일 아까워요.', "You fell apart at one point. Those few minutes hurt the most.") },
  { key: 'drift', name: tr('쏠림', "Balance"), about: tr('초반·후반 한쪽으로 치우치지 않았는지', "Whether you leaned one way early or late"), tip: tr('초반이나 후반 한쪽이 계속 빠르거나 느렸어요.', "Your first or second half kept running fast or slow.") },
];

/** 제일 많이 깎인 항목. 다 거의 만점이면 null */
export function weakestPart(score: PaceScore): (typeof SCORE_PARTS)[number] | null {
  const w = SCORE_PARTS.reduce((a, b) => (score.parts[b.key] < score.parts[a.key] ? b : a));
  return score.parts[w.key] < 95 ? w : null;
}

/** 화면에 쓰는 점수: 언제나 소수 둘째 자리 */
export const formatScore = (total: number): string => total.toFixed(2);

/** miss → 점수. 사이는 꺾임 없이 부드럽게 잇는다. 첫 점 아래로는 전부 100.00 */
const CURVE: Array<[miss: number, score: number]> = [
  [0.429, 100], [0.476, 99], [0.527, 97], [0.563, 95], [0.648, 90], [0.789, 80], [0.936, 70], [1.094, 60],
  [1.265, 50], [1.455, 40], [1.684, 30], [1.973, 20], [2.383, 10], [3.03, 0],
];

export interface ScoreInput {
  t: number;
  d: number;
  /** 구간 번호 (친구가 구간을 끼워 넣어도 뛰는 동안 늘기만 하면 된다) */
  seg: number;
  /** 목표 페이스 (경사 반영 전) */
  pace: number;
  /** 지금 맞다고 볼 페이스 범위 (경사 반영). 평지면 fast = slow */
  band: PaceBand;
  tolerance: number;
  /** 느린 건 덜 깎는 구간 */
  lax?: boolean;
  /** 남이 링크로 바꾼 구간 */
  friend?: boolean;
  /** 채점하지 않는 구간 (페이스가 자유인 회복 조깅) */
  free?: boolean;
}

/** w = 채점 무게, s = 실제로 채점한 시간 (남이 바꾼 구간은 w가 더 크다) */
interface Cell { e: number; w: number; s: number; seg: number; sw: boolean; at: number; run: number }

/** 샘플을 하나씩 받아 점수를 쌓는다. 기록 전체를 들고 있지 않아도 된다 */
export class PaceScorer {
  private cells: Cell[] = [];
  private last: { t: number; d: number } | null = null;
  private seg = -1;
  private segT = 0;
  /** 이 시각 전은 채점하지 않는다 */
  private holdUntil = 0;
  /** 끊김(구간 전환·일시정지)마다 늘어난다. 흔들림은 같은 번호끼리만 견준다 */
  private run = 0;
  private cur = { t: 0, d: 0, fast: 0, slow: 0, at: 0 };
  private input: ScoreInput | null = null;
  /** 구간이 바뀔 때마다 목표가 뛴 폭의 합 (로그 비율: 6'00" → 4'00"이면 약 0.4) */
  private jumps = 0;

  push(s: ScoreInput): void {
    if (!this.last) { this.last = { t: s.t, d: s.d }; this.holdUntil = s.t + SCORE_RULES.startGraceS; }
    if (s.seg !== this.seg) {
      this.flush();
      if (this.input) {
        const jump = Math.abs(Math.log(s.pace / this.input.pace));
        this.jumps += jump;
        const grace = SCORE_RULES.switchGraceS + SCORE_RULES.jumpGraceS * jump;
        this.holdUntil = Math.max(this.holdUntil, s.t + (s.friend ? Math.min(grace, SCORE_RULES.friendGraceS) : grace));
      }
      this.seg = s.seg;
      this.segT = s.t;
      this.run++;
      this.last = { t: s.t, d: Math.max(s.d, this.last.d) };
    }
    this.input = s;
    // GPS는 띄엄띄엄 온다. 거리가 늘어난 순간에만, 그 사이를 고르게 달린 걸로 채운다 (서 있었으면 그만큼 느려진다)
    if (s.d <= this.last.d) return;
    const { t: t0, d: d0 } = this.last;
    this.last = { t: s.t, d: s.d };
    if (s.free) return;
    const speed = (s.d - d0) / (s.t - t0);
    let t = Math.max(t0, this.holdUntil);
    while (t < s.t) {
      if (!this.cur.t) this.cur.at = t;
      // 신호가 오래 끊긴 사이는 한 칸으로 친다 (잔잔한 가짜 칸이 여러 개 생기지 않게)
      const dt = s.t - t0 > SCORE_RULES.cellS ? s.t - t : Math.min(s.t - t, SCORE_RULES.cellS - this.cur.t);
      const c = this.cur;
      c.t += dt; c.d += dt * speed; c.fast += dt * s.band.fast; c.slow += dt * s.band.slow;
      t += dt;
      if (c.t >= SCORE_RULES.cellS - 1e-6) this.flush();
    }
  }

  /** 일시정지했다가 돌아왔을 때 */
  resume(t: number): void {
    this.flush();
    if (this.last) this.last = { t, d: this.last.d };
    this.holdUntil = Math.max(this.holdUntil, t + SCORE_RULES.resumeGraceS);
    this.run++;
  }

  private flush(): void {
    const c = this.cur, s = this.input;
    this.cur = { t: 0, d: 0, fast: 0, slow: 0, at: 0 };
    if (!s || c.t < SCORE_RULES.minCellS) return;
    const fast = c.fast / c.t, slow = c.slow / c.t;
    const pace = c.d > 0 ? c.t / (c.d / 1000) : Infinity;
    const scale = Math.sqrt(Math.max(s.tolerance, SCORE_RULES.minTolerance) * 0.03 * slow);
    let e = (pace - clamp(pace, fast, slow)) / scale;
    if (e > 0 && s.lax) e *= SCORE_RULES.laxSlow;
    const w = ((c.t * c.t) / SCORE_RULES.cellS) * (scale / (scale + (slow - fast) / 2));
    this.cells.push({
      e: clamp(e, -SCORE_RULES.maxMiss, SCORE_RULES.maxMiss), w: s.friend ? w * SCORE_RULES.friendWeight : w, s: w, seg: this.seg, at: c.at, run: this.run,
      sw: this.seg > 0 && c.at - this.segT < SCORE_RULES.switchWindowS,
    });
  }

  /** 점수로 바꾸기 전 항목별 값 (곡선을 다시 맞출 때만 쓴다) */
  raw(): RawParts | null {
    const p = rawParts(this.cells);
    return p && { ...p, jump: this.jumps / (p.scoredS / 60) };
  }

  /** 지금까지의 점수. 채점할 만큼 안 뛰었으면 null. completion = 플랜을 채운 비율(0~1) */
  result(completion: number): PaceScore | null {
    // 덜 찬 마지막 칸은 넣지 않는다 (다음 샘플을 계속 받을 수 있게 상태도 안 바꾼다)
    const raw = this.raw();
    if (!raw || raw.scoredS < SCORE_RULES.minScoredS) return null;
    // 페이스가 자주, 크게 바뀐 플랜은 맞추기 더 어려우니 그만큼 봐준다. 편한 조깅만 100점이 나오지 않게
    const hard = 1 + Math.min(raw.jump, 0.4);
    const x = {} as Record<ScorePart, number>;
    let sq = 0;
    for (const k of Object.keys(PARTS) as ScorePart[]) {
      x[k] = raw[k] / PARTS[k].norm / hard;
      sq += PARTS[k].weight * x[k] ** 2;
    }
    const done = completion >= SCORE_RULES.doneAt ? 1 : clamp(completion, 0, 1);
    const enough = clamp(raw.scoredS / SCORE_RULES.fullScoredS, 0, 1);
    const factor = (0.6 + 0.4 * done) * (0.8 + 0.2 * enough);
    const parts = {} as Record<ScorePart, number>;
    for (const k of Object.keys(PARTS) as ScorePart[]) parts[k] = Math.round(curve(x[k]));
    const miss = Math.sqrt(sq);
    return { total: floor2(curve(miss) * factor), parts, miss, completion: done };
  }
}

export type RawParts = Record<ScorePart, number> & {
  scoredS: number;
  /** 1분에 목표가 얼마나 뛰었는지 (난이도) */
  jump: number;
};

/** 칸들에서 다섯 항목의 날것 값. 0이면 완벽 */
function rawParts(cells: Cell[]): Omit<RawParts, 'jump'> | null {
  const W = cells.reduce((a, c) => a + c.w, 0);
  if (!W) return null;
  const mean = (xs: Cell[], f: (c: Cell) => number) => {
    let s = 0, w = 0;
    for (const c of xs) { s += c.w * f(c); w += c.w; }
    return w ? s / w : 0;
  };
  const abs = (c: Cell) => Math.abs(c.e);
  const accuracy = mean(cells, abs);

  // 흔들림: 바로 앞 칸과의 차이. 평균이 맞아도 출렁이면 커진다
  let ds = 0, dw = 0;
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i - 1]!, b = cells[i]!;
    if (a.run !== b.run) continue;
    const w = Math.min(a.w, b.w);
    ds += w * (b.e - a.e) ** 2; dw += w;
  }
  const steady = dw ? Math.sqrt(ds / dw / 2) : accuracy;

  const sw = cells.filter((c) => c.sw);
  const switching = sw.length ? mean(sw, abs) : accuracy;

  // 고비: 제일 많이 벗어난 10%의 평균
  let left = W * 0.1, worst = 0;
  for (const c of [...cells].sort((a, b) => abs(b) - abs(a))) {
    const w = Math.min(c.w, left);
    worst += w * abs(c); left -= w;
    if (left <= 0) break;
  }
  worst /= W * 0.1;

  // 쏠림: 초반·중반·후반 중 한쪽으로 제일 치우친 정도
  const thirds: Cell[][] = [[], [], []];
  let acc = 0;
  for (const c of cells) { thirds[Math.min(2, Math.floor((acc / W) * 3))]!.push(c); acc += c.w; }
  const drift = Math.max(...thirds.map((x) => Math.abs(mean(x, (c) => c.e))));

  return { accuracy, steady, switching, worst, drift, scoredS: cells.reduce((a, c) => a + c.s, 0) };
}

/** 점수는 버림한다: 99.999는 99.99이지 100이 아니다 */
const floor2 = (x: number): number => Math.floor(x * 100 + 1e-9) / 100;

/** CURVE를 단조 3차 곡선(Fritsch–Carlson)으로 잇는다 */
function curve(x: number): number {
  const n = CURVE.length;
  if (x <= CURVE[0]![0]) return CURVE[0]![1];
  if (x >= CURVE[n - 1]![0]) return CURVE[n - 1]![1];
  let i = 0;
  while (x > CURVE[i + 1]![0]) i++;
  const [x0, y0] = CURVE[i]!, [x1, y1] = CURVE[i + 1]!;
  const h = x1 - x0, s = (x - x0) / h;
  const m0 = tangent(i), m1 = tangent(i + 1);
  return (1 + 2 * s) * (1 - s) ** 2 * y0 + s * (1 - s) ** 2 * h * m0 + s * s * (3 - 2 * s) * y1 + s * s * (s - 1) * h * m1;
}
const chord = (i: number): number => (CURVE[i + 1]![1] - CURVE[i]![1]) / (CURVE[i + 1]![0] - CURVE[i]![0]);
function tangent(i: number): number {
  if (i === 0) return chord(0);
  if (i === CURVE.length - 1) return chord(i - 1);
  const a = chord(i - 1), b = chord(i);
  return a * b > 0 ? (2 * a * b) / (a + b) : 0; // 조화평균이면 단조가 유지된다
}
