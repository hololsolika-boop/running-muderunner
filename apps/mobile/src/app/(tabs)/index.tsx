import { createPaceEngine, formatDuration, formatPace, GEAR_INFO, SESSION_LABEL, type Goal, type Level, type Plan, type SessionType, formatDistance, perUnit } from '@mirun/pace-engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Muted, Num, Segmented, T, Tag } from '@/components/ui';
import { beginSession, clearSession, restoreSession } from '@/lib/session';
import { dropUnfinished, liveSummary, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

type Mode = 'ai' | 'chaos';

export default function Today() {
  const c = usePalette();
  const { settings, records, unfinished } = useApp();
  const [mode, setMode] = useState<Mode>('ai');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [force, setForce] = useState<SessionType | undefined>();
  // 플랜 기준 시각: 화면에 돌아올 때마다 새로
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));

  const plan: Plan = useMemo(() => {
    const engine = createPaceEngine(settings.profile, records);
    const weekday = new Date(now).getDay();
    return mode === 'chaos'
      ? engine.chaos({ now, weekday, seed })
      : engine.plan({ now, weekday, forceType: force });
  }, [settings.profile, records, mode, seed, force, now]);

  const start = () => {
    if (unfinished) {
      Alert.alert('못 끝낸 러닝이 있어요', '맨 위에서 이어서 뛸지, 저장할지 먼저 골라 주세요.');
      return;
    }
    beginSession(plan, settings, records);
    router.push('/run');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.header}>
          <T w="heavy" size={22}>미친런닝</T>
          <Muted>{new Date(now).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</Muted>
        </View>

        {unfinished && <Unfinished key={unfinished.meta.id} />}
        {!settings.onboarded && <Onboarding />}

        <Segmented<Mode>
          value={mode}
          onChange={setMode}
          options={[{ value: 'ai', label: 'AI 추천' }, { value: 'chaos', label: '미친 페이스 룰렛' }]}
        />

        <View style={{ gap: 6, marginTop: 8 }}>
          <Tag alt={mode === 'chaos'}>{mode === 'chaos' ? '룰렛' : SESSION_LABEL[plan.type]}</Tag>
          {plan.type === 'rest' ? (
            <>
              <T w="heavy" size={32}>오늘은 쉬는 날</T>
              <Muted>몸이 회복할 시간을 주는 것도 훈련이에요.</Muted>
              <Button title="그래도 가볍게 뛸래" onPress={() => setForce('recovery')} />
            </>
          ) : (
            <>
              <T w="heavy" size={32} style={{ letterSpacing: -0.8 }}>
                {formatDistance(plan.totalDistanceM, settings.profile.unit, 1)}{settings.profile.unit ?? 'km'} · 약 {Math.round(plan.estDurationS / 60)}분
              </T>
              <Muted>
                {mode === 'chaos' ? '기어가 랜덤으로 바뀌어요. 다 버티면 다음엔 더 세져요.' : `편한 페이스 ${formatPace(plan.fitness.easyPace, settings.profile.unit)}/${settings.profile.unit ?? 'km'} 기준`}
              </Muted>
            </>
          )}
        </View>

        {plan.type !== 'rest' && (
          <View>
            {plan.segments.map((s, i) => (
              <View key={i} style={[styles.seg, { borderTopColor: c.line }]}>
                <View style={{ flex: 1 }}>
                  <T w="bold">{s.gear ? `${GEAR_INFO[s.gear].emoji} ${GEAR_INFO[s.gear].name}` : s.label}</T>
                  <Muted>{s.durationS ? formatDuration(s.durationS) : `${formatDistance(s.distanceM, settings.profile.unit)}${settings.profile.unit ?? 'km'}`} · ±{Math.round(perUnit(s.tolerance, settings.profile.unit))}초</Muted>
                </View>
                <Num size={26}>{formatPace(s.pace, settings.profile.unit)}</Num>
              </View>
            ))}
          </View>
        )}

        {mode === 'chaos' && <Button title="🎲 다시 돌리기" onPress={() => setSeed(Math.floor(Math.random() * 1e9))} />}

        <Card>
          <T w="bold" size={15}>왜 이 페이스예요?</T>
          {plan.reasons.map((r, i) => (
            <T key={i} size={15} style={{ marginTop: 6 }}>· {r.text}</T>
          ))}
        </Card>

        {plan.type !== 'rest' && <Button kind="go" title="시작" onPress={start} />}
        <Muted size={12} style={{ textAlign: 'center' }}>운동 가이드예요. 의료 조언이 아니에요. 몸이 이상하면 바로 멈추세요.</Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

/** 앱이 꺼져서 못 끝낸 러닝: 이어서 뛰기 / 여기까지 저장 / 버리기 */
function Unfinished() {
  const { settings, records, unfinished } = useApp();
  const [busy, setBusy] = useState(false);
  if (!unfinished) return null;
  const unit = settings.profile.unit ?? 'km';
  const { distanceM, elapsedS } = liveSummary(unfinished);
  const what = `${formatDistance(distanceM, unit)}${unit} · ${formatDuration(elapsedS)}`;

  const save = async () => {
    setBusy(true);
    try {
      const out = await restoreSession(unfinished, settings, records).finish();
      await refreshRecords();
      await refreshUnfinished();
      if (out) router.push(`/history/${out.saved.record.id}`);
    } catch {
      Alert.alert('저장하지 못했어요', '기록은 그대로 남아 있어요. 폰 저장 공간을 확인하고 다시 눌러 주세요.');
      setBusy(false);
    } finally { clearSession(); }
  };
  const drop = () => Alert.alert('이 러닝을 버릴까요?', `${what} 기록이 사라지고 되돌릴 수 없어요.`, [
    { text: '취소', style: 'cancel' },
    { text: '버리기', style: 'destructive', onPress: () => void dropUnfinished() },
  ]);

  return (
    <Card style={{ gap: 10 }}>
      <T w="heavy" size={18}>아까 뛰던 거 이어갈래요?</T>
      <Muted>앱이 꺼졌지만 {what}까지 남아 있어요. 꺼져 있던 시간은 안 세요.</Muted>
      <Button kind="go" title="이어서 뛰기" disabled={busy} onPress={() => { restoreSession(unfinished, settings, records); router.push('/run'); }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button style={{ flex: 1 }} title="여기까지 저장" disabled={busy} onPress={() => void save()} />
        <Button style={{ flex: 1 }} title="버리기" disabled={busy} onPress={drop} />
      </View>
    </Card>
  );
}

function Onboarding() {
  const { settings } = useApp();
  const [level, setLevel] = useState<Level>(settings.profile.level);
  const [goal, setGoal] = useState<Goal>(settings.profile.goal);
  return (
    <Card style={{ gap: 10 }}>
      <T w="heavy" size={18}>처음이에요? 이것만 골라 주세요</T>
      <Muted>기록이 4~5개 쌓이면 AI가 내 몸에 맞춰요.</Muted>
      <Segmented<Level> value={level} onChange={setLevel} options={[{ value: 'beginner', label: '입문' }, { value: 'intermediate', label: '중급' }, { value: 'advanced', label: '상급' }]} />
      <Segmented<Goal> value={goal} onChange={setGoal} options={[{ value: 'health', label: '건강' }, { value: '5k', label: '5K' }, { value: '10k', label: '10K' }, { value: 'half', label: '하프' }]} />
      <Button kind="sup" title="좋아" onPress={() => void updateSettings({ onboarded: true, profile: { ...settings.profile, level, goal } })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
