/**
 * 전남친 음성 목록 내보내기: tsx packages/pace-engine/scripts/export-exm-voice.ts
 * → scripts/voice/exm-voice.json. 대사를 고치면 다시 돌리고 음성도 다시 뽑는다.
 * say = AI에게 읽힐 글. 쉬는 자리와 짧은 웃음은 scripts/voice/exm-say.json에서 고친다.
 * 심박 경고는 연기 없이 기기 음성으로 읽으니 뺀다.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GEAR_ORDER } from '../src/chaos';
import { CORE_PACKS, linesFor, MOMENTS, type Moment } from '../src/lines';
import { EX_GEAR } from '../src/lines/ex';
import { numberClips } from '../src/voice-script';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/voice');
const SAY = JSON.parse(readFileSync(join(dir, 'exm-say.json'), 'utf8')) as Record<string, string>;
const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const sino = (n: number): string => (n === 0 ? '영' : n < 10 ? SINO[n]! : `${n >= 20 ? SINO[Math.floor(n / 10)] : ''}십${SINO[n % 10]}`);
const NATIVE = ['', '한', '두', '세', '네', '다섯'];
/** 숫자를 읽는 그대로 한글로 */
const spell = (s: string) => s
  .replace(/(\d+)(시간|시(?!간))/g, (_, n: string, u: string) => `${NATIVE[Number(n)]} ${u}`)
  .replace(/(\d+)\s?/g, (_, n: string) => `${sino(Number(n))} `);

const out = new Map<string, { file: string; text: string; say: string; ids: string[] }>();
const add = (id: string, text: string, say = SAY[text] ?? spell(text)) => {
  const had = out.get(text);
  if (had) { if (!had.ids.includes(id)) had.ids.push(id); } else out.set(text, { file: id.replace(/\./g, '_'), text, say, ids: [id] });
};
for (const m of Object.keys(MOMENTS) as Moment[]) if (m !== 'hr_high') for (const l of linesFor(CORE_PACKS, 'exm', m)) add(l.id, l.text);
for (const g of GEAR_ORDER) for (const k of ['slow', 'back'] as const) add(`ex.exm.gear_${k}.${g}`, EX_GEAR.exm[g][k]);
for (const l of numberClips().flat()) add(l.id, l.text, `${spell(l.text)}.`);
// 코치 음성(PR 59)에서 쓰는 것도 미리
add('info.rest', '쉬기', '쉬기.');
add('num.min.1', '1분', '일 분.');
for (const t of Object.keys(SAY)) if (!out.has(t)) throw new Error(`exm-say.json에 없는 대사: ${t}`);

writeFileSync(join(dir, 'exm-voice.json'), JSON.stringify([...out.values()], null, 1) + '\n');
console.log(out.size, '개');
