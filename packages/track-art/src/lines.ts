/**
 * 그날 코치가 한 말 중에서 스티커에 넣을 '제일 웃긴 멘트'를 고른다.
 *
 * 웃긴 건 대개 룰렛 기어가 바뀔 때(segment_start), 친구가 조종할 때(friend), 너무 빠를 때(too_fast) 나온다.
 * 느릴 때(too_slow) 말은 자세 요령과 응원이라 뒤로 민다.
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
  too_slow: 1,
  segment_start: 3,
  friend: 3,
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
  if (!text || NEVER.has(line.type) || /심박|heart rate/i.test(text)) return -Infinity;
  let s = TYPE_SCORE[line.type] ?? 0;
  s += MOOD_SCORE[line.mood ?? ''] ?? 0;
  // 영어는 같은 말도 글자 수가 1.6배쯤 길다
  const n = [...text].length / (/[가-힣]/.test(text) ? 1 : 1.6);
  if (n < 8) s -= 4;
  else if (n <= 48) s += 1.5;
  else if (n > 70) s -= 2;
  if (/[!?~]/.test(text)) s += 0.5;
  if (/ㅋ|ㅎㅎ/.test(text)) s += 1;
  // 상황 비유·밈 장치가 들어간 말 (pace-engine lines/의 웃음 장치)
  if (/멧돼지|막차|지하철|지각|엘리베이터|사장님|배달|빨래|경찰|사이렌|전 애인|흑역사|슬리퍼|치킨|아이스크림|치타|로켓|인간|거북이|비둘기|네발|체면|이성은/.test(text)) s += 1.5;
  if (/turtle|pigeon|rocket|human|all fours|dignity|pajamas|flip-flops|oven|leash|speed camera|ticket|coffee|pizza|screenshot|followers|hoodie|charger|playlist|cloud/i.test(text)) s += 1.5;
  return s;
}

/** 코치가 말 앞뒤에 붙이는 페이스 안내("목표 5분 30초.", "목표보다 12초 빠름.")는 스티커에선 군더더기라 뺀다 */
const withoutPace = (text: string): string =>
  text.trim().replace(/^목표보다 \d+초 빠름\. /, '').replace(/ 목표 \d+분( \d+초)?\.$/, '')
    .replace(/^\d+ seconds? too fast\. /, '').replace(/ Target \d+ minutes?( \d+ seconds?)?\.$/, '');

/** 웃긴 순서로 겹치지 않게. 첫 번째가 기본 멘트, 나머지는 '다른 멘트' 버튼용 */
export function rankFunnyLines(lines: CoachLine[], limit = 8): string[] {
  const seen = new Set<string>();
  return lines
    .map((l, i) => { const text = withoutPace(l.text); return { text, score: funnyScore({ ...l, text }), i }; })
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
