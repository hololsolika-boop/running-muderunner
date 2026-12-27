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
        <T w="heavy" size={28} style={{ letterSpacing: -1 }}>{crew.online ? `지금 ${crew.watching}명이 보고 있어요` : '연결이 잠깐 끊겼어요'}</T>
        <Muted>{crew.only ? '친구만 보는 중이에요. 이번 러닝이 끝나면 풀려요.' : '웹으로 온 사람의 이름은 직접 적은 거라 진짜가 아닐 수 있어요.'}</Muted>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list}>
        {crew.who.map((p) => (
          <View key={p.id} style={[styles.row, { borderTopColor: c.line }]}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={18} numberOfLines={1}>{p.name}</T>
              <Muted>{p.friend ? '친구' : p.id.startsWith('app-') ? '앱으로 온 모르는 사람' : '링크로 온 사람'}</Muted>
            </View>
            {!p.friend && <TextLink title="신고" onPress={() => onReport(p)} />}
            {p.blocked ? <T w="semibold" size={14} color={c.mute}>막았어요</T> : <TextLink title="막기" color={c.accText} onPress={() => onBlock(p)} />}
          </View>
        ))}
        {more > 0 && <Muted style={{ paddingVertical: 14 }}>{crew.who.length ? `그 밖에 ${more}명 더` : '이름을 아직 못 불러왔어요.'}</Muted>}
        {crew.watching === 0 && <Muted style={{ paddingVertical: 14 }}>아직 아무도 안 보고 있어요.</Muted>}
      </ScrollView>
      <View style={styles.foot}>
        <Button kind="go" title="닫기" onPress={onClose} />
        <Button kind="white" title={crew.only ? '모르는 사람도 다시 받기' : '모르는 사람 다 내보내기'} onPress={() => onFriendsOnly(!crew.only)} />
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
