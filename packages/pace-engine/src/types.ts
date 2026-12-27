import type { AltSource, PaceBand } from './grade';
import type { VoiceClip } from './lines/types';

/** 모든 페이스는 초/km, 거리는 미터, 시간은 초, 시각은 epoch ms. */

export type Goal = 'health' | '5k' | '10k' | 'half' | 'full';

export type SessionType =
  | 'easy' // 편하게 달리기
  | 'recovery' // 회복런
  | 'long' // 롱런
  | 'tempo' // 템포(역치)
  | 'interval' // 인터벌(VO2max)
  | 'progression' // 점점 빠르게
  | 'chaos' // 미친 페이스 룰렛: 한 러닝 안에서 기어가 계속 바뀜
  | 'free' // 그냥 뛰기: 끝도 구간도 없이
  | 'rest'; // 쉬는 날 권장

/** 미친 페이스 모드의 기어. 느린 순서. 실제 페이스는 내 체력 존에서 나온다. */
export type Gear = 'crawl' | 'easy' | 'cruise' | 'tempo' | 'fast' | 'sprint';

/** 코치 말투. calm = 친절한 코치, roast = 바이럴용 놀리는 코치 */
export type Voice = 'calm' | 'roast' | 'spicy' | 'exm' | 'exf';

/** 페이스 교정 방식. adaptive = 벗어난 정도에 따라 5/7/9초 간격으로 계속 교정 (기본), classic = 예전 방식(45초 쿨다운) */
export type FeedbackMode = 'adaptive' | 'classic';

export type SegmentKind = 'warmup' | 'build' | 'steady' | 'work' | 'jog' | 'cooldown';

/** 1(아주 쉬움) ~ 5(한계). 앱 UI의 '힘듦' 버튼. */
export type Effort = 1 | 2 | 3 | 4 | 5;

export interface Profile {
  /** 거리 단위 (없으면 km) */
  unit?: 'km' | 'mi';
  goal: Goal;
  /** 주에 달리고 싶은 날 수 (1~7) */
  daysPerWeek: number;
  age?: number;
  restingHr?: number;
  maxHr?: number;
  /** 사용자가 직접 입력한 최근 기록 (예: 5km 28분). 초기 추정에 사용. */
  recentRace?: { distanceM: number; durationS: number; at?: number };
}

export interface SegmentResult {
  kind: SegmentKind;
  distanceM: number;
  durationS: number;
  /** 목표 페이스. 언덕이 있었으면 경사를 반영한 값 */
  targetPace?: number;
  /** 경사를 평지로 환산한 거리. 거의 평지였으면 없음 */
  flatDistanceM?: number;
  avgHr?: number;
}

export interface RunRecord {
  id: string;
  startedAt: number;
  type: SessionType;
  distanceM: number;
  durationS: number;
  /** 러닝 후 사용자가 고른 힘듦. 없으면 엔진이 추정한다. */
  effort?: Effort;
  segments?: SegmentResult[];
  /** 1km(마일을 쓰면 1마일) 스플릿(초) */
  splits?: number[];
  /** 스플릿을 마일로 끊었으면 'mi'. 없으면 km */
  splitUnit?: 'mi';
  avgHr?: number;
  maxHr?: number;
  elevationGainM?: number;
  elevationLossM?: number;
  /** 페이스 점수 0.00~100.00 */
  paceScore?: number;
  /** AI 추천의 테마 런이면 그 id (themes.ts) */
  theme?: string;
  temperatureC?: number;
  /** 'race' 같은 전력 질주 기록이면 true. 체력 추정에 가장 강하게 쓰인다. */
  isRace?: boolean;
}

export interface Zones {
  /** 각 존의 [빠른쪽, 느린쪽] 페이스 */
  recovery: [number, number];
  easy: [number, number];
  marathon: [number, number];
  threshold: [number, number];
  interval: [number, number];
  repetition: [number, number];
}

export interface FitnessEstimate {
  /** Jack Daniels VDOT 지수 */
  vdot: number;
  /** 대화가 되는 편한 페이스(존의 중앙값) */
  easyPace: number;
  zones: Zones;
  /** 0~1. 내 데이터가 얼마나 반영됐는지 */
  confidence: number;
  /** 최근 체력 변화율(+ 면 좋아짐), 데이터 부족 시 0 */
  trend: number;
  source: 'prior' | 'history' | 'blend';
  samples: number;
}

