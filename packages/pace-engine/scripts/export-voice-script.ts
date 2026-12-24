/**
 * 녹음용 대본 내보내기: npm run voice-script (packages/pace-engine에서)
 * → docs/voice/SCRIPT.md (읽는 대본), voice-script.csv (엑셀용), sheets.json (대본 페이지와 자르기 스크립트가 읽음)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALL_PACKS } from '../src/lines';
import { buildSheets, sheetStats, type Sheet } from '../src/voice-script';

const out = join(dirname(fileURLToPath(import.meta.url)), '../../../docs/voice');
mkdirSync(out, { recursive: true });

const sheets = buildSheets();
const MOOD: Record<string, string> = { hype: '신나게', annoyed: '투덜투덜', urgent: '다급하고 진지하게', chill: '느긋하게', proud: '뿌듯하게', neutral: '차분하게' };
const VOICE: Record<Sheet['voice'], string> = { roast: '기본(놀림)', calm: '친절', spicy: '욕 모드 (19+)', numbers: '숫자·안내말' };
const csv = (rows: (string | number)[][]) => '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';

writeFileSync(join(out, 'sheets.json'), JSON.stringify(sheets.map((s) => ({
  no: s.no, pack: ALL_PACKS.find((p) => p.id === s.pack)!.name, voice: s.voice, voiceName: VOICE[s.voice], priority: s.priority,
  lines: s.lines.map((l) => ({ id: l.id, text: l.text, when: l.when, mood: MOOD[l.mood], short: l.short })),
})), null, 1) + '\n');

writeFileSync(join(out, 'voice-script.csv'), csv([
  ['장', '순서', '대사', '언제', '톤', '짧게', '말투', '순위', '파일 이름'],
  ...sheets.flatMap((s) => s.lines.map((l, i) => [s.no, i + 1, l.text, l.when, MOOD[l.mood]!, l.short ? 'Y' : '', VOICE[s.voice], s.priority, l.id])),
]));

const all = sheetStats(sheets);
const by = (v: Sheet['voice']) => sheetStats(sheets.filter((s) => s.voice === v));
const first = sheets.filter((s) => s.priority === 1 && (s.voice === 'roast' || s.voice === 'numbers'));
const f = sheetStats(first);
let md = `# 녹음 대본

> 자동 생성 파일이에요. 대사는 \`packages/pace-engine/src/lines/\`에서 고치고 \`npm run voice-script\`를 다시 돌려요.

| | 장 | 줄 | 읽는 시간(어림) |
|---|---|---|---|
${(['roast', 'numbers', 'calm', 'spicy'] as const).map((v) => { const s = by(v); return `| ${VOICE[v]} | ${s.sheets} | ${s.lines} | ${s.minutes}분 |`; }).join('\n')}
| **전부** | **${all.sheets}** | **${all.lines}** | **${all.minutes}분** |

제일 자주 들리는 **${first[0]!.no}~${first[first.length - 1]!.no}장 (${f.lines}줄, 약 ${f.minutes}분)** 부터 하면 돼요. 녹음이 없는 대사는 기기 음성으로 읽으면 되니 한 번에 다 할 필요는 없어요.

## 녹음하는 법

1. 한 장을 파일 하나로 녹음해요. 위에서부터 순서대로, **줄과 줄 사이는 3초** 쉬어요. 문장 안에서는 1초 넘게 쉬지 않아요.
2. 번호, 상황 설명은 읽지 않아요. 대사만 읽어요.
3. 틀리면 그 장만 처음부터 다시 녹음해요. 한 줄 빠지거나 더 들어가면 자르는 단계에서 잡혀요.
4. 파일 이름은 **장 번호**예요. \`01.m4a\`, \`02.m4a\`처럼. 시즌 대본은 \`s2027-spring-01.m4a\`처럼 장에 적힌 그대로.
5. 이불이나 옷이 많은 조용한 방에서, 폰은 입에서 한 뼘. 모든 장을 같은 자리에서 해요.
6. "짧게" 표시는 1~2초 안에. 달리면서 5~9초마다 들리는 말이에요.

## 앱에 들어가는 파일 이름

\`팩.말투.순간.번호.m4a\` 예: \`base.roast.slow_warn.03.m4a\`. 숫자는 \`num.min.5\`(5분), \`num.sec.30\`(30초), \`num.km.3\`(3킬로).
장 녹음을 이 이름으로 자르는 건 스크립트가 해요: \`python3 packages/pace-engine/scripts/split-recordings.py <녹음 폴더> <저장 폴더>\`

`;
for (const s of sheets) {
  md += `## ${s.no}장 · ${VOICE[s.voice]}\n\n`;
  let when = '';
  s.lines.forEach((l, i) => {
    if (l.when !== when) { when = l.when; md += `${i ? '\n' : ''}**${l.when}** (${MOOD[l.mood]}${l.short ? ', 짧게' : ''})\n\n`; }
    md += `${i + 1}. ${l.text}\n`;
  });
  md += '\n';
}
writeFileSync(join(out, 'SCRIPT.md'), md);
console.log({ all, roast: by('roast'), numbers: by('numbers'), calm: by('calm'), spicy: by('spicy'), first: f });
