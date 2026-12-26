"""전여친 목소리 샘플 2차. Qwen3-TTS(Apache 2.0)로 성격을 글로 주문해 목소리를 만든다. 앱에는 들어가지 않는다.
G1~G4: 한국어로 목소리를 만들고, 같은 목소리로 영어를 읽힌다. G5: 기본 한국어 목소리(Sohee)에 말투만 지시."""
import gc, json, pathlib, subprocess, sys, time
import numpy as np, soundfile as sf, torch
from qwen_tts import Qwen3TTSModel

who = sys.argv[1]
here = pathlib.Path(__file__).parent
out = here.parent.parent / "docs/voice/samples"; out.mkdir(parents=True, exist_ok=True)
lines = json.loads((here / "sample_lines.json").read_text())
STYLE = {
    "G1": "Korean woman, late 20s. Low, cool, slightly husky voice. Deadpan and emotionally detached, as if already bored of you. Flat intonation, unhurried, dry contempt, close to the microphone. No smile, no cheerfulness, not an announcer.",
    "G2": "Korean woman, mid 20s. Clear mid-pitched voice with a mocking smirk. Sarcastic ex-girlfriend, half laughing at you, stretching word endings teasingly, very natural casual conversation. Not an announcer.",
    "G3": "Korean woman, late 20s. Soft, breathy, elegant voice. Calm and sweet on the surface but icy and cruel underneath, quiet, slow, like a cold drama heroine ending a relationship. Not an announcer.",
    "G4": "Korean woman, mid 20s. Sharp, annoyed, fed up. Irritated ex-girlfriend sighing and snapping, clipped fast phrases, strong natural emotion, realistic everyday speech. Not an announcer.",
}
SOHEE = "차갑고 무심하게, 전 애인을 비꼬듯이. 감정 없이 낮고 건조하게 말한다."
torch.manual_seed(7)
def load(name): return Qwen3TTSModel.from_pretrained(f"Qwen/Qwen3-TTS-12Hz-1.7B-{name}", device_map="cpu", dtype=torch.bfloat16, attn_implementation="sdpa")
def save(lang, wav, sr):
    w = pathlib.Path(f"/tmp/{who}-{lang}.wav"); sf.write(w, np.asarray(wav, dtype=np.float32), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "128k", out / f"{who}-{lang}.mp3"], check=True)
    print(who, lang, round(len(wav) / sr, 1), "sec, elapsed", round(time.time() - t0), flush=True)
t0 = time.time()
ko, en = "\n".join(lines["ko"]), "\n".join(lines["en"])
opt = dict(max_new_tokens=600)  # 12Hz라 약 48초에서 끊는다
if who == "G5":
    m = load("CustomVoice")
    for lang, name, text in (("ko", "Korean", ko), ("en", "English", en)):
        w, sr = m.generate_custom_voice(text=text, language=name, speaker="Sohee", instruct=SOHEE, **opt); save(lang, w[0], sr)
else:
    m = load("VoiceDesign")
    w, sr = m.generate_voice_design(text=ko, language="Korean", instruct=STYLE[who], **opt); save("ko", w[0], sr)
    ref = (w[0], sr); del m; gc.collect()
    m = load("Base")
    prompt = m.create_voice_clone_prompt(ref_audio=ref, ref_text=ko)
    w, sr = m.generate_voice_clone(text=en, language="English", voice_clone_prompt=prompt, **opt); save("en", w[0], sr)
del m; gc.collect()
import librosa
from faster_whisper import WhisperModel
asr = WhisperModel("small", compute_type="int8"); rep = []
for lang in ("ko", "en"):
    p = f"/tmp/{who}-{lang}.wav"; y, sr = librosa.load(p, sr=16000)
    f0 = librosa.pyin(y, fmin=80, fmax=500, sr=sr)[0]
    rep.append(dict(voice=who, lang=lang, sec=round(len(y) / sr, 1), pitch=round(float(np.nanmedian(f0))), spread=round(float(np.nanstd(12 * np.log2(f0 / np.nanmedian(f0)))), 1),
                    heard=" ".join(s.text.strip() for s in asr.transcribe(p, language=lang)[0])))
(out / f"report-{who}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1)); print(rep)
