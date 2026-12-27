import { tr } from '@/lib/lang';
import { forwardRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Scene } from '@/components/night';
import { T } from '@/components/ui';

export const CARD_WIDTH = 270;

/**
 * 인스타 스토리 배경 그림 (9:16). 가운데 빈칸에 사용자가 링크 스티커를 붙인다.
 * 이모지는 그림으로 구워 나가면 기기 글꼴 라이선스가 걸려서 쓰지 않는다.
 */
export const InviteCard = forwardRef<ComponentRef<typeof View>, { name: string; icon?: string; code: string }>(function InviteCard({ name, icon, code }, ref) {
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <Scene name="track" />
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <View>
        <View style={styles.who}><Avatar icon={icon} code={code} size={32} /><T maxFontSizeMultiplier={1} w="heavy" size={16} numberOfLines={1}>{name}</T></View>
        <T maxFontSizeMultiplier={1} w="heavy" size={40} color="#fff" style={styles.title}>{tr('내 페이스\n네가 바꿔 봐', "You control\nmy pace")}</T>
      </View>
      <View style={styles.slot}><T maxFontSizeMultiplier={1} w="bold" size={14} color="#fff">{tr('여기 눌러서 바꾸기', "Tap here to change it")}</T></View>
      <View>
        <T maxFontSizeMultiplier={1} w="heavy" size={22} color="#fff">{tr('앱 없이 바로', "No app needed")}</T>
        <T maxFontSizeMultiplier={1} w="bold" size={13} color="#fff">{tr('미친런닝', "MIRUN")}</T>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  // 위아래 14%쯤은 인스타 버튼에 가려져서 비워 둔다
  card: { width: CARD_WIDTH, height: (CARD_WIDTH * 16) / 9, backgroundColor: '#000000', overflow: 'hidden', paddingHorizontal: 24, paddingVertical: 68, justifyContent: 'space-between' },
  dim: { backgroundColor: 'rgba(0,0,0,0.3)' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { lineHeight: 48, letterSpacing: -2 },
  slot: { height: 84, borderRadius: 16, borderWidth: 3, borderStyle: 'dashed', borderColor: '#fff', alignItems: 'center', paddingTop: 6 },
});
