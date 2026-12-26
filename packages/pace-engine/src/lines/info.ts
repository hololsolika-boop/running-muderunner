import { GEAR_INFO } from '../chaos';
import type { Gear } from '../types';
import { perUnit, spokenPace, type Unit } from '../util';
import type { VoiceClip } from './types';

/**
 * 대사 앞뒤에 붙는 숫자 안내. 세 말투가 같이 쓰도록 '~요'도 '~해'도 아닌 짧은 명사형으로 둔다.
 * 숫자는 미리 녹음한 클립을 이어 붙인다 (내비게이션 방식). 범위를 벗어나면 clips가 null이고, 그 말은 기기 음성으로 읽는다.
 */
export interface Info { text: string; clips: VoiceClip[] | null }

/** 녹음할 숫자 범위 */
export const NUM_RANGE = { min: [1, 15], sec: [1, 59], km: [1, 42] } as const;

/** 숫자 옆에 붙는 고정 안내 (id → 읽을 말) */
export const INFO_CLIPS = {
  'info.target': '목표',
  'info.average': '완주! 평균',
  'info.than_target': '목표보다',
  'info.faster': '빠름',
  'info.after': '뒤',
  'info.rest': '쉬기',
} as const;
/** '3초 뒤, 본런'처럼 다음 구간 이름을 읽을 때 쓰는 이름 전부. planner.ts와 themes.ts의 이름을 바꾸면 여기도 바꾸고 음성을 다시 뽑는다 */
export const SEGMENT_LABELS: readonly string[] = [
  '그냥 뛰기', '동네 구경', '롱런', '마라톤 페이스',
  '본게임 1 · 왜 그랬대', '본게임 2 · 내가 뭘 잘못했는데', '본게임 3 · 잘 살아라', '본게임 · 나만 깨어 있음',
  '본게임 · 대화 되는 속도', '본게임 · 빗속 질주인 척', '본게임 · 속 안 흔들리게', '본게임 · 퇴사 각',
  '본게임 · 현지인인 척', '본런', '빌드업', '사진 찍는 구간 · 걸어도 돼요',
  '상사 생각', '숨 고르기 · 연락 금지', '숨 고르기 · 폰 넣어', '쉬기',
  '슬슬 생각남', '워밍업', '워밍업 · 로그아웃', '워밍업 · 멍하니',
  '워밍업 · 살아 있나 확인', '워밍업 · 숙소 탈출', '워밍업 · 어색함 풀기', '워밍업 · 잠 깨기',
  '워밍업 · 젖을 각오', '조금 빠르게', '쿨다운', '쿨다운 · 국밥집 방향',
  '쿨다운 · 내일 걱정은 내일', '쿨다운 · 뭐 먹을지 정하기', '쿨다운 · 씻고 자기', '쿨다운 · 얼른 집으로',
  '쿨다운 · 하루 시작', '털어내기', '템포', '편하게',
  '회복 조깅', '회의 생각',
  '빠르게',
  ...Array.from({ length: 20 }, (_, i) => `${i + 1}번째 뛰기`),
];
/** '빠르게 2/5'는 '빠르게'로 읽는다 */
export const labelId = (label: string): string => `name.seg.${label.replace(/ \d+\/\d+$/, '')}`;

const c = (id: keyof typeof INFO_CLIPS): VoiceClip => ({ id });

const num = (kind: keyof typeof NUM_RANGE, n: number): VoiceClip[] | null => {
  const [lo, hi] = NUM_RANGE[kind];
  return Number.isInteger(n) && n >= lo && n <= hi ? [{ id: `num.${kind}.${n}` }] : null;
};
const join = (...xs: Array<VoiceClip[] | null>): VoiceClip[] | null => (xs.some((x) => !x) ? null : xs.flatMap((x) => x!));

function pace(sec: number): VoiceClip[] | null {
  const s = Math.round(sec);
  return join(num('min', Math.floor(s / 60)), s % 60 ? num('sec', s % 60) : []);
}

export const INFO = {
  target: (p: number, u: Unit = 'km'): Info => ({ text: `목표 ${spokenPace(p, u)}.`, clips: join([c('info.target')], pace(perUnit(p, u))) }),
  /** 시간으로 끝나는 쉬는 구간 */
  rest: (sec: number): Info => ({ text: `${sec < 60 ? `${sec}초` : spokenPace(sec)} 쉬기.`, clips: join(sec < 60 ? num('sec', sec) : pace(sec), [c('info.rest')]) }),
  finish: (avg: number, u: Unit = 'km'): Info => ({ text: `완주! 평균 ${spokenPace(avg, u)}.`, clips: join([c('info.average')], pace(perUnit(avg, u))) }),
  /** n번째 km(또는 마일). 마일 녹음 클립은 없어서 기기 음성으로 읽는다 */
  split: (n: number, p: number, u: Unit = 'km'): Info => u === 'mi'
    // p는 그 1마일에 걸린 시간(초)
    ? { text: `${n}마일. ${spokenPace(p)}.`, clips: null }
    : { text: `${n}킬로. ${spokenPace(p)}.`, clips: join(num('km', n), pace(p)) },
  /** 1분 넘게 빠르면 숫자가 의미 없어서 안 붙인다 */
  faster: (sec: number, u: Unit = 'km'): Info | null => {
    const s = Math.round(perUnit(sec, u));
    return s >= 1 && s <= 59 ? { text: `목표보다 ${s}초 빠름.`, clips: join([c('info.than_target')], num('sec', s), [c('info.faster')]) } : null;
  },
  countdown: (s: number, next: { gear?: Gear; label: string }): Info => {
    const name = next.gear ? GEAR_INFO[next.gear].name : next.label;
    return { text: `${s}초 뒤, ${name}.`, clips: join(num('sec', s), [c('info.after')], next.gear ? [{ id: `name.gear.${next.gear}` }] : [{ id: labelId(next.label) }]) };
  },
  /** 링크로 바꾼 사람 이름. 빨라지면 공격, 느려지면 선물 */
  friend: (name: string, kind: '공격' | '선물' | '선택'): Info => {
    const text = `${name}의 ${kind}!`;
    return { text, clips: [{ tts: text }] };
  },
};
