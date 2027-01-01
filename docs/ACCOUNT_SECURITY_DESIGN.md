# 계정 보안 — 설계 (2026-12-29 · 방 ceeb9616)

> Irene 2026-12-29: *"다 완벽하게 적용하자. 보안 메뉴에 추가하고. 제대로 설계해서 적용하게 시켜"* · *"문서도 다 정리하게 하면서 개발"*
> 상태: **설계 확정 — Fable 판정 DESIGN-FIX(2026-12-29), 고칠 것 13개는 8절에 원문 그대로. 앞 절과 다르면 8절이 이긴다.** 진행은 아래 표. 단계마다 스위치를 끈 채 나가고, 켜는 것은 Irene 승인.
> 목표: 비밀번호나 메일함이 털려도 계정은 안 털리고, 털리면 바로 알고 끊는다. 매일 쓰는 사람은 지금보다 불편하지 않다.

## 진행 표 — 안 끝난 줄부터 잇는다

| 단계 | 상태 | 어디 |
|---|---|---|
| 0 공용 메일함 인증 메일 가리기 | 끝 · Fable PASS | f9f057efc · e4542107f · dad0a7117 · 527da2aac |
| 1 알고 끊기 — 서버 | 끝(스위치 꺼짐) | f43f02b12 · 검사 `dev-backend/scripts/check-account-security.js` |
| 1 알고 끊기 — 화면 | 끝(스위치 꺼짐) · Fable PASS(12-30) | 6fd13037e + 켜기 전 고칠 것 2건 · `pages/Profile/ProfileSecurityPage` · `components/Common/StepUpDialog` · `pages/Login/SecurityLinkPage` · 시험 `--suite accountsecurity` |
| 2 패스키·인증 앱·복구 코드·예비 이메일 2개 | 끝(스위치 꺼짐) · @@FABLE@@ | 3-3 «만든 대로» · 검사 `dev-backend/scripts/check-second-factor.js` · `--suite secondfactor` |
| 3 회사 규칙·플랫폼 관리자 필수 | 안 함 | 4절 + 8-4 |
| 공개 문구(보안 페이지·홈·기능·Enterprise) | 안 함 — **전체(`*`)로 켜는 배포에서만** | 원본 7절 |

운영에서 켜고 끄는 법·신고가 왔을 때 할 일: `docs/OPS_ACCOUNT_SECURITY.md`.

## 0. 코드로 확인한 지금 상태 (12-29)

| 사실 | 자리 |
|---|---|
| 로그인 세션을 세우는 곳은 **셋**: 비밀번호·이메일 코드·개발 로그인 `issueLoginSession` / 구글·애플·앱 짝짓기·연결 확인 `issueSessionCookie` / 가입 `register` | `routes/auth.js` · `routes/oauth/core.js` |
| 접속 토큰(15분)에는 기기 표시가 없다 → 기기를 끊어도 **최대 15분** 더 읽고 쓴다. 비밀번호를 새로 정해도 같다 | `services/authTokens.js` · `middleware/auth.js` |
| 새로고침 토큰은 회전할 때마다 새 행 → «기기 1대 = 행 1개» 가 아니다. 창 여러 개가 동시에 새로고침하면 아무도 안 쓰는 행이 365일 남는다(운영 살아 있는 로그인 4,116개의 까닭) | `routes/auth.js` `/refresh` |
| 로그인한 채 비밀번호를 바꾸는 문이 없다(재설정 메일뿐) | — |
| 이메일을 바꿔도 살아 있는 재설정 링크·다른 기기가 그대로다. 옛 주소로 알림도 없다 | `routes/users.js` `email-change-verify` |
| **예비 이메일과 같은 구글·애플 계정으로 로그인이 된다** — 연결 확인 화면에서 그 계정에 붙고 바로 로그인. 원칙(예비 이메일로는 로그인 불가)과 어긋난다. 운영에 확인된 예비 이메일 0 → 닫아도 잃는 사람 없음 | `routes/oauth/finish.js` 분기 2 · `oauth/pending.js` |
| 대리 로그인(관리자)은 별도 토큰이고 새로고침 토큰이 없다 | `routes/admin.js` |
| 위치는 **나라까지만** 안다(IP → 나라 두 글자, IP 는 넘기지 않음) | `services/geoCountry.js` |
| 백엔드는 프로세스 1개(PM2 fork) · 로그인·이메일·연결 변경은 감사 기록에 이미 남는다 | `services/authAudit.js` |

## 1. 스위치 — `services/accountSecurityFlag.js` 한 곳

- `ACCOUNT_SECURITY_STAGE`(0~3) + `ACCOUNT_SECURITY_WORKSPACE_IDS`(쉼표 목록 또는 `*`). 사람 단위 판정: 그 사람이 목록의 워크스페이스에서 **활성 멤버**면 켜짐. 모르면 꺼짐.
- 꺼짐 = 지금 화면·지금 동작 그대로. 단 **아래는 스위치와 상관없이** 돈다:
  - 기기 행 쌓기(알림 없이) — 켜는 날 기존 기기가 «아는 기기» 이려면 먼저 쌓여 있어야 한다.
  - 예비 이메일로 구글·애플 로그인 막기 · 이메일 변경 때 재설정 링크 닫기(구멍 고침).
  - **2단계를 이미 켠 사람의 2단계 확인.** 스위치를 내리면 «새로 켜기» 와 화면만 사라지고, 켜 둔 사람은 계속 지켜진다. 누구의 보호도 조용히 없어지지 않는다.
- 되돌리기: ① 스위치 내리기(위 규칙) ② 2단계가 나간 뒤 그 전 코드로 되돌리면 2단계를 켠 계정이 비밀번호만으로 열린다 → 그 되돌리기는 Irene 승인 + 켠 사람에게 알림이 조건(운영 안내서에 적는다).

