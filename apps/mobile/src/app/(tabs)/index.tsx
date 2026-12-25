import {
  CHASE_RULES, CHASE_TITLE, createPaceEngine, formatDistance, formatDuration, FREE_PACE, RUN_THEMES, SESSION_LABEL,
  type ExVoice, type RunTheme,
} from '@mirun/pace-engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ask } from '@/components/ask';
import { FreeRun } from '@/components/free-run';
import { hasIcon, Icon } from '@/components/icon';
import { Face, Fade, Pose, Runner, Scene } from '@/components/night';
import { StartBar } from '@/components/plan-view';
import { Button, Card, Muted, Num, Segmented, T } from '@/components/ui';
import { friendEnabled } from '@/lib/friend';
import { clearSession, restoreSession } from '@/lib/session';
import { useStart } from '@/lib/start-run';
import type { RunMode } from '@/lib/storage';
import { dropUnfinished, liveSummary, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function Today() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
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
  const rest = mode === 'ai' && today.type === 'rest';

  const free = () => start(engine.free(settings.freeAny ? null : settings.freePace ?? FREE_PACE.start, { now: Date.now() }));
  const run = () => start(engine.chase(who, { now: Date.now(), seed: Math.floor(Math.random() * 1e9) }));
  const chase = () => {
    if (settings.exConfirmed) { run(); return; }
    ask({
      title: '마음 단단히 먹어요', body: '끝까지 비웃고 옛날 일을 들춰요. 칭찬은 없고, 듣기 힘든 말이 있어요. 진짜 힘든 날이면 다른 걸로 뛰어요.', art: { face: who },
      acts: [{ title: '그래도 뛸래', onPress: () => { void updateSettings({ exConfirmed: true }); run(); } }, { title: '취소' }],
    });
  };
  const seeToday = () => router.push({ pathname: '/theme/[id]', params: { id: 'today' } });
  const go = mode === 'free'
    ? { title: settings.freeAny ? '그냥 시작' : '이 페이스로 시작', off: busy || (!valid && !settings.freeAny), press: free }
    : mode === 'ai' ? { title: '오늘의 추천 보기', off: false, press: seeToday } : { title: '도망가기', off: busy, press: chase };

  // 작은 폰에서는 졸라맨부터 줄여서 시작 버튼까지 한 화면에 들어오게 한다
  const figure = Math.round(Math.min(290, Math.max(140, height - insets.top - insets.bottom - 500)));
  const pace = mode === 'ex' ? 210 : mode === 'ai' || settings.freeAny ? 420 : settings.freePace ?? FREE_PACE.start;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View>
          <Scene name="track" />
          <Fade strength={0.98} style={{ top: '45%', bottom: 0 }} />
          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            <T w="heavy" size={21}>미친런닝</T>
            <T size={14} w="semibold">{new Date(now).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</T>
          </View>
          {unfinished && <View style={styles.side}><Unfinished key={unfinished.meta.id} /></View>}
          <View style={{ height: figure + 12 }}>
            {mode === 'ex' && <View style={[styles.chaser, { top: figure * 0.2 }]}><Face name={who} size={Math.round(figure * 0.52)} /></View>}
            {rest
              ? <Pose name="sit" size={figure} style={{ left: (width - figure) / 2 }} />
              : <Runner size={figure} pace={pace} style={{ left: (width - figure) / 2 + (mode === 'ex' ? 56 : 0) }} />}
          </View>
          <View style={styles.main}>
            {mode === 'free' && <FreeRun key={unit} onValid={setValid} />}
            {mode === 'ai' && (rest ? <T w="heavy" size={44} style={{ letterSpacing: -2 }}>오늘은 쉬는 날</T> : (
              <View style={styles.big}>
                <Num size={112}>{formatDistance(today.totalDistanceM, unit, 1)}</Num>
                <Num size={42}>{unit}</Num>
              </View>
            ))}
            {mode === 'ai' && <T w="semibold">{rest ? '몸이 회복할 시간을 주는 것도 훈련이에요' : `오늘의 추천, ${SESSION_LABEL[today.type]} ${Math.round(today.estDurationS / 60)}분쯤`}</T>}
            {mode === 'ex' && (
              <>
                <Num size={112}>{'?\'??"'}</Num>
                <T w="semibold">{CHASE_RULES.minutes}분 동안 페이스가 갑자기 바뀌어요</T>
              </>
            )}
          </View>
        </View>

        <View style={styles.wrap}>
          <Segmented<RunMode>
            value={mode}
            onChange={(runMode) => void updateSettings({ runMode })}
            options={[{ value: 'free', label: '그냥 뛰기' }, { value: 'ai', label: 'AI 추천' }, { value: 'ex', label: CHASE_TITLE[who] }]}
          />
          {friendEnabled() && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <T w="heavy" size={17}>{open ? '방해받으며 뛰기' : '혼자 뛰기'}</T>
                <Muted>{open ? '링크를 받은 사람이 30초씩 페이스를 바꿔요' : '켜면 남이 내 페이스를 바꿀 수 있어요'}</Muted>
              </View>
              <Switch accessibilityLabel="방해받으며 뛰기" value={open} onValueChange={(friendLive) => void updateSettings({ friendLive })} trackColor={{ true: c.acc }} />
            </View>
          )}
          {mode === 'ex' && <Ex who={who} tired={engine.load(now).readiness < 45} />}
          {mode === 'ai' && <Themes />}
        </View>
      </ScrollView>
      <StartBar
        title={busy ? '링크 여는 중…' : go.title}
        disabled={go.off}
        onPress={go.press}
        side={open ? <Button kind="white" title="링크" label="링크 미리 보내기" disabled={busy} onPress={() => void withLink(() => router.push('/invite'))} icon={<Icon name="share" size={20} color="#000000" />} /> : undefined}
      />
    </View>
  );
}

