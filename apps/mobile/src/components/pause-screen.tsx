import { tr } from '@/lib/lang';
import { formatDistance, formatDuration, formatPace, isExVoice, type Voice } from '@mirun/pace-engine';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Bubble, Pose, Scene } from '@/components/night';
import { Button, Num, T } from '@/components/ui';
import type { RunSnapshot } from '@/lib/session';

/** 밝은 화면이든 어두운 화면이든 멈춤은 언제나 주황이다. 달리는 화면과 한눈에 구별되게 */
const BG = '#ff5a1f';
const INK = '#000000';

/** 쉰 시간(초)이 넘어갈수록 바뀌는 말. 소리는 안 낸다 */
const LINES: Record<Voice, [from: number, text: string][]> = {
  roast: [[0, tr('숨만 고르는 거지?', "Just catching your breath, right?")], [20, tr('물 마시는 척 그만.', "Quit pretending to drink water.")], [60, tr('이제 산책 나온 사람 같아.', "You look like you're out for a stroll.")], [180, tr('집에 갈 거면 말을 하지.', "If you're going home, just say so.")], [420, tr('여기 살 거야?', "Do you live here now?")]],
  calm: [[0, tr('잠깐 쉬어요.', "Let's rest a moment.")], [20, tr('물 한 모금 어때요?', "How about a sip of water?")], [60, tr('어깨를 가볍게 풀어 봐요.', "Roll your shoulders, nice and loose.")], [180, tr('준비되면 천천히 다시 가요.', "Ease back in whenever you're ready.")], [420, tr('오늘은 여기까지도 좋아요.', "It's okay to stop here today.")]],
  spicy: [[0, tr('아 씨, 벌써?', "Damn, already?")], [20, tr('물 존나 천천히 마시네.', "That's the slowest fucking sip I've ever seen.")], [60, tr('시발 산책 나왔어?', "What is this, a goddamn stroll?")], [180, tr('집에 갈 거면 말을 해, 시발.', "If you're going home, just say so, shit.")], [420, tr('아 씨, 여기 살 거야?', "Damn, do you live here now?")]],
  exf: [[0, tr('벌써 멈췄어?', "Stopping already?")], [20, tr('나 다 왔는데.', "I'm right here.")], [60, tr('잡혔네. 시시하다.', "Caught you. How boring.")], [180, tr('이럴 거면 왜 도망갔어?', "Why'd you even run?")], [420, tr('나 먼저 갈게. 이번에도.', "I'll leave first. Again.")]],
  exm: [[0, tr('벌써 멈춰?', "Done already?")], [20, tr('도망 끝이야?', "That's all the running you've got?")], [60, tr('잡았다. 근데 할 말이 없네.', "Got you. Huh. I've got nothing to say.")], [180, tr('너 원래 여기서 그만두잖아.', "This is where you always quit.")], [420, tr('나 간다. 따라오지 마.', "I'm leaving. Don't follow me.")]],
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
  const { height } = useWindowDimensions();
  const figure = Math.round(Math.min(290, Math.max(120, height - 560)));
  const ex = isExVoice(voice);

  return (
    <Animated.View entering={SlideInDown.duration(260)} exiting={SlideOutDown.duration(220)} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: BG }]}>
      <StatusBar style="dark" />
      <Scene name="day" />
      <SafeAreaView style={styles.wrap}>
        <View style={styles.head}>
          <T w="bold" color={INK}>{s.autoPaused ? tr('저절로 멈춤', "Auto-paused") : tr('멈춤', "Paused")}</T>
          <T w="bold" color={INK}>{tr(`쉰 지 ${formatDuration(rest)}`, `Resting for ${formatDuration(rest)}`)}</T>
        </View>
        <Bubble face={ex ? voice : 'coach'} name={ex ? (voice === 'exf' ? tr('전여친', "Ex-girlfriend") : tr('전남친', "Ex-boyfriend")) : tr('코치', "Coach")} text={line} tone={ex ? 'ex' : 'plain'} nameColor={INK} />
        <View style={styles.figure}><Pose name="pant" size={figure} /></View>
        <View style={styles.hero}>
          <Num size={132} color={INK}>{formatDistance(s.distanceM, unit)}</Num>
          <Num size={48} color={INK}>{unit}</Num>
        </View>
        <View style={styles.stats}>
          <Fact label={tr('시간', "Time")} value={formatDuration(s.elapsedS)} />
          <Fact label={tr('평균 페이스', "Average pace")} value={formatPace(s.live.avgPace ?? NaN, unit)} />
          <Fact label={voice === 'calm' ? tr('코치가 한 말', "Coach cues") : tr('들은 쿠사리', "Times roasted")} value={String(s.nags)} unit={tr('번', "")} />
        </View>

        <View style={styles.actions}>
          <Button kind="white" title={tr('끝내기', "Finish")} label={tr('러닝 끝내기', "Finish run")} onPress={onEnd} style={{ flex: 1, minHeight: 72 }} />
          <Button kind="dark" title={tr('계속', "Resume")} label={tr('계속 달리기', "Resume run")} onPress={onResume} icon={<Icon name="play" size={24} />} style={{ flex: 1.7, minHeight: 72, backgroundColor: INK }} />
        </View>
        <T size={14} color={INK} style={{ textAlign: 'center' }}>{s.autoPaused ? tr('움직이면 저절로 다시 가요.', "Start moving and it resumes by itself.") : tr('계속을 눌러야 다시 가요.', "Tap Resume to keep going.")}</T>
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
  figure: { flex: 1, minHeight: 100, alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden' },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  stats: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 6 },
});