- `*` 의 뜻 = 고객 계정과 워크스페이스가 없는 계정까지 **모두**. 번호 목록은 그 워크스페이스의 활성 직원만.
- 공개 보안 페이지·랜딩 문구는 코드 배포가 아니라 `*` 로 켠 배포에서 바꾼다. 스위치를 끈 채 «바로 알려 드립니다» 를 쓰면 거짓이다.

### 1-1. 막지 못하는 것 (알고 두는 한계)
- 새로고침 쿠키를 통째로 훔친 사람은 같은 기기로 보인다. 10분 안의 본인 확인도 같이 쓴다. 토큰을 기기에 묶지 않고는 못 막는다.
- 이미지 쿠키는 끊은 뒤에도 최대 2시간 남는다(이미지 주소를 이미 아는 경우만).
- 끊긴 기기 목록은 서버 메모리에 있다. 서버를 여러 벌(cluster)로 늘리면 다른 벌에서 최대 15분 늦는다 — 늘리기 전에 공용 저장소로 옮긴다.
- 기기 이름이 생기기 전 로그인(«예전 로그인» 줄)은 끊어도 열린 화면이 최대 15분 남는다. 화면이 그렇게 적는다.

## 2. 1단계 — 알고 끊기

### 2-1. 기기
새 표 `login_devices`: `id · user_id · browser_id CHAR(36) · client_kind · user_agent · country CHAR(2) · first_seen_at · last_seen_at · login_method · alerted_at NULL · step_up_at NULL · step_up_method NULL · trusted_until NULL(2단계) · revoked_at NULL · revoked_reason NULL` · UNIQUE(user_id, browser_id).
`refresh_tokens.login_device_id INT NULL`(색인) · `users.sessions_valid_from DATETIME NULL`. 전부 더하기.

- 브라우저 표식 = HttpOnly 쿠키 `pq_dev`(`v1.<browser_id>.<서명>`, JWT_SECRET 파생 열쇠, path `/api/auth`, 400일). 이 표식만으로는 아무 데도 못 들어간다.
- **세션 세 문을 한 함수로 모은다**: `services/loginSession.js` `openSession(req, res, user, {method, ...})` — 기기 찾기/만들기 → 토큰 → 쿠키 → 계정 묶음 → 감사 → 새 기기 알림. `issueLoginSession`·`issueSessionCookie`·가입이 이것을 부른다. 가드: `createRefreshTokenRow` 를 부르는 곳은 이 파일과 `/refresh` 뿐.
- 접속 토큰에 `did`(기기 id)를 싣는다. `/refresh` 의 모든 갈래(회전·치유·유예)는 옛 행의 기기를 물려준다. 옛 행에 기기가 없으면 **행을 잠그고** 기기를 만들어 붙인다(알림 없음 = 아는 기기). 동시에 온 다른 창은 그 행에 붙은 기기를 쓴다.
- 회전할 때 같은 기기의 **한 번도 안 쓰인 72시간 넘은 형제 행**을 닫는다(`superseded_undelivered`). 한 브라우저의 쿠키는 마지막 것 하나라 아무도 로그아웃되지 않고, 쌓이던 것만 멈춘다. 이미 쌓인 것은 만료·기기 끊기로 줄어든다(한꺼번에 지우지 않는다).

### 2-2. 끊기 — 바로 듣는다
- `services/deviceRevoke.js` 한 곳: 기기 닫기 → 그 기기의 새로고침 행 전부 닫기 → 끊긴 기기 목록(메모리, 접속 토큰 수명 + 1분. 서버 시작 때 표에서 다시 읽음)에 넣기 → 그 기기의 실시간 연결만 끊기(소켓 방 `device:<did>`) → 그 기기의 푸시 주소·위젯 열쇠 닫기.
- 접속 토큰 확인은 `services/accessToken.js` `verifyAccess()` 한 곳(HTTP·선택 인증·소켓·점검 모드·문의): 서명 → `kind` → 끊긴 기기인가 → `iat < sessions_valid_from` 인가. 거절 코드는 `token_expired` 와 같게 해 화면이 새로고침을 시도하고, 새로고침도 거절되어 로그인 화면으로 간다.
- `did` 없는 옛 토큰(배포 뒤 최대 15분)은 «모두 끊기» 가 `sessions_valid_from` 으로 잡는다. 기기 하나만 끊을 때 옛 토큰이면 화면이 «최대 15분» 이라고 그대로 말한다.
- 비밀번호 변경·재설정, 로그인 이메일 변경, «내가 아닙니다» → 지금 기기만 남기고(재설정·«내가 아닙니다» 는 전부) 끊는다.
- 목록: 기기 종류·이름(브라우저/앱 + 운영체제)·나라·마지막 사용·지금 기기. 기기 표식이 아직 없는 옛 로그인은 «예전 로그인 · <종류>» 한 줄로 묶어 보이고 묶음으로 끊는다.

### 2-3. 새 기기 알림
- 새 기기 = 그 사람에게 그 `browser_id` 행이 없거나 끊긴 것. 가입 직후 첫 기기는 알리지 않는다. 다른 기기가 하나라도 있었으면 알린다.
- 보내는 곳: 로그인 이메일 + 확인된 예비 이메일 + 앱 알림(지금 로그인한 새 기기 제외). 하루 10통까지 메일, 넘으면 앱 알림·기록만.
- 메일의 «내가 아닙니다» 는 GET 으로 아무 일도 안 한다. 확인 화면에서 한 번 더 누르면(POST, 1회용 7일, 해시 저장) → 모든 기기 끊기 + 비밀번호를 못 쓰게 + 그 로그인 뒤에 만들어진 AI 연결·API 토큰·구글/애플 연결 끊기 + **로그인 이메일로** 재설정 메일. 그 화면에서 바로 새 비밀번호를 받지 않는다 — 예비 이메일로 받은 링크가 계정을 여는 열쇠가 되면 안 된다.
- 이 메일은 `mailSecretRedact.SECRET_TEMPLATES` 에 넣는다(공용 메일함에 저장되지 않는다).

