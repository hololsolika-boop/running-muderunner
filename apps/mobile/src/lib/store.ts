import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { RunRecord } from '@mirun/pace-engine';

import { getSession, onSessionChange } from './cloud/auth';
import { cloudEnabled } from './cloud/supabase';
import { syncNow, syncStatus, type SyncStatus } from './cloud/sync';
import { DEFAULT_SETTINGS, loadRecords, loadSettings, saveSettings, type Settings } from './storage';

/** 설정과 기록 목록, 로그인 상태를 화면들이 같이 보는 아주 작은 저장소 */
interface AppData {
  ready: boolean;
  settings: Settings;
  records: RunRecord[];
  session: Session | null;
  syncing: boolean;
  sync: SyncStatus;
}

let state: AppData = { ready: false, settings: DEFAULT_SETTINGS, records: [], session: null, syncing: false, sync: { pending: 0 } };
const listeners = new Set<() => void>();

function set(patch: Partial<AppData>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function useApp(): AppData {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    () => state,
  );
}

export function getApp(): AppData {
  return state;
}

export async function hydrate(): Promise<void> {
  const [settings, records, session, sync] = await Promise.all([loadSettings(), loadRecords(), getSession(), syncStatus()]);
  set({ ready: true, settings, records, session, sync });
  if (cloudEnabled) {
    onSessionChange((s) => {
      const changed = s?.user.id !== state.session?.user.id;
      set({ session: s });
      if (changed) void cloudSync();
    });
    AppState.addEventListener('change', (s) => { if (s === 'active') void cloudSync(); });
  }
  void cloudSync();
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...state.settings, ...patch };
  if (settings.voice === 'spicy' && !settings.adultConfirmed) settings.voice = 'roast';
  set({ settings });
  await saveSettings(settings);
  if (patch.cloudBackup) void cloudSync();
}

export async function refreshRecords(): Promise<void> {
  set({ records: await loadRecords(), sync: await syncStatus() });
  void cloudSync();
}

/** 로그인돼 있고 백업이 켜져 있으면 보내고 받기. 실패해도 앱은 그대로 (다음에 다시) */
export async function cloudSync(force = false): Promise<void> {
  if (!state.session || (!state.settings.cloudBackup && !force)) return;
  set({ syncing: true });
  try {
    const { pulled } = await syncNow();
    if (pulled) set({ records: await loadRecords() });
  } catch {
    // lastError에 남는다
  } finally {
    set({ syncing: false, sync: await syncStatus() });
  }
}
