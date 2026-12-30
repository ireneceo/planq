---
paths:
  - "dev-frontend/src/pages/Welcome/**"
  - "dev-frontend/src/pages/Invite/**"
  - "dev-frontend/src/components/Common/StuckHelp.tsx"
  - "dev-frontend/src/services/onboardingEvents.ts"
  - "dev-backend/routes/stuck.js"
  - "dev-backend/services/onboardingEvents.js"
  - "dev-backend/services/workspaceCreate.js"
  - "dev-backend/services/firstRequest.js"
  - "dev-backend/services/task{Paste,Source,PendingAssign}.js"
  - "dev-backend/routes/{first_request,task_source,task_delegate}.js"
  - "dev-backend/services/invites.js"
  - "dev-frontend/src/utils/{firstGate,setupGate}.ts"
  - "dev-frontend/src/components/QTask/{DelegateByEmail,DelegateRow,ReceivedSource}.tsx"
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

## 첫날 3단계 `/first` (B · 2026-12-30)
- 저절로 뜨는 것은 **새로 만든 워크스페이스의 대표뿐**(`businesses.first_request='pending'` · 판정 `utils/firstGate` 한 곳). 옛 워크스페이스는 NULL — NULL 을 채우지 않는다. 이 값이 있으면 `/setup` 은 저절로 안 뜨고 대시보드 줄로만 연다.
- 문구는 Irene 확정 원본(`first.json`) — 고치지 않는다. 카카오톡과 연결된 것처럼 쓰지 않는다(붙여 넣기).
- 붙여 넣기는 `ai-create` 의 `mode:'paste'`(`services/taskPaste`) — **부탁 하나 = 할 일 하나**, 원문은 입력의 부분 글자만, 고객사 번호는 서버가 맞춘다. AI 가 안 되면 첫 줄이 제목이 된다(막지 않는다).
- **받은 원문**(`task_sources`)은 고객의 말이다 — 읽는 문은 직원의 업무 상세 하나(`services/taskSource`). 목록·방송·고객·게스트·공개 링크·AI 도구에 싣지 않는다. 회귀 `--suite firstrequest`(대조군 `FR_CONTROL=1`).

## 맡기기 = 초대 (C · 2026-12-30)
- `POST /api/tasks/:id/delegate` 하나가 가른다: 이미 멤버 → 배정 · 이미 초대됨 → 대기만(메일 없음) · 새 주소 → 초대 메일 + 대기(**대표만** — 멤버 초대 문과 같은 사람). 화면은 `DelegateByEmail` 한 벌, 새 주소면 받는 주소를 적어 확인받는다.
- 초대 행의 `user_id` 를 미리 채우지 않는다. 대기는 `task_pending_assigns`, 수락 뒤 `taskPendingAssign.settle` 이 맡긴 사람 이름의 **요청**으로 넘긴다. 초대 행을 지우는 수락 갈래가 있어 대기는 **지우기 전에 읽는다**.
- **수락 전 사람에게는 건수와 가장 이른 마감만** — 초대 메일·`/api/invites/:token` 에 할 일 제목·설명·원문·고객사 이름 금지.
- 사람이 담당을 다시 정하거나 초대를 취소하면 대기는 끝난다(`afterAssigneeChange`·멤버 제거). 회귀 `--suite handoff`(대조군 `HO_CONTROL=1`).
