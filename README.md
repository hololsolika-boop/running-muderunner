# 미친런닝 (mirun)

AI가 매번 다른 페이스를 짜 주고, 달리는 동안 목소리로 "야 너무 빠른데?" 하고 잡아 주는 러닝 앱.

```
supabase               클라우드 백업 DB (테이블, 권한, 계정 삭제)
docs                   약관·출시 체크리스트·녹음 대본
apps/mobile            Expo(React Native) 앱: GPS 기록, 실제 지도, 음성 교정
packages/pace-engine   AI 페이스 엔진 (순수 TypeScript, 테스트 86개)
```

## 1단계에 들어 있는 것

- **GPS 러닝 기록**: 1초마다 위치를 받아 거리·페이스·1km 스플릿·고도 상승을 계산. 정확도 35m 넘는 점, 초속 11m 넘는 튐, 제자리 흔들림은 걸러요. 일시정지 구간은 경로를 끊어서 저장.
- **화면 꺼도 계속**: 백그라운드 위치 권한을 주면 안드로이드는 알림이 뜨는 포그라운드 서비스, iOS는 백그라운드 위치·오디오 모드로 기록과 음성이 계속돼요. 권한이 없으면 화면이 켜져 있는 동안만 기록(화면 꺼짐 방지 켬).
- **실제 지도**: `react-native-maps`. iOS는 애플 지도(키 필요 없음), 안드로이드는 구글 지도(키 필요, 아래 참고). 달리는 중엔 내 위치를 따라가고, 기록 화면에선 경로 전체에 맞춰 보여줘요.
- **AI 페이스 엔진**: 오늘의 추천 러닝과 미친 페이스 룰렛. 끝나면 힘듦(1~5)을 받아 다음 플랜에 반영.
- **음성 교정**: 목표 ± 허용 오차 안이면 조용, 벗어나면 살짝 9초·좀 7초·많이 5초마다 다시 말해요(나 탭에서 느긋/기본/빡빡). 말 앞에 효과음(빨리 = 올라가는 두 음, 천천히 = 내려가는 두 음), 교정은 하던 말을 끊고 바로, 빠르면 강하게·느리면 약하게 진동.
- **말투**: 친절 / 놀림(기본) / 욕(19+, 기본 꺼짐, 켤 때 나이 확인). 심박 경고는 어떤 말투든 진지하게.
- **덜 기계 같은 목소리(지금 할 수 있는 만큼)**: 기기의 한국어 고품질 음성을 자동 선택, 엔진이 붙인 감정(mood)마다 말 빠르기·높낮이를 바꿈, 이모지·`6'05"` 같은 표기를 사람 말로 바꿔 읽음. 진짜 사람 목소리는 3단계(녹음 클립)에서 `Speaker`만 바꿔 끼우면 돼요(`apps/mobile/src/lib/voice.ts`).
- **2단계 준비**: 기록마다 GPS 트랙(위도·경도·시각·고도·정확도)과 코치가 실제로 한 말 목록을 저장해요. 인스타 스토리용 트랙 모양 스티커는 이걸로 만들어요.

## 라이선스 (상업 이용)

| 무엇 | 출처 | 라이선스 |
|---|---|---|
| Pretendard | orioncactus/pretendard | SIL OFL 1.1 (`apps/mobile/assets/fonts/Pretendard-OFL.txt`) |
| Barlow Condensed | Google Fonts | SIL OFL 1.1 (`apps/mobile/assets/fonts/BarlowCondensed-OFL.txt`) |
| 효과음, 아이콘 | `apps/mobile/scripts/make-assets.py`로 직접 합성 | 우리 것 |
| 이모지 | 기기 폰트로만 표시 (이미지로 넣지 않음) | — |

OFL 폰트는 앱에 넣어 팔아도 되고, 폰트 파일만 따로 파는 것만 안 돼요.

## 실행

```bash
npm install
npm test                 # 페이스 엔진 테스트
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
| [녹음용 대본](docs/voice/SCRIPT.md) (+ CSV) | 코치 멘트 전체, `npm run voice-script -w packages/pace-engine`로 다시 생성 |
| [음성 서비스 추천](docs/voice/RECOMMENDATION.md) | AI 음성·성우 가격과 라이선스 비교 |

## 다음 단계

2. 공유 스티커: 저장된 트랙으로 투명 PNG(트랙 모양 + 시간 + 거리 + 오늘의 멘트)
3. 목소리: 멘트 템플릿을 성우/상업용 음성으로 녹음해서 클립 재생
4. 바이럴: 친구가 링크로 내 페이스 조종, 기어별 음악 템포
5. 출시: 개발자 계정 가입 → 키 넣기 → 스토어 등록 ([체크리스트](docs/launch/store-checklist.md))
