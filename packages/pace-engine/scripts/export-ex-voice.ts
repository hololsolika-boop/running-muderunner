/**
 * 전여친 음성 목록 내보내기: tsx packages/pace-engine/scripts/export-ex-voice.ts
 * → scripts/voice/ex-voice.json. 같은 대사는 파일 하나를 같이 쓴다. 대사를 고치면 다시 돌리고 음성도 다시 뽑는다.
 * 심박 경고는 연기 없이 기기 음성으로 읽으니 뺀다.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GEAR_ORDER } from '../src/chaos';
import { CORE_PACKS, linesFor, MOMENTS, type Moment } from '../src/lines';
import { EX_GEAR } from '../src/lines/ex';
import { numberClips } from '../src/voice-script';

const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const sino = (n: number): string => (n === 0 ? '영' : n < 10 ? SINO[n]! : `${n >= 20 ? SINO[Math.floor(n / 10)] : ''}십${SINO[n % 10]}`);
const NATIVE = ['', '한', '두', '세', '네', '다섯'];
/** 숫자를 읽는 그대로 한글로 */
const spell = (s: string) => s
  .replace(/(\d+)(시간|시(?!간))/g, (_, n: string, u: string) => `${NATIVE[Number(n)]} ${u}`)
  .replace(/(\d+)\s?/g, (_, n: string) => `${sino(Number(n))} `);

const out = new Map<string, { file: string; text: string; say: string; ids: string[] }>();
const add = (id: string, text: string, say = spell(text)) => {
  const had = out.get(text);
  if (had) { if (!had.ids.includes(id)) had.ids.push(id); } else out.set(text, { file: id.replace(/\./g, '_'), text, say, ids: [id] });
};
for (const m of Object.keys(MOMENTS) as Moment[]) if (m !== 'hr_high') for (const l of linesFor(CORE_PACKS, 'exf', m)) add(l.id, l.text);
for (const g of GEAR_ORDER) for (const k of ['slow', 'back'] as const) add(`ex.exf.gear_${k}.${g}`, EX_GEAR.exf[g][k]);
for (const l of numberClips().flat()) add(l.id, l.text, `${spell(l.text)}.`);

const list = [...out.values()];
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/voice/ex-voice.json'), JSON.stringify(list, null, 1) + '\n');
console.log(list.length, '개', list.filter((x) => x.file.startsWith('ex_')).length, '개가 대사');
