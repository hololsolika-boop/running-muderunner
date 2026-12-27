import { tr } from '@/lib/lang';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Logo, Runner, Scene } from '@/components/night';

/** 폰이 먼저 띄우는 시작 화면(app.json)과 같은 색. 그 위로 밤 트랙이 서서히 나타난다 */
const BG = '#ff5a1f';
/** 졸라맨 크기: 화면 넓이의 1/50 */
const AREA = 1 / 50;
/** 앱이 금방 준비돼도 이만큼은 보여 준다(ms) */
const SHOW_MS = 1500;

/** 앱을 켤 때 메인 화면 전에 잠깐: 로고 아래에서 조그만 졸라맨이 팔다리만 움직이며 뛴다. 폰에서 '동작 줄이기'를 켰으면 가만히 있다 */
export function Intro({ onShown, onDone }: { onShown: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  // 그림 한 칸에서 졸라맨이 차지하는 넓이가 절반쯤이다
  const size = Math.round(Math.sqrt((width * height * AREA) / 0.5));
  useEffect(() => {
    onShown();
    const id = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(id);
  }, [onShown, onDone]);

  return (
    <Animated.View exiting={FadeOut.duration(220)} accessible accessibilityLabel={tr('미친런닝 여는 중', "Opening MIRUN")} style={[StyleSheet.absoluteFill, styles.wrap]}>
      <Animated.View entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}><Scene name="curve" /></Animated.View>
      <Logo width={Math.min(312, Math.round(width * 0.8))} style={{ position: 'absolute', bottom: Math.round(height / 2 + size * 0.5) }} />
      <Runner size={size} pace={255} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
});
