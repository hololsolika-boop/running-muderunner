/**
 * 프로필 아이콘. 서버에는 이름(id)만 보낸다. id는 바꾸지 않는다 (친구 폰에 저장된 옛 버전도 같은 이름을 쓴다).
 * 나중에 직접 그린 그림으로 바꾸려면 여기에 그림을 더하고 components/avatar.tsx에서 그리면 된다.
 */
export const ICONS = [
  { id: 'turtle', emoji: '🐢', bg: '#bfe8c5', name: '거북이' },
  { id: 'rabbit', emoji: '🐰', bg: '#ffd3df', name: '토끼' },
  { id: 'dog', emoji: '🐶', bg: '#ffe0b3', name: '강아지' },
  { id: 'cat', emoji: '🐱', bg: '#fff0a8', name: '고양이' },
  { id: 'chick', emoji: '🐥', bg: '#cfe9ff', name: '병아리' },
  { id: 'penguin', emoji: '🐧', bg: '#cdd9f7', name: '펭귄' },
  { id: 'sloth', emoji: '🦥', bg: '#e6d5c3', name: '나무늘보' },
  { id: 'snail', emoji: '🐌', bg: '#dff0b8', name: '달팽이' },
  { id: 'cheetah', emoji: '🐆', bg: '#ffd98a', name: '치타' },
  { id: 'horse', emoji: '🐴', bg: '#ecd3bd', name: '말' },
  { id: 'ghost', emoji: '👻', bg: '#ddd3f5', name: '유령' },
  { id: 'alien', emoji: '👽', bg: '#c9f2dd', name: '외계인' },
  { id: 'robot', emoji: '🤖', bg: '#d5e3ea', name: '로봇' },
  { id: 'devil', emoji: '😈', bg: '#e6c8f5', name: '악마' },
  { id: 'skull', emoji: '💀', bg: '#dadada', name: '해골' },
  { id: 'poop', emoji: '💩', bg: '#f3d9c6', name: '똥' },
] as const;

export type Icon = (typeof ICONS)[number];

/** 고른 아이콘. 안 골랐거나 모르는 이름이면 코드로 정한다 (누구 폰에서 봐도 같은 그림) */
export function iconFor(id: string | undefined, code: string): Icon {
  const sum = Array.from(code).reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return ICONS.find((i) => i.id === id) ?? ICONS[sum % ICONS.length]!;
}
