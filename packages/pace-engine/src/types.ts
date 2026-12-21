/** 모든 페이스는 초/km, 거리는 미터, 시간은 초, 시각은 epoch ms. */

export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Goal = 'health' | '5k' | '10k' | 'half' | 'full';

export type SessionType =
  | 'easy' // 편하게 달리기
  | 'recovery' // 회복런
  | 'long' // 롱런
  | 'tempo' // 템포(역치)
  | 'interval' // 인터벌(VO2max)
  | 'progression' // 점점 빠르게
  | 'chaos' // 미친 페이스 룰렛: 한 러닝 안에서 기어가 계속 바뀜
  | 'rest'; // 쉬는 날 권장

/** 미친 페이스 모드의 기어. 느린 순서. 실제 페이스는 내 체력 존에서 나온다. */
export type Gear = 'crawl' | 'easy' | 'cruise' | 'tempo' | 'fast' | 'sprint';

/** 코치 말투. calm = 친절한 코치, roast = 바이럴용 놀리는 코치 */
export type Voice = 'calm' | 'roast' | 'spicy';

/** 페이스 교정 방식. adaptive = 벗어난 정도에 따라 5/7/9초 간격으로 계속 교정 (기본), classic = 예전 방식(45초 쿨다운) */
export type FeedbackMode = 'adaptive' | 'classic';

export type SegmentKind = 'warmup' | 'build' | 'steady' | 'work' | 'jog' | 'cooldown';

/** 1(아주 쉬움) ~ 5(한계). 앱 UI의 '힘듦' 버튼. */
export type Effort = 1 | 2 | 3 | 4 | 5;

export interface Profile {
  level: Level;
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
  targetPace?: number;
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
  /** 1km 스플릿(초) */
  splits?: number[];
  avgHr?: number;
  maxHr?: number;
  elevationGainM?: number;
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
  /** 계획한 구간 시간(초). 미친 페이스 모드는 시간 기준으로 만든다 */
  durationS?: number;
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
  | 'chaos_intro'
  | 'chaos_down'
  | 'chaos_up';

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
  /** 'chaos'면 미친 페이스 룰렛 플랜 */
  mode?: 'chaos';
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
  | 'finish';

/** 음성 앞에 깔 효과음. 사람 코치의 손짓처럼 말보다 먼저 방향을 알려준다 */
export type CueTone = 'speed_up' | 'slow_down' | 'good' | 'alert' | 'info';
/** 음성 합성에 넘길 감정 힌트 (TTS instructions / 녹음 디렉션용) */
export type CueMood = 'hype' | 'annoyed' | 'chill' | 'proud' | 'urgent' | 'neutral';

export interface Cue {
  type: CueType;
  t: number;
  text: string;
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
  currentPace: number | null;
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
  actualPace: number;
  deltaS: number;
  /** 목표 오차 안에 있었던 시간 비율 */
  inRange: number;
}

export interface RunReport {
  segments: SegmentReport[];
  /** 0~100 페이스 준수 점수 */
  compliance: number;
  /** 사용자가 고르지 않았을 때 엔진이 추정한 힘듦 */
  estimatedEffort: Effort;
  highlights: string[];
}