### 2-4. 본인 확인 한 번 더 — `services/stepUp.js`
- `POST /api/auth/step-up {method, ...}` → 성공하면 **지금 기기 행**의 `step_up_at` 을 적는다. 10분 유효, 그 기기에만. `did` 없는 토큰(옛 것·관리자 대리 로그인)은 통과할 수 없다.
- 수단: 2단계를 켠 사람 = 패스키·인증 앱만(2단계에서). 그 밖 = 비밀번호. 비밀번호가 없는 사람(구글·애플 가입) = 로그인 이메일로 보내는 6자리 코드(`login_codes` 와 같은 규칙, 용도 칸으로 구별해 로그인에는 못 쓴다). 그 사람에게 메일함은 이미 1단계 열쇠라 더 약해지지 않는다.
- 서버 문: `requireStepUp(이유)` 또는 핸들러 안 `assertStepUp(req, 이유)`. 없으면 403 `step_up_required`. 화면은 `apiFetch` 한 곳에서 받아 확인창 → 성공하면 원래 요청을 **한 번** 다시 보낸다.

| 일 | 문 | 언제 묻나 |
|---|---|---|
| 자료 전체 내려받기 | `export.js` workspace · me · me/transfer(-job) · me/export-job · 작업 결과 download | 늘 |
| 입금 계좌 | `businesses.js` 정보 수정 | 계좌 칸 값이 **바뀔 때만** |
| 로그인·예비 이메일 | `users.js` email-change-request/verify · secondary-email 다섯 | 늘 |
| 비밀번호 | 새 문 `POST /api/auth/password/change` | 늘 |
| 구글·애플 연결 추가·해제 | `oauth/connections.js` initiate · delete | 늘 |
| AI 연결·토큰·열쇠 | `agent_oauth.js` consent(허용) · grants permissions(넓힐 때) · `api_tokens.js` 만들기 · `agent_service_key.js` 만들기 | 만들 때·넓힐 때 |
| 관리자로 올리기·대표 넘기기 | `member_permissions.js` role · `businesses.js` role · transfer-ownership | 올릴 때 |
| 공용 메일함 볼 사람 | `email_account_viewers.js` PUT | 넓힐 때 |
| 워크스페이스·계정 삭제 | `workspace_deletion.js` · `account_deletion.js` | 늘(지금 비밀번호 칸을 이것으로 바꾼다) |

- 가드 `stepup`: 위 표를 코드 목록으로 두고 문마다 호출이 있는지 센다. API 토큰·AI 에이전트 도구에는 위 일이 없다(가드가 도구 목록도 본다).
- 스위치가 꺼진 사람은 통과(종전 동작).

### 2-5. 횟수
- 본인 확인 비밀번호: 기기당 5회/15분. 틀려도 **로그인 문은 잠그지 않는다.** 로그인 한도는 지금 것(IP 8회/15분 · 계정 30회/시간) 그대로 — 계정 한도에 걸려도 아는 기기의 이미 열린 로그인은 영향이 없다.

### 2-6. 화면
- 새 메뉴 «보안 / Security» `/profile/security` — 프로필 다음 자리. 1단계에서 보이는 묶음: 내 계정 상태 · 로그인 방법(비밀번호, 구글·애플 연결) · 예비 이메일(지금 1개) · 로그인된 기기 · 최근 보안 기록(감사 기록에서 90일, «내가 한 일이 아닙니다»). 안 되는 것은 보이지 않는다(패스키·2단계는 2단계에서).
- 프로필의 예비 이메일·연결 칸은 옮기고 «보안에서 바꾸기» 한 줄만 남긴다. 스위치가 꺼진 사람은 종전 자리 그대로.
- 문구는 원본 7절. ko/en 같은 커밋.

## 3. 2단계 — 진짜 2단계 인증
표: `user_passkeys`(credential_id UNIQUE · public_key · counter · rp_id · transports · name · created_at · last_used_at) · `user_totp`(user_id UNIQUE · secret_enc(keyring) · last_step · confirmed_at) · `user_recovery_codes`(code_hmac · used_at) · `user_backup_emails`(email · verified_at · usable_at = 확인 + 7일) · `account_recovery_requests`(status · ready_at = 72시간 · 취소 기록).

1. **문은 `openSession` 하나.** 두 번째 수단이 있고, 이 기기가 `trusted_until` 안이 아니고, 방법이 패스키가 아니면 **쿠키를 하나도 주지 않고** `second_factor_required` 를 돌려준다. 이어 갈 정보는 1회용 표식(10분, 브라우저 표식에 묶음)에 둔다. 구글·애플·앱 짝짓기·연결 확인·이메일 코드·재설정 뒤 로그인 모두 같은 문이라 돌아가는 길이 없다. 구글·애플을 **새로 붙이는 일**도 두 번째 확인 뒤에만 저장한다.
2. 통과하면 «이 기기 기억» 30일(고르면). 기기를 끊거나 비밀번호를 바꾸면 기억도 사라진다.
3. 패스키: `@simplewebauthn/server`·`browser`(직접 만들지 않음). `userVerification: 'required'`, 요청 번호는 서버 1회용 5분, rpID·origin 은 설정값(`WEBAUTHN_RP_ID`·`WEBAUTHN_ORIGINS`). 웹·PWA·iOS·Android·PC 앱을 먼저 재고 표로 남긴다. 안 되는 곳에는 버튼이 없다.
4. 인증 앱: 표준 6자리 30초, 앞뒤 1칸 허용, `last_step` 이하 거절(조건부 UPDATE 한 문장). 첫 숫자를 맞혀야 켜진다.
5. 복구 코드 10개: HMAC 저장, 조건부 UPDATE 로 1회, 쓰면 알림, 3개 이하 안내. 저장했다고 확인해야 켜기가 끝난다.
6. 두 번째 확인 한도: 사람당 24시간 10회 틀리면 **모르는 기기의** 두 번째 확인만 쉰다. 1단계를 통과한 사람만 여기 오므로 밖에서 남을 잠글 수 없고, 기억된 기기는 그대로 쓴다.
7. 잃어버렸을 때: 로그인 이메일 + 예비 이메일(7일 지난 것) 확인 → 72시간 → 풀림. 예비 이메일이 없으면 **같은 워크스페이스 대표의 «본인 맞음» + 72시간**. 대표가 본인이면 운영팀 두 사람 확인. 기다리는 동안 모든 이메일·기기로 알리고 누구든 취소. 대표의 확인은 풀지 못하고 기다림을 시작시킬 뿐이다. 다른 워크스페이스에도 속하면 그쪽 대표에게도 알린다.
8. 예비 이메일은 `user_backup_emails` 가 정본(2개). `users.secondary_email` 은 첫째의 거울로만 쓴다(초대 매칭이 읽는다). 다른 사람의 로그인 이메일, PlanQ 에 연결된 공용 메일함 주소는 거절.

