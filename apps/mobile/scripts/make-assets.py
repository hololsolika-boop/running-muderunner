"""앱 효과음(earcon)과 아이콘을 직접 합성한다. 외부 소리·그림 소스를 안 써서 라이선스 걱정이 없다.

python3 scripts/make-assets.py   (apps/mobile 에서 실행, Pillow 필요)
"""
import math
import struct
import wave
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SR = 44100


def tone(freq, dur, vol=0.5, attack=0.006, release=0.08):
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        env = min(1.0, t / attack) * min(1.0, max(0.0, (dur - t) / release))
        # 기본음 + 약한 배음: 맑은 마림바 비슷한 소리
        s = math.sin(2 * math.pi * freq * t) + 0.25 * math.sin(2 * math.pi * freq * 2 * t) * math.exp(-t * 18)
        out.append(s * env * math.exp(-t * 6) * vol)
    return out


def silence(dur):
    return [0.0] * int(SR * dur)


def write(name, samples):
    path = ROOT / 'assets' / 'sounds' / f'{name}.wav'
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s)) * 32000)) for s in samples))


C5, E5, G5, C6, A4, F5 = 523.25, 659.25, 783.99, 1046.5, 440.0, 698.46
# 빨리 = 올라가는 두 음, 천천히 = 내려가는 두 음, 좋아 = 밝은 3음, 경고 = 낮은 두 번, 안내 = 짧은 톡
write('speed_up', tone(C5, 0.11) + tone(G5, 0.16))
write('slow_down', tone(G5, 0.11) + tone(C5, 0.18))
write('good', tone(C5, 0.08, 0.4) + tone(E5, 0.08, 0.4) + tone(C6, 0.22, 0.45))
write('alert', tone(A4, 0.12, 0.6) + silence(0.06) + tone(A4, 0.16, 0.6))
write('info', tone(F5, 0.12, 0.35))

# 아이콘 PNG(assets/images)는 직접 받은 그림에서 만든 것이라 여기서 만들지 않아요.

print('done')
