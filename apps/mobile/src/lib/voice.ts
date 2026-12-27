import { DATE_LOCALE, tr } from './lang';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import type { Cue, CueMood, CueTone, Voice } from '@mirun/pace-engine';

import { COACH_CLIPS } from './coach-clips';
import { COACH_CLIPS_MORE } from './coach-clips-more';
import { EX_CLIPS } from './ex-clips';
import { EN_COACH_CLIPS, EN_COACH_CLIPS_MORE, EN_EX_CLIPS, EN_EXM_CLIPS } from './en-clips';
import { EXM_CLIPS } from './exm-clips';

type Clips = Record<string, readonly [src: number, ms: number]>;
/** 전여친과 코치 (같은 목소리) */
const CLIPS = tr<Clips>({ ...EX_CLIPS, ...COACH_CLIPS, ...COACH_CLIPS_MORE }, { ...EN_EX_CLIPS, ...EN_COACH_CLIPS, ...EN_COACH_CLIPS_MORE });
/** 전남친 */
const HIS_CLIPS = tr<Clips>(EXM_CLIPS, EN_EXM_CLIPS);

/**
 * 코치 목소리.
 *
 * 덜 기계처럼 들리게 하려고:
 * 1) 말보다 먼저 짧은 효과음(earcon)으로 방향을 알려준다. 사람 코치가 손짓부터 하는 것처럼,
 *    "올라가는 두 음 = 더 빨리", "내려가는 두 음 = 천천히"만 들어도 알아듣게.
 * 2) 엔진이 붙여 준 감정(mood)에 따라 말 빠르기·높낮이를 바꾼다.
 * 3) 기기에 있는 음성(앱 언어) 중 고품질(Enhanced/Premium)을 자동으로 고른다.
 * 4) 교정 말(interrupt)은 하던 말을 끊고 바로, 나머지는 차례로. 밀린 말은 오래되면 버린다.
 *
 * 5) 미리 뽑아 둔 음성을 이어서 재생한다. 코치와 전여친은 같은 목소리(ex-clips.ts, coach-clips.ts), 전남친은 exm-clips.ts, 영어는 en-clips.ts. 파일이 없거나 못 틀면 기기 음성으로 읽는다.
 */
export interface Speaker {
  say(cue: Cue): void;
  stop(): void;
}

const TONES: Record<CueTone, number> = {
  speed_up: require('../../assets/sounds/speed_up.wav'),
  slow_down: require('../../assets/sounds/slow_down.wav'),
  good: require('../../assets/sounds/good.wav'),
  alert: require('../../assets/sounds/alert.wav'),
  info: require('../../assets/sounds/info.wav'),
};
/** 효과음이 끝나고 말이 시작되기까지(ms) */
const TONE_LEAD_MS: Record<CueTone, number> = { speed_up: 300, slow_down: 320, good: 400, alert: 380, info: 150 };

const PROSODY: Record<CueMood, { rate: number; pitch: number }> = {
  hype: { rate: 1.1, pitch: 1.08 },
  annoyed: { rate: 1.06, pitch: 0.94 },
  urgent: { rate: 1.14, pitch: 1.02 },
  chill: { rate: 0.94, pitch: 0.98 },
  proud: { rate: 1.0, pitch: 1.06 },
  neutral: { rate: 1.0, pitch: 1.0 },
};

/** 전 애인은 신나거나 뿌듯해하지 않는다: 전남친은 낮고 느긋하게, 전여친은 높낮이 없이 */
const EX_PROSODY: Partial<Record<Voice, { rate: number; pitch: number }>> = {
  exm: { rate: 0.96, pitch: 0.8 },
  exf: { rate: 0.95, pitch: 0.95 },
};

/** TTS가 이상하게 읽는 것 정리: 이모지 빼기, 6'05" → 6분 5초, /km 빼기 */
export function toSpeech(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/(\d+)'(\d{2})"/g, (_, m: string, s: string) => (Number(s) ? tr(`${Number(m)}분 ${Number(s)}초`, `${Number(m)} ${Number(m) === 1 ? 'minute' : 'minutes'} ${Number(s)} ${Number(s) === 1 ? 'second' : 'seconds'}`) : tr(`${Number(m)}분`, `${Number(m)} ${Number(m) === 1 ? 'minute' : 'minutes'}`)))
    .replace(/\/(km|mi)\b/g, '')
    .replace(/~+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 이만큼 지나도 말이 시작되지 않으면 소리가 막힌 것으로 본다 (아이폰) */
const START_LIMIT_MS = 1500;

/**
 * 사용자가 듣는 음악(스포티파이·유튜브 뮤직 등)을 절대 멈추거나 줄이지 않는다.
 * - 'mixWithOthers': iOS는 다른 앱 소리와 섞어 재생, 안드로이드는 오디오 포커스를 아예 요청하지 않는다.
 *   ('duckOthers'는 안드로이드에서 포커스를 가져가서 일부 음악 앱이 일시정지하고, iOS에선 러닝 내내 음악이 작아진다)
 * - 코치 목소리(기기 TTS)는 포커스를 요청하지 않고 음악 위에 겹쳐 나온다.
 * 앱 시작 때, 러닝 시작 때(비트·효과음보다 먼저), 음악 앱에 갔다 돌아왔을 때 부른다. 여러 번 불러도 된다.
 *
 * '섞기'가 안 걸린 채로 소리를 켜면 듣던 음악이 끊긴다. 그래서 섞기부터 걸고, 걸린 다음에만 켠다.
 * on: 앱 소리도 켤지. 소리를 켜 두면 배터리를 쓰므로 뛸 때만 켠다.
 */
export async function configureAudio(on = false): Promise<void> {
  for (let i = 0; i < 3; i++) {
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
        shouldPlayInBackground: true,
        allowsRecording: false,
      });
      if (on) await setIsAudioActiveAsync(true).catch(() => undefined);
      return;
    } catch {
      await new Promise((ok) => setTimeout(ok, 200)); // 전화가 막 끝났을 때처럼 잠깐 안 될 수 있다
    }
  }
}

