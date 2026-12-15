# 사용자 피드백 승인 체계 — «검토중 → 진행대기» (설계 · 2026-10-21 초안 [Opus] · 2026-10-22 Fable 판정 PASS 조건부 → 구현)

> Irene 원문: *"고객이나 멤버 요청이 무조건 반영되지 않고 플랫폼관리자로 지정된 멤버의 최종 승인에 따라 진행하게 해야 해.
> 검토중을 무조건 거쳐야 해. 플랫폼관리자 피드백이 아니면. 이거 어떻게 체계 잡을까? 진행대기 단계가 있어야 할 것 같아.
> 그래서 서버상황판에서 가져다 수정하지"*

## 1. 지금 (사실)

| 단계 | 값 | 누가 바꾸나 |
|---|---|---|
| 접수 | `pending` | 제출 시 |
| 검토 중 | `reviewing` | 관리자 화면 [저장] 아무 값 · `/개발완료` 회신 스크립트가 «고쳤지만 배포 전» 으로 씀 |
| 완료 / 보류 | `done` / `wontfix` | 관리자 화면 · 배포 스크립트 `close_feedback`(Feedback-Closes 트레일러, 답글 있는 것만) |

- **상황판이 일을 가져가는 문**: 정기 점검 «문의 가져오기»(`~/dev-server/board/server.js` SCHED_STEPS `inquiries`)가
  PlanQ `.claude/commands/개발시작.md` 1-B단계의 조회를 따른다 — `WHERE status IN ('pending','reviewing')`.
  → **들어온 모든 요청이 곧바로 개발 대기열에 들어간다.** 승인 단계가 없다.
- `reviewing` 은 두 뜻이 섞여 있다: ①관리자가 보는 중 ②개발이 고쳤고 배포를 기다리는 중(`/개발완료` 7-B).
- 상태 전이 판정이 없다 — 관리자 화면은 네 값 중 아무것으로나 바꾼다(PATCH `/api/feedback/:id/respond`).

## 2. 제안 — 상태 6개, 전이는 한 함수

| 단계(화면) | 값 | 뜻 | 상황판이 가져가나 |
|---|---|---|---|
| 접수 | `pending` | 새로 들어옴 | ✗ |
| 검토중 | `reviewing` | 플랫폼관리자가 보는 중(반드시 거친다) | ✗ |
| **진행대기** | **`queued`** (신규) | 플랫폼관리자가 **승인** — 개발해도 된다 | **✓ 이것만** |
| **반영중** | **`in_progress`** (신규) | 개발이 가져가 고치는 중 · 고쳤고 배포 대기 | ✗ (이미 가져감) |
| 완료 | `done` | 운영 반영 끝 | ✗ |
| 보류 | `wontfix` | 안 함 | ✗ |

전이 규칙(서버 `services/feedbackStatus.js` 한 곳 — 관리자 화면·회신 스크립트·배포 닫기가 같이 쓴다):

- `pending → reviewing` (플랫폼관리자) · `pending → wontfix|done`(답만 하고 닫기 — 문의 답변 등)
- `reviewing → queued` = **승인**. 플랫폼관리자만. `approved_by`·`approved_at` 기록 + 감사 로그.
  ★ `pending → queued` 는 **거절**(409 `review_required`) — «검토중을 무조건 거쳐야 해».
- `queued → in_progress` (개발이 가져갈 때 — `/개발완료` 회신 스크립트·상황판 문의 가져오기) · `queued → reviewing|wontfix`(승인 취소)
- `in_progress → done` (배포 닫기) · `in_progress → queued`(되돌림)
- `done|wontfix → reviewing` (다시 열기)
- **플랫폼관리자가 쓴 피드백**(제출자 `platform_role='platform_admin'`)은 제출 순간 `queued` + `approved_by = 본인`.
- 추가 문의(parent_id 자식)는 부모 스레드 상태를 따라 판단한다 — 자식 단독 승인 없음(부모가 `queued` 면 함께 처리).

