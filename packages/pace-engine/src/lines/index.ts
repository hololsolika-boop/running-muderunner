import { tr } from '../lang';
import type { Gear, Voice } from '../types';
import { CALM } from './calm';
import { CALM_EN, ROAST_EN, SPICY_EN } from './en/coach';
import { EX_GEAR, EX_GROUP, EX_PACK, EX_STAGED, isExVoice } from './ex';
import { HILL_PACK } from './hill';
import { PACE_PACK } from './pace';
import { ROAST } from './roast';
import { SEASON_PACKS } from './seasons';
import { SPICY } from './spicy';
import type { LinePack, Moment } from './types';

export * from './types';
export { isExVoice, type ExVoice } from './ex';
export { SEASON_PACKS } from './seasons';

export const BASE_PACK: LinePack = { id: 'base', name: '기본 세트', lines: tr<LinePack['lines']>({ roast: ROAST, calm: CALM, spicy: SPICY }, { roast: ROAST_EN, calm: CALM_EN, spicy: SPICY_EN }) };
/** 늘 켜져 있는 팩. 시즌 대사처럼 먼저 뽑지 않는다 */
export const CORE_PACKS: LinePack[] = [BASE_PACK, HILL_PACK, PACE_PACK, EX_PACK];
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

const stagedLines = (voice: Voice, moment: Moment, stage: number): PickedLine[] => {
  const group = EX_GROUP[moment];
  if (!isExVoice(voice) || !group) return [];
  return EX_STAGED[voice][group][stage]!.map((text, i) => ({ id: `ex.${voice}.${group}.${stage + 1}.${String(i + 1).padStart(2, '0')}`, text, seasonal: false }));
};

/** 한 순간에 쓸 수 있는 대사 전부. 욕 모드에 없는 순간은 기본 말투(roast) 것을 쓴다 */
export function linesFor(packs: LinePack[], voice: Voice, moment: Moment): PickedLine[] {
  if (isExVoice(voice) && EX_GROUP[moment]) return [0, 1, 2].flatMap((s) => stagedLines(voice, moment, s));
  const own = collect(packs, voice, moment);
  // 시즌 팩만 욕 대사를 더했을 때 기본 대사가 사라지지 않게, 기본 세트에 없으면 roast도 같이
  if (voice !== 'spicy' || own.some((l) => !l.seasonal)) return own;
  return [...own, ...collect(packs, 'roast', moment)];
}

/** 같은 순간의 대사를 다 쓰기 전에는 반복하지 않는 뽑기 */
export class LinePicker {
  private used = new Map<string, Set<string>>();
  private once = new Set<string>();
  /** 방금 기어 시작 말이 EX_GEAR와 이어지는 첫 번째 이야기였는지. 다른 말 뒤에 붙으면 뜬금없다 */
  private story = false;
  constructor(private packs: LinePack[], private voice: Voice, private rnd: () => number) {}

  /** stage(0~2)와 gear는 전 애인 말투에서만 쓴다 */
  pick(moment: Moment, at: { stage?: number; gear?: Gear } = {}): PickedLine {
    const group = isExVoice(this.voice) ? EX_GROUP[moment] : undefined;
    if (this.story && isExVoice(this.voice) && at.gear && (group === 'slow' || group === 'back')) {
      const id = `ex.${this.voice}.gear_${group}.${at.gear}`;
      if (!this.once.has(id)) {
        this.once.add(id);
        return { id, text: EX_GEAR[this.voice][at.gear][group], seasonal: false };
      }
    }
    const stage = at.stage ?? 0;
    const all = group ? stagedLines(this.voice, moment, stage) : linesFor(this.packs, this.voice, moment);
    if (!all.length) throw new Error(`대사가 없음: ${this.voice}.${moment}`);
    // 같은 묶음을 나눠 쓰는 순간끼리는 기록도 같이 (방금 한 말이 또 나오지 않게)
    const key = group ? `${group}.${stage}` : moment;
    let used = this.used.get(key);
    if (!used) this.used.set(key, (used = new Set()));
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
    if (moment.startsWith('gear_')) this.story = line.id.endsWith('.01');
    else if (moment.startsWith('friend_')) this.story = false; // 링크로 기어가 바뀌면 앞 이야기는 끊긴다
    return line;
  }
}

/** 시작 시각(0~23) → 첫 인사 순간 */
export function helloMoment(hour: number): Moment {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  return h < 4 ? 'hello_late' : h < 7 ? 'hello_dawn' : h < 11 ? 'hello_morning' : h < 17 ? 'hello_day' : h < 21 ? 'hello_evening' : 'hello_night';
}