/** 앱 언어로 된 음성 중 제일 자연스러운 것 (고품질 > 기본) */
async function pickVoice(): Promise<Speech.Voice | undefined> {
  try {
    const voices = (await Speech.getAvailableVoicesAsync()).filter((v) => v.language?.toLowerCase().replace('_', '-').startsWith(tr('ko', 'en-us')));
    const score = (v: Speech.Voice) =>
      (v.quality === Speech.VoiceQuality.Enhanced ? 10 : 0) + (/premium/i.test(v.identifier) ? 5 : 0) + (/enhanced/i.test(v.identifier) ? 3 : 0) + (/compact/i.test(v.identifier) ? -3 : 0);
    return voices.sort((a, b) => score(b) - score(a))[0];
  } catch {
    return undefined;
  }
}

interface Pending { cue: Cue; at: number }

/** 이어서 말할 조각: 미리 뽑은 음성 파일이거나, 기기 음성으로 읽을 글(친구 이름 등) */
type Part = { src: number; ms: number } | { tts: string };

/** 미리 뽑은 음성으로 말할 수 있으면 그 조각들. 하나라도 파일이 없으면 null (통째로 기기 음성) */
function clipParts(cue: Cue, voice?: Voice): Part[] | null {
  // 심박 경고는 어느 말투든 연기 없이 기기 음성으로
  if (!voice || cue.type === 'hr_high' || !cue.clips?.length) return null;
  const parts: Part[] = [];
  for (const c of cue.clips) {
    if ('tts' in c) { parts.push(c); continue; }
    const clip = (voice === 'exm' ? HIS_CLIPS : CLIPS)[c.id];
    if (!clip) return null;
    parts.push({ src: clip[0], ms: clip[1] });
  }
  return parts.some((p) => 'src' in p) ? parts : null;
}

export class TtsSpeaker implements Speaker {
  private players = new Map<CueTone, AudioPlayer>();
  private queue: Pending[] = [];
  private busy = false;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private gen = 0;
  /** 지금 하는 말의 음성 조각들 */
  private clips: AudioPlayer[] = [];
  private voiceId?: string;

  /** onTalk: 말하기 시작(true)·끝(false). 기어별 비트를 줄였다 올리는 데 쓴다 */
  constructor(private opts: { earcons: boolean; voice?: Voice; muted?: boolean; onTalk?: (talking: boolean) => void }) {}

  /** 코치 소리 끄기·켜기. 끄면 하던 말도 바로 멈춘다 */
  setMuted(muted: boolean): void {
    this.opts.muted = muted;
    if (muted) this.hush();
  }

  /** 하던 말과 밀린 말을 바로 멈춘다 */
  hush(): void {
    this.cancel();
    this.queue = [];
    this.opts.onTalk?.(false);
  }

  async init(): Promise<void> {
    await configureAudio(true);
    if (this.opts.earcons) {
      for (const [tone, src] of Object.entries(TONES) as [CueTone, number][]) {
        // keepAudioSessionActive가 없으면 아이폰에서 효과음이 끝나고 0.1초 뒤 앱 소리가 통째로 꺼져서, 막 시작한 코치 말이 안 들린다
        try { this.players.set(tone, createAudioPlayer(src, { keepAudioSessionActive: true })); } catch { /* 효과음 없이 */ }
      }
    }
    this.voiceId = (await pickVoice())?.identifier;
  }

  say(cue: Cue): void {
    if (!cue.speak || !cue.text) return;
    // 꺼 놔도 심박 경고는 말한다 (안전)
    if (this.opts.muted && cue.type !== 'hr_high') return;
    if (cue.interrupt) {
      this.cancel();
      this.queue = [{ cue, at: Date.now() }];
    } else {
      this.queue.push({ cue, at: Date.now() });
      // 오래 밀린 말은 의미 없다 (마지막 2개만)
      if (this.queue.length > 2) this.queue = this.queue.slice(-2);
    }
    if (!this.busy) this.next();
  }

