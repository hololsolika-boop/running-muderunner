import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { supabase } from './supabase';

export type OAuthProvider = 'google' | 'kakao';

/** 로그인 뒤 돌아올 주소: mirun://auth-callback (Supabase 대시보드 Redirect URLs에 등록) */
export const AUTH_REDIRECT = Linking.createURL('auth-callback');

function need() {
  if (!supabase) throw new Error('클라우드가 설정되지 않았어요.');
  return supabase;
}

export async function getSession(): Promise<Session | null> {
  if (!supabase) return null;
  return (await supabase.auth.getSession()).data.session;
}

export function onSessionChange(fn: (s: Session | null) => void): () => void {
  if (!supabase) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((_e, s) => fn(s));
  return () => data.subscription.unsubscribe();
}

export async function appleAvailable(): Promise<boolean> {
  return Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false));
}

/** iOS: 애플 로그인 시트 → Supabase에 ID 토큰 전달 (구글·카카오를 넣으면 애플 로그인도 꼭 있어야 함: App Store 4.8) */
export async function signInWithApple(): Promise<boolean> {
  const sb = need();
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!cred.identityToken) throw new Error('애플 로그인 토큰을 못 받았어요.');
    const { error } = await sb.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken });
    if (error) throw error;
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
}

/** 구글·카카오: 브라우저 로그인 → mirun://auth-callback?code=… → 세션 교환 (PKCE) */
export async function signInWithOAuth(provider: OAuthProvider): Promise<boolean> {
  const sb = need();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: AUTH_REDIRECT,
      skipBrowserRedirect: true,
      // 카카오는 이메일 동의를 비즈 앱에서만 받을 수 있어서 닉네임·프로필만 요청
      ...(provider === 'kakao' ? { scopes: 'profile_nickname profile_image' } : {}),
    },
  });
  if (error) throw error;
  const res = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT);
  if (res.type !== 'success') return false;
  const { queryParams } = Linking.parse(res.url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) {
    const msg = typeof queryParams?.error_description === 'string' ? queryParams.error_description : '로그인이 취소됐어요.';
    throw new Error(msg);
  }
  const ex = await sb.auth.exchangeCodeForSession(code, data.flowId ? { flowId: data.flowId } : undefined);
  if (ex.error) throw ex.error;
  return true;
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

/**
 * 계정 삭제 (App Store 5.1.1(v), Google Play 계정 삭제 정책: 앱 안에서 지울 수 있어야 함).
 * 서버의 delete_my_account()가 내 러닝 기록과 계정을 함께 지운다.
 */
export async function deleteAccount(): Promise<void> {
  const sb = need();
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut().catch(() => undefined);
}

export function describeUser(s: Session | null): string {
  if (!s) return '';
  const u = s.user;
  const provider = (u.app_metadata?.provider as string | undefined) ?? '';
  const name = (u.user_metadata?.name as string | undefined) ?? (u.user_metadata?.nickname as string | undefined) ?? u.email ?? '';
  const via = { apple: '애플', google: '구글', kakao: '카카오' }[provider] ?? provider;
  return [name, via && `${via} 로그인`].filter(Boolean).join(' · ');
}
