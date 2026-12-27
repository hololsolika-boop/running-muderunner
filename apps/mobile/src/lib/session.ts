import { tr } from './lang';
import * as Haptics from 'expo-haptics';
import { AppState } from 'react-native';
import {
  AltitudeTrack, beatFor, climb, createPaceEngine, DISTANCE_RULES, DistanceMeter, FRIEND_PACES, hillPace, isExVoice, QuickPace, replay, roast, segmentTitle, SteadyPace, StopDetector,
  type BeatChoice, type Cue, type Effort, type FriendMove, type FriendRefusal, type LiveCoach, type LiveState, type PaceEngine, type Plan, type RunRecord, type RunReport, type Voice,
} from '@mirun/pace-engine';

import { watchAltitude } from './barometer';
import { BeatPlayer } from './beats';
import { friendEnabled, Presence, RunRoom, type CrewInfo, type FriendId, type Reported, type RunnerState } from './friend';

import { distanceM, onFixes, requestPermissions, startTracking, stopTracking, type Fix, type TrackingMode } from './location';
import { clearLive, RunLog, type LiveRun } from './run-log';
import { saveRun, type SavedRun, type Settings, type SpokenLine, type TrackPoint } from './storage';
import { TtsSpeaker, configureAudio } from './voice';

/** 이만큼은 뛰어야 저장한다 */
export const MIN_RUN_M = 50;


/**
 * 러닝 한 번. 화면과 상관없이 살아 있어야 해서(화면 꺼짐·백그라운드) 모듈 싱글턴으로 둔다.
 *
 * GPS 점 → 거리 누적(DistanceMeter) → coach.push({t, d}) → 음성/진동.
 * 시작을 누르면 GPS를 잡을 때까지 기다렸다가(locating) 3, 2, 1(countdown) 뒤에 시계가 간다.
 * 일어난 일은 RunLog에 계속 저장해서, 앱이 꺼져도 RunSession.restore로 이어 갈 수 있다.
 * t는 일시정지를 뺀 경과 초. 백그라운드에서는 타이머가 안 돌기 때문에 GPS 점의 시각으로 t를 계산한다.
 */
export type RunStatus = 'ready' | 'locating' | 'countdown' | 'running' | 'paused' | 'finished';

export interface RunSnapshot {
  /** 코치 소리를 껐는지 */
  muted: boolean;
  status: RunStatus;
  /** 출발까지 남은 초 (3, 2, 1). 세는 중이 아니면 null */
  countdown: number | null;
  /** 멈춰 서서 저절로 일시정지된 상태인지. 다시 움직이면 저절로 이어진다 */
  autoPaused: boolean;
  /** 앱이 꺼졌던 러닝을 되살린 것인지 */
  restored: boolean;
  elapsedS: number;
  distanceM: number;
  live: LiveState;
  /** 막 출발했거나 구간이 막 바뀐 때인지. 아직 맞다 틀리다 하지 않는다 */
  paceSettling: boolean;
  track: TrackPoint[][];
  lastCue: Cue | null;
  /** 빠르다·느리다고 들은 횟수 (멈춤 화면) */
  nags: number;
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
  /** 방해받으며 뛰기로 시작했는지. 혼자 뛰기면 링크를 아예 안 연다 */
  friendAvailable: boolean;
  /** 마지막 친구 조종 (화면 표시용) */
  lastFriend: { name: string; move: FriendMove; text: string } | null;
  /** 이번 러닝에서 페이스를 바꾼 사람들, 최근 사람이 앞 (끝나고 신고할 수 있게) */
  people: Reported[];
}

const MAX_ACCURACY_M = 35;
const COUNTDOWN_S = 3;
/** GPS 점이 이만큼 안 오면 1초 시계가 대신 코치에게 시간을 알린다(초). 점이 잘 올 때도 시계가 끼어들면 페이스가 출렁인다 */
const CLOCK_AFTER_S = 2;
/** 코치가 한 말을 링크 화면에 보여 주는 시간(초) */
const LINE_S = 25;
/** 이보다 오래된 위치는 폰이 기억하던 것이라 GPS를 잡았다고 보지 않는다 */
const FRESH_FIX_MS = 5000;

