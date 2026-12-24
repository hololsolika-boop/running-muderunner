import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

/** app.json의 시작 화면과 아이콘 배경, 그림(intro.png)의 배경까지 모두 같은 색이라 이어져 보인다 */
const BG = '#ff5a1f';
/** intro.png: 제자리에서 뛰는 16장이 8칸 × 2줄 (scripts/make-intro.py) */
const FRAMES = 16;
const COLS = 8;
/** 한 칸에서 졸라맨이 차지하는 가로·세로 */
const BODY = { w: 0.68, h: 0.76 };
/** 졸라맨 크기: 화면 넓이의 1/50 */
const AREA = 1 / 50;
/** 두 발을 한 번씩 내딛는 시간(ms) */
const STRIDE_MS = 480;
/** 앱이 금방 준비돼도 이만큼은 보여 준다(ms) */
const SHOW_MS = 1500;

/** 앱을 켤 때 메인 화면 전에 잠깐: 조그만 졸라맨이 팔다리만 움직이며 뛴다. 폰에서 '동작 줄이기'를 켰으면 가만히 있다 */
export function Intro({ onShown, onDone }: { onShown: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const cell = Math.round(Math.sqrt((width * height * AREA) / (BODY.w * BODY.h)));

  const run = useSharedValue(0);
  useEffect(() => {
    run.set(withRepeat(withTiming(FRAMES, { duration: STRIDE_MS, easing: Easing.linear }), -1));
    const id = setTimeout(onDone, SHOW_MS);
    return () => { clearTimeout(id); cancelAnimation(run); };
  }, [run, onDone]);

  const sheet = useAnimatedStyle(() => {
    const i = Math.floor(run.get()) % FRAMES;
    return { transform: [{ translateX: -(i % COLS) * cell }, { translateY: -Math.floor(i / COLS) * cell }] };
  });

  return (
    <Animated.View exiting={FadeOut.duration(220)} accessible accessibilityLabel="미친런닝 여는 중" style={[StyleSheet.absoluteFill, styles.wrap]}>
      <View style={{ width: cell, height: cell, overflow: 'hidden' }}>
        <Animated.Image source={require('../../assets/images/intro.png')} resizeMode="stretch" fadeDuration={0} onLoad={onShown} style={[{ width: cell * COLS, height: (cell * FRAMES) / COLS }, sheet]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
});
