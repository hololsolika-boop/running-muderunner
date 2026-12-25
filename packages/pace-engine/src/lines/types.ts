import type { CueMood, CueTone, Voice } from '../types';

/**
 * 코치 대사.
 *
 * 쓰는 규칙
 * - 느릴 때는 혼내지 않는다. 비교·횟수 세기·"또 느려" 금지. 바로 써먹을 요령이나 웃긴 응원만.
 * - 놀리는 건 지금 뛰는 상황뿐. 외모·몸무게·성별·나이·지역은 안 건드린다.
 * - 대사에는 숫자·이름 자리({p} 같은 것)를 넣지 않는다. 숫자는 INFO가 앞뒤에 따로 붙인다.
 *   그래야 대사 하나 = 녹음 파일 하나가 된다.
 * - 유행어·밈·계절 얘기는 기본 세트가 아니라 시즌 팩(lines/seasons.ts)에 넣는다. 금방 낡기 때문.
 * - 이미 있는 대사는 지우거나 순서를 바꾸지 말고 묶음 맨 뒤에만 더한다. 순서가 녹음 파일 이름이다.
 */

export interface MomentInfo {
  /** 언제 나오는 말인지 */
  when: string;
  /** 연기 톤 (친절 말투는 항상 차분하게) */
  mood: CueMood;
  tone?: CueTone;
  /** 5~9초마다 반복될 수 있어 1~2초 안에 끝나야 하는 말 */
  short?: boolean;
  /** 녹음 순서. 1 = 제일 자주 들리는 말 */
  priority: 1 | 2 | 3;
}

const m = (when: string, mood: CueMood, priority: 1 | 2 | 3, tone?: CueTone, short?: boolean): MomentInfo => ({ when, mood, priority, tone, short });