  stop(): void {
    this.cancel();
    this.queue = [];
    this.opts.onTalk?.(false);
    this.players.forEach((p) => p.remove());
    this.players.clear();
  }

  private cancel() {
    this.gen++;
    this.clearTimers();
    this.busy = false;
    this.dropClips();
    void Speech.stop();
  }

  private dropClips() {
    for (const p of this.clips) { try { p.pause(); p.remove(); } catch { /* 이미 지워짐 */ } }
    this.clips = [];
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private next() {
    this.clearTimers();
    this.dropClips();
    const item = this.queue.shift();
    if (!item) { this.busy = false; this.opts.onTalk?.(false); return; }
    if (Date.now() - item.at > 8000) { this.next(); return; }
    this.busy = true;
    this.opts.onTalk?.(true);
    const gen = this.gen;
    const { cue } = item;
    const player = cue.tone ? this.players.get(cue.tone) : undefined;
    let lead = 0;
    if (player && cue.tone) {
      void player.seekTo(0).catch(() => undefined);
      player.play();
      lead = TONE_LEAD_MS[cue.tone];
    }
    const parts = clipParts(cue, this.opts.voice);
    this.timers.push(setTimeout(() => (parts ? this.playParts(cue, parts, gen) : this.speak(cue, gen, true)), lead));
  }

  /** 음성 조각을 차례로 재생한다. 첫 조각부터 안 나오면 전체를 기기 음성으로 읽는다 */
  private playParts(cue: Cue, parts: Part[], gen: number) {
    if (gen !== this.gen) return;
    let players: (AudioPlayer | null)[];
    try {
      // 조각 사이가 벌어지지 않게 한꺼번에 준비해 둔다
      players = parts.map((p) => {
        if (!('src' in p)) return null;
        const player = createAudioPlayer(p.src, { keepAudioSessionActive: true, updateInterval: 100 });
        this.clips.push(player);
        return player;
      });
    } catch {
      this.dropClips();
      this.speak(cue, gen, true);
      return;
    }
    const step = (i: number) => {
      if (gen !== this.gen) return;
      this.clearTimers();
      const part = parts[i];
      if (!part) { this.next(); return; }
      if ('tts' in part) { this.speak({ ...cue, text: part.tts }, gen, true, () => step(i + 1)); return; }
      const player = players[i]!;
      let over = false, started = false;
      const done = () => {
        if (over || gen !== this.gen) return;
        over = true;
        sub.remove();
        // 재생기가 신호를 보내는 도중에 지우지 않게 한 박자 뒤에
        this.clearTimers();
        this.timers.push(setTimeout(() => step(i + 1), 0));
      };
      const sub = player.addListener('playbackStatusUpdate', (st) => {
        if (st.playing || st.currentTime > 0) started = true;
        if (st.didJustFinish) done();
      });
      player.play();
      // 끝났다는 신호가 안 와도 다음으로. 첫 조각이 아예 시작도 안 했으면 기기 음성으로
      this.timers.push(setTimeout(() => {
        if (over || gen !== this.gen) return;
        if (started || i > 0) { done(); return; }
        over = true;
        sub.remove();
        this.dropClips();
        this.speak(cue, gen, true);
      }, part.ms + 1500));
    };
    step(0);
  }

  /** 앱 소리 통로로 말하고, 아이폰에서 말이 시작되지 않으면 시스템 통로로 한 번 더 해 본다 */
  private speak(cue: Cue, gen: number, appSession: boolean, after: () => void = () => this.next()) {
    if (gen !== this.gen) return;
    const text = toSpeech(cue.text);
    // 심박 경고(urgent)는 어느 말투든 연기 없이
    const p = (cue.mood !== 'urgent' && this.opts.voice && EX_PROSODY[this.opts.voice]) || PROSODY[cue.mood ?? 'neutral'];
    let over = false;
    const done = () => {
      if (over || gen !== this.gen) return;
      over = true;
      after();
    };
    Speech.speak(text, {
      language: DATE_LOCALE,
      voice: this.voiceId,
      // iOS: 앱 오디오 세션(mixWithOthers)을 그대로 써서 음악을 끊지 않는다
      useApplicationAudioSession: appSession,
      rate: p.rate,
      pitch: p.pitch,
      onStart: () => { if (!over && gen === this.gen) { this.clearTimers(); this.limit(text, done); } },
      onDone: done,
      onStopped: done,
      onError: done,
    });
    if (appSession && Platform.OS === 'ios') {
      this.timers.push(setTimeout(() => {
        if (over || gen !== this.gen) return;
        over = true; // 멈추면서 오는 onStopped가 다음 말로 넘기지 않게
        void Speech.stop();
        this.clearTimers();
        this.speak(cue, gen, false, after);
      }, START_LIMIT_MS));
    } else this.limit(text, done);
  }

  /** 끝났다는 신호가 안 와도 다음 말이 막히지 않게 */
  private limit(text: string, done: () => void) {
    this.timers.push(setTimeout(done, 4000 + text.length * 250));
  }
}
