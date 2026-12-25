import { stopStaleTracking } from '@/lib/location'; // 백그라운드 위치 작업을 앱 시작 때 등록

import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Intro } from '@/components/intro';
import { ProfileSetup } from '@/components/profile-setup';
import { Welcome } from '@/components/welcome';
import { hydrate, useApp } from '@/lib/store';
import { FONT_FILES } from '@/lib/theme';
import { configureAudio } from '@/lib/voice';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts(FONT_FILES);
  const { ready } = useApp();

  useEffect(() => { void stopStaleTracking(); void configureAudio(); void hydrate(); }, []);
  const loaded = fontsLoaded && ready;
  const [introDone, setIntroDone] = useState(false);
  const hideNative = useCallback(() => { void SplashScreen.hideAsync(); }, []);
  const endIntro = useCallback(() => setIntroDone(true), []);
  useEffect(() => { if (loaded) hideNative(); }, [loaded, hideNative]); // 로딩 그림을 못 읽어도 앱은 열리게

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {loaded && <Screens />}
      {loaded && <ProfileSetup />}
      {loaded && <Welcome />}
      {!(loaded && introDone) && <Intro onShown={hideNative} onDone={endIntro} />}
    </View>
  );
}

/** 앱은 언제나 검은 바탕 (lib/theme.ts) */
const NIGHT = { ...DarkTheme, colors: { ...DarkTheme.colors, background: '#000000', card: '#000000', text: '#ffffff', border: '#000000' } };

function Screens() {
  return (
    <ThemeProvider value={NIGHT}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="run" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="history/[id]" options={{ headerShown: true, title: '기록', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="invite" options={{ headerShown: true, title: '페이스 바꾸기 링크', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="qr" options={{ headerShown: true, title: 'QR로 친구 추가', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="theme/[id]" options={{ headerShown: true, title: 'AI 추천', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="friend/index" options={{ headerShown: true, title: '친구 목록', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="friend/[code]" options={{ headerShown: true, title: '친구', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="profile" options={{ headerShown: true, title: '내 프로필', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="control/[code]" options={{ headerShown: true, title: '페이스 바꾸기', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="sticker/[id]" options={{ headerShown: true, title: '인스타 스티커', headerBackTitle: '뒤로' }} />
      </Stack>
    </ThemeProvider>
  );
}

/** 화면을 그리다 오류가 나면 앱이 꺼지는 대신 내용을 보여 준다 (캡처해서 보내기 좋게) */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ScrollView style={{ backgroundColor: '#000000' }} contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 12 }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: '#ffffff' }}>앱 오류</Text>
      <Text style={{ color: '#ffffff' }}>이 화면을 캡처해서 보내 주세요.</Text>
      <Text selectable style={{ fontFamily: 'monospace', fontSize: 12, color: '#ffffff' }}>{`${error.name}: ${error.message}\n\n${(error.stack ?? '').split('\n').slice(0, 8).join('\n')}`}</Text>
      <Text onPress={() => void retry()} style={{ fontSize: 16, fontWeight: '700', color: '#FF5A1F', marginTop: 12 }}>다시 시도</Text>
    </ScrollView>
  );
}
