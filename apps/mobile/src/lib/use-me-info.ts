import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadMe, type FriendId, type MeInfo } from './friend';
import { getApp, publishProfile, updateSettings } from './store';

const REFRESH_MS = 30_000;
interface Loaded { code: string; me: MeInfo; /** 받은 때 */ at: number }

/** 친구 탭, 친구 목록, 친구 화면이 같이 쓴다. 화면을 옮겨도 빈 화면부터 시작하지 않게 */
let last: Loaded | null = null;

async function fetchMe(id: FriendId): Promise<Loaded> {
  void publishProfile(); // 못 보낸 게 있으면 이때 다시
  const before = getApp().settings.liveLink;
  last = { code: id.code, me: await loadMe(id), at: Date.now() };
  const { settings } = getApp();
  const { live } = last.me;
  // 새로 만들었는데 답을 못 받은 적이 있으면 여기서 맞춰진다. 받는 사이에 새로 만들었으면 그대로 둔다. 예전 서버는 이 값을 안 보낸다
  if (live !== undefined && settings.friendId?.code === id.code && settings.liveLink === before && (before ?? '') !== live) void updateSettings({ liveLink: live });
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
