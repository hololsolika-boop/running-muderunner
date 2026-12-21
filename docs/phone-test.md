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

## 아이폰

애플이 정식 개발자 계정(연 $99) 없이는 직접 만든 앱 설치를 막아서, 먼저 [developer.apple.com](https://developer.apple.com/programs/enroll/) 가입이 필요해요.
가입한 뒤에는 컴퓨터에서 한 번만 아래를 실행해 애플 인증서를 만들면 돼요 (애플 로그인, 폰 등록 링크가 나와요).

```bash
cd apps/mobile
npx eas-cli@latest build --platform ios --profile preview
```

## 키 없이 되는 것과 키가 있어야 되는 것

키를 하나도 안 넣어도 러닝 기록(GPS·거리·페이스·시간), 음성 교정, AI 추천, 미친 페이스 룰렛, 기어별 비트, 기록, 인스타 스티커(복사·사진 저장·공유)는 다 돼요.

| 기능 | 키 없으면 | 넣는 곳 (expo.dev → mirun → Environment variables, `preview` 환경) |
|---|---|---|
| 안드로이드 지도 배경 | 지도 대신 뛴 경로 모양만 그려요 | `GOOGLE_MAPS_ANDROID_API_KEY` (Google Cloud, Maps SDK for Android) |
| 인스타 스토리 바로 열기 | 복사/사진 저장으로 대신 | `FACEBOOK_APP_ID` |
| 친구 조종 모드 | 버튼·설정이 안 보여요 | `EXPO_PUBLIC_FRIEND_URL` (README의 친구 서버 배포 후) |
| 로그인·클라우드 백업 | 계정 메뉴가 안 보여요, 기록은 폰에 저장 | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` |

키를 넣었으면 4번을 다시 눌러 새로 만들면 돼요. 아이폰은 애플 지도라 지도 키가 필요 없어요.
