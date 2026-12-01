# 상황판 → PlanQ 받은편지함 1단계 — «서버 AI» 계정 + 좁은 연결 열쇠 (설계 초안 · 2026-12-01)

> 출처: 서버 방 12dd88f4 · Irene 2026-12-01 «권고대로» · 상위 설계 `~/dev-server/PLANQ_LINK_PLAN.md`(Fable 판정 포함).
> 상황판은 질문·직접 할 일 카드를 PlanQ «요청» 업무로 올리고(`create_task as_request`), 끝나면 닫는다(`cancel_task`). 한 방향.
> 상황판 코드는 이미 있다(`~/dev-server/board/planq-link.js`, 기본 꺼짐). 상황판이 쓰는 모양: `secrets/planq.json {access_token, refresh_token?, token_url?, client_id?, expires_at?}`.

## 0. 조사한 사실 (코드)
- 외부 AI 연결 = `agent_grants`(사람 × 워크스페이스 × scopes) · OAuth 동의 화면으로만 생김 · `grants.canConnect` 가 **is_ai 를 거절**(동의·매 호출).
- `principalFromAccess` 가 매 호출 grant·멤버십을 다시 읽음 · refresh 는 `/agent/token`(SDK tokenHandler → `provider.exchangeRefreshToken`, client_id 로 클라이언트 조회 — 공개 클라이언트 `none` 가능).
- 도구 메뉴 판정 `services/agent/menu.assertMenu` — `getMemberMenuLevels` 가 role `ai` 에 `menus:{}` → **쓰기는 `menu_read_only` 로 막힘**.
- `create_task as_request` → `task_actions.createTask`: `isRequest` 면 `request_by_user_id = 만든 사람` + **만든 사람을 자동 컨펌자**로. 컨펌자가 있으면 담당자가 «완료» 를 못 누름(`completionBlockedByReview`).
- `cancel_task` 권한 = `canChangeStatus` (담당자 ∨ 의뢰자(isRequester) ∨ 볼 수 있는 owner/admin). 취소하면 `notifyCanceled`(담당자·의뢰자·컨펌자, 나 제외).
- role `ai` 는 좌석·멤버 목록·담당 후보·알림 대상·멤버 언급에서 이미 빠진다(66곳 `role != 'ai'`). Cue 는 `businesses.cue_user_id` 로 따로 식별.
- `tasks.created_via` = 표시 전용 STRING(20) ('cue'·'agent'). 화면은 상세 드로어 한 곳이 라벨을 붙임.

## 1. 계정 — 워크스페이스마다 «서버 AI» 하나 (Cue 와 다른 계정)
- `users`: `is_ai=1`, name «서버 AI», email `server-ai+<bid>@system.planq.kr`, 무작위 비밀번호 해시(로그인 불가 — 기존 is_ai 차단 그대로), avatar Cue 와 다른 기본 아이콘.
- `business_members`: role `ai`. 좌석·명단 제외 규칙은 그대로 적용.
- 식별: 새 컬럼 없이 **이 계정에 걸린 service grant 가 있다**는 것으로만. 만드는 곳 = 주인이 처음 열쇠를 발급할 때 (`services/serviceAgent.ensureServiceUser` 한 곳, 있으면 재사용 — 조회 키 email).
- Cue 계정(`cue_user_id`)으로는 절대 열쇠를 만들지 않는다(판정 함수에서 거절).

## 2. 열쇠 = `agent_grants` 한 행 (provider `service`) — 새 표 없음
- 행: `user_id = 서버 AI`, `business_id`, `client_id = 'planq-service'`, `provider = 'service'`, `scopes = ['tasks:read','tasks:write']`, extra_business_ids NULL, activated_at now.
- `agent_clients` 에 `client_id='planq-service'` 고정 행 하나(redirect_uris **빈 배열**, auth method `none`) — /agent/authorize 는 redirect 가 목록에 없으면 실패하므로 동의 흐름에 못 쓴다. /agent/token refresh 에만 쓰인다.
- 발급 응답(한 번만 보임): `{ access_token, refresh_token, token_url: <APP>/agent/token, client_id: 'planq-service', expires_at, mcp_url: <APP>/agent/mcp, workspace_id, service_user_id }` — 상황판 secrets/planq.json 모양 그대로.
- refresh 는 기존 회전·유예·재사용 감지 한 벌(`exchangeRefresh`) 그대로. TTL 그대로(접근 1시간 · refresh 90일 sliding — 상황판이 2분마다 쓰므로 안 끊긴다).
- 다시 발급 = 그 워크스페이스의 살아 있는 service grant 를 먼저 닫고(`revokeGrant 'user'`) 새로. 워크스페이스당 살아 있는 열쇠 1개.
- 회수 = `revokeGrant(grant,'user')` — 다음 호출부터 401.

