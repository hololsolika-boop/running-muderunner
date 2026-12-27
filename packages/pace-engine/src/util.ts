import { tr } from './lang';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const round = (x: number, step = 1): number => Math.round(x / step) * step;

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function weightedMean(pairs: Array<[value: number, weight: number]>): number {
  let sw = 0, s = 0;
  for (const [v, w] of pairs) { s += v * w; sw += w; }
  return sw > 0 ? s / sw : NaN;
}

/** 화면·음성에 쓰는 거리 단위. 엔진 안의 계산은 늘 미터, 초/km */
export type Unit = 'km' | 'mi';
export const unitM = (unit: Unit = 'km'): number => (unit === 'mi' ? 1609.344 : 1000);
/** 초/km(또는 km당 초 차이)를 고른 단위 기준으로 */
export const perUnit = (secPerKm: number, unit: Unit = 'km'): number => (secPerKm * unitM(unit)) / 1000;
/** 거리(m) → "3.11" (단위 글자는 안 붙인다) */
export const formatDistance = (m: number, unit: Unit = 'km', digits = 2): string => (m / unitM(unit)).toFixed(digits);
/** 높이: 마일을 쓰면 피트 */
export const formatHeight = (m: number, unit: Unit = 'km'): string => `${Math.round(unit === 'mi' ? m * 3.28084 : m)}${unit === 'mi' ? 'ft' : 'm'}`;

/** 4'05" 형식. 입력은 초/km, unit에 맞춰 바꿔서 보여 준다 */
export function formatPace(sec: number, unit: Unit = 'km'): string {
  if (!Number.isFinite(sec) || sec <= 0) return `-'--"`;
  const s = Math.round(perUnit(sec, unit));
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`;
}

/** 음성용: "6분 5초" */
export function spokenPace(sec: number, unit: Unit = 'km'): string {
  const s = Math.round(perUnit(sec, unit));
  const m = Math.floor(s / 60), r = s % 60;
  return r ? tr(`${m}분 ${r}초`, `${m} ${m === 1 ? 'minute' : 'minutes'} ${r} ${r === 1 ? 'second' : 'seconds'}`) : tr(`${m}분`, `${m} ${m === 1 ? 'minute' : 'minutes'}`);
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

export const km = (m: number): string => (m / 1000).toFixed(m % 1000 === 0 ? 0 : 1);

/** 받침에 맞는 목적격 조사: 템포런을, 인터벌을, 롱런을, 점점 빠르게를 */
export function eulReul(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return `${word}를`;
  return (c - 0xac00) % 28 ? `${word}을` : `${word}를`;
}
