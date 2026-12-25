/**
 * 야간 트랙 스타일. 폰이 밝은 화면이어도 앱은 언제나 검은 바탕이다.
 * 색의 뜻: 주황 = 누르는 것과 벗어남, 하늘 = 딱 맞음, 노랑 = 전 애인이 하는 말, 초록 = 친구가 뛰는 중
 */
const night = {
  bg: '#000000',
  card: '#1f1f1f',
  ink: '#ffffff',
  mute: '#bdbdbd',
  line: '#333333',
  acc: '#ff5a1f',
  /** 주황 버튼 아래의 두께 */
  accEdge: '#9e2f06',
  /** 검은 바탕에 작은 글씨로 쓰는 주황 */
  accText: '#ff7a47',
  sup: '#8fe3ff',
  /** 전 애인 말풍선 */
  say: '#ffdd33',
  /** 지금 뛰는 중 */
  live: '#3ddc84',
  /** 주황, 하늘, 노랑 위의 글씨 */
  onAcc: '#000000',
};

export type Palette = typeof night;

/** 색은 여기 한 곳만 고치면 모든 화면이 같이 바뀐다 */
export function usePalette(): Palette {
  return night;
}

/** useFonts 키 = fontFamily 이름. 둘 다 OFL(상업 이용 가능), 라이선스는 assets/fonts/*.txt */
export const FONT_FILES = {
  'Pretendard-Regular': require('../../assets/fonts/Pretendard-Regular.otf'),
  'Pretendard-SemiBold': require('../../assets/fonts/Pretendard-SemiBold.otf'),
  'Pretendard-Bold': require('../../assets/fonts/Pretendard-Bold.otf'),
  'Pretendard-ExtraBold': require('../../assets/fonts/Pretendard-ExtraBold.otf'),
  'Barlow-BoldItalic': require('../../assets/fonts/BarlowCondensed_700Bold_Italic.ttf'),
  'Barlow-XBoldItalic': require('../../assets/fonts/BarlowCondensed_800ExtraBold_Italic.ttf'),
};

export const font = {
  regular: 'Pretendard-Regular',
  semibold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
  heavy: 'Pretendard-ExtraBold',
  /** 숫자(페이스·거리·시간)용 */
  num: 'Barlow-XBoldItalic',
  numBold: 'Barlow-BoldItalic',
} as const;
