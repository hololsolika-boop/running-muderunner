import { Text, View } from 'react-native';

import { iconFor } from '@/lib/icons';
import { usePalette } from '@/lib/theme';

/** 동그란 프로필 아이콘. live면 초록 점이 붙는다. ring은 점과 겹친 아이콘의 테두리 색(놓인 바닥색) */
export function Avatar({ icon, code, size = 44, live, ring }: { icon?: string; code: string; size?: number; live?: boolean; ring?: string }) {
  const c = usePalette();
  const { emoji, bg } = iconFor(icon, code);
  const dot = Math.max(12, Math.round(size * 0.28));
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text allowFontScaling={false} style={{ fontSize: Math.round(size * 0.54), lineHeight: Math.round(size * 0.7) }}>{emoji}</Text>
      </View>
      {live && <View style={{ position: 'absolute', right: -1, bottom: -1, width: dot, height: dot, borderRadius: dot / 2, backgroundColor: c.live, borderWidth: 2, borderColor: ring ?? c.bg }} />}
    </View>
  );
}
