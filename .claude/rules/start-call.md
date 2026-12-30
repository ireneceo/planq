---
paths:
  - "dev-backend/services/startCall*.js"
  - "dev-backend/services/leadFunnel.js"
  - "dev-backend/services/funnelWeeklyCron.js"
  - "dev-backend/services/onboardingCall.js"
  - "dev-backend/routes/inquiries.js"
  - "dev-frontend/src/pages/Landing/StartCallPage.tsx"
  - "dev-frontend/src/components/Common/OnboardingCall*.tsx"
  - "dev-frontend/src/components/Common/StartCallParts.tsx"
  - "dev-frontend/src/hooks/useStartCall.ts"
  - "dev-frontend/src/pages/Admin/AdminStartCallPanel.tsx"
  - "dev-frontend/src/pages/Admin/LeadFunnelTab.tsx"
---

# 무료 시작 상담 — 시간 고르기·관리자 처리·깔때기 (2026-12-30 · 설계 `docs/START_CALL_DESIGN.md`)

- **정본은 문의 한 행**(`contact_inquiries.details`)이고 담당자 달력의 일정은 사본이다. 일정의 `booking_status` 는 비운다 — 값이 있으면 고객 예약 흐름(고객 행·영업 단계)이 돈다.
- **누구 시간인가** = 서버 `.env` `START_CALL_BUSINESS_ID`·`START_CALL_HOST_USER_ID`. 없거나 · 그 워크스페이스 예약 스위치가 꺼졌거나 · 구글 일정을 못 읽거나 · 하루 6건이 찼으면 희망 시간 방식(`mode:'request'`). 까닭은 관리자 문의함·깔때기 탭에 한 줄로 보인다.
- **«시간 잡았습니다» 는 응답에 `start_at` 이 있을 때만** 쓴다. 회의 링크·메일이 실패했으면 문구가 갈린다(`StartCallBooked`). 문구는 확정 원본이라 새로 짓지 않는다.
- 랜딩과 앱 대시보드는 같은 훅 `useStartCall` · 같은 칸. 보내기에는 `form_ms`(3초 이상)와 숨긴 칸 `pq_note2` 가 있어야 한다 — 빠지면 서버가 받은 척하고 버린다.
- 관리자 처리(완료·안 옴·취소·시간 변경·회의 링크)는 `PATCH /api/inquiries/admin/:id` `call_action` 하나. 신청자에게 메일이 나가는 셋(취소·시간 변경·회의 링크)은 **받는 주소를 적은 확인창**을 거친다.
- 시각 표기는 화면 `utils/startCallTime` · 메일 `startCallMail.whenOf` 짝(한국 시간, 오전·오후를 Intl 에 맡기지 않는다).
- **깔때기 숫자는 `services/leadFunnel` 한 곳** — 관리자 «유입 › 깔때기» 탭과 월요일 09:00(한국) 요약이 같이 쓴다. 정의·막힌 단계 규칙을 바꾸려면 Fable calc.
- 검사: `node dev-backend/scripts/check-start-call.js` · `check-lead-funnel.js` · `node scripts/e2e/run.js --suite startcall`.