## 3. 상황판 연결 — 고칠 곳은 PlanQ 안뿐

- `개발시작.md` 1-B 조회를 `status='queued'` 로(새 일) + `in_progress`(진행 중인 일 확인용, 대기열엔 안 넣음).
  `pending`·`reviewing` 은 **건수만** 보고에 적는다(«승인 기다림 N건 — 관리자 > 사용자 피드백»).
- `/개발완료` 7-B · `scripts/feedback-reply.js`: «고쳤지만 배포 전» = `in_progress`(옛 `reviewing`).
  승인 안 된 건(`pending`/`reviewing`)을 `in_progress`·`done` 으로 바꾸려 하면 거절.
- 배포 `close-deployed-feedback.js`: `in_progress`(+ 옛 호환 `queued`)만 `done` 으로. `pending`·`reviewing` 은 건너뛰고 «승인 전» 으로 보고.
- `~/dev-server` 는 손대지 않는다(조회문은 PlanQ 개발시작.md 가 정본).

## 4. 화면

- 관리자 > 사용자 피드백: 탭 6개(접수·검토중·진행대기·반영중·완료·보류). 상세 하단 버튼 = 지금 상태에서 갈 수 있는 것만
  (접수: [검토 시작] · 검토중: [승인 — 진행대기로] · [보류] …). 상태 셀렉트는 허용 전이만 보인다.
- 확인필요(관리자): `pending`·`reviewing` 만(지금과 같음 — 관리자가 처리할 것).
- 사용자 화면(개인 > 문의·피드백, 도움말 내역): 라벨 «진행 예정»(queued) · «반영 중»(in_progress). 알림 제목도 같은 라벨.

## 5. DB · 운영

- `feedback_items.status` ENUM **끝에** `queued`, `in_progress` append · 컬럼 `approved_by INT NULL`, `approved_at DATETIME NULL`.
  `scripts/migrate-feedback-approval.js`(멱등, 배포 슬롯 — 코드보다 먼저).
- 옛 행: 자동 백필 안 함(기본 읽기만, `--apply` 따로). 지금 `reviewing` 중 `/개발완료` 가 «다음 배포에 반영» 으로 단 것은
  `in_progress` 후보로 **목록만 출력** — 관리자가 화면에서 고른다(뜻이 섞인 값을 기계가 가르지 않는다).
  지금 `pending` 은 그대로 `pending`(새 규칙상 승인 전 — 상황판이 더는 가져가지 않는다).

## 6. 검증(구현 뒤)

1. 멤버 제출 → `pending` · 플랫폼관리자 제출 → `queued` + approved_by 본인
2. `pending → queued` 409 · `reviewing → queued` 200 + approved_* + 감사 · 멤버가 승인 PATCH 403
3. 회신 스크립트: `reviewing` 건을 `in_progress` 로 → 거절 / `queued` 건 → 통과
4. close-deployed: `reviewing` 건 트레일러 → 닫지 않음 / `in_progress` → done
5. 관리자 화면 6탭 3폭 · 버튼이 상태별로 다름 · 사용자 화면 라벨
6. 마이그레이션 두 번 돌려 멱등

## 7. 정할 것 (Fable)

- 상태 이름·개수(특히 `in_progress` 를 둘지 — 없으면 «가져간 것»과 «승인만 된 것»을 상황판이 못 가른다)
- 옛 `reviewing` 행 처리
- 문의(kind inquiry)도 승인 절차를 거치나(답만 하는 문의는 개발이 아님 → `pending/reviewing → done` 허용으로 충분한가)

## 8. Fable 판정 (2026-10-22 · PASS 조건부 — 구조 승인, 보정 반영해 구현)

1. 상태 6값·`in_progress` 이름 그대로. **«승인됨» 의 정본 = `approved_at IS NOT NULL`** — 승인을 거두는 전이(진행대기→검토중, 완료·보류→검토중)는 approved_* 를 비운다.
   `queued→in_progress` 는 회신 스크립트·관리자 화면만(상황판·1-B 는 읽기 전용). 상황판은 개발시작.md 1-B 절을 읽는다(확인 — projects.json `inquiries` = 절 제목).
