import { formatDistance, lastRunText, sortFriends, type FriendSort } from '@mirun/pace-engine';
import { Redirect, router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Muted, Num, T } from '@/components/ui';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { useMeInfo } from '@/lib/use-me-info';

const SORTS: { by: FriendSort; label: string }[] = [{ by: 'name', label: '이름순' }, { by: 'distance', label: '거리순' }];

/** 친구 목록. 누르면 그 친구 화면으로 */
export default function FriendList() {
  const c = usePalette();
  const { settings } = useApp();
  const { me, at, error, load } = useMeInfo(settings.friendId);
  if (!settings.friendId) return <Redirect href="/friends" />;

  const unit = settings.profile.unit ?? 'km';
  const by = settings.friendSort ?? 'name';
  const friends = sortFriends(me?.friends.filter((f) => f.status === 'ok') ?? [], by);
  const running = friends.filter((f) => f.running).length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['bottom']}>
      <FlatList
        data={friends}
        keyExtractor={(f) => f.code}
        contentContainerStyle={styles.wrap}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
        ListHeaderComponent={me ? (
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <T w="heavy" size={22}>친구 {friends.length}명</T>
              {running > 0 && <T w="bold" size={14} color={c.live}>지금 {running}명 뛰는 중</T>}
            </View>
            {SORTS.map((s) => (
              <Pressable key={s.by} accessibilityRole="button" accessibilityState={{ selected: by === s.by }} hitSlop={10} onPress={() => void updateSettings({ friendSort: s.by })}>
                <T w={by === s.by ? 'bold' : 'regular'} size={13} color={by === s.by ? c.ink : c.mute}>{s.label}</T>
              </Pressable>
            ))}
          </View>
        ) : undefined}
        ListEmptyComponent={<Muted>{error ?? (me ? '아직 친구가 없어요. 친구 탭에서 QR이나 링크로 추가해 보세요.' : '불러오는 중…')}</Muted>}
        renderItem={({ item: f }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/friend/[code]', params: { code: f.code } })}
            style={({ pressed }) => [styles.item, { borderTopColor: c.line, opacity: pressed ? 0.7 : 1 }]}>
            <Avatar icon={f.icon} code={f.code} live={f.running} />
            <View style={{ flex: 1 }}>
              <T w="bold" numberOfLines={1}>{f.name}</T>
              {f.running ? <T w="bold" size={13} color={c.live}>지금 뛰는 중</T> : <Muted size={13}>{f.stats ? lastRunText(f.stats, at) : '기록 비공개'}</Muted>}
            </View>
            {f.stats && (
              <View style={styles.km}>
                <Num size={26}>{formatDistance(f.stats.totalM, unit, 1)}</Num>
                <Muted size={13}>{unit}</Muted>
              </View>
            )}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, paddingBottom: 40 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12, minHeight: 48 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  km: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
});
