import {
  CHASE_RULES, CHASE_TITLE, createPaceEngine, formatDistance, formatDuration, formatPace, FREE_PACE, GEAR_INFO, GEAR_ORDER, RUN_THEMES, SESSION_LABEL,
  type ExVoice, type RunTheme, type Unit,
} from '@mirun/pace-engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FreeRun } from '@/components/free-run';
import { planSize, StartBar } from '@/components/plan-view';
import { Button, Card, Muted, Segmented, T } from '@/components/ui';
import { friendEnabled } from '@/lib/friend';
import { clearSession, restoreSession } from '@/lib/session';
import { useStart } from '@/lib/start-run';
import type { RunMode } from '@/lib/storage';
import { dropUnfinished, liveSummary, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function Today() {
  const c = usePalette();
  const { settings, records, unfinished } = useApp();
  const { open, busy, withLink, start } = useStart();
  // 플랜 기준 시각: 화면에 돌아올 때마다 새로
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));
  const [valid, setValid] = useState(true);
  const mode = settings.runMode ?? 'free';
  const who = settings.exWho ?? 'exf';
  const unit = settings.profile.unit ?? 'km';
  const engine = useMemo(() => createPaceEngine(settings.profile, records), [settings.profile, records]);
  const today = useMemo(() => engine.plan({ now, weekday: new Date(now).getDay() }), [engine, now]);

  const free = () => start(engine.free(settings.freeAny ? null : settings.freePace ?? FREE_PACE.start, { now: Date.now() }));
  const run = () => start(engine.chase(who, { now: Date.now(), seed: Math.floor(Math.random() * 1e9) }));
  const chase = () => {
    if (settings.exConfirmed) { run(); return; }
    Alert.alert('마음 단단히 먹어요', '끝까지 비웃고 옛날 일을 들춰요. 칭찬은 없고, 듣기 힘든 말이 있어요. 진짜 힘든 날이면 다른 걸로 뛰어요.', [
      { text: '취소', style: 'cancel' },
      { text: '그래도 뛸래', onPress: () => { void updateSettings({ exConfirmed: true }); run(); } },
    ]);
  };
  const title = (text: string) => (busy ? '링크 여는 중…' : open ? `😈 방해받으며 ${text}` : text);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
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
        {open && (
          <Card style={{ gap: 10 }}>
            <Muted>시작하면 내 링크가 열려요. 누가 바꾸면 30초 동안 그 페이스로 뛰고, 끝나면 하던 걸로 돌아와요.</Muted>
            <Button style={{ backgroundColor: c.bg }} title="링크 미리 보내기" disabled={busy} onPress={() => void withLink(() => router.push('/invite'))} />
          </Card>
        )}
        <Segmented<RunMode>
          value={mode}
          onChange={(runMode) => void updateSettings({ runMode })}
          options={[{ value: 'free', label: '그냥 뛰기' }, { value: 'ai', label: 'AI 추천' }, { value: 'ex', label: CHASE_TITLE[who] }]}
        />
        {mode === 'free' && <FreeRun key={unit} onValid={setValid} />}
        {mode === 'ai' && (
          <>
            <ThemeCard wide emoji="✨" name="오늘의 추천" about={today.type === 'rest' ? '오늘은 쉬는 날이에요' : `${SESSION_LABEL[today.type]} · ${planSize(today, unit)}`} onPress={() => router.push({ pathname: '/theme/[id]', params: { id: 'today' } })} />
            <Muted>아니면 오늘 기분대로 골라요. 페이스와 거리는 내 기록에 맞춰요.</Muted>
            <View style={styles.grid}>
              {RUN_THEMES.map((t) => <ThemeCard key={t.id} {...t} onPress={() => router.push({ pathname: '/theme/[id]', params: { id: t.id } })} />)}
            </View>
          </>
        )}
        {mode === 'ex' && <Ex who={who} unit={unit} tired={engine.load(now).readiness < 45} />}
      </ScrollView>
      {mode === 'free' && <StartBar title={title(settings.freeAny ? '그냥 시작' : '이 페이스로 시작')} disabled={busy || (!valid && !settings.freeAny)} onPress={free} />}
      {mode === 'ex' && <StartBar title={title('도망가기')} disabled={busy} onPress={chase} />}
    </SafeAreaView>
  );
}

/** 전 애인 뛰어옴: 뭐가 나올지 미리 안 보여 준다 */
function Ex({ who, tired, unit }: { who: ExVoice; tired: boolean; unit: Unit }) {
  const c = usePalette();
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T w="heavy" size={24}>{who === 'exf' ? '전여친' : '전남친'}이 뒤에서 뛰어와요</T>
        <Muted>{CHASE_RULES.minutes}분 동안 2분쯤마다 페이스가 확 바뀌어요. 다음에 뭐가 나올지, 언제 바뀔지는 안 알려 줘요.</Muted>
      </View>
      <View style={styles.gears}>
        {[...GEAR_ORDER].reverse().map((g) => (
          <View key={g} style={[styles.gear, { backgroundColor: c.bg }]}>
            <T size={22}>{GEAR_INFO[g].emoji}</T>
            <Muted size={13}>{unit === 'mi' ? formatPace(GEAR_INFO[g].pace, unit) : `${GEAR_INFO[g].pace / 60}분`}</Muted>
          </View>
        ))}
      </View>
      <Muted size={13}>{tired ? '몸이 지쳐 있어서 오늘은 3분을 빼고 살살 쫓아와요.' : '3분이랑 4분은 못 맞춰도 돼요. 그냥 도망가요. 어지럽거나 가슴이 아프면 바로 멈추세요.'}</Muted>
      <Segmented<ExVoice> value={who} onChange={(exWho) => void updateSettings({ exWho })} options={[{ value: 'exf', label: '전여친' }, { value: 'exm', label: '전남친' }]} />
    </Card>
  );
}

function ThemeCard({ emoji, name, about, wide, onPress }: Pick<RunTheme, 'emoji' | 'name' | 'about'> & { wide?: boolean; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [wide ? styles.wide : styles.theme, { backgroundColor: c.card, opacity: pressed ? 0.7 : 1 }]}>
      <T size={wide ? 32 : 28}>{emoji}</T>
      <View style={wide ? { flex: 1 } : undefined}>
        <T w="bold" size={17}>{name}</T>
        <Muted size={13}>{about}</Muted>
      </View>
      {wide && <T w="bold" size={20} color={c.mute}>›</T>}
    </Pressable>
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
  wrap: { padding: 18, gap: 14, paddingBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  pair: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, borderWidth: 2.5, borderRadius: 18, padding: 14, gap: 2 },
  gears: { flexDirection: 'row', gap: 6 },
  gear: { flex: 1, alignItems: 'center', borderRadius: 12, paddingVertical: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  theme: { flexGrow: 1, flexBasis: '45%', borderRadius: 18, padding: 14, gap: 4 },
  wide: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 16 },
});