2. 옛 reviewing 은 기계가 가르지 않는다. 배포 닫기에 시한부 호환: reviewing ∧ 답글 ∧ 승인 기록 없음 ∧ `responded_at < approval_since` → 옛 규칙대로 done.
   approval_since = 마이그레이션이 approved_at 칸 설명에 남긴 시각. 남은 수를 배포 닫기가 출력 — 0 이 되면 분기를 지운다.
3. 승인 게이트는 개발 착수(→queued/in_progress)만 막는다. 문의는 답하고 done. 추가 문의는 자기 상태로 queued/in_progress 불가(409 followup_follows_parent).
   플랫폼관리자 최상위 제출만 즉시 queued + 본인 승인.
4. 승인자 = platform_role 'platform_admin'. 별도 지정 칸 없음 — approved_by + 감사 `feedback.approve`.
5. 전이 판정 `services/feedbackStatus.js` 한 곳을 `respondToFeedback` 안에서 부른다 · ALLOWED_STATUS 한 export · ENUM 끝 append · 1-B 조회 `status='queued' AND approved_at IS NOT NULL AND parent_id IS NULL` · 라벨 ko/en.
   추가 검증 7~12(추가 문의 409·재열기 approved_* NULL·배포 닫기 양쪽·문의 답변 통과·확인필요 최상위·/mine 에 approved_* 없음).

## 9. 구현 메모 (2026-10-22 · [Opus])
- 서버: `services/feedbackStatus`(전이·처음 상태·배포 닫기 판정) · `feedbackRespond`(판정 + 감사 writeAudit) · `routes/feedback`(처음 상태·409 코드·`next_statuses` 응답·counts 6값·/mine approved_* 제외) · `adminTodo`(접수·검토중 최상위) ·
  `scripts/feedback-reply.js`(dry-run 도 같은 판정) · `scripts/close-deployed-feedback.js`(판정 함수 + 옛 규칙 남은 수) · `migrate-feedback-approval.js`(배포 슬롯).
- 화면: 관리자 6탭 · 상태 셀렉트 = 지금 + 서버가 준 next_statuses · 검토중이면 [승인 — 진행대기로] · 거절 이유 문구 · 단계 안내 한 줄. 사용자 화면 «진행 예정 / 반영 중».
- 같이 고친 것: 알림 링크(?id=)로 연 건이 늦게 온 «접수» 목록 응답에 덮여 상세가 안 열리던 경쟁(옛 응답 버림).
- 문서: 개발시작.md 1-B(상황판이 읽는 조회) · 개발완료.md 7-B(배포 전 = in_progress).

## 10. Fable 완료 검증 1차 FAIL → 고침 (2026-10-22)
- 차단: 배포는 sync-database(alter) 를 마이그레이션보다 먼저 돌린다 — 승인 체계 시작 시각을 approved_at **칸 설명**에 두었더니 sync 가 칸을 먼저 만들어
  설명이 비고, 마이그레이션 검증이 exit 1 로 배포를 멈출 뻔했다. 더해 sync alter 는 **이미 있는 칸의 설명도 매번 지운다**(시험 표 실측 — 칸 설명은 저장소가 될 수 없다).
  → 시각을 `platform_settings.feedback_approval_since`(모델 칸)로 옮기고, 마이그레이션은 «비어 있으면만» 적는다 — sync 와 순서가 바뀌어도 된다
  (실측: sync 먼저 → migrate exit 0·시각 기록 → 다음 sync 뒤에도 값 유지).
- 비차단 반영: 배포 닫기에 감사 행(`feedback.status`, via deploy_close[_legacy]) · 회신 스크립트 dry-run 도 실제 역할로 판정.
- 운영 안내: 옛 검토중 건의 답글을 배포 뒤 고치면 responded_at 이 새로워져 옛 규칙 대상에서 빠진다 — 그 건은 관리자 화면에서 승인(진행대기) 뒤 반영중으로 올려 닫는다.

