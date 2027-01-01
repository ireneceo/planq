# 계정 보안 도움말·새 소식 초안 (아직 내보내지 않음)

> 2단계 인증을 **모두에게 켜는 배포**(`ACCOUNT_SECURITY_WORKSPACE_IDS=*`)에서 `dev-backend/seed-wiki-content.js` 와 새 소식으로 옮긴다.
> 도움말은 배포 때마다 저절로 공개되고 Cue 도 그 글로 답한다. 지금 넣으면 메뉴가 없는 사람에게 없는 기능을 안내하게 되므로 여기에 둔다.
> 회사 전체 필수 글은 3단계에서 더한다. 단추 이름은 화면 문구(locales)와 같아야 한다.

## 1. 2단계 인증 켜기 / Turn on two-step verification
1. 내 계정 > **보안** 을 엽니다. / Open your account, then **Security**.
2. **패스키 추가** 또는 **인증 앱 연결** 을 누릅니다. / Choose **Add passkey** or **Connect app**.
3. **2단계 인증 켜기** 를 누르고 복구 코드를 휴대폰이 아닌 곳에 저장합니다. / Choose **Turn on two-step verification** and save your recovery codes somewhere other than your phone.

켜면 처음 보는 기기에서 로그인할 때 한 번 더 확인합니다. 쓰던 기기는 30일 동안 묻지 않게 할 수 있습니다.
After that, we ask for one more check on new devices. You can skip it on a device for 30 days.

## 2. 패스키 / Passkeys
지문이나 얼굴, 화면 잠금으로 로그인합니다. 가짜 사이트에서는 작동하지 않습니다. 지문과 얼굴 정보는 기기 밖으로 나가지 않습니다. 지금은 브라우저에서 추가하고 쓸 수 있고, 휴대폰 앱과 데스크탑 앱에서는 인증 앱 숫자로 확인합니다.
Sign in with your fingerprint, face or screen lock. It does not work on fake sites, and your fingerprint and face data never leave your device. Passkeys work in browsers for now. In the phone and desktop apps, use your authenticator app.

## 3. 복구 코드 / Recovery codes
코드는 10개이고 하나에 한 번만 쓸 수 있습니다. 세 개 이하로 남으면 새로 만들라고 알려 드립니다. 새로 만들면 예전 코드는 쓸 수 없습니다.
You get 10 codes and each one works once. We tell you when three or fewer are left. New codes replace the old ones.

## 4. 휴대폰을 잃어버렸을 때 / If you lose your phone
1. 저장해 둔 복구 코드가 있으면 로그인 화면에서 **복구 코드 쓰기** 를 누릅니다. / If you saved your recovery codes, choose **Use a recovery code** when signing in.
2. 없으면 **확인할 방법이 없어요** 를 누릅니다. 로그인 이메일을 확인한 뒤 예비 이메일이나 워크스페이스 대표가 확인합니다. / If not, choose **I can’t use any of these**. After we check your sign-in email, a backup email or your workspace owner confirms it’s you.
3. 확인된 때부터 72시간 뒤 다시 로그인해 2단계 인증을 풉니다. 그동안 모든 이메일과 기기로 알려 드립니다. / 72 hours after that, sign in again to turn it off. We alert all your emails and devices in the meantime.

## 5. 예비 이메일 / Backup emails
둘까지 둘 수 있습니다. 보안 알림을 받고 계정을 되찾을 때만 씁니다. 이 이메일로는 로그인할 수 없습니다. 추가하고 7일이 지나야 계정을 되찾을 때 쓸 수 있습니다.
You can add up to two. They are used only for security alerts and account recovery, not for signing in. A new one can be used for recovery after 7 days.

## 새 소식 / What’s new
**2단계 인증이 생겼습니다.** 처음 보는 기기에서는 한 번 더 확인합니다. 비밀번호나 메일함이 털려도 내 계정은 열리지 않습니다. 내 계정 > 보안에서 켤 수 있습니다.
**Two-step verification is here.** We ask for one more check on new devices, so your account stays closed even if someone gets your password or mailbox. Turn it on in your account under Security.
