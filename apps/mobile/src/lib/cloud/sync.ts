import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteRunLocal, loadRecords, loadRun, saveRunLocal, type SavedRun } from '../storage';
import { supabase } from './supabase';

/**
 * 러닝 기록 클라우드 백업. 기기 저장이 원본이고, 클라우드는 백업 + 기기 바꿀 때 옮기기용.
 *
 * - 저장/삭제할 때마다 '보낼 목록'에 적어 두고, 로그인돼 있고 백업이 켜져 있으면 바로 보낸다.
 * - 실패하면(오프라인 등) 목록에 남아 있다가 다음 동기화 때 다시 보낸다.
 * - 받아올 때는 서버에서 마지막으로 받은 시각 이후 바뀐 것만 받는다. 지운 기록은 deleted=true로 남겨 다른 기기에서도 지운다.
 */

const K_SYNC = 'mirun:sync:v1';

interface SyncMeta {
  /** 서버에 아직 안 보낸 기록 id */
  dirty: string[];
  /** 서버에서 지워야 하는 기록 id */
  deleted: string[];
  /** 서버에서 마지막으로 받은 updated_at (ISO) */
  pulledAt?: string;
  /** 이 메타가 누구 계정 기준인지 (로그인 계정이 바뀌면 처음부터) */
  userId?: string;
  lastSyncAt?: number;
  lastError?: string;
}

async function readMeta(): Promise<SyncMeta> {
  const raw = await AsyncStorage.getItem(K_SYNC);
  return raw ? (JSON.parse(raw) as SyncMeta) : { dirty: [], deleted: [] };
}
async function writeMeta(m: SyncMeta) {
  await AsyncStorage.setItem(K_SYNC, JSON.stringify(m));
}
const uniq = (xs: string[]) => [...new Set(xs)];

let queue: Promise<unknown> = Promise.resolve();
/** 메타는 늘 최신 것을 읽어서 고친다, 한 번에 하나씩. 동기화 중에 끝난 러닝이 '보낼 목록'에서 빠지지 않게 */
function updateMeta(fn: (m: SyncMeta) => SyncMeta): Promise<SyncMeta> {
  const p = queue.then(async () => {
    const m = fn(await readMeta());
    await writeMeta(m);
    return m;
  });
  queue = p.catch(() => undefined);
  return p;
}

export async function markDirty(id: string) {
  await updateMeta((m) => ({ ...m, dirty: uniq([...m.dirty, id]), deleted: m.deleted.filter((x) => x !== id) }));
}
export async function markDeleted(id: string) {
  await updateMeta((m) => ({ ...m, dirty: m.dirty.filter((x) => x !== id), deleted: uniq([...m.deleted, id]) }));
}

export interface SyncStatus {
  pending: number;
  lastSyncAt?: number;
  lastError?: string;
}
export async function syncStatus(): Promise<SyncStatus> {
  const m = await readMeta();
  return { pending: m.dirty.length + m.deleted.length, lastSyncAt: m.lastSyncAt, lastError: m.lastError };
}

/** 계정 삭제·로그아웃 뒤: 다음 로그인 때 기기 기록을 전부 다시 올리도록 */
export async function resetSync() {
  const ids = (await loadRecords()).map((r) => r.id);
  await updateMeta(() => ({ dirty: ids, deleted: [] }));
}

let running: Promise<{ pulled: number }> | null = null;

/** 보내고 받기. 동시에 여러 번 불러도 한 번만 돈다. 폰에서 바뀐(받았거나 지운) 기록 수를 돌려준다 */
export function syncNow(): Promise<{ pulled: number }> {
  running ??= doSync().finally(() => { running = null; });
  return running;
}

async function doSync(): Promise<{ pulled: number }> {
  if (!supabase) return { pulled: 0 };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { pulled: 0 };
  const uid = session.user.id;
  let m = await readMeta();
  if (m.userId !== uid) {
    // 처음 로그인했거나 다른 계정: 기기 기록 전부 올리고 서버 것 전부 받기
    const ids = (await loadRecords()).map((r) => r.id);
    m = await updateMeta((x) => ({ dirty: uniq([...x.dirty, ...ids]), deleted: [], userId: uid }));
  }
  /** 그 사이 로그아웃했거나 계정이 바뀌었으면 손대지 않는다 */
  const patch = (fn: (x: SyncMeta) => Partial<SyncMeta>) => updateMeta((x) => (x.userId === uid ? { ...x, ...fn(x) } : x));
  try {
    // 1) 보내기
    for (const id of m.dirty) {
      const run = await loadRun(id);
      if (run) {
        const { error } = await supabase.from('runs').upsert({
          id, user_id: uid, started_at: new Date(run.record.startedAt).toISOString(),
          distance_m: Math.round(run.record.distanceM), duration_s: Math.round(run.record.durationS),
          data: run, deleted: false,
        });
        if (error) throw error;
      }
      await patch((x) => ({ dirty: x.dirty.filter((y) => y !== id) }));
    }
    const gone = (await readMeta()).deleted;
    if (gone.length) {
      const { error } = await supabase.from('runs').update({ deleted: true, data: null }).in('id', gone);
      if (error) throw error;
      await patch((x) => ({ deleted: x.deleted.filter((y) => !gone.includes(y)) }));
    }

    // 2) 받기 (바뀐 것만, 1000개씩)
    let pulled = 0;
    let pulledAt = m.pulledAt;
    const local = new Set((await loadRecords()).map((r) => r.id));
    for (;;) {
      let q = supabase.from('runs').select('id, deleted, updated_at').order('updated_at', { ascending: true }).limit(1000);
      if (pulledAt) q = q.gt('updated_at', pulledAt);
      const { data: rows, error } = await q;
      if (error) throw error;
      if (!rows?.length) break;
      const want = rows.filter((r) => !r.deleted && !local.has(r.id as string)).map((r) => r.id as string);
      for (const r of rows) if (r.deleted && local.has(r.id as string)) { await deleteRunLocal(r.id as string); local.delete(r.id as string); pulled++; }
      for (let i = 0; i < want.length; i += 50) {
        const { data: full, error: e2 } = await supabase.from('runs').select('data').in('id', want.slice(i, i + 50));
        if (e2) throw e2;
        for (const f of full ?? []) if (f.data) { await saveRunLocal(f.data as SavedRun); pulled++; }
      }
      pulledAt = rows[rows.length - 1]!.updated_at as string;
      await patch(() => ({ pulledAt }));
      if (rows.length < 1000) break;
    }
    await patch(() => ({ lastSyncAt: Date.now(), lastError: undefined }));
    return { pulled };
  } catch (e) {
    await patch(() => ({ lastError: (e as Error).message ?? String(e) }));
    throw e;
  }
}