/** 전 애인 뛰어옴: 뭐가 나올지 미리 안 보여 준다 */
function Ex({ who, tired }: { who: ExVoice; tired: boolean }) {
  return (
    <>
      <Segmented<ExVoice> value={who} onChange={(exWho) => void updateSettings({ exWho })} options={[{ value: 'exf', label: '전여친' }, { value: 'exm', label: '전남친' }]} />
      <Muted>{tired ? '몸이 지쳐 있어서 오늘은 3분을 빼고 살살 쫓아와요.' : '3분이랑 4분은 못 맞춰도 돼요. 그냥 도망가요. 어지럽거나 가슴이 아프면 바로 멈추세요.'}</Muted>
    </>
  );
}

function Themes() {
  return (
    <View>
      <T w="heavy" size={19} style={{ marginTop: 6 }}>아니면 오늘 기분대로 골라요</T>
      <Muted style={{ marginBottom: 8 }}>페이스와 거리는 내 기록에 맞춰요.</Muted>
      {RUN_THEMES.map((t) => <ThemeRow key={t.id} {...t} onPress={() => router.push({ pathname: '/theme/[id]', params: { id: t.id } })} />)}
    </View>
  );
}

function ThemeRow({ id, name, about, onPress }: Pick<RunTheme, 'id' | 'name' | 'about'> & { onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.theme, { borderTopColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={hasIcon(id) ? id : 'today'} size={30} color={c.acc} width={2} />
      <View style={{ flex: 1 }}>
        <T w="heavy" size={18}>{name}</T>
        <Muted>{about}</Muted>
      </View>
      <Icon name="next" size={20} color={c.mute} />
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
  const what = `${formatDistance(distanceM, unit)}${unit}, ${formatDuration(elapsedS)}`;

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
  const drop = () => ask({
    title: '이 러닝을 버릴까요?', body: `${what} 기록이 사라지고 되돌릴 수 없어요.`, art: { pose: 'lie' },
    acts: [{ title: '안 버릴래', kind: 'white' }, { title: '버리기', onPress: () => void dropUnfinished() }],
  });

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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 20, paddingBottom: 6 },
  side: { paddingHorizontal: 20, paddingBottom: 8 },
  chaser: { position: 'absolute', left: -20 },
  main: { minHeight: 146, paddingHorizontal: 20, paddingBottom: 12, alignItems: 'center', justifyContent: 'flex-end' },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  wrap: { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  theme: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, borderTopWidth: StyleSheet.hairlineWidth },
});
