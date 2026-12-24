import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import type { BeatChoice, BeatStyle } from '@mirun/pace-engine';

/**
 * 기어별 비트. 기어가 바뀌면 이어폰 속 비트(BPM)도 바뀐다.
 *
 * 루프 음원은 scripts/make-beats.py로 직접 합성한 것이라 상업 이용에 문제없다 (외부 샘플 0개).
 * 스타일(기어)마다 루프 하나, 사람마다 다른 페이스는 재생 속도로 맞춘다.
 * 코치가 말할 때는 비트를 줄였다가(덕킹) 다시 올린다.
 */
const LOOPS: Record<BeatStyle, number> = {
  crawl: require('../../assets/beats/crawl.wav'),
  easy: require('../../assets/beats/easy.wav'),
  cruise: require('../../assets/beats/cruise.wav'),
  tempo: require('../../assets/beats/tempo.wav'),
  fast: require('../../assets/beats/fast.wav'),
  sprint: require('../../assets/beats/sprint.wav'),
};

const VOLUME = 0.55;
const DUCKED = 0.18;
const FADE_MS = 450;
const STEPS = 9;

export class BeatPlayer {
  private players = new Map<BeatStyle, AudioPlayer>();
  private current: BeatStyle | null = null;
  private ducked = false;
  private paused = false;
  private fades = new Map<BeatStyle, ReturnType<typeof setInterval>>();

  /** 지금 틀고 있는 비트 (화면 표시용) */
  choice: BeatChoice | null = null;

  init(): void {
    for (const [style, src] of Object.entries(LOOPS) as [BeatStyle, number][]) {
      try {
        const p = createAudioPlayer(src, { keepAudioSessionActive: true }); // 이유는 voice.ts
        p.loop = true;
        p.volume = 0;
        // 드럼은 음높이 보정을 끄는 편이 박이 또렷하다
        p.shouldCorrectPitch = false;
        this.players.set(style, p);
      } catch { /* 비트 없이 */ }
    }
  }

  /** 이번 구간 비트로 바꾼다. 같은 스타일이면 속도만 바꾼다 */
  set(choice: BeatChoice): void {
    const same = this.choice && this.choice.style === choice.style && Math.abs(this.choice.rate - choice.rate) < 0.005;
    this.choice = choice;
    if (same || this.paused) return;
    const next = this.players.get(choice.style);
    if (!next) return;
    if (this.current === choice.style) {
      this.setRate(next, choice.rate);
      return;
    }
    const prev = this.current ? this.players.get(this.current) : undefined;
    if (prev && this.current) this.fade(this.current, prev, 0, () => prev.pause());
    this.current = choice.style;
    this.setRate(next, choice.rate);
    void next.seekTo(0).catch(() => undefined);
    next.play();
    this.fade(choice.style, next, this.target());
  }

  /** 코치가 말하는 동안 비트를 줄인다 */
  duck(on: boolean): void {
    if (this.ducked === on) return;
    this.ducked = on;
    const p = this.current ? this.players.get(this.current) : undefined;
    if (p && this.current && !this.paused) this.fade(this.current, p, this.target(), undefined, 150);
  }

  pause(): void {
    this.paused = true;
    this.players.forEach((p) => p.pause());
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const c = this.choice;
    this.current = null;
    if (c) { this.choice = null; this.set(c); }
  }

  stop(): void {
    this.fades.forEach((f) => clearInterval(f));
    this.fades.clear();
    this.players.forEach((p) => { p.pause(); p.remove(); });
    this.players.clear();
    this.current = null;
    this.choice = null;
  }

  private target() {
    return this.ducked ? DUCKED : VOLUME;
  }

  private setRate(p: AudioPlayer, rate: number) {
    try { p.setPlaybackRate(rate); } catch { /* 일부 기기는 속도 변경 미지원: 기준 BPM 그대로 */ }
  }

  private fade(style: BeatStyle, p: AudioPlayer, to: number, done?: () => void, ms = FADE_MS) {
    const old = this.fades.get(style);
    if (old) clearInterval(old);
    const from = p.volume;
    let i = 0;
    const iv = setInterval(() => {
      i++;
      p.volume = from + ((to - from) * i) / STEPS;
      if (i >= STEPS) {
        clearInterval(iv);
        this.fades.delete(style);
        done?.();
      }
    }, ms / STEPS);
    this.fades.set(style, iv);
  }
}