export class RunSession {
  readonly plan: Plan;
  /** 이번 러닝의 말투. 전 애인 뛰어옴이면 설정과 다르다 */
  readonly voice: Voice;
  readonly coach: LiveCoach;
  /** 이 객체를 만든 때 (시작 버튼을 두 번 누른 것을 가려내는 데 쓴다) */
  readonly madeAt = Date.now();
  startedAt = Date.now();
  id = `${this.startedAt.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  private startHour = new Date().getHours();
  private engine: PaceEngine;
  private speaker: TtsSpeaker | null = null;
  private muted = false;
  private status: RunStatus = 'ready';
  private starting = false;
  private restored = false;
  private autoPaused = false;
  private stopper = new StopDetector();
  private quick = new QuickPace();
  private quickShown: SteadyPace;
  private locatedTs = 0;
  private countEndsAt = 0;
  private countdown: number | null = null;
  private log: RunLog | null = null;
  private logNext = 0;
  private appState: { remove(): void } | null = null;
  private result: { saved: SavedRun; report: RunReport } | null = null;
  private finishing: Promise<{ saved: SavedRun; report: RunReport } | null> | null = null;
  private activeMs = 0;
  private resumedAt = 0;
  private dist = 0;
  private meter = new DistanceMeter();
  /** 지도 경로에 마지막으로 넣은 점 */
  private lastFix: Fix | null = null;
  private lastFixAt = 0;
  private here: RunSnapshot['here'] = null;
  private lastPushT = -1;
  /** 1초 시계가 GPS 점보다 먼저 코치에게 가서 못 넘긴 고도. 다음에 같이 넘긴다 */
  private heldAlt: ReturnType<AltitudeTrack['at']> = null;
  private track: TrackPoint[][] = [[]];
  private altitude = new AltitudeTrack();
  private stopBaro: (() => void) | null = null;
  /** 고도를 기압계로 잰 점과 전체 점 수. 거의 기압계면 작은 오르내림도 센다 */
  private altPoints = { baro: 0, all: 0 };
  private lines: SpokenLine[] = [];
  private lastCue: Cue | null = null;
  private nags = 0;
  private mode: TrackingMode | null = null;
  private planDone = false;
  private beats: BeatPlayer | null = null;
  private room: RunRoom | null = null;
  private readonly open: boolean;
  private presence: Presence | null = null;
  private lastFriend: RunSnapshot['lastFriend'] = null;
  private people: Reported[] = [];
  private error?: string;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  /** 화면이 꺼졌거나 다른 앱을 보는 중. 안 보이는 화면은 다시 그리지 않는다 */
  private hidden = false;
  private changedAt = 0;
  private snap: RunSnapshot;

  constructor(plan: Plan, private settings: Settings, history: RunRecord[], live?: LiveRun) {
    if (live) { this.id = live.meta.id; this.startedAt = live.meta.startedAt; this.startHour = live.meta.startHour; }
    this.plan = plan;
    this.open = live ? !!live.meta.open : settings.friendLive;
    this.voice = plan.voice ?? (settings.voice === 'spicy' && !settings.adultConfirmed ? 'roast' : settings.voice);
    this.muted = !!settings.muted;
    this.quickShown = new SteadyPace(settings.profile.unit);
    this.engine = createPaceEngine(settings.profile, history);
    this.coach = this.engine.coach(plan, {
      voice: this.voice,
      corrector: { intervals: settings.intervals },
      startHour: this.startHour,
      hills: settings.hills,
    });
    if (live) this.replayLog(live);
    this.snap = this.makeSnapshot();
  }

  /** 앱이 꺼져서 못 끝낸 러닝을 꺼지기 직전 상태로 되살린다. 꺼져 있던 시간은 안 센다 */
  static restore(live: LiveRun, settings: Settings, history: RunRecord[]): RunSession {
    return new RunSession(live.meta.plan, { ...settings, ...live.meta.settings }, history, live);
  }

  private replayLog(live: LiveRun) {
    const r = replay(this.coach, live.events);
    this.restored = true;
    this.logNext = live.next;
    this.dist = r.d;
    this.activeMs = r.t * 1000;
    this.lastPushT = r.t;
    this.track = r.track;
    this.altPoints = r.altPoints;
    for (const c of r.cues) this.note(c);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  getSnapshot = () => this.snap;

  /** 위치 권한 → 소리 준비 → GPS 잡기. 잡히면 저절로 3, 2, 1 하고 출발한다 */
  async start(): Promise<void> {
    if (this.starting || this.status !== 'ready') return;
    this.starting = true;
    this.error = undefined;
    this.changed();
    try {
      const perm = await requestPermissions();
      if (this.is('finished')) return;
      if (!perm.ok) {
        this.error = tr('위치 권한이 있어야 기록할 수 있어요. 설정에서 위치를 허용해 주세요.', "MIRUN needs location access to record your run. Allow it in Settings.");
        return;
      }
      // 비트·효과음이 하나라도 울리기 전에 '다른 앱 음악과 섞기' 모드를 먼저 건다 (안 그러면 음악이 멈춤)
      await configureAudio(true);
      this.watchApp();
      const tts = new TtsSpeaker({ earcons: this.settings.earcons, voice: this.voice, muted: this.muted, onTalk: (on) => this.beats?.duck(on) });
      await tts.init();
      if (this.is('finished')) { tts.stop(); return; }
      this.speaker = tts;
      if (this.settings.beats && !this.plan.segments[0]?.anyPace) { // 페이스를 안 정했으면 맞출 비트도 없다
        this.beats = new BeatPlayer();
        this.beats.init();
      }
      // 기압계 권한 창이나 응답을 기다리느라 러닝 시작이 늦어지지 않게 따로 켠다
      void watchAltitude((alt) => this.altitude.onBaro(alt, Date.now())).then((stop) => {
        if (!this.active) stop(); // 그 사이 끝났거나 시작에 실패했다
        else this.stopBaro = stop;
      });
      this.status = 'locating';
      this.unsub = onFixes((fixes) => this.onFixes(fixes));
      const mode = await startTracking(perm.background);
      if (this.is('finished')) { void stopTracking(); return; }
      this.mode = mode;
    } catch (e) {
      if (this.is('finished')) return;
      this.teardown();
      this.status = 'ready';
      this.error = tr(`시작하지 못했어요. 다시 눌러 주세요. (${e instanceof Error ? e.message : String(e)})`, `Couldn't start. Try again. (${e instanceof Error ? e.message : String(e)})`);
    } finally {
      this.starting = false;
      this.changed();
    }
  }

  /** GPS를 기다리지 않고 출발 (실내이거나 신호가 약한 곳) */
  skipLocating(): void {
    if (this.status === 'locating') this.beginCountdown();
  }

  /** 인터벌의 쉬는 시간. 서 있어도 되니까 시계를 저절로 멈추지 않는다 */
  private resting(): boolean {
    const seg = this.coach.state().segment;
    return seg.kind === 'jog' && seg.durationS !== undefined;
  }

  /** GPS를 잡기 시작해서 아직 안 끝난 러닝인지 */
  get active(): boolean { return this.status !== 'ready' && this.status !== 'finished'; }

  private is(s: RunStatus): boolean { return this.status === s; }

  private beginCountdown() {
    this.status = 'countdown';
    this.countEndsAt = Date.now() + COUNTDOWN_S * 1000;
    this.ticker = setInterval(() => this.countTick(), 100);
    this.countTick();
  }

  private countTick() {
    if (this.status !== 'countdown') return;
    const left = Math.ceil((this.countEndsAt - Date.now()) / 1000);
    if (left <= 0) { this.go(); return; }
    if (left === this.countdown) return;
    this.countdown = left;
    this.announce(['', tr('하나', "One"), tr('둘', "Two"), tr('셋', "Three")][left] ?? '');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
    this.changed();
  }

  /** 여기서부터 시계가 간다 */
  private go() {
    if (this.ticker) clearInterval(this.ticker);
    this.countdown = null;
    this.status = 'running';
    this.resumedAt = Date.now();
    if (!this.restored) this.startedAt = this.resumedAt;
    const { profile, voice, intervals, hills } = this.settings;
    this.log = new RunLog({
      v: 1, id: this.id, startedAt: this.startedAt, startHour: this.startHour, plan: this.plan,
      settings: { profile, voice, intervals, hills }, open: this.open,
    }, this.logNext);
    if (this.restored) {
      this.breakTrack();
      this.announce(this.say3(tr('이어서 달릴게요.', "Picking up where you left off."), tr('어디까지 했더라. 아, 여기. 다시 간다!', "Where were we? Oh, right here. Let's go!"), tr('중간에 껐네. 너답다.', "Quit halfway. So you.")));
    } else this.handle(this.coach.start());
    this.ticker = setInterval(() => this.tick(), 1000);
    const me = this.settings.friendId;
    // 되살린 러닝은 링크를 닫아 둔 채였을 수 있어서 저절로 안 연다. 러닝 화면에서 다시 열 수 있다
    if (this.open && !this.restored && me) this.openLink(me);
    if (this.settings.showRunning && me && friendEnabled()) this.presence = new Presence(me);
    this.changed();
  }

  private watchApp() {
    this.appState?.remove();
    this.appState = AppState.addEventListener('change', (s) => {
      this.hidden = s === 'background';
      // 앱이 뒤로 가면 언제 꺼질지 모르니 바로 저장
      if (s !== 'active') { this.log?.flush(); return; }
      // 음악 앱에 갔다 오면 소리 설정이 풀려 있을 수 있다. 다시 걸어서 틀어 둔 노래를 안 끊는다
      void configureAudio(true);
      this.changed();
    });
  }

  /** 1초 시계. GPS 점이 잘 오고 있으면 화면의 시간만 바꾼다 */
  private tick() {
    const t = this.elapsedAt(Date.now());
    // 멈춘 동안에도 링크로 상태를 계속 보내야 끊긴 걸로 안 보인다
    if (this.status === 'running' && t - this.lastPushT >= CLOCK_AFTER_S) this.push(t);
    else this.pulse();
  }

  /** 멈췄다 다시 갈 때: 경로를 끊고, 멈춘 동안의 고도·페이스를 이어 붙이지 않는다 */
  private breakTrack() {
    this.track.push([]);
    this.heldAlt = null;
    this.altitude.breakTrack();
    this.coach.breakTrack();
    this.log?.add(['b']);
  }

  /** 멈추기 버튼: 시계, 거리, 코치 말, 비트, 친구 조종까지 전부 멈춘다. 직접 계속을 눌러야 다시 간다 */
  pause(): void {
    // 저절로 멈춘 중에 직접 누르면, 움직여도 다시 시작하지 않게 한다
    this.autoPaused = false;
    this.halt(Date.now());
    this.speaker?.hush();
    this.changed();
  }

  resume(): void {
    this.stopper.reset();
    this.unhalt(Date.now());
    this.changed();
  }

  private halt(ts: number) {
    if (this.status !== 'running') return;
    // GPS 점이 늦게 몰려와도 코치에게 이미 알려 준 시간보다 앞으로 돌아가지 않는다
    this.activeMs = Math.max(this.elapsedAt(ts), this.lastPushT, 0) * 1000;
    this.status = 'paused';
    this.beats?.pause();
    this.lastFix = null;
    this.meter.breakTrack();
    this.log?.flush();
  }

  private unhalt(ts: number) {
    if (this.status !== 'paused') return;
    this.autoPaused = false;
    this.resumedAt = ts;
    this.status = 'running';
    this.breakTrack();
    this.beats?.resume();
  }

  /** 말투별 안내: 친절 / 그 밖 / 전 애인 */
  private say3(calm: string, roasting: string, ex: string): string {
    return this.voice === 'calm' ? calm : isExVoice(this.voice) ? ex : roasting;
  }

  /** 코치 플랜과 상관없는 짧은 안내 */
  private announce(text: string) {
    this.speaker?.say({ type: 'countdown', t: 0, text, speak: true, mood: 'neutral', interrupt: true });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.speaker?.setMuted(muted);
    this.changed();
  }

  /** 이번 러닝 동안 내 링크를 연다. 열기 전에는 들어온 사람에게 안 뛰는 중으로 보인다 */
  openLink(id: FriendId): void {
    if (this.room || this.status === 'finished' || !this.friendAvailable()) return;
    this.room = new RunRoom(id, this.id, (move, name, who) => this.onFriendPress(move, name, who), () => this.changed());
    this.changed();
  }

  closeLink(): void {
    this.room?.end();
    this.room = null;
    this.changed();
  }

  /** 마지막으로 바꾼 사람을 막는다 */
  blockLast(): Reported | null { return this.room?.blockLast() ?? null; }

  /** 보고 있는 사람 하나를 막는다. 연결이 끊겨서 못 막았으면 null */
  block(who: Reported): Reported | null { return this.room?.block(who) ?? null; }

  /** 모르는 사람 다 내보내기 / 다시 받기 */
  friendsOnly(on: boolean): boolean { return this.room?.friendsOnly(on) ?? false; }

  private friendAvailable() {
    return this.open && friendEnabled();
  }

  private onFriendPress(move: FriendMove, name: string, who: string): { ok: boolean; text: string } {
    if (this.status !== 'running') return { ok: false, text: roast.FRIEND_REFUSAL.paused };
    const res = this.coach.friend(move, name);
    if (res.ok) {
      this.log?.add(['f', move, name]);
      this.lastFriend = { name, move, text: res.text };
      this.people = [{ id: who, name }, ...this.people.filter((p) => p.id !== who || p.name !== name)].slice(0, 10);
      this.handle(res.cues);
    }
    this.changed();
    return { ok: res.ok, text: res.text };
  }

  /** 러닝 끝. 저장하고 결과를 돌려준다. 저장에 실패하면 던지고, 다시 부르면 저장부터 다시 한다 */
  finish(effort?: Effort): Promise<{ saved: SavedRun; report: RunReport } | null> {
    this.finishing ??= this.doFinish(effort).catch((e: unknown) => { this.finishing = null; throw e; });
    return this.finishing;
  }

  private async doFinish(effort?: Effort): Promise<{ saved: SavedRun; report: RunReport } | null> {
    if (this.status !== 'finished') {
      this.pause();
      this.status = 'finished';
      this.teardown();
      this.changed();
    }
    if (this.dist < MIN_RUN_M) { // 거의 안 뛰었으면 저장 안 함
      await this.clearLog();
      return null;
    }
    this.result ??= this.complete(effort);
    await saveRun(this.result.saved);
    await this.clearLog(); // 저장이 끝난 뒤에만 지운다
    return this.result;
  }

  private complete(effort?: Effort): { saved: SavedRun; report: RunReport } {
    const minStepM = this.altPoints.baro > this.altPoints.all * 0.9 ? 1.5 : 3; // GPS 고도는 많이 흔들린다
    const climbs = this.track.map((seg) => climb(seg.map((p) => p.alt), minStepM));
    const { record, report } = this.engine.complete(this.coach, {
      id: this.id,
      startedAt: this.startedAt,
      effort,
      elevationGainM: Math.round(climbs.reduce((a, x) => a + x.gainM, 0)),
      elevationLossM: Math.round(climbs.reduce((a, x) => a + x.lossM, 0)),
    });
    // 마지막 1초쯤은 아직 코치에게 안 넘어가서 모자랄 수 있다. 결과 화면에 보인 거리, 시간과 똑같이 남긴다
    record.distanceM = Math.max(record.distanceM, Math.round(this.dist));
    record.durationS = Math.max(record.durationS, Math.round(this.activeMs / 1000));
    const saved: SavedRun = {
      record,
      report,
      track: this.track.filter((s) => s.length > 0),
      planType: this.plan.type,
      mode: this.plan.mode,
      voice: this.voice,
      lines: this.lines,
    };
    return { saved, report };
  }

  private async clearLog(): Promise<void> {
    await (this.log ? this.log.clear() : clearLive()).catch(() => undefined);
  }

  /** 저장 안 하고 버리기 */
  discard(): void {
    this.leave();
    void this.clearLog();
  }

  /** 지금은 그만두지만 저장해 둔 기록은 남긴다 (되살리려다 만 러닝) */
  leave(): void {
    this.log?.flush();
    this.status = 'finished';
    this.teardown();
    this.changed();
  }

  private teardown() {
    this.room?.end();
    this.room = null;
    this.presence?.end();
    this.presence = null;
    this.beats?.stop();
    this.beats = null;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.unsub?.();
    this.unsub = null;
    this.stopBaro?.();
    this.stopBaro = null;
    this.appState?.remove();
    this.appState = null;
    this.countdown = null;
    void stopTracking();
    this.speaker?.stop();
    this.speaker = null;
  }

  private elapsedAt(ts: number): number {
    if (this.status !== 'running') return this.activeMs / 1000;
    return (this.activeMs + Math.max(0, ts - this.resumedAt)) / 1000;
  }

  private onFixes(fixes: Fix[]) {
    for (const f of fixes) {
      if (this.is('ready') || this.is('finished')) return;
      if (f.ts < this.resumedAt) continue;
      this.here = { lat: f.lat, lng: f.lng, acc: f.acc ?? null };
      if (f.acc != null && f.acc > MAX_ACCURACY_M) continue;
      this.lastFixAt = Date.now();
      this.quick.push(f); // 멈춰 있을 때도 넣어서, 다시 누르자마자 페이스가 나오게 한다
      if (this.is('locating')) {
        // 폰 시계가 어긋나 있어도, 새 위치가 이어서 들어오면 잡힌 것이다
        if (Date.now() - f.ts < FRESH_FIX_MS || (this.locatedTs > 0 && f.ts > this.locatedTs)) this.beginCountdown();
        this.locatedTs = f.ts;
        continue;
      }
      if (this.is('countdown')) { this.countTick(); continue; }
      if (this.is('paused')) {
        if (!this.autoPaused || this.stopper.push(f) !== 'go') continue;
        this.unhalt(f.ts);
        this.announce(this.say3(tr('다시 출발할게요.', "Off we go again."), tr('다시 간다!', "Moving again!"), tr('이제 가?', "Oh, now you move?")));
      } else if (this.settings.autoPause && !this.resting() && this.stopper.push(f) === 'stop') {
        this.halt(f.ts);
        this.autoPaused = true;
        this.announce(this.say3(tr('멈췄네요. 시간도 멈춰 둘게요.', "You've stopped. I'll pause the clock."), tr('멈췄네? 시계도 세워 둘게.', "You stopped? Fine, clock's stopped too."), tr('벌써 멈췄어?', "Stopping already?")));
        continue;
      }
      const t = this.elapsedAt(f.ts);
      this.dist += this.meter.push(f);
      if (!this.drawable(f)) { this.push(t); continue; }
      this.lastFix = f;
      const at = this.altitude.at(f.alt, f.ts);
      const alt = at && { alt: Math.round(at.alt * 100) / 100, source: at.source };
      if (alt) { this.altPoints.all++; if (alt.source === 'baro') this.altPoints.baro++; }
      const pt = {
        lat: f.lat, lng: f.lng, t: Math.round(t * 10) / 10,
        alt: alt ? Math.round(alt.alt * 10) / 10 : undefined, acc: f.acc != null ? Math.round(f.acc) : undefined,
      };
      this.track[this.track.length - 1]!.push(pt);
      this.log?.add(alt ? ['p', pt.lat, pt.lng, pt.t, pt.acc ?? null, pt.alt, alt.source] : ['p', pt.lat, pt.lng, pt.t, pt.acc ?? null]);
      this.push(t, alt);
    }
    this.pulse();
  }

  /** 지도에 그릴 점인지: 튄 점과 제자리 흔들림은 뺀다 (거리와는 상관없다) */
  private drawable(f: Fix): boolean {
    const prev = this.lastFix;
    if (!prev) return true;
    const dd = distanceM(prev, f), dt = (f.ts - prev.ts) / 1000;
    return dt > 0 && dd / dt <= DISTANCE_RULES.maxSpeed && dd >= Math.min(4, (f.acc ?? 10) * 0.25);
  }

  private push(t: number, alt: ReturnType<AltitudeTrack['at']> = null) {
    if (this.status !== 'running') return;
    if (t <= this.lastPushT) { this.heldAlt = alt ?? this.heldAlt; return; }
    this.lastPushT = t;
    alt ??= this.heldAlt;
    this.heldAlt = null;
    const d = Math.round(this.dist * 100) / 100;
    this.log?.add(alt ? ['s', t, d, alt.alt, alt.source] : ['s', t, d]);
    const cues = this.coach.push({ t, d, ...(alt ? { alt: alt.alt, altSource: alt.source } : {}) });
    this.handle(cues);
    if (cues.length) this.changed(); else this.pulse();
  }

  private handle(cues: Cue[]) {
    for (const c of cues) {
      // 신호등 앞에 막 섰을 때는 느리다고 하지 않는다 (곧 저절로 일시정지된다)
      if (this.settings.autoPause && this.stopper.still && (c.type === 'too_slow' || c.type === 'closing')) continue;
      this.note(c);
      if (c.type === 'too_fast' || c.type === 'too_slow') void Haptics.impactAsync(c.type === 'too_fast' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      else if (c.type === 'friend') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      else if (c.type === 'segment_start' || c.type === 'finish') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      this.speaker?.say(c);
    }
  }

  private note(c: Cue) {
    this.lastCue = c;
    if (c.type === 'too_fast' || c.type === 'too_slow') this.nags++;
    if (c.speak) this.lines.push({ t: Math.round(c.t), text: c.text, type: c.type, mood: c.mood });
    if (c.type === 'finish') this.planDone = true;
  }

  /** 자주 일어나는 일(GPS 점, 시계)이 부른다. 1초에 한 번만 화면과 링크에 알린다 */
  private pulse() {
    if (Date.now() - this.changedAt >= 950) this.changed();
  }

  private changed() {
    this.changedAt = Date.now();
    this.snap = this.makeSnapshot();
    this.syncBeat();
    this.syncFriend();
    this.presence?.keep(); // 뒤에서는 타이머가 안 돌 수 있어서 GPS 점이 올 때도 불린다
    if (!this.hidden) this.listeners.forEach((fn) => fn());
  }

  private syncBeat() {
    if (!this.beats || this.status !== 'running') return;
    const live = this.snap.live;
    this.beats.set(beatFor(live.segment, live.targetPace));
    this.snap.beat = this.beats.choice;
  }

  /** 방금 한 말. 링크로 들어온 사람은 나이를 모르므로 욕 모드에서는 안 보낸다 */
  private lineForLink(): Pick<RunnerState, 'line'> {
    const c = this.lastCue;
    if (!c?.speak || this.voice === 'spicy' || this.snap.elapsedS - c.t > LINE_S) return {};
    const who = isExVoice(this.voice) && c.type !== 'friend' ? this.voice : 'coach';
    return { line: { who, text: c.text.slice(0, 120) } };
  }

  private syncFriend() {
    if (!this.room || this.status === 'finished') return;
    const live = this.snap.live;
    const st = this.coach.friendStatus();
    const why = (r: FriendRefusal | null) => (r ? roast.fill(roast.FRIEND_REFUSAL[r], { s: st.waitS }) : null);
    const seg = live.segment;
    const state: RunnerState = {
      status: this.status === 'paused' ? 'paused' : 'running',
      unit: this.settings.profile.unit ?? 'km',
      gearName: segmentTitle(seg).name,
      emoji: segmentTitle(seg).emoji,
      // 페이스를 안 정했으면 0. 보는 사람 화면에는 -'--"로 나온다
      targetPace: seg.anyPace ? 0 : live.grade > 0 ? hillPace(live.paceBand) : Math.round(live.targetPace),
      currentPace: live.currentPace == null ? null : Math.round(live.currentPace),
      distanceM: Math.round(this.dist),
      elapsedS: Math.round(this.snap.elapsedS),
      no: Object.fromEntries(FRIEND_PACES.map(({ move }) => [move, why(st.no[move])])) as RunnerState['no'],
      gapS: st.gapS,
      ...this.lineForLink(),
    };
    this.room.sendState(state);
  }

  /** 화면에 보여 줄 페이스. 코치가 아직 못 쟀을 때(출발하고 몇 초)만 기기 속도로 어림한다 */
  private withPace(live: LiveState): { live: LiveState; paceSettling: boolean } {
    if (this.status !== 'running') return { live, paceSettling: false };
    // 구간이 막 바뀌었으면 숫자에 앞 구간 페이스가 남아 있으니 아직 맞다 틀리다 하지 않는다
    if (live.currentPace !== null) return { live, paceSettling: this.coach.segmentPace() === null };
    const quick = this.quickShown.update(Date.now() - this.lastFixAt < 4000 ? this.quick.pace() : null);
    return { live: { ...live, currentPace: quick }, paceSettling: quick !== null };
  }

  private makeSnapshot(): RunSnapshot {
    return {
      ...this.withPace(this.coach.state()),
      status: this.status,
      countdown: this.countdown,
      autoPaused: this.autoPaused,
      restored: this.restored,
      elapsedS: this.elapsedAt(Date.now()),
      distanceM: this.dist,
      track: [...this.track], // 새 배열이라야 화면이 경로가 늘어난 걸 안다
      lastCue: this.lastCue,
      nags: this.nags,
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
      people: this.people,
    };
  }
}

let current: RunSession | null = null;

export function beginSession(plan: Plan, settings: Settings, history: RunRecord[]): RunSession {
  current?.discard();
  current = new RunSession(plan, settings, history);
  return current;
}

/** 앱이 꺼져서 못 끝낸 러닝 이어받기 */
export function restoreSession(live: LiveRun, settings: Settings, history: RunRecord[]): RunSession {
  current?.leave();
  current = RunSession.restore(live, settings, history);
  return current;
}

export function getSession(): RunSession | null {
  return current;
}

export function clearSession(): void {
  current = null;
}