## 3. 판정 — 사람 연결과 섞지 않는다
- `grants.canConnectService(userId, businessId)` 새 함수: user.is_ai ∧ active ∧ ≠ `cue_user_id` ∧ 워크스페이스 살아 있음 ∧ 멤버 role `ai`(removed_at NULL).
- `principalFromAccess`·`exchangeRefreshToken`: grant.provider === 'service' 면 `canConnectService`, 아니면 기존 `canConnect`(사람 연결 판정 불변 — is_ai 계속 거절).
- principal 에 `service: true`, `role: 'ai'`.
- **도구 허용목록**: service principal 은 `create_task`·`cancel_task` 두 개만 (목록에도 이 둘만 내보냄 · 그 밖 이름 호출은 NOT_FOUND). execute.runTool 첫 줄에서 판정 + buildAgentServer 가 등록할 때 거름.
- `create_task` 는 service 일 때 인자를 더 좁힌다: `file_ids`·`watcher_user_ids`·`reviewer_user_ids`·`source`(메일/채팅 출처)·`tag_names`·`output_names` 거절(제목·설명·담당자·as_request·project_id·due_date·idempotency_key 만).
- `assertMenu`: `lv.role === 'ai' ∧ p.service ∧ menu === 'qtask'` 일 때만 write 통과. 그 밖 메뉴·Cue·사람 판정 불변.
- `workspace_id` 는 기본 워크스페이스와 같을 때만(extra 없음 → 기존 resolveWorkspace 가 거절).
- 프로젝트: 서버 AI 의 보이는 프로젝트(전체 공개 ∪ 참여) 그대로 — 주인이 원하면 그 프로젝트에 서버 AI 를 멤버로 넣거나 «전체 공개». 넓히지 않는다.

## 4. 요청 업무의 모양 (service 만)
- `as_request:true` + 담당 ≠ 서버 AI → 요청(request_by = 서버 AI · 확인필요 ① · 담당자 알림·푸시 그대로).
- **자동 컨펌자 넣지 않음**(`autoReviewer:false`) — 서버 AI 는 컨펌을 할 수 없어 담당자가 PlanQ 에서 «완료» 를 못 누르는 막다른 길이 된다. 담당자는 확인 → 완료 가능.
- `created_via = 'board'` (표시: ko «상황판» / en «Server board»). viaOf(p) 가 service 면 'board'.
- 담당자 = 워크스페이스 내부 멤버만(기존 assertAssignable).

## 5. 닫기
- `cancel_task` 는 기존 그대로(확인 2단계 · 의뢰자=서버 AI 라 canChangeStatus 통과). 이미 완료·취소면 CONFLICT `task_closed` → 상황판이 묶음만 풂.
- 취소 알림: 담당자(Irene)는 상황판에서 이미 답한 일이라 알림이 소음 — **service 의 취소는 알림을 보내지 않는다**(이력·실시간 방송은 그대로). ← Fable 판단 요청.

## 6. 발급·회수 화면 (주인만)
- 워크스페이스 설정 «AI 앱 연결» 칸 아래 «서버 연결 열쇠» (owner 만 보임 · admin 제외 — 열쇠 = 서버에 넘기는 권한).
- 상태: 없음 / 있음(발급일·마지막 사용·서버 AI 이름) · [발급] → 비밀번호 다시 입력 → 열쇠 JSON 한 번 보여 줌(복사 버튼, 창 닫으면 다시 못 봄) · [다시 발급] · [회수](ConfirmDialog).
- API: `GET/POST/DELETE /api/businesses/:id/service-key` — authenticateToken + owner(`owner_id === me`) + 비밀번호(POST) · 감사 `agent_grant.create`/`revoke` (기존 auditGrantPerWorkspace).
- 프로필 «연결된 AI 앱»(사람 연결 목록)에는 보이지 않는다(user_id 가 서버 AI).

## 7. 하지 않는 것
- 읽기 도구(search/get/list) 열지 않음 · 웹훅 없음 · PlanQ 글을 상황판으로 보내는 길 없음 · 삭제·청구·대화·메일·문서·파일 없음.
- 운영 `.env` 변경 없음(AGENT_ENABLED·WRITE 이미 켜짐). 운영 스키마 변경 없음(컬럼 0 · provider STRING · agent_clients 고정 행은 발급 때 findOrCreate).

