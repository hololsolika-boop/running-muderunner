import { CALM } from './calm';
import { GEAR_INFO, GEAR_ORDER } from './chaos';
import * as R from './roast';
import type { CueMood, CueTone } from './types';

/**
 * 녹음용 대본.
 *
 * 코치 멘트는 전부 정해진 템플릿이라 사람(성우)이나 상업용 음성으로 미리 녹음해 두고 이어 붙일 수 있다.
 * - 숫자가 없는 멘트는 문장 통째로 한 파일 (가장 자연스러움)
 * - 숫자가 들어가는 멘트는 숫자 앞뒤 조각으로 나눠 녹음하고, 숫자는 따로 녹음한 '숫자 클립'을 끼운다
 *   (내비게이션 안내 음성과 같은 방식)
 *
 * 숫자 클립 범위를 벗어난 값(예: 120초 느림)이 나오면 그 멘트만 기기 TTS로 읽는다.
 *
 * 이 표가 3단계 '녹음 클립 재생' Speaker가 읽을 파일 이름(id)의 기준이다.
 */

export type ScriptVoice = 'calm' | 'roast' | 'spicy';

export interface ScriptLine {
  /** 파일 이름으로 그대로 쓴다: roast.too_slow.03 */
  id: string;
  /** 이 멘트를 쓰는 말투. 놀림 묶음은 욕 모드에서도 같이 쓴다 */
  voices: ScriptVoice[];
  /** 어떤 순간에 나오는 말인지 (성우 디렉션) */
  when: string;
  /** 연기 톤 */
  mood: CueMood;
  /** 말 앞에 깔리는 효과음 */
  tone?: CueTone;
  /** 원문 템플릿 */
  template: string;
  /** 숫자 자리 (없으면 통째 녹음) */
  slots: SlotKind[];
  /** 녹음할 조각. 숫자 자리는 [p] 처럼 표시 */
  parts: string[];
  /** 반복 교정처럼 1~2초 안에 끝나야 하는 말 */
  short: boolean;
}

/** 숫자 자리 종류. 각각 따로 녹음하는 클립 묶음이 있다 */
export type SlotKind = 'p' | 's' | 'km' | 'kmFull' | 'hr' | 'n' | 'g' | 'label';

export interface SlotClip {
  id: string;
  text: string;
  slot: SlotKind | 'p_min' | 'p_min_ro' | 'p_sec';
}

interface Group {
  key: string;
  lines: readonly string[];
  voices: ScriptVoice[];
  when: string;
  mood: CueMood;
  tone?: CueTone;
  short?: boolean;
}

const RS: ScriptVoice[] = ['roast', 'spicy'];

