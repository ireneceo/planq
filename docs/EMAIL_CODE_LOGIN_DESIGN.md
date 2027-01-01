# 이메일 6자리 코드 로그인 — 설계 (2026-12-16 · 방 9bc2c1d9)

> Irene: *"비번 쓰는 방식 말고 이메일로 보내서 … 코드를 보내는 방식 … 같은 보안수준이고 유저는 편하고."*
> → Fable 권고(같은 방): **코드 방식 · 추가만(비번·구글·애플 유지) · 안전 조건 포함 · 링크 방식 아님 · 패스키는 다음 단계.** Irene «권고대로».

## 0. 기준선 (왜 «더 위험해지지 않는가»)
- 지금도 `POST /api/auth/forgot-password` 가 메일 링크(1시간)로 새 비밀번호를 정하게 한다 → **메일함 = 계정** 은 이미 성립.
- 이 설계 때(12-16)는 2단계 인증이 없었다 — 지금은 `docs/ACCOUNT_SECURITY_DESIGN.md` 로 만들었고(스위치 꺼짐), 이메일 코드는 2단계로 치지 않는다 — 2단계 인증을 켠 사람이 새 기기에서 코드로 로그인하면 두 번째 확인을 한 번 더 한다. 코드 로그인은 같은 문을 정문으로 쓰는 것 — 메일함 밖 공격면을 새로 열지 않는다.

## 1. 흐름
1. 로그인 화면 [이메일로 코드 받기] → 이메일 입력 → `POST /api/auth/login-code/request {email}`
2. 서버는 **늘 같은 200** `{ challenge, ttl_minutes: 10 }` — 가입 여부를 드러내지 않는다. DB·메일은 응답 **뒤**. 60초 다시 받기 잠금은 화면만 한다.
   - 쓸 수 있는 계정(있음 · active · `is_ai`/`is_guest` 아님)이면: 그 사람의 쓰지 않은 이전 코드를 모두 무효(consumed) → 새 행 → 메일.
   - 아니면: 행 없이 같은 모양의 무작위 challenge 만 돌려준다(메일 0).
   - 탈퇴 유예(deleted)·정지(suspended) 계정: 코드를 보내지 않는다(비번 로그인과 달리 확인 전에 상태를 알려 줄 필요 없음 — 복구는 비번 복구 문 그대로).
3. 화면은 challenge 를 **그 창 메모리에만** 들고(저장소 X) 6자리 입력칸을 보인다.
4. `POST /api/auth/login-code/verify {challenge, code, remember}` →
   - 실패는 **모두 401 `login_code_invalid` 한 가지**(없음·만료·씀·잠김·틀림·정지 — 사유는 감사에만). 5번 틀렸다는 안내는 화면이 스스로 센다.
   - 사람 행을 잠그고(SELECT … FOR UPDATE) 쉼 판정 → 조건부 UPDATE 로 세기 → `timingSafeEqual(hmac)` → 닫기를 한 트랜잭션에서. **5회면 그 행 폐기**.
   - 맞으면 **조건부 UPDATE(consumed_at IS NULL)** 로 한 번만 쓰게 → 사용자 다시 읽어 active·is_ai/is_guest 아님 확인 → `issueLoginSession(req,res,user,{method:'email_code'})` (비번 로그인과 같은 함수 — 쿠키·기기 계정 묶음·감사 한 벌).
   - 성공 시 `email_verified_at` 이 비어 있으면 채운다(메일함 소유를 방금 증명함).
5. 계정 추가(?add=1) 모드도 같은 `addGate` 를 지난다(세션 발급이 issueLoginSession → deviceAccounts.afterLogin 이므로 그대로 동작).

