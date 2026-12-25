# 출시 체크리스트 (App Store · Google Play)

✅ = 저장소에 이미 해 둔 것 · 👤 = 본인 명의·결제가 필요해서 직접 해야 하는 것 · 🔧 = 키·계정이 생기면 코드/설정에 넣을 것

## 0. 먼저 정할 것 (👤)

- [ ] 👤 **사업자등록 (개인사업자)**: 홈택스에서 무료. 위치기반서비스사업 신고, 사업자 명의 개발자 계정에 필요. 업종 예: 응용 소프트웨어 개발 및 공급업
- [ ] 👤 **위치기반서비스사업 신고**: GPS 경로를 기록·저장하는 앱이라 대상일 가능성이 큽니다. 소상공인·1인 창조기업은 **사업 시작 후 1개월 안에** 신고하면 되고 무료, 최대 2주 걸림. 무신고 영업은 형사처벌 대상이라 꼭 하기. 위치정보지원센터(www.lbsc.kr)에서 양식·접수처 확인
- [ ] 👤 신고할 때 **링크에 동네 이름(구·동)이 보이는** 기능도 같이 적고, 제3자 제공 동의·통보가 필요한지 위치정보지원센터에 물어보기
- [ ] 👤 **연락 이메일, 개인정보 보호책임자(=본인) 이름** 정하기 → `docs/legal/*.md`의 `[대괄호]` 채우기
- [ ] 🔧 문의 이메일을 `apps/mobile/src/lib/links.ts`와 `apps/friend-relay/src/store.ts`의 `CONTACT_EMAIL`에도 넣기 (앱 '문의하기', 링크 페이지 맨 아래)
- [ ] 👤 저장소 시크릿 `REPORT_KEY`(16글자 이상, 직접 정함) 넣고 '친구 조종 서버 켜기' 다시 실행 → `<서버 주소>/reports`에서 신고 보기. 심사 지침 1.2 때문에 신고가 오면 빨리 처리해야 함
- [ ] 👤 앱 이름 최종 확정 (지금 `미친런닝`, 번들 ID `com.mirun.app`). 번들 ID는 스토어에 올리면 못 바꿈

## 1. 개발자 계정 (👤)

| 할 일 | 비용 | 메모 |
|---|---|---|
| [ ] Apple Developer Program 가입 | 연 $99 (원화 약 13~15만 원) | 개인으로 가입하면 스토어에 본인 실명이 표시됨. 사업자(법인) 이름으로 하려면 D-U-N-S 번호 필요 |
| [ ] Google Play Console 가입 | 1회 $25 | 신분증 인증. **개인 계정은 정식 출시 전에 테스터 12명 이상이 14일 연속 비공개 테스트**를 해야 함 → 지금 바로 테스터 12명 모으기 |
| [ ] Expo 계정 (expo.dev) | 무료 플랜으로 시작 | 무료 플랜은 월 빌드 횟수 제한·대기열 있음 |
| [ ] Supabase 계정 + 프로젝트 | 무료로 시작, 출시 후 Pro 월 $25 권장 | **리전: Seoul (ap-northeast-2)**. 무료 프로젝트는 일주일 접속 없으면 일시정지됨 |
| [ ] Google Cloud 결제 계정 + Maps SDK for Android 키 | 모바일 지도 SDK는 대부분 무료 사용량 안 | 안드로이드 지도에 필요 |
| [ ] Kakao Developers 앱 만들기 | 무료 | 카카오 로그인 |

## 2. 로그인 설정 (👤 콘솔에서 클릭, 🔧 값 넣기)

