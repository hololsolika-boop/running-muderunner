/**
 * 친구 화면에 글로만 보여주는 말과 글자 도구.
 * 코치가 소리 내어 하는 대사는 전부 lines/ 폴더에 있다.
 */

/** 친구 화면에 보여줄 거절 이유. {s} = 기다릴 초 */
export const FRIEND_REFUSAL = {
  not_chaos: '미친 페이스 룰렛에서만 조종할 수 있어요.',
  warmup: '아직 워밍업 중이에요. 몸 다 풀면 눌러요.',
  cooldown: '쿨다운 중이라 이제 못 건드려요. 수고했다고 해줘요.',
  finished: '러닝이 끝났어요.',
  hard_now: '이미 빡센 구간에서 죽어가는 중이에요. 끝나면 눌러요.',
  recovering: '방금 빡센 구간 끝나서 숨 고르는 중이에요. {s}초 뒤에 다시.',
  hr_high: '심박이 높아서 지금은 안 돼요. 친구 살려.',
  hard_cap: '오늘 빡센 구간은 이미 충분해요. 봐주기는 돼요.',
  limit: '이번 러닝에서 쓸 수 있는 횟수를 다 썼어요.',
  too_soon: '방금 누가 바꿨어요. {s}초 뒤에 바꿀 수 있어요.',
  paused: '지금 잠깐 쉬는 중이에요.',
  rest_gear: '지금은 쉬는 기어예요. 숨 좀 쉬게 해줘요.',
  nudge_max: '이번 기어에선 여기까지가 한계예요. 다음 기어에서 또 바꿔요.',
  gear_soon: '곧 기어가 바뀌어요. 바뀐 다음에 눌러요.',
} as const;

export function fill(tpl: string, v: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
}
