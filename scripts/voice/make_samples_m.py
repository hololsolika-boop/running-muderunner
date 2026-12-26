"""전남친 목소리 샘플. Qwen3-TTS(Apache 2.0)로 성격을 글로 주문해 만든다. 앱에는 들어가지 않는다.
여러 번 뽑아 받아쓰기가 대본과 제일 잘 맞고 남자 높이인 것을 고른다. 고른 목소리는 전남친 대사를 전부 읽힐 때 기준 음성이 된다."""
import difflib, json, pathlib, re, subprocess, sys, time
import librosa, numpy as np, soundfile as sf, torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

who = sys.argv[1]; t0 = time.time()
out = pathlib.Path(__file__).parent.parent.parent / "docs/voice/samples"; out.mkdir(parents=True, exist_ok=True)
TEXT = "뛴다고? 네가? 그래, 뭐. 며칠 가나 보자. 그럼 그렇지. 힘들면 그만둬. 너 그거 잘하잖아. 또 말없이 느려지네. 답장도 그렇게 느려지더니. 너랑 왜 헤어졌는지 까먹을 뻔했는데, 고맙다. 바로 생각났어."
# 말하듯이 쉬는 자리를 넣은 대사 (낱말은 대본 그대로)
SAY = "뛴다고? ...네가? 그래, 뭐. 며칠 가나 보자. ...그럼 그렇지. 힘들면 그만둬. ...너 그거 잘하잖아. 또 말없이 느려지네. ...답장도 그렇게 느려지더니. 너랑 왜 헤어졌는지, 까먹을 뻔했는데... 고맙다. 바로 생각났어."
END = " Spontaneous everyday Korean speech, not reading a script, not an announcer, not cartoonish, no exaggerated intonation."
STYLE = {
    "M1": "Korean actor, man in his late 20s, playful cruel ex-boyfriend in a realistic TV drama. Low relaxed natural voice, amused and condescending, smiling while he talks, slow and unhurried, drawn-out sentence endings that fall instead of rise, small pauses and breaths.",
    "M2": "Korean man, late 20s, talking to his ex-girlfriend on the phone late at night, recorded candidly. Deep, slightly husky voice, a small breathy scoff, words trailing off at sentence endings, audible breaths, subtle vocal fry. Lazy, bored, intimate.",
    "M3": "Korean man, mid 20s, clear light baritone. Cocky and handsome ex-boyfriend who knows he is charming, teasing with a smirk, half laughing under his breath, very natural casual conversation.",
    "M4": "Korean man, around 30. Soft, warm, gentle low voice that sounds kind on the surface but is icy underneath, quiet and slow, like a cold drama lead ending a relationship. Calm, no laughing.",
    "M5": "Korean man, late 20s. Dry, flat, deadpan low voice. Emotionally detached ex-boyfriend already tired of you, short sighs, clipped plain phrases, tired contempt.",
}
flags = pathlib.Path("/proc/cpuinfo").read_text()
dtype = torch.bfloat16 if re.search(r"avx512_bf16|amx_bf16", flags) else torch.float32
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cpu", dtype=dtype, attn_implementation="sdpa")
asr = WhisperModel("small", compute_type="int8")
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", s.lower())
best = None
for seed in (11, 23, 42, 77):
    if best and time.time() - t0 > 25 * 60: break
    torch.manual_seed(seed)
    w, sr = m.generate_voice_design(text=SAY, language="Korean", instruct=STYLE[who] + END, max_new_tokens=450, temperature=0.85, top_p=0.95)
    y = librosa.effects.trim(np.asarray(w[0], dtype=np.float32), top_db=45)[0]
    y16 = librosa.resample(y, orig_sr=sr, target_sr=16000)
    heard = " ".join(s.text.strip() for s in asr.transcribe(y16, language="ko")[0])
    f0 = float(np.nanmedian(librosa.pyin(y16, fmin=60, fmax=400, sr=16000)[0]))
    r = difflib.SequenceMatcher(None, norm(TEXT), norm(heard)).ratio()
    rep = dict(voice=who, seed=seed, sec=round(len(y) / sr, 1), pitch=round(f0), match=round(r, 2), heard=heard)
    print(rep, round(time.time() - t0), flush=True)
    s = r - (0.3 if f0 > 170 else 0)  # 여자처럼 높으면 뒤로
    if best is None or s > best[0]: best = (s, y, sr, rep)
_, y, sr, rep = best
w = f"/tmp/{who}.wav"; sf.write(w, y, sr)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "128k", out / f"{who}-ko.mp3"], check=True)
(out / f"report-{who}.json").write_text(json.dumps([rep], ensure_ascii=False, indent=1))
