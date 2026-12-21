import { useSyncExternalStore } from 'react';
import type { RunRecord } from '@mirun/pace-engine';

import { DEFAULT_SETTINGS, loadRecords, loadSettings, saveSettings, type Settings } from './storage';

/** 설정과 기록 목록을 화면들이 같이 보는 아주 작은 저장소 */
interface AppState {
  ready: boolean;
  settings: Settings;
  records: RunRecord[];
}

let state: AppState = { ready: false, settings: DEFAULT_SETTINGS, records: [] };
const listeners = new Set<() => void>();

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    () => state,
  );
}

export function getApp(): AppState {
  return state;
}

export async function hydrate(): Promise<void> {
  const [settings, records] = await Promise.all([loadSettings(), loadRecords()]);
  set({ ready: true, settings, records });
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...state.settings, ...patch };
  if (settings.voice === 'spicy' && !settings.adultConfirmed) settings.voice = 'roast';
  set({ settings });
  await saveSettings(settings);
}

export async function refreshRecords(): Promise<void> {
  set({ records: await loadRecords() });
}
