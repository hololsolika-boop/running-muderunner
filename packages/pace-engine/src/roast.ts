import { tr } from './lang';

/**
 * 친구 화면에 글로만 보여주는 말과 글자 도구.
 * 코치가 소리 내어 하는 대사는 전부 lines/ 폴더에 있다.
 */

/** 친구 화면에 보여줄 거절 이유. {s} = 기다릴 초 */
export const FRIEND_REFUSAL = {
  unknown: tr('이 버튼은 이제 없어요. 앱을 새로 열어 주세요.', "This button is gone. Restart the app."),
  warmup: tr('아직 워밍업 중이에요. 몸 다 풀면 눌러요.', "Still warming up. Wait until they're ready."),
  cooldown: tr('쿨다운 중이라 이제 못 건드려요. 수고했다고 해줘요.', "Cooling down, so hands off. Tell them good job."),
  finished: tr('러닝이 끝났어요.', "This run is over."),
  hard_now: tr('이미 빡센 구간에서 죽어가는 중이에요. 끝나면 눌러요.', "They're already dying in a hard part. Try after."),
  recovering: tr('방금 빡센 구간 끝나서 숨 고르는 중이에요. {s}초 뒤에 다시.', "Just finished a hard part and catching their breath. Try again in {s}s."),
  hr_high: tr('심박이 높아서 지금은 안 돼요. 친구 살려.', "Heart rate is too high right now. Spare them."),
  hard_cap: tr('오늘 빡센 구간은 이미 충분해요. 느린 페이스는 돼요.', "Enough hard parts for today. Slow paces still work."),
  limit: tr('빠른 페이스는 이번 러닝에서 쓸 만큼 다 썼어요. 느린 페이스는 돼요.', "Fast paces are used up for this run. Slow paces still work."),
  too_soon: tr('방금 누가 바꿨어요. {s}초 뒤에 바꿀 수 있어요.', "Someone just changed it. You can change it in {s}s."),
  paused: tr('지금 잠깐 쉬는 중이에요.', "Taking a short break right now."),
} as const;

export function fill(tpl: string, v: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
}
