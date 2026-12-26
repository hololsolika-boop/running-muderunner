import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ICONS } from '@/lib/icons';
import { usePalette } from '@/lib/theme';

/** 프로필 아이콘 고르기: 한 줄에 네 개 */
export function IconPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const c = usePalette();
  return (
    <View style={styles.grid}>
      {ICONS.map((i) => (
        <Pressable
          key={i.id}
          accessibilityRole="button"
          accessibilityLabel={i.name}
          accessibilityState={{ selected: i.id === value }}
          onPress={() => onChange(i.id)}
          style={[styles.pick, { borderColor: i.id === value ? c.acc : 'transparent' }]}>
          <Avatar icon={i.id} code="" size={68} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  pick: { width: 80, height: 80, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderRadius: 40 },
});
