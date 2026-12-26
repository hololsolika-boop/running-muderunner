"""전여친 목소리 고르기용 샘플. Supertonic 3 여자 목소리 F1~F5로 같은 대사를 한·영으로 읽는다.
앱에는 들어가지 않는다. 받아쓰기(whisper)로 글자를 빼먹지 않았는지도 확인한다."""
import json, pathlib, shutil, subprocess
import librosa, numpy as np, soundfile as sf
from faster_whisper import WhisperModel
from supertonic import TTS

here = pathlib.Path(__file__).parent
out = here.parent.parent / "docs/voice/samples"
out.mkdir(parents=True, exist_ok=True)
tmp = pathlib.Path("/tmp/voice"); tmp.mkdir(exist_ok=True)
lines = json.loads((here / "sample_lines.json").read_text())
tts = TTS(auto_download=True)
asr = WhisperModel("small", compute_type="int8")
report = []
for v in ("F1", "F2", "F3", "F4", "F5"):
    style = tts.get_voice_style(voice_name=v)
    for lang, texts in lines.items():
        parts, sr = [], None
        for i, t in enumerate(texts):
            wav, _ = tts.synthesize(t, voice_style=style, lang=lang, total_steps=12, speed=0.95)
            p = tmp / f"{v}-{lang}-{i}.wav"
            tts.save_audio(wav, str(p))
            y, sr = sf.read(p)
            y = y if y.ndim == 1 else y.mean(1)
            heard = " ".join(s.text.strip() for s in asr.transcribe(str(p), language=lang)[0])
            f0 = librosa.pyin(y.astype(np.float32), fmin=80, fmax=500, sr=sr)[0]
            report.append(dict(voice=v, lang=lang, text=t, heard=heard, sec=round(len(y) / sr, 2),
                               pitch=round(float(np.nanmedian(f0))), peak=round(float(abs(y).max()), 2)))
            parts += [y, np.zeros(int(sr * 0.9))]
        whole = tmp / f"{v}-{lang}.wav"
        sf.write(whole, np.concatenate(parts), sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", whole, "-af", "loudnorm=I=-16:TP=-1.5",
                        "-ar", "44100", "-ac", "1", "-b:a", "128k", out / f"{v}-{lang}.mp3"], check=True)
(out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
for r in report: print(r)
# 상업 이용 조건 확인용으로 라이선스 원문도 같이 남긴다
found = [p for p in pathlib.Path.home().glob(".cache/supertonic*/**/LICENSE*") if p.is_file()]
if found: shutil.copy(found[0], out / "MODEL-LICENSE.txt")