## 2. 안전 조건
| 조건 | 값 |
|---|---|
| 코드 | 6자리 `crypto.randomInt` (Math.random 금지) |
| 저장 | 코드 = `HMAC-SHA256(JWT_SECRET 파생 키, challenge_id + ':' + code)` · challenge = sha256. 원문 저장·로그 0 |
| 유효 | 10분 · 1회용 · 새로 받으면 이전 것 무효 |
| 오답 | 행당 5회 → 폐기 |
| 기기 묶음 | challenge 를 가진 그 창만 입력 가능(다른 기기에서 코드만 알아도 못 씀 — 피싱 페이지가 코드만 받아 가는 것을 어렵게 함. 단 피싱 페이지가 request 까지 대신 하면 못 막음 = 비번 피싱과 같은 수준, 패스키가 답) |
| 보내기 한도 | IP 15분 5회 · 입력 문자열 1시간 5회 · **계정 1시간 5회(DB — 악센트 변형으로 문자열 한도를 피해도 멈춤)** · 한 사람의 요청은 사람 행 잠금으로 한 줄(살아 있는 코드 늘 1개) |
| 확인 한도 | IP 15분 20회(행당 5회와 별개 — 여러 challenge 돌려 막기) |
| 열거 방지 | request 응답·시간 모양 동일(메일 발송은 await 하지 않음) |
| 감사 | 성공 `auth.sign_in`(method email_code) · 실패 `signInFail(reason login_code_bad|locked)` — 있는 계정만 |
| 메일 문구 | **제목에 코드 없음**(제목은 email_logs·경고 로그에 남는다) · 본문에 코드 · 10분 · «PlanQ 직원은 이 코드를 묻지 않습니다» · «요청하지 않았으면 무시 — 코드 없이는 아무도 로그인 못 함» · 요청 시각 |
| 개발 시험 | 운영 아님 + SMTP 없음일 때만 콘솔에 코드(기존 이메일 변경 코드와 같은 규칙) |

## 3. 저장 — 새 표 `login_codes`
`id · user_id(FK) · challenge_hash CHAR(64) UNIQUE · code_hmac CHAR(64) · attempts TINYINT · expires_at · consumed_at NULL · consumed_reason ENUM('used','superseded','locked') NULL · ip VARCHAR(64) · created_at`
- 인덱스 (user_id, consumed_at). 7일 지난 행 정리는 기존 일일 정리 cron 에 한 줄(없으면 request 때 그 사람 옛 행 삭제로 충분).
- 운영 스키마: `scripts/migrate-login-codes.js` 멱등(CREATE TABLE IF NOT EXISTS) — 코드 배포 전.

## 4. 파일
- 서버: `services/loginCode.js`(만들기·확인 — 판정 한 곳) · `routes/auth_login_code.js`(두 라우트, `/api/auth` 에 마운트 — auth.js 는 god-file 이라 늘리지 않음) · `middleware/security.js` 한도 · `services/loginCodeMail.js`(ko/en 메일, emailService 의 껍데기 재사용) · 모델 `models/LoginCode.js`.
- 화면: `pages/Login/LoginPage.tsx` 에 모드 전환 링크 · `pages/Login/EmailCodeLogin.tsx`(이메일 → 코드 두 단계, `autocomplete="one-time-code"` · `inputMode="numeric"` · 60초 재발송) · `AuthContext.loginWithCode` · i18n auth ko/en.
- 앱(Capacitor·Electron)도 같은 화면 — 링크가 아니므로 딥링크 작업 없음.

## 5. 하지 않는 것
- 비밀번호 없애기 · 링크 방식 · 코드로 가입(가입은 종전 문) · 새 기기 알림 메일(별도 판단 — 아래 질문).

## 6. Fable 에 묻는 것
1. 위 조건으로 되돌리기 어려운 구멍이 있나(열거·대입·재사용·경합·계정 상태).
2. «새 기기 로그인 알림 메일» 을 이번에 넣어야 하나 — 코드 메일 자체가 요청 신호이고, 메일함이 털렸으면 알림도 공격자가 지운다.
3. 메일 인증 안 된 계정의 코드 로그인 성공 시 `email_verified_at` 채우기 — 맞나.

## 7. Fable 판정 기록
- 설계 FIX 6건(2026-12-16) — 반영: 오답 원자 세기 · 사람당 24h 10회 쉼 · 실패 한 가지 답 + 요청은 응답 뒤 · 인증 전 계정 증명 시 세션·비번·API 토큰·AI 앱 연결 끊기 + 안내 메일 · 비번 재설정/이메일 변경 때 코드 폐기 + 주소 대조 · 운영 앞단 nginx 직접(응답 헤더, CDN 없음).
- 완료 검증 1차 FAIL(2026-12-16) — 차단 3건 반영: ① 메일 제목에서 코드 제거 ② 계정 단위 시간당 5회(DB) ③ 요청·확인을 사람 행 잠금으로 직렬화. 실측(전 → 후): 변형 8개 메일 8 → 5 · 동시 요청 살아 있는 코드 3 → 1 · 동시 오답 합계 15 → 10.
- 남은 비차단: 확인 응답 시간 차(있는 열쇠 ≈12.7ms · 없는 열쇠 ≈6.8ms — 약한 오라클, 열쇠를 받으려면 그 주소로 요청해야 함) · 운영 nginx 설정 파일 자체는 못 봄 · **운영 미인증 활성 계정 수**(dev 867 중 600) — 그 사람들이 코드로 처음 로그인하면 비밀번호가 무효가 된다(안내 메일로 알림).
