import { GEAR_INFO, GEAR_ORDER } from './chaos';
import { ALL_PACKS, BASE_PACK, lineId, MOMENTS, type LinePack, type Moment, type MomentInfo } from './lines';
import { INFO_CLIPS, NUM_RANGE } from './lines/info';
import { tr } from './lang';
import type { CueMood, Voice } from './types';

/**
 * 녹음용 대본.
 *
 * 대사 하나 = 파일 하나, 파일 이름 = id (예: base.roast.slow_warn.03.m4a).
 * 하지만 사람이 수백 번 저장 버튼을 누를 수는 없으니, 녹음은 '장' 단위로 한다.
 * 한 장(열 줄 안팎)을 쭉 읽어 파일 하나(01.m4a)로 보내면 scripts/split-recordings.py가 조용한 틈에서 잘라 id로 저장한다.
 */
export interface ScriptLine { id: string; text: string; when: string; mood: CueMood; short: boolean }

export interface Sheet {
  /** 녹음 파일 이름. 기본 세트는 01, 02…, 시즌은 s2027-spring-01 */
  no: string;
  pack: string;
  /** numbers = 숫자·안내말. 말투와 상관없이 한 번만 녹음한다 */
  voice: Voice | 'numbers';
  priority: 1 | 2 | 3;
  lines: ScriptLine[];
}

const SHEET_MAX = 14;
const VOICES: Voice[] = ['roast', 'calm', 'spicy'];
const moments = Object.entries(MOMENTS) as Array<[Moment, MomentInfo]>;

/** 숫자·이름 클립 (대사 앞뒤 안내에 끼우는 것) */
export function numberClips(): ScriptLine[][] {
  const line = (id: string, text: string, when: string): ScriptLine => ({ id, text, when, mood: 'neutral', short: true });
  const range = (kind: keyof typeof NUM_RANGE, say: (n: number) => string, when: string) => {
    const [a, b] = NUM_RANGE[kind];
    return Array.from({ length: b - a + 1 }, (_, i) => line(`num.${kind}.${a + i}`, say(a + i), when));
  };
  return [
    [
      ...Object.entries(INFO_CLIPS).filter(([, text]) => text).map(([id, text]) => line(id, text, '숫자 앞뒤에 붙는 말')),
      ...GEAR_ORDER.map((g) => line(`name.gear.${g}`, GEAR_INFO[g].name, '룰렛 모드 이름')),
    ],
    range('min', (n) => tr(`${n}분`, `${n} ${n === 1 ? 'minute' : 'minutes'}`), '페이스의 분'),
    range('sec', (n) => tr(`${n}초`, `${n} ${n === 1 ? 'second' : 'seconds'}`), '페이스와 카운트다운의 초'),
    range('km', (n) => tr(`${n}킬로`, `Kilometer ${n}`), '1킬로마다'),
    ...tr<ScriptLine[][]>([], [range('mi', (n) => `Mile ${n}`, '1마일마다')]),
  ];
}

export function buildSheets(packs: LinePack[] = ALL_PACKS): Sheet[] {
  const out: Sheet[] = [];
  for (const pack of packs) {
    const base = pack.id === BASE_PACK.id;
    let n = 0;
    const push = (voice: Sheet['voice'], priority: Sheet['priority'], lines: ScriptLine[]) => {
      if (!lines.length) return;
      const no = String(++n).padStart(2, '0');
      out.push({ no: base ? no : `${pack.id}-${no}`, pack: pack.id, voice, priority, lines });
    };
    for (const voice of VOICES) {
      for (const priority of [1, 2, 3] as const) {
        let cur: ScriptLine[] = [];
        for (const [key, info] of moments) {
          if (info.priority !== priority) continue;
          const mood = voice === 'calm' && info.mood !== 'urgent' ? 'neutral' : info.mood;
          const lines = (pack.lines[voice]?.[key] ?? []).map((text, i) => ({ id: lineId(pack.id, voice, key, i), text, when: info.when, mood, short: !!info.short }));
          if (cur.length && cur.length + lines.length > SHEET_MAX) { push(voice, priority, cur); cur = []; }
          for (const part of chunk(lines)) {
            if (cur.length + part.length > SHEET_MAX) { push(voice, priority, cur); cur = []; }
            cur.push(...part);
          }
        }
        push(voice, priority, cur);
        // 숫자는 기본 말투의 제일 자주 듣는 말 다음에 바로 (이게 있어야 숫자 섞인 안내도 내 목소리로 나온다)
        if (base && voice === 'roast' && priority === 1) for (const g of numberClips()) for (const part of chunk(g)) push('numbers', 1, part);
      }
    }
  }
  return out;
}

/** 한 장에 안 들어가면 비슷한 길이로 나눈다 */
function chunk<T>(xs: T[]): T[][] {
  const k = Math.ceil(xs.length / SHEET_MAX);
  const size = Math.ceil(xs.length / (k || 1));
  return Array.from({ length: k }, (_, i) => xs.slice(i * size, (i + 1) * size));
}

/** 녹음 분량. 읽기 = 1초에 6글자(공백 빼고), 줄 사이 3초로 어림 */
export function sheetStats(sheets: Sheet[]) {
  const lines = sheets.flatMap((s) => s.lines);
  const chars = lines.reduce((a, l) => a + l.text.length, 0);
  const spoken = lines.reduce((a, l) => a + l.text.replace(/\s/g, '').length, 0);
  return { sheets: sheets.length, lines: lines.length, chars, minutes: Math.round((spoken / 6 + lines.length * 3) / 60) };
}
