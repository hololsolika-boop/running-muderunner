import { GEAR_INFO } from '../chaos';
import { tr } from '../lang';
import type { Gear } from '../types';
import { perUnit, spokenPace, type Unit } from '../util';
import type { VoiceClip } from './types';

/**
 * 대사 앞뒤에 붙는 숫자 안내. 세 말투가 같이 쓰도록 '~요'도 '~해'도 아닌 짧은 명사형으로 둔다.
 * 숫자는 미리 녹음한 클립을 이어 붙인다 (내비게이션 방식). 범위를 벗어나면 clips가 null이고, 그 말은 기기 음성으로 읽는다.
 */
export interface Info { text: string; clips: VoiceClip[] | null }

/** 녹음할 숫자 범위 */
/** 마일 페이스는 분이 더 크다. 마일 번호는 영어만 녹음한다 */
export const NUM_RANGE: Record<'min' | 'sec' | 'km' | 'mi', readonly [number, number]> = { min: [1, tr(15, 20)], sec: [1, 59], km: [1, 42], mi: [1, tr(0, 27)] };

/** 숫자 옆에 붙는 고정 안내 (id → 읽을 말) */
export const INFO_CLIPS = {
  'info.target': tr('목표', 'Target'),
  'info.average': tr('완주! 평균', 'Done! Average'),
  'info.than_target': tr('목표보다', ''), // 영어는 안 쓴다
  'info.faster': tr('빠름', 'too fast'),
  'info.after': tr('뒤', 'Next up'),
  'info.rest': tr('쉬기', 'of rest'),
} as const;
/** '3초 뒤, 본런'처럼 다음 구간 이름을 읽을 때 쓰는 이름 전부. planner.ts와 themes.ts의 이름을 바꾸면 여기도 바꾸고 음성을 다시 뽑는다 */
const LABELS_KO: readonly string[] = [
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
const LABELS_EN: readonly string[] = [
  'Just Run', 'Neighborhood tour', 'Long run', 'Marathon pace',
  'Main event 1 · How could you', 'Main event 2 · What did I do', 'Main event 3 · Have a nice life', 'Main event · Only one awake',
  'Main event · Talking pace', 'Main event · Movie rain scene', "Main event · Don't shake the stomach", 'Main event · I quit',
  'Main event · Act like a local', 'Main run', 'Build-up', 'Photo stop · Walking is fine',
  'Thinking about your boss', 'Breathe · No texting', 'Breathe · Phone away', 'Rest',
  "It's coming back to you", 'Warm-up', 'Warm-up · Log out', 'Warm-up · Stare into space',
  'Warm-up · Check for a pulse', 'Warm-up · Escape the hotel', 'Warm-up · Break the ice', 'Warm-up · Wake up',
  'Warm-up · Accept the rain', 'A bit faster', 'Cool-down', 'Cool-down · Toward the diner',
  "Cool-down · Tomorrow's problem", 'Cool-down · Decide what to eat', 'Cool-down · Shower and sleep', 'Cool-down · Get home quick',
  'Cool-down · Start the day', 'Shake it off', 'Tempo', 'Easy',
  'Recovery jog', 'Thinking about meetings',
  'Fast',
  ...Array.from({ length: 20 }, (_, i) => `Rep ${i + 1}`),
];
export const SEGMENT_LABELS = tr(LABELS_KO, LABELS_EN);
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
  target: (p: number, u: Unit = 'km'): Info => ({ text: tr(`목표 ${spokenPace(p, u)}.`, `Target ${spokenPace(p, u)}.`), clips: join([c('info.target')], pace(perUnit(p, u))) }),
  /** 시간으로 끝나는 쉬는 구간 */
  rest: (sec: number): Info => ({ text: tr(`${sec < 60 ? `${sec}초` : spokenPace(sec)} 쉬기.`, `${sec < 60 ? `${sec} seconds` : spokenPace(sec)} of rest.`), clips: join(sec < 60 ? num('sec', sec) : pace(sec), [c('info.rest')]) }),
  finish: (avg: number, u: Unit = 'km'): Info => ({ text: tr(`완주! 평균 ${spokenPace(avg, u)}.`, `Done! Average ${spokenPace(avg, u)}.`), clips: join([c('info.average')], pace(perUnit(avg, u))) }),
  /** n번째 km(또는 마일). 한국어는 마일 녹음 클립이 없어서 기기 음성으로 읽는다 */
  split: (n: number, p: number, u: Unit = 'km'): Info => u === 'mi'
    // p는 그 1마일에 걸린 시간(초)
    ? { text: tr(`${n}마일. ${spokenPace(p)}.`, `Mile ${n}. ${spokenPace(p)}.`), clips: join(num('mi', n), pace(p)) }
    : { text: tr(`${n}킬로. ${spokenPace(p)}.`, `Kilometer ${n}. ${spokenPace(p)}.`), clips: join(num('km', n), pace(p)) },
  /** 1분 넘게 빠르면 숫자가 의미 없어서 안 붙인다 */
  faster: (sec: number, u: Unit = 'km'): Info | null => {
    const s = Math.round(perUnit(sec, u));
    return s >= 1 && s <= 59 ? { text: tr(`목표보다 ${s}초 빠름.`, `${s} ${s === 1 ? 'second' : 'seconds'} too fast.`), clips: join(tr([c('info.than_target')], []), num('sec', s), [c('info.faster')]) } : null;
  },
  countdown: (s: number, next: { gear?: Gear; label: string }): Info => {
    const name = next.gear ? GEAR_INFO[next.gear].name : next.label;
    return { text: tr(`${s}초 뒤, ${name}.`, `${s} seconds. Next up, ${name}.`), clips: join(num('sec', s), [c('info.after')], next.gear ? [{ id: `name.gear.${next.gear}` }] : [{ id: labelId(next.label) }]) };
  },
  /** 링크로 바꾼 사람 이름. 빨라지면 공격, 느려지면 선물 */
  friend: (name: string, kind: '공격' | '선물' | '선택'): Info => {
    const text = tr(`${name}의 ${kind}!`, kind === '공격' ? `${name} attacks!` : kind === '선물' ? `A gift from ${name}!` : `${name}'s pick!`);
    return { text, clips: [{ tts: text }] };
  },
};
