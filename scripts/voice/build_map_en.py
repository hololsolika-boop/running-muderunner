"""뽑아 둔 영어 음성으로 apps/mobile/src/lib/en-clips.ts를 만든다: python3 scripts/voice/build_map_en.py (ffprobe 필요)
en-voice.json에 없는 옛 음성 파일은 지운다."""
import json, pathlib, subprocess
from concurrent.futures import ThreadPoolExecutor
root = pathlib.Path(__file__).parent.parent.parent; base = root / "apps/mobile/assets/voice/en"
rows = json.loads((root / "scripts/voice/en-voice.json").read_text())
want = {f"{x['who']}/{x['file']}.m4a" for x in rows}
for f in base.glob("*/*.m4a"):
    if f"{f.parent.name}/{f.name}" not in want: f.unlink(); print("지움", f.name)
ms = lambda x: round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", base / x["who"] / f"{x['file']}.m4a"])) * 1000)
have = [x for x in rows if (base / x["who"] / f"{x['file']}.m4a").exists()]
with ThreadPoolExecutor(8) as p: length = dict(zip((id(x) for x in have), p.map(ms, have)))
def lines(keep):
    return "".join(f"  {json.dumps(i, ensure_ascii=False)}: [require('../../assets/voice/en/{x['who']}/{x['file']}.m4a'), {length[id(x)]}],\n" for x in have for i in x["ids"] if keep(x["who"], i))
more = lambda i: ".calm." in i or ".spicy." in i
him = lambda w: w == "exm"
hers = lambda i: i.startswith(("ex.", "num.", "info.", "name.gear."))
out = """/**
 * 자동 생성 파일 (scripts/voice/build_map_en.py). 영어 음성: 대사 id → [파일, 길이(ms)]
 * AI 음성: Qwen3-TTS (Apache 2.0). 앱 화면에 AI 음성이라고 알린다. 빈 id는 기기 음성으로 읽는다.
 */
type Clips = Record<string, readonly [src: number, ms: number]>;
"""
for name, about, keep in (
    ("EN_EX_CLIPS", "전여친과 숫자", lambda w, i: not him(w) and hers(i)),
    ("EN_COACH_CLIPS", "코치 (놀림 말투, 구간 이름)", lambda w, i: not him(w) and not hers(i) and not more(i)),
    ("EN_COACH_CLIPS_MORE", "코치 (친절, 욕 말투)", lambda w, i: not him(w) and not hers(i) and more(i)),
    ("EN_EXM_CLIPS", "전남친과 숫자", lambda w, i: him(w)),
): out += f"/** {about} */\nexport const {name}: Clips = {{\n{lines(keep)}}};\n"
(root / "apps/mobile/src/lib/en-clips.ts").write_text(out)
print("영어 음성", len(have), "/", len(rows))
