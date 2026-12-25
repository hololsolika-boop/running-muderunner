# 내 폰에 깔아서 진짜로 써 보기

시뮬레이션 없이 실제 사용자처럼 GPS·거리·페이스·지도·음성 코칭·룰렛·스티커를 다 써 보는 방법이에요.
Expo Go나 개발용 빌드가 아니라 **그냥 설치하는 앱 파일**을 만들어요. 컴퓨터도, 개발 서버도 필요 없어요.

## 안드로이드 (지금 바로, 무료)

처음 한 번만:

1. [expo.dev/signup](https://expo.dev/signup) 에서 무료 가입
2. expo.dev 오른쪽 위 프로필 → **Account settings** → **Access tokens** → **Create token** → 이름 아무거나 → 나온 토큰 복사
3. GitHub 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
   - Name: `EXPO_TOKEN` / Secret: 2번 토큰 붙여넣기 → **Add secret**

앱 파일 만들 때마다:

4. GitHub 저장소 → **Actions** 탭 → 왼쪽 **폰 설치 파일 만들기** → **Run workflow** → 초록 **Run workflow**
5. 20분쯤 뒤 그 실행을 열면 **Summary**에 APK 링크가 있어요. 폰에서 열어 설치 (처음엔 "출처를 알 수 없는 앱 설치 허용"을 켜라고 나와요)

expo.dev의 mirun 프로젝트 → Builds에서도 같은 파일과 설치 QR을 볼 수 있어요.

## 아이폰 (무료, Expo Go로 열기)

애플 개발자 계정 없이 쓰는 방법이에요. 아이폰의 **Expo Go** 앱 안에서 미친런닝이 열려요.

처음 한 번만:

1. App Store에서 **Expo Go** 설치 → 열고 **Log in** → expo.dev와 같은 계정으로 로그인
   (Expo Go는 내 계정의 프로젝트만 열 수 있어요)

앱 코드를 올릴 때마다:

2. GitHub 저장소 → **Actions** → 왼쪽 **아이폰 Expo Go로 올리기** → **Run workflow** (5분쯤)
3. Expo Go 첫 화면 **Projects → mirun → main** 에서 맨 위 업데이트를 누르면 열려요

Expo Go 안에서는 이렇게 달라요:

- **화면이 켜져 있는 동안만 GPS 기록**돼요 (Expo Go는 백그라운드 위치를 못 써요). 달릴 때 화면을 켜 두세요. 앱이 화면 꺼짐을 막아 줘요.
- 인스타 스토리 바로 열기 대신 **복사 / 사진 저장 / 공유**로 스티커를 올려요.
- 앱 아이콘은 Expo Go 안에 있어요 (홈 화면에 따로 안 생겨요).

나머지(실제 지도, 거리·페이스, 음성 코칭, AI 추천, 룰렛, 비트, 기록, 스티커)는 다 돼요.
정식 앱처럼 화면 꺼도 기록되게 하려면 애플 개발자 계정(연 $99) 뒤에 컴퓨터에서 한 번 `npx eas-cli@latest build --platform ios --profile preview` 를 실행하면 돼요.

## 키 없이 되는 것과 키가 있어야 되는 것

키를 하나도 안 넣어도 러닝 기록(GPS·거리·페이스·시간), 음성 교정, AI 추천, 미친 페이스 룰렛, 기어별 비트, 기록, 인스타 스티커(복사·사진 저장·공유)는 다 돼요.

| 기능 | 키 없으면 | 넣는 곳 (expo.dev → mirun → Environment variables, `preview` 환경) |
|---|---|---|
| 안드로이드 지도 배경 | 지도 대신 뛴 경로 모양만 그려요 | `GOOGLE_MAPS_ANDROID_API_KEY` (Google Cloud, Maps SDK for Android) |
| 인스타 스토리 바로 열기 | 복사/사진 저장으로 대신 | `FACEBOOK_APP_ID` |
| 친구 조종 모드 | 버튼·설정이 안 보여요 | 직접 안 넣어도 돼요. 아래 '친구 조종 모드 켜기'를 하면 자동으로 들어가요 |
| 로그인·클라우드 백업 | 계정 메뉴가 안 보여요, 기록은 폰에 저장 | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` |

키를 넣었으면 4번을 다시 눌러 새로 만들면 돼요. 아이폰은 애플 지도라 지도 키가 필요 없어요.

## 친구 조종 모드 켜기 (폰만으로, 무료)

링크로 들어온 사람이 내 페이스를 바꾸게 하는 서버를 Cloudflare 무료 플랜에 올려요. 다른 서비스(Supabase 등)는 필요 없어요.

처음 한 번만:

1. 사파리에서 [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) → 이메일로 무료 가입 → 메일함에서 인증 링크 누르기
2. [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) 열기 → **Create Token**
3. 목록에서 **Edit Cloudflare Workers** 줄의 **Use template**
4. 아래로 내려서
   - **Account Resources**: `Include` → 내 계정(이메일 이름) 고르기
   - **Zone Resources**: `Include` → `All zones` (도메인이 없어도 그대로 두면 돼요)
5. 맨 아래 **Continue to summary** → **Create Token** → 나온 토큰 **Copy** (이 화면을 닫으면 다시 못 봐요)
6. GitHub 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
   - Name: `CLOUDFLARE_API_TOKEN` / Secret: 5번 토큰 붙여넣기 → **Add secret**

켜기:

7. GitHub 저장소 → **Actions** → 왼쪽 **친구 조종 서버 켜기** → **Run workflow** → 초록 **Run workflow** (3분쯤)
8. 끝나면 **아이폰 Expo Go로 올리기**가 저절로 이어서 돌아요(5분). 그다음 Expo Go에서 mirun을 다시 열면
   오늘 탭 위쪽에 **혼자 뛰기 / 방해받으며 뛰기**가 생겨요. 방해받으며 뛰기로 시작하면 링크가 저절로 열려요. 인스타에 미리 걸어 둘 링크는 **친구 탭 → 링크 보내기 · 인스타에 올리기**에 있어요.

친구 추가는 **친구 탭 → QR로 바로 친구**예요. Expo Go에서는 친구 링크를 눌러도 앱이 바로 안 열려요. 페이지의 **링크 복사**를 누른 뒤 친구 탭에서 **링크 붙여넣기**를 누르면 돼요. 앱 안 QR 찍기는 그대로 돼요.

안드로이드 설치 파일에도 넣으려면 7번에서 **안드로이드 설치 파일도 새로 만들기**를 체크하거나, 나중에 **폰 설치 파일 만들기**를 누르면 돼요.
서버 코드가 바뀌어 main에 머지되면 서버는 저절로 다시 올라가요.