## 11. 접수 즉시 AI 조사 (2026-10-29)
- 접수·검토중 건은 상황판이 **읽기 전용 정찰 방**으로 원인·고칠 방법만 조사해 `ai_triage*` 칸에 붙인다 — 승인 게이트(진행대기만 개발)는 그대로. 설계 `docs/FEEDBACK_AI_TRIAGE_DESIGN.md`.

## 12. AI 승인 — 상황판 «끝까지 자동» (2026-12-15 · 초안 [Opus] → Fable 설계 판정)

> Irene 2026-12-15: *"문의가 들어오면 일단 고객에게 답변, 안내로 끝나면 안내, 아니면 해결한다고 답변. 그 다음 진행. 예민한 이슈는 진행하면서 답변요청을 하는 거야. 그리고 완료하면 고객에게 답변. 완료처리."*
> 이어서: *"내가 검토하기에서 승인한 것만 진행하라고 했나봐. 그러지 말고 알아서 승인하고 위 요청대로 해줘."* — 10-22 «플랫폼관리자 승인 뒤에만 개발» 을 바꾼다.
> 상황판 설계 `~/dev-server/INQUIRY_AUTO_FLOW.md`(Fable DESIGN-READY). 처리 방이 문의 한 건을 읽고 가른 뒤 **예민하지 않으면** 스스로 승인하고 진행한다.

### 바뀌는 것
- 승인 주체: 플랫폼관리자(사람) **또는 AI(처리 방)**. 거절(보류 wontfix)은 여전히 Irene(플랫폼관리자)만 — AI 는 승인만 한다.
- «승인됨» 정본은 그대로 `approved_at IS NOT NULL` — 1-B 조회·회신 스크립트·배포 닫기는 손대지 않는다.

### 기록 — 사람으로 꾸미지 않는다
- `feedback_items.approved_via ENUM('admin','ai') NULL` · `approval_note VARCHAR(500) NULL` (끝에 추가 · `scripts/migrate-feedback-ai-approval.js` 멱등, 배포 슬롯 · 롤백은 코드만).
- AI 승인: `approved_by = NULL` · `approved_via='ai'` · `approval_note = «AI 승인 — 근거: <근거> · 방 <번호> · Irene 2026-12-15 지시»` · 감사 `feedback.approve` new_value `{status, via:'ai', room}`(user_id NULL).
- 사람 승인(관리자 화면·플랫폼관리자 본인 제출): `approved_via='admin'`. 옛 행은 NULL(= 사람, 화면은 «승인» 그대로).
- 승인을 거두는 전이(진행대기→검토중, 다시 열기)는 approved_* 와 함께 `approved_via`·`approval_note` 도 비운다.

### 전이 — `services/feedbackStatus.planTransition` 한 곳
- actor 에 `{ ai: true, note }` 를 더한다. `reviewing → queued` 는 `actor.isPlatformAdmin || (actor.ai && note)` 일 때만.
- `pending → queued` 는 AI 도 여전히 거절(review_required). AI 승인 동작은 `pending → reviewing → queued` 를 차례로 두 번 부른다(검토중을 거친 기록 + 감사 2행).
- AI 는 `wontfix` 로 못 간다(거절은 Irene) · 추가 문의(parent_id)는 승인 대상 아님(부모 스레드를 승인).
- 닫힌 건(done)에 고객 추가 문의가 와서 개발이 필요하면: `done → reviewing`(다시 열기) → `queued`. `wontfix`(사람의 거절)는 AI 가 다시 열지 않는다.

### 쓰는 문 — 관리자 [승인] 과 같은 함수
- `services/feedbackRespond.respondToFeedback(item, { status:'queued', aiApproval:{ note, room }, notifyUser:false })`.
  `notifyUser:false` — 고객은 처리 방의 «첫 답장»(상태 안 바꿈, feedback-reply.js)으로 이미 «해결하겠다» 를 받았다. 승인은 내부 단계라 알림을 또 보내지 않는다(관리자 화면 승인은 지금처럼 알림).
