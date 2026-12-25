import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { friendStats, type RunRecord } from '@mirun/pace-engine';

import { getSession, onSessionChange } from './cloud/auth';
import { cloudEnabled } from './cloud/supabase';
import { syncNow, syncStatus, type SyncStatus } from './cloud/sync';
import { friendEnabled, setProfile } from './friend';
import { clearLive, loadLive, type LiveRun } from './run-log';
import { DEFAULT_SETTINGS, loadRecords, loadSettings, saveSettings, type Settings } from './storage';

/** 설정과 기록 목록, 로그인 상태를 화면들이 같이 보는 아주 작은 저장소 */
interface AppData {
  ready: boolean;
  settings: Settings;
  records: RunRecord[];
  session: Session | null;
  syncing: boolean;
  sync: SyncStatus;
  /** 앱이 꺼져서 못 끝낸 러닝 */
  unfinished: LiveRun | null;
}

let state: AppData = { ready: false, settings: DEFAULT_SETTINGS, records: [], session: null, syncing: false, sync: { pending: 0 }, unfinished: null };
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

let listening = false;
export async function hydrate(): Promise<void> {
  // 로그인 상태나 동기화 정보를 못 읽어도 앱은 열려야 한다
  const [settings, records, session, sync] = await Promise.all([loadSettings(), loadRecords(), getSession().catch(() => null), syncStatus().catch((): SyncStatus => ({ pending: 0 }))]);
  await refreshUnfinished(); // 새 러닝을 시작할 수 있게 되기 전에 확인한다 (못 끝낸 기록을 덮어쓰지 않게)
  set({ ready: true, settings, records, session, sync });
  if (cloudEnabled && !listening) { // 기록을 전부 지운 뒤에도 불리므로 한 번만 건다
    listening = true;
    onSessionChange((s) => {
      const changed = s?.user.id !== state.session?.user.id;
      set({ session: s });
      if (changed) void cloudSync();
    });
    AppState.addEventListener('change', (s) => { if (s === 'active') void cloudSync(); });
  }
  void cloudSync();
  void publishProfile();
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
  void publishProfile();
}

let published = '';
let publishing: Promise<boolean> = Promise.resolve(true);
/** 친구에게 보일 아이콘과 기록 요약을 서버에 맞춘다. 바뀐 게 없으면 안 보낸다. 못 보냈으면 false (다음에 다시) */
export function publishProfile(): Promise<boolean> {
  // 켰다 껐다 해도 마지막 것이 남게 차례대로
  publishing = publishing.then(async () => {
    const { ready, settings, records } = state;
    if (!ready || !settings.friendId || !friendEnabled()) return true;
    const profile = { icon: settings.icon ?? '', stats: settings.shareStats ? friendStats(records, Date.now()) : null };
    const key = JSON.stringify([settings.friendId.code, profile]);
    if (key === published) return true;
    try { await setProfile(settings.friendId, profile); published = key; return true; } catch { return false; }
  });
  return publishing;
}

/** 못 끝낸 러닝이 남아 있는지 다시 본다. 이미 저장된 것이나 거의 안 뛴 것은 치운다 */
export async function refreshUnfinished(): Promise<void> {
  const live = await loadLive().catch(() => null);
  const useful = !!live && liveSummary(live).distanceM >= 50 && !(await loadRecords()).some((r) => r.id === live.meta.id);
  if (live && !useful) await clearLive().catch(() => undefined);
  set({ unfinished: useful ? live : null });
}

export function liveSummary(live: LiveRun): { distanceM: number; elapsedS: number } {
  for (let i = live.events.length - 1; i >= 0; i--) {
    const e = live.events[i]!;
    if (e[0] === 's') return { distanceM: e[2], elapsedS: e[1] };
  }
  return { distanceM: 0, elapsedS: 0 };
}

export async function dropUnfinished(): Promise<void> {
  await clearLive();
  set({ unfinished: null });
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
