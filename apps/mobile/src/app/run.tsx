import { formatDuration, formatPace, friendPace, hillPace, segmentTitle, type Effort, type RunReport, formatDistance, perUnit } from '@mirun/pace-engine';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, BackHandler, Linking, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PauseScreen } from '@/components/pause-screen';
import { PaceScoreCard } from '@/components/pace-score';
import { RouteMap } from '@/components/route-map';
import { Button, Card, Muted, Num, T } from '@/components/ui';
import { liveUrl } from '@/lib/friend';
import { readyToOpen } from '@/lib/open-run';
import { clearSession, getSession, type RunSession } from '@/lib/session';
import { getApp, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function RunScreen() {
  const session = getSession();
  if (!session) return <Redirect href="/" />;
  return <Live session={session} />;
}

const EFFORTS: { v: Effort; label: string }[] = [
  { v: 1, label: '😌 아주 쉬움' },
  { v: 2, label: '🙂 쉬움' },
  { v: 3, label: '😤 적당히 힘듦' },
  { v: 4, label: '🥵 힘듦' },
  { v: 5, label: '💀 한계' },
];

function Live({ session }: { session: RunSession }) {
  useKeepAwake();
  const c = usePalette();
  const { settings: { profile: { unit = 'km' } } } = useApp();
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [opening, setOpening] = useState(false);
  const [ending, setEnding] = useState(false);
  const [result, setResult] = useState<{ report: RunReport; id: string } | null | 'short'>(null);

  useEffect(() => { void session.start(); }, [session]);
  // 안드로이드 뒤로 가기로 달리는 화면이 닫혀 버리지 않게
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const close = async (goTo?: string) => {
    clearSession();
    await refreshRecords();
    await refreshUnfinished();
    router.back();
    if (goTo) router.push(goTo as '/history/[id]' | '/sticker/[id]');
  };

  const finish = async (effort?: Effort) => {
    try {
      const out = await session.finish(effort);
      setResult(out ? { report: out.report, id: out.saved.record.id } : 'short');
    } catch {
      Alert.alert('저장하지 못했어요', '기록은 아직 남아 있어요. 폰 저장 공간을 확인하고 다시 눌러 주세요.', [
        { text: '나중에', style: 'cancel', onPress: () => void close() },
        { text: '다시 저장', onPress: () => void finish(effort) },
      ]);
    }
  };

  const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
  const end = () => { session.pause(); setEnding(true); };

  const discard = () => Alert.alert(
    '정말 버릴까요?',
    `${formatDistance(s.distanceM, unit)}${unit} · ${formatDuration(s.elapsedS)} 기록이 사라지고 되돌릴 수 없어요.`,
    [
      { text: '취소', style: 'cancel' },
      { text: '버리기', style: 'destructive', onPress: () => { session.discard(); void close(); } },
    ],
  );

  if (result) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: c.bg }]}>
        <ScrollView contentContainerStyle={styles.pad}>
          {result === 'short' ? (
            <>
              <T w="heavy" size={28}>너무 짧아서 저장 안 했어요</T>
              <Muted>50m 넘게 뛰면 기록돼요.</Muted>
              <Button kind="go" title="닫기" onPress={() => void close()} />
            </>
          ) : (
            <>
              <T w="heavy" size={28}>수고했어요</T>
              <View style={styles.row}>
                <Stat label="거리" value={formatDistance(s.distanceM, unit)} unit={unit} />
                <Stat label="시간" value={formatDuration(s.elapsedS)} />
              </View>
              {result.report.score ? <PaceScoreCard score={result.report.score} /> : <Muted>{s.live.segment.anyPace ? '페이스를 안 정하고 뛰어서 점수는 없어요.' : '페이스 점수는 3분 넘게 뛰어야 나와요.'}</Muted>}
              <Card style={{ gap: 6 }}>
                {result.report.highlights.map((h, i) => <T key={i}>· {h}</T>)}
              </Card>
              <Button kind="go" title="인스타 스티커 만들기" onPress={() => void close(`/sticker/${result.id}`)} />
              <Button title="기록 보기" onPress={() => void close(`/history/${result.id}`)} />
              <Button title="닫기" onPress={() => void close()} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (s.status === 'ready' || s.status === 'locating' || s.status === 'countdown') {
    // 되살린 러닝은 여기서 그만둬도 저장해 둔 기록이 남는다
    const cancel = () => { if (s.restored) session.leave(); else session.discard(); void close(); };
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: c.bg }]}>
        {s.countdown !== null ? (
          <View style={styles.center}>
            <Num size={220} color={c.acc}>{s.countdown}</Num>
            <Muted>{s.restored ? '이어서 출발!' : '곧 출발!'}</Muted>
          </View>
        ) : (
          <View style={styles.center}>
            <T w="heavy" size={28} style={{ textAlign: 'center' }}>{s.error ? '출발을 못 했어요' : 'GPS 잡는 중'}</T>
            <Muted style={{ textAlign: 'center' }}>
              {s.error ?? (s.here?.acc != null ? `지금 오차 ±${Math.round(s.here.acc)}m. 35m 안으로 들어오면 바로 출발해요.` : '하늘이 보이는 곳이면 더 빨라요. 시간은 아직 안 가요.')}
            </Muted>
          </View>
        )}
        <View style={styles.pad}>
          {s.error && <Button kind="go" title="다시 시도" onPress={() => void session.start()} />}
          {s.error && <Button title="설정 열기" onPress={() => void Linking.openSettings()} />}
          {s.status === 'locating' && <Button title="기다리지 않고 출발" onPress={() => session.skipLocating()} />}
          <Button title="취소" onPress={cancel} />
        </View>
      </SafeAreaView>
    );
  }

  if (ending) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <T w="heavy" size={28}>오늘 얼마나 힘들었어요?</T>
          <Muted>다음 플랜이 여기에 맞춰져요.</Muted>
          {EFFORTS.map((e) => <Button key={e.v} title={e.label} onPress={() => void finish(e.v)} />)}
          <Button title="모르겠어요 (AI가 추정)" onPress={() => void finish()} />
          <View style={styles.row}>
            <Button style={{ flex: 1 }} title="계속 뛸래" onPress={() => { setEnding(false); session.resume(); }} />
            <Button style={{ flex: 1 }} kind="danger" title="저장 안 하고 버리기" onPress={discard} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const seg = s.live.segment;
  const lastPick = s.crew?.last && friendPace(s.crew.last.move);
  const cue = s.lastCue;
  const warn = cue?.type === 'too_fast' || cue?.type === 'too_slow' || cue?.type === 'hr_high' || cue?.type === 'friend';

  const shareLink = async (code: string) => {
    await Share.share({ message: `나 지금 뛰는 중. 내 페이스 네가 바꿔 봐 😈 앱 없이 바로 돼\n${liveUrl(code)}` }).catch(() => undefined);
  };
  const linkPressed = async () => {
    const code = getApp().settings.friendId?.code;
    if (s.crew && code) {
      Alert.alert('링크가 열려 있어요', '링크로 들어온 누구나 페이스를 바꿀 수 있고, 지금 뛰는 동네 이름을 볼 수 있어요.', [
        { text: '링크 보내기', onPress: () => void shareLink(code) },
        { text: '이번 러닝은 닫기', style: 'destructive', onPress: () => session.closeLink() },
        { text: '취소', style: 'cancel' },
      ]);
      return;
    }
    if (opening) return;
    setOpening(true);
    try {
      const id = await readyToOpen();
      session.openLink(id);
      await shareLink(id.code);
    } catch (e) {
      Alert.alert('링크를 못 열었어요', e instanceof Error ? e.message : String(e));
    } finally { setOpening(false); }
  };
  const { currentPace: pace, paceBand: band, grade } = s.live;
  const free = session.plan.mode === 'free'; // 끝이 없어서 진행 막대도 없다
  /** 인터벌의 쉬는 시간이면 남은 초 */
  const restS = seg.kind === 'jog' && seg.durationS !== undefined ? Math.ceil(seg.durationS * (1 - s.live.segmentProgress)) : null;
  const off = !seg.anyPace && seg.kind !== 'jog' && pace != null && !s.paceSettling && (pace < band.fast - seg.tolerance || pace > band.slow + seg.tolerance);
  const pct = Math.round(Math.abs(grade) * 100);
  const hill = pct >= 2 ? (grade > 0 ? 'up' : 'down') : null;

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <View style={styles.map}>
        <RouteMap track={s.track} live here={s.here} style={styles.fill} />
        {/* 아래 버튼이 화면 밖으로 밀리지 않게 지도 위에 띄운다 */}
        {s.crew?.last && (
          <View style={[styles.crew, { backgroundColor: c.bg }]}>
            <T w="bold" size={15} style={{ flex: 1 }} numberOfLines={1}>{lastPick ? `${lastPick.emoji} ${lastPick.name} · ` : ''}{s.crew.last.name}</T>
            <Pressable accessibilityRole="button" onPress={() => session.blockLast()} style={[styles.small, { backgroundColor: c.card }]}>
              <T w="bold" size={14}>이 사람 막기</T>
            </Pressable>
          </View>
        )}
      </View>
      <SafeAreaView edges={['bottom']} style={styles.panel}>
        <View style={styles.segHead}>
          <T w="bold" size={17} numberOfLines={1} style={{ flex: 1 }}>
            {`${segmentTitle(seg).emoji} ${segmentTitle(seg).name}`.trim()}
          </T>
          <Muted>{restS !== null ? '걸어도, 서 있어도 돼요' : seg.anyPace ? '목표 없음' : <>목표 {formatPace(hill === 'up' ? hillPace(band) : s.live.targetPace, unit)} ±{Math.round(perUnit(seg.tolerance, unit))}초</>}</Muted>
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: !s.muted }}
          onPress={() => { session.setMuted(!s.muted); void updateSettings({ muted: !s.muted }); }}
          style={[styles.chip, { borderColor: c.acc, alignSelf: 'flex-end' }]}>
          <T w="bold" size={13} color={c.acc}>{s.muted ? '🔇 코치 소리 꺼짐' : '🔊 코치 소리 켜짐'}</T>
        </Pressable>
        {hill && (
          <T w="bold" size={14} color={c.sup}>
            {seg.anyPace ? (hill === 'up' ? `↗ 오르막 ${pct}%` : `↘ 내리막 ${pct}%`) : hill === 'up' ? `↗ 오르막 ${pct}% · 평지 목표 ${formatPace(s.live.targetPace, unit)}에서 늦췄어요` : `↘ 내리막 ${pct}% · 조금 빨라져도 괜찮아요`}
          </T>
        )}
        {(s.beat || s.friendAvailable) && (
          <View style={styles.row}>
            {s.beat && <Muted size={13}>🥁 {s.beat.bpm} BPM · 발을 비트에 맞춰요</Muted>}
            <View style={{ flex: 1 }} />
            {s.friendAvailable && (
              <Pressable accessibilityRole="button" onPress={() => void linkPressed()} style={[styles.chip, { borderColor: c.acc }]}>
                <T w="bold" size={13} color={c.acc}>
                  {!s.crew ? (opening ? '여는 중…' : '😈 링크 다시 열기') : s.crew.online ? `😈 ${s.crew.watching}명 보는 중 · 링크` : '😈 링크 연결 중'}
                </T>
              </Pressable>
            )}
          </View>
        )}
        {!free && (
          <View style={[styles.bar, { backgroundColor: c.card }]}>
            <View style={{ width: `${Math.round(s.live.segmentProgress * 100)}%`, backgroundColor: c.acc, borderRadius: 99 }} />
          </View>
        )}

        <View>
          <Muted>{restS !== null ? '다시 뛰기까지' : '지금 페이스'}</Muted>
          <Num size={96} color={off ? c.acc : c.ink}>{restS !== null ? formatDuration(restS) : formatPace(s.live.currentPace ?? NaN, unit)}</Num>
        </View>
        <View style={styles.row}>
          <Stat label="거리" value={formatDistance(s.distanceM, unit)} unit={unit} />
          <Stat label="시간" value={formatDuration(s.elapsedS)} />
          <Stat label="평균" value={formatPace(s.live.avgPace ?? NaN, unit)} />
        </View>

        <View style={[styles.cue, { backgroundColor: warn ? c.acc : c.ink }]}>
          <T w="bold" size={18} color={warn ? c.onAcc : c.bg}>
            {cue?.text ?? '출발!'}
          </T>
        </View>
        {s.gpsWeak && (
          <Muted>
            {s.here ? `GPS가 약해요${s.here.acc != null ? ` (오차 ±${Math.round(s.here.acc)}m)` : ''}. 실내에선 대략적인 위치만 보여요. 거리는 하늘이 보이는 곳에서 다시 재기 시작해요.` : 'GPS 잡는 중이에요. 하늘이 보이는 곳으로 가 주세요.'}
          </Muted>
        )}
        {s.trackingMode === 'foreground' && <Muted>이 기기에선 화면이 켜져 있어야 기록돼요.</Muted>}
        {s.planDone && <T w="bold" color={c.acc}>오늘 플랜 끝! 더 뛰어도 되고, 끝내도 돼요.</T>}

        <View style={styles.row}>
          <Button style={styles.pause} title="⏸ 멈추기" disabled={s.status !== 'running'} onPress={() => { tap(); session.pause(); }} />
          <Pressable
            accessibilityRole="button"
            onPress={end}
            onLongPress={end}
            style={[styles.stop, { backgroundColor: c.acc }]}>
            <T w="bold" size={16} color={c.onAcc}>끝내기</T>
          </Pressable>
        </View>
      </SafeAreaView>
      {s.status === 'paused' && <PauseScreen s={s} unit={unit} voice={session.voice} onResume={() => { tap(); session.resume(); }} onEnd={end} />}
    </View>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted size={13}>{label}</Muted>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
        <Num size={40}>{value}</Num>
        {unit && <Muted>{unit}</Muted>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { padding: 18, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  map: { height: '34%' },
  panel: { flex: 1, paddingHorizontal: 18, paddingTop: 12, gap: 10 },
  segHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bar: { height: 10, borderRadius: 99, overflow: 'hidden', flexDirection: 'row' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  cue: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, minHeight: 58, justifyContent: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  crew: { position: 'absolute', left: 12, right: 12, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 },
  small: { minHeight: 44, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  pause: { flex: 2, minHeight: 64 },
  stop: { flex: 1, minHeight: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