## 8. 검증 계획
- dev 실HTTP: 주인 발급 → MCP tools/list = 2개 → create_task(as_request, 담당 Irene 시험 주인) → 담당자 확인필요 ①에 뜸(대시보드 API) · 컨펌자 0 · created_via board → cancel 미리보기→토큰→취소 · 알림 0 → refresh 회전 → 회수 뒤 401.
- 음성: 사람 연결 동의 화면에 서버 AI 안 보임 · Cue 계정으로 service 판정 거절 · 다른 도구(search_tasks·get_task·update_task) NOT_FOUND · admin·member 발급 403 · 다른 워크스페이스 workspace_id 거절 · 명단·좌석 수 불변 · 서버 AI 로 /api/auth/login 거절.
- 가드 agentsurface · health-check · build.

---

## Fable 설계 판정 (2026-12-01 · DESIGN-FIX → 반영, 재판정 불필요) — 구현에 반영한 것
초안 0절의 세 가지 사실 오류를 바로잡았다: 서버 AI 는 업무 읽기 권한이 없다(canAccessTask) · 메뉴 문이 둘(agent/menu + _subject.assertMenuWrite) · role ai 는 담당 후보에서 빠지지 않는다(assertAssignable 이 isAi 통과).

| FIX | 구현 |
|---|---|
| 1 업무 읽기·응답 | `services/agent/tools/board.js` — `Task.findOne({id, business_id, created_by: 서버 AI, created_via:'board'})` 로만 찾음. 응답 화이트리스트(create `{task:{task_id,status},created,is_request}` · 미리보기 `{task:{task_id},before,after}` · cancel `{task:{task_id,status},canceled}`) — 제목·이름 없음 |
| 2 메뉴 문 | `service.serviceMenuOk` 한 함수를 `agent/menu.assertMenu`·`_subject.assertMenuWrite(…, actor)` 가 같이 씀. 근거 = 서버 열쇠 principal / `actor.channel.provider==='service'` ∧ 시스템 AI 멤버 ∧ menu qtask |
| 3 칸 허용목록·담당자 | `service.SERVICE_TOOL_ARGS` 허용목록(execute 에서 판정) · 담당자 필수 · `as_request:true` 필수 · 담당자 = isMemberOrAbove ∧ !isAi |
| 4 시스템 AI 술어 | `service.systemAiUserIds/isSystemAiMember`(role ai ∧ ≠ cue_user_id) — 멤버 목록 API·cue_tools 후보에서 뺌 · `assertAssignable` 거절(not_assignable) |
| 5 계정 식별 | `businesses.permissions.service_agent {user_id, issued_by, issued_at}` · 주소 조회로 입양 안 함 · 가입·주소 변경에서 `@system.planq.kr` 거절 |
| 6 계량 | 서버 열쇠는 `use_cue` 한도·사용 기록 밖(execute) — 분당 60회 제한은 그대로 |
| 7 감사 | 발급·회수 actor = 누른 대표 + issued_by · 도구 감사 `permission_basis:'service_key'` |
| 8 원자성 | 사업장 행 `FOR UPDATE` 안에서 닫기→만들기 · 응답 no-store |
| 9 비밀번호 | `loadOwnedBusiness` 재사용 · 구글·애플 전용은 `oauth_otp_required` · 발급 15분 10회 |
| 10 생애주기 | 삭제(대표 삭제·탈퇴 동반) = 서버 AI deleted + 열쇠 닫음(`closeOnWorkspaceDelete`) · 대표 이전 = `issued_by ≠ owner_id` 로 매 호출 닫힘 |
| 11 이중 잠금 | provider·client·extra 셋 다 맞아야 service · 어긋나면 invalid · 동의 라우트·코드 교환에서 서버 client 거절 · scope `tasks:write` 하나 · 가드 agentsurface 이름 대조 |
| 12 취소 알림 | `task_actions.cancel(…, { notify:false })` 명시 인자(서버 열쇠 핸들러만) |
| 13 표시·검증 | 상세 «상황판 요청»(ko)/«Board request»(en) · 아래 검증 |

## 열쇠 받는 법 (서버 방)
- 화면: 워크스페이스 설정 › 파일·외부 연동 › «서버 연결 열쇠 (상황판)» › [열쇠 발급] → 비밀번호 → JSON 복사(한 번만 보임). 대표만 보인다.
- dev 에서 API 로(시험 대표 계정): `POST /api/auth/login` → `POST /api/agent/service-key/6 {password}` 응답 data 가 `secrets/planq.json` 모양 그대로.
- 운영 메모: refresh 는 회전형 — 상황판이 새 refresh 를 저장하기 전에 죽어 5분 넘게 지나 옛 refresh 를 쓰면 «재사용 감지» 로 열쇠가 닫힌다 → 다시 발급.
