import { forwardRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';

export const CARD_WIDTH = 270;

/**
 * 인스타 스토리 배경 그림 (9:16). 가운데 빈칸에 사용자가 링크 스티커를 붙인다.
 * 이모지는 그림으로 구워 나가면 기기 글꼴 라이선스가 걸려서 쓰지 않는다.
 */
export const CrowdCard = forwardRef<ComponentRef<typeof View>, { name: string }>(function CrowdCard({ name }, ref) {
  const who = name.trim();
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View>
        {!!who && <T w="bold" size={16} color="#fff" numberOfLines={1}>{who}</T>}
        <T w="heavy" size={40} color="#fff" style={styles.title}>{'내 페이스\n네가 정해'}</T>
      </View>
      <View style={styles.slot}><T w="bold" size={14} color="#fff">여기 링크 누르고 투표</T></View>
      <View style={styles.row}>
        <View style={styles.pill}><T w="heavy" size={20} color="#111">느리게</T></View>
        <View style={[styles.pill, { backgroundColor: '#111' }]}><T w="heavy" size={20} color="#fff">빠르게</T></View>
      </View>
      <T w="bold" size={13} color="#fff">미친런닝</T>
    </View>
  );
});

const styles = StyleSheet.create({
  // 위아래 14%쯤은 인스타 버튼에 가려져서 비워 둔다
  card: { width: CARD_WIDTH, height: (CARD_WIDTH * 16) / 9, backgroundColor: '#e8430a', paddingHorizontal: 24, paddingVertical: 68, justifyContent: 'space-between' },
  title: { lineHeight: 48, letterSpacing: -1 },
  slot: { height: 76, borderRadius: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: '#fff', alignItems: 'center', justifyContent: 'flex-start', paddingTop: 6 },
  row: { flexDirection: 'row', gap: 10 },
  pill: { flex: 1, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
});
