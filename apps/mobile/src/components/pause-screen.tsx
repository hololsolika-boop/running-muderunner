import { formatDistance, formatDuration, formatPace, type Voice } from '@mirun/pace-engine';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RouteMap } from '@/components/route-map';
import { Num, T } from '@/components/ui';
import type { RunSnapshot } from '@/lib/session';

/** 밝은 화면이든 어두운 화면이든 멈춤은 언제나 주황이다. 달리는 화면과 한눈에 구별되게 */
const BG = '#ff5a1f';
const INK = '#121212';

/** 쉰 시간(초)이 넘어갈수록 바뀌는 말. 소리는 안 낸다 */
const LINES: Record<Voice, [from: number, text: string][]> = {
  roast: [[0, '숨만 고르는 거지?'], [20, '물 마시는 척 그만.'], [60, '이제 산책 나온 사람 같아.'], [180, '집에 갈 거면 말을 하지.'], [420, '여기 살 거야?']],
  calm: [[0, '잠깐 쉬어요.'], [20, '물 한 모금 어때요?'], [60, '어깨를 가볍게 풀어 봐요.'], [180, '준비되면 천천히 다시 가요.'], [420, '오늘은 여기까지도 좋아요.']],
  spicy: [[0, '아 씨, 벌써?'], [20, '물 존나 천천히 마시네.'], [60, '시발 산책 나왔어?'], [180, '집에 갈 거면 말을 해, 시발.'], [420, '아 씨, 여기 살 거야?']],
  exf: [[0, '벌써 멈췄어?'], [20, '나 다 왔는데.'], [60, '잡혔네. 시시하다.'], [180, '이럴 거면 왜 도망갔어?'], [420, '나 먼저 갈게. 이번에도.']],
  exm: [[0, '벌써 멈춰?'], [20, '도망 끝이야?'], [60, '잡았다. 근데 할 말이 없네.'], [180, '너 원래 여기서 그만두잖아.'], [420, '나 간다. 따라오지 마.']],
};

/** 멈춘 동안 달리기 화면을 통째로 덮는다. 계속을 누르거나 저절로 다시 움직이면 내려간다 */
export function PauseScreen({ s, unit, voice, onResume, onEnd }: {
  s: RunSnapshot; unit: 'km' | 'mi'; voice: Voice; onResume: () => void; onEnd: () => void;
}) {
  const [since] = useState(() => Date.now());
  const [rest, setRest] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setRest(Math.floor((Date.now() - since) / 1000)), 500);
    return () => clearInterval(id);
  }, [since]);
  const line = LINES[voice].filter(([from]) => rest >= from).at(-1)![1];
  const hasRoute = s.track.some((p) => p.length > 1);

  return (
    <Animated.View entering={SlideInDown.duration(260)} exiting={SlideOutDown.duration(220)} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: BG }]}>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.wrap}>
        <View style={styles.head}>
          <T w="bold" color={INK}>{s.autoPaused ? '저절로 멈춤' : '멈춤'}</T>
          <T w="bold" color={INK}>쉰 지 {formatDuration(rest)}</T>
        </View>
        <T w="heavy" size={32} color={INK} style={{ letterSpacing: -0.8 }}>{line}</T>

        {hasRoute ? <RouteMap track={s.track} style={styles.map} /> : <View style={styles.map} />}

        <View style={styles.hero}>
          <Num size={120} color={INK}>{formatDistance(s.distanceM, unit)}</Num>
          <T w="bold" size={22} color={INK}>{unit}</T>
        </View>
        <View style={styles.stats}>
          <Fact label="시간" value={formatDuration(s.elapsedS)} />
          <Fact label="평균 페이스" value={formatPace(s.live.avgPace ?? NaN, unit)} />
          <Fact label={voice === 'calm' ? '코치가 한 말' : '들은 쿠사리'} value={String(s.nags)} unit="번" />
        </View>

        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="러닝 끝내기" onPress={onEnd} style={({ pressed }) => [styles.end, pressed && styles.pressed]}>
            <T w="bold" size={17} color={INK}>끝내기</T>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="계속 달리기" onPress={onResume} style={({ pressed }) => [styles.go, pressed && styles.pressed]}>
            <View style={styles.play} />
            <T w="heavy" size={22} color="#ffffff">계속</T>
          </Pressable>
        </View>
        <T size={14} color={INK} style={{ textAlign: 'center' }}>{s.autoPaused ? '움직이면 저절로 다시 가요.' : '계속을 눌러야 다시 가요.'}</T>
      </SafeAreaView>
    </Animated.View>
  );
}

function Fact({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T w="semibold" size={13} color={INK}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
        <Num size={34} color={INK}>{value}</Num>
        {unit && <T w="bold" color={INK}>{unit}</T>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  map: { flex: 1, minHeight: 80, borderRadius: 22, overflow: 'hidden' },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  stats: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 6 },
  end: { flex: 1, minHeight: 88, borderRadius: 26, borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  go: { flex: 2, minHeight: 88, borderRadius: 26, backgroundColor: INK, flexDirection: 'row', gap: 14, alignItems: 'center', justifyContent: 'center' },
  play: { width: 0, height: 0, borderTopWidth: 13, borderBottomWidth: 13, borderLeftWidth: 21, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: BG },
  pressed: { opacity: 0.75 },
});
