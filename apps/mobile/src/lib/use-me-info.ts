import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadMe, type FriendId, type MeInfo } from './friend';
import { publishProfile } from './store';

const REFRESH_MS = 30_000;
interface Loaded { code: string; me: MeInfo; /** 받은 때 */ at: number }

/** 친구 탭, 친구 목록, 친구 화면이 같이 쓴다. 화면을 옮겨도 빈 화면부터 시작하지 않게 */
let last: Loaded | null = null;

async function fetchMe(id: FriendId): Promise<Loaded> {
  void publishProfile(); // 못 보낸 게 있으면 이때 다시
  last = { code: id.code, me: await loadMe(id), at: Date.now() };
  return last;
}

/** 내 정보와 친구들. 화면을 보는 동안 30초마다 새로 받는다 */
export function useMeInfo(id: FriendId | undefined) {
  const [data, setData] = useState<Loaded | null>(() => (last && last.code === id?.code ? last : null));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try { setData(await fetchMe(id)); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [id]);
  useFocusEffect(useCallback(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]));

  const patch = useCallback((p: Partial<MeInfo>) => setData((d) => d && { ...d, me: { ...d.me, ...p } }), []);
  return { me: data?.me ?? null, at: data?.at ?? 0, error, load, patch };
}
