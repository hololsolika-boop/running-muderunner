import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Plan, RunEvent } from '@mirun/pace-engine';

import type { Settings } from './storage';

/**
 * 달리는 중 10초마다, 그리고 앱이 뒤로 갈 때 기기에 저장하는 기록. 앱이 꺼지거나 배터리가 나가도 여기서 되살린다.
 * 전체를 매번 다시 쓰지 않고 새로 생긴 만큼만 새 칸에 덧붙인다 (오래 뛰어도 저장이 안 느려지게).
 */
const PREFIX = 'mirun:live:';
const K_META = `${PREFIX}meta`;
const kChunk = (id: string, n: number) => `${PREFIX}${id}:${n}`;
const FLUSH_MS = 10_000;
const READ_AT_ONCE = 50;

export interface LiveMeta {
  v: 1;
  id: string;
  startedAt: number;
  startHour: number;
  plan: Plan;
  /** 코치를 똑같이 다시 만드는 데 필요한 것만 */
  settings: Pick<Settings, 'profile' | 'voice' | 'intervals' | 'hills'>;
  /** 방해받으며 뛰기로 시작했는지 */
  open?: boolean;
}

export interface LiveRun {
  meta: LiveMeta;
  events: RunEvent[];
  /** 이어서 쓸 칸 번호 */
  next: number;
}

// 저장소 작업은 부른 순서대로 하나씩 (지우기와 새로 쓰기가 엇갈리지 않게)
let queue: Promise<unknown> = Promise.resolve();
function inOrder<R>(fn: () => Promise<R>): Promise<R> {
  const p = queue.then(fn, fn);
  queue = p.catch(() => undefined);
  return p;
}

async function removeAll(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

export function clearLive(): Promise<void> {
  return inOrder(removeAll);
}

/** 끝내지 못한 러닝이 있으면 읽어 온다 */
export function loadLive(): Promise<LiveRun | null> {
  return inOrder(async () => {
    const raw = await AsyncStorage.getItem(K_META);
    if (!raw) return null;
    try {
      const meta = JSON.parse(raw) as LiveMeta;
      if (meta.v !== 1) throw new Error('version');
      const events: RunEvent[] = [];
      let next = 0;
      for (;;) {
        const rows = await AsyncStorage.multiGet(Array.from({ length: READ_AT_ONCE }, (_, i) => kChunk(meta.id, next + i)));
        const end = rows.findIndex(([, v]) => v === null);
        for (const [, v] of end < 0 ? rows : rows.slice(0, end)) {
          for (const e of JSON.parse(v!) as RunEvent[]) events.push(e);
          next++;
        }
        if (end >= 0) return { meta, events, next };
      }
    } catch {
      await removeAll(); // 못 읽는 기록은 다시 시도해도 못 읽는다
      return null;
    }
  });
}

export class RunLog {
  private buf: RunEvent[] = [];
  private lastFlush = Date.now();
  private closed = false;
  private metaSaved = false;

  /** next: 되살린 러닝이면 이어서 쓸 칸 번호 */
  constructor(private meta: LiveMeta, private next = 0) {
    if (next === 0) void inOrder(async () => { await removeAll(); await this.writeMeta(); }).catch(() => undefined);
    else this.metaSaved = true;
  }

  private async writeMeta(): Promise<void> {
    if (this.metaSaved || this.closed) return;
    await AsyncStorage.setItem(K_META, JSON.stringify(this.meta));
    this.metaSaved = true;
  }

  add(e: RunEvent): void {
    if (this.closed) return;
    this.buf.push(e);
    if (Date.now() - this.lastFlush >= FLUSH_MS) this.flush();
  }

  flush(): void {
    this.lastFlush = Date.now();
    void inOrder(async () => {
      if (this.closed || !this.buf.length) return;
      const batch = this.buf;
      this.buf = [];
      try {
        await this.writeMeta();
        await AsyncStorage.setItem(kChunk(this.meta.id, this.next), JSON.stringify(batch));
        this.next++;
      } catch {
        this.buf = [...batch, ...this.buf]; // 다음 번에 같은 칸에 다시
      }
    });
  }

  /** 저장을 마쳤거나 버렸을 때 */
  clear(): Promise<void> {
    this.closed = true;
    this.buf = [];
    return clearLive();
  }
}
