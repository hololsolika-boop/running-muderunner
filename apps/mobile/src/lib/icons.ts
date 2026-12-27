/**
 * 프로필 아이콘. 서버에는 이름(id)만 보낸다. id는 바꾸지 않는다 (친구 폰에 저장된 옛 버전도 같은 이름을 쓴다).
 * 그림은 졸라맨처럼 눈이 튀어나온 얼굴로 직접 그렸다. 바꾸려면 assets/images/night/icons 안의 같은 이름 파일을 바꾸면 된다.
 */
export const ICONS = [
  { id: 'turtle', name: '거북이', image: require('../../assets/images/night/icons/turtle.png') as number },
  { id: 'rabbit', name: '토끼', image: require('../../assets/images/night/icons/rabbit.png') as number },
  { id: 'dog', name: '강아지', image: require('../../assets/images/night/icons/dog.png') as number },
  { id: 'cat', name: '고양이', image: require('../../assets/images/night/icons/cat.png') as number },
  { id: 'chick', name: '병아리', image: require('../../assets/images/night/icons/chick.png') as number },
  { id: 'penguin', name: '펭귄', image: require('../../assets/images/night/icons/penguin.png') as number },
  { id: 'sloth', name: '나무늘보', image: require('../../assets/images/night/icons/sloth.png') as number },
  { id: 'snail', name: '달팽이', image: require('../../assets/images/night/icons/snail.png') as number },
  { id: 'cheetah', name: '치타', image: require('../../assets/images/night/icons/cheetah.png') as number },
  { id: 'horse', name: '말', image: require('../../assets/images/night/icons/horse.png') as number },
  { id: 'ghost', name: '유령', image: require('../../assets/images/night/icons/ghost.png') as number },
  { id: 'alien', name: '외계인', image: require('../../assets/images/night/icons/alien.png') as number },
  { id: 'robot', name: '로봇', image: require('../../assets/images/night/icons/robot.png') as number },
  { id: 'devil', name: '악마', image: require('../../assets/images/night/icons/devil.png') as number },
  { id: 'skull', name: '해골', image: require('../../assets/images/night/icons/skull.png') as number },
  { id: 'poop', name: '똥', image: require('../../assets/images/night/icons/poop.png') as number },
] as const;

export type Icon = (typeof ICONS)[number];

/** 고른 아이콘. 안 골랐거나 모르는 이름이면 코드로 정한다 (누구 폰에서 봐도 같은 그림) */
export function iconFor(id: string | undefined, code: string): Icon {
  const sum = Array.from(code).reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return ICONS.find((i) => i.id === id) ?? ICONS[sum % ICONS.length]!;
}
