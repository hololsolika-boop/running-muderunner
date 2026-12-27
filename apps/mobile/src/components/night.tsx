import { useEffect, useId, type ReactNode } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withTiming, ZoomIn } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

/**
 * 야간 트랙 스타일의 그림 부품: 배경 장면, 졸라맨, 말풍선.
 * 그림만 바꾸고 싶으면 assets/images/night 안의 같은 이름 파일을 바꾸면 된다.
 */
const SCENES = {
  /** 조명이 켜진 밤 트랙 */
  track: require('../../assets/images/night/track.jpg'),
  /** 옆에서 본 레인 */
  lane: require('../../assets/images/night/lane.jpg'),
  /** 위에서 내려다본 바닥 */
  floor: require('../../assets/images/night/floor.jpg'),
  /** 앱 이름이 페인트로 칠해진 트랙 */
  painted: require('../../assets/images/night/painted.jpg'),
  /** 위에서 본 어두운 곡선 트랙 */
  curve: require('../../assets/images/night/curve.jpg'),
  /** 멈춤 화면의 밝은 주황 바닥 */
  day: require('../../assets/images/night/day.jpg'),
  count3: require('../../assets/images/night/count-3.jpg'),
  count2: require('../../assets/images/night/count-2.jpg'),
  count1: require('../../assets/images/night/count-1.jpg'),
} satisfies Record<string, ImageSourcePropType>;
export type SceneName = keyof typeof SCENES;

export function Scene({ name, style }: { name: SceneName; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, style]}>
      <Image source={SCENES[name]} resizeMode="cover" fadeDuration={0} style={styles.fill} />
    </View>
  );
}

