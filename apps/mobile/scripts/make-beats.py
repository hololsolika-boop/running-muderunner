"""기어별 비트 루프를 직접 합성한다. 샘플·음원을 하나도 안 써서 상업 이용 걱정이 없다.

python3 scripts/make-beats.py   (apps/mobile 에서 실행, numpy 필요)

- 루프 하나 = 4/4 4마디(16박). 비트 한 번 = 발 한 번.
- 기준 BPM은 packages/pace-engine/src/beat.ts 의 BEAT_BASE_BPM 과 같아야 한다.
  앱은 재생 속도(rate = 목표 BPM / 기준 BPM)로 사람마다 다른 페이스에 맞춘다.
- 루프 끝에서 넘친 소리 꼬리는 앞으로 감아서 넣으므로 이어 붙여도 끊김이 없다.
"""
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 22050
BEATS = 16
rng = np.random.default_rng(7)

BASE_BPM = {'crawl': 150, 'easy': 160, 'cruise': 166, 'tempo': 172, 'fast': 178, 'sprint': 186}


def env(n, attack=0.002, decay=0.15):
    t = np.arange(n) / SR
    a = np.minimum(1, t / attack) if attack > 0 else 1
    return a * np.exp(-t / decay)


def kick(punch=1.0, dur=0.32):
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t * 28) * punch
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * env(n, 0.001, 0.12 + 0.05 * punch)


def snare(dur=0.2, tone=190, noise=0.8):
    n = int(SR * dur)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * tone * t) * env(n, 0.001, 0.05)
    nz = rng.uniform(-1, 1, n)
    nz = nz - np.concatenate([[0], nz[:-1]]) * 0.6  # 살짝 고역 강조
    return 0.5 * body + noise * nz * env(n, 0.001, 0.07)


def clap():
    n = int(SR * 0.22)
    out = np.zeros(n)
    for k, off in enumerate([0, 0.011, 0.022]):
        i = int(off * SR)
        m = n - i
        out[i:] += rng.uniform(-1, 1, m) * env(m, 0.0005, 0.012 if k < 2 else 0.09)
    return out * 0.8


def hat(open_=False):
    n = int(SR * (0.18 if open_ else 0.045))
    nz = rng.uniform(-1, 1, n)
    hp = nz - np.concatenate([[0], nz[:-1]])  # 1차 고역 통과
    return hp * env(n, 0.0005, 0.06 if open_ else 0.012) * 0.5


def rim():
    n = int(SR * 0.05)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1700 * t) + 0.5 * np.sin(2 * np.pi * 820 * t)) * env(n, 0.0005, 0.01) * 0.6


def bass(freq, dur, drive=0.0):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * freq * 2 * t)
    if drive:
        s = np.tanh(s * (1 + drive * 4)) / np.tanh(1 + drive * 4)
    a = np.minimum(1, t / 0.004) * np.minimum(1, np.maximum(0, (dur - t) / 0.03))
    return s * a


