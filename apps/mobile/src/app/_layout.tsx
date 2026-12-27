import { tr } from '@/lib/lang';
import { stopStaleTracking } from '@/lib/location'; // 백그라운드 위치 작업을 앱 시작 때 등록

import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { AskHost } from '@/components/ask';
import { Consent } from '@/components/consent';
import { Intro } from '@/components/intro';
import { Pose } from '@/components/night';
import { ProfileSetup } from '@/components/profile-setup';
import { Welcome } from '@/components/welcome';
import { hydrate, useApp } from '@/lib/store';
import { font, FONT_FILES } from '@/lib/theme';
import { configureAudio } from '@/lib/voice';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const { ready } = useApp();

  useEffect(() => { void stopStaleTracking(); void configureAudio(); void hydrate(); }, []);
  const loaded = (fontsLoaded || !!fontError) && ready; // 글꼴을 못 읽으면 기본 글꼴로라도 연다
  const [introDone, setIntroDone] = useState(false);
  const hideNative = useCallback(() => { void SplashScreen.hideAsync(); }, []);
  const endIntro = useCallback(() => setIntroDone(true), []);
  useEffect(() => { if (loaded) hideNative(); }, [loaded, hideNative]); // 로딩 그림을 못 읽어도 앱은 열리게

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {loaded && <Screens />}
      {loaded && <AskHost />}
      {loaded && <ProfileSetup />}
      {loaded && <Welcome />}
      {loaded && <Consent />}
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
      <Stack screenOptions={{ headerShown: false, headerTintColor: '#ffffff', headerTitleStyle: { fontFamily: font.heavy, fontSize: 18 }, headerShadowVisible: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="run" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="history/[id]" options={{ headerShown: true, title: tr('기록', "History"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="invite" options={{ headerShown: true, title: tr('페이스 바꾸기 링크', "Pace link"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="qr" options={{ headerShown: true, title: tr('QR로 친구 추가', "Add by QR"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="theme/[id]" options={{ headerShown: true, title: tr('AI 추천', "AI Pick"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="friend/index" options={{ headerShown: true, title: tr('친구 목록', "Friends"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="friend/[code]" options={{ headerShown: true, title: tr('친구', "Friend"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="profile" options={{ headerShown: true, title: tr('내 프로필', "My profile"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="control/[code]" options={{ headerShown: true, title: tr('페이스 바꾸기', "Change the pace"), headerBackTitle: tr('뒤로', "Back") }} />
        <Stack.Screen name="sticker/[id]" options={{ headerShown: true, title: tr('인스타 스티커', "Instagram sticker"), headerBackTitle: tr('뒤로', "Back") }} />
      </Stack>
    </ThemeProvider>
  );
}

/** 화면을 그리다 오류가 나면 앱이 꺼지는 대신 내용을 보여 준다 (캡처해서 보내기 좋게) */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ScrollView style={{ backgroundColor: '#000000' }} contentContainerStyle={{ padding: 24, paddingTop: 90, gap: 14 }}>
      <Pose name="lie" size={220} style={{ alignSelf: 'center' }} />
      <Text style={{ fontSize: 34, fontWeight: '800', color: '#ffffff' }}>{tr('앱이 넘어졌어요', "The app tripped")}</Text>
      <Text style={{ fontSize: 17, lineHeight: 25, color: '#ffffff' }}>{tr('이 화면을 캡처해서 보내 주세요. 저장된 기록은 폰에 그대로 있어요.', "Please screenshot this and send it to us. Your saved runs are safe on your phone.")}</Text>
      <Text selectable style={{ fontFamily: 'monospace', fontSize: 12, color: '#ffffff', backgroundColor: '#1f1f1f', borderRadius: 14, padding: 14 }}>{`${error.name}: ${error.message}\n\n${(error.stack ?? '').split('\n').slice(0, 8).join('\n')}`}</Text>
      <Text accessibilityRole="button" onPress={() => void retry()} style={{ fontSize: 20, fontWeight: '800', color: '#000000', backgroundColor: '#ff5a1f', borderRadius: 18, overflow: 'hidden', textAlign: 'center', paddingVertical: 17 }}>{tr('다시 시도', "Try again")}</Text>
    </ScrollView>
  );
}
