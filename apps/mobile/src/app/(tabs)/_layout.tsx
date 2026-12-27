import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { friendEnabled } from '@/lib/friend';
import { font, usePalette } from '@/lib/theme';

const icon = (name: IconName) => function TabIcon({ color }: { color: ColorValue }) {
  return <Icon name={name} color={String(color)} />;
};
const ICONS = { today: icon('bolt'), history: icon('bars'), friends: icon('people'), me: icon('me') };

export default function TabsLayout() {
  const c = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.ink,
        tabBarInactiveTintColor: c.mute,
        tabBarStyle: { backgroundColor: c.bg, borderTopWidth: 0 },
        tabBarLabelStyle: { fontFamily: font.bold, fontSize: 12 },
        tabBarLabelPosition: 'below-icon',
      }}>
      <Tabs.Screen name="index" options={{ title: '오늘', tabBarIcon: ICONS.today }} />
      <Tabs.Screen name="history" options={{ title: '기록', tabBarIcon: ICONS.history }} />
      <Tabs.Screen name="friends" options={{ title: '친구', tabBarIcon: ICONS.friends, href: friendEnabled() ? undefined : null }} />
      <Tabs.Screen name="me" options={{ title: '나', tabBarIcon: ICONS.me }} />
    </Tabs>
  );
}