def lead(freq, dur, wobble=0.0):
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = freq * (1 + wobble * np.sin(2 * np.pi * 6 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    sq = np.tanh(3 * np.sin(ph))  # 부드러운 사각파
    a = np.minimum(1, t / 0.01) * np.minimum(1, np.maximum(0, (dur - t) / 0.04))
    return sq * a


def whoop(dur):
    """마지막 마디 끝 '올라가는 소리' (멧돼지 출동)"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = 200 * (6 ** (t / dur))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.tanh(2 * np.sin(ph)) * np.minimum(1, t / 0.02) * np.minimum(1, (dur - t) / 0.02 + 0.0)


def pad(freqs, dur):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * t + i) for i, f in enumerate(freqs)) / len(freqs)
    a = np.minimum(1, t / 0.3) * np.minimum(1, np.maximum(0, (dur - t) / 0.3))
    return s * a


class Loop:
    def __init__(self, bpm):
        self.beat = 60 / bpm
        self.n = int(round(SR * self.beat * BEATS))
        self.buf = np.zeros(self.n)

    def at(self, beat_pos, sound, vol=1.0):
        i = int(round(beat_pos * self.beat * SR)) % self.n
        end = i + len(sound)
        if end <= self.n:
            self.buf[i:end] += sound * vol
        else:
            k = self.n - i
            self.buf[i:] += sound[:k] * vol
            self.buf[: end - self.n] += sound[k:] * vol  # 꼬리를 앞으로 감기

    def out(self, peak=0.85):
        b = self.buf - self.buf.mean()
        b = np.tanh(b * 1.2) / np.tanh(1.2)  # 살짝 눌러서 크기 고르게
        return b / np.max(np.abs(b)) * peak


# 루프 키: A 단조 근처 (A1=55Hz)
A, C, D, E, G = 55.0, 65.41, 73.42, 82.41, 98.0


def crawl():
    L = Loop(BASE_BPM['crawl'])
    for b in range(BEATS):
        # 발걸음 박이 분명하게: 매 박 부드러운 킥, 짝수 박엔 림
        L.at(b, kick(0.5), 0.7 if b % 2 == 0 else 0.45)
        if b % 2: L.at(b, rim(), 0.5)
        L.at(b + 0.5, hat(), 0.18)
    chords = [[220, 261.6, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 329.6]]
    for bar, ch in enumerate(chords):
        L.at(bar * 4, pad(ch, L.beat * 4), 0.16)
        L.at(bar * 4, bass([A, G, 43.65, G][bar], L.beat * 3.5), 0.35)
    return L.out(0.7)


def easy():
    L = Loop(BASE_BPM['easy'])
    for b in range(BEATS):
        if b % 2 == 0: L.at(b, kick(0.8), 0.9)
        else: L.at(b, snare(), 0.5)
        L.at(b, hat(), 0.25)
        L.at(b + 0.5, hat(), 0.2)
    line = [A, A, C, A, G, G, E, G, 43.65, 43.65, C, 43.65, G, G, D, E]
    for b, f in enumerate(line):
        L.at(b, bass(f, L.beat * 0.8), 0.4)
    return L.out(0.75)


def cruise():
    L = Loop(BASE_BPM['cruise'])
    for b in range(BEATS):
        L.at(b, kick(0.9), 0.9 if b % 2 == 0 else 0.6)
        if b % 2: L.at(b, snare(), 0.55)
        L.at(b + 0.5, hat(True), 0.2)
        L.at(b + 0.25, hat(), 0.12)
        L.at(b + 0.75, hat(), 0.12)
    line = [A, A * 2, A, A * 2, G, G * 2, G, G * 2, 43.65, 87.3, 43.65, 87.3, E, E * 2, G, G * 2]
    for b, f in enumerate(line):
        L.at(b + 0.5, bass(f, L.beat * 0.45), 0.35)
    return L.out(0.8)


def tempo():
    L = Loop(BASE_BPM['tempo'])
    for b in range(BEATS):
        L.at(b, kick(1.0), 1.0)
        if b % 2: L.at(b, clap(), 0.5)
        for q in (0.25, 0.5, 0.75): L.at(b + q, hat(q == 0.5), 0.15 if q == 0.5 else 0.1)
        L.at(b + 0.5, bass(A if b < 8 else G, L.beat * 0.45, 0.3), 0.45)
    for b in (3.5, 7.5, 11.5, 15.5):
        L.at(b, lead(440, L.beat * 0.4), 0.08)
    return L.out(0.85)


def fast():
    """경찰한테 쫓기는 모드: 두 음 사이렌 리드 (원래 있는 곡 멜로디 아님)"""
    L = Loop(BASE_BPM['fast'])
    for b in range(BEATS):
        L.at(b, kick(1.0), 1.0)
        if b % 2: L.at(b, snare(tone=220), 0.6)
        for q in (0.25, 0.5, 0.75): L.at(b + q, hat(), 0.13)
        L.at(b + 0.5, bass(A * 2 if b % 4 == 3 else A, L.beat * 0.4, 0.6), 0.45)
    for b in range(0, BEATS, 2):
        L.at(b, lead(660, L.beat * 0.95), 0.07)
        L.at(b + 1, lead(880, L.beat * 0.95), 0.07)
    return L.out(0.88)


def sprint():
    """뒤에 멧돼지 있음 모드: 제일 빽빽하고 거칠게"""
    L = Loop(BASE_BPM['sprint'])
    for b in range(BEATS):
        L.at(b, kick(1.2), 1.0)
        if b % 2: L.at(b, snare(tone=240, noise=1.0), 0.65)
        for q in (0.25, 0.5, 0.75): L.at(b + q, hat(), 0.14)
        for q in (0, 0.5): L.at(b + q, bass(A if b < 12 else C, L.beat * 0.4, 1.0), 0.45)
    for q in np.arange(14, 16, 0.25):  # 마지막 마디 스네어 롤
        L.at(q, snare(0.1, 260, 1.0), 0.25 + 0.15 * (q - 14))
    L.at(14, whoop(L.beat * 2), 0.06)
    return L.out(0.9)


def write(name, x):
    path = ROOT / 'assets' / 'beats' / f'{name}.wav'
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(x, -1, 1) * 32000).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(path.relative_to(ROOT), f'{len(x) / SR:.2f}s', f'{path.stat().st_size // 1024}KB')


if __name__ == '__main__':
    for name, fn in [('crawl', crawl), ('easy', easy), ('cruise', cruise), ('tempo', tempo), ('fast', fast), ('sprint', sprint)]:
        write(name, fn())
