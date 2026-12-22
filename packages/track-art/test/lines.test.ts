import { describe, expect, it } from 'vitest';

import { funnyScore, rankFunnyLines, stickerQuote } from '../src/lines';

describe('rankFunnyLines', () => {
  const lines = [
    { type: 'segment_start', text: '워밍업. 7분 페이스로 몸 풀자.', mood: 'chill' },
    { type: 'too_slow', text: '더 빨리', mood: 'annoyed' },
    { type: 'too_slow', text: '멧돼지가 너 찜했다. 지금 이 속도면 엘 확정!', mood: 'annoyed' },
    { type: 'hr_high', text: '심박이 너무 높아요. 걸어도 돼요. 진짜로!', mood: 'urgent' },
    { type: 'split', text: '1킬로 6분 2초. 방금보다 8초 빨라짐. 오 뭐야?', mood: 'hype' },
    { type: 'too_slow', text: '멧돼지가 너 찜했다. 지금 이 속도면 엘 확정!', mood: 'annoyed' },
  ];

  it('룰렛 상황극 멘트가 1등, 심박 경고는 절대 안 고른다', () => {
    const r = rankFunnyLines(lines);
    expect(r[0]).toContain('멧돼지');
    expect(r.some((t) => t.includes('심박'))).toBe(false);
  });

  it('말 앞뒤 페이스 안내는 떼고, 룰렛 말이 자세 요령보다 앞선다', () => {
    const r = rankFunnyLines([
      { type: 'too_slow', text: '팔을 조금만 더 흔들어 봐. 다리는 팔 따라온다.', mood: 'hype' },
      { type: 'too_fast', text: '목표보다 12초 빠름. 3분 뒤의 네가 살살 하래.', mood: 'chill' },
      { type: 'segment_start', text: '뒤에 멧돼지 있다! 뛰어! 목표 3분 40초.', mood: 'hype' },
    ]);
    expect(r).toEqual(['뒤에 멧돼지 있다! 뛰어!', '3분 뒤의 네가 살살 하래.', '팔을 조금만 더 흔들어 봐. 다리는 팔 따라온다.']);
  });

  it('같은 말은 한 번만', () => {
    const r = rankFunnyLines(lines);
    expect(r.filter((t) => t.includes('멧돼지'))).toHaveLength(1);
  });

  it('짧은 반복 교정은 뒤로 민다', () => {
    const r = rankFunnyLines(lines);
    expect(r.indexOf('더 빨리')).toBe(r.length - 1);
  });

  it('mood가 없는 옛 기록도 고를 수 있다', () => {
    expect(rankFunnyLines([{ type: 'too_fast', text: '경찰 떴다! 근데 너무 빨라 진정해.' }])).toHaveLength(1);
  });

  it('말이 하나도 없으면 빈 배열', () => {
    expect(rankFunnyLines([])).toEqual([]);
    expect(funnyScore({ type: 'countdown', text: '3, 2, 1' })).toBe(-Infinity);
  });
});

describe('stickerQuote', () => {
  it('짧으면 그대로', () => {
    expect(stickerQuote('가보자고!')).toBe('가보자고!');
  });
  it('길면 문장 끝에서 자르고, 안 되면 말줄임표', () => {
    const long = '막차 문 닫힌다! 지금 이 페이스면 기사님이 너 두고 그냥 출발함. 그럼 집까지 걸어가야 되는데 그건 좀 아니잖아.';
    const q = stickerQuote(long, 40);
    expect([...q].length).toBeLessThanOrEqual(41);
    expect(q.endsWith('!') || q.endsWith('.') || q.endsWith('…')).toBe(true);
    expect(stickerQuote('가'.repeat(80), 20)).toBe(`${'가'.repeat(20)}…`);
  });
});
