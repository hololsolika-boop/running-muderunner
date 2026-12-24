# 미친런닝 (mirun)

AI가 매번 다른 페이스를 짜 주고, 달리는 동안 목소리로 "야 너무 빠른데?" 하고 잡아 주는 러닝 앱.

```
supabase               클라우드 백업 DB (테이블, 권한, 계정 삭제)
docs                   약관·출시 체크리스트·녹음 대본
apps/mobile            Expo(React Native) 앱: GPS 기록, 실제 지도, 음성 교정, 기어별 비트
apps/friend-relay      친구 조종 모드 중계 서버 + 친구용 웹 페이지 (Cloudflare Workers 무료 플랜)
packages/pace-engine   AI 페이스 엔진 (순수 TypeScript)
packages/track-art     GPS 트랙 → 스티커 경로, 오늘의 웃긴 멘트 고르기 (순수 TypeScript)
```

> **폰에 깔아서 써 보기**: [docs/phone-test.md](docs/phone-test.md) (안드로이드는 GitHub 버튼 한 번, 컴퓨터 필요 없음)

## 1단계에 들어 있는 것

- **GPS 러닝 기록**: 1초마다 위치를 받아 거리·페이스·1km 스플릿·고도 상승을 계산. 정확도 35m 넘는 점, 초속 11m 넘는 튐, 제자리 흔들림은 걸러요. 일시정지 구간은 경로를 끊어서 저장.
- **화면 꺼도 계속**: 백그라운드 위치 권한을 주면 안드로이드는 알림이 뜨는 포그라운드 서비스, iOS는 백그라운드 위치·오디오 모드로 기록과 음성이 계속돼요. 권한이 없으면 화면이 켜져 있는 동안만 기록(화면 꺼짐 방지 켬).
- **실제 지도**: `react-native-maps`. iOS는 애플 지도(키 필요 없음), 안드로이드는 구글 지도(키 필요, 아래 참고). 달리는 중엔 내 위치를 따라가고, 기록 화면에선 경로 전체에 맞춰 보여줘요.
- **AI 페이스 엔진**: 오늘의 추천 러닝과 미친 페이스 룰렛. 끝나면 힘듦(1~5)을 받아 다음 플랜에 반영.
- **오르막·내리막**: 폰 기압계(없으면 GPS 고도)로 최근 60m(GPS는 120m) 경사를 재서 목표 페이스에 반영해요. 오르막에선 같은 힘에 맞게 목표를 늦추고(5%면 약 17%), 내리막에선 빨라져도 봐주되 더 빨리 뛰라고는 안 해요. 언덕 시작과 끝을 말해 주고, 기록에는 고도 그래프와 언덕을 반영한 점수가 나와요. 나 탭에서 끌 수 있어요. 안드로이드는 화면이 꺼지면 기압계가 멈춰서 GPS 고도로 넘어가요. 기압계는 새 설치 파일(APK)부터 돼요.
- **음성 교정**: 목표 ± 허용 오차 안이면 조용, 벗어나면 살짝 9초·좀 7초·많이 5초마다 다시 말해요(나 탭에서 느긋/기본/빡빡). 말 앞에 효과음(빨리 = 올라가는 두 음, 천천히 = 내려가는 두 음), 교정은 하던 말을 끊고 바로, 빠르면 강하게·느리면 약하게 진동.
- **말투**: 친절 / 놀림(기본) / 욕(19+, 기본 꺼짐, 켤 때 나이 확인). 심박 경고는 어떤 말투든 진지하게.
- **덜 기계 같은 목소리(지금 할 수 있는 만큼)**: 기기의 한국어 고품질 음성을 자동 선택, 엔진이 붙인 감정(mood)마다 말 빠르기·높낮이를 바꿈, 이모지·`6'05"` 같은 표기를 사람 말로 바꿔 읽음. 진짜 사람 목소리는 3단계(녹음 클립)에서 `Speaker`만 바꿔 끼우면 돼요(`apps/mobile/src/lib/voice.ts`).
- **2단계 준비**: 기록마다 GPS 트랙(위도·경도·시각·고도·정확도)과 코치가 실제로 한 말 목록을 저장해요. 인스타 스토리용 트랙 모양 스티커는 이걸로 만들어요.

## 2단계: 인스타 스토리 트랙 스티커

러닝이 끝나면(또는 기록 화면에서) **인스타 스티커 만들기**를 누르면 돼요.

