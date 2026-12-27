"""영어 음성 뽑기 (무료 Qwen3-TTS, Apache 2.0).
python make_en.py ref                 : 전남친(M1)의 영어 기준 음성 m1-en.mp3를 만든다. 있으면 아무것도 안 한다
python make_en.py <조각 번호> <조각 수> : en-voice.json의 대사를 읽혀 apps/mobile/assets/voice/en/<who>에 넣는다. 이미 있는 파일은 건너뛴다
전여친과 코치는 한국어와 같은 사람(H4)의 영어 샘플 h4-en.mp3를 이어 쓴다. 여러 번 읽혀서 대본과 맞고, 같은 사람 같고, 뚝 끊기지 않는 것을 고른다."""
import difflib, json, pathlib, re, subprocess, sys, time
import librosa, numpy as np, soundfile as sf, torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

t0 = time.time(); here = pathlib.Path(__file__).parent; voices = here.parent.parent / "apps/mobile/assets/voice/en"
making_ref = sys.argv[1] == "ref"
if making_ref and (here / "m1-en.mp3").exists(): sys.exit(0)
H4_EN = "Running to forget me? It took me a day to forget you. That's it? You think this is hard? I dated you. That's the third time today I've been glad we broke up. You did it. Why are you telling me?"
M1_KO = "네가? 그래, 뭐. 며칠 가나 보자. 그럼 그렇지. 힘들면 그만둬. 너 그거 잘하잖아. 또 말없이 느려지네. 답장도 그렇게 느려지더니. 너랑 왜 헤어졌는지, 까먹을 뻔했는데, 고맙다. 바로 생각났어."
HIS = ["You? Running? Okay. Let's see how many days this lasts.", "If it's hard, just quit. You're good at that.", "Slowing down without a word. Your texts did the same thing.", "I almost forgot why we broke up. Thanks. It just came back to me."]
FIRST = 501  # 다시 뽑을 때는 이 숫자를 바꿔야 다른 소리가 나온다
LIMIT_S = 150 * 60

flags = pathlib.Path("/proc/cpuinfo").read_text()
dtype = torch.bfloat16 if re.search(r"avx512_bf16|amx_bf16", flags) else torch.float32
if not making_ref:
    shard, shards = int(sys.argv[1]), int(sys.argv[2])
    rows = json.loads((here / "en-voice.json").read_text())
    todo = [x for x in rows if not (voices / x["who"] / f"{x['file']}.m4a").exists()][shard::shards]
    if not todo: sys.exit(0)
    print(dtype, "할 것", len(todo), flush=True)
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map="cpu", dtype=dtype, attn_implementation="sdpa")
asr = WhisperModel("small.en", compute_type="int8")
norm = lambda s: re.sub(r"[^0-9a-z]", "", s.lower())

def speaker(y):
    try:
        e = m.model.extract_speaker_embedding(audio=np.asarray(y, dtype=np.float32), sr=24000).float().flatten().numpy()
        return e / np.linalg.norm(e)
    except Exception as e:
        print("목소리 비교 못 함:", repr(e)[:120], flush=True); return None

def voice(file, text):
    y, sr = librosa.load(here / file, sr=24000)
    return dict(prompt=m.create_voice_clone_prompt(ref_audio=(y, sr), ref_text=text), who=speaker(y))

def tidy(y, sr):
    """앞뒤 조용한 곳을 자르고(말끝 여운은 남김), 문장 사이가 0.5초 넘게 비면 0.42초로 줄인다"""
    iv = [(a, b) for a, b in librosa.effects.split(y, top_db=42, frame_length=1024, hop_length=256) if b - a > sr * 0.05]
    if not iv: return y, 0.0
    a0, b1 = max(0, iv[0][0] - int(sr * 0.03)), min(len(y), iv[-1][1] + int(sr * 0.14))
    parts, at = [], a0
    for (_, e), (s, _) in zip(iv, iv[1:]):
        if s - e > sr * 0.5:
            cut = (s - e - int(sr * 0.42)) // 2; mid = (s + e) // 2
            parts.append(y[at:mid - cut]); at = mid + cut
    parts.append(y[at:b1])
    return np.concatenate(parts), (len(y) - iv[-1][1]) / sr

