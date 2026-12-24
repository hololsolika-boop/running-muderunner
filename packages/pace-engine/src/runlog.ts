import type { LiveCoach } from './coach';
import type { AltSource } from './grade';
import type { Cue, FriendMove } from './types';

/**
 * 달리는 동안 일어난 일의 기록. 앱이 갑자기 꺼져도 이걸 새 코치에게 처음부터 다시 들려주면
 * (코치는 시계도 진짜 난수도 안 쓰므로) 꺼지기 직전 상태가 그대로 돌아온다.
 */
export type RunEvent =
  /** 코치에 넣은 샘플: 경과 초, 거리(m), 고도 */
  | ['s', number, number, number?, AltSource?]
  /** 지도 경로의 점: 위도, 경도, 경과 초, 정확도, 고도 */
  | ['p', number, number, number, number | null, number?, AltSource?]
  /** 일시정지했다가 다시 출발 */
  | ['b']
  /** 받아들여진 친구 조종 */
  | ['f', FriendMove, string];

export interface Replayed {
  t: number;
  d: number;
  track: Array<Array<{ lat: number; lng: number; t: number; alt?: number; acc?: number }>>;
  altPoints: { baro: number; all: number };
  cues: Cue[];
}

/** 갓 만든 코치에 기록을 다시 들려준다. 말할 것(cues)은 소리 내지 않고 돌려주기만 한다 */
export function replay(coach: LiveCoach, events: readonly RunEvent[]): Replayed {
  const out: Replayed = { t: 0, d: 0, track: [[]], altPoints: { baro: 0, all: 0 }, cues: coach.start() };
  for (const e of events) {
    if (e[0] === 's') {
      out.t = e[1]; out.d = e[2];
      out.cues.push(...coach.push({ t: e[1], d: e[2], ...(e[3] === undefined ? {} : { alt: e[3], altSource: e[4] }) }));
    } else if (e[0] === 'p') {
      const [, lat, lng, t, acc, alt, src] = e;
      out.track[out.track.length - 1]!.push({ lat, lng, t, ...(alt === undefined ? {} : { alt }), ...(acc === null ? {} : { acc }) });
      if (alt !== undefined) { out.altPoints.all++; if (src === 'baro') out.altPoints.baro++; }
    } else if (e[0] === 'b') {
      coach.breakTrack();
      out.track.push([]);
    } else {
      out.cues.push(...coach.friend(e[1], e[2]).cues);
    }
  }
  return out;
}