- **트랙마다 다른 모양**: 실제 GPS 경로를 북쪽이 위인 진짜 모양 그대로, 가로세로 비율을 지켜서 그려요. 상자 높이도 코스 모양을 따라가요(동서로 긴 코스는 납작, 남북으로 긴 코스는 길쭉). GPS 잔떨림은 덜어내고 곡선으로 부드럽게, 일시정지로 끊긴 곳은 점선으로 이어요. 한 바퀴 돌아온 코스는 출발 점을 생략해요.
- **들어가는 것**: 경로, 거리, 시간, 평균 페이스, 페이스 점수(소수 둘째 자리), 그날 코치가 한 말 중 제일 웃긴 멘트(말풍선), 날짜. 멘트는 룰렛 기어 바뀔 때·친구가 조종할 때·상황극이 들어간 말을 높게 쳐요. 심박 경고는 절대 안 골라요. **다른 멘트** 버튼으로 다음 후보, **멘트 빼기**도 돼요.
- **꾸미기**: 색(불꽃·화이트·블랙), 배치(기록 크게·경로 크게), 미리보기용 배경 사진.
- **내보내기**: 투명 배경 PNG(폭 1080px).
  - **인스타 스토리에 올리기**: 스토리 편집 화면이 스티커가 올라간 채로 바로 열려요. 배경 사진을 골랐으면 그 사진 위에.
  - **복사**: 인스타 스토리 편집 화면에서 길게 눌러 붙여넣으면 투명 스티커로 들어가요.
  - **사진에 저장**, **공유**(다른 앱).

