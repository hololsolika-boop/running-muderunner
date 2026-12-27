import { tr } from '@/lib/lang';
import { createPaceEngine, formatDistance, formatPace, INTERVAL, runTheme, SESSION_LABEL, type SessionType } from '@mirun/pace-engine';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IntervalSetupCard } from '@/components/interval-setup';
import { Hero, Pose, Runner } from '@/components/night';
import { Big } from '@/components/parts';
import { Reasons, Segments, StartBar } from '@/components/plan-view';
import { Button, T } from '@/components/ui';
import { useStart } from '@/lib/start-run';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** AI 추천에서 하나를 골랐을 때: 워밍업부터 쿨다운까지 보여 주고 시작한다. id가 today면 오늘의 추천 */
export default function ThemeScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings: { profile, interval }, records } = useApp();
  const { busy, start } = useStart();
  const setup = interval ?? INTERVAL.start;
  const [now] = useState(() => Date.now());
  const [force, setForce] = useState<SessionType | undefined>();
  const plan = useMemo(() => {
    const engine = createPaceEngine(profile, records);
    const ctx = { now, weekday: new Date(now).getDay(), forceType: force };
    return id === 'today' ? engine.plan(ctx) : id === 'interval' ? engine.interval(setup, ctx) : engine.theme(id, ctx);
  }, [profile, records, id, now, force, setup]);
  if (!plan) return <Redirect href="/" />;

  const theme = runTheme(id);
  const unit = profile.unit ?? 'km';
  const rest = plan.type === 'rest';
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: theme?.name ?? tr('오늘의 추천', "Today's pick") }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <Hero style={styles.hero}>
          {rest ? <Pose name="sit" size={240} style={{ alignSelf: 'center' }} /> : <Runner size={210} pace={plan.segments.find((s) => s.kind === 'work')?.pace ?? 400} style={{ alignSelf: 'center' }} />}
          {rest ? <T w="heavy" size={42} style={{ letterSpacing: -2 }}>{tr('오늘은 쉬는 날', "Rest day")}</T> : <Big value={formatDistance(plan.totalDistanceM, unit, 1)} unit={unit} size={104} />}
          <T w="semibold">{rest ? tr('몸이 회복할 시간을 주는 것도 훈련이에요.', "Letting your body recover is training too.") : tr(`${theme ? theme.about : `${SESSION_LABEL[plan.type]}, 편한 페이스 ${formatPace(plan.fitness.easyPace, unit)}/${unit} 기준`}, ${Math.round(plan.estDurationS / 60)}분쯤`, `${theme ? theme.about : `${SESSION_LABEL[plan.type]}, based on your easy pace of ${formatPace(plan.fitness.easyPace, unit)}/${unit}`}, about ${Math.round(plan.estDurationS / 60)} min`)}</T>
        </Hero>
        <View style={styles.wrap}>
          {id === 'interval' && <IntervalSetupCard setup={setup} pace={plan.segments.find((s) => s.kind === 'work')!.pace} unit={unit} onChange={(next) => void updateSettings({ interval: next })} />}
          {!rest && <Segments plan={plan} />}
          {theme?.tip && <T w="heavy">{theme.tip}</T>}
          <Reasons plan={plan} />
          {rest && <Button kind="white" title={tr('그래도 가볍게 뛸래', "I'll go for an easy one anyway")} onPress={() => setForce('recovery')} style={{ marginTop: 14 }} />}
        </View>
      </ScrollView>
      {!rest && <StartBar title={busy ? tr('링크 여는 중…', "Opening link…") : tr(`${theme ? `${theme.name} ` : ''}시작`, `Start${theme ? ` ${theme.name}` : ''}`)} disabled={busy} onPress={() => start(plan)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 14 },
  wrap: { paddingHorizontal: 20, paddingTop: 6, gap: 14 },
});
