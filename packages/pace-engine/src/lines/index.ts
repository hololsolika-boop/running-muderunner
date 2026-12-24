import type { Voice } from '../types';
import { CALM } from './calm';
import { HILL_PACK } from './hill';
import { ROAST } from './roast';
import { SEASON_PACKS } from './seasons';
import { SPICY } from './spicy';
import { WHEEL_PACK } from './wheel';
import type { LinePack, Moment } from './types';

export * from './types';
export { SEASON_PACKS } from './seasons';

export const BASE_PACK: LinePack = { id: 'base', name: '기본 세트', lines: { roast: ROAST, calm: CALM, spicy: SPICY } };
/** 늘 켜져 있는 팩. 시즌 대사처럼 먼저 뽑지 않는다 */
export const CORE_PACKS: LinePack[] = [BASE_PACK, HILL_PACK, WHEEL_PACK];
export const ALL_PACKS: LinePack[] = [...CORE_PACKS, ...SEASON_PACKS];

/** 그날 켜져 있는 팩 (기기 날짜 기준). 기본 세트는 항상 들어간다 */
export function activePacks(date: Date, packs: LinePack[] = ALL_PACKS): LinePack[] {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return packs.filter((p) => (!p.from || p.from <= day) && (!p.to || day <= p.to));
}

export interface PickedLine {
  /** 녹음 파일 이름 (확장자 빼고): base.roast.slow_warn.03 */
  id: string;
  text: string;
  /** 시즌 팩에서 온 대사인지 */
  seasonal: boolean;
}

export const lineId = (pack: string, voice: Voice, moment: Moment, index: number): string =>
  `${pack}.${voice}.${moment}.${String(index + 1).padStart(2, '0')}`;

const collect = (packs: LinePack[], voice: Voice, moment: Moment): PickedLine[] =>
  packs.flatMap((p) => (p.lines[voice]?.[moment] ?? []).map((text, i) => ({ id: lineId(p.id, voice, moment, i), text, seasonal: !CORE_PACKS.some((c) => c.id === p.id) })));

/** 한 순간에 쓸 수 있는 대사 전부. 욕 모드에 없는 순간은 기본 말투(roast) 것을 쓴다 */
export function linesFor(packs: LinePack[], voice: Voice, moment: Moment): PickedLine[] {
  const own = collect(packs, voice, moment);
  // 시즌 팩만 욕 대사를 더했을 때 기본 대사가 사라지지 않게, 기본 세트에 없으면 roast도 같이
  if (voice !== 'spicy' || own.some((l) => !l.seasonal)) return own;
  return [...own, ...collect(packs, 'roast', moment)];
}

/** 같은 순간의 대사를 다 쓰기 전에는 반복하지 않는 뽑기 */
export class LinePicker {
  private used = new Map<Moment, Set<string>>();
  constructor(private packs: LinePack[], private voice: Voice, private rnd: () => number) {}

  pick(moment: Moment): PickedLine {
    const all = linesFor(this.packs, this.voice, moment);
    if (!all.length) throw new Error(`대사가 없음: ${this.voice}.${moment}`);
    let used = this.used.get(moment);
    if (!used) this.used.set(moment, (used = new Set()));
    let free = all.filter((l) => !used.has(l.id));
    if (!free.length) {
      // 한 바퀴 다 돌았으면 다시 섞되, 방금 한 말이 바로 또 나오지 않게
      const last = [...used].pop();
      used.clear();
      free = all.length > 1 ? all.filter((l) => l.id !== last) : all;
    }
    const fresh = free.filter((l) => l.seasonal);
    const pool = fresh.length && this.rnd() < 0.5 ? fresh : free;
    const line = pool[Math.floor(this.rnd() * pool.length)]!;
    used.add(line.id);
    return line;
  }
}

/** 시작 시각(0~23) → 첫 인사 순간 */
export function helloMoment(hour: number): Moment {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  return h < 4 ? 'hello_late' : h < 7 ? 'hello_dawn' : h < 11 ? 'hello_morning' : h < 17 ? 'hello_day' : h < 21 ? 'hello_evening' : 'hello_night';
}
