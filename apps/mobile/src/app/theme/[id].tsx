import { createPaceEngine, formatPace, INTERVAL, runTheme, SESSION_LABEL, type SessionType } from '@mirun/pace-engine';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IntervalSetupCard } from '@/components/interval-setup';
import { planSize, Reasons, Segments, StartBar } from '@/components/plan-view';
import { Button, Card, Muted, T, Tag } from '@/components/ui';
import { useStart } from '@/lib/start-run';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** AI 추천에서 하나를 골랐을 때: 워밍업부터 쿨다운까지 보여 주고 시작한다. id가 today면 오늘의 추천 */
export default function ThemeScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings: { profile, interval }, records } = useApp();
  const { open, busy, start } = useStart();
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
      <Stack.Screen options={{ title: theme?.name ?? '오늘의 추천' }} />
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={{ gap: 6 }}>
          {theme ? <T size={44} style={{ lineHeight: 56 }}>{theme.emoji}</T> : <Tag>{SESSION_LABEL[plan.type]}</Tag>}
          <T w="heavy" size={32} style={{ letterSpacing: -0.8 }}>{rest ? '오늘은 쉬는 날' : planSize(plan, unit)}</T>
          <Muted>{rest ? '몸이 회복할 시간을 주는 것도 훈련이에요.' : theme ? theme.about : `편한 페이스 ${formatPace(plan.fitness.easyPace, unit)}/${unit} 기준`}</Muted>
        </View>
        {rest && <Button title="그래도 가볍게 뛸래" onPress={() => setForce('recovery')} />}
        {theme?.tip && <Card><T size={15}>{theme.tip}</T></Card>}
        {id === 'interval' && <IntervalSetupCard setup={setup} pace={plan.segments.find((s) => s.kind === 'work')!.pace} unit={unit} onChange={(next) => void updateSettings({ interval: next })} />}
        {!rest && <Segments plan={plan} />}
        <Reasons plan={plan} />
      </ScrollView>
      {!rest && <StartBar title={busy ? '링크 여는 중…' : `${open ? '😈 방해받으며 ' : ''}${theme ? `${theme.name} ` : ''}시작`} disabled={busy} onPress={() => start(plan)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ wrap: { padding: 18, gap: 14, paddingBottom: 24 } });
