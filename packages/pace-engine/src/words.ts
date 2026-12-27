/**
 * 러너의 폰이나 친구 서버가 글로 보내는 말. 보는 사람의 언어가 다를 수 있어서 받는 쪽에서 바꿔 보여 준다.
 * 앱의 페이스 바꾸기 화면(apps/mobile/src/lib/friend.ts)과 웹 링크 화면(apps/friend-relay/src/page.ts)이 같이 쓴다.
 * 서버도 불러 쓰므로 이 파일은 아무것도 import하지 않는다. #은 숫자 자리.
 * 코치가 한 말은 바꾸지 않는다 (러너가 듣는 말 그대로).
 */
export const WORDS: ReadonlyArray<readonly [ko: string, en: string]> = [
  // 기어 이름 (chaos.ts)
  ['거북이 새끼', 'Damn Turtle'], ['아직 멀쩡', 'Still Fine'], ['정신 차림', 'Locked In'],
  ['진심 모드', 'Dead Serious'], ['눈 돌아감', 'Gone Feral'], ['인간 포기', 'Not Human'],
  ['워밍업', 'Warm-up'], ['쿨다운', 'Cool-down'], ['그냥 뛰기', 'Just Run'], ['쉬기', 'Rest'], ['본런', 'Main run'],
  // 못 누르는 이유 (roast.ts의 FRIEND_REFUSAL)
  ['이 버튼은 이제 없어요. 앱을 새로 열어 주세요.', 'This button is gone. Restart the app.'],
  ['아직 워밍업 중이에요. 몸 다 풀면 눌러요.', "Still warming up. Wait until they're ready."],
  ['쿨다운 중이라 이제 못 건드려요. 수고했다고 해줘요.', 'Cooling down, so hands off. Tell them good job.'],
  ['러닝이 끝났어요.', 'This run is over.'],
  ['이미 빡센 구간에서 죽어가는 중이에요. 끝나면 눌러요.', "They're already dying in a hard part. Try after."],
  ['방금 빡센 구간 끝나서 숨 고르는 중이에요. #초 뒤에 다시.', 'Just finished a hard part and catching their breath. Try again in #s.'],
  ['심박이 높아서 지금은 안 돼요. 친구 살려.', 'Heart rate is too high right now. Spare them.'],
  ['오늘 빡센 구간은 이미 충분해요. 느린 페이스는 돼요.', 'Enough hard parts for today. Slow paces still work.'],
  ['빠른 페이스는 이번 러닝에서 쓸 만큼 다 썼어요. 느린 페이스는 돼요.', 'Fast paces are used up for this run. Slow paces still work.'],
  ['방금 누가 바꿨어요. #초 뒤에 바꿀 수 있어요.', 'Someone just changed it. You can change it in #s.'],
  ['지금 잠깐 쉬는 중이에요.', 'Taking a short break right now.'],
  // 친구 서버 (apps/friend-relay/src/index.ts)
  ['지금은 못 눌러요.', "You can't use this right now."],
  ['익명', 'Anonymous'], ['이름 없음', 'No name'],
  ['다시 등록해 주세요.', 'Please register again.'],
  ['이름을 적어 주세요.', 'Enter a name.'],
  ['이미 쓰는 코드예요.', 'That code is already taken.'],
  ['신고 내용이 이상해요.', "Something's wrong with that report."],
  ['오늘 보낼 수 있는 신고를 다 썼어요. 내일 다시 보내 주세요.', "You've used up today's reports. Try again tomorrow."],
  ['내 링크예요. 친구 링크나 코드를 넣어 주세요.', "That's your own link. Use a friend's link or code."],
  ['없는 친구예요. 링크를 다시 받아 주세요.', "That friend doesn't exist. Ask for the link again."],
  ['친구는 #명까지예요.', 'You can have up to # friends.'],
  ['상대방의 친구 목록이 꽉 찼어요.', 'Their friends list is full.'],
  ['이 사람에게 신청이 너무 많이 갔어요. 친구 링크를 받아서 열어 주세요.', 'They have too many requests. Ask them for a friend link instead.'],
  ['없는 링크예요.', "That link doesn't exist."],
  ['사람이 꽉 찼어요.', "It's full."],
  ['한 곳에서 너무 많이 들어왔어요.', 'Too many people joined from one place.'],
  ['이건 앱을 깐 사람만 누를 수 있어요.', 'Only people with the app can use this one.'],
  ['러너 폰이 잠깐 연결이 끊겼어요. 조금 뒤에 다시 눌러요.', "The runner's phone lost connection for a moment. Try again soon."],
  ['러너가 막았어요. 이번 러닝은 구경만 해요.', 'The runner blocked you. You can only watch this run.'],
];

/** 받은 글을 보는 사람의 언어로. 목록에 없으면 그대로 */
export function inLang(text: string, lang: 'ko' | 'en'): string {
  const key = text.replace(/\d+/g, '#');
  const hit = WORDS.find((w) => w[lang === 'en' ? 0 : 1] === key);
  if (!hit) return text;
  const nums = text.match(/\d+/g) ?? [];
  let i = 0;
  return hit[lang === 'en' ? 1 : 0].replace(/#/g, () => nums[i++] ?? '');
}
