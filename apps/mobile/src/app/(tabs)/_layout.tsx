import { Tabs } from 'expo-router/js-tabs';

import { friendEnabled } from '@/lib/friend';
import { font, usePalette } from '@/lib/theme';

export default function TabsLayout() {
  const c = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.acc,
        tabBarInactiveTintColor: c.mute,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line },
        tabBarLabelStyle: { fontFamily: font.bold, fontSize: 14 },
        tabBarIconStyle: { display: 'none' },
        tabBarLabelPosition: 'beside-icon',
      }}>
      <Tabs.Screen name="index" options={{ title: '오늘' }} />
      <Tabs.Screen name="history" options={{ title: '기록' }} />
      <Tabs.Screen name="friends" options={{ title: '친구', href: friendEnabled() ? undefined : null }} />
      <Tabs.Screen name="me" options={{ title: '나' }} />
    </Tabs>
  );
}
