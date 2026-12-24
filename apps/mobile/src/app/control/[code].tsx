import { formatPace, type FriendMove } from '@mirun/pace-engine';
import * as Haptics from 'expo-haptics';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Muted, Num, T } from '@/components/ui';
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

/** 달리는 친구 보기와 조종. 운전대를 잡은 한 명만 버튼을 누를 수 있다 */
export default function Control() {
  const c = usePalette();
  const { code } = useLocalSearchParams<{ code: string }>();
  const id = useApp().settings.friendId;
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [linked, setLinked] = useState(false);
  const [said, setSaid] = useState('');
  const [feed, setFeed] = useState<{ key: number; text: string }[]>([]);
  const conn = useRef<ReturnType<typeof watchFriend> | null>(null);

  /** 운전대를 막 잡은 순간을 알아채서 지난 안내를 지운다 */
  const driving = useRef(false);

  useEffect(() => {
    if (!id) return;
    let n = 0;
    const open = () => {
      conn.current ??= watchFriend(id, code, {
        live: (l) => { setLive(l); if (l.driver?.me && !driving.current) setSaid(''); driving.current = !!l.driver?.me; },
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
    // 앱을 나가면 운전대를 붙잡고 있지 않게 끊는다 (서버가 20초 뒤 다음 사람에게 넘긴다)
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

  const down = !linked || !live.online;
  const status = down ? '연결이 잠깐 끊겼어요' : s.status === 'paused' ? '잠깐 멈췄어요' : '지금 뛰는 중';
  const reasons = [...new Set(MOVES.map((m) => s.no[m.v]).filter((x): x is string => !!x))];

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View>
          <T w="heavy" size={26}>{live.name}의 러닝</T>
          <Muted>{status} · 친구 {live.watching}명 보는 중</Muted>
        </View>

        <Card style={{ gap: 8 }}>
          <T w="bold" size={17}>{s.emoji} {s.gearName}</T>
          <View style={styles.stats}>
            <View style={{ flex: 1.5 }}><Muted size={13}>지금 페이스</Muted><Num size={64}>{formatPace(s.currentPace ?? NaN)}</Num></View>
            <View style={{ flex: 1 }}><Muted size={13}>목표</Muted><Num size={36} color={c.acc}>{formatPace(s.targetPace)}</Num></View>
            <View style={{ flex: 1 }}><Muted size={13}>거리 km</Muted><Num size={36}>{(s.distanceM / 1000).toFixed(2)}</Num></View>
          </View>
        </Card>

        <Wheel live={live} conn={conn} />
        {!!said && <T w="bold" accessibilityLiveRegion="polite">{said}</T>}

        {live.driver?.me && (
          <>
            {[MOVES.filter((m) => m.big), MOVES.filter((m) => !m.big)].map((row, i) => (
              <View key={i} style={styles.row}>
                {row.map((m) => {
                  const off = down || s.status !== 'running' || !!s.no[m.v];
                  return (
                    <Pressable
                      key={m.v}
                      accessibilityRole="button"
                      accessibilityLabel={`${m.name}, ${m.sub}`}
                      accessibilityState={{ disabled: off }}
                      disabled={off}
                      onPress={() => { setSaid(''); void Haptics.selectionAsync().catch(() => undefined); conn.current?.press(m.v); }}
                      style={({ pressed }) => [styles.move, { backgroundColor: pressed ? c.acc : c.card, opacity: off ? 0.4 : 1, minHeight: m.big ? 132 : 108 }]}>
                      <T size={m.big ? 40 : 26}>{m.emoji}</T>
                      <T w="bold" size={m.big ? 22 : 16}>{m.name}</T>
                      <Muted size={13}>{m.sub}</Muted>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            {reasons.map((r) => <Muted key={r}>{r}</Muted>)}
          </>
        )}

        {feed.map((f) => <Card key={f.key} style={{ paddingVertical: 12 }}><T size={15}>{f.text}</T></Card>)}
      </ScrollView>
    </SafeAreaView>
  );
}

function Wheel({ live, conn }: { live: LiveInfo; conn: RefObject<ReturnType<typeof watchFriend> | null> }) {
  const c = usePalette();
  const d = live.driver;
  if (live.kicked) return <Card><T w="bold">러너가 운전대를 뺏었어요. 이번 러닝은 구경만 해요.</T></Card>;
  if (live.grant === 'watch') {
    return (
      <Card style={{ gap: 10 }}>
        <T w="bold">아직 구경만 할 수 있어요</T>
        <Button kind="go" title="조종하게 해 달라고 조르기" onPress={() => conn.current?.ask()} />
      </Card>
    );
  }
  if (d?.me) {
    const m = Math.floor(d.leftS / 60), s = String(d.leftS % 60).padStart(2, '0');
    return (
      <View style={styles.row}>
        <T w="bold" style={{ flex: 1 }}>🛞 내가 운전 중{d.leftS > 0 ? ` · ${m}:${s} 보장` : ' · 다음 사람 오기 전까지'}</T>
        <Button title="놓기" onPress={() => conn.current?.drop()} />
      </View>
    );
  }
  if (live.turn > 0) {
    return (
      <Card style={{ gap: 10 }}>
        <T w="bold">{d ? `🛞 ${d.name} 운전 중 · ` : ''}{live.turn === 1 ? '다음이 내 차례예요' : `앞에 ${live.turn - 1}명 있어요`}</T>
        <Button style={{ backgroundColor: c.bg }} title="줄에서 나가기" onPress={() => conn.current?.drop()} />
      </Card>
    );
  }
  return (
    <Card style={{ gap: 10 }}>
      <T w="bold">{d ? `🛞 ${d.name} 운전 중` : '🛞 운전대가 비었어요'}</T>
      <Button kind="go" title={d ? '다음 차례로 줄 서기' : '운전대 잡기'} onPress={() => conn.current?.take()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  stats: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  move: { flex: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center', padding: 8, gap: 2 },
});
