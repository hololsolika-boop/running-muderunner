import { createPaceEngine, formatDuration, formatPace, GEAR_INFO, SESSION_LABEL, type Plan, type SessionType, formatDistance, perUnit } from '@mirun/pace-engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Muted, Num, Segmented, T, Tag } from '@/components/ui';
import { friendEnabled } from '@/lib/friend';
import { readyToOpen } from '@/lib/open-run';
import { beginSession, clearSession, restoreSession } from '@/lib/session';
import { dropUnfinished, getApp, liveSummary, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

type Mode = 'ai' | 'chaos';

export default function Today() {
  const c = usePalette();
  const { settings, records, unfinished } = useApp();
  const [picked, setPicked] = useState<Mode>('ai');
  const [busy, setBusy] = useState(false);
  // 페이스를 바꾸는 건 시간으로 끊기는 룰렛에서만 된다
  const open = friendEnabled() && settings.friendLive;
  const mode = open ? 'chaos' : picked;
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

  const go = () => {
    const app = getApp(); // 방금 만든 링크까지 들어간 설정
    beginSession(plan, { ...app.settings, friendLive: open }, app.records);
    router.push('/run');
  };
  /** 링크가 준비된 뒤에 할 일 */
  const withLink = async (then: () => void) => {
    if (busy) return;
    setBusy(true);
    try { await readyToOpen(); then(); } catch (e) {
      Alert.alert('링크를 못 만들었어요', `${e instanceof Error ? e.message : String(e)} 급하면 혼자 뛰기로 시작해요.`);
    } finally { setBusy(false); }
  };

  const start = () => {
    if (unfinished) {
      Alert.alert('못 끝낸 러닝이 있어요', '맨 위에서 이어서 뛸지, 저장할지 먼저 골라 주세요.');
      return;
    }
    if (open) void withLink(go); else go();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.header}>
          <T w="heavy" size={22}>미친런닝</T>
          <Muted>{new Date(now).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</Muted>
        </View>

        {unfinished && <Unfinished key={unfinished.meta.id} />}

        {friendEnabled() && (
          <View style={styles.pair}>
            <Choice on={!open} emoji="🏃" title="혼자 뛰기" about="아무도 못 건드려요" onPress={() => void updateSettings({ friendLive: false })} />
            <Choice on={open} emoji="😈" title="방해받으며 뛰기" about="남이 내 페이스를 바꿔요" onPress={() => void updateSettings({ friendLive: true })} />
          </View>
        )}
        {open ? (
          <Card style={{ gap: 10 }}>
            <Muted>시작하면 내 링크가 열려요. 링크로 들어온 사람은 앱이 없어도 페이스를 바꿀 수 있어요.</Muted>
            <Button style={{ backgroundColor: c.bg }} title="링크 미리 보내기" disabled={busy} onPress={() => void withLink(() => router.push('/invite'))} />
          </Card>
        ) : (
          <Segmented<Mode>
            value={picked}
            onChange={setPicked}
            options={[{ value: 'ai', label: 'AI 추천' }, { value: 'chaos', label: '미친 페이스 룰렛' }]}
          />
        )}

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
                {mode === 'chaos' ? '기어가 랜덤으로 바뀌어요. 페이스는 누구한테나 똑같아요.' : `편한 페이스 ${formatPace(plan.fitness.easyPace, settings.profile.unit)}/${settings.profile.unit ?? 'km'} 기준`}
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

        {plan.type !== 'rest' && <Button kind="go" title={!friendEnabled() ? '시작' : open ? (busy ? '링크 여는 중…' : '방해받으며 시작') : '혼자 시작'} disabled={busy} onPress={start} />}
        <Muted size={12} style={{ textAlign: 'center' }}>운동 가이드예요. 의료 조언이 아니에요. 몸이 이상하면 바로 멈추세요.</Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

function Choice({ on, emoji, title, about, onPress }: { on: boolean; emoji: string; title: string; about: string; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.choice, { backgroundColor: on ? c.bg : c.card, borderColor: on ? c.acc : c.card }]}>
      <T size={28}>{emoji}</T>
      <T w="bold" size={17} color={on ? c.ink : c.mute}>{title}</T>
      <Muted size={13}>{about}</Muted>
    </Pressable>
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

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  pair: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, borderWidth: 2.5, borderRadius: 18, padding: 14, gap: 2 },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
