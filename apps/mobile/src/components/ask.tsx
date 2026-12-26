import { useEffect, useState } from 'react';
import { Alert, BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Face, Fade, Pose, Scene, type FaceName } from '@/components/night';
import { Button, T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

/** 되돌릴 수 없거나 마음의 준비가 필요한 일 앞에 뜨는 화면. 짧은 알림은 그냥 Alert를 쓴다 */
export interface Question {
  title: string;
  body: string;
  art: { pose: 'look' | 'lie' | 'sit' } | { face: FaceName } | { icon: string };
  /** 위에서부터. 첫 번째가 크게 보인다. onPress가 없으면 그냥 닫는다 */
  acts: { title: string; kind?: 'go' | 'white' | 'plain'; onPress?: () => void }[];
}

const hosts = new Set<(q: Question) => void>();

/** 어디서든 부르면 뜬다. 달리는 화면은 따로 떠 있는 창이라 거기서는 AskSheet를 직접 그린다 */
export function ask(q: Question) {
  const [show] = hosts;
  if (show) show(q);
  else Alert.alert(q.title, q.body, q.acts.map((a) => ({ text: a.title, onPress: a.onPress })));
}

export function AskHost() {
  const [q, setQ] = useState<Question | null>(null);
  useEffect(() => {
    hosts.add(setQ);
    return () => { hosts.delete(setQ); };
  }, []);
  return q && <AskSheet q={q} onClose={() => setQ(null)} />;
}

export function AskSheet({ q, onClose }: { q: Question; onClose: () => void }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const size = Math.round(Math.min(260, height * 0.31));
  const at = { position: 'absolute', top: height * 0.15, left: (width - size) / 2 } as const;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);

  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      <Scene name="track" />
      {'pose' in q.art ? <Pose name={q.art.pose} size={size} style={at} />
        : <View style={at}>{'face' in q.art ? <Face name={q.art.face} size={size} /> : <Avatar icon={q.art.icon} code="" size={size} />}</View>}
      <Fade style={{ top: '40%', bottom: 0 }} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <T w="heavy" size={28} style={{ letterSpacing: -1 }}>{q.title}</T>
        <T w="semibold" size={17} style={{ lineHeight: 26, marginBottom: 14 }}>{q.body}</T>
        {q.acts.map((a, i) => (
          <Button key={a.title} kind={a.kind ?? (i ? 'plain' : 'go')} title={a.title} onPress={() => { onClose(); a.onPress?.(); }} />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, gap: 10 },
});
