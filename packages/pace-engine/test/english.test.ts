import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import { setLang } from '../src/lang';
import { inLang, WORDS } from '../src/words';
import { PACES, PACES_EN } from '../../../apps/friend-relay/src/paces';

/** 영어로 켠 앱. 언어는 다른 파일을 부르기 전에 정해야 해서 여기서만 따로 부른다 */
type Engine = typeof import('../src/index');
let E: Engine;
const KO = /[가-힣]/;
const rows = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/voice/en-voice.json'), 'utf8')) as Array<{ who: string; text: string; ids: string[] }>;

beforeAll(async () => {
  setLang('en');
  E = await import('../src/index');
});

const now = new Date('2026-12-27T09:00:00Z').getTime();
const profile = { goal: 'health', daysPerWeek: 3 } as const;

describe('영어', () => {
  it('어느 말투든 모든 순간에 영어 대사가 있다', () => {
    for (const voice of ['roast', 'calm', 'spicy', 'exm', 'exf'] as const) for (const m of Object.keys(E.MOMENTS) as Array<keyof typeof E.MOMENTS>) {
      const lines = E.linesFor(E.CORE_PACKS, voice, m);
      expect(lines.length, `${voice}.${m}`).toBeGreaterThan(0);
      for (const l of lines) {
        expect(l.text, l.id).not.toMatch(KO);
        // 단위를 바꿔도 같은 녹음을 쓰게
        expect(l.text, l.id).not.toMatch(/kilomet|\bkm\b|\bmiles?\b/i);
      }
    }
  });

  it('러닝 내내 나오는 말이 전부 영어이고, 음성 목록에 다 있다', () => {
    const id = { her: new Set(rows.filter((r) => r.who !== 'exm').flatMap((r) => r.ids)), him: new Set(rows.filter((r) => r.who === 'exm').flatMap((r) => r.ids)) };
    for (const unit of ['km', 'mi'] as const) for (const voice of ['roast', 'calm', 'exf', 'exm'] as const) for (const seed of [1, 2, 3]) {
      const p = { ...profile, unit };
      const ex = voice === 'exf' || voice === 'exm';
      const plan = ex ? E.planChase([], p, { now, seed }, voice) : E.planChaos([], p, { now, seed });
      const coach = new E.LiveCoach(plan, { voice, profile: p, startHour: 9 } as ConstructorParameters<Engine['LiveCoach']>[1]);
      const cues = [...coach.start()];
      let d = 0;
      for (let t = 1; t <= 2400; t++) {
        d += 1000 / (330 + 120 * Math.sin(t / 70));
        cues.push(...coach.push({ t, d } as Parameters<typeof coach.push>[0]));
        if (t === 700) cues.push(...coach.friend('p12', 'Sam', t).cues);
      }
      expect(cues.length).toBeGreaterThan(10);
      for (const c of cues) {
        expect(c.text ?? '').not.toMatch(KO);
        if (c.type === 'hr_high') continue;
        for (const clip of c.clips ?? []) if ('id' in clip) expect((voice === 'exm' ? id.him : id.her).has(clip.id), clip.id).toBe(true);
      }
      expect(JSON.stringify(coach.report())).not.toMatch(KO);
    }
  });

  it('추천과 테마에도 한국어가 안 남는다', () => {
    for (const x of [E.RUN_THEMES, E.FRIEND_PACES, E.GEAR_INFO, E.SESSION_LABEL]) expect(JSON.stringify(x)).not.toMatch(KO);
    expect(JSON.stringify(E.planChaos([], profile, { now, seed: 5 }).reasons)).not.toMatch(KO);
  });

  it('웹 버튼의 영어가 앱과 같다', () => {
    expect(PACES.map((p) => ({ move: p.move, ...PACES_EN[p.move] }))).toEqual(E.FRIEND_PACES.map(({ move, name, about }) => ({ move, name, about })));
  });

  it('러너와 보는 사람의 언어가 달라도 정해진 말은 바뀐다', () => {
    const en = new Set(WORDS.map((w) => w[1]));
    for (const text of Object.values(E.roast.FRIEND_REFUSAL)) expect(en.has(text.replace('{s}', '#')), text).toBe(true);
    for (const g of Object.values(E.GEAR_INFO)) expect(en.has(g.name), g.name).toBe(true);
    expect(inLang('방금 누가 바꿨어요. 42초 뒤에 바꿀 수 있어요.', 'en')).toBe('Someone just changed it. You can change it in 42s.');
    expect(inLang('Still Fine', 'ko')).toBe('아직 멀쩡');
    expect(inLang('Whatever', 'ko')).toBe('Whatever');
  });
});
