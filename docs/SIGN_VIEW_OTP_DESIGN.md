# 서명·확인 링크 — 본문도 이메일 인증번호 뒤에 (2026-12-10)

> Irene: *"기밀 보안이 좀 더 중요한데 … 고객에게는 이메일로만 확인하게 … 이메일로만 인증을 통해 보게 하거나 하는 거 가능해? 아무튼 더 기밀하게 보안하는 방법, 고객이 안심할 수 있는 루트(중요한 경우)"*
> 정찰 계획 `.claude/plans/qmxht2mdm.md` 일 A (+ 일 B 의 대부분을 같은 틀로).

## 문제
`GET /api/sign/:token` 이 인증번호 확인 **전에** 동결 본문·서명본·별첨 목록을 준다. 별첨 `/attachments/:fileId`·연결 문서 `/linked/:postId`·완료 PDF `/pdf` 도 토큰만 본다.
링크(=메일)가 전달·유출되면 제3자가 본문을 본다. 인증번호는 «서명·거절» 할 때만 요구된다.
또 `otp_verified_at` 은 한 번 찍히면 영구라, «이 행이 인증됐나» 로 열람을 판정하면 인증 뒤 링크를 받은 다른 사람도 본다.

## 설계 (처음 안 — ★ 아래 «Fable 설계 판정 FIX 반영» 절이 정본이다. 이 절의 `?vk=`·12시간·잠금 응답 제목·«브라우저에 묶인 열쇠» 는 폐기)
1. **칸** `signature_requests.view_otp BOOLEAN NOT NULL DEFAULT false` — 마이그레이션 `scripts/migrate-signature-view-otp.js`(멱등, 배포 슬롯 PM2 reload 앞). 옛 행 false = 지금과 같다.
2. **켜는 곳** — 서명·확인 요청 만들 때(`POST /api/posts/:id/signatures`):
   - 문서 `security_level` 이 `internal`·`confidential` 이면 **서버가 강제로 true**(요청 값 무시 — 끌 수 없다).
   - 일반 등급은 요청 본문 `view_otp: true` 일 때(화면 체크 «본문도 인증번호 뒤에 보기»). 재발송(기존 행 갱신)은 OR — 한 번 켠 것을 재발송으로 끄지 않는다.
   - 보내는 쪽(party us) 행은 앱 안 로그인으로 서명하므로 false.
3. **열람 열쇠(view key)** — 브라우저에 묶인 짧은 열쇠. `services/signViewKey.js` 한 파일:
   - `issue(sr)` = `<만료ms>.<HMAC-SHA256(서버 비밀, "sv1:<id>:<token>:<만료ms>")>` · 유효 12시간 · 비밀은 `JWT_SECRET` 파생(새 env 없음).
   - `allows(sr, req)` = `!sr.view_otp` 이거나 헤더 `X-Sign-View` 또는 쿼리 `?vk=` 가 유효(만료 전·HMAC 일치, timingSafeEqual).
   - 행 상태가 닫히면(취소·대체·만료) 기존 410 판정이 먼저라 열쇠가 있어도 안 열린다.
4. **판정 한 함수를 모든 공개 하위 경로에** — `GET /sign/:token`(잠금 모양 응답) · `/attachments/:fileId` · `/linked/:postId` · `/pdf` · `POST /confirm`·`/comment`(확인 요청) · 서명·거절(`/sign`·`/reject`)은 지금처럼 `otp_verified_at`(같은 인증으로 열쇠가 나오므로 추가 판정 불필요하지만 넣는다 — 열쇠 없이 서명 금지).
   - 잠금 응답(`GET`): `{ view_locked: true, kind, status, expires_at, signer_email_masked, entity:{ title } , sender }` — 본문·서명본·별첨·연결 문서·청구 조건·서명 이미지·`image_ctx`·원본 이메일 없음. 처음 연 시각(viewed)은 **인증 통과 뒤** 찍는다(잠금 화면만 본 것은 열람이 아니다).
   - `<a href>` 경로(별첨·PDF)는 헤더를 못 실으므로 화면이 `?vk=` 를 붙인다(공유 링크 `?dl=` 와 같은 방식).