def judge(text, say, y, tail, sr, v, line):
    heard = " ".join(s.text.strip() for s in asr.transcribe(np.pad(librosa.resample(y, orig_sr=sr, target_sr=16000), 4000), language="en")[0])
    h = norm(heard); s = r = max(difflib.SequenceMatcher(None, norm(w), h).ratio() for w in (text, say))
    n = len(norm(say)); sec = len(y) / sr
    if not n * 0.04 <= sec <= n * 0.12 + 1.4: s -= 0.4  # 너무 짧거나 늘어지면 이상한 것
    d = dict(match=round(r, 2), heard=heard)
    if line:
        if tail < 0.03: s -= 0.12                         # 여운 없이 뚝 끝남
        if v["who"] is not None and sec > 0.6:
            e = speaker(y)
            if e is not None: c = float(e @ v["who"]); s += 0.5 * min(0, c - 0.85); d["same"] = round(c, 3)
    return s, d

def read(text, say, v, line, takes, enough):
    n = len(norm(say)); best = None
    for seed in range(FIRST, FIRST + takes):
        torch.manual_seed(seed)
        w, sr = m.generate_voice_clone(text=say, language="English", voice_clone_prompt=v["prompt"], max_new_tokens=int(min(220, 45 + n * 1.7)), temperature=0.9 if line else 0.7, top_p=0.95)
        y, tail = tidy(np.asarray(w[0], dtype=np.float32), sr)
        if len(y) < sr * 0.1: continue
        s, d = judge(text, say, y, tail, sr, v, line)
        if best is None or s > best[0]: best = (s, y, dict(d, seed=seed), sr)
        if s >= enough: break
    return best

if making_ref:
    v = voice("m1.mp3", M1_KO); out = []
    for t in HIS:
        s, y, d, sr = read(t, t, v, True, 12, 9); print(round(s, 2), d, flush=True); out += [y, np.zeros(int(sr * 0.6), dtype=np.float32)]
    sf.write("/tmp/ref.wav", np.concatenate(out), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/ref.wav", "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "128k", here / "m1-en.mp3"], check=True)
    sys.exit(0)

V = {}
rep = []
for x in todo:
    if time.time() - t0 > LIMIT_S: print("시간이 다 돼서 여기까지", flush=True); break
    him, line = x["who"] == "exm", x["line"]
    if him not in V: V[him] = voice("m1-en.mp3", " ".join(HIS)) if him else voice("h4-en.mp3", H4_EN)
    ex = line and x["who"] != "coach"
    best = read(x["text"], x["say"], V[him], line, 8 if ex else 10, 9 if ex else 0.95)
    if best is None: print("못 만듦", x["text"], flush=True); continue
    s, y, d, sr = best
    y = y * min(0.09 / (np.sqrt(np.mean(y ** 2)) + 1e-9), 0.95 / (np.abs(y).max() + 1e-9))
    a, b = int(sr * 0.012), int(sr * (0.09 if line else 0.04)); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))
    if not line: y = y[:max(len(y) - int(sr * 0.06), b + 1)]; y[-b:] *= np.linspace(1, 0, b)  # 숫자는 이어 붙이니 뒤를 짧게
    sf.write("/tmp/x.wav", np.pad(y, (int(sr * 0.02), int(sr * 0.04))), sr)
    (voices / x["who"]).mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/x.wav", "-af", "highpass=f=60", "-ar", "24000", "-ac", "1", "-c:a", "aac", "-b:a", "48k", voices / x["who"] / f"{x['file']}.m4a"], check=True)
    rep.append(dict(who=x["who"], file=x["file"], text=x["text"], score=round(float(s), 2), sec=round(len(y) / sr, 2), **d)); print(rep[-1], round(time.time() - t0), flush=True)
(here / "report").mkdir(exist_ok=True)
(here / "report" / f"en-{shard}-{int(t0)}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
