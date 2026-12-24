import { forwardRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';

export const CARD_WIDTH = 270;

/**
 * 인스타 스토리 배경 그림 (9:16). 가운데 빈칸에 사용자가 링크 스티커를 붙인다.
 * 이모지는 그림으로 구워 나가면 기기 글꼴 라이선스가 걸려서 쓰지 않는다.
 */
export const InviteCard = forwardRef<ComponentRef<typeof View>, { name: string; code: string }>(function InviteCard({ name, code }, ref) {
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View>
        <T w="bold" size={16} color="#fff" numberOfLines={1}>{name}</T>
        <T w="heavy" size={40} color="#fff" style={styles.title}>{'내 페이스\n조종할 사람'}</T>
      </View>
      <View style={styles.slot}><T w="bold" size={14} color="#fff">여기 눌러서 친구 신청</T></View>
      <View>
        <T w="bold" size={13} color="#fff">미친런닝 친구 코드</T>
        <T w="heavy" size={30} color="#fff">{code}</T>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  // 위아래 14%쯤은 인스타 버튼에 가려져서 비워 둔다
  card: { width: CARD_WIDTH, height: (CARD_WIDTH * 16) / 9, backgroundColor: '#e8430a', paddingHorizontal: 24, paddingVertical: 68, justifyContent: 'space-between' },
  title: { lineHeight: 48, letterSpacing: -1 },
  slot: { height: 84, borderRadius: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: '#fff', alignItems: 'center', paddingTop: 6 },
});