5. **인증번호 길** — `POST /sign/:token/otp`·`/verify` 를 `view_otp` 행이면 확인(confirm) 종류에도 연다.
   - 열린 상태(sent·viewed): 지금과 같이 `otp_verified_at` 찍고 + `view_key` 반환.
   - 끝난 상태(signed·rejected·confirmed·commented): **다시 보기 전용** — 인증번호를 받아 맞으면 `view_key` 만 반환, `otp_verified_at`·상태는 안 바꾼다(R1 «닫힌 토큰이 인증으로 되살아나지 않게» 유지 — 서명·거절 라우트는 열린 상태만 받는다).
   - 잠금·시도 횟수·발송 한도는 지금 것 그대로(5회 → 60분 잠금, 발송 레이트리밋).
6. **열람 기록** — 인증으로 열쇠를 받을 때마다 `attachments_viewed` 와 같은 JSON 칸 대신 감사 로그 `signature.view_unlocked`(id·IP·시각). 보낸 쪽 화면의 «열람함(viewed_at)» 은 인증 뒤 처음 시각.
7. **화면**
   - 서명 요청 창(PostSignatureModal) 마지막 단계에 체크 «받는 사람이 이메일 인증번호를 넣어야 본문을 볼 수 있게» — 내부·기밀 문서는 켜진 채 잠김 + 이유 한 줄.
   - 공개 서명 화면(PublicSignPage): `view_locked` 면 본문 대신 잠금 카드(제목·보낸 곳·가린 이메일·«인증번호 받기» → 6칸 입력) — 새 컴포넌트 `SignViewGate.tsx`(기존 791줄 파일을 키우지 않는다). 받은 열쇠는 `sessionStorage['sign-vk:<token>']` (탭을 닫으면 사라짐) → 모든 fetch 에 헤더, href 에 `?vk=`. 열쇠 만료·무효(서버가 다시 잠금 응답)면 잠금 카드로.
   - 서명 단계: 열린 상태에서 잠금을 푼 인증이 곧 서명 인증(otp_verified_at) — 다시 묻지 않는다.
8. **바뀌지 않는 것** — 기밀 등급의 «공유 링크·메일 공유·드라이브 백업 막힘»(12-01) 그대로. 서명·확인 링크는 원래 기밀에도 열려 있었고(경고만) 이번에 **인증 없이는 본문이 안 보이게 좁힌다**. 새 무인증 경로 없음(기존 경로에 판정 추가뿐).

## 검사
- 실호출: view_otp 행 — GET 에 content_json·signed_html·attachments·image_ctx·signer_email 원문 없음 / 별첨·연결·PDF·confirm 이 열쇠 없이 403 `view_locked` / otp→verify → view_key → 같은 GET 에 본문 / 위조·만료 열쇠 403 / 다른 행의 열쇠로 안 열림 / signed 상태에서 다시 보기 인증 → 열쇠만, otp_verified_at 불변.
- 대조: view_otp=false 행은 지금 응답과 같은 칸(본문 있음).
- 내부·기밀 문서에 `view_otp:false` 로 보내도 저장값 true.
- 회귀 `--suite signature` · `--suite sigfloor` · health-check secrets · guard-invariants · build.

