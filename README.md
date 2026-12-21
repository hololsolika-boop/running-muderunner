# 미친런닝 (mirun)

AI가 매번 다른 페이스를 짜 주고, 달리는 동안 목소리로 "야 너무 빠른데?" 하고 잡아 주는 러닝 앱.

```
apps/mobile            Expo(React Native) 앱: GPS 기록, 실제 지도, 음성 교정, 기어별 비트
apps/friend-relay      친구 조종 모드 중계 서버 + 친구용 웹 페이지 (Cloudflare Workers 무료 플랜)
packages/pace-engine   AI 페이스 엔진 (순수 TypeScript, 테스트 94개)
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

## 다음 단계

2. 공유 스티커: 저장된 트랙으로 투명 PNG(트랙 모양 + 시간 + 거리 + 오늘의 멘트)
3. 목소리: 멘트 템플릿을 성우/상업용 음성으로 녹음해서 클립 재생
4. 바이럴: ~~친구 조종 모드, 기어별 비트~~ (들어감), 룰렛 카드팩 + 놀림 스티커
5. 출시: 로그인·클라우드 저장, 개인정보 처리방침, 스토어 등록
