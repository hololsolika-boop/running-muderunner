import { tr } from '@/lib/lang';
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
      <Tabs.Screen name="index" options={{ title: tr('오늘', "Today"), tabBarIcon: ICONS.today }} />
      <Tabs.Screen name="history" options={{ title: tr('기록', "History"), tabBarIcon: ICONS.history }} />
      <Tabs.Screen name="friends" options={{ title: tr('친구', "Friends"), tabBarIcon: ICONS.friends, href: friendEnabled() ? undefined : null }} />
      <Tabs.Screen name="me" options={{ title: tr('나', "Me"), tabBarIcon: ICONS.me }} />
    </Tabs>
  );
}
