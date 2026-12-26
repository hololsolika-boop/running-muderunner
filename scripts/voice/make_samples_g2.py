"""G2(비웃는 전여친)를 더 사람같이. H1·H2: G2 목소리 그대로 복제해 연기만 바꾼다. H3·H4: 성격 주문을 새로 쓴다.
한 줄씩 여러 번 읽혀서 받아쓰기가 대본과 제일 잘 맞는 것을 고른다."""
import difflib, gc, json, pathlib, re, subprocess, sys, time
import librosa, numpy as np, soundfile as sf, torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

who = sys.argv[1]; t0 = time.time()
here = pathlib.Path(__file__).parent; out = here.parent.parent / "docs/voice/samples"
L = json.loads((here / "sample_lines.json").read_text())
# 말하듯이 쉬는 자리를 넣은 대사 (낱말은 대본 그대로)
SAY = {
    "ko": ["나 잊으려고, 뛰는 거야? ...난 너 잊는 데, 하루 걸렸는데.", "...그게 다야?", "힘들어? ...너랑 만난 사람도 있는데.", "헤어지길 잘했다는 생각... 오늘만 세 번째야.", "다 했네. ...근데, 그걸 왜 내가 알아야 해?"],
    "en": ["Running to forget me? ...It took me a day, to forget you.", "...That's it?", "You think this is hard? ...I dated you.", "That's the third time today... I've been glad we broke up.", "You did it. ...Why are you telling me?"],
}
STYLE = {
    "H3": "Real Korean woman in her mid 20s talking to her ex-boyfriend on the phone, recorded candidly. Mocking smirk, a small breathy scoff, half laughing under her breath. Natural mid-low speaking pitch, uneven rhythm, words trailing off and swallowed at sentence endings, audible breaths, subtle vocal fry. Understated, intimate, lived-in acting like a Korean indie film. Not animated, not cute, not an announcer, no exaggerated intonation.",
    "H4": "Korean actress, mid 20s, playful cruel ex-girlfriend in a realistic TV drama. Clear natural voice at normal conversational pitch, amused and condescending, teasing slowly, smiling while she talks, drawn-out relaxed sentence endings that fall instead of rise, small pauses and breaths. Spontaneous everyday speech, not reading a script, not cartoonish.",
}
asr = WhisperModel("small", compute_type="int8")
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", s.lower())
def load(n): return Qwen3TTSModel.from_pretrained(f"Qwen/Qwen3-TTS-12Hz-1.7B-{n}", device_map="cpu", dtype=torch.bfloat16, attn_implementation="sdpa")
def score(y, sr, text, lang):
    y16 = librosa.resample(np.asarray(y, dtype=np.float32), orig_sr=sr, target_sr=16000)
    heard = " ".join(s.text.strip() for s in asr.transcribe(y16, language=lang)[0])
    return difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio(), heard
def finish(lang, y, sr):
    w = f"/tmp/{who}-{lang}.wav"; sf.write(w, y, sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "128k", out / f"{who}-{lang}.mp3"], check=True)
    y16, _ = librosa.load(w, sr=16000); f0 = librosa.pyin(y16, fmin=80, fmax=500, sr=16000)[0]
    r, heard = score(y, sr, " ".join(L[lang]), lang)
    rep.append(dict(voice=who, lang=lang, sec=round(len(y) / sr, 1), pitch=round(float(np.nanmedian(f0))), match=round(r, 2), heard=heard)); print(rep[-1], round(time.time() - t0), flush=True)
rep = []; hot = dict(temperature=1.0 if who == "H2" else 0.85, top_p=0.95)
if who in STYLE:
    m = load("VoiceDesign"); best = (-1,)
    for seed in (11, 23, 42):
        torch.manual_seed(seed)
        w, sr = m.generate_voice_design(text=" ".join(SAY["ko"]), language="Korean", instruct=STYLE[who], max_new_tokens=450, **hot)
        r, heard = score(w[0], sr, " ".join(L["ko"]), "ko"); print(seed, round(r, 2), heard, flush=True)
        if r > best[0]: best = (r, w[0], sr)
    _, y, sr = best; finish("ko", y, sr); ref, ref_text, langs = (y, sr), " ".join(SAY["ko"]), ("en",); del m; gc.collect()
else:
    y, sr = librosa.load(out / "G2-ko.mp3", sr=24000)
    ref, ref_text, langs = (y, sr), "응? " + " ".join(L["ko"]), ("ko", "en")
m = load("Base"); prompt = m.create_voice_clone_prompt(ref_audio=ref, ref_text=ref_text)
for lang in langs:
    parts = []
    for text, say in zip(L[lang], SAY[lang]):
        best = (-1,)
        for seed in (1, 2, 3):
            torch.manual_seed(seed)
            w, sr = m.generate_voice_clone(text=say, language={"ko": "Korean", "en": "English"}[lang], voice_clone_prompt=prompt, max_new_tokens=110, **hot)
            r, _ = score(w[0], sr, text, lang)
            if r > best[0]: best = (r, w[0])
            if r > 0.93: break
        parts += [librosa.effects.trim(np.asarray(best[1], dtype=np.float32), top_db=45)[0], np.zeros(int(sr * 0.8), dtype=np.float32)]
    finish(lang, np.concatenate(parts), sr)
(out / f"report-{who}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
