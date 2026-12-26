import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { planChaos } from '../src/chaos';
import { LiveCoach } from '../src/coach';
import { activePacks, ALL_PACKS, BASE_PACK, CORE_PACKS, LinePicker, linesFor, MOMENTS, type LinePack, type Moment } from '../src/lines';
import { estimateFitness } from '../src/fitness';
import { INFO, labelId } from '../src/lines/info';
import { buildSegments } from '../src/planner';
import { planFree, planInterval, planTheme, RUN_THEMES } from '../src/themes';
import type { Voice } from '../src/types';
import { buildSheets } from '../src/voice-script';
import { NOW, rng, run, simulate } from './helpers';

const VOICES: Voice[] = ['calm', 'roast', 'spicy'];
const moments = Object.keys(MOMENTS) as Moment[];
const all = ALL_PACKS.flatMap((p) => VOICES.flatMap((v) => moments.flatMap((m) => (p.lines[v]?.[m] ?? []).map((text) => ({ v, m, text, where: `${p.id}.${v}.${m}: ${text}` })))));

describe('대사 규칙', () => {
  it('어느 말투든 모든 순간에 고를 말이 여러 개 있다', () => {
    for (const v of VOICES) for (const m of moments) expect(linesFor(CORE_PACKS, v, m).length, `${v}.${m}`).toBeGreaterThanOrEqual(3);
  });

  it('느릴 때 혼내지 않는다: 엘·횟수·비교 없음', () => {
    // 거북이는 쉬는 기어 이름(거북이 새끼)이라 쉬라고 할 때만 쓴다
    for (const l of all.filter((x) => x.m !== 'gear_crawl' && x.m !== 'friend_p12')) expect(l.text, l.where).not.toMatch(/거북이/);
    for (const l of all) expect(l.text, l.where).not.toMatch(/엘(을|이|도)? |가져가|느림|느리다니까|느리잖아/);
    for (const l of all.filter((x) => x.m.startsWith('slow_'))) expect(l.text, l.where).not.toMatch(/또 느|몇 번|걷냐|산책 아니/);
  });

  it('외모·나이·성별로 안 놀리고, 사람을 비하하는 욕은 욕 모드에도 없다', () => {
    for (const l of all) expect(l.text.replace('거북이 새끼', ''), l.where).not.toMatch(/뚱|살쪄|살 빼|못생|늙|아줌마|아저씨|여자가|남자가|대머리|돼지야|병신|새끼|미친년|놈아|이놈|장애/);
  });

  it('욕은 욕 모드에만, 심박 경고는 욕 없이 늦추라고 말한다', () => {
    for (const l of all.filter((x) => x.v !== 'spicy')) expect(l.text, l.where).not.toMatch(/시발|존나|아 씨/);
    for (const v of VOICES) for (const l of linesFor(ALL_PACKS, v, 'hr_high')) { expect(l.text).toMatch(/늦|천천히/); expect(l.text).not.toMatch(/시발|존나|아 씨/); }
  });

  it('반복되는 말은 1~2초 안에 끝난다 (17자 이하)', () => {
    for (const l of all.filter((x) => MOMENTS[x.m].priority === 1 && 'short' in MOMENTS[x.m] && MOMENTS[x.m].short)) expect(l.text.length, l.where).toBeLessThanOrEqual(17);
  });

  it('대사에 숫자 자리가 없고(한 줄 = 녹음 하나), 같은 말투 안에서 겹치지 않는다', () => {
    for (const l of all) expect(l.text, l.where).not.toMatch(/[{}[\]|]/);
    const seen = all.map((l) => `${l.v}:${l.text}`);
    expect(seen.filter((x, i) => seen.indexOf(x) !== i)).toEqual([]);
  });
});

