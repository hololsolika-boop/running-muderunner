import { formatPace, type FriendMove, formatDistance } from '@mirun/pace-engine';
import * as Haptics from 'expo-haptics';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, Muted, Num, T } from '@/components/ui';
import { watchFriend, type LiveInfo } from '@/lib/friend';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const MOVES: { v: FriendMove; emoji: string; name: string; sub: string; big?: boolean }[] = [
  { v: 'slower', emoji: '🐢', name: '느리게', sub: '약 10초', big: true },
  { v: 'faster', emoji: '⚡', name: '빠르게', sub: '약 10초', big: true },
  { v: 'boar', emoji: '🐗', name: '멧돼지', sub: '20초 전력질주' },
  { v: 'police', emoji: '🚓', name: '경찰', sub: '40초 빠르게' },
  { v: 'mercy', emoji: '🩴', name: '봐주기', sub: '1분 휴식' },
];

/** 앱에서 달리는 친구의 페이스 바꾸기. 웹 링크 페이지와 같은 규칙이다 */
export default function Control() {
  const c = usePalette();
  const { code } = useLocalSearchParams<{ code: string }>();
  const id = useApp().settings.friendId;
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [linked, setLinked] = useState(false);
  const [said, setSaid] = useState('');
  const [feed, setFeed] = useState<{ key: number; text: string }[]>([]);
  const conn = useRef<ReturnType<typeof watchFriend> | null>(null);

  useEffect(() => {
    if (!id) return;
    let n = 0;
    const open = () => {
      conn.current ??= watchFriend(id, code, {
        live: setLive,
        status: setLinked,
        say: setSaid,
        event: (e) => {
          setSaid('');
          setFeed((f) => [{ key: n++, text: e.ok ? e.text : `코치가 막았어요. ${e.text}` }, ...f].slice(0, 10));
        },
      });
    };
    const close = () => { conn.current?.close(); conn.current = null; };
    open();
    // 안 보는 동안 구경꾼으로 세지 않게 끊는다
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') open(); else if (s === 'background') close(); });
    return () => { sub.remove(); close(); };
  }, [id, code]);

  if (!id) return <Redirect href="/friends" />;
  const s = live?.state;
  if (!live || !s) {
    return (
      <View style={[styles.empty, { backgroundColor: c.bg }]}>
        <T w="heavy" size={24} style={{ textAlign: 'center' }}>{!live ? (linked ? '불러오는 중…' : '연결 중…') : `${live.name} · 지금은 안 뛰어요`}</T>
        {live && <Muted style={{ textAlign: 'center' }}>다시 열면 이 화면이 저절로 바뀌어요.</Muted>}
      </View>
    );
  }

  const unit = s.unit ?? 'km';
  const down = !linked || !live.online;
  const status = down ? '연결이 잠깐 끊겼어요' : s.status === 'paused' ? '잠깐 멈췄어요' : s.area ? `${s.area}에서 뛰는 중` : '지금 뛰는 중';
  const all = live.blocked ? '러너가 막았어요. 이번 러닝은 구경만 해요.' : down ? '러너 폰 연결이 잠깐 끊겼어요.' : s.status !== 'running' ? '러너가 잠깐 멈췄어요.' : null;
  const by = live.last ? `${live.last.me ? '내가' : `${live.last.name}님이`} ${MOVES.find((m) => m.v === live.last!.move)?.name}!` : '방금 누가 바꿨어요.';
  const open = !all && MOVES.some((m) => !s.no[m.v]);
  const reasons = [...new Set(MOVES.map((m) => s.no[m.v]).filter((x): x is string => !!x))];

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View>
          <T w="heavy" size={26}>{live.name}의 러닝</T>
          <Muted>{status} · {live.watching}명 보는 중</Muted>
        </View>

        <Card style={{ gap: 8 }}>
          <T w="bold" size={17}>{s.emoji} {s.gearName}</T>
          <View style={styles.stats}>
            <View style={{ flex: 1.5 }}><Muted size={13}>지금 페이스</Muted><Num size={64}>{formatPace(s.currentPace ?? NaN, unit)}</Num></View>
            <View style={{ flex: 1 }}><Muted size={13}>목표</Muted><Num size={36} color={c.acc}>{formatPace(s.targetPace, unit)}</Num></View>
            <View style={{ flex: 1 }}><Muted size={13}>거리 {unit}</Muted><Num size={36}>{formatDistance(s.distanceM, unit)}</Num></View>
          </View>
        </Card>

        <T w="bold" size={17}>{all ?? (s.gapS > 0 ? `${by} ${s.gapS}초 뒤에 바꿀 수 있어요` : open ? '지금 바꿀 수 있어요' : reasons[0])}</T>
        {!!said && <T w="bold" accessibilityLiveRegion="polite">{said}</T>}

        {[MOVES.filter((m) => m.big), MOVES.filter((m) => !m.big)].map((row, i) => (
          <View key={i} style={styles.row}>
            {row.map((m) => {
              const off = !!all || !!s.no[m.v];
              return (
                <Pressable
                  key={m.v}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.name}, ${unit === 'mi' && m.sub === '약 10초' ? '약 16초' : m.sub}`}
                  accessibilityState={{ disabled: off }}
                  disabled={off}
                  onPress={() => { setSaid(''); void Haptics.selectionAsync().catch(() => undefined); conn.current?.press(m.v); }}
                  style={({ pressed }) => [styles.move, { backgroundColor: pressed ? c.acc : c.card, opacity: off ? 0.4 : 1, minHeight: m.big ? 132 : 108 }]}>
                  <T size={m.big ? 40 : 26}>{m.emoji}</T>
                  <T w="bold" size={m.big ? 22 : 16}>{m.name}</T>
                  <Muted size={13}>{unit === 'mi' && m.sub === '약 10초' ? '약 16초' : m.sub}</Muted>
                </Pressable>
              );
            })}
          </View>
        ))}
        {open && s.gapS === 0 && reasons.map((r) => <Muted key={r}>{r}</Muted>)}

        {feed.map((f) => <Card key={f.key} style={{ paddingVertical: 12 }}><T size={15}>{f.text}</T></Card>)}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  stats: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  move: { flex: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center', padding: 8, gap: 2 },
});
