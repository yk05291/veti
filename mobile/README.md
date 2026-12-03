# VETi iPhone 앱 (Capacitor)

웹앱(상위 폴더의 index.html, *.js, assets, icons)을 그대로 감싸서 iPhone 앱으로 만드는 폴더예요.
웹 소스는 건드리지 않고, `copy-web.sh`가 웹 파일을 `www/`로 복사해서 앱에 넣어요.

## 처음 한 번만

1. 터미널에서 이 폴더로 이동해 패키지를 설치해요.
   ```bash
   cd ~/Desktop/veti_final/veti/mobile && npm install
   ```
2. Xcode에 Apple ID로 로그인해요. Xcode 메뉴 **Settings → Accounts → +** 에서 Apple ID 추가 (무료 계정 OK).
3. iPhone에서 **설정 → 개인정보 보호 및 보안 → 개발자 모드** 를 켜고 재시동해요.
   (USB로 Mac에 연결해야 이 메뉴가 나타나요.)

## 웹 코드를 고칠 때마다

```bash
cd ~/Desktop/veti_final/veti/mobile && npm run sync
```

웹 파일을 복사하고 Xcode 프로젝트에 반영해요.

## iPhone에 설치하기

1. `npm run open` 으로 Xcode를 열어요.
2. 왼쪽에서 **App** 프로젝트 → **Signing & Capabilities** 탭 → Team에서 내 Apple ID(Personal Team)를 고르세요.
   Bundle Identifier가 이미 쓰이고 있다는 오류가 나면 `com.veti.app.이니셜` 처럼 바꿔 주세요.
3. iPhone을 USB로 연결하고, 상단 기기 목록에서 내 iPhone을 고른 뒤 ▶ 버튼을 눌러요.
4. 처음엔 iPhone에서 앱이 안 열려요. **설정 → 일반 → VPN 및 기기 관리** 에서 내 Apple ID를 **신뢰** 하면 열려요.

무료 Apple ID로 설치한 앱은 **7일** 뒤 만료돼요. 다시 ▶ 를 누르면 7일 연장돼요.
App Store나 TestFlight로 다른 사람에게 배포하려면 유료 Apple Developer 계정(연 99달러)이 필요해요.

## 앱에서 확인이 필요한 부분

- **카카오 로그인**: 앱 안 주소는 `capacitor://localhost` 예요. Supabase 대시보드 → Authentication → URL Configuration → Redirect URLs 에 `capacitor://localhost/index.html` 을 추가해야 로그인 후 앱으로 돌아와요.
- **카카오 지도 / 카카오톡 공유**: Kakao Developers 의 플랫폼 도메인은 http/https 만 등록돼서, 앱 안에서 지도가 안 뜰 수 있어요. 안 뜨면 웹앱을 배포한 https 주소를 `capacitor.config.json` 의 `server.url` 로 지정하는 방법이 있어요.
- **서비스 워커(sw.js)**: 앱 안에서는 등록이 실패하지만 오류 로그만 남고 앱은 정상 동작해요.

## 파일 설명

| 파일 | 역할 |
|---|---|
| `capacitor.config.json` | 앱 이름, 번들 ID, 허용 도메인 |
| `copy-web.sh` | 웹 파일을 `www/` 로 복사 |
| `ios/` | Xcode 프로젝트 (카메라·사진·위치 권한 문구, 앱 아이콘 포함) |
