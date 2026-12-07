# 결재자(최종 승인자) 지정 — 설계 (2026-12-07)

> Irene: «관리자가 여러명이여도 휴가나 다른거 뭐 있나? 그런 거 승인을 할 컨펌자는 정해져 있어야 할 수도 있잖아. 안그래? 관리자가 1명이다라는 전제를 빼면 문제가 되거나 지정해 줘야 하는 부분들 없나 체크해줘. 있으면 보완하고 설정에서 최종승인자나 컨펌자 추가하게 해주고.»
> 점검: 방 35c1fa0b(`.claude/plans/q-approvers.md`) · 설계 판정: Fable DESIGN-READY(변경 반영) · 구현 [Opus]

## 1. 문제 (관리자가 여럿일 때)
| 흐름 | 전 | 후 |
|---|---|---|
| 휴가 · 근태 본인 수정 · 참여 신청 | 대표·관리자 **전원**에게 알림, **아무나** 결정 | 종류별 결재자 지정 가능 — 지정자만 알림·결정 |
| 관리자끼리 서로 승인 | 막을 수 없음 | 지정하면 지정 밖 관리자 403 `not_designated_approver` |
| 알림 수 | 관리자 수만큼(종·메일·푸시) | 지정자 수만큼 |
| 관리자의 «확인 필요»·메뉴 배지 | **403 으로 아예 못 받음**(`dashboard /todo` 술어가 role member 만 봄) | 고침 |
| 관리자의 달력 업무 표시(`/tasks/by-business`)·문서 읽기(`docs.js assertReadAccess`)·Cue 재실행 | 403(같은 구멍) | 고침 |

범위 밖(이미 건별 지정이 있음): 잠긴 파일 열람 요청(`approver_id`) · 업무 컨펌(업무별 컨펌자). 급여·청구는 결재 흐름이 아니라 재무 권한.

## 2. 규칙 — 판정은 `services/approvers.js` 한 곳
- 종류 `leave` · `attendance_fix`(켬 모드 승인·반려 + 끔 모드 «확인함») · `join`.
- 행 0개 = **지금 그대로**(대표·관리자 누구나, 알림 전원 − 신청자).
- 유효 결재자 = 지정 ∩ 지금 활성 owner/admin. 나가거나 member 로 내려간 사람은 읽을 때 빠진다(행은 남음, 화면에 «관리자 아님»).
- ★ 행은 있는데 유효 0명 = **대표만**(닫힌 쪽 — 권한이 말없이 넓어지지 않게). 설정 카드가 경고.
- 결정 = 유효 결재자 + 대표(지정 무관, 늘) + 플랫폼 관리자. 알림·확인 필요 = 유효 결재자만(지정 안 된 대표는 알림 없음, 목록에서 결정 가능).
- 본인 건: 관리자는 자기 것 못 정함(지정자라도). 대표 자가결정은 그대로. 알림 순서 ① 유효 결재자 − 신청자 ② 비면 대표(신청자가 대표가 아닐 때) ③ 아니면 없음.
- 남의 승인된 휴가 취소 = 결정을 뒤집는 일 → 같은 술어. 본인 취소는 옛 그대로.
- 지정 바꾸면 대기 건도 즉시 새 규칙, 재알림 없음.
- 지정 대상은 owner/admin 만(member·팀장 허용은 전원 휴가·근태 열람·멤버십 부여까지 열려 권한 축이 새로 생김). 팀장 1차 → 최종 두 단계는 **다음 단계 후보**(휴가 상태 전이에 새 상태가 필요 — 별도 설계).

## 3. 저장·API·화면
- 표 `approval_approvers`(business_id, kind VARCHAR 화이트리스트, user_id, created_by, created_at · UNIQUE(business_id,kind,user_id)) · 모델 `ApprovalApprover` · 멱등 `scripts/migrate-approval-approvers.js`(배포 슬롯, reload 전).
- `GET /api/businesses/:id/approvers`(대표·관리자, `can_edit` = 대표·플랫폼 관리자) · `PUT /api/businesses/:id/approvers/:kind {user_ids:[]}`(대표·플랫폼 관리자 — 모두 활성 owner/admin 아니면 400, 감사 `approval.approvers_update` old/new, 소켓 `approvers:updated` 신호만). 라우트 `routes/approvers.js`(businesses.js 앞, 꼬리 경로만).
- 목록 응답 `can_decide` — 휴가 `scope=all` 줄마다 · 근태 수정 `scope=all` 줄마다 · 참여 신청 목록 전체 하나. 화면은 false 면 버튼 대신 «지정된 결재자가 …»(눌러서 403 나는 버튼 금지).
- 설정 › 권한 탭 «결재자 (최종 승인자)» 카드 3줄(`components/Permissions/ApproversSection`) — 줄마다 관리자 여러 명 고르기, 비우면 «대표·관리자 누구나», 자동저장.

## 4. 갈아 끼운 곳
`leaveTransition.notifyManagers` · `routes/leave.js decisionHandler·cancel·GET requests` · `routes/dashboard.js collectLeaveApprovals`(→ attendanceCount 도 같은 집합) · `attendanceFix.submit 알림·confirm·loadForDecision` · `routes/attendance_fix.js GET fix-requests` · `joinRequests.createOrReapply 알림·approve·reject(assertCanDecide)` · `routes/join_admin.js GET`.
그대로 둔 것: `emitFix` 소켓 대상(관리자 전원 — 목록은 다 보이므로) · 설정 › 근태 «대기 n건» 숫자(정보용, 배지 아님) · 참여 승인 때 admin 이 admin 권한으로 들일 수 있는 것(기존 동작 — 보고에 한 줄) · 휴가 라우트가 비멤버 플랫폼 관리자를 403 으로 막는 것(`requireMember` 가 `req.user.role` 을 읽음 — 옛 동작).

## 5. 회귀
`node dev-backend/scripts/check-approvers.js`(dev 전용 · 실 HTTP 56항목): 대조군(지정 없음 = 옛 동작) · 지정 밖 관리자 403 · 알림 대상 정확히 · 대시보드 확인 필요 · 대표 덮어쓰기 · 자가 규칙 · 강등 → 닫힘 → 재승격 · 대기 중 변경 재알림 0 · 취소 · 근태 confirm/reject/목록 · 참여 목록/승인/거절 · PUT 검증(관리자·멤버 403, 멤버·남 워크스페이스·잘못된 kind 400, 감사 1행) · 다른 워크스페이스 행 불변.
