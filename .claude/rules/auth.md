---
paths:
  - "dev-backend/routes/oauth/**"
  - "dev-backend/routes/auth*.js"
  - "dev-backend/services/*oauth*"
  - "dev-backend/services/authTokens.js"
  - "dev-backend/middleware/security.js"
  - "dev-frontend/src/pages/Login/**"
  - "dev-frontend/src/pages/Register/**"
  - "dev-frontend/src/services/auth*"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 인증 — 외부 로그인(구글·애플)·refresh 토큰

> - **refresh_token chain 격리** — reuse_detected 가 같은 user 의 모든 active row 일괄 revoke 하던 회귀 → chain (`replaced_by_id` 사슬) 만 revoke. rotation grace 30s → 5min (모바일 PWA wake-up). memory `project_multi_device_session.md` 업데이트
> - **refresh_token TTL by client_kind (사이클 N+10, 2026-05-12):** `refresh_tokens.client_kind` ENUM('pwa','web'). PWA standalone=365일 / web=30일 sliding renewal. 결정 우선순위: `req.body.client_kind` > `X-Client-Kind` 헤더 > 옛 row.client_kind > 'web'. frontend `detectClientKind()` 가 `display-mode: standalone` 매치 시 'pwa' 결정. login/register/refresh fetch 에 헤더 + body 자동 전달. cookie maxAge 동기. JWT expiresIn 도 동일 분기 (365d/30d).
## 외부 로그인(구글·애플)은 **끝부분이 한 벌**이다 (2026-09-21 박제)

> Irene: *"iOS는 정식으로 하려면 어떻게 해?"* → App Store 심사 4.8(구글 로그인이 있으면 애플도).

- **3분기(연결된 subject → 로그인 / 같은 이메일 → 연결 확인 / 없음 → 신규 가입)와 실패 착지는
  `routes/oauth/finish.js` 하나다.** 공급자 파일(`oauth/login.js` 구글 · `oauth/apple.js` 애플)은
  프로필을 얻고 `finishOauthLogin` 을 부를 뿐이다. 베끼면 #259·네이티브 연결확인·실패 착지 같은 수리가 한쪽에만 남는다.
- **네이티브 여부는 호출부가 명시적으로 넘긴다.** 구글은 GET 콜백이라 쿠키(`oauth_native`), 애플은
  **교차 사이트 POST(form_post)** 라 SameSite=Lax 쿠키가 안 와서 **state 에 실어 온다.**
- 애플 콜백만 CORS 를 건너뛴다(`middleware/security.js`, 경로·메서드 정확 일치). Origin 이 appleid.apple.com 이라 걸리면 500 이다.
- 애플 자격은 **플랫폼 관리자 > 플랫폼 설정 > Apple 로그인**(개인키 .p8 은 파일로, 암호화 저장·재표시 없음).
  넷이 다 있어야 로그인 화면에 버튼이 뜬다(`GET /api/auth/oauth-providers`). 채팅으로 키를 주고받지 않는다.
- ★ **`sequelize` 는 `config/database` 에서 가져온다** — `require('../models').sequelize` 는 undefined 다.
  옛 구글 콜백이 그렇게 받아 **구글 신규 가입이 운영에서 한 번도 성공하지 못했다**(2026-08-27 로그 · OAuth 전용 가입자 0명).
- 운영 스키마: `dev-backend/scripts/migrate-apple-login.js`(ENUM 끝 append 2 · 컬럼 4, 멱등) — 코드 배포 전(deploy 슬롯).


## 한 기기 여러 계정 — 쿠키 묶음은 `services/deviceAccounts` 한 곳 (2026-11-02 · 설계 `docs/MULTI_ACCOUNT_DESIGN.md` · Fable 설계 판정)
> Irene: *"인스타처럼 멀티로그인하고 바꿔가면서 사용하고 알림도 아이디들 다 받을 수 있을가?"*
- 계정마다 `rt_<id>` · 지금 계정 `rt_last` · 옛 `refresh_token` 은 **한 배포 주기 이중 쓰기**(롤백 대비 — 다음 사이클에 읽기만 남기고 걷는다).
- **세션을 세우는 새 문은 `setRefreshCookies` → `deviceAccounts.afterLogin`** 순서. 쿠키를 손으로 쓰면 묶음·공용 PC 정리가 빠진다.
- 보통 로그인 = 이 기기 다른 계정 정리(공용 PC). 계정 추가는 `POST /api/auth/accounts/add-intent`(접속 토큰) 가 남긴 `rt_add` 가 있을 때만. 쿠키가 안 오는 콜백(애플 form_post)은 `rt_solo` 로 다음 요청에서 마저 판정.
- `/refresh` 는 창이 실어 온 `user_id` 가 지금 계정과 다르면 409 `account_stale`(회전·이미지 쿠키 없음). 전환 문은 `/switch` 하나.
- 푸시는 기기 주소 × 사람 UNIQUE — 다른 사람 행 유지 판정은 `device_proof`(본인 포함)만. 회귀: dev-backend 실호출 시험 37건(방 d5609fe9 기록).

