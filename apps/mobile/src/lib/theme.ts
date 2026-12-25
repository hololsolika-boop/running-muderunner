import { useColorScheme } from 'react-native';

/** 프로토타입(index.html)과 같은 색 */
const light = {
  bg: '#ffffff',
  card: '#f3f3f1',
  ink: '#121212',
  mute: '#62625e',
  line: '#e2e2de',
  acc: '#ff5a1f',
  sup: '#1b2cc1',
  /** 지금 뛰는 중 */
  live: '#0b8043',
  onAcc: '#ffffff',
};
const dark: typeof light = {
  bg: '#0f1013',
  card: '#1b1c21',
  ink: '#f4f4f2',
  mute: '#a3a3a8',
  line: '#2b2c33',
  acc: '#ff5a1f',
  sup: '#7d8bff',
  live: '#3ddc84',
  onAcc: '#ffffff',
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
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
