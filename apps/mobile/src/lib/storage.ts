import AsyncStorage from '@react-native-async-storage/async-storage';
import { markDeleted, markDirty } from './cloud/sync';
import type { FriendId } from './friend';
import { clearLive } from './run-log';
import type { ExVoice, FriendSort, IntervalSetup, Profile, RunRecord, RunReport, SessionType, Voice } from '@mirun/pace-engine';

/** GPS 한 점. 2단계(트랙 모양 인스타 스티커)에서 그대로 쓴다 */
export interface TrackPoint {
  lat: number;
  lng: number;
  /** 러닝 시작 후 경과 초 (일시정지 제외) */
  t: number;
  /** 고도(m), 기기가 주면 */
  alt?: number;
  /** 위치 정확도(m) */
  acc?: number;
}

export interface SpokenLine {
  t: number;
  text: string;
  type: string;
  /** 엔진의 감정 힌트. 스티커 멘트 고를 때 웃긴 말 가려내는 데 씀 */
  mood?: string;
}

export interface SavedRun {
  record: RunRecord;
  report: RunReport;
  /** 일시정지로 끊긴 구간마다 한 줄 */
  track: TrackPoint[][];
  planType: SessionType;
  mode?: 'chaos' | 'free';
  voice: Voice;
  /** 코치가 실제로 한 말들. 2단계 스티커의 '오늘의 멘트' 고를 때 씀 */
  lines: SpokenLine[];
}

/** 혼자든 방해받으며든 고르는 세 가지: 그냥 뛰기, AI 추천, 전 애인 뛰어옴 */
export type RunMode = 'free' | 'ai' | 'ex';

export type Gender = 'm' | 'f';

export interface Settings {
  profile: Profile;
  /** 전 애인 말투는 전 애인 뛰어옴에서만 쓴다 (플랜이 정한다) */
  voice: Exclude<Voice, ExVoice>;
  /** 19+ 욕 모드를 켜도 된다고 사용자가 직접 확인했는지 */
  adultConfirmed: boolean;
  /** 말 앞 효과음 */
  earcons: boolean;
  /** 코치 말·효과음 끄기 */
  muted?: boolean;
  /** 달리는 화면에서 지도 대신 졸라맨 레인을 본다 (없으면 지도) */
  hideRunMap?: boolean;
  /** 고른 기기 음성 (없으면 자동으로 제일 좋은 한국어 음성) */
  voiceId?: string;
  /** 벗어났을 때 다시 말하는 간격(초) */
  intervals: { mild: number; medium: number; severe: number };
  /** 오르막·내리막을 목표 페이스에 반영할지 */
  hills: boolean;
  /** 신호등처럼 멈춰 서면 시간을 저절로 멈출지 */
  autoPause: boolean;
  /** 로그인했을 때 러닝 기록(GPS 경로 포함)을 클라우드에 백업할지. 켤 때 따로 동의를 받는다 */
  cloudBackup: boolean;
  /** 만 14세 이상 확인과 약관 동의. 약관이 크게 바뀌면 AGREEMENT를 올려서 다시 받는다 */
  agreed?: { version: number; at: number };
  /** 첫 실행 가입 화면을 지나갔는지 (가입했거나 '나중에'를 눌렀거나) */
  welcomed?: boolean;
  /** 처음 화면에서 이름·성별·아이콘을 만들었는지 */
  profiled?: boolean;
  /** 성별. 안 밝혔으면 없음. 폰에만 두고 어디에도 안 보낸다 */
  gender?: Gender;
  /** 기어별 비트: 기어마다 BPM이 다른 드럼 비트를 깐다 */
  beats: boolean;
  /** 링크로 들어온 사람과 친구에게 보일 내 이름. 코치가 소리 내어 읽으므로 8글자까지 */
  nickname: string;
  /** 친구 기능을 시작했으면 내 코드와 비밀 키 */
  friendId?: FriendId;
  /** 방해 링크 끝에 붙는 값. 새로 만든 적이 없으면 없다 */
  liveLink?: string;
  /** 인터벌런에서 정해 둔 것 */
  interval?: IntervalSetup;
  /** 오늘 탭에서 마지막에 고른 것. 없으면 그냥 뛰기 */
  runMode?: RunMode;
  /** 그냥 뛰기에서 정한 페이스(초/km). 없으면 6분 */
  freePace?: number;
  /** 그냥 뛰기에서 페이스도 안 정하기 */
  freeAny?: boolean;
  /** 뒤에서 뛰어오는 사람. 없으면 전여친 */
  exWho?: ExVoice;
  /** 전 애인 모드 안내를 보고 직접 켰는지 */
  exConfirmed?: boolean;
  /** 고른 프로필 아이콘 (lib/icons.ts). 없으면 코드로 정한 그림 */
  icon?: string;
  /** 친구에게 내 기록 요약을 보여 줄지. 친구 탭에서 시작할 때 알려 주고 켠다 */
  shareStats: boolean;
  /** 친구 목록 정렬 */
  friendSort?: FriendSort;
  /** 링크를 안 열고 뛰어도 친구에게 '뛰는 중'으로 보일지 */
  showRunning: boolean;
  /** 오늘 탭에서 마지막에 고른 것: true면 방해받으며 뛰기(시작하면 링크가 열린다), false면 혼자 뛰기 */
  friendLive: boolean;
  /** 링크를 열면 뛰는 동네도 보인다는 안내를 확인했는지 */
  areaNoticed?: boolean;
  /** 방해받으며 뛰기 전 안전 안내를 확인했는지 */
  safetyNoticed?: boolean;
}