function groups(): Group[] {
  const g: Group[] = [];
  const add = (x: Group) => g.push(x);

  // ── 놀림 (욕 모드도 교정 말 말고는 이걸 같이 씀)
  for (const gear of GEAR_ORDER) {
    add({ key: `roast.gear_start.${gear}`, lines: R.GEAR_START[gear], voices: RS, when: `룰렛 기어 시작: ${GEAR_INFO[gear].name}`, mood: GEAR_INFO[gear].hard ? 'hype' : 'chill', tone: 'info' });
  }
  for (const [kind, lines] of Object.entries(R.KIND_START)) {
    add({ key: `roast.chaos_${kind}`, lines: lines!, voices: RS, when: kind === 'warmup' ? '룰렛 시작 (워밍업)' : '룰렛 끝 (쿨다운)', mood: 'hype', tone: 'info' });
  }
  for (const [kind, lines] of Object.entries(R.KIND_START_PLAIN)) {
    add({ key: `roast.start_${kind}`, lines, voices: RS, when: `일반 러닝 구간 시작: ${kind}`, mood: kind === 'work' ? 'hype' : 'chill', tone: 'info' });
  }
  R.TIME_OF_DAY.forEach((slot, i) => add({ key: `roast.time_of_day_${i}`, lines: slot.lines, voices: RS, when: `첫 멘트 앞 한 마디 (${slot.from}시~${slot.to}시 시작)`, mood: 'chill' }));
  add({ key: 'roast.countdown', lines: R.COUNTDOWN, voices: RS, when: '기어 바뀌기 몇 초 전 예고', mood: 'hype', tone: 'info' });
  add({ key: 'roast.too_slow', lines: R.TOO_SLOW, voices: RS, when: '느림 첫 경고 (1~2번째)', mood: 'annoyed', tone: 'speed_up' });
  add({ key: 'roast.too_slow_2', lines: R.TOO_SLOW_2, voices: RS, when: '느림 첫 경고 (3~4번째, 빌드업)', mood: 'annoyed', tone: 'speed_up' });
  add({ key: 'roast.too_slow_3', lines: R.TOO_SLOW_3, voices: RS, when: '느림 첫 경고 (5번째부터, 체념)', mood: 'annoyed', tone: 'speed_up' });
  add({ key: 'roast.too_fast', lines: R.TOO_FAST, voices: RS, when: '빠름 첫 경고 (빠른 구간)', mood: 'urgent', tone: 'slow_down' });
  add({ key: 'roast.too_fast_easy', lines: R.TOO_FAST_EASY, voices: RS, when: '빠름 첫 경고 (쉬는·쿨다운 구간)', mood: 'urgent', tone: 'slow_down' });
  add({ key: 'roast.too_fast_warmup', lines: R.TOO_FAST_WARMUP, voices: RS, when: '빠름 첫 경고 (워밍업)', mood: 'urgent', tone: 'slow_down' });
  add({ key: 'roast.on_pace', lines: R.ON_PACE, voices: RS, when: '다시 페이스 맞음', mood: 'proud', tone: 'good' });
  add({ key: 'roast.comeback', lines: R.COMEBACK, voices: RS, when: '느리다고 혼난 뒤 맞춤 (반전 놀림)', mood: 'proud', tone: 'good' });
  add({ key: 'roast.adjusted', lines: R.ADJUSTED, voices: RS, when: '힘들어해서 목표를 늦춰 줌', mood: 'chill', tone: 'info' });
  add({ key: 'roast.split', lines: R.SPLIT, voices: RS, when: '1km마다 (첫 1km)', mood: 'chill' });
  add({ key: 'roast.split_faster', lines: R.SPLIT_FASTER, voices: RS, when: '1km마다 (직전보다 빨라짐)', mood: 'proud' });
  add({ key: 'roast.split_slower', lines: R.SPLIT_SLOWER, voices: RS, when: '1km마다 (직전보다 느려짐)', mood: 'annoyed' });
  add({ key: 'roast.split_even', lines: R.SPLIT_EVEN, voices: RS, when: '1km마다 (직전과 비슷)', mood: 'chill' });
  add({ key: 'roast.halfway', lines: R.HALFWAY, voices: RS, when: '절반 지점', mood: 'hype' });
  add({ key: 'roast.hr_high', lines: R.HR_HIGH, voices: RS, when: '심박 너무 높음 (웃겨도 내용은 진지하게)', mood: 'urgent', tone: 'alert' });
  add({ key: 'roast.finish_w', lines: R.FINISH_W, voices: RS, when: '완주 (잘함)', mood: 'proud', tone: 'good' });
  add({ key: 'roast.finish_mid', lines: R.FINISH_MID, voices: RS, when: '완주 (반반)', mood: 'proud', tone: 'good' });
  add({ key: 'roast.finish_l', lines: R.FINISH_L, voices: RS, when: '완주 (못함)', mood: 'proud', tone: 'good' });

  // ── 짧은 반복 교정 (5~9초마다)
  const nudges: Array<[string, ScriptVoice, R.NudgeSet]> = [['roast', 'roast', R.NUDGE_ROAST], ['spicy', 'spicy', R.NUDGE_SPICY]];
  for (const [name, voice, set] of nudges) {
    for (const dir of ['fast', 'slow'] as const) {
      const tone: CueTone = dir === 'fast' ? 'slow_down' : 'speed_up';
      const ko = dir === 'fast' ? '빠름' : '느림';
      if (set.warn) add({ key: `${name}.warn_${dir}`, lines: set.warn[dir], voices: [voice], when: `${ko} 첫 경고`, mood: dir === 'fast' ? 'urgent' : 'annoyed', tone });
      for (const sev of ['mild', 'medium', 'severe'] as const) {
        const sevKo = { mild: '살짝', medium: '좀', severe: '많이' }[sev];
        add({ key: `${name}.repeat_${dir}_${sev}`, lines: set.repeat[dir][sev], voices: [voice], when: `${ko} 반복 교정 (${sevKo} 벗어남)`, mood: sev === 'severe' ? 'urgent' : 'annoyed', tone, short: true });
      }
      add({ key: `${name}.closing_${dir}`, lines: set.closing[dir], voices: [voice], when: dir === 'fast' ? '빨랐다가 목표 쪽으로 내려오는 중' : '느렸다가 목표 쪽으로 올라오는 중', mood: 'hype', tone, short: true });
      add({ key: `${name}.overshoot_${dir}`, lines: set.overshoot[dir], voices: [voice], when: dir === 'fast' ? '느리다가 고치더니 이번엔 너무 빨라짐' : '빠르다가 고치더니 이번엔 너무 느려짐', mood: 'annoyed', tone, short: true });
    }
    add({ key: `${name}.back`, lines: set.back, voices: [voice], when: '교정 후 다시 맞음 (칭찬 1번)', mood: 'proud', tone: 'good', short: true });
  }

  // ── 친절
  const c = CALM;
  const one = (key: string, line: string, when: string, mood: CueMood, tone?: CueTone, short = false) =>
    add({ key: `calm.${key}`, lines: [line], voices: ['calm'], when, mood, tone, short });
  one('split', c.split, '1km마다', 'neutral');
  one('halfway', c.halfway, '절반 지점', 'neutral');
  one('finish', c.finish, '완주', 'neutral', 'good');
  one('countdown', c.countdown, '다음 구간 예고', 'neutral', 'info');
  one('on_pace', c.onPace, '다시 페이스 맞음', 'neutral', 'good', true);
  one('adjusted', c.adjusted, '힘들어해서 목표를 늦춰 줌', 'neutral', 'info');
  one('hr_high', c.hrHigh, '심박 너무 높음', 'urgent', 'alert');
  for (const [k, v] of Object.entries(c.start)) one(`start_${k}`, v, `구간 시작: ${k}`, 'neutral', 'info');
  for (const [k, v] of Object.entries(c.warn)) one(`warn_${k}`, v, `첫 경고: ${k}`, 'neutral', /fast/.test(k) ? 'slow_down' : 'speed_up');
  for (const dir of ['fast', 'slow'] as const) {
    const tone: CueTone = dir === 'fast' ? 'slow_down' : 'speed_up';
    one(`closing_${dir}`, c.closing[dir], '목표 쪽으로 다가오는 중', 'neutral', tone, true);
    one(`overshoot_${dir}`, c.overshoot[dir], '반대쪽으로 넘어감', 'neutral', tone, true);
    for (const sev of ['mild', 'medium', 'severe'] as const) one(`repeat_${dir}_${sev}`, c.repeat[dir][sev], `반복 교정 (${sev})`, 'neutral', tone, true);
  }
  return g;
}

