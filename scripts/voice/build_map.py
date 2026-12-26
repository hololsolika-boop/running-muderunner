"""뽑아 둔 전여친 음성 파일로 apps/mobile/src/lib/ex-clips.ts를 만든다: python3 scripts/voice/build_map.py (ffprobe 필요)"""
import json, pathlib, subprocess
root = pathlib.Path(__file__).parent.parent.parent
rows, missing = [], []
for x in json.loads((root / "scripts/voice/ex-voice.json").read_text()):
    f = root / f"apps/mobile/assets/voice/exf/{x['file']}.m4a"
    if not f.exists(): missing.append(x["text"]); continue
    ms = round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f])) * 1000)
    rows += [f"  '{i}': [require('../../assets/voice/exf/{x['file']}.m4a'), {ms}]," for i in x["ids"]]
(root / "apps/mobile/src/lib/ex-clips.ts").write_text("""/**
 * 자동 생성 파일 (scripts/voice/build_map.py). 전여친 음성: 대사 id → [파일, 길이(ms)]
 * AI 음성: Qwen3-TTS (Apache 2.0). 앱 화면에 AI 음성이라고 알린다.
 */
export const EX_CLIPS: Record<string, readonly [src: number, ms: number]> = {
""" + "\n".join(rows) + "\n};\n")
print(len(rows), "개 연결, 없는 것:", missing)
