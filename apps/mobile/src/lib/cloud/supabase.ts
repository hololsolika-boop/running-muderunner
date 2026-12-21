import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

/**
 * 로그인 + 러닝 기록 클라우드 백업 (Supabase).
 *
 * 앱은 '내 폰이 먼저'(local-first)다. 로그인은 선택이고, 로그인 안 해도 모든 기능이 된다.
 * 키가 없으면(supabase = null) 계정 메뉴가 숨겨지고 앱은 지금처럼 기기에만 저장한다.
 *
 * EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY(publishable/anon 키)는 앱에 들어가도 되는 공개 키다.
 * 데이터는 Row Level Security로 본인 것만 읽고 쓸 수 있다 (supabase/migrations/0001_init.sql).
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  : null;

export const cloudEnabled = supabase !== null;

// 앱이 앞에 있을 때만 토큰을 갱신 (Supabase가 React Native에 권하는 방식)
if (supabase) {
  AppState.addEventListener('change', (s) => {
    if (s === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
