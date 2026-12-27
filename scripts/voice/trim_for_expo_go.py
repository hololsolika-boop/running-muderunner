"""Expo Go에 올리기 직전에만 돌린다 (iphone-expo-go.yml). EAS Update는 한 번에 파일 1000개까지라 시험용에서만 음성을 줄인다.
저장소와 스토어용 빌드에는 다 들어 있다.
- 코치의 친절·욕 말투 음성: 뺌 (기기 음성으로 나온다)
- 코치 놀림 말투: 상황마다 대사를 8개까지만 쓴다. 대사도 같이 줄여서 기기 음성이 섞이지 않는다
- 22킬로부터의 거리: 뺌
- 앱에서 안 나오는 것: 코치의 룰렛 시작·마무리, 전남친의 예고와 룰렛 모드 이름
- 한국어와 영어 중 하나만 넣는다: python3 trim_for_expo_go.py [ko|en]. 다른 언어로 바꾸면 기기 음성으로 나온다"""
import pathlib, re, sys
root = pathlib.Path(__file__).parent.parent.parent
lib = root / "apps/mobile/src/lib"
KEEP = 8
lang = sys.argv[1] if len(sys.argv) > 1 else "ko"
KM = 21

def slim(file, const, keep):
    """대사도 음성과 같은 수로 줄인다"""
    p = root / file
    p.write_text(p.read_text() + f"\nfor (const k of Object.keys({const}) as (keyof typeof {const})[]) ({const} as Record<string, unknown>)[k] = {const}[k]!.slice(0, {keep});\n")

if lang == "en":
    empty = "= {} as Record<string, readonly [src: number, ms: number]>;\n"
    for name, const in (("ex-clips", "EX_CLIPS"), ("exm-clips", "EXM_CLIPS"), ("coach-clips", "COACH_CLIPS"), ("coach-clips-more", "COACH_CLIPS_MORE")):
        (lib / f"{name}.ts").write_text(f"export const {const} {empty}")
    blocks = re.split(r"(?=^export const )", (lib / "en-clips.ts").read_text(), flags=re.M)
    def cut(keep):
        out = []
        for b in blocks:
            him = b.startswith("export const EN_EXM_CLIPS")
            more = b.startswith("export const EN_COACH_CLIPS_MORE")
            def bad(i):
                if m := re.fullmatch(r"num\.(?:km|mi)\.(\d+)", i): return int(m[1]) > KM
                if m := re.fullmatch(r"base\.roast\.(\w+)\.(\d+)", i): return m[1].startswith("chaos_") or int(m[2]) > keep
                return more or him and (i.startswith("name.gear.") or i in ("info.after", "info.rest"))
            out.append("\n".join(l for l in b.split("\n") if not ((m := re.match(r'  "([^"]+)": \[require', l)) and bad(m[1]))))
        text = "".join(out)
        return text, set(re.findall(r"require\('([^']+)'\)", text))
    while True:
        text, files = cut(KEEP)
        if len(files) <= 900: break
        KEEP -= 1
        if KEEP < 3: raise SystemExit("영어 음성이 너무 많다")
    (lib / "en-clips.ts").write_text(text)
    slim("packages/pace-engine/src/lines/en/coach.ts", "ROAST_EN", KEEP)
    print("영어 음성 파일", len(files), "개, 상황마다", KEEP, "개까지"); sys.exit(0)

(lib / "en-clips.ts").write_text("".join(f"export const {n} = {{}} as Record<string, readonly [src: number, ms: number]>;\n" for n in ("EN_EX_CLIPS", "EN_COACH_CLIPS", "EN_COACH_CLIPS_MORE", "EN_EXM_CLIPS")))
(lib / "coach-clips-more.ts").write_text("export const COACH_CLIPS_MORE = {} as Record<string, readonly [src:number, ms:number]>;\n")

def drop(i):
    if m := re.fullmatch(r"num\.km\.(\d+)", i): return int(m[1]) > 21
    if m := re.fullmatch(r"base\.roast\.(\w+)\.(\d+)", i): return m[1].startswith("chaos_") or int(m[2]) > KEEP
    return False
drop_m = lambda i: drop(i) or i.startswith("name.gear.") or i in ("info.after", "info.rest") or re.match(r"ex\.exm\.(countdown|start_work)\.", i)

files = set()
for name, out in (("ex-clips", drop), ("coach-clips", drop), ("exm-clips", drop_m)):
    p = lib / f"{name}.ts"; lines = p.read_text().split("\n")
    lines = [l for l in lines if not ((m := re.match(r"  '([^']+)': \[require", l)) and out(m[1]))]
    p.write_text("\n".join(lines)); files |= set(re.findall(r"require\('([^']+)'\)", "\n".join(lines)))

slim("packages/pace-engine/src/lines/roast.ts", "ROAST", KEEP)
print("음성 파일", len(files), "개")
if len(files) > 910: raise SystemExit("음성 말고도 80개쯤 있어서 1000개를 넘는다. KEEP을 줄이세요")
