import * as Haptics from 'expo-haptics';
import {
  AltitudeTrack, beatFor, climb, createPaceEngine, GEAR_INFO, hillPace, roast,
  type BeatChoice, type Cue, type Effort, type FriendMove, type LiveCoach, type LiveState, type PaceEngine, type Plan, type RunRecord, type RunReport,
} from '@mirun/pace-engine';

import { watchAltitude } from './barometer';
import { BeatPlayer } from './beats';
import { friendEnabled, RunRoom, type CrewInfo, type FriendId, type RunnerState } from './friend';

import { distanceM, onFixes, requestPermissions, startTracking, stopTracking, type Fix, type TrackingMode } from './location';
import { saveRun, type SavedRun, type Settings, type SpokenLine, type TrackPoint } from './storage';
import { TtsSpeaker, configureAudio } from './voice';


/**
 * 러닝 한 번. 화면과 상관없이 살아 있어야 해서(화면 꺼짐·백그라운드) 모듈 싱글턴으로 둔다.
 *
 * GPS 점 → 거리 누적(튐·제자리 흔들림 거르기) → coach.push({t, d}) → 음성/진동.
 * t는 일시정지를 뺀 경과 초. 백그라운드에서는 타이머가 안 돌기 때문에 GPS 점의 시각으로 t를 계산한다.
 */
export type RunStatus = 'ready' | 'running' | 'paused' | 'finished';

export interface RunSnapshot {
  /** 코치 소리를 껐는지 */
  muted: boolean;
  status: RunStatus;
  elapsedS: number;
  distanceM: number;
  live: LiveState;
  track: TrackPoint[][];
  lastCue: Cue | null;
  trackingMode: TrackingMode | null;
  /** GPS 신호가 약하거나 아직 못 잡음 (실내 등: 정확한 점이 6초 넘게 없음) */
  gpsWeak: boolean;
  /** 정확도와 상관없이 가장 최근 위치. 실내에서도 지도에 대략적인 내 위치를 보여 주는 데 쓴다 (거리 계산엔 안 씀) */
  here: { lat: number; lng: number; acc: number | null } | null;
  planDone: boolean;
  error?: string;
  /** 기어별 비트 (꺼져 있으면 null) */
  beat: BeatChoice | null;
  /** 링크로 들어온 사람들 (링크를 안 열었으면 null) */
  crew: CrewInfo | null;
  /** 친구 조종을 열 수 있는지 (미친 페이스 룰렛 + 서버 주소 설정됨) */
  friendAvailable: boolean;
  /** 마지막 친구 조종 (화면 표시용) */
  lastFriend: { name: string; move: FriendMove; text: string } | null;
}

const MAX_ACCURACY_M = 35;
const MAX_SPEED = 11; // m/s

