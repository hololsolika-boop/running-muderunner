/**
 * 그날 코치가 한 말 중에서 스티커에 넣을 '제일 웃긴 멘트'를 고른다.
 *
 * 웃긴 건 대개 혼날 때(too_fast/too_slow), 룰렛 기어가 바뀔 때(segment_start), 스플릿 비교 놀림(split)에서 나온다.
 * 심박 경고는 웃기라고 넣은 말이 아니라 안전 안내라 절대 안 고른다.
 * 반복 교정용 1~2초짜리 짧은 말("더 빨리")은 스티커에선 재미가 없어 뒤로 민다.
 */

export interface CoachLine {
  text: string;
  type: string;
  /** 엔진이 붙인 감정 힌트 (1단계 초기에 저장된 기록엔 없음) */
  mood?: string;
  t?: number;
}

const TYPE_SCORE: Record<string, number> = {
  too_fast: 3,
  too_slow: 3,
  segment_start: 2.5,
  on_pace: 2,
  split: 2,
  adjusted: 1,
  halfway: 1,
  closing: 1,
  finish: 1,
};

const NEVER = new Set(['hr_high', 'countdown']);

const MOOD_SCORE: Record<string, number> = {
  annoyed: 2,
  hype: 1.5,
  proud: 0.5,
};

/** 높을수록 웃김. 고르면 안 되는 말은 -Infinity */
export function funnyScore(line: CoachLine): number {
  const text = line.text.trim();
  if (!text || NEVER.has(line.type) || /심박/.test(text)) return -Infinity;
  let s = TYPE_SCORE[line.type] ?? 0;
  s += MOOD_SCORE[line.mood ?? ''] ?? 0;
  const n = [...text].length;
  if (n < 8) s -= 4;
  else if (n <= 48) s += 1.5;
  else if (n > 70) s -= 2;
  if (/[!?~]/.test(text)) s += 0.5;
  if (/ㅋ|ㅎㅎ/.test(text)) s += 1;
  // 상황 비유·밈 장치가 들어간 말 (roast.ts의 웃음 장치)
  if (/엘|멧돼지|막차|지각|부장|등짝|경찰|전 애인|사후르|T야|칠가이|가보자고|릴스/.test(text)) s += 1.5;
  return s;
}

/** 웃긴 순서로 겹치지 않게. 첫 번째가 기본 멘트, 나머지는 '다른 멘트' 버튼용 */
export function rankFunnyLines(lines: CoachLine[], limit = 8): string[] {
  const seen = new Set<string>();
  return lines
    .map((l, i) => ({ text: l.text.trim(), score: funnyScore(l), i }))
    .filter((x) => x.score > -Infinity)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .filter((x) => (seen.has(x.text) ? false : (seen.add(x.text), true)))
    .slice(0, limit)
    .map((x) => x.text);
}

/** 스티커 말풍선이 3줄을 넘지 않게 자른다. 문장 끝에서 자를 수 있으면 거기서 */
export function stickerQuote(text: string, max = 56): string {
  const chars = [...text.trim()];
  if (chars.length <= max) return chars.join('');
  const cut = chars.slice(0, max).join('');
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end >= max * 0.5) return cut.slice(0, end + 1);
  return `${cut.replace(/[\s,.]+$/, '')}…`;
}
