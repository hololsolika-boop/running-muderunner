/** 프로필 아이콘. 순서와 이름은 앱의 apps/mobile/src/lib/icons.ts와 같아야 같은 사람이 같은 그림으로 보인다 */
export const ICON_IDS = ['turtle', 'rabbit', 'dog', 'cat', 'chick', 'penguin', 'sloth', 'snail', 'cheetah', 'horse', 'ghost', 'alien', 'robot', 'devil', 'skull', 'poop'];

/** 고른 아이콘. 안 골랐거나 모르는 이름이면 코드로 정한다 */
export function iconUrl(icon: string, code: string): string {
  const sum = Array.from(code).reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return `/w/icons/${ICON_IDS.includes(icon) ? icon : ICON_IDS[sum % ICON_IDS.length]}.webp`;
}