/** 템플릿 → 녹음 조각. "{s}초"·"{km}킬로"처럼 단위가 붙은 자리는 단위까지 숫자 클립에 넣는다 */
const SLOT_RE = /\{s\}초|\{km\}킬로미터|\{km\}킬로|\{n\}번째|\{(p|s|km|hr|n|g|label)\}/g;

/** 마침표·쉼표만 남은 조각은 녹음할 게 없다 */
const isText = (t: string) => /[0-9A-Za-z가-힣]/.test(t);

export function splitTemplate(tpl: string): { slots: SlotKind[]; parts: string[] } {
  const slots: SlotKind[] = [];
  const parts: string[] = [];
  let last = 0;
  for (const m of tpl.matchAll(SLOT_RE)) {
    const before = tpl.slice(last, m.index).trim();
    if (isText(before)) parts.push(before);
    const kind: SlotKind = m[0] === '{km}킬로미터' ? 'kmFull' : (m[1] as SlotKind | undefined) ?? (m[0].slice(1, m[0].indexOf('}')) as SlotKind);
    slots.push(kind);
    parts.push(`[${kind}]`);
    last = m.index! + m[0].length;
  }
  const rest = tpl.slice(last).trim();
  if (isText(rest)) parts.push(rest);
  return { slots, parts };
}