/** 위는 투명하고 아래로 갈수록 검어진다. up이면 반대 */
export function Fade({ up, strength = 1, style }: { up?: boolean; strength?: number; style?: StyleProp<ViewStyle> }) {
  const id = `fade${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View pointerEvents="none" style={[styles.abs, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1={up ? '1' : '0'} x2="0" y2={up ? '0' : '1'}>
            <Stop offset="0" stopColor="#000000" stopOpacity={0} />
            <Stop offset="0.45" stopColor="#000000" stopOpacity={0.7 * strength} />
            <Stop offset="0.92" stopColor="#000000" stopOpacity={strength} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** run.png: 뛰는 12장이 4칸 x 3줄 */
const FRAMES = 12, COLS = 4, ROWS = 3;
/** 1km 5분 30초일 때 두 발을 한 번씩 내딛는 시간(ms). 페이스가 빠르면 발도 빨라진다 */
const STRIDE_MS = 620;
const strideMs = (pace: number) => Math.round(STRIDE_MS * Math.min(2.2, Math.max(0.5, pace / 330)));

/** 겁에 질려 달리는 졸라맨. pace(초/km)만큼 발이 빨라진다. 폰에서 '동작 줄이기'를 켰으면 가만히 있다 */
export function Runner({ size, pace = 330, low, style }: { size: number; pace?: number; /** 옆에서 본 레인 위에서는 그림자가 납작하다 */ low?: boolean; style?: StyleProp<ViewStyle> }) {
  const frame = useSharedValue(0);
  const ms = strideMs(pace);
  useEffect(() => {
    frame.set(0);
    frame.set(withRepeat(withTiming(FRAMES, { duration: ms, easing: Easing.linear }), -1));
    return () => cancelAnimation(frame);
  }, [frame, ms]);
  // 그림이 바뀔 때만(1초에 20번쯤) 다시 그린다. 화면 주사율(60~120번)대로 그리면 배터리만 쓴다
  const index = useDerivedValue(() => Math.floor(frame.get()) % FRAMES);
  const sheet = useAnimatedStyle(() => {
    const i = index.get();
    return { transform: [{ translateX: -(i % COLS) * size }, { translateY: -Math.floor(i / COLS) * size }] };
  });
  const cell = (shadow: boolean) => (
    <View style={[styles.cell, { width: size, height: size }, shadow && (low ? styles.shadowLow : styles.shadow)]}>
      <Animated.Image
        source={require('../../assets/images/night/run.png')} resizeMode="stretch" fadeDuration={0}
        style={[{ width: size * COLS, height: size * ROWS }, shadow && styles.black, sheet]}
      />
    </View>
  );
  return (
    <View pointerEvents="none" accessible={false} style={[{ width: size, height: size }, style]}>
      {cell(true)}
      {cell(false)}
    </View>
  );
}

const POSES = {
  /** 무릎 짚고 헉헉 */
  pant: require('../../assets/images/night/pant.png'),
  /** 하늘 올려다보기 */
  look: require('../../assets/images/night/look.png'),
  /** 출발 자세 */
  set: require('../../assets/images/night/set.png'),
  sit: require('../../assets/images/night/sit.png'),
  /** 바닥에 뻗음 */
  lie: require('../../assets/images/night/lie.png'),
} satisfies Record<string, ImageSourcePropType>;

export function Pose({ name, size, low, style }: { name: keyof typeof POSES; size: number; low?: boolean; style?: StyleProp<ViewStyle> }) {
  const img = { width: size, height: size };
  return (
    <View pointerEvents="none" accessible={false} style={[img, style]}>
      {/* 뻗은 그림은 위에서 본 거라 그림자가 바로 옆에 붙는다 */}
      <Image source={POSES[name]} fadeDuration={0} style={[img, styles.cell, styles.black, name === 'lie' ? styles.shadowFlat : low ? styles.shadowLow : styles.shadow]} />
      <Image source={POSES[name]} fadeDuration={0} style={[img, styles.cell]} />
    </View>
  );
}

/** MIRUN 로고. logo.png는 1200x268이고, 검은 테두리가 있어서 어떤 배경에서도 안 묻힌다 */
export function Logo({ width, style }: { width: number; style?: StyleProp<ImageStyle> }) {
  return <Image source={require('../../assets/images/night/logo.png')} accessible={false} fadeDuration={0} style={[{ width, height: Math.round((width * 268) / 1200) }, style]} />;
}

const FACES = {
  exf: require('../../assets/images/night/exf.png'),
  exm: require('../../assets/images/night/exm.png'),
  coach: require('../../assets/images/night/coach.png'),
} satisfies Record<string, ImageSourcePropType>;
export type FaceName = keyof typeof FACES;

export function Face({ name, size = 52 }: { name: FaceName; size?: number }) {
  return <Image source={FACES[name]} accessible={false} fadeDuration={0} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}

/** 말풍선. 노란색은 전 애인만 쓴다. 심박 경고처럼 꼭 봐야 하는 말은 alert(주황) */
export function Bubble({ face, name, text, tone = 'plain', nameColor, avatar, narrow }: {
  /** 옆에 버튼이 있어서 좁을 때. 글씨를 줄여 끝까지 보이게 한다 */ narrow?: boolean;
  face?: FaceName; /** 얼굴 대신 넣을 그림 (친구 아이콘) */ avatar?: ReactNode; name: string; text: string; tone?: 'ex' | 'plain' | 'alert'; nameColor?: string;
}) {
  const c = usePalette();
  const bg = tone === 'ex' ? c.say : tone === 'alert' ? c.acc : '#ffffff';
  const n = text.length;
  const size = narrow ? (n > 40 ? 15 : n > 24 ? 17 : n > 12 ? 20 : 24) : n > 44 ? 17 : n > 24 ? 20 : n > 12 ? 22 : 26;
  return (
    <View style={styles.bubbleRow} accessible accessibilityLabel={`${name}: ${text}`} accessibilityLiveRegion="polite">
      {avatar ?? (face && <Face name={face} />)}
      <View style={{ flexShrink: 1, gap: 3 }}>
        <T size={14} w="semibold" color={nameColor ?? c.ink}>{name}</T>
        {/* 말이 바뀔 때마다 새로 튀어나온다 */}
        <Animated.View key={text} entering={ZoomIn.duration(220)} style={{ alignSelf: 'flex-start' }}>
          <Svg width={16} height={16} viewBox="0 0 16 16" style={styles.tail}><Path d="M0 0H16V16Q10 4 0 0Z" fill={bg} /></Svg>
          <View style={[styles.bubble, { backgroundColor: bg }]}>
            <T w="heavy" size={size} color="#000000" numberOfLines={4} maxFontSizeMultiplier={1} lineBreakStrategyIOS="hangul-word" style={{ lineHeight: Math.round(size * 1.32), letterSpacing: -0.4 }}>{text}</T>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  abs: { position: 'absolute', left: 0, right: 0 },
  cell: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  black: { tintColor: '#000000' },
  // 발(그림의 91% 높이)을 축으로 눕힌다
  shadow: { opacity: 0.4, transformOrigin: '50% 91%', transform: [{ scaleY: -0.5 }, { skewX: '-18deg' }] },
  shadowLow: { opacity: 0.4, transformOrigin: '50% 91%', transform: [{ scaleY: -0.22 }, { skewX: '30deg' }] },
  shadowFlat: { opacity: 0.35, transform: [{ translateX: 6 }, { translateY: 8 }] },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  bubble: { borderRadius: 20, borderTopLeftRadius: 4, paddingHorizontal: 16, paddingVertical: 10 },
  tail: { position: 'absolute', left: -8, top: 0 },
});

/** 화면 맨 위에 까는 밤 트랙. 글씨가 잘 보이게 위아래를 어둡게 한다 */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Scene name="track" />
      <Fade up strength={0.8} style={{ top: 0, height: 110 }} />
      <Fade style={{ top: '35%', bottom: 0 }} />
      {children}
    </View>
  );
}

/** 옆에서 본 레인 위에 친구들을 세우는 판 */
export function Lane({ height, children }: { height: number; children: ReactNode }) {
  return (
    <View style={{ height, borderRadius: 18, overflow: 'hidden' }}>
      <Scene name="lane" />
      {children}
    </View>
  );
}
