import type { Gear, PlanSegment } from './types';
import { clamp } from './util';

/**
 * 기어별 비트: 기어가 바뀌면 이어폰 속 비트(BPM)도 바뀐다.
 * 비트 한 번 = 발 한 번. 발걸음을 비트에 맞추면 목표 페이스에 저절로 가까워지게.
 *
 * 케이던스(분당 걸음 수)는 속도가 빨라질수록 오르지만 보폭이 더 많이 늘어서 오르는 폭은 작다.
 * 여기서는 시속 8km(7'30")에서 155spm, 시속 1km 빨라질 때마다 3.5spm씩 올리는 단순한 선형 근사를 쓴다.
 * (일반 러너 대부분이 150~190spm 사이에서 뛰므로 그 범위로 자른다.)
 */
export const BPM_RANGE: [number, number] = [148, 192];

/** 목표 페이스(초/km) → 비트(BPM = 분당 걸음 수) */
export function cadenceForPace(paceSec: number): number {
  if (!Number.isFinite(paceSec) || paceSec <= 0) return 160;
  const kmh = 3600 / paceSec;
  return Math.round(clamp(155 + 3.5 * (kmh - 8), BPM_RANGE[0], BPM_RANGE[1]));
}

/** 비트 스타일. 루프 음원은 기어마다 하나씩, 느린 기어일수록 악기가 적다 */
export type BeatStyle = Gear;

/** 루프 음원을 만든 기준 BPM. 앱은 재생 속도 = 목표 BPM / 기준 BPM 으로 맞춘다 */
export const BEAT_BASE_BPM: Record<BeatStyle, number> = {
  crawl: 150, easy: 160, cruise: 166, tempo: 172, fast: 178, sprint: 186,
};

/** 재생 속도를 이 범위 밖으로 바꾸면 소리가 어색해서 다른 스타일 루프를 쓴다 */
const RATE_RANGE: [number, number] = [0.88, 1.12];

export interface BeatChoice {
  style: BeatStyle;
  bpm: number;
  /** 루프 재생 속도 (1 = 기준 BPM 그대로) */
  rate: number;
}

const ORDER: BeatStyle[] = ['crawl', 'easy', 'cruise', 'tempo', 'fast', 'sprint'];

/** 이번 구간에 틀 비트. 미친 페이스 룰렛이면 기어 스타일, 아니면 BPM이 가장 가까운 스타일 */
export function beatFor(seg: Pick<PlanSegment, 'gear' | 'kind'>, targetPace: number): BeatChoice {
  const bpm = cadenceForPace(targetPace);
  let style: BeatStyle = seg.gear ?? nearest(bpm);
  let rate = bpm / BEAT_BASE_BPM[style];
  if (rate < RATE_RANGE[0] || rate > RATE_RANGE[1]) {
    style = nearest(bpm);
    rate = bpm / BEAT_BASE_BPM[style];
  }
  return { style, bpm, rate: Math.round(clamp(rate, RATE_RANGE[0], RATE_RANGE[1]) * 1000) / 1000 };
}

function nearest(bpm: number): BeatStyle {
  return ORDER.reduce((a, b) => (Math.abs(BEAT_BASE_BPM[b] - bpm) < Math.abs(BEAT_BASE_BPM[a] - bpm) ? b : a));
}
