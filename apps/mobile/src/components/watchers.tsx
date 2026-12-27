import { tr } from '@/lib/lang';
import { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextLink } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import type { CrewInfo, Reported } from '@/lib/friend';
import { usePalette } from '@/lib/theme';

/** 달리는 중에 지금 누가 보고 있는지. 달리는 화면은 따로 떠 있는 창이라 그 안에 직접 그린다 */
export function Watchers({ crew, onBlock, onReport, onFriendsOnly, onClose }: {
  crew: CrewInfo; onBlock: (who: Reported) => void; onReport: (who: Reported) => void; onFriendsOnly: (on: boolean) => void; onClose: () => void;
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  const more = crew.watching - crew.who.length;

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.head}>
        <T w="heavy" size={28} style={{ letterSpacing: -1 }}>{crew.online ? tr(`지금 ${crew.watching}명이 보고 있어요`, `${crew.watching} watching right now`) : tr('연결이 잠깐 끊겼어요', "Connection dropped for a moment")}</T>
        <Muted>{crew.only ? tr('친구만 보는 중이에요. 이번 러닝이 끝나면 풀려요.', "Only friends are watching. This resets after this run.") : tr('웹으로 온 사람의 이름은 직접 적은 거라 진짜가 아닐 수 있어요.', "Web visitors type in their own names, so they might not be real.")}</Muted>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list}>
        {crew.who.map((p) => (
          <View key={p.id} style={[styles.row, { borderTopColor: c.line }]}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={18} numberOfLines={1}>{p.name}</T>
              <Muted>{p.friend ? tr('친구', "Friend") : p.id.startsWith('app-') ? tr('앱으로 온 모르는 사람', "Stranger from the app") : tr('링크로 온 사람', "Joined by link")}</Muted>
            </View>
            {!p.friend && <TextLink title={tr('신고', "Report")} onPress={() => onReport(p)} />}
            {p.blocked ? <T w="semibold" size={14} color={c.mute}>{tr('막았어요', "Blocked")}</T> : <TextLink title={tr('막기', "Block")} color={c.accText} onPress={() => onBlock(p)} />}
          </View>
        ))}
        {more > 0 && <Muted style={{ paddingVertical: 14 }}>{crew.who.length ? tr(`그 밖에 ${more}명 더`, `and ${more} more`) : tr('이름을 아직 못 불러왔어요.', "Names haven't loaded yet.")}</Muted>}
        {crew.watching === 0 && <Muted style={{ paddingVertical: 14 }}>{tr('아직 아무도 안 보고 있어요.', "Nobody's watching yet.")}</Muted>}
      </ScrollView>
      <View style={styles.foot}>
        <Button kind="go" title={tr('닫기', "Close")} onPress={onClose} />
        <Button kind="white" title={crew.only ? tr('모르는 사람도 다시 받기', "Let strangers back in") : tr('모르는 사람 다 내보내기', "Kick out all strangers")} onPress={() => onFriendsOnly(!crew.only)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 20, gap: 6 },
  list: { paddingHorizontal: 20, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 62, borderTopWidth: StyleSheet.hairlineWidth },
  foot: { paddingHorizontal: 20, gap: 10 },
});