/** 대사가 나오는 순간 전부. 새 순간이 필요하면 여기에 먼저 추가한다 */
export const MOMENTS = {
  slow_warn: m('느려지기 시작했을 때 첫마디', 'hype', 1, 'speed_up'),
  slow_warn_again: m('오늘 여러 번 느려졌을 때 (다독이기)', 'chill', 1, 'speed_up'),
  slow_mild: m('아직 살짝 느릴 때', 'hype', 1, 'speed_up', true),
  slow_medium: m('아직 좀 느릴 때', 'hype', 1, 'speed_up', true),
  slow_severe: m('많이 느릴 때', 'chill', 1, 'speed_up', true),
  slow_closing: m('느렸다가 목표에 가까워지는 중', 'hype', 1, 'speed_up', true),
  slow_overshoot: m('늦추다가 너무 느려졌을 때', 'chill', 1, 'speed_up', true),
  fast_warn: m('너무 빠를 때 첫마디', 'chill', 1, 'slow_down'),
  fast_warn_easy: m('쉬는 구간인데 빠를 때 첫마디', 'chill', 1, 'slow_down'),
  fast_warn_warmup: m('워밍업인데 빠를 때 첫마디', 'chill', 1, 'slow_down'),
  fast_mild: m('아직 살짝 빠를 때', 'chill', 1, 'slow_down', true),
  fast_medium: m('아직 좀 빠를 때', 'chill', 1, 'slow_down', true),
  fast_severe: m('많이 빠를 때', 'urgent', 1, 'slow_down', true),
  fast_closing: m('빨랐다가 목표에 가까워지는 중', 'chill', 1, 'slow_down', true),
  fast_overshoot: m('올리다가 너무 빨라졌을 때', 'chill', 1, 'slow_down', true),
  back: m('페이스를 다시 맞췄을 때', 'proud', 1, 'good'),
  back_from_slow: m('느렸다가 다시 올라왔을 때 (진심으로 칭찬)', 'proud', 1, 'good'),

  gear_crawl: m('룰렛: 거북이 새끼 (쉬는 기어) 시작', 'chill', 2, 'info'),
  gear_easy: m('룰렛: 아직 멀쩡 (편한 기어) 시작', 'chill', 2, 'info'),
  gear_cruise: m('룰렛: 정신 차림 (중간 기어) 시작', 'chill', 2, 'info'),
  gear_tempo: m('룰렛: 진심 모드 (빠른 기어) 시작', 'hype', 2, 'info'),
  gear_fast: m('룰렛: 눈 돌아감 (더 빠른 기어) 시작', 'hype', 2, 'info'),
  gear_sprint: m('룰렛: 인간 포기 (전력질주) 시작', 'hype', 2, 'info'),
  countdown: m('기어 바뀌기 10초 전', 'hype', 2, 'info'),
  chaos_warmup: m('룰렛 러닝 시작', 'hype', 2, 'info'),
  chaos_cooldown: m('룰렛 끝, 쿨다운', 'chill', 2, 'info'),
  start_warmup: m('일반 러닝: 워밍업 시작', 'chill', 2, 'info'),
  start_build: m('일반 러닝: 속도 올리는 구간', 'hype', 2, 'info'),
  start_steady: m('일반 러닝: 본 구간', 'chill', 2, 'info'),
  start_work: m('일반 러닝: 빠른 구간', 'hype', 2, 'info'),
  start_jog: m('일반 러닝: 쉬는 조깅', 'chill', 2, 'info'),
  start_cooldown: m('일반 러닝: 쿨다운', 'chill', 2, 'info'),
  split_first: m('첫 1킬로 통과', 'proud', 2),
  split_faster: m('1킬로 통과, 앞 1킬로보다 빨라짐', 'proud', 2),
  split_slower: m('1킬로 통과, 앞 1킬로보다 느려짐 (다독이기)', 'chill', 2),
  split_even: m('1킬로 통과, 앞 1킬로와 비슷', 'chill', 2),

  hill_up: m('오르막이 시작됐을 때 (느려져도 된다고)', 'chill', 2, 'info'),
  hill_top: m('오르막을 다 올라왔을 때', 'proud', 2, 'good'),
  hill_down: m('내리막이 시작됐을 때 (더 밟지는 말라고)', 'chill', 2, 'info'),

  halfway: m('절반 지점', 'hype', 3),
  adjusted: m('힘들어해서 목표를 늦춰 줄 때', 'chill', 3, 'info'),
  hr_high: m('심박이 너무 높을 때 (농담 없이 진지하게)', 'urgent', 3, 'alert'),
  finish_good: m('완주, 페이스를 잘 지킴', 'proud', 3, 'good'),
  finish_mid: m('완주, 반쯤 지킴', 'proud', 3, 'good'),
  finish_hard: m('완주, 힘든 날 (제일 따뜻하게)', 'proud', 3, 'good'),
  hello_dawn: m('시작 인사 (새벽 4시~7시)', 'chill', 3),
  hello_morning: m('시작 인사 (아침 7시~11시)', 'chill', 3),
  hello_day: m('시작 인사 (낮 11시~5시)', 'chill', 3),
  hello_evening: m('시작 인사 (저녁 5시~9시)', 'chill', 3),
  hello_night: m('시작 인사 (밤 9시~12시)', 'chill', 3),
  hello_late: m('시작 인사 (밤 12시~새벽 4시)', 'chill', 3),
  friend_p3: m('링크로 3분 페이스(인간 포기)를 눌렀을 때', 'hype', 3, 'alert'),
  friend_p4: m('링크로 4분 페이스(눈 돌아감)를 눌렀을 때', 'hype', 3, 'alert'),
  friend_p5: m('링크로 5분 페이스(진심 모드)를 눌렀을 때', 'hype', 3, 'alert'),
  friend_p6: m('링크로 6분 페이스(정신 차림)를 눌렀을 때', 'chill', 3, 'info'),
  friend_p7: m('링크로 7분 페이스(아직 멀쩡)를 눌렀을 때', 'chill', 3, 'info'),
  start_free: m('그냥 뛰기 시작 (계획도 끝도 없이)', 'chill', 3, 'info'),
  friend_p12: m('링크로 12분 페이스(거북이 새끼)를 눌렀을 때', 'chill', 3, 'good'),
} as const satisfies Record<string, MomentInfo>;

export type Moment = keyof typeof MOMENTS;
export type VoiceLines = Partial<Record<Moment, readonly string[]>>;

/**
 * 대사 묶음 하나. 기본 세트도 시즌 업데이트도 같은 모양이다.
 * 시즌 팩은 기본 세트를 바꾸지 않고 그 위에 더해지며, 기간이 지나면 저절로 빠진다.
 */
export interface LinePack {
  /** 녹음 파일 이름 앞부분. 영문 소문자·숫자·- 만. 한번 정하면 바꾸지 않는다 */
  id: string;
  name: string;
  /** 켜지는 날과 꺼지는 날 (YYYY-MM-DD, 둘 다 포함, 기기 날짜 기준). 없으면 계속 */
  from?: string;
  to?: string;
  lines: Partial<Record<Voice, VoiceLines>>;
}

/**
 * 이어 붙일 녹음 조각. id = 녹음 파일 이름, tts = 미리 녹음할 수 없는 말(친구 이름).
 */
export type VoiceClip = { id: string } | { tts: string };
