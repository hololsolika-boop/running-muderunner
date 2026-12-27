import { tr } from '@/lib/lang';
import { formatPace, FRIEND_PACES, friendPace, formatDistance, type FriendMove } from '@mirun/pace-engine';
import * as Haptics from 'expo-haptics';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Fade, Hero, Scene } from '@/components/night';
import { Muted, Num, T } from '@/components/ui';
import { watchFriend, type LiveInfo } from '@/lib/friend';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { useMeInfo } from '@/lib/use-me-info';

/** 빠를수록 붉다 */
const HEAT: Record<FriendMove, string> = { p3: '#5e1d0a', p4: '#7f260c', p5: '#a8330f', p6: '#3a3a3a', p7: '#2e2e2e', p12: '#222222' };
/** 한 번 바뀌면 이만큼 아무도 못 바꾼다(초). 막는 건 서버와 엔진이 한다 */
const GAP_S = 60;
/** 두 칸씩 세 줄 */
const ROWS = [0, 2, 4].map((i) => FRIEND_PACES.slice(i, i + 2));

/** 앱에서 달리는 친구의 페이스 바꾸기. 웹 링크 페이지와 같은 규칙이다 */
export default function Control() {
  const c = usePalette();
  const { code, t = '' } = useLocalSearchParams<{ code: string; t?: string }>();
  const id = useApp().settings.friendId;
  const who = useMeInfo(id).me?.friends.find((f) => f.code === code);
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [linked, setLinked] = useState(false);
  const [said, setSaid] = useState('');
  const [feed, setFeed] = useState<{ key: number; text: string }[]>([]);
  const conn = useRef<ReturnType<typeof watchFriend> | null>(null);

  useEffect(() => {
    if (!id) return;
    let n = 0;
    const open = () => {
      conn.current ??= watchFriend(id, code, /^[a-f0-9]{12}$/.test(t) ? t : '', {
        live: setLive,
        status: setLinked,
        say: setSaid,
        event: (e) => {
          setSaid('');
          setFeed((f) => [{ key: n++, text: e.ok ? e.text : tr(`코치가 막았어요. ${e.text}`, `The coach said no. ${e.text}`) }, ...f].slice(0, 10));
        },
      });
    };
    const close = () => { conn.current?.close(); conn.current = null; };
    open();
    // 안 보는 동안 구경꾼으로 세지 않게 끊는다
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') open(); else if (s === 'background') close(); });
    return () => { sub.remove(); close(); };
  }, [id, code, t]);

  if (!id) return <Redirect href="/friends" />;
  const s = live?.state;
  if (!live || !s) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Scene name="track" />
        <View style={{ alignSelf: 'center', marginTop: 80 }}><Avatar icon={who?.icon} code={code} size={180} /></View>
        <Fade style={{ top: '40%', bottom: 0 }} />
        <View style={styles.empty}>
          <T w="heavy" size={28} style={{ letterSpacing: -1 }}>{!live ? (linked ? tr('불러오는 중…', "Loading…") : tr('연결 중…', "Connecting…")) : tr(`${live.name}님은 지금 안 뛰어요`, `${live.name} isn't running right now`)}</T>
          {live && <T w="semibold" size={17}>{tr('뛰기 시작하면 이 화면이 저절로 바뀌어요.', "This screen changes by itself once they start.")}</T>}
        </View>
      </View>
    );
  }
  const unit = s.unit ?? 'km';
  const down = !linked || !live.online;
  const status = down ? tr('연결이 잠깐 끊겼어요', "Connection dropped for a moment") : s.status === 'paused' ? tr('잠깐 멈췄어요', "Paused for a moment") : tr('지금 뛰는 중', "Running now");
  const all = live.blocked ? tr('러너가 막았어요. 이번 러닝은 구경만 해요.', "The runner blocked you. You can only watch this run.") : down ? tr('러너 폰 연결이 끊겼어요. 러너 앱이 켜지면 다시 눌러요.', "Lost the runner's phone. Try again once their app is open.") : s.status !== 'running' ? tr('러너가 잠깐 멈췄어요.', "The runner paused for a moment.") : null;
  const by = live.last ? tr(`${live.last.me ? '내가' : `${live.last.name}님이`} ${friendPace(live.last.move)?.name ?? '페이스 바꿈'}!`, `${live.last.me ? 'You' : live.last.name}: ${friendPace(live.last.move)?.name ?? 'pace changed'}!`) : tr('방금 누가 바꿨어요.', "Someone just changed it.");
  const open = !all && FRIEND_PACES.some((m) => !s.no[m.move]);
  const reasons = [...new Set(FRIEND_PACES.map((m) => s.no[m.move]).filter((x): x is string => !!x))];

  const wait = !all && s.gapS > 0;
  const ready = open && !wait;
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <Hero style={styles.hero}>
          <View style={styles.who}>
            <Avatar icon={who?.icon} code={code} size={60} live={!down} />
            <View style={{ flex: 1 }}>
              <T w="heavy" size={24} style={{ letterSpacing: -1 }}>{tr(`${live.name}의 러닝`, `${live.name}'s run`)}</T>
              <T size={14} w="semibold">{tr(`${status}, ${live.watching}명 보는 중`, `${status}, ${live.watching} watching`)}</T>
              <T size={13} color={c.mute}>{tr('러너에게 내 이름이 보여요', "The runner can see your name")}</T>
            </View>
          </View>
          <View style={styles.stats}>
            <View style={{ flex: 1 }} accessible accessibilityLabel={tr(`지금 페이스 ${formatPace(s.currentPace ?? NaN, unit)}, ${s.gearName}`, `Current pace ${formatPace(s.currentPace ?? NaN, unit)}, ${s.gearName}`)}>
              <T w="heavy" size={16}>{s.gearName}</T>
              <Num size={100}>{formatPace(s.currentPace ?? NaN, unit)}</Num>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size={14}>{tr('목표', "Target")}</T><Num size={36} color={c.sup}>{formatPace(s.targetPace, unit)}</Num>
              <T size={14}>{tr(`거리 ${unit}`, `Distance ${unit}`)}</T><Num size={36}>{formatDistance(s.distanceM, unit)}</Num>
            </View>
          </View>
        </Hero>

        <View style={styles.wrap}>
          <View accessibilityLiveRegion="polite" style={[styles.turn, { backgroundColor: ready ? c.sup : c.card }]}>
            <T w="heavy" size={20} color={ready ? '#000000' : c.ink}>{all ?? (wait ? by : open ? tr('지금 바꿀 수 있어요', "You can change it now") : reasons[0])}</T>
            <T size={14} w="semibold" color={ready ? '#000000' : c.ink}>{said || (wait ? tr(`${s.gapS}초 뒤에 바꿀 수 있어요`, `You can change it in ${s.gapS}s`) : tr('숫자가 작을수록 빨라요. 뭘 누르든 30초 뒤에 풀려요.', "Smaller number, faster pace. Whatever you hit wears off in 30 seconds."))}</T>
            {wait && <View style={[styles.gap, { width: `${Math.min(100, (s.gapS / GAP_S) * 100)}%`, backgroundColor: c.acc }]} />}
          </View>
          {ROWS.map((row) => (
            <View key={row[0]!.move} style={styles.row}>
              {row.map((m) => {
                const off = !!all || !!s.no[m.move];
                const pace = unit === 'mi' ? formatPace(m.pace, unit) : `${m.pace / 60}'`;
                return (
                  <Pressable
                    key={m.move}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`${m.name}, 1${unit}에 ${pace}, ${m.about}`, `${m.name}, ${pace} per ${unit}, ${m.about}`)}
                    accessibilityState={{ disabled: off }}
                    disabled={off}
                    onPress={() => { setSaid(''); void Haptics.selectionAsync().catch(() => undefined); conn.current?.press(m.move); }}
                    style={({ pressed }) => [styles.move, { backgroundColor: pressed ? c.acc : HEAT[m.move], opacity: off ? 0.4 : 1 }]}>
                    <View style={styles.pace}><Num size={unit === 'mi' ? 46 : 58}>{pace}</Num><T size={14} w="semibold">/{unit}</T></View>
                    <View>
                      <T w="heavy" size={19}>{m.name}</T>
                      <T size={13} w="semibold">{m.about}</T>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {open && s.gapS === 0 && reasons.map((r) => <Muted key={r}>{r}</Muted>)}
          <View>
            {feed.map((f) => <View key={f.key} style={[styles.feed, { borderTopColor: c.line }]}><T size={15} w="semibold">{f.text}</T></View>)}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  empty: { position: 'absolute', left: 20, right: 20, bottom: 60, gap: 8 },
  hero: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stats: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 12 },
  wrap: { paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  turn: { borderRadius: 16, overflow: 'hidden', paddingHorizontal: 18, paddingTop: 13, paddingBottom: 17 },
  gap: { position: 'absolute', left: 0, bottom: 0, height: 7 },
  row: { flexDirection: 'row', gap: 14 },
  move: { flex: 1, minHeight: 146, borderRadius: 20, justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14 },
  pace: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  feed: { minHeight: 48, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth },
});