- [ ] Supabase SQL Editor에 `supabase/migrations/0001_init.sql` 붙여 넣고 실행 ✅ (스크립트는 준비됨, 로컬 Postgres에서 RLS·계정 삭제 동작 확인함)
- [ ] Supabase > Authentication > URL Configuration > Redirect URLs에 `mirun://auth-callback` 추가
- [ ] **애플**: Apple Developer > Identifiers > 앱 ID에 Sign in with Apple 켜기 → Supabase > Auth > Providers > Apple 켜고 Client ID에 `com.mirun.app` 입력 (네이티브 로그인이라 Services ID·키는 웹 로그인을 넣을 때만 필요)
- [ ] **구글**: Google Cloud > OAuth 동의 화면 + 웹 클라이언트 ID 만들기, 승인된 리디렉션 URI에 `https://<프로젝트>.supabase.co/auth/v1/callback` → Supabase > Providers > Google에 Client ID/Secret
- [ ] **카카오**: 카카오 로그인 켜기, Redirect URI에 `https://<프로젝트>.supabase.co/auth/v1/callback`, 동의항목 닉네임·프로필 사진 → Supabase > Providers > Kakao에 REST API 키 / Client Secret. 카카오는 비즈 앱이 아니면 이메일을 안 주니 Supabase Kakao 설정의 **'이메일 없는 사용자 허용'** 을 켜기
- [ ] 🔧 Supabase URL·publishable 키를 EAS 환경 변수 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`로 (development / preview / production 모두). 로컬은 `apps/mobile/.env.example` → `.env`
- [ ] 🔧 `GOOGLE_MAPS_ANDROID_API_KEY`를 EAS 환경 변수에 '민감(Sensitive)'으로
- [ ] (선택) Supabase > Extensions에서 pg_cron 켜고 마이그레이션 주석의 6개월 보관 정리 작업 등록

## 3. 빌드 (EAS) ✅ 설정 완료, 👤 로그인만

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init                      # app.json에 projectId가 들어감 → 커밋
npx eas-cli@latest build -p android --profile preview       # 폰에 바로 깔리는 APK로 먼저 확인
npx eas-cli@latest build -p ios --profile production        # 처음엔 인증서·프로비저닝을 EAS가 만들어 줌 (애플 계정 로그인)
npx eas-cli@latest build -p android --profile production    # .aab
npx eas-cli@latest submit -p ios                            # TestFlight로 올라감
```

- ✅ `eas.json`: development(개발용 빌드) / preview(내부 배포, 안드로이드 APK) / production(스토어, 빌드 번호 자동 증가, 원격 버전 관리)
- ✅ `app.json`: 애플 로그인 권한, 수출 규정(암호화 없음) 자동 응답, 안 쓰는 안드로이드 권한(마이크·저장소·다른 앱 위에 그리기) 차단
- [ ] 👤 안드로이드 **첫 업로드는 Play Console에서 .aab를 직접** 올려야 함 (구글 정책). 그다음부터 `eas submit -p android` (Google 서비스 계정 JSON 키 필요)
- [ ] 🔧 `eas.json` > submit > ios > `ascAppId`를 App Store Connect 앱 ID로 바꾸기

## 4. 스토어 등록 정보

| 항목 | App Store | Google Play |
|---|---|---|
| 앱 이름 / 부제 | 30자 / 30자 | 30자 / 짧은 설명 80자 |
| 설명 | 4,000자 | 4,000자 |
| 아이콘 | 1024×1024 ✅ (`assets/images/icon.png`) | 512×512 (아이콘에서 줄이기) |
| 스크린샷 | 6.9인치 아이폰 3장 이상 (1320×2868) | 휴대전화 2장 이상, 그래픽 이미지 1024×500 |
| 개인정보 처리방침 URL | `docs/legal/privacy-policy.md` 주소 ✅ | 같음 |
| 지원 URL / 이메일 | 필요 | 이메일 필요 |
| 계정 삭제 URL | — | `docs/legal/account-deletion.md` 주소 ✅ |
| 카테고리 | 건강 및 피트니스 | 건강/피트니스 |

- [ ] 👤 GitHub 저장소 Settings > Pages에서 `docs` 폴더를 켜면 `https://hololsolika-boop.github.io/running-muderunner/legal/privacy-policy` 같은 깔끔한 주소가 생김 → `EXPO_PUBLIC_PRIVACY_URL` 등에 넣기 (지금은 GitHub 파일 주소로 열림)

### 연령 등급
- **욕 모드가 앱 안에 있으니** 애플 설문에서 '비속어 또는 저속한 유머: 빈번/강함'으로 답해야 안전 → 애플 새 등급 체계(13+/16+/18+)에서 **16+ 또는 18+** 예상. 구글 IARC 설문도 같은 기준으로 답하기
- 등급을 낮추고 싶으면: 욕 모드를 출시 버전에서 빼고 업데이트로 추가하는 방법도 있음 (그때 등급 재설문)