### 3-1. 2단계를 시작하는 방이 알아 둘 것 (2026-12-30 조사 — 구현 전 사실)
- **외부 부품 판**: `@simplewebauthn/server` 14 는 Node 22 이상만 된다. 서버는 Node 20 이라 **13 판**(`server` 13.3 · `browser` 13.3)을 쓴다. QR 은 화면에 이미 있는 `qrcode` 를 쓴다.
- **문을 부르는 곳은 둘뿐이다**: `routes/auth.js` `issueLoginSession`(비밀번호·이메일 코드·dev-login — JSON 답) · `routes/oauth/core.js` `issueSessionCookie`(구글·애플·앱 짝짓기·연결 확인·끼움 화면 — 주소 이동 또는 JSON). 가입만 `prepareSession`·`finishSession` 을 따로 부른다(새 계정이라 두 번째 수단이 없다).
- `openSession` 은 지금 토큰 문자열을 돌려준다. 두 번째 확인이 필요하면 **던지는 쪽**이 안전하다 — 처리를 빠뜨린 길은 로그인이 아니라 오류가 된다.
- 토큰을 만들기 전에 막는다: `prepareSession` 이 새로고침 행을 만들기 전, `last_login_at` 갱신 전.
- 구글·애플을 붙이는 일(`OauthConnection.create`)이 `issueSessionCookie` 보다 먼저인 자리(연결 확인)는 순서를 바꿔야 한다. 분기 1 의 `last_used_at`·`email_verified_at` 갱신도 같다.
- 본인 확인(`services/stepUp`)의 `methodFor` 에 패스키·인증 앱을 앞에 더한다. 2단계를 켠 사람에게는 비밀번호·이메일 코드 길이 없다. 화면은 `StepUpDialog` 하나, 까닭 문구는 그대로 쓴다.
- 믿는 기기 칸(`login_devices.trusted_until`)은 이미 있고 끊었다 되살릴 때 비운다.
- 검사는 한 번에 한 벌만 띄운다. 시험 서버 세 벌을 같이 띄우면 DB 연결 수를 넘어 헛빨강이 난다.

### 3-2. 1단계 완료 검증이 다음 단계에 남긴 것 (Fable 2026-12-30)
- 초대로 바로 관리자를 만드는 길(`POST /businesses/:id/members/invite` 의 관리자 역할)에는 본인 확인이 없다 — 3단계에서 «관리자로 올리기» 문과 같이 정한다.
- 새 기기 앱 알림은 사람 단위라 방금 로그인한 새 기기에도 간다(메일·기록은 맞다). 2단계에서 기기 단위로 뺄지 정한다.
- 켜기 전에 볼 것: 운영 Q Note 와 백엔드가 서로 부르는 주소·내부 열쇠 값이 있는지(없으면 음성 노트 쪽 즉시 끊기만 빠진다).

### 3-3. 만든 대로 (2027-01-01) — 위 설계와 다르거나 그때 정한 것