export interface LoadState {
  /** 최근 7일 부하 (EWMA, 세션 RPE 기반) */
  acute: number;
  /** 최근 28일 부하 (EWMA) */
  chronic: number;
  /** acute / chronic. 0.8~1.3이 안전 구간 */
  acwr: number;
  /** 체력(chronic) - 피로(acute): 높을수록 상쾌 */
  form: number;
  /** 0~100 컨디션 점수 */
  readiness: number;
  weekDistanceM: number;
  lastWeekDistanceM: number;
  hoursSinceLastRun: number;
  hoursSinceLastHard: number;
}

export interface PlanSegment {
  kind: SegmentKind;
  label: string;
  distanceM: number;
  /** 목표 페이스 */
  pace: number;
  /** 허용 오차(초). 이 안이면 '좋아요' */
  tolerance: number;
  /** 미친 페이스 모드의 기어 */
  gear?: Gear;
  /** 구간 시간(초). 있으면 거리가 아니라 이 시간이 다 되면 끝난다 (룰렛, 인터벌의 쉬는 시간, 링크로 바꾼 30초) */
  durationS?: number;
  /** 링크로 들어온 사람이 고른 페이스 */
  move?: FriendMove;
  /** 페이스를 안 정한 구간. pace는 자리만 채운 값이라 보여 주거나 채점하지 않는다 */
  anyPace?: boolean;
}

export type ReasonCode =
  | 'cold_start'
  | 'low_readiness'
  | 'acwr_high'
  | 'acwr_low'
  | 'recent_hard'
  | 'hard_due'
  | 'long_day'
  | 'rest_due'
  | 'warmup_explain'
  | 'easy_pace'
  | 'trend_up'
  | 'trend_down'
  | 'weekly_cap'
  | 'heat'
  | 'cold'
  | 'goal'
  | 'theme_soft'
  | 'interval_pace'
  | 'interval_own'
  | 'chaos_intro';

export interface Reason {
  code: ReasonCode;
  params: Record<string, number | string>;
  text: string;
}

export interface Plan {
  type: SessionType;
  segments: PlanSegment[];
  totalDistanceM: number;
  estDurationS: number;
  reasons: Reason[];
  fitness: FitnessEstimate;
  load: LoadState;
  /** 'chaos' = 미친 페이스 룰렛, 'free' = 그냥 뛰기 */
  mode?: 'chaos' | 'free';
  /** AI 추천의 테마 런이면 그 id. 전 애인 뛰어옴이면 'exf' 또는 'exm' */
  theme?: string;
  /** 이 플랜은 설정과 상관없이 이 말투로 (전 애인 뛰어옴) */
  voice?: Voice;
  /** 다음 구간을 미리 안 알려 준다 */
  surprise?: boolean;
  /** 사용자가 직접 짠 플랜. 힘들어해도 목표를 안 바꾸고, 구간이 바뀌기 10초 전에 알려 준다 */
  custom?: boolean;
  /** 플랜을 만든 난수 시드 (같은 시드 = 같은 플랜) */
  seed?: number;
}

export interface PlanContext {
  now: number;
  /** 0=일요일 ... 6=토요일 (기기 로컬 기준). 없으면 now의 UTC 요일 */
  weekday?: number;
  temperatureC?: number;
  /** 사용자가 고른 오늘 러닝 (자동 선택 무시) */
  forceType?: SessionType;
  /** 오늘 가능한 최대 시간(분) */
  maxMinutes?: number;
}

/** 실시간 샘플: GPS/센서에서 1~5초마다 */
export interface Sample {
  /** 러닝 시작 후 경과 초 (일시정지 제외) */
  t: number;
  /** 누적 거리 미터 */
  d: number;
  hr?: number;
  /** 고도(m)와 어디서 쟀는지. 있으면 경사를 목표 페이스에 반영한다 */
  alt?: number;
  altSource?: AltSource;
}

export type CueType =
  | 'segment_start'
  | 'too_fast'
  | 'too_slow'
  | 'on_pace'
  | 'split'
  | 'hr_high'
  | 'adjusted'
  | 'halfway'
  | 'countdown'
  | 'closing'
  | 'finish'
  /** 오르막·내리막 시작, 오르막 끝 */
  | 'hill'
  /** 친구 조종 모드: 친구가 기어를 바꿈 */
  | 'friend';

/** 음성 앞에 깔 효과음. 사람 코치의 손짓처럼 말보다 먼저 방향을 알려준다 */
export type CueTone = 'speed_up' | 'slow_down' | 'good' | 'alert' | 'info';
/** 음성 합성에 넘길 감정 힌트 (TTS instructions / 녹음 디렉션용) */
export type CueMood = 'hype' | 'annoyed' | 'chill' | 'proud' | 'urgent' | 'neutral';

