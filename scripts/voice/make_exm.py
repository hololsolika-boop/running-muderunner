"""전남친 음성 뽑기: python make_exm.py <조각 번호> <조각 수>. 무료 Qwen3-TTS(Apache 2.0)로 M1 목소리를 이어 쓴다.
exm-voice.json의 대사를 읽혀 apps/mobile/assets/voice/exm에 넣는다. 이미 있는 파일은 건너뛴다.
대사는 여러 번 읽혀서 사람처럼 들리는 것을 고른다: 대본과 맞고, 끝 글자까지 들리고, 말끝이 뚝 끊기거나 늘어지지 않고, 높낮이가 살아 있고, M1과 같은 사람."""
import difflib, json, pathlib, re, subprocess, sys, time
import librosa, numpy as np, soundfile as sf, torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

shard, shards = int(sys.argv[1]), int(sys.argv[2]); t0 = time.time()
FIRST, TAKES = 201, 14  # 다시 뽑을 때는 FIRST를 바꿔야 다른 소리가 나온다
here = pathlib.Path(__file__).parent; out = here.parent.parent / "apps/mobile/assets/voice/exm"; out.mkdir(parents=True, exist_ok=True)
rep_dir = here / "report"; rep_dir.mkdir(exist_ok=True)
todo = [x for x in json.loads((here / "exm-voice.json").read_text()) if not (out / f"{x['file']}.m4a").exists()][shard::shards]
if not todo: sys.exit(0)
REF = "네가? 그래, 뭐. 며칠 가나 보자. 그럼 그렇지. 힘들면 그만둬. 너 그거 잘하잖아. 또 말없이 느려지네. 답장도 그렇게 느려지더니. 너랑 왜 헤어졌는지, 까먹을 뻔했는데, 고맙다. 바로 생각났어."
flags = pathlib.Path("/proc/cpuinfo").read_text()
dtype = torch.bfloat16 if re.search(r"avx512_bf16|amx_bf16", flags) else torch.float32
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map="cpu", dtype=dtype, attn_implementation="sdpa")
ref, rsr = librosa.load(here / "m1.mp3", sr=24000)
prompt = m.create_voice_clone_prompt(ref_audio=(ref, rsr), ref_text=REF)
asr = WhisperModel("small", compute_type="int8")
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"(?<=\d)\s*kg", "킬로", s.lower()))
def speaker(y):
    try:
        e = m.model.extract_speaker_embedding(audio=np.asarray(y, dtype=np.float32), sr=24000).float().flatten().numpy()
        return e / np.linalg.norm(e)
    except Exception as e:
        print("목소리 비교 못 함:", repr(e)[:120], flush=True); return None
who = speaker(ref); print(dtype, "할 것", len(todo), "목소리 비교", who is not None, flush=True)

def tidy(y, sr):
    """앞뒤 조용한 곳을 자르고(말끝 여운은 남김), 문장 사이가 0.5초 넘게 비면 0.42초로 줄인다"""
    iv = librosa.effects.split(y, top_db=42, frame_length=1024, hop_length=256)
    iv = [(a, b) for a, b in iv if b - a > sr * 0.05]
    if not iv: return y, 0.0, 0.0
    a0, b1 = max(0, iv[0][0] - int(sr * 0.03)), min(len(y), iv[-1][1] + int(sr * 0.14))
    parts, at = [], a0
    for (_, e), (s, _) in zip(iv, iv[1:]):
        if s - e > sr * 0.5:
            cut = (s - e - int(sr * 0.42)) // 2; mid = (s + e) // 2
            parts.append(y[at:mid - cut]); at = mid + cut
    parts.append(y[at:b1])
    return np.concatenate(parts), sum(b - a for a, b in iv) / sr, (len(y) - iv[-1][1]) / sr

