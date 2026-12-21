import * as Haptics from 'expo-haptics';
import { createPaceEngine, type PaceEngine, type Cue, type Effort, type LiveCoach, type LiveState, type Plan, type RunRecord, type RunReport } from '@mirun/pace-engine';

import { distanceM, onFixes, requestPermissions, startTracking, stopTracking, type Fix, type TrackingMode } from './location';
import { saveRun, type SavedRun, type Settings, type SpokenLine, type TrackPoint } from './storage';
import { TtsSpeaker, type Speaker } from './voice';

/**
 * 러닝 한 번. 화면과 상관없이 살아 있어야 해서(화면 꺼짐·백그라운드) 모듈 싱글턴으로 둔다.
 *
 * GPS 점 → 거리 누적(튐·제자리 흔들림 거르기) → coach.push({t, d}) → 음성/진동.
 * t는 일시정지를 뺀 경과 초. 백그라운드에서는 타이머가 안 돌기 때문에 GPS 점의 시각으로 t를 계산한다.
 */
export type RunStatus = 'ready' | 'running' | 'paused' | 'finished';

export interface RunSnapshot {
  status: RunStatus;
  elapsedS: number;
  distanceM: number;
  live: LiveState;
  track: TrackPoint[][];
  lastCue: Cue | null;
  trackingMode: TrackingMode | null;
  /** GPS 신호가 약하거나 아직 못 잡음 */
  gpsWeak: boolean;
  planDone: boolean;
  error?: string;
}

const MAX_ACCURACY_M = 35;
const MAX_SPEED = 11; // m/s

export class RunSession {
  readonly plan: Plan;
  readonly coach: LiveCoach;
  readonly startedAt = Date.now();
  readonly id = `${this.startedAt.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  private engine: PaceEngine;
  private speaker: Speaker | null = null;
  private status: RunStatus = 'ready';
  private activeMs = 0;
  private resumedAt = 0;
  private dist = 0;
  private lastFix: Fix | null = null;
  private lastFixAt = 0;
  private lastPushT = -1;
  private track: TrackPoint[][] = [[]];
  private lines: SpokenLine[] = [];
  private lastCue: Cue | null = null;
  private mode: TrackingMode | null = null;
  private planDone = false;
  private error?: string;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snap: RunSnapshot;

  constructor(plan: Plan, private settings: Settings, history: RunRecord[]) {
    this.plan = plan;
    this.engine = createPaceEngine(settings.profile, history);
    this.coach = this.engine.coach(plan, {
      voice: settings.voice === 'spicy' && !settings.adultConfirmed ? 'roast' : settings.voice,
      corrector: { intervals: settings.intervals },
      startHour: new Date().getHours(),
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
    const tts = new TtsSpeaker({ earcons: this.settings.earcons, voiceId: this.settings.voiceId });
    this.speaker = tts;
    await tts.init();
    this.unsub = onFixes((fixes) => this.onFixes(fixes));
    this.mode = await startTracking(perm.background);
    this.status = 'running';
    this.resumedAt = Date.now();
    this.handle(this.coach.start());
    this.ticker = setInterval(() => this.push(this.elapsedAt(Date.now())), 1000);
    this.changed();
  }

  pause(): void {
    if (this.status !== 'running') return;
    this.activeMs += Date.now() - this.resumedAt;
    this.status = 'paused';
    this.lastFix = null;
    this.track.push([]);
    this.changed();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.resumedAt = Date.now();
    this.status = 'running';
    this.changed();
  }

  /** 러닝 끝. 저장하고 결과를 돌려준다 */
  async finish(effort?: Effort): Promise<{ saved: SavedRun; report: RunReport } | null> {
    if (this.status === 'running') this.pause();
    this.status = 'finished';
    this.teardown();
    this.changed();
    if (this.dist < 50) return null; // 50m도 안 뛰었으면 저장 안 함
    const { record, report } = this.engine.complete(this.coach, {
      id: this.id,
      startedAt: this.startedAt,
      effort,
      elevationGainM: Math.round(elevationGain(this.track)),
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
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.unsub?.();
    this.unsub = null;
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
      this.lastFixAt = Date.now();
      if (f.acc != null && f.acc > MAX_ACCURACY_M) continue;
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
      this.track[this.track.length - 1]!.push({
        lat: f.lat, lng: f.lng, t: Math.round(t * 10) / 10,
        alt: f.alt ?? undefined, acc: f.acc != null ? Math.round(f.acc) : undefined,
      });
      this.push(t);
    }
    this.changed();
  }

  private push(t: number) {
    if (this.status !== 'running') return;
    if (t <= this.lastPushT) return;
    this.lastPushT = t;
    this.handle(this.coach.push({ t, d: this.dist }));
    this.changed();
  }

  private handle(cues: Cue[]) {
    for (const c of cues) {
      this.lastCue = c;
      if (c.speak) this.lines.push({ t: Math.round(c.t), text: c.text, type: c.type, mood: c.mood });
      if (c.type === 'finish') this.planDone = true;
      if (c.type === 'too_fast' || c.type === 'too_slow') void Haptics.impactAsync(c.type === 'too_fast' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      else if (c.type === 'segment_start' || c.type === 'finish') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      this.speaker?.say(c);
    }
  }

  private changed() {
    this.snap = this.makeSnapshot();
    this.listeners.forEach((fn) => fn());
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
      planDone: this.planDone,
      error: this.error,
    };
  }
}

/** 고도 누적 상승(m). GPS 고도는 흔들리니 3m 넘게 오른 것만 센다 */
function elevationGain(track: TrackPoint[][]): number {
  let gain = 0;
  for (const seg of track) {
    let base: number | undefined;
    for (const p of seg) {
      if (p.alt == null) continue;
      if (base == null) { base = p.alt; continue; }
      if (p.alt - base > 3) { gain += p.alt - base; base = p.alt; }
      else if (base - p.alt > 3) base = p.alt;
    }
  }
  return gain;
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
