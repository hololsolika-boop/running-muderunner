"""Expo Go에 올리기 직전에만 돌린다 (iphone-expo-go.yml). EAS Update는 한 번에 파일 1000개까지라 시험용에서만 음성을 줄인다.
저장소와 스토어용 빌드에는 다 들어 있다.
- 코치의 친절·욕 말투 음성: 뺌 (기기 음성으로 나온다)
- 코치 놀림 말투: 상황마다 대사를 8개까지만 쓴다. 대사도 같이 줄여서 기기 음성이 섞이지 않는다
- 22킬로부터의 거리: 뺌
- 앱에서 안 나오는 것: 코치의 룰렛 시작·마무리, 전남친의 예고와 룰렛 모드 이름"""
import pathlib, re
root = pathlib.Path(__file__).parent.parent.parent
lib = root / "apps/mobile/src/lib"
KEEP = 8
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

roast = root / "packages/pace-engine/src/lines/roast.ts"
roast.write_text(roast.read_text() + f"\nfor (const k of Object.keys(ROAST) as (keyof typeof ROAST)[]) (ROAST as Record<string, unknown>)[k] = ROAST[k]!.slice(0, {KEEP});\n")
print("음성 파일", len(files), "개")
if len(files) > 910: raise SystemExit("음성 말고도 80개쯤 있어서 1000개를 넘는다. KEEP을 줄이세요")