- 스크립트 `scripts/feedback-ai-approve.js <approvals.json> [--apply]` — 입력 `[{id, basis, room}]`. dry-run 기본(같은 판정 미리) · `--apply` · 멱등(이미 approved_at 이면 건너뜀) · DB 직접 쓰기 없음(서비스만).
  운영에서 도는 방식은 feedback-reply.js 와 같다(scp → ssh dry-run → --apply). **운영에 배포된 뒤부터만** — 배포 전 /tmp 복사 금지(시작 때 확인해 exit 2).

### 첫 답장 — 상태를 안 바꾸고 나간다
- `feedback-reply.js` 에 `status` 를 빼거나 `"keep"` 이면 지금 상태 그대로(답글만 + 알림). 지금도 `status` = 지금 상태면 전이 없이 답글만 간다(실측).

### 화면 — 관리자 > 사용자 피드백
- 상세 «승인» 줄: `<시각> · AI 승인` 칩 + 메모 한 줄(`approval_note`). 목록 행에 «AI 승인» 작은 칩. 보류·되돌리기 = 지금 버튼(진행대기 → 검토중 / 보류) 그대로.
- 보고자 응답(/mine)에는 approved_* 처럼 싣지 않는다.

### 손님 문의(landing)
- 회신 문 `services/inquiryReply.sendInquiryReply` 는 «관리자가 쓴 사람 회신» 으로 설계됐다(자동발송 헤더 뺌·관리자 id 기록). AI 발송 길을 새로 열지 않는다 — 처리 방은 초안만 두고 상황판에 no-path(주인이 관리자 > 문의에서 보냄).

### Fable 설계 판정 (2026-12-15) — DESIGN: FIX → 아래 반영해 구현 (재판정 없이 구현 가능)
- A 계정 내보내기(`routes/admin.js` data-export)는 지울 칸 열거식이라 새 두 칸이 샌다 → **화이트리스트** `services/feedbackFields`(MINE_FIELDS + 본인 첨부) — /mine 과 한 벌.
- B 메모는 스크립트가 조립(`AI 승인 — 근거: <basis> · 방 <room> · Irene 2026-12-15 지시`, 500자 안 · basis 10자 이상 · room 형식) — **첫 전이 전에** 다 잰다.
- C (차단) AI 행위자는 화이트리스트 — `pending→reviewing` · `reviewing→queued` · `done→reviewing` 만, 밖은 403 `ai_not_allowed` · wontfix 재열기 `human_rejected`. aiApproval 은 사람 행위자·답글과 같이 못 쓴다.
- D (차단) AI 경로는 `responded_by`·`responded_at`·`reply_seen_at` 을 건드리지 않는다(내부 단계가 «새 답변» 으로 보이면 안 됨).
- E 단계마다 다시 읽고 `WHERE id AND status=<판정 때 상태>` 조건부 쓰기 — 0행이면 `stale_status`(사람의 보류를 덮지 않음). 멱등 표: pending=2단계 · reviewing(미승인)=1단계 · queued/in_progress(승인됨)=건너뜀 · done=닫힌 뒤 추가 문의 있을 때 2단계 · wontfix=거절 · 추가 문의=거절 · 파일 안 중복=한 번. dry-run 은 사본에 1단계를 얹어 2단계를 판정.
- F 상태 변경과 감사 행을 한 트랜잭션(감사 실패 = 전이 없음) · 감사 `user_id` NULL · `new_value {via:'ai', room}`.
- G 고객 알림은 AI 의 **모든 단계**에서 끔 · H 전제조건 «스레드 마지막 글에 답글»(= /mine `awaiting_reply` 반대) — 없으면 `first_reply_required`.
- I `done→reviewing` 은 닫힌 뒤(부모 responded_at 뒤) 추가 문의가 있을 때만 — 없으면 `no_followup`.
- J (차단) `feedbackStatus.AI_APPROVAL = 1` + 칸 존재를 스크립트가 시작 때 확인 → 없으면 exit 2(배포 전). 7-B «배포 전이면 /tmp 복사» 관행은 이 스크립트에 금지.
- K (차단) `feedback-reply.js` 옆문 — 승인 전이(`→queued`)는 거절(«관리자 화면 또는 feedback-ai-approve.js») · `wontfix` 는 `--allow-wontfix` 일 때만. «AI 는 wontfix 못 감» 이 기계로 걸리는 것은 `actor.ai` 경로뿐이고, 이 스크립트는 플래그로 막는다.
- L 라우트(`PATCH /:id/respond`)는 본문에서 status·admin_response 만 꺼낸다 — aiApproval 을 받지 않는다(HTTP 표면 0).
- M 마이그레이션 `migrate-feedback-ai-approval.js` 는 `deploy-planq.sh` 의 `migrate-feedback-ack` 바로 다음(PM2 reload 전) · 형까지 검증 · 백필 없음 · 롤백은 코드만.
- N (비차단·범위 밖) 첫 답장·완료 답장의 `responded_by` 는 여전히 «첫 플랫폼관리자» — 다음에 `responded_via` 검토.