## Fable 설계 판정 FIX 반영 (2026-12-10 · F1~F9) — 구현은 이 절이 정본
- **F3 잠금 대상** = `signViewKey.requiresViewOtp(sr)` = 행 칸 `view_otp` **또는 문서의 지금 보안등급이 일반 밖**. 보낸 뒤 기밀로 올려도 옛 링크가 잠긴다. 모든 경로가 이 함수 + `gate()` 만 부른다(칸을 직접 읽지 않는다).
- **F5 열쇠** = 소지자 열쇠(브라우저에 묶이지 않는다). HMAC 입력 `id:token:signer_email:otp_sent_at:exp` · 비밀 `sha256(JWT_SECRET:planq-signview-v1:<용도>)` · **2시간**. 번호를 다시 받으면(otp_sent_at 바뀜) 옛 열쇠는 죽는다. 쓴 번호는 확인 즉시 지운다.
- **F4** 열쇠는 헤더 `X-Sign-View` 로만(주소 `?vk=` 안 받음). `<a href>`(별첨·PDF)는 `POST /sign/:token/dl-key {what:'att:<id>'|'pdf'}` → 5분·그 용도 전용 표 `?dl=`. 새 무인증 문이지만 열쇠가 있어야 답한다.
- **F2 우리 쪽(us) 행** — 같이 잠그고 통과 = 로그인한 본인(`signer_user_id`). 공개 GET·하위 경로에 `optionalAuth`. us 행은 인증번호 길 없음(400).
- **F1 본문 이미지** — `image_ctx` 는 풀린 응답에서만, ctx 안에 열람 열쇠를 싣고 `imageCtx.resolveDoc` 이 같은 `validView` 로 다시 본다(열쇠가 끝나면 이미지도 끝). 캐시 키에 열쇠 지문.
- **F6 상태** — 인증번호를 받는 상태: 서명 요청 sent·viewed(지금과 같음) + 잠금 행만 확인 요청 열린 상태 + 끝난 상태(signed·rejected·confirmed·commented)의 «다시 보기»(열쇠만, `otp_verified_at`·상태 불변). canceled·superseded·expired·pending 거절. `/sign`·`/reject`·`/confirm`·`/comment` = 열린 상태 ∧ (서명·거절은 otp_verified_at) ∧ 잠금 대상이면 열쇠.
- **F7** 잠긴 응답과 링크 미리보기(OG)에 문서 제목 없음 — «보안 문서» + 보낸 곳만.
- **F9 열람 기록** — `signature_requests.view_unlocks` JSON(최근 50건 · 시각·IP·방법) + 감사 `signature.view_unlocked`. 보낸 쪽 진행표 «보안 링크 · 인증 열람 N회»(IP 는 화면에 안 실음).
- **워터마크** — 잠금 대상 문서를 연 뒤 본문 위에 받는 사람 이메일·열람 시각을 옅게(캡처 억제 · 막지는 못함).
- 인증번호 문은 `routes/signature_otp.js` 로 옮겼다(signatures.js god-file).
- 남는 것(이번 범위 밖): 일반 행은 여전히 «한 번 인증된 행을 링크 소지자가 서명» 가능(옛 성질 · 기록만) · 받은 서명 목록의 PDF 받기는 잠금 행이면 공개 화면을 거쳐야 한다 · 내려받기 막기 선택 칸은 Irene 결정 뒤.

## Fable 완료 검증 PASS (2026-12-10) — 비차단 지적(다음 할 일)
1. 받은 서명 목록 PDF 받기: 잠금 행이면 403 — «링크에서 열기» 로 바꾸거나(화면) 로그인 이메일 = signer_email 통과(통과 조건 변경 → 설계 판정).
2. us 행 로그인 열람이 view_unlocks 에 안 남는다(how:'login').
3. 진행표 «보안 링크» 표시가 칸만 본다 — 보낸 뒤 등급을 올려 잠긴 행은 표시 없음.
4. optionalAuth 에 decoded.kind 거절이 없다(authenticateToken 과 맞추기 — 인증 미들웨어라 Fable 대상).
5. 끝난 행 «다시 보기» 인증은 만료 없음(시간당 5회 추측·시도마다 메일) · 같은 초 재발급 시 옛 열쇠 생존 — 미미, 수용.
