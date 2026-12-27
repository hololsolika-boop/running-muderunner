import { formatDistance, formatPace, formatScore, friendStats, lastRunText, monthMeters, versusText, weekMeters, type FriendStats, type Unit } from '@mirun/pace-engine';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ask } from '@/components/ask';
import { Avatar } from '@/components/avatar';
import { Hero, Lane } from '@/components/night';
import { Big, Stat, TextLink } from '@/components/parts';
import { reportQuestion } from '@/components/report';
import { Button, Muted, Num, T } from '@/components/ui';
import { removeFriend } from '@/lib/friend';
import { iconFor } from '@/lib/icons';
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
  const leave = async () => {
    setBusy(true);
    try { await removeFriend(id, f.code); router.back(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const unfriend = () => ask({
    title: `${f.name}님과 친구를 끊을까요?`, body: '서로 목록에서 사라지고, 앱에서는 내가 안 뛰는 것처럼 보여요. 내 친구 링크와 QR도 새것으로 바뀌어요. 방해 링크 주소를 아는 사람이면 ‘페이스 바꾸기 링크’에서 그것도 새로 만들어 주세요.', art: { icon: iconFor(f.icon, f.code).id },
    acts: [{ title: '안 끊을래', kind: 'white' }, { title: '끊기', onPress: () => void leave() }],
  });

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={c.ink} />}>
        <Hero style={styles.top}>
          <Avatar icon={f.icon} code={f.code} size={120} live={f.running} />
          <T w="heavy" size={30} style={{ marginTop: 10, letterSpacing: -1 }}>{f.name}</T>
          {f.running ? <T w="heavy" size={17} color={c.live}>지금 뛰는 중</T> : f.stats && <T w="semibold">{lastRunText(f.stats, at)}</T>}
          {days !== null && <T size={14}>{days < 1 ? '오늘 친구가 됐어요' : `친구 된 지 ${days}일`}</T>}
        </Hero>
        <View style={styles.wrap}>
          {f.running && !f.open && <Muted style={{ textAlign: 'center' }}>혼자 뛰는 중이라 페이스는 못 바꿔요.</Muted>}
          {f.open && <Button kind="go" title="페이스 바꾸기" onPress={() => router.push({ pathname: '/control/[code]', params: { code: f.code } })} />}
          {f.stats ? <Stats f={f} s={f.stats} mine={friendStats(records, at)} me={<Avatar icon={settings.icon} code={id.code} size={52} />} at={at} unit={unit} /> : <Muted style={{ textAlign: 'center' }}>{f.name}님은 기록을 안 보여 주고 있어요.</Muted>}
          <View style={styles.links}>
            <TextLink title="친구 끊기" disabled={busy} onPress={unfriend} />
            <TextLink title="신고하기" disabled={busy} onPress={() => ask(reportQuestion(id, { id: `app-${f.code}`, name: f.name }, '신고하면 친구도 바로 끊겨요.', () => void leave()))} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stats({ f, s, mine, me, at, unit }: { f: { name: string; icon?: string; code: string }; s: FriendStats; mine: FriendStats; me: ReactNode; at: number; unit: Unit }) {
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
  /** 앞선 사람이 오른쪽 끝에 선다 */
  const racer = (who: string, m: number, face: ReactNode, top: number) => (
    <View accessible accessibilityLabel={`${who} ${far(m)}${unit}`} style={[styles.racer, { top, left: `${3 + (m / most) * 47}%` }]}>
      {face}
      <Num size={26}>{far(m)}{unit}</Num>
    </View>
  );

  return (
    <>
      <View>
        <Muted size={16}>지금까지 뛴 거리</Muted>
        <Big value={far(s.totalM)} unit={unit} size={108} />
      </View>
      <View style={{ gap: 10 }}>
        <T w="heavy" size={22}>이번 주 대결</T>
        <Lane height={150}>
          {racer(f.name, theirs, <Avatar icon={f.icon} code={f.code} size={52} />, 10)}
          {racer('나', my, me, 86)}
        </Lane>
        <T w="semibold">{versusText(f.name, theirs, my, unit)}</T>
      </View>
      <View style={styles.grid}>
        {cells.map(([label, value, tail]) => <Stat key={label} label={label} value={value} unit={tail} size={42} style={styles.cell} />)}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  top: { alignItems: 'center', paddingTop: 16, paddingBottom: 12 },
  wrap: { paddingHorizontal: 20, paddingTop: 8, gap: 26 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 28 },
  racer: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  cell: { flexGrow: 1, flexBasis: '44%' },
});