### 구현 · 자체 검증 (2026-12-15 [Opus])
- 칸: 모델 `approved_via`·`approval_note` · 전이 `services/feedbackStatus`(AI_TRANSITIONS·AI_APPROVAL) · 문 `services/feedbackRespond` aiApprovalStep · 스크립트 `scripts/feedback-ai-approve.js` · 옆문 `feedback-reply.js`(keep·queued 거절·--allow-wontfix) ·
  내보내기 `services/feedbackFields` · 화면 관리자 피드백 상세 «승인» 줄 칩+메모 · 목록 칩 (`common:adminFeedback.aiApproved`).
- 실호출 시험 35/35(dev — 고정물은 끝나고 지움): keep 상태 불변·감사 0 · dry-run 판정(첫 답장 없음·보류·추가 문의 없음·자식·중복·근거 짧음·방 형식) · 적용 = approved_by NULL·via ai·메모 모양·세 칸 불변·알림 0(2120→2120)·감사 2행 via ai ·
  다시 열기 승인 · 두 번째 실행 건너뜀 · 화이트리스트 밖 6종 · 사람과 같이/답글/빈 메모 거절 · 경쟁 stale_status(보류 유지) · feedback-reply queued·wontfix 거절 · HTTP 본문 aiApproval 무시(via admin) · 되돌리기 네 칸 NULL · 관리자 상세 응답 via·메모 · /mine·내보내기에 운영 칸 0 · 배포 전 exit 2 + 대조군 승인.
- 실측 중 잡은 것: 모델 인스턴스의 접수 시각은 `createdAt` 이라 `created_at` 이 비어 «닫힌 뒤 추가 문의» 를 늘 못 봤다 → 스레드는 칸 이름 그대로 조회.
- 화면 3폭(390·820·1440): 칩 51×20·메모 보임(elementFromPoint) · 가로 넘침 0. 마이그레이션 dev 두 번(멱등).

### Fable 완료 검증 (2026-12-15) — VERDICT: PASS (독립 실호출 56/56 · 차단 0)
- 비차단 1 반영: `feedback-reply.js` 가 보류(wontfix) 건을 다른 상태로 다시 여는 것도 `--allow-wontfix` 일 때만(두 명령으로 «사람 보류 → AI 승인» 이 되던 길) — 자체 검증 거절 ✓ / 플래그 대조군 열림 ✓.
- 비차단 2·3 (남김): 첫 답장 전제(H)·닫힌 뒤 추가 문의(I)는 스크립트에서만 강제 — 호출자가 늘면 서비스로 내린다 · 판정과 쓰기 사이 새 추가 문의는 다음 probe 바퀴에 다시 잡힌다.
- 비차단 4 (기존 N): 답장의 `responded_by` 는 «첫 플랫폼관리자» — `responded_via` 는 다음에.