export interface Cue {
  type: CueType;
  t: number;
  text: string;
  /** 녹음 파일로 이어 말할 때의 순서. 없으면(범위 밖 숫자 등) text를 기기 음성으로 읽는다 */
  clips?: VoiceClip[];
  /** 음성으로 읽을지 (TTS) */
  speak: boolean;
  tone?: CueTone;
  mood?: CueMood;
  /** 지금 말하고 있는 걸 끊고 바로 말할지 (교정·구간 전환) */
  interrupt?: boolean;
  data?: Record<string, number | string>;
}

export interface LiveState {
  segmentIndex: number;
  segment: PlanSegment;
  /** 현재 구간 목표(실시간 조정 반영) */
  targetPace: number;
  /** 지금 경사 (비율, 0.05 = 오르막 5%). 평지거나 고도를 모르면 0 */
  grade: number;
  /** 경사를 반영한, 맞다고 볼 페이스 범위. 평지면 둘 다 targetPace */
  paceBand: PaceBand;
  /** 화면에 보여 줄 지금 페이스 (5초 단위, 자잘하게 안 바뀜) */
  currentPace: number | null;
  /** 벗어나 있지만 맞춰 가는 중 */
  closing: boolean;
  avgPace: number | null;
  distanceM: number;
  elapsedS: number;
  segmentProgress: number;
  totalProgress: number;
  finished: boolean;
}

export interface SegmentReport {
  kind: SegmentKind;
  label: string;
  targetPace: number;
  /** 언덕을 반영한 목표. targetPace와 3초 넘게 다를 때만 */
  hillTargetPace?: number;
  actualPace: number;
  deltaS: number;
  /** 페이스를 안 정한 구간. targetPace와 deltaS는 뜻이 없다 */
  anyPace?: boolean;
  /** 목표 오차 안에 있었던 시간 비율 */
  inRange: number;
}

/** 페이스 점수의 다섯 항목: 정확도, 흔들림, 전환, 고비(최악의 10%), 쏠림 */
export type ScorePart = 'accuracy' | 'steady' | 'switching' | 'worst' | 'drift';

export interface PaceScore {
  /** 0.00 ~ 100.00 */
  total: number;
  /** 항목별 0~100 */
  parts: Record<ScorePart, number>;
  /** 점수로 바꾸기 전 값. 0이면 완벽. 나중에 실제 기록으로 곡선을 다시 맞출 때 쓴다 */
  miss: number;
  /** 플랜을 채운 비율 */
  completion: number;
}

export interface RunReport {
  segments: SegmentReport[];
  /** 페이스 점수. 채점할 만큼(3분) 안 뛰었으면 null, 예전 기록엔 없음 */
  score?: PaceScore | null;
  /** 0~100 페이스 준수 점수 */
  compliance: number;
  /** 사용자가 고르지 않았을 때 엔진이 추정한 힘듦 */
  estimatedEffort: Effort;
  highlights: string[];
}

/** 링크로 들어온 사람이 고르는 페이스. p3 = 1km를 3분에. 이름과 설명은 friend-pace.ts */
export type FriendMove = 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p12';

export type FriendRefusal =
  /** 지금 없는 버튼 */
  | 'unknown' | 'warmup' | 'cooldown' | 'finished' | 'hard_now' | 'recovering'
  | 'hr_high' | 'hard_cap' | 'limit' | 'too_soon' | 'paused';

export interface FriendResult {
  ok: boolean;
  reason?: FriendRefusal;
  /** 친구 화면에 보여줄 한 줄 (성공이면 코치가 러너에게 한 말) */
  text: string;
  /** 러너에게 말할 큐 (성공일 때만) */
  cues: Cue[];
}

/** 친구 화면 버튼을 켜고 끄는 데 쓰는 지금 상태 */
export interface FriendStatus {
  /** 버튼마다 지금 못 누르는 이유. null이면 누를 수 있음 */
  no: Record<FriendMove, FriendRefusal | null>;
  /** 빠른 페이스를 더 누를 수 있는 횟수 */
  attacksLeft: number;
  /** 방금 누가 바꿔서 아무도 못 바꾸는 남은 초. 바로 바꿀 수 있으면 0 */
  gapS: number;
  /** too_soon, recovering이면 다시 누를 수 있기까지 남은 초 */
  waitS: number;
}
