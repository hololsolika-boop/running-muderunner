import { DATE_LOCALE, tr } from '@/lib/lang';
import {
  CHASE_RULES, CHASE_TITLE, createPaceEngine, formatDistance, formatDuration, FREE_PACE, RUN_THEMES, SESSION_LABEL,
  type ExVoice, type RunTheme,
} from '@mirun/pace-engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ask } from '@/components/ask';
import { FreeRun } from '@/components/free-run';
import { hasIcon, Icon } from '@/components/icon';
import { Face, Fade, Pose, Runner, Scene } from '@/components/night';
import { SwitchRow } from '@/components/parts';
import { StartBar } from '@/components/plan-view';
import { Button, Card, Muted, Num, Segmented, T } from '@/components/ui';
import { friendEnabled } from '@/lib/friend';
import { clearSession, getSession, restoreSession } from '@/lib/session';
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
  useFocusEffect(useCallback(() => {
    if (getSession()?.active) router.push('/run'); // 링크를 누르다 달리는 화면을 벗어났으면 되돌아간다
    setNow(Date.now());
  }, []));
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
      title: tr('마음 단단히 먹어요', "Brace yourself"), body: tr('끝까지 비웃고 옛날 일을 들춰요. 칭찬은 없고, 듣기 힘든 말이 있어요. 진짜 힘든 날이면 다른 걸로 뛰어요.', "They mock you the whole way and bring up the past. No compliments, and some of it stings. If today is a truly rough day, pick another mode."), art: { face: who },
      acts: [{ title: tr('그래도 뛸래', "Run anyway"), onPress: () => { void updateSettings({ exConfirmed: true }); run(); } }, { title: tr('취소', "Cancel") }],
    });
  };
  const seeToday = () => router.push({ pathname: '/theme/[id]', params: { id: 'today' } });
  const go = mode === 'free'
    ? { title: settings.freeAny ? tr('그냥 시작', "Just start") : tr('이 페이스로 시작', "Start at this pace"), off: busy || (!valid && !settings.freeAny), press: free }
    : mode === 'ai' ? { title: tr('오늘의 추천 보기', "See today's pick"), off: false, press: seeToday } : { title: tr('도망가기', "Run for it"), off: busy, press: chase };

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
            <T w="heavy" size={21}>{tr('미친런닝', "MIRUN")}</T>
            <T size={14} w="semibold">{new Date(now).toLocaleDateString(DATE_LOCALE, { month: 'long', day: 'numeric', weekday: 'short' })}</T>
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
            {mode === 'ai' && (rest ? <T w="heavy" size={44} style={{ letterSpacing: -2 }}>{tr('오늘은 쉬는 날', "Rest day")}</T> : (
              <View style={styles.big}>
                <Num size={112}>{formatDistance(today.totalDistanceM, unit, 1)}</Num>
                <Num size={42}>{unit}</Num>
              </View>
            ))}
            {mode === 'ai' && <T w="semibold">{rest ? tr('몸이 회복할 시간을 주는 것도 훈련이에요', "Letting your body recover is training too") : tr(`오늘의 추천, ${SESSION_LABEL[today.type]} ${Math.round(today.estDurationS / 60)}분쯤`, `Today's pick: ${SESSION_LABEL[today.type]}, about ${Math.round(today.estDurationS / 60)} min`)}</T>}
            {mode === 'ex' && (
              <>
                <Num size={112}>{'?\'??"'}</Num>
                <T w="semibold">{tr(`${CHASE_RULES.minutes}분 동안 페이스가 갑자기 바뀌어요`, `${CHASE_RULES.minutes} minutes of pace changes you won't see coming`)}</T>
              </>
            )}
          </View>
        </View>

        <View style={styles.wrap}>
          <Segmented<RunMode>
            value={mode}
            onChange={(runMode) => void updateSettings({ runMode })}
            options={[{ value: 'free', label: tr('그냥 뛰기', "Just Run") }, { value: 'ai', label: tr('AI 추천', "AI Pick") }, { value: 'ex', label: CHASE_TITLE[who] }]}
          />
          {friendEnabled() && (
            <SwitchRow title={tr('페이스 방해받기', "Pace Sabotage")} about={tr('링크를 받은 사람이 30초씩 내 페이스를 바꿔요', "Anyone with your link can change your pace for 30 seconds at a time")} value={open} onChange={(friendLive) => void updateSettings({ friendLive })} />
          )}
          {mode === 'ex' && <Ex who={who} tired={engine.load(now).readiness < 45} />}
          {mode === 'ai' && <Themes />}
        </View>
      </ScrollView>
      <StartBar
        title={busy ? tr('링크 여는 중…', "Opening link…") : go.title}
        disabled={go.off}
        onPress={go.press}
        side={open ? <Button kind="white" title={tr('링크', "Link")} label={tr('링크 미리 보내기', "Send the link ahead of time")} disabled={busy} onPress={() => void withLink(() => router.push('/invite'))} icon={<Icon name="share" size={20} color="#000000" />} /> : undefined}
      />
    </View>
  );
}

