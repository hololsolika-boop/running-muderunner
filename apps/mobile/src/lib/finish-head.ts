import type { Voice } from '@mirun/pace-engine';

/** 이만큼도 안 뛰었으면 짧다고 놀린다 */
const SHORT_M = 1000;

type When = 'short' | 'quit' | 'done';

/** 결과 화면 맨 위 한마디. 소리는 안 낸다. 전 애인은 끝까지 인정하지 않는다 */
const HEADS: Record<Voice, Record<When, string>> = {
  roast: { short: '이건 산책이지.', quit: '어디 가? 아직 남았는데.', done: '오, 끝까지 왔네.' },
  calm: { short: '수고했어요', quit: '수고했어요', done: '수고했어요' },
  spicy: { short: '시발, 이게 뛴 거야?', quit: '아 씨, 벌써 끝이야?', done: '시발, 진짜 다 뛰었네.' },
  exf: { short: '설마 이게 뛴 거야?', quit: '또 하다 말았네.', done: '뛰어 봤자 너야.' },
  exm: { short: '벌써 끝? 너답다.', quit: '넌 끝까지 하는 게 없어.', done: '그래 봤자 너지.' },
};

export function finishHead(voice: Voice, run: { distanceM: number; planDone: boolean; /** 끝이 없는 그냥 뛰기 */ free: boolean }): string {
  const when: When = run.planDone ? 'done' : run.distanceM < SHORT_M ? 'short' : run.free ? 'done' : 'quit';
  return HEADS[voice][when];
}
