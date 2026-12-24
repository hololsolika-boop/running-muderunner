import { formatDuration, formatPace, GEAR_INFO, hillPace, type Effort, type RunReport } from '@mirun/pace-engine';
import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PaceScoreCard } from '@/components/pace-score';
import { RouteMap } from '@/components/route-map';
import { Button, Card, Muted, Num, T } from '@/components/ui';
import { clearSession, getSession, type RunSession } from '@/lib/session';
import { refreshRecords } from '@/lib/store';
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
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [ending, setEnding] = useState(false);
  const [result, setResult] = useState<{ report: RunReport; id: string } | null | 'short'>(null);

  useEffect(() => { void session.start(); }, [session]);

  const close = async (goTo?: string) => {
    clearSession();
    await refreshRecords();
    router.back();
    if (goTo) router.push(goTo as '/history/[id]' | '/sticker/[id]');
  };

  const finish = async (effort?: Effort) => {
    const out = await session.finish(effort);
    setResult(out ? { report: out.report, id: out.saved.record.id } : 'short');
  };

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
                <Stat label="거리" value={`${(s.distanceM / 1000).toFixed(2)}`} unit="km" />
                <Stat label="시간" value={formatDuration(s.elapsedS)} />
              </View>
              {result.report.score ? <PaceScoreCard score={result.report.score} /> : <Muted>페이스 점수는 3분 넘게 뛰어야 나와요.</Muted>}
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
            <Button style={{ flex: 1 }} kind="danger" title="저장 안 하고 버리기" onPress={() => { session.discard(); void close(); }} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const seg = s.live.segment;
  const cue = s.lastCue;
  const warn = cue?.type === 'too_fast' || cue?.type === 'too_slow' || cue?.type === 'hr_high' || cue?.type === 'friend';

  const inviteFriends = async () => {
    const link = session.openFriendRoom();
    if (!link) return;
    await Share.share({ message: `나 지금 뛰는 중. 멧돼지 풀어줄래? 🐗 버튼 누르면 내가 전력질주함 ${link}`, url: link }).catch(() => undefined);
  };
  const toggleCrowd = () => {
    if (!s.crowd) { session.openCrowd(); return; }
    Alert.alert('인스타 링크를 닫을까요?', '들어온 사람에게 러닝이 끝난 걸로 보여요. 다시 열 수 있어요.', [
      { text: '계속 열어 두기', style: 'cancel' },
      { text: '닫기', onPress: () => session.closeCrowd() },
    ]);
  };
  const { currentPace: pace, paceBand: band, grade } = s.live;
  const off = pace != null && (pace < band.fast - seg.tolerance || pace > band.slow + seg.tolerance);
  const pct = Math.round(Math.abs(grade) * 100);
  const hill = pct >= 2 ? (grade > 0 ? 'up' : 'down') : null;

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <RouteMap track={s.track} live here={s.here} style={styles.map} />
      <SafeAreaView edges={['bottom']} style={styles.panel}>
        <View style={styles.segHead}>
          <T w="bold" size={17} numberOfLines={1} style={{ flex: 1 }}>
            {seg.gear ? `${GEAR_INFO[seg.gear].emoji} ${GEAR_INFO[seg.gear].name}` : seg.label}
          </T>
          <Muted>목표 {formatPace(hill === 'up' ? hillPace(band) : s.live.targetPace)} ±{seg.tolerance}초</Muted>
        </View>
        {hill && (
          <T w="bold" size={14} color={c.sup}>
            {hill === 'up' ? `↗ 오르막 ${pct}% · 평지 목표 ${formatPace(s.live.targetPace)}에서 늦췄어요` : `↘ 내리막 ${pct}% · 조금 빨라져도 괜찮아요`}
          </T>
        )}
        {(s.beat || s.friendAvailable) && (
          <View style={styles.row}>
            {s.beat && <Muted size={13}>🥁 {s.beat.bpm} BPM · 발을 비트에 맞춰요</Muted>}
            <View style={{ flex: 1 }} />
            {s.friendAvailable && (
              <Pressable accessibilityRole="button" onPress={() => void inviteFriends()} style={[styles.chip, { borderColor: c.acc }]}>
                <T w="bold" size={13} color={c.acc}>
                  {s.friend ? `🐗 구경꾼 ${s.friend.count}명${s.friend.online ? '' : ' · 연결 중'} · 링크` : '🐗 친구한테 조종 맡기기'}
                </T>
              </Pressable>
            )}
          </View>
        )}
        {s.crowdAvailable && (
          <Pressable accessibilityRole="button" onPress={toggleCrowd} style={[styles.chip, { borderColor: c.acc, alignSelf: 'flex-end', backgroundColor: s.crowd ? c.acc : undefined }]}>
            <T w="bold" size={13} color={s.crowd ? c.onAcc : c.acc}>
              {!s.crowd ? '📣 인스타 링크 열기' : s.crowd.online ? `📣 인스타에서 ${s.crowd.count}명 보는 중` : '📣 인스타 링크 연결 중'}
            </T>
          </Pressable>
        )}
        <View style={[styles.bar, { backgroundColor: c.card }]}>
          <View style={{ width: `${Math.round(s.live.segmentProgress * 100)}%`, backgroundColor: c.acc, borderRadius: 99 }} />
        </View>

        <View>
          <Muted>지금 페이스</Muted>
          <Num size={96} color={off ? c.acc : c.ink}>{formatPace(s.live.currentPace ?? NaN)}</Num>
        </View>
        <View style={styles.row}>
          <Stat label="거리" value={(s.distanceM / 1000).toFixed(2)} unit="km" />
          <Stat label="시간" value={formatDuration(s.elapsedS)} />
          <Stat label="평균" value={formatPace(s.live.avgPace ?? NaN)} />
        </View>

        <View style={[styles.cue, { backgroundColor: warn ? c.acc : c.ink }]}>
          <T w="bold" size={18} color={warn ? c.onAcc : c.bg}>
            {s.error ?? cue?.text ?? 'GPS 잡는 중…'}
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
          {s.status === 'paused' ? (
            <Button style={{ flex: 1 }} kind="sup" title="계속" onPress={() => session.resume()} />
          ) : (
            <Button style={{ flex: 1 }} title="일시정지" disabled={s.status !== 'running'} onPress={() => session.pause()} />
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => { session.pause(); setEnding(true); }}
            onLongPress={() => { session.pause(); setEnding(true); }}
            style={[styles.stop, { backgroundColor: c.acc }]}>
            <T w="bold" size={16} color={c.onAcc}>끝내기</T>
          </Pressable>
        </View>
      </SafeAreaView>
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
  map: { height: '34%' },
  panel: { flex: 1, paddingHorizontal: 18, paddingTop: 12, gap: 10 },
  segHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bar: { height: 10, borderRadius: 99, overflow: 'hidden', flexDirection: 'row' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  cue: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, minHeight: 58, justifyContent: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  stop: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