describe('시즌 팩', () => {
  const spring: LinePack = { id: 's2027-spring', name: '2027 봄', from: '2027-03-01', to: '2027-05-31', lines: { roast: { back: ['벚꽃 같다.', '봄이다.'] } } };
  const packs = [BASE_PACK, spring];

  it('기간 안에만 켜지고 첫날과 마지막 날도 들어간다', () => {
    const on = (y: number, m: number, d: number, h = 12) => activePacks(new Date(y, m - 1, d, h), packs).includes(spring);
    expect([on(2027, 2, 28), on(2027, 3, 1, 0), on(2027, 5, 31, 23), on(2027, 6, 1, 0)]).toEqual([false, true, true, false]);
    expect(activePacks(new Date(2030, 0, 1), packs)).toEqual([BASE_PACK]);
  });

  it('기본 대사는 그대로 있고 시즌 대사가 섞여 나온다', () => {
    const base = linesFor([BASE_PACK], 'roast', 'back');
    const mixed = linesFor(packs, 'roast', 'back');
    expect(mixed.slice(0, base.length)).toEqual(base);
    expect(mixed.map((l) => l.id)).toContain('s2027-spring.roast.back.02');
    const picker = new LinePicker(packs, 'roast', rng(5));
    const first = Array.from({ length: mixed.length }, () => picker.pick('back').id);
    expect(new Set(first).size).toBe(mixed.length); // 다 쓰기 전엔 반복 없음
    expect(first.slice(0, 9)).toEqual(expect.arrayContaining(['s2027-spring.roast.back.01']));
  });

  it('한 바퀴 돌고 다시 섞여도 같은 말을 연달아 하지 않는다', () => {
    const picker = new LinePicker([BASE_PACK], 'calm', rng(9));
    const ids = Array.from({ length: 200 }, () => picker.pick('split_first').id);
    expect(ids.some((x, i) => i > 0 && x === ids[i - 1])).toBe(false);
  });

  it('욕 모드에만 시즌 대사를 더해도 기본 대사가 사라지지 않는다', () => {
    const p: LinePack = { id: 'x', name: 'x', lines: { spicy: { split_even: ['테스트.'] } } };
    expect(linesFor([BASE_PACK, p], 'spicy', 'split_even').length).toBe(linesFor([BASE_PACK], 'roast', 'split_even').length + 1);
  });
});

describe('녹음', () => {
  const sheets = buildSheets();
  const ids = sheets.flatMap((s) => s.lines.map((l) => l.id));

  it('대본에 모든 대사가 한 번씩 들어 있고, 한 장은 14줄을 안 넘는다', () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((i) => !/^(num|info|name)\./.test(i)).length).toBe(all.length);
    expect(Math.max(...sheets.map((s) => s.lines.length))).toBeLessThanOrEqual(14);
    expect(new Set(sheets.map((s) => s.no)).size).toBe(sheets.length);
  });

  it('러닝 내내 나오는 녹음 조각은 전부 대본에 있다', () => {
    const known = new Set(ids);
    for (const voice of VOICES) {
      const plan = planChaos([2, 4, 6].map((d) => run(d, 'easy', 5, 380, 3)), { goal: '10k', daysPerWeek: 4 }, { now: NOW, seed: 42 });
      const coach = new LiveCoach(plan, { voice, startHour: 8 });
      const cues = [...coach.start(), ...simulate(plan, (i, _t, target) => target + [0, 40, -40][i % 3]!).flatMap((s) => coach.push(s))];
      expect(cues.length).toBeGreaterThan(30);
      for (const c of cues) {
        expect(c.clips, c.text).toBeDefined();
        for (const clip of c.clips!) expect('id' in clip && known.has(clip.id), JSON.stringify(clip)).toBe(true);
      }
    }
  });

  it('녹음 범위를 벗어난 숫자는 clips 없이 기기 음성으로 넘긴다', () => {
    expect(INFO.target(330)).toEqual({ text: '목표 5분 30초.', clips: [{ id: 'info.target' }, { id: 'num.min.5' }, { id: 'num.sec.30' }] });
    expect(INFO.target(300).clips).toHaveLength(2);
    expect(INFO.split(43, 330).clips).toBeNull();
    expect(INFO.faster(75)).toBeNull();
  });

  it('docs/voice의 대본이 지금 대사와 같다 (다르면 npm run voice-script)', () => {
    const saved = JSON.parse(readFileSync(new URL('../../../docs/voice/sheets.json', import.meta.url), 'utf8')) as Array<{ no: string; lines: Array<{ id: string; text: string }> }>;
    expect(saved.map((s) => [s.no, s.lines.map((l) => [l.id, l.text])])).toEqual(sheets.map((s) => [s.no, s.lines.map((l) => [l.id, l.text])]));
  });
});