export class RunSession {
  readonly plan: Plan;
  readonly coach: LiveCoach;
  readonly startedAt = Date.now();
  readonly id = `${this.startedAt.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  private engine: PaceEngine;
  private speaker: TtsSpeaker | null = null;
  private muted = false;
  private status: RunStatus = 'ready';
  private activeMs = 0;
  private resumedAt = 0;
  private dist = 0;
  private lastFix: Fix | null = null;
  private lastFixAt = 0;
  private here: RunSnapshot['here'] = null;
  private lastPushT = -1;
  private track: TrackPoint[][] = [[]];
  private altitude = new AltitudeTrack();
  private stopBaro: (() => void) | null = null;
  /** 고도를 기압계로 잰 점과 전체 점 수. 거의 기압계면 작은 오르내림도 센다 */
  private altPoints = { baro: 0, all: 0 };
  private lines: SpokenLine[] = [];
  private lastCue: Cue | null = null;
  private mode: TrackingMode | null = null;
  private planDone = false;
  private beats: BeatPlayer | null = null;
  private room: RunRoom | null = null;
  private lastFriend: RunSnapshot['lastFriend'] = null;
  private error?: string;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snap: RunSnapshot;

  constructor(plan: Plan, private settings: Settings, history: RunRecord[]) {
    this.plan = plan;
    this.muted = !!settings.muted;
    this.engine = createPaceEngine(settings.profile, history);
    this.coach = this.engine.coach(plan, {
      voice: settings.voice === 'spicy' && !settings.adultConfirmed ? 'roast' : settings.voice,
      corrector: { intervals: settings.intervals },
      startHour: new Date().getHours(),
      hills: settings.hills,
    });
    this.snap = this.makeSnapshot();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  getSnapshot = () => this.snap;

  async start(): Promise<void> {
    if (this.status !== 'ready') return;
    const perm = await requestPermissions();
    if (!perm.ok) {
      this.error = '위치 권한이 있어야 기록할 수 있어요. 설정에서 위치를 허용해 주세요.';
      this.changed();
      return;
    }
    // 비트·효과음이 하나라도 울리기 전에 '다른 앱 음악과 섞기' 모드를 먼저 건다 (안 그러면 음악이 멈춤)
    await configureAudio();
    if (this.settings.beats) {
      this.beats = new BeatPlayer();
      this.beats.init();
    }
    const tts = new TtsSpeaker({ earcons: this.settings.earcons, voiceId: this.settings.voiceId, muted: this.muted, onTalk: (on) => this.beats?.duck(on) });
    this.speaker = tts;
    await tts.init();
    // 기압계 권한 창이나 응답을 기다리느라 러닝 시작이 늦어지지 않게 따로 켠다
    void watchAltitude((alt) => this.altitude.onBaro(alt, Date.now())).then((stop) => {
      if (this.status === 'finished') stop();
      else this.stopBaro = stop;
    });
    this.unsub = onFixes((fixes) => this.onFixes(fixes));
    this.mode = await startTracking(perm.background);
    this.status = 'running';
    this.resumedAt = Date.now();
    this.handle(this.coach.start());
    this.ticker = setInterval(() => this.push(this.elapsedAt(Date.now())), 1000);
    if (this.settings.friendLive && this.settings.friendId) this.openLink(this.settings.friendId);
    this.changed();
  }

  pause(): void {
    if (this.status !== 'running') return;
    this.activeMs += Date.now() - this.resumedAt;
    this.status = 'paused';
    this.beats?.pause();
    this.lastFix = null;
    this.track.push([]);
    this.changed();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.resumedAt = Date.now();
    this.status = 'running';
    this.altitude.breakTrack();
    this.coach.breakTrack();
    this.beats?.resume();
    this.changed();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.speaker?.setMuted(muted);
    this.changed();
  }

  /** 이번 러닝 동안 내 링크를 연다. 열기 전에는 들어온 사람에게 안 뛰는 중으로 보인다 */
  openLink(id: FriendId): void {
    if (this.room || this.status === 'finished' || !this.friendAvailable()) return;
    this.room = new RunRoom(id, this.id, (move, name) => this.onFriendPress(move, name), () => this.changed());
    this.changed();
  }

  closeLink(): void {
    this.room?.end();
    this.room = null;
    this.changed();
  }

  /** 마지막으로 바꾼 사람을 이번 러닝 동안 막는다 */
  blockLast(): void { this.room?.blockLast(); }

  private friendAvailable() {
    return this.plan.mode === 'chaos' && friendEnabled();
  }

  private onFriendPress(move: FriendMove, name: string): { ok: boolean; text: string } {
    if (this.status !== 'running') return { ok: false, text: roast.FRIEND_REFUSAL.paused };
    const res = this.coach.friend(move, name);
    if (res.ok) {
      this.lastFriend = { name, move, text: res.text };
      this.handle(res.cues);
    }
    this.changed();
    return { ok: res.ok, text: res.text };
  }

  /** 러닝 끝. 저장하고 결과를 돌려준다 */
  async finish(effort?: Effort): Promise<{ saved: SavedRun; report: RunReport } | null> {
    if (this.status === 'running') this.pause();
    this.status = 'finished';
    this.teardown();
    this.changed();
    if (this.dist < 50) return null; // 50m도 안 뛰었으면 저장 안 함
    const minStepM = this.altPoints.baro > this.altPoints.all * 0.9 ? 1.5 : 3; // GPS 고도는 많이 흔들린다
    const climbs = this.track.map((seg) => climb(seg.map((p) => p.alt), minStepM));
    const { record, report } = this.engine.complete(this.coach, {
      id: this.id,
      startedAt: this.startedAt,
      effort,
      elevationGainM: Math.round(climbs.reduce((a, x) => a + x.gainM, 0)),
      elevationLossM: Math.round(climbs.reduce((a, x) => a + x.lossM, 0)),
    });
    const saved: SavedRun = {
      record,
      report,
      track: this.track.filter((s) => s.length > 0),
      planType: this.plan.type,
      mode: this.plan.mode,
      voice: this.settings.voice,
      lines: this.lines,
    };
    await saveRun(saved);
    return { saved, report };
  }

  /** 저장 안 하고 버리기 */
  discard(): void {
    this.status = 'finished';
    this.teardown();
    this.changed();
  }

  private teardown() {
    this.room?.end();
    this.room = null;
    this.beats?.stop();
    this.beats = null;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.unsub?.();
    this.unsub = null;
    this.stopBaro?.();
    this.stopBaro = null;
    void stopTracking();
    this.speaker?.stop();
    this.speaker = null;
  }

  private elapsedAt(ts: number): number {
    if (this.status !== 'running') return this.activeMs / 1000;
    return (this.activeMs + Math.max(0, ts - this.resumedAt)) / 1000;
  }

  private onFixes(fixes: Fix[]) {
    if (this.status !== 'running') return;
    for (const f of fixes) {
      if (f.ts < this.resumedAt) continue;
      this.here = { lat: f.lat, lng: f.lng, acc: f.acc ?? null };
      if (f.acc != null && f.acc > MAX_ACCURACY_M) continue;
      this.lastFixAt = Date.now();
      const t = this.elapsedAt(f.ts);
      const prev = this.lastFix;
      if (prev) {
        const dd = distanceM(prev, f);
        const dt = (f.ts - prev.ts) / 1000;
        if (dt <= 0) continue;
        if (dd / dt > MAX_SPEED) continue; // GPS 튐
        // 제자리 흔들림: 정확도에 비해 너무 조금 움직였으면 다음 점까지 모아서 본다
        if (dd < Math.min(4, (f.acc ?? 10) * 0.25)) continue;
        this.dist += dd;
      }
      this.lastFix = f;
      const alt = this.altitude.at(f.alt, f.ts);
      if (alt) { this.altPoints.all++; if (alt.source === 'baro') this.altPoints.baro++; }
      this.track[this.track.length - 1]!.push({
        lat: f.lat, lng: f.lng, t: Math.round(t * 10) / 10,
        alt: alt ? Math.round(alt.alt * 10) / 10 : undefined, acc: f.acc != null ? Math.round(f.acc) : undefined,
      });
      this.push(t, alt);
    }
    this.changed();
  }

  private push(t: number, alt: ReturnType<AltitudeTrack['at']> = null) {
    if (this.status !== 'running') return;
    if (t <= this.lastPushT) return;
    this.lastPushT = t;
    this.handle(this.coach.push({ t, d: this.dist, ...(alt ? { alt: alt.alt, altSource: alt.source } : {}) }));
    this.changed();
  }

  private handle(cues: Cue[]) {
    for (const c of cues) {
      this.lastCue = c;
      if (c.speak) this.lines.push({ t: Math.round(c.t), text: c.text, type: c.type, mood: c.mood });
      if (c.type === 'finish') this.planDone = true;
      if (c.type === 'too_fast' || c.type === 'too_slow') void Haptics.impactAsync(c.type === 'too_fast' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      else if (c.type === 'friend') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      else if (c.type === 'segment_start' || c.type === 'finish') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      this.speaker?.say(c);
    }
  }

  private changed() {
    this.snap = this.makeSnapshot();
    this.syncBeat();
    this.syncFriend();
    this.listeners.forEach((fn) => fn());
  }

  private syncBeat() {
    if (!this.beats || this.status !== 'running') return;
    const live = this.snap.live;
    this.beats.set(beatFor(live.segment, live.targetPace));
    this.snap.beat = this.beats.choice;
  }

  private syncFriend() {
    if (!this.room || this.status === 'finished') return;
    const live = this.snap.live;
    const st = this.coach.friendStatus();
    const why = (r: typeof st.attack) => (r ? roast.fill(roast.FRIEND_REFUSAL[r], { s: st.waitS }) : null);
    const seg = live.segment;
    const state: RunnerState = {
      status: this.status === 'ready' ? 'running' : this.status,
      unit: this.settings.profile.unit ?? 'km',
      gearName: seg.gear ? GEAR_INFO[seg.gear].name : seg.label,
      emoji: seg.gear ? GEAR_INFO[seg.gear].emoji : '',
      targetPace: live.grade > 0 ? hillPace(live.paceBand) : Math.round(live.targetPace),
      currentPace: live.currentPace == null ? null : Math.round(live.currentPace),
      distanceM: Math.round(this.dist),
      elapsedS: Math.round(this.snap.elapsedS),
      no: { boar: why(st.attack), police: why(st.attack), mercy: why(st.mercy), faster: why(st.faster), slower: why(st.slower) },
      gapS: st.gapS,
    };
    this.room.sendState(state);
  }

  private makeSnapshot(): RunSnapshot {
    return {
      status: this.status,
      elapsedS: this.elapsedAt(Date.now()),
      distanceM: this.dist,
      live: this.coach.state(),
      track: this.track,
      lastCue: this.lastCue,
      trackingMode: this.mode,
      gpsWeak: this.status === 'running' && Date.now() - this.lastFixAt > 6000,
      here: this.here,
      planDone: this.planDone,
      error: this.error,
      beat: this.beats?.choice ?? null,
      muted: this.muted,
      crew: this.room?.info ?? null,
      friendAvailable: this.friendAvailable(),
      lastFriend: this.lastFriend,
    };
  }
}

let current: RunSession | null = null;

export function beginSession(plan: Plan, settings: Settings, history: RunRecord[]): RunSession {
  current?.discard();
  current = new RunSession(plan, settings, history);
  return current;
}

export function getSession(): RunSession | null {
  return current;
}

export function clearSession(): void {
  current = null;
}
