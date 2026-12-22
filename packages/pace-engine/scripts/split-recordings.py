#!/usr/bin/env python3
"""장 단위 녹음을 대사별 파일로 자른다.

  python3 split-recordings.py <녹음 폴더> <저장 폴더>

녹음 폴더의 01.m4a, 02.wav 같은 파일을 docs/voice/sheets.json의 장과 짝지어, 조용한 틈에서 자르고
음량을 맞춰 <저장 폴더>/<대사 id>.m4a 로 저장한다. 줄 수가 안 맞는 장은 저장하지 않고 알려 준다.
ffmpeg와 numpy가 필요하다.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

SHEETS = Path(__file__).resolve().parents[3] / "docs/voice/sheets.json"
AUDIO = {".m4a", ".wav", ".mp3", ".aac", ".caf", ".mp4"}
RATE, HOP = 16000, 320  # 20ms
GAP_S = 1.6  # 이보다 길게 조용하면 다음 줄
MIN_S = 0.12  # 이보다 짧은 소리는 잡음
LUFS = -16.0


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def segments(x):
    """말하는 구간 [(시작초, 끝초)]"""
    n = len(x) // HOP
    if n < 5:
        return []
    db = 20 * np.log10(np.sqrt((x[: n * HOP].reshape(n, HOP) ** 2).mean(1)) + 1e-6)
    floor, loud = np.percentile(db, 10), np.percentile(db, 98)
    if loud - floor < 10:
        return []
    on = np.flatnonzero(db > floor + (loud - floor) * 0.35)
    runs = np.split(on, np.flatnonzero(np.diff(on) > 5) + 1)  # 0.1초까지는 같은 소리
    out = []
    for r in runs:
        a, b = r[0] * HOP / RATE, (r[-1] + 1) * HOP / RATE
        if b - a < MIN_S:
            continue
        if out and a - out[-1][1] < GAP_S:
            out[-1][1] = b
        else:
            out.append([a, b])
    return out


def gain(path):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "ebur128", "-f", "null", "-"], check=True, capture_output=True, text=True).stderr
    return max(-20.0, min(30.0, LUFS - float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1])))


def main(src, dst):
    sheets = {s["no"]: s for s in json.loads(SHEETS.read_text(encoding="utf-8"))}
    dst.mkdir(parents=True, exist_ok=True)
    bad = saved = 0
    for f in sorted(p for p in src.iterdir() if p.suffix.lower() in AUDIO):
        sheet = sheets.get(f.stem) or sheets.get(f.stem.zfill(2))
        if not sheet:
            print(f"✗ {f.name}: 이런 장 번호가 없어요")
            bad += 1
            continue
        lines, segs = sheet["lines"], segments(decode(f))
        if len(segs) != len(lines):
            print(f"✗ {f.name}: 대본은 {len(lines)}줄인데 녹음에서 {len(segs)}개가 들려요. 끊긴 곳(초): " + ", ".join(f"{a:.1f}~{b:.1f}" for a, b in segs))
            bad += 1
            continue
        g = gain(f)
        for line, (a, b) in zip(lines, segs):
            a = max(0.0, a - 0.05)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-t", f"{b + 0.15 - a:.3f}", "-i", str(f), "-af", f"volume={g:.1f}dB,alimiter=limit=0.9:level=false",
                            "-vn", "-ac", "1", "-ar", "44100", "-c:a", "aac", "-b:a", "96k", str(dst / f"{line['id']}.m4a")], check=True)
            saved += 1
        print(f"✓ {f.name}: {len(lines)}줄")
    print(f"저장 {saved}개, 다시 볼 장 {bad}개")
    return 1 if bad else 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2])))