/** 전 애인 뛰어옴: 뭐가 나올지 미리 안 보여 준다 */
function Ex({ who, tired }: { who: ExVoice; tired: boolean }) {
  return (
    <>
      <Segmented<ExVoice> value={who} onChange={(exWho) => void updateSettings({ exWho })} options={[{ value: 'exf', label: tr('전여친', "Ex-girlfriend") }, { value: 'exm', label: tr('전남친', "Ex-boyfriend") }]} />
      <Muted>{tired ? tr('몸이 지쳐 있어서 오늘은 3분을 빼고 살살 쫓아와요.', "Your body is worn out, so no 3-minute gear today. They'll go easy on the chase.") : tr('3분이랑 4분은 못 맞춰도 돼요. 그냥 도망가요. 어지럽거나 가슴이 아프면 바로 멈추세요.', "You're not expected to hit the two fastest gears. Just run. If you feel dizzy or your chest hurts, stop right away.")}</Muted>
      <Muted>{tr(`${who === 'exf' ? '전여친' : '전남친'} 목소리는 AI로 만든 음성이에요.`, `Your ${who === 'exf' ? 'ex-girlfriend' : 'ex-boyfriend'}'s voice is AI-generated.`)}</Muted>
    </>
  );
}

function Themes() {
  return (
    <View>
      <T w="heavy" size={19} style={{ marginTop: 6 }}>{tr('아니면 오늘 기분대로 골라요', "Or pick by mood")}</T>
      <Muted style={{ marginBottom: 8 }}>{tr('페이스와 거리는 내 기록에 맞춰요.', "Pace and distance are matched to your past runs.")}</Muted>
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
      Alert.alert(tr('저장하지 못했어요', "Couldn't save"), tr('기록은 그대로 남아 있어요. 폰 저장 공간을 확인하고 다시 눌러 주세요.', "Your run is still here. Check your phone's storage and try again."));
      setBusy(false);
    } finally { clearSession(); }
  };
  const drop = () => ask({
    title: tr('이 러닝을 버릴까요?', "Throw away this run?"), body: tr(`${what} 기록이 사라지고 되돌릴 수 없어요.`, `${what} will be gone for good.`), art: { pose: 'lie' },
    acts: [{ title: tr('안 버릴래', "Keep it"), kind: 'white' }, { title: tr('버리기', "Throw away"), onPress: () => void dropUnfinished() }],
  });

  return (
    <Card style={{ gap: 10 }}>
      <T w="heavy" size={18}>{tr('아까 뛰던 거 이어갈래요?', "Pick up where you left off?")}</T>
      <Muted>{tr(`앱이 꺼졌지만 ${what}까지 남아 있어요. 꺼져 있던 시간은 안 세요.`, `The app closed, but we saved you up to ${what}. The time it was closed doesn't count.`)}</Muted>
      <Button kind="go" title={tr('이어서 뛰기', "Keep running")} disabled={busy} onPress={() => { if (getSession()) return; restoreSession(unfinished, settings, records); router.push('/run'); }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button style={{ flex: 1 }} title={tr('여기까지 저장', "Save as is")} disabled={busy} onPress={() => void save()} />
        <Button style={{ flex: 1 }} title={tr('버리기', "Throw away")} disabled={busy} onPress={drop} />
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
  theme: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, borderTopWidth: StyleSheet.hairlineWidth },
});
