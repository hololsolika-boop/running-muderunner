/**
 * 녹음용 대본 내보내기: npm run voice-script (packages/pace-engine에서)
 * → docs/voice/voice-script.csv (엑셀에서 바로 열림), docs/voice/number-clips.csv, docs/voice/SCRIPT.md
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSlotClips, buildVoiceScript, scriptStats } from '../src/voice-script';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const out = join(root, 'docs/voice');
mkdirSync(out, { recursive: true });

const csv = (rows: (string | number | boolean | undefined)[][]) =>
  '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';

const lines = buildVoiceScript();
const clips = buildSlotClips();
const st = scriptStats(lines, clips);

const MOOD: Record<string, string> = { hype: '신남·업', annoyed: '어이없음·짜증(장난)', urgent: '다급', chill: '느긋', proud: '뿌듯·칭찬', neutral: '차분' };
const TONE: Record<string, string> = { speed_up: '올라가는 두 음', slow_down: '내려가는 두 음', good: '칭찬음', alert: '경고음', info: '알림음' };

writeFileSync(join(out, 'voice-script.csv'), csv([
  ['id', '말투', '상황', '톤', '앞 효과음', '짧게(1~2초)', '원문', '녹음 조각 (| 로 구분, [p] 등은 숫자 클립)'],
  ...lines.map((l) => [l.id, l.voices.join('+'), l.when, MOOD[l.mood], l.tone ? TONE[l.tone] : '', l.short ? 'Y' : '', l.template, l.parts.join(' | ')]),
]));
writeFileSync(join(out, 'number-clips.csv'), csv([['id', '종류', '읽을 말'], ...clips.map((c) => [c.id, c.slot, c.text])]));

const sections = new Map<string, typeof lines>();
for (const l of lines) {
  const key = l.id.split('.')[0]!;
  sections.set(key, [...(sections.get(key) ?? []), l]);
}
const TITLE: Record<string, string> = { calm: '친절 말투', roast: '놀림 말투 (욕 모드도 교정 말 외에는 이걸 씀)', spicy: '욕 모드 (19+)' };
let md = `# 녹음용 대본

> 자동 생성 파일입니다. 멘트를 바꾸려면 \`packages/pace-engine/src/roast.ts\`, \`calm.ts\`를 고치고 \`npm run voice-script\`를 다시 돌리세요.

- 멘트 ${st.lines}개 (통째 녹음 ${st.whole}개, 숫자 끼우는 멘트 ${st.split}개)
- 말투별: 친절 ${st.byVoice.calm}개, 놀림 ${st.byVoice.roast}개, 욕 모드 ${st.byVoice.spicy}개
- 녹음 파일 수: 조각 ${st.parts}개 + 숫자·이름 클립 ${st.clips}개 = **${st.files}개**
- 총 글자 수(공백 포함, TTS 요금 계산용): **${st.chars.toLocaleString('en-US')}자**

## 녹음 규칙

1. **통째 녹음**이 기본입니다. 숫자가 없는 멘트는 문장 하나를 파일 하나로 (파일 이름 = id).
2. **숫자가 들어가는 멘트**는 \`|\` 로 나뉜 조각을 따로 녹음하고, \`[p]\` \`[s]\` 같은 자리는 [숫자 클립](number-clips.csv)을 끼웁니다. 조각 끝은 문장이 이어지는 억양으로(끝을 내리지 말고) 읽어 주세요.
   - \`[p]\` 페이스 = \`5분\` + \`30초\`. 초가 0이면 \`5분\`만, 뒤에 '로'가 오면 \`5분으로\` 클립을 씁니다.
   - \`[s]\` 초(차이, 카운트다운), \`[km]\` "N킬로", \`[kmFull]\` "N킬로미터", \`[hr]\` 심박 숫자만, \`[n]\` "N번째", \`[g]\` 기어 이름, \`[label]\` 구간 이름.
   - 숫자 클립 범위 밖 값이 나오면 그 멘트만 기기 음성으로 읽습니다.
3. **짧게(1~2초)** 표시된 반복 교정 말은 5~9초마다 반복되니 짧고 또렷하게. 같은 말을 2~3가지 톤으로 받아 두면 더 사람 같습니다.
4. 효과음이 말 앞에 0.15~0.4초 먼저 나오니, 파일 앞 무음은 0.05초 이하로 잘라 주세요.
5. 형식: 48kHz/24bit WAV 원본 보관, 앱에는 44.1kHz 모노 AAC(m4a) 96kbps로 변환해서 넣습니다. 음량 -16 LUFS 맞춤.
6. 욕 모드는 사람을 비하하지 않고 상황에 대한 감탄사로만. 심박 경고는 어떤 말투든 진지하게.

`;
for (const [key, ls] of sections) {
  md += `## ${TITLE[key] ?? key} (${ls.length}개)\n\n| id | 상황 · 톤 | 대사 |\n|---|---|---|\n`;
  for (const l of ls) md += `| \`${l.id}\` | ${l.when} · ${MOOD[l.mood]}${l.short ? ' · 짧게' : ''} | ${l.parts.join(' ｜ ').replace(/\|/g, '\\|')} |\n`;
  md += '\n';
}
writeFileSync(join(out, 'SCRIPT.md'), md);
console.log(st);