| 것 | 자리 |
|---|---|
| 켜짐 판정 | `users.two_factor_on_at` 하나. 패스키나 인증 앱을 추가한 것만으로는 켜지지 않는다 — 복구 코드를 저장했다고 확인해야 켜진다(`services/twoFactor.turnOn`) |
| 로그인 문 | `services/secondFactor.gate` — `openSession` 이 쿠키·토큰·`last_login_at`·감사·다른 계정 정리를 하기 **전에** 던진다(`SecondFactorRequired`). 처리를 빠뜨린 길은 로그인이 아니라 오류가 된다. 통과 증표는 `mint` 가 만들고 부를 수 있는 파일은 둘(가드 `loginfunnel`) |
| 답 모양 | 로그인 요청은 200 `{success:false, code:'second_factor_required', second_factor:{token,…}}` · 주소가 옮겨 오는 길(구글·애플·앱 복귀)은 `/login#sf=<표식>`(# 뒤라 서버 기록에 안 남고, 화면이 읽자마자 지운다) |
| 표식 | 10분 · 1회 · 그 브라우저에서만. 통과 뒤 할 일(구글·애플 붙이기)은 표식 안에 두고 그때 저장한다(`services/oauthLink`) |
| 로그인 전에 나가는 쿠키 | 기기 표식 `pq_dev` 하나뿐. 이것만으로는 아무 데도 못 들어간다 |
| 패스키 로그인 | 처음부터 패스키로 들어오면 두 번째 확인을 묻지 않는다(기기 + 지문·얼굴 = 두 가지) |
| 본인 확인 | 켠 사람은 패스키·인증 앱·복구 코드만. 비밀번호·메일 코드 길은 없다. 복구 코드를 넣은 까닭 = 휴대폰을 잃은 사람이 복구 코드로 들어온 뒤 인증 앱을 바꿀 수 있어야 한다 |
| 되찾기 | `services/accountRecovery` · 로그인 이메일 확인은 세 길 모두 필수 · 72시간이 지나도 저절로 풀리지 않고 본인이 다시 로그인해 누른다 · 본인이 정상 로그인하면 진행 중인 요청은 멈춘다 |
| 탈퇴 되돌리기 | 비밀번호만으로 되돌리되 그 뒤 로그인에서 두 번째 확인을 묻는다 |
| 예비 이메일 | 둘. 확인 7일 뒤부터 되찾기에 쓴다(보안 알림은 바로). 첫째를 `users.secondary_email` 에 거울로 둔다 |
| 로그인 뒤 권하기 | 한 번. «나중에» 면 그 브라우저에서 30일 동안 안 묻는다 |
| 새 기기 앱 알림 | 사람 단위 그대로 — 방금 로그인한 새 기기에도 간다. 두 번째 확인을 지난 뒤라 그대로 둔다 |

패스키를 보이는 곳:

| 곳 | 패스키 | 까닭 |
|---|---|---|
| 웹 브라우저(컴퓨터·휴대폰) | 보임(브라우저가 지원할 때) | 가상 인증기로 등록·로그인·본인 확인을 쟀다 |
| 설치한 웹 앱 | 보임 | 같은 브라우저 · 실기기는 확인 못 함 |
| 아이폰·안드로이드 앱 | 숨김 | 앱 안 화면의 주소가 달라 그대로는 안 된다. 앱 쪽 도메인 연결 파일과 새 앱 판이 필요하고 실기기로 확인하지 못했다 |
| 윈도우·맥 앱 | 숨김 | 실기기로 확인하지 못했다 |

앱에서는 인증 앱·복구 코드로 확인한다. 앱에서 패스키를 열려면 실기기로 잰 뒤 `dev-frontend/src/utils/passkey.ts` 의 `canUsePasskey` 를 고친다.

## 4. 3단계 — 회사 규칙
- `businesses.second_factor_policy`('optional'|'admins'|'all') · `second_factor_deadline`. 켜기 = 대표, 자기 2단계 먼저, 본인 확인.
- 막는 자리는 인증의 단일 관문(`middleware/auth.js` 의 삭제된 워크스페이스 판정 옆) 하나 — 사람 멤버만, 그 워크스페이스 요청만. 답 403 `second_factor_setup_required` → 안내 화면. 소켓 방 입장도 같은 판정. 고객·게스트·AI·API 토큰·자동 작업·메일 수신은 이 관문을 지나지 않거나 멤버가 아니라 멈추지 않는다.
- 필수인 동안 마지막 수단은 못 지운다. 대표에게는 켬/안 켬만 보인다.
- 플랫폼 관리자 화면은 2단계 필수(별도 스위치 — Irene 이 두 수단과 복구 코드를 갖춘 것을 확인한 뒤에만).

## 5. 개인정보
- 새로 쌓는 것: 기기 종류·나라·시각. 접속 주소는 기기 표에 넣지 않는다(지금도 새로고침 행에 있고 끝난 뒤 90일에 지운다). 끝난 기기 행도 90일 뒤 지운다(같은 정리 회차 · `services/loginDevicePurge`, 기본은 세기만 — `LOGIN_RECORD_PURGE_APPLY=1` 일 때 지운다).
- 방침 문안은 초안만. 게시는 Irene 승인.

## 6. 검증
원본 10절 그대로를 자동 시험으로: `scripts/checks/account-security-{devices,stepup,second-factor,recovery}.js`(각 1분 안) + 화면 3폭 + 가드 `loginfunnel`·`stepup`·`mailsecret`. 단계마다 Fable 완료 검증.

## 7. Fable 에 묻는 것
1. 세션 세 문을 `openSession` 하나로 모으고 접속 토큰에 `did` 를 싣는 구조에 빠진 길이 있나(앱 짝짓기 · 계정 전환 `/switch` · 대리 로그인 · 치유/유예 갈래).
2. 비밀번호 없는 사람의 본인 확인을 로그인 이메일 코드로 두는 것이 맞나.
3. «내가 아닙니다» 가 비밀번호를 못 쓰게 하는 것까지가 맞나(메일함만 가진 사람이 괴롭히는 데 쓰일 수 있나).
4. 72시간 넘은 안 쓰인 형제 행을 닫는 규칙이 정상 사용자를 로그아웃시킬 수 있나.
5. 로그인 이메일이 바뀌었을 때 옛 주소에 «되돌리기» 를 줄 것인가.

## 8. Fable 설계 판정 (2026-12-29 · DESIGN-FIX — 아래 FIX 를 반영하면 구현해도 됨)

0절에서 바로잡을 사실
- 접속 토큰만 내는 문이 셋 더 있다: 계정 전환 `/switch` · 대리 로그인 · `routes/notifications.js` 내부 호출.
- **Q Note(파이썬, 다른 프로세스)도 같은 접속 토큰을 스스로 검증한다** → 끊기 범위에 넣는다(FIX-1).
- 살아 있는 쿠키의 새로고침 행은 언제나 `first_used_at` 이 비어 있다 → «안 쓰인 행 닫기» 는 FIX-5 문장 그대로만.

원본에서 빠져 있던 것: 수단·이메일 변경 때 모든 이메일로 알림(FIX-9) · 본인 확인의 계정 단위 한도(FIX-10) · 공개 보안 페이지 문구·운영 안내서·문서 목록(원본 7·10-2절)은 단계마다 같이 끝낸다 · 6-4 외부 계정 점검표와 홈 상단 권고는 3단계.

### 8-1. 7절 질문 답

**1. `openSession` + `did` 구조에 빠진 길** — 구조는 맞다. 빠진 것: ① `/switch`(행의 기기를 실어야 함) ② 내부 호출 토큰(`notifications.js:370`) ③ Q Note 검증기 ④ 애플 form_post(쿠키 없음) ⑤ 가입은 트랜잭션 안에서 행을 만든다(`openSession` 이 transaction 을 받고 알림·감사는 커밋 뒤) ⑥ grace 갈래의 «접속 토큰만» 가지(캡 발동)도 `did` 를 실어야 함 ⑦ 치유·grace 에서 옛 행에 기기가 없으면 **후속 행(`replaced_by_id`·`grace_successor_id`)의 기기를 먼저** 물려받기 ⑧ «모두 끊기» 기존 자리 넷 ⑨ 로그아웃·`afterLogin`·`housekeep` 의 `revokeRaw`(행만 닫고 기기 행은 그대로). 대리 로그인은 지금 설계대로.

**2. 비밀번호 없는 사람의 본인 확인을 로그인 이메일 코드로** — 맞다. 그 사람에게 메일함은 이미 로그인 열쇠(이메일 코드 로그인·재설정)라 약해지지 않고, 원칙 1(이메일은 2단계가 아님)과도 안 부딪힌다(본인 확인은 2단계가 아니라 1단계 재확인). 조건: 수단은 **서버가 계정 상태로 정한다**(비밀번호가 있으면 이메일 코드 불가), 코드는 용도·기기(`did`)에 묶고, 그 메일은 `SECRET_TEMPLATES` 에. 2단계를 켠 사람에게는 이 길이 없다(설계대로).

**3. «내가 아닙니다» 가 비밀번호를 못 쓰게 하는 것** — 맞다, 거기까지 한다. 메일함만 가진 사람은 이미 이메일 코드·재설정으로 계정 전체를 열 수 있어 새로 얻는 힘이 없고, 예비 이메일만 가진 사람이 할 수 있는 것은 «모두 로그아웃 + 재설정 강제» 한 번(알림 1통당 1회·7일)뿐이며 새 열쇠는 로그인 이메일로만 간다. 조건: ① 표식은 그 로그인(기기 id·시각)에 묶고 확인 화면에 «무엇이 끊기는지» 를 보여 준다 ② 못 쓰게 하는 법은 선례(`loginCode.claimUnverifiedAccount` — 무작위 해시)를 쓴다. **OAuth 전용 표식(`$2a$12$oauth_no_password_set`)으로 바꾸지 않는다**(그러면 «비밀번호 없는 사람» 이 되어 본인 확인이 이메일 코드로 내려가고 탈퇴 복구·마지막 연결 해제 판정이 바뀐다) ③ 그 로그인이 구글·애플·이메일 코드였으면 화면에 «그 계정(메일함) 비밀번호부터 바꾸세요» 를 적는다 — 비밀번호 무효화로는 못 막는 경우다.

**4. 72시간 넘은 안 쓰인 형제 행 닫기가 정상 사용자를 로그아웃시키나** — **규칙을 글자 그대로 넓게 구현하면 시킨다.** 살아 있는 쿠키의 행은 언제나 `first_used_at IS NULL` 이고, 사흘 쉬고 온 사람의 행은 72시간이 넘는다. 안전한 이유는 오직 «한 통(브라우저)에는 그 계정 쿠키가 하나» 뿐이라는 것이다. FIX-5 의 조건을 지키면 로그아웃은 없다(남는 예외는 통째 복제된 통 — 기기 이전·프로필 복사 — 인데 지금도 한쪽이 죽는 경우다).

**5. 로그인 이메일이 바뀌었을 때 옛 주소에 «되돌리기»** — **준다.** 비밀번호를 아는 침입자가 본인 확인을 통과해 주소를 바꾸면 그 뒤 모든 복구가 침입자 메일함으로 간다. 옛 주소 되돌리기가 유일한 길이다. 한계: 옛 메일함을 더는 못 쓰는 사람(퇴사한 회사 메일)이 바꾼 경우 옛 메일함 주인에게 힘이 며칠 더 남는다 — 바꾸기 전에 이미 가졌던 힘이라 새 위험은 아니다. 조건은 FIX-9.

### 8-2. 1단계 구현 전에 반드시 고칠 것 (FIX)

**FIX-1 Q Note 를 끊기 범위에 넣는다.** `services/deviceRevoke.js` 가 끊을 때 Q Note 내부 문(localhost, 기존 내부 통신 열쇠)으로 `{user_id, did, cutoff}` 를 보낸다. Q Note `decode_token` 은 `did`·`iat` 를 읽어 메모리 목록(16분)으로 거절하고 그 사람·기기의 열린 웹소켓을 닫는다. Q Note 시작 때 Node 에서 목록을 한 번 받는다. 전달 실패는 기록하고 한 번 다시 보낸다. 검증 시험에 «끊은 뒤 Q Note 읽기·웹소켓» 을 넣는다.

**FIX-2 끊긴 기기 목록은 «did → 끊은 시각(초)» 이고 비교는 `iat` 로 한다.**
- 거절 조건: `token.iat <= cutoffSec`. `sessions_valid_from` 도 같은 식(초 단위로 저장·비교).
- 토큰을 낼 때(`openSession`·`/refresh`·`/switch`) 그 사람·그 기기의 기준 시각이 지금 초 이상이면 `iat = cutoffSec + 1` 로 낸다(jsonwebtoken 은 payload `iat` 를 받는다). → 같은 초에 다시 로그인·새로고침해도 한 번에 통과하고, 직전에 훔친 토큰은 죽는다.
- 끊긴 기기 행에 다시 로그인: 같은 행을 되살린다(`revoked_at=NULL`, `alerted_at`·`step_up_at`·`trusted_until` 비움, 새 기기로 알림). 목록 항목은 지우지 않는다.

**FIX-3 기기 행의 생애를 적는다.**
- 로그아웃·`afterLogin` 정리·`housekeep` = 그 계정의 새로고침 행만 닫는다. **기기 행은 끊지 않는다**(아는 기기로 남음). `step_up_at` 은 로그아웃과 `openSession` 마다 비운다.
- «로그인된 기기» 목록은 살아 있는 새로고침 행이 1개 이상인 기기만 보인다.
- `browser_id` 는 어떤 응답에도 내보내지 않는다(목록은 기기 행 id 만).

**FIX-4 `pq_dev` 규칙.**
- `sameSite:'lax'`, `secure` 는 `cookieSecure(res)`, `openSession` 마다 400일로 다시 쓴다.
- **애플**: `/apple/initiate` 에서 `pq_dev` 를 읽어(없으면 만들어 심고) `buildAuthUrl` state 에 `browser_id` 를 싣는다. 콜백의 `openSession` 은 쿠키가 없으면 state 의 값을 쓴다. 구글도 같은 인자를 받게 해 한 벌로 둔다.
- **`/refresh` 는 행의 기기가 정본**: 쿠키가 없거나 행의 기기와 다르면 행의 기기 `browser_id` 로 `pq_dev` 를 다시 쓴다. 옛 행을 잠근 뒤 이미 기기가 붙어 있으면 자기가 만든 값을 버린다.

**FIX-5 72시간 규칙을 이 문장으로 고정한다.**
- 실행 자리: **`/refresh` 본경로(7번 회전)만.** 치유·grace 갈래에서는 하지 않는다.
- 한 문장 SQL: `UPDATE refresh_tokens SET revoked_at=NOW(), revoked_reason='superseded_undelivered' WHERE user_id=? AND login_device_id=? AND revoked_at IS NULL AND first_used_at IS NULL AND created_at < NOW() - INTERVAL 72 HOUR AND id NOT IN (제시된 행, 방금 만든 후속 행)`.
- `login_device_id IS NULL` 행은 절대 건드리지 않는다. 인스턴스 속성(`created_at`/`createdAt` 함정)으로 계산하지 않는다.
- 시험: 로그인 → 4일 뒤(시각 조작) 같은 쿠키로 새로고침 → 200 이고 그 행이 닫히지 않음(양성 대조: 조건에서 `id NOT IN` 을 빼면 실패).

**FIX-6 `/refresh`·`/switch` 의 기기 붙이기.**
- 옛 행에 기기가 없을 때 순서: 후속 행(`replaced_by_id` → `grace_successor_id`)의 기기 → 없으면 `pq_dev` → 없으면 새로 만듦. 만들기는 upsert(UNIQUE 경합을 오류로 내지 않음).
- **기기 붙이기 실패는 1단계에서 통과**(`did` 없이 토큰 발급 + 경고 기록). 새로고침을 500 으로 만들지 않는다.
- `/switch` 는 `chk.row` 의 기기를 같은 루틴으로 구해 `did` 를 싣는다. grace 캡 가지(접속 토큰만)도 같다.

**FIX-7 소켓.**
- 핸드셰이크에서 `did` 가 있으면 `device:<did>` 방에 넣고 `socket.data.did` 에 적는다.
- 기기 하나 끊기: 그 방을 끊고, **같은 사람의 `did` 없는 소켓도 끊는다**(다시 붙으며 새 토큰으로 방에 들어감).
- 화면 `services/socket.ts`: `disconnect` 이유가 `io server disconnect` 면 `connect_error` 와 같은 처리(`/api/auth/me` 로 토큰 확인 → 토큰이 있으면 `connect()`, 지연 늘리기)를 한다. 이게 없으면 위 줄이 정상 기기의 실시간을 죽인다.
- «지금 기기만 남기고» 는 `disconnectUser` 를 쓰지 않고 «지금 `did` 방을 뺀 나머지» 를 끊는다.

**FIX-8 «모두 끊기»·«지금 기기만 남기고» 를 `deviceRevoke` 한 곳으로.**
- 기존 넷(`auth.js` 재설정 · `loginCode.claimUnverifiedAccount` · `users.js` 정지 · 탈퇴)을 `deviceRevoke.revokeAll(userId, reason)` 로 바꾼다. 가드: `RefreshToken.update({revoked_at…` 는 `deviceRevoke`·`deviceAccounts`·`/refresh` 밖에서 0.
- «지금 기기만» 은 지금 토큰에 `did` 가 있어야 한다. 없으면 403 `step_up_required`(이유 `no_device`) → `apiFetch` 가 `/refresh` 한 번 뒤 재시도. 성공 응답에 새 접속 토큰을 실어 준다.
- 새로고침 거절 이유에 `device_revoked` 를 더해(ENUM 추가 — 운영 마이그레이션) `auth.refresh_reuse` 감사가 헛찍히지 않게 하고 로그인 화면이 «다른 기기에서 로그아웃했습니다» 를 말하게 한다.

**FIX-9 변경 알림과 되돌리기(원칙 6 · 질문 5).**
- 1단계에 넣는다: 비밀번호 변경·재설정, 로그인 이메일 변경, 예비 이메일 추가·변경·삭제, 구글/애플 연결·해제 → 로그인 이메일 + 확인된 예비 이메일(+이메일 변경은 **옛 주소**)로 알림.
- 옛 주소 메일의 «되돌리기»: GET 은 아무 일도 안 함, 확인 화면 POST, 1회용·해시 저장·**7일**. 실행 = 로그인 이메일을 옛 주소로 되돌림 + 모든 기기 끊기 + 비밀번호 못 쓰게 + 옛 주소로 재설정 메일 + 새 주소에 알림. 그 7일 동안 옛 주소는 다른 계정이 가입·변경으로 가져갈 수 없다. 2단계 설정은 건드리지 않는다. 이메일 변경 확인 화면에 «7일 동안 옛 주소로 되돌릴 수 있습니다» 한 줄.
- 표: `account_security_tokens`(kind · user_id · token_hash UNIQUE · payload JSON · expires_at · used_at) 하나로 «내가 아닙니다» 와 같이 쓴다. 소비는 조건부 UPDATE 한 문장.

**FIX-10 본인 확인(`stepUp`).**
- 수단은 서버가 정한다: 2단계 켬 → 패스키·인증 앱 / 비밀번호 있음 → 비밀번호만 / OAuth 전용 표식 → 이메일 코드. 화면이 보낸 `method` 가 다르면 400.
- 이메일 코드: `login_codes.purpose`(NOT NULL DEFAULT 'login') + `login_device_id`. `prepareRequest` 의 «이전 코드 닫기», `recentFailures`, `verify`, `revokeForUser` **네 쿼리 모두 purpose 로 가른다**(본인 확인 실패가 이메일 코드 로그인을 24시간 쉬게 하지 않게, 서로의 코드를 닫지 않게). 확인은 같은 `did` 에서만.
- 한도: 기기당 5회/15분 + **계정당 24시간 20회 틀리면 본인 확인만 24시간 쉼**(로그인은 그대로) + 5회 연속 틀리면 보안 기록·알림(세션 도난 신호).
- 본인 확인 코드·«내가 아닙니다»·되돌리기·변경 알림 중 **코드·링크가 든 메일은 전부** `SECRET_TEMPLATES` 에 넣고 `LINK_RE` 에 새 링크 경로를 더한다. 가드 `mailsecret` 이 새 템플릿 이름을 센다.
- `POST /api/auth/password/change` 는 스위치가 꺼진 사람에게 404.

**FIX-11 새 기기 알림 조건.** «그 사람에게 그 `browser_id` 행이 없거나 끊긴 것» 이면 **기기 행 수와 상관없이 알린다.** 예외는 그 요청이 계정을 만든 경우(가입·구글/애플 신규·끼움 화면 만들기)뿐. `/refresh` 로 붙는 옛 행은 지금 설계대로 알림 없음.

**FIX-12 예비 이메일 구글·애플 길 닫기.** `finish.js` 분기 2 와 `pending.js` 58~66 의 술어를 **한 함수로 빼서 같이** 바꾼다. 결과: 로그인 이메일이 같으면 연결 확인(종전), **확인된 예비 이메일과만 같으면** 연결도 새 계정도 만들지 않고 `/login?oauth_error=not_linked`(«이 계정은 연결되어 있지 않습니다. 원래 방법으로 로그인한 뒤 보안에서 연결하세요» — 다른 계정의 존재·이메일은 말하지 않음, 네이티브는 `failLogin` 복귀 화면). 이미 연결된 subject(분기 1)는 그대로.

**FIX-13 배포 순서.** `scripts/migrate-account-security-1.js`(멱등: `login_devices` 생성, `refresh_tokens.login_device_id`+색인, `users.sessions_valid_from`, `login_codes.purpose`·`login_device_id`, `refresh_tokens.revoked_reason` ENUM 추가, `account_security_tokens`)를 **배포 슬롯에 등록해 PM2 reload 앞에** 돌린다. 설계 1절 «되돌리기» 에 «칼럼이 있는 채 옛 코드로 돌아가도 로그아웃 0» 을 시험 항목으로 적는다. `refresh_tokens` 색인 수가 64 한도에 걸리지 않는지 먼저 센다.

### 8-3. 해도 좋은 것 (비차단)

1. `notifications.js:370` 내부 호출 토큰을 함수 직접 호출로 바꾼다(안 바꾸면 가드의 «JWT_SECRET 으로 서명하는 곳» 허용 목록에 넣는다 — 지금 넷: `authTokens`·`admin` 대리·이 호출·`oauth/core` 네이티브 코드).
2. `optionalAuth` 에 `kind`·게스트 판정이 없다 — `verifyAccess` 로 모으면서 같이 맞춰진다.
3. 이메일 변경 중복 검사에 «남의 확인된 예비 이메일» 도 거절(2단계 3-8 규칙을 앞당김).
4. 공개 보안 페이지·랜딩 문구는 **코드 배포가 아니라 전체(`*`)로 켠 배포에서** 바꾼다고 설계에 적는다(스위치를 끈 채 «바로 알려 드립니다» 를 쓰면 거짓이 된다). 10-2 문서 목록·운영 안내서(스위치 끄는 법·cluster 로 가면 메모리 목록이 깨진다는 것)도 설계에 한 절.
5. 스위치 `*` 의 뜻(고객 계정·워크스페이스 없는 계정 포함인지)을 적는다.
6. 훔친 새로고침 쿠키는 같은 기기 행을 물려받아 10분 안의 본인 확인도 같이 쓴다 — 토큰 묶기 없이는 못 막는다. 문서에 한계로 적는다.
7. 2단계에서 «1차는 통과했는데 2차에서 막힌 시도» 도 알릴지 정한다.

### 8-4. 2·3단계 — 구조가 막히지 않는가

막히지 않는다. `openSession` 하나로 모으면 구글·애플·짝짓기(`claim`·`native-exchange`·`web-return`)·연결 확인·끼움 화면·이메일 코드가 전부 그 문을 지나고, 재설정·탈퇴 복구는 세션을 주지 않는다. 그 단계 설계에 넣을 것만 적는다:
- `afterLogin`(다른 계정 정리)·로그인 감사·`last_login_at` 은 두 번째 확인을 통과한 **뒤**에.
- `web-return`(GET 302)과 애플 콜백(303)은 JSON 이 아니라 두 번째 확인 화면으로 보내야 한다. FIX-4 의 state 전달이 없으면 애플은 기억된 기기를 못 알아본다.
- 3-7 복구의 대표 확인 갈래에도 **로그인 이메일 확인이 필수**라고 적는다(시작하는 사람 = 로그인 이메일을 증명한 사람).
- `deletion-recover` 는 비밀번호만으로 탈퇴를 되돌린다 — 2단계를 켠 사람은 두 번째 확인을 요구할지 정한다.
- 3단계 관문은 요청마다 멤버의 2단계 여부를 읽는다 — 짧은 캐시와 «판정 실패 때 어느 쪽으로 닫는가» 를 적는다.
