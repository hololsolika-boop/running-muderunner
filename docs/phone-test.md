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
| 친구 조종 모드 | 버튼·설정이 안 보여요 | `EXPO_PUBLIC_FRIEND_URL` (README의 친구 서버 배포 후) |
| 로그인·클라우드 백업 | 계정 메뉴가 안 보여요, 기록은 폰에 저장 | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` |

키를 넣었으면 4번을 다시 눌러 새로 만들면 돼요. 아이폰은 애플 지도라 지도 키가 필요 없어요.
