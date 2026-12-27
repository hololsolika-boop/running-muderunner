import { tr } from '@/lib/lang';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';

import { Pose, Runner, Scene } from '@/components/night';
import { T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

/** 목표 구간의 폭: 화면 폭의 1/3 남짓 */
const ZONE = 0.36;

/**
 * 달리는 화면의 레인. 졸라맨이 하늘색 목표 구간 안에 있으면 맞는 페이스, 왼쪽이면 느리고 오른쪽이면 빠르다.
 * rest는 인터벌의 쉬는 시간, free는 맞출 페이스가 없을 때
 */
export function PaceTrack({ pace, target, tolerance, mode }: { /** 초/km */ pace: number | null; target: number; tolerance: number; mode: 'target' | 'free' | 'rest' }) {
  const c = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { w, h } = size;
  const figure = Math.round(Math.min(170, h * 0.82));
  const half = (w * ZONE) / 2;
  // 허용 오차의 끝이 구간의 끝에 오게 한다. 많이 벗어나도 화면 밖으로는 안 나간다
  const far = Math.max(0, w / 2 - figure * 0.36);
  const off = mode === 'target' && pace !== null ? ((target - pace) / Math.max(1, tolerance)) * half : 0;
  const to = Math.min(far, Math.max(-far, off));
  const x = useSharedValue(0);
  useEffect(() => { x.set(withTiming(to, { duration: 900 })); }, [x, to]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const top = h * 0.55, left = w / 2 - half, right = w / 2 + half;
  const at = { position: 'absolute', left: (w - figure) / 2, top: h * 0.95 - figure } as const;

  return (
    <View
      style={styles.fill}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      accessible
      accessibilityLabel={mode === 'target' ? tr('가운데가 목표 페이스인 레인', "Lane with your target pace in the middle") : tr('레인', "Lane")}>
      <Scene name="lane" />
      {h > 0 && (
        <>
          {mode === 'target' && (
            <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
              <Polygon points={`${left + 12},${top} ${right - 12},${top} ${right},${h} ${left},${h}`} fill={c.sup} fillOpacity={0.88} />
            </Svg>
          )}
          {mode === 'rest' ? <Pose name="pant" size={figure} low style={at} /> : (
            <Animated.View style={[at, slide]}><Runner size={figure} pace={pace ?? target} low /></Animated.View>
          )}
          {mode === 'target' && (
            <View style={styles.labels}>
              <T w="heavy" size={15}>{tr('느림', "Slow")}</T>
              <T w="heavy" size={15}>{tr('빠름', "Fast")}</T>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  labels: { position: 'absolute', left: 20, right: 20, top: 8, flexDirection: 'row', justifyContent: 'space-between' },
});
