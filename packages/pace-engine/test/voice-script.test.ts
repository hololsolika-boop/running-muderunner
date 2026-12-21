import { describe, expect, it } from 'vitest';

import { CALM } from '../src/calm';
import * as R from '../src/roast';
import { buildSlotClips, buildVoiceScript, splitTemplate } from '../src/voice-script';

/** 객체 안의 문자열을 전부 모은다 */
function strings(x: unknown): string[] {
  if (typeof x === 'string') return [x];
  if (Array.isArray(x)) return x.flatMap(strings);
  if (x && typeof x === 'object') return Object.values(x).flatMap(strings);
  return [];
}

describe('녹음용 대본', () => {
  const lines = buildVoiceScript();
  const templates = new Set(lines.map((l) => l.template));

  it('roast.ts와 calm.ts의 멘트를 하나도 빠뜨리지 않는다', () => {
    // 친구 조종 멘트(FRIEND_*)는 친구 이름이 들어가 미리 녹음할 수 없고, 거절 이유는 친구 화면에 글로만 보여서 대본에서 뺀다
    const voiced = Object.entries(R).filter(([k, v]) => typeof v !== 'function' && !k.startsWith('FRIEND_')).map(([, v]) => v);
    const all = [...strings(voiced), ...strings(CALM)];
    const missing = all.filter((t) => !templates.has(t) && /[가-힣]/.test(t));
    expect(missing).toEqual([]);
  });

  it('id는 겹치지 않는다', () => {
    const ids = lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('숫자 자리는 단위까지 클립으로 뺀다', () => {
    expect(splitTemplate('목표보다 {s}초 느림. 엘 가져가~')).toEqual({ slots: ['s'], parts: ['목표보다', '[s]', '느림. 엘 가져가~'] });
    expect(splitTemplate('{km}킬로미터. 이번 1킬로 {p}.').parts).toEqual(['[kmFull]', '. 이번 1킬로', '[p]']);
  });

  it('5~9초마다 반복되는 교정 말은 짧다 (2초 안: 대략 15자 이하)', () => {
    for (const l of lines.filter((x) => x.id.includes('.repeat_'))) expect(l.template.length, l.id).toBeLessThanOrEqual(16);
  });

  it('숫자 클립 id도 겹치지 않는다', () => {
    const ids = buildSlotClips().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('fill', () => {
  it('"5분" 뒤에 "로"가 오면 "으로"', () => {
    expect(R.fill('{p}로 밀어.', { p: '5분' })).toBe('5분으로 밀어.');
    expect(R.fill('{p}로 밀어.', { p: '5분 30초' })).toBe('5분 30초로 밀어.');
  });
});
