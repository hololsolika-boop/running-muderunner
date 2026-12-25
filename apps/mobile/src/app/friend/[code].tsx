import { formatDistance, formatPace, formatScore, friendStats, lastRunText, monthMeters, versusText, weekMeters, type FriendStats, type Unit } from '@mirun/pace-engine';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Button, Card, Muted, Num, T } from '@/components/ui';
import { removeFriend } from '@/lib/friend';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { useMeInfo } from '@/lib/use-me-info';

/** 친구 한 명: 지금 뛰는지, 얼마나 뛰었는지, 이번 주 나랑 비교 */
export default function FriendScreen() {
  const c = usePalette();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { settings, records } = useApp();
  const id = settings.friendId;
  const { me, at, error, load } = useMeInfo(id);
  const [busy, setBusy] = useState(false);
  if (!id) return <Redirect href="/friends" />;

  const f = me?.friends.find((x) => x.code === code && x.status === 'ok');
  if (!f) {
    return (
      <View style={[styles.empty, { backgroundColor: c.bg }]}>
        <Muted>{me ? '지금은 친구가 아니에요.' : error ?? '불러오는 중…'}</Muted>
      </View>
    );
  }

  const unit = settings.profile.unit ?? 'km';
  const days = f.since ? Math.floor((at - f.since) / 86_400_000) : null;
  const unfriend = () => Alert.alert(`${f.name} · 친구를 끊을까요?`, '서로 목록에서 사라져요. 링크를 아는 사람은 계속 들어올 수 있어요.', [
    { text: '취소', style: 'cancel' },
    {
      text: '끊기', style: 'destructive', onPress: () => void (async () => {
        setBusy(true);
        try { await removeFriend(id, f.code); router.back(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', e instanceof Error ? e.message : String(e)); setBusy(false); }
      })(),
    },
  ]);

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        <View style={styles.top}>
          <Avatar icon={f.icon} code={f.code} size={96} live={f.running} />
          <T w="heavy" size={26} style={{ marginTop: 6 }}>{f.name}</T>
          {f.running ? <T w="bold" color={c.live}>지금 뛰는 중</T> : f.stats && <Muted>{lastRunText(f.stats, at)}</Muted>}
          {days !== null && <Muted size={13}>{days < 1 ? '오늘 친구가 됐어요' : `친구 된 지 ${days}일`}</Muted>}
        </View>

        {f.running && !f.open && <Muted style={{ textAlign: 'center' }}>혼자 뛰는 중이라 페이스는 못 바꿔요.</Muted>}
        {f.open && <Button kind="go" title="페이스 바꾸기" onPress={() => router.push({ pathname: '/control/[code]', params: { code: f.code } })} />}

        {f.stats ? <Stats name={f.name} s={f.stats} mine={friendStats(records, at)} at={at} unit={unit} /> : (
          <Card><Muted>{f.name}님은 기록을 안 보여 주고 있어요.</Muted></Card>
        )}

        <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={unfriend} style={{ alignSelf: 'center', marginTop: 6 }}>
          <Muted size={13} style={{ textDecorationLine: 'underline' }}>친구 끊기</Muted>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stats({ name, s, mine, at, unit }: { name: string; s: FriendStats; mine: FriendStats; at: number; unit: Unit }) {
  const c = usePalette();
  const far = (m: number) => formatDistance(m, unit, 1);
  const [theirs, my] = [weekMeters(s, at), weekMeters(mine, at)];
  const most = Math.max(theirs, my, 1);
  const cells: [string, string, string][] = [
    ['이번 달', far(monthMeters(s, at)), unit],
    ['러닝', String(s.runs), '번'],
    ['한 번에 평균', far(s.runs ? s.totalM / s.runs : 0), unit],
    ['제일 길게', far(s.longestM), unit],
    ['제일 빠른 평균 페이스', s.bestPace ? formatPace(s.bestPace, unit) : '-', s.bestPace ? `/${unit}` : ''],
    ['평균 페이스 점수', s.score === null ? '-' : formatScore(s.score), s.score === null ? '' : '점'],
  ];
  return (
    <>
      <View style={{ alignItems: 'center' }}>
        <Muted>지금까지 뛴 거리</Muted>
        <View style={styles.big}><Num size={64}>{far(s.totalM)}</Num><Muted size={18}>{unit}</Muted></View>
      </View>

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>이번 주 대결</T>
        {([[name, theirs, c.acc], ['나', my, c.sup]] as const).map(([who, m, color]) => (
          <View key={who} style={{ gap: 4 }}>
            <View style={styles.row}><T w="bold" size={14} style={{ flex: 1 }}>{who}</T><Num size={20}>{far(m)}{unit}</Num></View>
            <View style={[styles.track, { backgroundColor: c.line }]}><View style={[styles.track, { width: `${(m / most) * 100}%`, backgroundColor: color }]} /></View>
          </View>
        ))}
        <Muted>{versusText(name, theirs, my, unit)}</Muted>
      </Card>

      <View style={styles.grid}>
        {cells.map(([label, value, tail]) => (
          <Card key={label} style={styles.cell}>
            <Muted size={13}>{label}</Muted>
            <View style={styles.value}><Num size={30}>{value}</Num><Muted size={13}>{tail}</Muted></View>
          </Card>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  top: { alignItems: 'center', gap: 2 },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'baseline' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flexGrow: 1, flexBasis: '45%', gap: 4 },
  value: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
});