def judge(x, y, talk, tail, sr):
    y16 = librosa.resample(y, orig_sr=sr, target_sr=16000)
    heard = " ".join(s.text.strip() for s in asr.transcribe(np.pad(y16, 4000), language="ko")[0])
    h = norm(heard); wants = [norm(x["text"]), norm(x["say"])]
    r = max(difflib.SequenceMatcher(None, w, h).ratio() for w in wants)
    s = r; n = len(wants[1])
    d = dict(match=round(r, 2), heard=heard)
    if not n * 0.08 <= len(y) / sr <= n * 0.30 + 1.3: s -= 0.4
    if not x["file"].startswith("ex_"): return s, d
    if h[-1:] and not any(w.endswith(h[-1:]) for w in wants): s -= 0.08   # 끝 글자가 다르게 들림
    rate = n / max(talk, 0.1)                                             # 말하는 빠르기 (글자/초)
    s -= 0.05 * max(0, 4.6 - rate) + 0.05 * max(0, rate - 8.5)
    if tail < 0.03: s -= 0.12                                             # 여운 없이 뚝 끝남
    f0 = librosa.pyin(y16, fmin=60, fmax=350, sr=16000)[0]; v = f0[~np.isnan(f0)]
    d.update(rate=round(rate, 1), tail=round(tail, 2))
    if len(v) > 12:
        st = 12 * np.log2(v / np.median(v)); move = float(np.percentile(st, 90) - np.percentile(st, 10)); end = float(np.median(st[-6:]))
        s -= 0.03 * max(0, 3.5 - move) + 0.02 * max(0, move - 13)          # 밋밋하거나 과장된 높낮이
        if not x["say"].rstrip().endswith("?"): s -= 0.03 * max(0, end - 0.5)  # 묻는 말이 아닌데 끝이 올라감
        off = abs(12 * np.log2(np.median(v) / 119)); s -= 0.03 * max(0, off - 3)
        d.update(pitch=round(float(np.median(v))), move=round(move, 1), end=round(end, 1))
    if who is not None and len(y) > sr * 0.6:
        e = speaker(y)
        if e is not None: c = float(e @ who); s += 0.5 * (c - 0.9); d["same"] = round(c, 3)
    return s, d

rep = []
for x in todo:
    if time.time() - t0 > 50 * 60: print("시간이 다 돼서 여기까지", flush=True); break
    line = x["file"].startswith("ex_"); n = len(norm(x["say"])); best = None
    for seed in range(FIRST, FIRST + (TAKES if line else 20 if n < 2 else 8)):
        torch.manual_seed(seed)
        w, sr = m.generate_voice_clone(text="십 초, 뒤." if x["text"] == "뒤" else x["say"], language="Korean", voice_clone_prompt=prompt, max_new_tokens=min(170, 45 + n * 5), temperature=0.9 if line else 0.7, top_p=0.95)
        y, talk, tail = tidy(np.asarray(w[0], dtype=np.float32), sr)
        if x["text"] == "뒤":  # 한 글자만 읽히면 뭉개진다. '십 초, 뒤.'로 읽혀 뒤만 잘라 쓴다
            iv = librosa.effects.split(y, top_db=32, frame_length=512, hop_length=128); iv = [i for i in iv if i[1] - i[0] > sr * 0.05]
            h16 = librosa.resample(y, orig_sr=sr, target_sr=16000); heard = " ".join(t.text for t in asr.transcribe(np.pad(h16, 4000), language="ko")[0])
            last = (iv[-1][1] - iv[-1][0]) / sr; gap = (iv[-1][0] - iv[-2][1]) / sr if len(iv) > 1 else 0
            s = float(norm(heard).endswith("초뒤") and gap > 0.06 and 0.14 < last < 0.5); d = dict(match=s, heard=heard, gap=round(gap, 2), last=round(last, 2))
            y = y[max(0, iv[-1][0] - int(sr * 0.03)):]
        else: s, d = judge(x, y, talk, tail, sr)
        if best is None or s > best[0]: best = (s, y, dict(d, seed=seed))
        if not line and s >= 0.95: break
    s, y, d = best
    y = y * min(0.09 / (np.sqrt(np.mean(y ** 2)) + 1e-9), 0.95 / (np.abs(y).max() + 1e-9))
    a, b = int(sr * 0.012), int(sr * (0.09 if line else 0.04)); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))
    if not line: y = y[:max(len(y) - int(sr * 0.06), 1)]; y[-b:] *= np.linspace(1, 0, b)  # 숫자는 이어 붙이니 뒤를 짧게
    sf.write("/tmp/x.wav", np.pad(y, (int(sr * 0.02), int(sr * 0.04))), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/x.wav", "-af", "highpass=f=60", "-ar", "24000", "-ac", "1", "-c:a", "aac", "-b:a", "64k", out / f"{x['file']}.m4a"], check=True)
    rep.append(dict(file=x["file"], text=x["text"], score=round(float(s), 2), sec=round(len(y) / sr, 2), **d)); print(rep[-1], round(time.time() - t0), flush=True)
(rep_dir / f"exm-{shard}-{int(t0)}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
