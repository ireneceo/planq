---
paths:
  - "dev-frontend/src/pages/Welcome/**"
  - "dev-frontend/src/pages/Invite/**"
  - "dev-frontend/src/components/Common/StuckHelp.tsx"
  - "dev-frontend/src/services/onboardingEvents.ts"
  - "dev-backend/routes/stuck.js"
  - "dev-backend/services/onboardingEvents.js"
  - "dev-backend/services/workspaceCreate.js"
---

# 첫날 — 가입 직후·막힘·기록 (2026-12-29 · D147)

설계 정본 `docs/FIRST_DAY_DESIGN.md`([Fable] READY) · 근거 `docs/CUSTOMER_STALL_2026-12-29.md`. 단계 A~E 중 어디까지 됐는지는 작업기록.
- **`/welcome` 순서**: 받은 초대가 있으면 초대가 맨 위, 없으면 만들기가 맨 위. 빈 «받은 초대가 없습니다» 카드를 다시 그리지 않는다. 참여 신청·코드·«다른 메일로 로그인» 은 한 줄로 접는다(회사 메일로 열린 곳·보낸 신청이 있으면 편 채).
- 만들기 카드에 늘 보이는 것은 상호·업종·체험 안내 문장·단추. **체험 문장은 단추 바로 위에 접지 않는다**(«모르는 새 만들어지면 안 된다»). 업종은 필수(App Store 3.1.1 판단) — 빼지 않는다.
- **앱에는 만들기·체험·요금 낱말과 «웹에서 만드세요»·«같이 해 주세요» 를 넣지 않는다**(로그인 전용).
- **«여기서 막히셨나요?»** 는 `StuckHelp` 한 벌 → `POST /api/stuck` → 문의 원장 `source='stuck:<화면>'` + 관리자 종·푸시(메일 없음). 화면을 늘리면 서버 `SCREENS` 에 먼저 더한다. 피드백 원장에 넣지 않는다.
- **기록** 은 `services/onboardingEvents` 사전에 있는 kind·meta 만. 자유 글·IP·기기 문자열 금지. 보관 1년, 계정·워크스페이스를 지우면 같이 지운다.
- **합류한 날(워크스페이스 시간대)에는 «출근하셨어요?» 를 묻지 않는다** — 첫 화면을 덮어 맡은 일이 안 보였다(`attendancePrompt.joinedToday`, 사무실 자동 출근은 그대로).
- 회귀 `node scripts/e2e/run.js --suite firstday`(대조군 `FD_CONTROL=1`).