### 개인정보 라벨 (App Store '앱 개인정보' / Play '데이터 보안')
| 데이터 | 수집 여부 | 용도 | 사용자와 연결 | 추적 |
|---|---|---|---|---|
| 정확한 위치 | 예 (백업 켰을 때 서버로) | 앱 기능 | 예 | 아니요 |
| 대략적인 위치 | 예 (링크를 연 동안 구·동 이름) | 앱 기능 | 예 | 아니요 |
| 피트니스 (러닝 기록) | 예 (백업 켰을 때, 친구에게 기록 요약을 보여 줄 때) | 앱 기능 | 예 | 아니요 |
| 이메일 주소 / 이름 | 예 (로그인 시) | 앱 기능 (계정) | 예 | 아니요 |
| 사용자 ID | 예 (로그인 시) | 앱 기능 | 예 | 아니요 |
| 건강 (심박) | 아니요 (지금 버전) | — | — | — |
- Play: 전송 중 암호화 '예', 데이터 삭제 요청 '예', 계정 삭제 URL 입력

### 권한 심사 대비
- [ ] **백그라운드 위치 (Play)**: 앱 콘텐츠 > 민감한 권한 > 위치 권한 신고서 작성 + **사용 장면 영상(30초 이내, 유튜브 링크)** 필요. 내용: "러닝 중 화면을 꺼도 경로 기록과 음성 페이스 교정을 계속하려고" + 앱 안 권한 안내 화면을 보여 주기
- [ ] **포그라운드 서비스 위치 (Play)**: 포그라운드 서비스 유형 신고 (location, 러닝 기록)
- [ ] **건강 앱 신고 (Play)**: 앱 콘텐츠 > 건강 앱 → 피트니스 선택
- [ ] **App Store 심사 메모**: "로그인 없이 모든 기능 사용 가능 (데모 계정 불필요). 백그라운드 위치·오디오는 러닝 중 화면이 꺼져도 GPS 기록과 음성 코칭을 이어가기 위해 사용." 욕 모드는 나 탭에서 19+ 확인 후 켜진다고 적기
- ✅ 신고, 막기, 심한 사람 내보내기 (가이드라인 1.2)
- ✅ 처음 시작할 때 만 14세 이상 확인과 위치기반서비스 약관 동의
- ✅ 애플 로그인 제공 (구글·카카오를 넣었으니 필수, 가이드라인 4.8)
- ✅ 앱 안 계정 삭제 (가이드라인 5.1.1(v), Play 계정 삭제 정책)
- ✅ 로그인 없이도 핵심 기능 사용 (가이드라인 5.1.1)

## 5. 음성

- [ ] 👤 음성 서비스 결제·약관 확인 → [음성 추천](../voice/RECOMMENDATION.md)
- [ ] 생성한 클립을 `apps/mobile/assets/voice/<말투>/<id>.m4a`로 넣고 3단계 클립 재생 Speaker로 교체 (대본 id가 파일 이름)
- [ ] AI 음성을 쓰면 나 탭 하단 크레딧에 "코치 목소리: AI 음성(서비스 이름)" 표시 (AI 기본법 대응 + 약관상 출처 표기 대비)

## 6. 출시 직전

- ✅ 시험용 '50m 제한 없음'과 예시 스티커는 스토어용 빌드에서 저절로 꺼짐 (`apps/mobile/src/lib/testing.ts`). production으로 `eas update`를 할 때는 `EXPO_PUBLIC_RELEASE=1`을 같이 넣기
- [ ] 🔧 출시 전에 가상 친구(`chingu22` 등) 빼기: `apps/friend-relay/src/test-friend.ts`와 `index.ts`에서 쓰는 곳
- [ ] 🔧 스토어 주소가 나오면 `apps/friend-relay/src/store.ts` 두 줄 채우기 (친구 링크의 '나도 당해 보기' 버튼이 스토어로 연결됨. 비어 있으면 '곧 나와요')
- [ ] 실제 폰으로 5km 이상 야외 테스트 (iOS·안드로이드 각각), 화면 끈 상태 포함
- [ ] 비행기 모드로 러닝 → 나중에 켜서 백업이 올라가는지
- [ ] 로그인 → 다른 폰에서 같은 계정 로그인 → 기록이 내려오는지
- [ ] 계정 삭제 후 Supabase 테이블에서 지워졌는지
- [ ] 약관 `[대괄호]` 다 채웠는지, 시행일
- [ ] Play 비공개 테스트 12명 × 14일 끝났는지 → 프로덕션 신청