export function buildVoiceScript(): ScriptLine[] {
  const out: ScriptLine[] = [];
  for (const g of groups()) {
    g.lines.forEach((tpl, i) => {
      const { slots, parts } = splitTemplate(tpl);
      out.push({
        id: g.lines.length > 1 ? `${g.key}.${String(i + 1).padStart(2, '0')}` : g.key,
        voices: g.voices, when: g.when, mood: g.mood, tone: g.tone, template: tpl,
        slots, parts: slots.length ? parts : [tpl], short: g.short ?? false,
      });
    });
  }
  return out;
}

/**
 * 숫자 클립. 범위는 엔진이 실제로 말하는 값 기준.
 * 페이스 {p}는 "5분 30초" = [p_min "5분"] + [p_sec "30초"], 초가 0이면 "5분"만.
 * 페이스 뒤에 '로'가 붙는 멘트가 많아서 "5분으로"(p_min_ro)를 따로 녹음한다 (초가 있으면 "30초" 뒤 조각 '로'를 그대로 씀).
 */
export function buildSlotClips(): SlotClip[] {
  const out: SlotClip[] = [];
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  for (const m of range(2, 15)) out.push({ id: `num.p_min.${m}`, text: `${m}분`, slot: 'p_min' });
  for (const m of range(2, 15)) out.push({ id: `num.p_min_ro.${m}`, text: `${m}분으로`, slot: 'p_min_ro' });
  for (const s of range(1, 59)) out.push({ id: `num.p_sec.${s}`, text: `${s}초`, slot: 'p_sec' });
  // 목표와의 차이(초), 카운트다운(초). 범위 밖 숫자가 나오면 그 멘트만 기기 TTS로 읽는다
  for (const s of range(1, 99)) out.push({ id: `num.s.${s}`, text: `${s}초`, slot: 's' });
  for (const k of range(1, 50)) out.push({ id: `num.km.${k}`, text: `${k}킬로`, slot: 'km' });
  for (const k of range(1, 50)) out.push({ id: `num.km_full.${k}`, text: `${k}킬로미터`, slot: 'kmFull' });
  for (const h of range(120, 220)) out.push({ id: `num.hr.${h}`, text: `${h}`, slot: 'hr' });
  for (const n of range(3, 30)) out.push({ id: `num.n.${n}`, text: `${n}번째`, slot: 'n' });
  for (const g of GEAR_ORDER) out.push({ id: `name.gear.${g}`, text: GEAR_INFO[g].name, slot: 'g' });
  const labels = ['워밍업', '빌드업', '본런', '회복 조깅', '롱런', '편하게', '조금 빠르게', '마라톤 페이스', '템포', '템포 1', '템포 2', '조깅', '쿨다운', '빠르게'];
  labels.forEach((l, i) => out.push({ id: `name.label.${String(i + 1).padStart(2, '0')}`, text: l, slot: 'label' }));
  return out;
}

/** 녹음 분량 (글자 수는 공백 포함, TTS 요금 계산용) */
export function scriptStats(lines = buildVoiceScript(), clips = buildSlotClips()) {
  const partTexts = lines.flatMap((l) => l.parts.filter((p) => !/^\[\w+\]$/.test(p)));
  const chars = partTexts.reduce((a, t) => a + t.length, 0) + clips.reduce((a, c) => a + c.text.length, 0);
  const by = (v: ScriptVoice) => lines.filter((l) => l.voices.includes(v)).length;
  return {
    lines: lines.length,
    whole: lines.filter((l) => !l.slots.length).length,
    split: lines.filter((l) => l.slots.length).length,
    parts: partTexts.length,
    clips: clips.length,
    files: partTexts.length + clips.length,
    chars,
    byVoice: { calm: by('calm'), roast: by('roast'), spicy: by('spicy') },
  };
}
