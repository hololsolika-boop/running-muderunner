"""뽑아 둔 음성 파일로 apps/mobile/src/lib의 ex-clips.ts, coach-clips.ts, coach-clips-more.ts를 만든다: python3 scripts/voice/build_map.py (ffprobe 필요)"""
import json, pathlib, subprocess
root = pathlib.Path(__file__).parent.parent.parent

def rows(name, folder, keep=lambda i: True):
    out = []
    for x in json.loads((root / f"scripts/voice/{name}.json").read_text()):
        ids = [i for i in x["ids"] if keep(i)]
        if not ids: continue
        f = root / f"apps/mobile/assets/voice/{folder}/{x['file']}.m4a"
        if not f.exists(): print("없음:", x["text"]); continue
        ms = round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f])) * 1000)
        out += [f"  '{i}': [require('../../assets/voice/{folder}/{x['file']}.m4a'), {ms}]," for i in ids]
    return out

def write(file, const, about, lines):
    (root / f"apps/mobile/src/lib/{file}.ts").write_text(f"""/**
 * 자동 생성 파일 (scripts/voice/build_map.py). {about}: 대사 id → [파일, 길이(ms)]
 * AI 음성: Qwen3-TTS (Apache 2.0). 앱 화면에 AI 음성이라고 알린다.
 */
export const {const}: Record<string, readonly [src: number, ms: number]> = {{
""" + "\n".join(lines) + "\n};\n")
    print(file, len(lines), "개 연결")

more = lambda i: ".calm." in i or ".spicy." in i
write("ex-clips", "EX_CLIPS", "전여친 음성과 숫자", rows("ex-voice", "exf"))
write("coach-clips", "COACH_CLIPS", "코치 음성 (놀림 말투, 구간 이름)", rows("coach-voice", "coach", lambda i: not more(i)))
write("coach-clips-more", "COACH_CLIPS_MORE", "코치 음성 (친절, 욕 말투). Expo Go에 올릴 때만 비운다", rows("coach-voice", "coach", more))