describe('코치 음성', () => {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../scripts/voice/${f}.json`, import.meta.url), 'utf8')) as Array<{ text: string; ids: string[] }>;
  const voiced = new Map([...read('ex-voice'), ...read('coach-voice')].flatMap((x) => x.ids.map((id): [string, string] => [id, x.text])));

  it('뽑을 목록이 지금 대사와 같다 (다르면 tsx packages/pace-engine/scripts/export-ex-voice.ts 후 음성도 다시)', () => {
    for (const l of buildSheets().flatMap((s) => s.lines)) if (!l.id.includes('.hr_high.')) expect(voiced.get(l.id), l.id).toBe(l.text);
  });

  it('플랜마다 나오는 구간 이름도 다 들어 있다', () => {
    const runs = [2, 4, 6, 9].map((d) => run(d, 'easy', 8, 330, 3));
    const profile = { goal: '10k', daysPerWeek: 5 } as const;
    const ctx = { now: NOW, weekday: 3 };
    const segments = [
      ...RUN_THEMES.map((t) => planTheme(runs, profile, ctx, t.id)!),
      planInterval(runs, profile, ctx, { distM: 200, restS: 90, reps: 20, warm: true }),
      planFree(runs, profile, ctx, 360),
    ].flatMap((p) => p.segments).concat(
      ...(['easy', 'recovery', 'long', 'progression', 'tempo', 'interval'] as const).flatMap((type) => buildSegments(type, 10000, estimateFitness(runs, profile, { now: NOW }), profile, ctx)),
    );
    for (const s of segments) expect(voiced.has(labelId(s.label)), s.label).toBe(true);
    expect(INFO.rest(90).clips).toEqual([{ id: 'num.min.1' }, { id: 'num.sec.30' }, { id: 'info.rest' }]);
  });
});

describe('전 애인 모드', () => {
  const read = (f: string) => new Map((JSON.parse(readFileSync(new URL(`../../../scripts/voice/${f}.json`, import.meta.url), 'utf8')) as Array<{ text: string; ids: string[] }>)
    .flatMap((x) => x.ids.map((id): [string, string] => [id, x.text])));
  const voiced = { exf: read('ex-voice'), exm: read('exm-voice') };
  const EX = ['exm', 'exf'] as const;

  it('모든 순간에 자기 대사가 있고, 친절한 기본 대사가 섞이지 않는다', () => {
    for (const v of EX) for (const m of moments) {
      const lines = linesFor(CORE_PACKS, v, m);
      expect(lines.length, `${v}.${m}`).toBeGreaterThanOrEqual(1);
      expect(lines.every((l) => l.id.startsWith(`ex.${v}.`)), `${v}.${m}`).toBe(true);
    }
  });

  it('외모·나이로 안 놀리고 욕이 없고, 반복되는 말은 짧고, 심박 경고는 진지하다', () => {
    for (const v of EX) for (const m of moments) for (const l of linesFor(CORE_PACKS, v, m)) {
      expect(l.text).not.toMatch(/뚱|살쪄|살 빼|못생|늙|대머리|돼지|병신|새끼|장애|시발|존나|\(피식\)/);
      const info = MOMENTS[m];
      if (info.priority === 1 && 'short' in info && info.short) expect(l.text.length, l.text).toBeLessThanOrEqual(17);
      if (m === 'hr_high') expect(l.text).toMatch(/줄이|멈추/);
    }
  });

  it('음성 목록이 지금 대사와 같다 (다르면 tsx packages/pace-engine/scripts/export-ex-voice.ts, 전남친은 export-exm-voice.ts 후 음성도 다시)', () => {
    for (const v of EX) for (const m of moments) if (m !== 'hr_high') for (const l of linesFor(CORE_PACKS, v, m)) expect(voiced[v].get(l.id), l.id).toBe(l.text);
  });

  it('뛴 만큼 단계가 올라간다', () => {
    const picker = new LinePicker(CORE_PACKS, 'exm', rng(3));
    expect([0, 1, 2].map((stage) => picker.pick('slow_warn', { stage }).id.split('.')[3])).toEqual(['1', '2', '3']);
  });

  it('룰렛을 끝까지 돌려도 대사가 비지 않고, 뽑아 둔 음성으로 말한다', () => {
    for (const voice of EX) {
      const plan = planChaos([2, 4, 6].map((d) => run(d, 'easy', 5, 380, 3)), { goal: '10k', daysPerWeek: 4 }, { now: NOW, seed: 42 });
      const coach = new LiveCoach(plan, { voice, startHour: 8 });
      const cues = [...coach.start(), ...simulate(plan, (i, _t, target) => target + [0, 40, -40][i % 3]!).flatMap((s) => coach.push(s))];
      expect(cues.length).toBeGreaterThan(30);
      for (const c of cues) {
        expect(c.text.length).toBeGreaterThan(0);
        expect(c.clips!.length, c.text).toBeGreaterThan(0);
        if (c.type !== 'hr_high') for (const clip of c.clips!) if ('id' in clip) expect(voiced[voice].has(clip.id), clip.id).toBe(true);
      }
    }
  });
});
