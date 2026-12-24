import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

/** app.json의 시작 화면과 아이콘 배경, 그림(intro.png)의 배경까지 모두 같은 색이라 이어져 보인다 */
const BG = '#ff5a1f';
/** 그림의 세로 ÷ 가로 (scripts/make-intro.py의 STRETCH) */
const TALL = 2.1;
/** 늘리기 전 졸라맨의 세로 ÷ 가로 */
const NATURAL = 1.11;
/** 시작 화면(아이콘 너비 120)에 있던 졸라맨의 너비 */
const FROM_W = 86;
/** 앱이 금방 준비돼도 이만큼은 보여 준다(ms) */
const SHOW_MS = 1500;
const STRETCH_MS = 450;
const STEP_MS = 150;

/** 앱을 켤 때 메인 화면 전에 잠깐: 아이콘의 졸라맨이 위아래로 쭉 늘어나서 달린다. 폰에서 '동작 줄이기'를 켰으면 가만히 있다 */
export function Intro({ onShown, onDone }: { onShown: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width * 0.88, (height * 0.84) / TALL);
  const h = w * TALL;

  const grow = useSharedValue(0);
  const step = useSharedValue(0);
  const lean = useSharedValue(0);
  useEffect(() => {
    grow.set(withSpring(1, { mass: 1, damping: 11, stiffness: 130 }));
    // 한 발마다 튀어 오르고, 두 발마다 좌우로 한 번 기운다
    const up = { duration: STEP_MS, easing: Easing.out(Easing.quad) }, down = { duration: STEP_MS, easing: Easing.in(Easing.quad) };
    step.set(withDelay(STRETCH_MS, withRepeat(withSequence(withTiming(1, up), withTiming(0, down)), -1)));
    // 되풀이는 늘 0에서 다시 시작하므로 0으로 돌아와서 끝낸다
    const sway = { duration: STEP_MS * 2, easing: Easing.inOut(Easing.sin) };
    lean.set(withDelay(STRETCH_MS, withRepeat(withSequence(
      withTiming(1, { duration: STEP_MS, easing: Easing.out(Easing.sin) }), withTiming(-1, sway), withTiming(0, { duration: STEP_MS, easing: Easing.in(Easing.sin) }),
    ), -1)));
    const id = setTimeout(onDone, SHOW_MS);
    return () => { clearTimeout(id); cancelAnimation(grow); cancelAnimation(step); cancelAnimation(lean); };
  }, [grow, step, lean, onDone]);

  const runner = useAnimatedStyle(() => {
    const g = grow.get(), x0 = FROM_W / w, y0 = (FROM_W * NATURAL) / h;
    return {
      transform: [
        { translateY: -12 * step.get() },
        { rotate: `${1.6 * lean.get()}deg` },
        { scaleX: x0 + (1 - x0) * Math.min(g, 1) },
        { scaleY: (y0 + (1 - y0) * g) * (1 + 0.015 * step.get()) },
      ],
    };
  });

  return (
    <Animated.View exiting={FadeOut.duration(220)} accessible accessibilityLabel="미친런닝 여는 중" style={[StyleSheet.absoluteFill, styles.wrap]}>
      <Animated.Image source={require('../../assets/images/intro.png')} resizeMode="stretch" fadeDuration={0} onLoad={onShown} style={[{ width: w, height: h }, runner]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: BG, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