## 계정 보안 1단계 — 기기·끊기·본인 확인 (2026-12-30 · 정본 `docs/ACCOUNT_SECURITY_DESIGN.md`)
- **세션을 세우는 문은 `services/loginSession.openSession` 하나**(가드 `loginfunnel`). 접속 토큰은 `services/accessToken` 만 만들고 읽는다 — `jwt.sign/verify(JWT_SECRET)` 를 새로 쓰지 않는다.
- 끊기는 `services/deviceRevoke` 만. 접속 토큰·소켓·Q Note 가 같이 끊긴다(Q Note 는 `/api/internal/session-cut`).
- **중요한 일을 하는 새 라우트에는 `stepUp.guard(req, why)` 를 건다**(가드 `stepup` 의 문 목록에 한 줄). why 를 늘리면 `common:stepUp.why.*` ko/en 과 `StepUpDialog` 의 WHYS 도 같이.
- 화면은 403 을 스스로 풀지 않는다 — `apiFetch` 가 창을 띄우고 원래 요청을 다시 보낸다. 창을 닫으면 `step_up_cancelled` 가 온다. 403 을 «비밀번호 틀림» 으로 읽는 화면은 이 code 를 먼저 본다.
- 비밀번호·이메일을 바꾸거나 끊은 응답의 `token` 은 `adoptAccessToken` 으로 바꿔 낀다(옛 토큰은 닫혔다).
- 켜진 사람 판정은 서버 `accountSecurityFlag.isOnFor` · 화면 `user.account_security`.
- 회귀 `node dev-backend/scripts/check-account-security.js` · `--suite accountsecurity`(둘 다 따로 띄운 서버).

## 계정 보안 2단계 — 두 번째 확인 (2027-01-01 · 정본 같은 문서 3-3)
- **새 로그인 길도 `openSession` 만 부르면 저절로 두 번째 확인을 지난다.** 답은 200 `second_factor_required` 다 — 로그인 요청을 직접 `fetch` 하는 화면은 `utils/secondFactor.secondFactorToken` 으로 먼저 본다(빠뜨리면 «성공했는데 로그인이 안 됨»).
- 통과 증표 `secondFactor.mint` 는 `services/secondFactor`·`routes/second_factor` 만(가드 `loginfunnel`). 로그인 전에 저장하던 일은 `then` 으로 넘겨 통과 뒤에 한다.
- 켜짐 = `users.two_factor_on_at` 하나(`twoFactor.isOn`). 스위치(`canSetUp`)는 **새로 켜기**만 막는다. 켠 사람의 확인·끄기·되찾기에 스위치를 걸지 않는다.
- 이메일은 2단계가 아니다. 예비 이메일로 로그인·비밀번호 재설정이 되게 만들지 않는다. 비밀번호 재설정은 2단계를 풀지 않고 지금 기기 기억만 지운다.
- 2단계를 푸는 문은 본인이 끄기(`turnOff`)와 `accountRecovery.release` 둘뿐. 관리자·대표가 바로 푸는 문을 만들지 않는다.
- 두 번째 확인에 쓰는 값(표식·숫자·코드)은 주소 `?` 에 싣지 않는다(본문 또는 `#`).
- 패스키 단추 판정은 `utils/passkey.canUsePasskey` 하나(앱에서는 숨김).
- `ephemeral_tokens.kind` 는 ENUM — 새 종류를 쓰면 모델과 마이그레이션을 같이 고친다.
- 회귀 `node dev-backend/scripts/check-second-factor.js`(105) · `--suite secondfactor`. 1단계 검사와 **동시에 돌리지 않는다**.

## 이메일 6자리 코드 로그인 (2026-12-16 · 설계 `docs/EMAIL_CODE_LOGIN_DESIGN.md` · Fable 설계 FIX 6건)
> Irene: *"비번 쓰는 방식 말고 이메일로 … 코드를 보내는 방식"* → «권고대로»(코드 방식 · 추가만 · 비번·구글·애플 유지 · 링크 아님 · 패스키는 다음).
- 판정은 `services/loginCode.js` 한 곳, 라우트 `routes/auth_login_code.js`(`/api/auth/login-code/request|verify`), 세션은 `issueLoginSession(method:'email_code')`. 표 `login_codes`(원문 저장 0).
- 요청은 **가입 여부와 상관없이 같은 200** — DB·메일은 응답 **뒤**(setImmediate). 확인 실패는 **한 가지 401 `login_code_invalid`**(없음·만료·씀·잠김·틀림·정지 구별 없음 — 사유는 감사에만).
- 오답 세기는 **조건부 UPDATE 하나**(동시 요청 경합) · 행당 5회 · **사람당 24시간 오답 10회면 코드 로그인만 쉼**(비번·OAuth 그대로) · IP 한도는 `middleware/security.js`(`/api/auth/login` 한도는 `/login-code` 에 안 걸린다 — 따로 붙였다).
- **이메일 인증 전 계정을 코드로 처음 증명하면** 그 전 세션 전부 끊고 비밀번호도 무효(`claimUnverifiedAccount` — 남이 그 주소로 먼저 가입해 둔 계정 가로채기 방지). OAuth 전용 표식은 그대로.
- 살아 있는 코드는 **비번 재설정·이메일 변경 때 `revokeForUser`** · 확인 때 «보낸 주소 == 지금 주소». 비밀번호·이메일을 바꾸는 새 문을 만들면 같이 부른다.
- 운영 `scripts/migrate-login-codes.js`(배포 슬롯 등록, PM2 reload 앞). 운영 앞단이 CDN 없이 nginx 직접인지(2026-12-16 응답 헤더로 확인 — `trust proxy 1` 이 맞다) — 앞에 CDN 을 두면 IP 한도부터 다시 본다.