/** 지금 동의받아야 하는 약관 판 */
export const AGREEMENT = 1;

export const DEFAULT_SETTINGS: Settings = {
  profile: { goal: 'health', daysPerWeek: 3 },
  voice: 'roast',
  adultConfirmed: false,
  earcons: true,
  intervals: { mild: 9, medium: 7, severe: 5 },
  hills: true,
  autoPause: true,
  cloudBackup: false,
  // 자기 음악 들으면서 뛰는 사람이 많아서 기본은 끔 (나 탭에서 켬)
  beats: false,
  nickname: '',
  shareStats: false,
  showRunning: false,
  friendLive: false,
};

const K_SETTINGS = 'mirun:settings:v1';
const K_INDEX = 'mirun:runs:index:v1';
const kRun = (id: string) => `mirun:run:${id}`;

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(K_SETTINGS);
  if (!raw) return DEFAULT_SETTINGS;
  const s = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  // 욕 모드는 확인을 거쳐야만 켜져 있을 수 있다
  if (s.voice === 'spicy' && !s.adultConfirmed) s.voice = 'roast';
  return s;
}

export async function saveSettings(s: Settings): Promise<void> {
  await AsyncStorage.setItem(K_SETTINGS, JSON.stringify(s));
}

/** 목록용 가벼운 기록(트랙 없이). 엔진 학습에도 이것만 쓴다 */
export async function loadRecords(): Promise<RunRecord[]> {
  const raw = await AsyncStorage.getItem(K_INDEX);
  return raw ? (JSON.parse(raw) as RunRecord[]) : [];
}

export async function loadRun(id: string): Promise<SavedRun | null> {
  const raw = await AsyncStorage.getItem(kRun(id));
  return raw ? (JSON.parse(raw) as SavedRun) : null;
}

// 목록은 읽어서 고친 뒤 통째로 다시 쓴다. 클라우드에서 받는 중에 러닝이 끝나도 서로 덮어쓰지 않게 하나씩 한다
let queue: Promise<unknown> = Promise.resolve();
function inOrder<R>(fn: () => Promise<R>): Promise<R> {
  const p = queue.then(fn);
  queue = p.catch(() => undefined);
  return p;
}

/** 기기에만 저장 (클라우드에서 받아온 기록을 넣을 때) */
export function saveRunLocal(run: SavedRun): Promise<void> {
  return inOrder(async () => {
    const index = (await loadRecords()).filter((r) => r.id !== run.record.id);
    index.push(run.record);
    index.sort((a, b) => a.startedAt - b.startedAt);
    await AsyncStorage.multiSet([
      [kRun(run.record.id), JSON.stringify(run)],
      [K_INDEX, JSON.stringify(index)],
    ]);
  });
}

export function deleteRunLocal(id: string): Promise<void> {
  return inOrder(async () => {
    const index = (await loadRecords()).filter((r) => r.id !== id);
    await AsyncStorage.setItem(K_INDEX, JSON.stringify(index));
    await AsyncStorage.removeItem(kRun(id));
  });
}

/** 저장 + 클라우드에 보낼 목록에 올림 (보내는 건 store.ts가 로그인·백업 설정을 보고 함) */
export async function saveRun(run: SavedRun): Promise<void> {
  await saveRunLocal(run);
  await markDirty(run.record.id);
}

export async function deleteRun(id: string): Promise<void> {
  await deleteRunLocal(id);
  await markDeleted(id);
}

/** 이 기기의 기록과 설정을 전부 지움 (계정 삭제할 때 같이 고를 수 있음) */
export async function wipeLocal(): Promise<void> {
  await clearLive();
  const ids = (await loadRecords()).map((r) => r.id);
  await AsyncStorage.multiRemove([K_SETTINGS, K_INDEX, ...ids.map(kRun)]);
}
