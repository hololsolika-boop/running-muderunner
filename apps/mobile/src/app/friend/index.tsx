import { tr } from '@/lib/lang';
import { formatDistance, lastRunText, sortFriends, type FriendSort } from '@mirun/pace-engine';
import { Redirect, router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Big } from '@/components/parts';
import { Muted, Segmented, T } from '@/components/ui';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { useMeInfo } from '@/lib/use-me-info';

const SORTS: { value: FriendSort; label: string }[] = [{ value: 'name', label: tr('이름순', "By name") }, { value: 'distance', label: tr('거리순', "By distance") }];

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
              <T w="heavy" size={29}>{tr(`친구 ${friends.length}명`, `${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}`)}</T>
              {running > 0 && <T w="heavy" size={15} color={c.live}>{tr(`지금 ${running}명 뛰는 중`, `${running} running now`)}</T>}
            </View>
            <View style={{ width: 172 }}><Segmented<FriendSort> value={by} onChange={(friendSort) => void updateSettings({ friendSort })} options={SORTS} /></View>
          </View>
        ) : undefined}
        ListEmptyComponent={<Muted>{error ?? (me ? tr('아직 친구가 없어요. 친구 탭에서 QR이나 링크로 추가해 보세요.', "No friends yet. Add some with a QR or link in the Friends tab.") : tr('불러오는 중…', "Loading…"))}</Muted>}
        renderItem={({ item: f }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/friend/[code]', params: { code: f.code } })}
            style={({ pressed }) => [styles.item, { borderTopColor: c.line, opacity: pressed ? 0.7 : 1 }]}>
            <Avatar icon={f.icon} code={f.code} size={56} live={f.running} />
            <View style={{ flex: 1 }}>
              <T w="heavy" size={19} numberOfLines={1}>{f.name}</T>
              {f.running ? <T w="heavy" size={14} color={c.live}>{tr('지금 뛰는 중', "Running now")}</T> : <Muted>{f.stats ? lastRunText(f.stats, at) : tr('기록 비공개', "Stats are private")}</Muted>}
            </View>
            {f.stats && (
              <Big value={formatDistance(f.stats.totalM, unit, 1)} unit={unit} size={38} />
            )}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12, minHeight: 48 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 82, borderTopWidth: StyleSheet.hairlineWidth },
});