인스타 스토리 직행은 메타 정책상 **페이스북 앱 ID**가 있어야 해요. [developers.facebook.com](https://developers.facebook.com/apps)에서 앱을 하나 만들고(무료) ID를 빌드 환경 변수로 넣어요. 없으면 버튼이 복사/사진 저장 안내로 대신 동작해요.

```bash
FACEBOOK_APP_ID=... GOOGLE_MAPS_ANDROID_API_KEY=... npx eas-cli@latest build --profile development --platform ios
```

새 네이티브 모듈(react-native-svg, view-shot, share, media-library, image-picker, clipboard)이 들어가서 **개발용 빌드를 다시 만들어야** 해요.

## 4단계(바이럴)에 들어 있는 것

- **친구 조종 모드**: 미친 페이스 룰렛 중에 러닝 화면의 `🐗 친구한테 조종 맡기기`를 누르면 링크가 나가요. 친구는 앱 없이 링크를 열고 이름을 넣은 뒤 버튼 세 개 중 하나를 눌러요.
  - 🐗 멧돼지 풀기: 지금 바로 20초 전력질주(초보 15초) + 1분 회복
  - 🚓 경찰 부르기: 지금 바로 40초 빠르게 + 1분 회복
  - 🩴 봐주기: 지금 바로 1분 쉬는 기어
  - 코치가 친구 이름을 불러줘요. "민수가 멧돼지 풀었다. 원망은 민수한테. 3분 45초로 튀어!"
  - **안전 규칙은 엔진이 정해요** (`packages/pace-engine/src/coach.ts`의 `FRIEND_RULES`): 워밍업 3분·쿨다운 중엔 안 먹힘, 이미 빠른 기어거나 직후 회복 중이거나 심박이 높으면 공격 무시, 빠른 기어가 전체의 40%를 넘으면 무시, 공격은 러닝당 3번·봐주기 2번, 누른 뒤 90초는 다시 못 누름. 서버는 판단 안 하고 전달만 하며, 친구 한 명당 8초에 한 번·방당 50명·이름 8글자로 남용만 막아요.
- **기어별 비트**: 기어가 바뀌면 드럼 비트도 바뀌어요. 비트 한 번 = 발 한 번이고, BPM은 목표 페이스에서 계산해요(`beat.ts`: 시속 8km에서 155, 시속 1km당 +3.5, 148~192). 기어마다 루프가 달라서(슬리퍼 모드는 느슨한 림샷, 경찰 모드는 두 음 사이렌, 멧돼지 모드는 스네어 롤) 귀로도 기어를 알 수 있어요. 코치가 말할 땐 비트가 작아져요. 나 탭에서 끌 수 있어요.

### 친구 조종 서버 배포 (처음 한 번)

Cloudflare 무료 계정이 있어야 해요. 무료 플랜에서 SQLite Durable Object를 쓰므로 돈이 들지 않아요.

```bash
cd apps/friend-relay
npx wrangler login     # 브라우저에서 Cloudflare 로그인
npx wrangler deploy    # → https://mirun-friend.<계정이름>.workers.dev
npm test               # 로컬 서버를 띄워 러너 1 + 친구 2 연결 시험
```

나온 주소를 앱 빌드 환경 변수로 넣어요. 없으면 앱에서 친구 조종 버튼이 안 보여요.

```bash
EXPO_PUBLIC_FRIEND_URL=https://mirun-friend.<계정이름>.workers.dev npx eas-cli@latest build --profile development --platform android
```

## 라이선스 (상업 이용)

| 무엇 | 출처 | 라이선스 |
|---|---|---|
| Pretendard | orioncactus/pretendard | SIL OFL 1.1 (`apps/mobile/assets/fonts/Pretendard-OFL.txt`) |
| Barlow Condensed | Google Fonts | SIL OFL 1.1 (`apps/mobile/assets/fonts/BarlowCondensed-OFL.txt`) |
| 효과음, 아이콘 | `apps/mobile/scripts/make-assets.py`로 직접 합성 | 우리 것 |
| 기어별 비트 루프 6개 | `apps/mobile/scripts/make-beats.py`로 직접 합성 (샘플·기존 곡 0개) | 우리 것 |
| 친구용 웹 페이지 | 외부 폰트·스크립트·이미지 없음 (기기 기본 글꼴) | 우리 것 |
| 이모지 | 기기 폰트로만 표시 (이미지로 넣지 않음, 스티커에도 안 넣음) | — |
| 스티커 그림 | 경로·말풍선 모두 코드로 직접 그림 | 우리 것 |

OFL 폰트는 앱에 넣어 팔아도 되고, 폰트 파일만 따로 파는 것만 안 돼요.

## 실행

```bash
npm install
npm test                 # 페이스 엔진 + 스티커 테스트
npm run typecheck        # 엔진 + 앱 타입 검사
npm start                # Expo 개발 서버
```

**Expo Go**로도 화면과 지도, 음성은 확인할 수 있지만, 화면 꺼도 기록되는 백그라운드 위치는 개발용 빌드에서만 돼요.

```bash
cd apps/mobile
npx eas-cli@latest build --profile development --platform android   # 또는 ios
```

안드로이드에서 구글 지도를 띄우려면 Google Cloud에서 *Maps SDK for Android* 키를 만들어 빌드할 때 환경 변수로 넣어요(저장소에 올리지 않기):

```bash
GOOGLE_MAPS_ANDROID_API_KEY=... npx eas-cli@latest build --profile development --platform android
```

EAS로 빌드하면 EAS 대시보드의 환경 변수에 같은 이름으로 넣으면 돼요.

## 로그인 · 클라우드 백업 (출시 준비)

- **로그인은 선택**: 애플(iOS) · 카카오 · 구글. 로그인 안 해도 모든 기능이 되고, 기록은 폰에만 저장돼요.
- **클라우드 백업**: 로그인 후 따로 동의를 받고 켜요(GPS 경로가 들어 있어서). 기록을 저장·삭제할 때마다 보내고, 오프라인이면 쌓아 뒀다가 다음에 보내요. 다른 폰에서 로그인하면 내려받아요.
- **계정 삭제**: 나 탭 > 계정에서 바로. 서버 기록까지 지워져요 (스토어 필수 요건).
- 서버: Supabase. 테이블·권한·계정 삭제 함수는 [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). 키는 `apps/mobile/.env.example` 참고. 키가 없으면 계정 메뉴만 숨겨지고 앱은 그대로 돌아가요.

## 출시 문서

| 문서 | 내용 |
|---|---|
| [출시 체크리스트](docs/launch/store-checklist.md) | 개발자 계정, 로그인 설정, EAS 빌드, 스토어 등록 정보, 권한 심사 대비 |
| [개인정보 처리방침 초안](docs/legal/privacy-policy.md) · [위치기반서비스 약관](docs/legal/location-terms.md) · [이용약관](docs/legal/terms.md) · [계정 삭제 안내](docs/legal/account-deletion.md) | `[대괄호]` 채우기 |
| [녹음용 대본](docs/voice/SCRIPT.md) (+ CSV) | 코치 대사 전체와 직접 녹음하는 법, `npm run voice-script -w packages/pace-engine`로 다시 생성 |
| [음성 서비스 추천](docs/voice/RECOMMENDATION.md) | AI 음성·성우 가격과 라이선스 비교 |

## 다음 단계

3. 목소리: 직접 녹음한 파일(`cue.clips`)을 앱에서 이어 재생
4. 바이럴: ~~친구 조종 모드, 기어별 비트~~ (들어감), 룰렛 카드팩 + 놀림 스티커
5. 출시: 개발자 계정 가입 → 키 넣기 → 스토어 등록 ([체크리스트](docs/launch/store-checklist.md))
