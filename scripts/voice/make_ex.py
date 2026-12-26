"""전여친과 코치 음성 뽑기: python make_ex.py <조각 번호> <조각 수>. 무료 Qwen3-TTS(Apache 2.0)로 H4 목소리를 이어 쓴다.
ex-voice.json과 coach-voice.json의 대사를 하나씩 읽혀 apps/mobile/assets/voice/exf, coach에 넣는다. 이미 있는 파일은 건너뛴다.
받아쓰기로 대본과 맞는지 보고 제일 잘 맞는 것을 고른다."""
import difflib, json, pathlib, re, subprocess, sys, time
import librosa, numpy as np, soundfile as sf, torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

shard, shards = int(sys.argv[1]), int(sys.argv[2]); t0 = time.time()
here = pathlib.Path(__file__).parent; voices = here.parent.parent / "apps/mobile/assets/voice"
rep_dir = here / "report"; rep_dir.mkdir(exist_ok=True)
items = []
for name, d in (("ex-voice", "exf"), ("coach-voice", "coach")):
    (voices / d).mkdir(parents=True, exist_ok=True)
    items += [dict(x, out=voices / d / f"{x['file']}.m4a") for x in json.loads((here / f"{name}.json").read_text())]
todo = [x for x in items if not x["out"].exists()][shard::shards]
if not todo: sys.exit(0)
REF = "나 잊으려고, 뛰는 거야? ...난 너 잊는 데, 하루 걸렸는데. ...그게 다야? 힘들어? ...너랑 만난 사람도 있는데. 헤어지길 잘했다는 생각... 오늘만 세 번째야. 다 했네. ...근데, 그걸 왜 내가 알아야 해?"
# bf16 명령이 없는 CPU에서 bfloat16을 쓰면 수십 배 느려진다
flags = pathlib.Path("/proc/cpuinfo").read_text()
dtype = torch.bfloat16 if re.search(r"avx512_bf16|amx_bf16", flags) else torch.float32
print(re.search(r"model name.*", flags).group(), dtype, "할 것", len(todo), flush=True)
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map="cpu", dtype=dtype, attn_implementation="sdpa")
ref, rsr = librosa.load(here / "h4.mp3", sr=24000)
prompt = m.create_voice_clone_prompt(ref_audio=(ref, rsr), ref_text=REF)
asr = WhisperModel("small", compute_type="int8")
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"(?<=\d)\s*kg", "킬로", s.lower()))
# 다시 뽑을 때는 이 숫자를 바꿔야 다른 소리가 나온다
FIRST = 11
rep = []
for x in todo:
    if time.time() - t0 > 55 * 60: print("시간이 다 돼서 여기까지", flush=True); break
    n = len(norm(x["say"])); best = None
    for seed in range(FIRST, FIRST + 12):
        torch.manual_seed(seed)
        w, sr = m.generate_voice_clone(text=x["say"], language="Korean", voice_clone_prompt=prompt, max_new_tokens=min(150, 25 + n * 5), temperature=0.85, top_p=0.95)
        y = librosa.effects.trim(np.asarray(w[0], dtype=np.float32), top_db=38)[0]; sec = len(y) / sr
        pad = np.pad(librosa.resample(y, orig_sr=sr, target_sr=16000), 4000)
        heard = " ".join(s.text.strip() for s in asr.transcribe(pad, language="ko")[0])
        r = max(difflib.SequenceMatcher(None, norm(t), norm(heard)).ratio() for t in (x["text"], x["say"]))
        if not n * 0.09 <= sec <= n * 0.32 + 1.3: r -= 0.4  # 너무 짧거나 늘어지면 이상한 것
        if best is None or r > best[0]: best = (r, y, heard, sec, seed)
        if r >= 0.95: break
    r, y, heard, sec, seed = best
    y = y * min(0.09 / (np.sqrt(np.mean(y ** 2)) + 1e-9), 0.95 / (np.abs(y).max() + 1e-9))
    f = int(sr * 0.015); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    sf.write("/tmp/x.wav", np.pad(y, (int(sr * 0.02), int(sr * 0.05))), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/x.wav", "-ar", "24000", "-ac", "1", "-c:a", "aac", "-b:a", "48k", x["out"]], check=True)
    rep.append(dict(file=x["file"], text=x["text"], heard=heard, match=round(float(r), 2), sec=round(sec, 2), seed=seed)); print(rep[-1], round(time.time() - t0), flush=True)
(rep_dir / f"{shard}-{int(t0)}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
