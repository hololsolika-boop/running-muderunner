import '@/lib/location'; // 백그라운드 위치 작업을 앱 시작 때 등록

import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { hydrate, useApp } from '@/lib/store';
import { FONT_FILES } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const [fontsLoaded] = useFonts(FONT_FILES);
  const { ready } = useApp();

  useEffect(() => { void hydrate(); }, []);
  useEffect(() => { if (fontsLoaded && ready) void SplashScreen.hideAsync(); }, [fontsLoaded, ready]);

  if (!fontsLoaded || !ready) return null;
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="run" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="history/[id]" options={{ headerShown: true, title: '기록', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="sticker/[id]" options={{ headerShown: true, title: '인스타 스티커', headerBackTitle: '뒤로' }} />
      </Stack>
    </ThemeProvider>
  );
}
