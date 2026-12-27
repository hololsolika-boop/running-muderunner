/**
 * 음성 목록 내보내기: tsx packages/pace-engine/scripts/export-ex-voice.ts
 * → scripts/voice/ex-voice.json (전여친 대사와 숫자), coach-voice.json (코치 대사와 구간 이름). 목소리는 둘이 같다. 같은 대사는 파일 하나를 같이 쓴다. 대사를 고치면 다시 돌리고 음성도 다시 뽑는다.
 * 심박 경고는 연기 없이 기기 음성으로 읽으니 뺀다.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GEAR_ORDER } from '../src/chaos';
import { ALL_PACKS, CORE_PACKS, lineId, linesFor, MOMENTS, type Moment } from '../src/lines';
import { EX_GEAR } from '../src/lines/ex';
import { labelId, SEGMENT_LABELS } from '../src/lines/info';
import { numberClips } from '../src/voice-script';

const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const sino = (n: number): string => (n === 0 ? '영' : n < 10 ? SINO[n]! : `${n >= 20 ? SINO[Math.floor(n / 10)] : ''}십${SINO[n % 10]}`);
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'];
/** 숫자를 읽는 그대로 한글로 */
const spell = (s: string) => s
  .replace(/^1번째/, '첫 번째')
  .replace(/(\d+)(번째|시간|시(?!간))/g, (_, n: string, u: string) => `${NATIVE[Number(n)]} ${u}`)
  .replace(/(\d+)\s?/g, (_, n: string) => `${sino(Number(n))} `);

let out = new Map<string, { file: string; text: string; say: string; ids: string[] }>();
const add = (id: string, text: string, say = spell(text)) => {
  const had = out.get(text);
  if (had) { if (!had.ids.includes(id)) had.ids.push(id); } else out.set(text, { file: id.replace(/\./g, '_'), text, say, ids: [id] });
};
for (const m of Object.keys(MOMENTS) as Moment[]) if (m !== 'hr_high') for (const l of linesFor(CORE_PACKS, 'exf', m)) add(l.id, l.text);
for (const g of GEAR_ORDER) for (const k of ['slow', 'back'] as const) add(`ex.exf.gear_${k}.${g}`, EX_GEAR.exf[g][k]);
for (const l of numberClips().flat()) add(l.id, l.text, `${spell(l.text)}.`);

const save = (name: string) => {
  const list = [...out.values()];
  writeFileSync(join(dirname(fileURLToPath(import.meta.url)), `../../../scripts/voice/${name}.json`), JSON.stringify(list, null, 1) + '\n');
  console.log(name, list.length, '개');
};
save('ex-voice');

out = new Map();
for (const voice of ['roast', 'calm', 'spicy'] as const) for (const p of ALL_PACKS) for (const m of Object.keys(MOMENTS) as Moment[]) {
  if (m !== 'hr_high') (p.lines[voice]?.[m] ?? []).forEach((text, i) => add(lineId(p.id, voice, m, i), text));
}
SEGMENT_LABELS.forEach((label, i) => {
  add(labelId(label), label, `${spell(label).replace(/\s*·\s*/g, ', ')}.`);
  out.get(label)!.file = `name_seg_${String(i + 1).padStart(2, '0')}`;
});
save('coach-voice');
