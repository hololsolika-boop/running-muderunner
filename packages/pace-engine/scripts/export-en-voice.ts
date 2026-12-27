/**
 * 영어 음성 목록 내보내기: tsx packages/pace-engine/scripts/export-en-voice.ts
 * → scripts/voice/en-voice.json. who: exf(전여친과 숫자), coach(코치와 구간 이름, 목소리는 전여친과 같다), exm(전남친과 숫자).
 * 같은 목소리의 같은 대사는 파일 하나를 같이 쓴다. 파일 이름에 대사의 지문이 들어 있어서, 대사를 고치면 새 파일만 뽑힌다.
 * 심박 경고는 연기 없이 기기 음성으로 읽으니 뺀다.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { setLang } from '../src/lang';

setLang('en'); // 대사 파일을 부르기 전에
const { GEAR_ORDER } = await import('../src/chaos');
const { ALL_PACKS, CORE_PACKS, lineId, linesFor, MOMENTS } = await import('../src/lines');
const { EX_GEAR } = await import('../src/lines/ex');
const { labelId, SEGMENT_LABELS } = await import('../src/lines/info');
const { numberClips } = await import('../src/voice-script');
type Moment = keyof typeof MOMENTS;

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
const word = (n: number): string => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`);
const spell = (s: string) => s.replace(/\d+/g, (n) => word(Number(n)));

interface Row { who: 'exf' | 'coach' | 'exm'; file: string; text: string; say: string; line: boolean; ids: string[] }
const rows = new Map<string, Row>();
const add = (who: Row['who'], id: string, text: string, line = true) => {
  const key = `${who === 'exm' ? 'exm' : 'her'}|${text}`;
  const had = rows.get(key);
  if (had) { if (!had.ids.includes(id)) had.ids.push(id); return; }
  const say = line ? spell(text) : `${spell(text).replace(/\s*·\s*/g, ', ')}.`;
  const print = createHash('sha256').update(`${say}|${line}`).digest('hex').slice(0, 10);
  rows.set(key, { who, file: `en_${print}`, text, say, line, ids: [id] });
};

for (const who of ['exf', 'exm'] as const) {
  for (const m of Object.keys(MOMENTS) as Moment[]) if (m !== 'hr_high') for (const l of linesFor(CORE_PACKS, who, m)) add(who, l.id, l.text);
  for (const g of GEAR_ORDER) for (const k of ['slow', 'back'] as const) add(who, `ex.${who}.gear_${k}.${g}`, EX_GEAR[who][g][k]);
  for (const l of numberClips().flat()) add(who, l.id, l.text, false);
}
for (const voice of ['roast', 'calm', 'spicy'] as const) for (const p of ALL_PACKS) for (const m of Object.keys(MOMENTS) as Moment[]) {
  if (m !== 'hr_high') (p.lines[voice]?.[m] ?? []).forEach((text, i) => add('coach', lineId(p.id, voice, m, i), text));
}
for (const label of SEGMENT_LABELS) add('coach', labelId(label), label, false);
// 전 애인 뛰어옴에도 워밍업과 쿨다운이 나온다
const out = [...rows.values()];
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/voice/en-voice.json'), `[\n${out.map((r) => ` ${JSON.stringify(r)}`).join(',\n')}\n]\n`);
for (const who of ['exf', 'coach', 'exm']) console.log(who, out.filter((r) => r.who === who).length, '개');
