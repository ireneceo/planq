# 01 — Q Task(업무) · 업무 추출(후보) · 업무 자동 생성 경로 — 이벤트 감사 (읽기 전용)

작성: [Opus] 2026-12-07 · dev DB SELECT 만 · 코드/DB 무변경

## 1. 영역 · 조사 범위

**본 파일(실행 경로를 따라 읽음)**
- 라우트: `routes/tasks.js`(PUT·PATCH /time·POST·DELETE·copy·comments·extracted-candidates) · `routes/task_workflow.js`(전이 10개 + 컨펌자/참조자/함께하는 사람/정책) · `routes/projects.js`(PATCH /tasks/:id, task-candidates register/merge/reject/extract) · `routes/email_threads.js`(extract-tasks·후보 register/reject) · `routes/qnote_bridge.js`(extract·register·reject) · `routes/task_attachments.js` · `routes/task_deliverables.js` · `routes/task_action_items.js` · `routes/task_tags.js`·`task_output_kinds.js`·`task_priority.js`·`task_templates.js` · `routes/schedule_edit.js` · `routes/dashboard.js`(collectCandidates) · `routes/weekly_reviews.js`·`today_review.js`(읽기 위주)
- 서비스: `services/actions/task_actions.js`(행동 계층 — 사실상의 정본) · `services/taskTransition.js` · `services/recurringTaskGenerator.js` · `services/cue_task_executor.js` · `services/cueTaskRecovery.js` · `services/agent/execute.js`·`agent/tools/tasks.js`·`board.js` · `services/task_extractor.js` · `taskExtractorScheduler.js` · `mailAutoExtract.js` · `candidateCleanup.js` · `mailReplyTask.js` · `taskRequestConvert.js` · `eventTaskLink.js` · `taskActionItems.js` · `task_snapshot.js` · `overdue_handler.js` · `urgentTaskNotify.js` · `event_stream.js`(읽기 뷰)
- 모델: Task · TaskStatusHistory · TaskCandidate · TaskReviewer · TaskWatcher · TaskComment · TaskAttachment · TaskDeliverableVersion · TaskActionItem · TaskDailyProgress · TaskUserHours
- 화면(후보·추출): `components/Common/TaskCandidateCard.tsx` · `components/Focus/CandidateActionModal.tsx` · `pages/QTalk/RightPanel.tsx`·`QTalkPage.tsx` · `pages/QTask/QTaskPage.tsx` · `pages/QMail/MailContextPanel.tsx`·`MailPage.tsx` · `pages/QNote/QNotePage.tsx`·`MemoView.tsx`·`hooks/useNoteTaskExtraction.ts` · `pages/QSale/SaleDetailPage.tsx` · `pages/Todo/TodoPage.tsx`

**조사 못 한 범위 / 범위 밖으로 판단**
- `services/voiceCandidates.js` 는 **업무 후보가 아니라 Q note 화자(목소리) 후보** 계산이다 — 업무 추출과 무관(지시서의 묶음이 잘못 들어감).
- `services/saleExtract.js` 는 문의 고객 정보(이름·전화)를 뽑아 폼에 채울 뿐 **저장하지 않는다** — 업무 후보와 무관. Q sale 의 «업무 추출» 버튼은 별도 길(아래 AI 업무 추가 미리보기)이다.
- `services/overdue_handler.js` 는 **청구서 연체 전용**이다 — 업무 지연과 무관(아래 (d)).
- 프론트 진행률·보고서 그래프 계산식, `services/todo/**`, 칸반 드래그 화면 코드, 템플릿 적용 내부, `aiTaskPlanner.js` 세부는 열지 않았다(생성은 결국 `createTask` 를 지나는 것만 확인).

## 2. 기능 목록

| 메뉴·화면 | 백엔드 라우트 | 쓰는 함수 |
|---|---|---|
| Q task 목록·상세 드로어·칸반·팝아웃(상태 드롭다운, 필드 편집, 진행률·시간) | `PUT /api/tasks/by-business/:b/:id` · `PATCH /api/tasks/:id/time` | 라우트 안 인라인 + taskActions 일부 |
| 상세 «확인/컨펌 요청/승인/수정요청/되돌리기/보류/재개/완료» 버튼 | `POST /api/tasks/:id/{ack,submit-review,cancel-review,reviewers/me/approve,…/revision,…/revert,revert-status,hold,resume,complete}` | taskActions.* |
| Q talk 우측 패널 업무 체크박스 | `PATCH /api/projects/tasks/:id` | 라우트 인라인 |
| 업무 만들기(폼·요청하기·복사·템플릿·AI 업무 추가 확정·Cue 업무 바) | `POST /api/tasks` · `/ai-create/confirm` · `/:id/copy` · `/task-templates/:id/apply` | taskActions.createTask |
| 컨펌자·참조자·함께하는 사람·정책 | `task_workflow.js` 239~366 | taskActions / task_collaborator_actions |
| 결과물 회차·첨부·액션아이템·산출물·태그·우선순위 | task_deliverables / task_attachments / task_action_items / task_output_kinds / task_tags / task_priority | 각 라우트·서비스 |
| 댓글 | `POST/PUT/DELETE /api/tasks/:id/comments` | taskActions.createComment |
| 일괄 일정(프로젝트 일정 짜기 적용/되돌리기) | `POST /api/projects/:id/schedule/{apply,revert}` | taskActions.updateSchedule |
| 외부 AI 앱(MCP)·앱 안 Cue | `services/agent/execute.js` → tools/tasks.js·board.js | taskActions.* |
| Cue 담당 업무 자동 실행 | `cue_task_executor.executeForTask` · 복구 `cueTaskRecovery` | taskTransition.submitForReview |
| 반복 업무 생성·지난 회차 자동 마감 | `recurringTaskGenerator.runDailyRecurringTaskGen`(자정) | Task.create / inst.update |
| 메일 답변 담당 → 업무 | `mailReplyTask.js` | createTask / complete / reassign / cancel |
| 일일 진행 스냅샷 | `task_snapshot.snapshotAllTasks`(매일 0시) | TaskDailyProgress |
| 업무 후보 — 대화 | 자동: `taskExtractorScheduler`(메시지 60초 디바운스·5건 즉시·1분 cron 보강) / 수동: `POST /api/projects/conversations/:convId/task-candidates/extract` | task_extractor.extractTaskCandidates |
| 업무 후보 — 메일 | 자동: `mailAutoExtract.scheduleFromInbound`(분류 직후 10분 디바운스, 계정 `auto_extract_scope`) / 수동: `POST /api/businesses/:b/email-threads/:id/extract-tasks` | extractEmailTaskCandidates |
| 업무 후보 — Q note | 수동만: `POST /api/businesses/:b/qnote-sessions/:sid/extract-tasks` | extractNoteTaskCandidates |
| 후보 정리 | `candidateCleanup`(매일 03:00 KST) | hidden_at·하드 삭제 |

## 3. 이벤트 인벤토리

약어: 히스토리 = `task_status_history`(업무 이력 원장), 감사 = `audit_logs`, TA = `services/actions/task_actions.js`

### 3-A. 상태 전이 — 길별 (질문 (a))

업무 상태값(ENUM, `models/Task.js:78`): `not_started`(미진행/요청됨) · `waiting`(진행대기 — 조회 때 날짜로도 계산) · `in_progress` · `reviewing`(컨펌중) · `revision_requested` · `done_feedback`(승인완료·마무리 대기) · `completed` · `canceled` · `on_hold`(보류) · `external_review`(외부 컨펌중). 진입 규칙 정본 = `taskTransition.canEnterStatus`(보류는 활성 어디서든, 외부컨펌은 in_progress/reviewing/revision/external 에서, 컨펌자 ≥1 이면 done_feedback 거치지 않은 completed 금지, 컨펌자 0명이면 reviewing/revision 금지).

| 기능 | 행동/동작 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 상세·목록 드롭다운 | 상태 직접 변경(PUT) | 상태 전이 | **불완전 기록** | 히스토리 `status_change` — `routes/tasks.js:1656,1672` · 감사는 status 를 **일부러 뺌**(`:1797` filter) | actor_user_id 만. `actor_role` 항상 NULL | from/to 있음 | task_id(→project·client 는 tasks 조인) | 진행·완료 판단 핵심 | ① 히스토리 쓰기가 **업무 갱신 트랜잭션 밖 + try/catch 로 조용히 실패**(`:1674` «silent») — 실패하면 상태만 바뀌고 이력 0 ② 진행률 100→자동 completed 도 이 길(`:1400~1410`) ③ 반복 시리즈 일괄 전파(`:1579` Task.update)는 형제 회차에 이력 없음 | 히스토리를 같은 트랜잭션에 넣고 실패 시 롤백, actor_role 채우기 | dev: status_change 296행(90일 187), actor_role NULL 296/296 |
| 상세 진행률·시간 입력 | 진행률 100 → 자동 completed / 100 미만 → in_progress (PATCH /time) | 상태 전이 | **미기록(히스토리)** · 감사만 | 감사 `task.time_update`(status 가 diff 에 포함) `routes/tasks.js:316` · 히스토리 없음 `:298~314` | user_id | 감사 old/new | task_id | 완료 판단 | **«완료» 가 이력 원장에 안 남는다** → `taskActualHours`(히스토리 afterCreate 훅) 자동 시간 누적·event_stream·주간 보고 «완료 전이» 에서 빠짐 | 이 길도 히스토리 `status_change`/`completed` 를 쓰게(행동 계층 complete 로 통일) | dev: 10~11월 완료 4건 중 2건 to_status=completed 이력 없음 · `task.time_update` 20행 |
| Q talk 우측 패널 체크박스 | 상태 변경(PATCH /api/projects/tasks/:id) | 상태 전이 | **불완전 기록** (히스토리 없음, 감사만) | 감사 `task.status_change` `routes/projects.js:3897`(주석 «이 경로는 task_status_history 를 쓰지 않는다») | user_id | old/new status | task_id | 완료 판단 | ① 히스토리 미기록 → 업무 상세 이력·event_stream·시간 자동누적에서 빠짐 ② 완료여도 `completed_at`·진행률 100 을 안 찍음 ③ 허용값에 ENUM 에 없는 옛 값(`task_requested`·`review_requested`·`customer_confirm` 등, `:3887`)이 있어 넣으면 DB 오류/빈값 가능 — **기록 오류 가능(검증 필요)** | 행동 계층(TA complete/전이)으로 돌리기 | dev 감사 `task.status_change` 16행(모두 지워진 업무) |
| 상세 버튼 | 요청 확인(ack) | 확인 | 정상 기록(히스토리) · 감사 없음(설계상 면제) | TA `ack` :1275 → 히스토리 `ack` + `request_ack_at` | actor_role 'assignee' | not_started→waiting 은 **from/to 안 씀** | task_id | 대기→착수 신호 | 상태 변화(not_started→waiting)가 from/to 로 안 남음 | ack 행에 from/to 채우기 | dev ack 6행(최신 2026-04-28) |
| 상세 버튼 | 컨펌 요청(submit-review) | 제출 + 결과물 회차 | 정상 기록 | 히스토리 `review_submit`(round·note) `taskTransition.js:192` + `task_deliverable_versions`(본문/첨부 있을 때만) | actor_role 'assignee' | from/to 있음 | task_id·round | **완료 근거(결과물 제출)** | 감사 없음(설계상) | — | dev review_submit 16행(90일 1) · 회차 1행 |
| 상세 버튼 | 컨펌 요청 취소 | 취소 | 정상 기록 | 히스토리 `review_cancel` `taskTransition.js:316` | assignee | from/to | task_id | 진행 | — | — | dev 0행 |
| 컨펌자 | 승인 / 수정요청 / 본인 되돌리기 | 컨펌 결정 + 그 결과 상태 전이 | **불완전 기록** | 히스토리 `approve`·`revision`·`revert` TA :1557/:1638/:1698 + `task_reviewers.state/action_at` + note 있으면 `task_comments.kind=system_approve/revision` | actor_role 'reviewer' | **from/to 비어 있음** — 정책 충족으로 생긴 `reviewing→done_feedback`/`→revision_requested` 전이는 `recalcStatusFromReviewers`(TA :610)가 `task.update` 만 하고 **별도 전이 행 없음** | task_id·round | **완료 근거(승인)** | 상태가 언제 done_feedback 이 됐는지 원장에서 직접 못 읽음(approve 행 시각으로 추정해야) · 감사 없음 | approve/revision 행에 from/to 채우기 | dev approve 10·revision 4행(모두 4~7월) · reviewers approved 8 |
| 상세 «최종 완료»·리스트 체크박스 | 완료(complete) | 완료 | 정상 기록(히스토리) · 감사 없음 | 히스토리 `completed` TA :1453 + `completed_at`·진행률 100 | assignee | from/to | task_id | **완료** | 감사 없음 → AI(MCP) 가 완료한 것은 감사 `agent.complete_task` 로만 구별 | — | dev completed 3행 |
| 상세 «상태 되돌리기» | revert-status | 전이 | 정상 기록 | 히스토리 `revert`(from/to) TA :1813 | 행위자 | from/to | task_id | 재오픈 감지 | — | — | 0행(살아있는 업무) |
| 상세 «보류»/«재개» | hold/resume | 전이 | 정상 기록(둘 다) | 히스토리 `status_change`(note 사유) + 감사 `task.hold`/`task.resume` TA :1891/:1915, :1954/:1973 | user | old/new | task_id | 대기·막힘 | — | — | 감사 hold 99·resume 83 |
| 취소 | cancel (화면 PUT=canceled · MCP cancel_task · 메일 «답변 불필요») | 전이 | 정상 기록 | 히스토리 + 감사 `task.cancel`(reason) TA :1518/:1529 | user (+via agent) | old/new | task_id | 종결 | PUT 경로는 히스토리만(감사 status 제외) | — | 감사 task.cancel 88 |
| 외부 AI 앱(ChatGPT·Claude MCP)·앱 안 Cue | create/update/complete/cancel/assign/reschedule/submit_review/move/… | 전이 + «AI 가 했다» | **불완전 기록** | 내부 행동은 TA 그대로(히스토리) + 감사 `agent.<tool>` `services/agent/execute.js:35`(acting_for·provider·**실패 결과 code 포함**) | 감사에서는 구분됨(provider cue/oauth) · **히스토리 행에는 AI 표시 없음**(actor = 지시한 사람) | 감사 args(120자 마스킹) | target_id | AI 행동 분리 | 히스토리만 보면 사람이 한 것과 같다 · 감사 `agent.*` 행에 acting_for_user_id 컬럼은 비어 있음(newValue JSON 안에만) | 히스토리에 channel(사람/agent/cue/cron) 칸 추가 | 감사 agent.create_task 258·update_task 191·reschedule 79·complete 18·submit_review 6 |
| Cue 담당 자동 실행 | Cue 가 결과물 쓰고 컨펌 요청 | 실행·제출 | 정상 기록 | 히스토리 `review_submit`(actor = Cue 계정 is_ai) + 감사 `cue.task_executed/failed/skipped`(acting_for_user_id 채움) `cue_task_executor.js:57` | **구분됨**(Cue 사용자 is_ai) | 감사 value | task_id | AI 결과물 = 완료 근거 | — | — | 감사 cue.task_executed 21(acting_for 12) · is_ai 행위자 히스토리 8 |
| 반복 업무 cron | 회차 생성 | 생성 | **미기록** | `recurringTaskGenerator.js:113` Task.create — 히스토리·감사 없음(소켓만 `_source:'recurring_cron'`) | (recurrence_parent_id 로만 추정) | — | recurrence_parent_id | 신규 업무 | 생성 시각=created_at 뿐, cron 이 만든 것인지 원장 없음 | `created_via:'recurring'` + 감사 1행 | — |
| 반복 업무 cron | 지난 회차 자동 마감(auto_skip → canceled) | 전이 | 정상 기록(히스토리만) | 히스토리 `status_change` actor NULL note SKIP `:384,:410` · 감사 없음 | actor NULL = 시스템 | from/to | task_id | 지연 정리 | 실패 시 `console.warn` 만 | — | dev actor NULL status_change 0행(실행 흔적 없음 — 검증 필요) |
| 메일 답변 업무 | 답장하면 자동 완료 / «답변 불필요» 취소 / 담당 바꾸기 | 완료·취소·배정 | 정상 기록 | TA complete/cancel/reassign 경유 `mailReplyTask.js` | 답장 보낸 사람(사람) — «메일 답장으로 닫힘» 표시는 없음 | from/to | task_id ↔ email_threads.reply_task_id | **완료 자동 판단의 실례** | 히스토리에 «메일 답장» 이유 없음 | note 에 사유 | tasks created_via mail_reply 3 |
| 담당자 퇴사 인계 | handover | 담당·컨펌자 교체 | 정상 기록 | 히스토리 `*_add/_remove`·`status_change note handover` + 감사 `task.handover` TA :2084~2171 | user | note | task_id | — | — | — | 감사 handover 17 |
| 업무 생성(모든 길) | create | 생성 | **불완전 기록** | 감사 `task.create`(title·assignee·source·via) TA :1063 · 히스토리 **`created` 행 없음**(모델 주석엔 있음) | via user/cue, agent 는 `created_via:'agent'` | new | task_id + from_candidate_id·conversation_id·email_thread_id·qnote_session_id·source_message_id | 신규 업무 발견 | 업무 이력 타임라인이 «생성» 부터 시작하지 않음 | 히스토리 `created` 1행 | 감사 task.create 2,542(살아있는 업무 283) · 히스토리 created 0 |
| 업무 삭제 | delete | 삭제 | **불완전 기록** | 감사 `task.delete`(title) `routes/tasks.js:1894` · **히스토리·댓글·일일진행은 CASCADE/destroy 로 같이 사라짐**(`:1862,1880~1882`) | user | old title | task_id | — | 지운 업무의 상태 이력이 원장에서 증발 | 삭제 전 이력 보존(소프트 삭제 또는 이력 FK 해제) | 감사 task.update 642 중 살아있는 업무 48 · reschedule 79 중 0 — 대부분 이력이 지워진 업무 것 |

### 3-B. 필드·사람·일정 변경 (질문 (a)(d))

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 자동화 활용 | 문제점 / 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|
| 마감·시작일 변경 (PUT·MCP reschedule·일괄 일정) | 일정 변경 | due_change | **정상 기록(코드)** · dev 실측 **검증 필요** | 히스토리 `due_change` note «전→후» `TA.logScheduleChange :2361`(PUT `routes/tasks.js:1676` 도 같은 함수) · 감사는 PUT 에서 due/start 제외 · 일괄은 감사 `project.schedule_apply/revert` | user | note 문자열만(구조화된 old/new 아님) | **지연 판단·밀림 횟수** | PUT 에선 위 silent try 안 · from/to_status 일부러 비움 · 값이 문자열이라 기계로 «며칠 밀렸나» 파싱해야 | 살아있는 업무에 due_change **0행**(지워진 업무 CASCADE). 감사 agent.reschedule_task 79 |
| 담당자 변경 | reassign / PUT | assignee_change | 정상 기록 | 히스토리(이름 문구) + 감사 `task.reassign` TA :269/:276 | user | 이름 문구 | 대기·책임 이동 | PUT 경로는 히스토리만 | 히스토리 10 · 감사 95 |
| 제목·설명·결과물 본문·카테고리 등 | updateFields / PUT | 필드 변경 | 정상 기록(감사) | 감사 `task.update`/`task.update_fields`(description·body 는 이름만) · 제목은 히스토리 `title_change` | user | 감사 diff | — | — | 감사 642/253 · title_change 6(actor NULL 3 = 2026-09-08 일괄 스크립트 추정) |
| 프로젝트 이관 | moveToProject | project_change | 정상 기록 | 히스토리 + 감사 TA :524/:580 | user | 이름 | — | — | 히스토리 4 |
| 컨펌자·참조자·함께하는 사람 추가/제거·정책 | | | 정상 기록 | 히스토리 `reviewer_*`·`watcher_*`·`collaborator_*`·`policy_change` + 감사 | user | target_user_id | 컨펌 대기자 파악 | — | 감사 reviewer_add 324·watcher_add 82 |
| 태그·산출물 종류·우선순위·순서 | | | 정상 기록(감사) | 감사 `task.tags_update`·`task.output_kinds_update`·`task.priority_toggle` · 개인 순서는 면제 | user | old/new | 낮음 | — | 각 74~212 |
| 진행률·예측/실제 시간 | PATCH /time | 변경 | 정상 기록(감사) | 감사 `task.time_update` + 매일 0시 `task_daily_progress` 스냅샷(`task_snapshot.js:84`) | user (스냅샷은 시스템) | 감사 diff · 스냅샷=일별 값 | **진행 정체 감지** | — | daily_progress 66,288행(90일 40,515, 최신 2026-12-07 03:28) |

### 3-C. 업무 «완료» 근거가 될 내부 신호 (질문 (b))

| 신호 | 기록되나 | 어디 | 주체·시각 | 한계 |
|---|---|---|---|---|
| 결과물 제출(회차) | ✅ | `task_deliverable_versions`(round·review_round·submitted_by·첨부 id) + 히스토리 `review_submit` + 감사 `task.deliverable_version`(수동 저장) | 있음 | 본문·첨부가 비면 회차 안 만듦(설계) · dev 1행 |
| 컨펌자 승인 | ✅ (불완전) | 히스토리 `approve` + `task_reviewers.state='approved', action_at` | 있음 | 결과 상태 전이 from/to 없음 |
| 담당자 최종 완료 | ✅/⚠ | 히스토리 `completed`(체크박스·상세) · PUT 은 `status_change→completed` · **PATCH /time·Q talk 체크박스는 히스토리 없음** | | 길마다 이벤트 이름이 다름(`completed` vs `status_change`) |
| 액션아이템(문서·일정 만들기) 완료 | ✅ | `task_action_items.status/fulfilled_at/fulfilled_by/fulfilled_round` + 감사 `task.action_fulfilled`(문서 공개 시 자동 `onPostPublished`) | 있음 | dev 살아있는 행 0(테스트 업무 삭제) · 감사 521 |
| 첨부 올림 | ⚠ 행만 | `task_attachments`(uploaded_by·created_at·context) — **업로드 감사·이력 없음**(삭제·링크만 감사) | 행에 있음 | 이벤트로는 안 보임 · dev 4행 |
| 댓글(«완료했습니다» 등) | ⚠ 원문만 | `task_comments`(kind user/system_*) + 감사 `task_comment.create` | 있음 | 의미 분류 없음 — 글자 해석 필요(개인정보) |
| 진행률 100 | ✅ | 감사 time_update + 일일 스냅샷 | | 컨펌자 있으면 상태 안 바뀜(설계) |
| 메일 답장 송신(메일 답변 업무) | ✅ | 자동 complete → 히스토리 `completed` | | 메일 답변 업무에만 적용 |
| 연결 일정(calendar_events.task_id) 종료 | ❌ | 연결만 있음(`eventTaskLink`) — 일정이 끝났다는 신호를 업무에 안 씀 | | 미수집 |
| 포커스(작업 시간) 세션 | ✅(범위 밖 표) | `focus_sessions.task_id` 127행 · 상태 전이 시 자동 stop | | 업무 쪽 이벤트 아님 |

### 3-D. 업무 추출(후보) (질문 (c))

**언제 돌아가나**
- 대화(Q talk): 메시지 보낼 때 `routes/projects.js:1805 scheduleExtract` → 60초 무활동 후 / 5건 누적 즉시 / 1분 cron 보강(`taskExtractorScheduler.js:23~25,122`). 조건 = 대화방 `auto_extract_enabled` + 새 메시지 ≥3 + 사용량 한도. 수동 = 우측 패널 «업무 추출» 버튼(`POST /api/projects/conversations/:convId/task-candidates/extract`). dev: 대화 394개 중 자동 ON 88.
- 메일: IMAP 분류 직후 `emailImapCron.js:1108 → mailAutoExtract.scheduleFromInbound` 10분 디바운스, 계정 `auto_extract_scope`(off/reply_needed/recommended) · 백필 제외 · 워크스페이스 하루 20스레드. 수동 = 메일 상세 «업무 추출»(`MailPage.tsx:3286` → `MailContextPanel.tsx:268`). dev: 메일 계정 7개 **전부 off** → 자동 메일 추출은 dev 에서 꺼져 있음.
- Q note: **수동만**(`QNotePage.tsx:3471`·`MemoView.tsx:493` → `POST …/qnote-sessions/:sid/extract-tasks`).
- 입력: 대화 = 마지막 추출 이후 메시지(커서 `last_extracted_message_id`), 메일 = 스레드 메시지, Q note = 화자 기록/메모 본문. LLM 사용량은 `cue_usage.action_type='task_extraction'`(월 17~30회).
- 별개 길(후보 표에 안 남음): **AI 업무 추가 미리보기** `POST /api/tasks/ai-create`(저장 안 함) → 확정 `ai-create/confirm`(`created_via:'ai_draft'`, 40건). Q sale 기록의 «업무 추출»(`SaleDetailPage.tsx:430`)·Cue 업무 바·메일/Q note/Q talk 의 Cue 바가 이것을 쓴다 — **사람이 버린 미리보기는 어디에도 기록되지 않는다.**

| 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 문제점 | 근거 |
|---|---|---|---|---|---|---|
| 후보 생성(자동/수동) | candidate.created | **불완전 기록** | `task_candidates` 행(extracted_at·extracted_by_user_id·source_message_ids/source_email_message_ids) · 감사 없음(면제) · 소켓 `candidates:created` | `extracted_by_user_id` NULL = 자동, 값 = 수동 버튼 | 추출 **실패·0건 결과**는 console 만(사용량만 남음) · 채팅 후보 생성 코드(`task_extractor.js:494`)는 `business_id` 를 안 넣는다(옛 registered 9행 business_id NULL; 최근 pending 행엔 값이 있어 어디서 채우는지 **검증 필요**) | 후보 19행 |
| 중복 감지 | similar_task_id | **불완전** | `findSimilarTasks` `task_extractor.js:258` — **같은 프로젝트 업무 제목 단어 3개 이상 겹침**만, 대화가 프로젝트에 붙어 있을 때만. 메일은 프로젝트 있을 때만, **Q note 는 항상 null**(`:744`). pending 후보·처리된 원문 메시지는 제목키/메시지 id 로 걸러냄 | — | 한국어 짧은 제목은 3단어 겹침이 드묾 → 사실상 거의 안 잡힘 | similar_task_id 값 있는 후보 **0/19** |
| 등록(업무로) | candidate.registered + task.create | 정상 기록 | 후보 `status=registered, registered_task_id, resolved_at, resolved_by_user_id` + 업무 `from_candidate_id` + 감사 `task.create` | 사람 | 업무 `source` 는 이제 `manual`(옛 `qtalk_extract` 안 씀) → 출처는 `from_candidate_id` 로만 | from_candidate_id 있는 업무 5 |
| 병합(내용 추가) | candidate.merged + 대상 업무 설명 변경 | **불완전** | 후보 merged + 감사 `task_candidate.merge`(`projects.js:3412`) · **대상 업무 설명 덧붙임은 업무 감사·히스토리 없음**(`task_extractor.js:887`) · 설명은 원래 «작성자만» 고칠 수 있는데 이 길은 우회 | 사람 | 프로젝트 후보만 가능(메일·Q note·프로젝트 없는 대화 불가) | merged 0 · 감사 0 |
| 거절(삭제) | candidate.rejected | **불완전** | 후보 rejected·resolved_* + 감사 `task_candidate.reject`(대화·메일) · **Q note 거절은 감사 없음**(`qnote_bridge.js:110`) | 사람 | 거절 사유 없음 · 카드 문구 «모두에게서 제거»(개인 거절 아님) | rejected 0 · 감사 0 |
| 30일 숨김 / 하드 삭제 | candidate.hidden / purged | **미기록 + 데이터 소멸** | `candidateCleanup.js:25~37` — 30일 지난 pending → hidden_at, **거절 90일·숨김 60일 지나면 행 삭제** | 시스템 | 거절·무시 패턴(학습 데이터)이 사라진다 · 집계 행 없음(console) | hidden 6/19 |

**dev 후보 분포 (출처 × 상태 × 자동/수동)** — 쿼리 4-③

| 출처 | 상태 | 자동(by NULL) | 수동 | 숨김 |
|---|---|---|---|---|
| 대화 | pending 3 | 2 | 1 | 1 |
| 대화 | registered 9 | 6 | 3 | 0 |
| 메일 | pending 3 | 2 | 1 | 2 |
| Q note | pending 3 · registered 1 | 0 | 4 | 3 |
| 합계 19 (90일 9) · merged 0 · rejected 0 | | 자동 10 / 수동 9 | | 6 |

(가장 최근 대화·메일 후보 2쌍이 같은 시각 2026-12-07 03:38:24·2026-10-28 03:38:24 — 검사용 고정 데이터로 보임.)

**후보가 보이는 화면 — «등록/요청»(=업무로 보내기)·«내용 추가»·«삭제» 버튼은 모두 공용 카드 `components/Common/TaskCandidateCard.tsx`(:66 등록/요청, :69 내용 추가, :71 삭제)**

| # | 화면 | 파일 | 무엇을 보여주나 | 등록이 부르는 API |
|---|---|---|---|---|
| 1 | Q talk 우측 패널 «추출된 업무» | `pages/QTalk/RightPanel.tsx:316` (+`QTalkPage.tsx` 추출 버튼) | 그 대화/프로젝트 후보, «이전 후보 보기»로 숨김 포함 | `/api/projects/task-candidates/:id/register`·merge·reject |
| 2 | Q task 업무 페이지 우측 «추출된 업무» | `pages/QTask/QTaskPage.tsx:3445~3451` (`/api/tasks/extracted-candidates` :849) | 워크스페이스 프로젝트 후보 + 메일 후보 20개 | 같은 projects 라우트 (:1134, :1151) |
| 3 | Q mail 우측 패널 | `pages/QMail/MailContextPanel.tsx:534` | 그 스레드 후보 | `/api/businesses/:b/email-threads/:id/task-candidates/:cid/register` |
| 4 | Q note 세션 | `pages/QNote/QNotePage.tsx:3491` | 그 세션 후보 | `/api/businesses/:b/qnote-sessions/:sid/task-candidates/:cid/register` |
| 5 | Q note 메모 | `pages/QNote/MemoView.tsx:515` | 같은 | 같은 |
| 6 | (죽은 길) 할 일/확인필요 인박스 모달 | `pages/Todo/TodoPage.tsx:14` + `components/Focus/CandidateActionModal.tsx:92` | 대시보드가 후보를 **빈 배열로 꺼둠**(`routes/dashboard.js:1210`) → 대시보드 «확인 필요»에는 후보가 **안 뜬다** | projects register/reject |

흩어짐의 결과: **프로젝트 없는 대화 후보·Q note 후보는 Q task 인박스(#2)에 안 온다**(조회 조건 `project_id IN … OR email_thread_id`). 반대로 **프로젝트 없는 메일 후보는 #2 에 뜨지만, 등록·삭제 버튼이 projects 라우트를 불러 `candidate_unowned` 400 으로 실패하고 화면은 조용히 무시**(`projects.js:3365`, `QTaskPage.tsx:1141 if(!r.ok) return`) — **기록 오류(눌러도 아무 일 없음)**. 또 #2 라우트는 대화방 접근 범위(사적 대화방)를 보지 않아 멤버면 남의 사적 대화 후보 제목·설명이 보일 수 있다(대시보드 collectCandidates 는 `conversationListWhere` 를 쓴다) — **권한 문제, 검증 필요**.

### 3-E. 지연(마감 지남) (질문 (d))

| 항목 | 현재 | 근거 |
|---|---|---|
| 지연 판정 | **저장된 상태·이벤트 없음** — 읽을 때 계산: `due_date < 오늘 ∧ 상태 ∉ {completed, canceled}`. `routes/today_review.js:360,377`(overdue_days) · `weeklyReviewSnapshot.js:427`(주 시작 기준) · 프론트 목록 | dev 지금 지연 업무 334개(마감 없는 업무 169개) |
| `overdue_handler.js` | **청구서 전용**(invoice.status='overdue'·담당자 알림). 업무와 무관 | 파일 전체 |
| 지연 진입 알림·cron | 없음(긴급 알림 `urgentTaskNotify` 는 «미확인 긴급 요청»용) | grep `task_overdue` 0 |
| 마감 변경 기록 | 히스토리 `due_change`(문구 «전→후») — 화면·MCP·일괄 일정 공통 문 `TA.logScheduleChange`. 알림은 담당자+의뢰자 | 살아있는 업무 0행(검증 필요) |
| 반복 업무 지난 회차 | `miss_policy='auto_skip'` 이면 자정에 canceled + 히스토리(actor NULL) / `carry` 면 그대로 지연 | recurringTaskGenerator.js:316~ |

## 4. dev DB 실측 (2026-12-07 조회, SELECT 만)

```sql
-- ① 업무 이력 원장
SELECT event_type, COUNT(*) n, SUM(created_at>=NOW()-INTERVAL 90 DAY) n90, MAX(created_at) latest, SUM(actor_user_id IS NULL) null_actor
FROM task_status_history GROUP BY event_type ORDER BY n DESC;
```
status_change 296/90일 187/최신 12-06 22:10 · review_submit 16/1 · approve 10/0 · assignee_change 10/6 · policy_change 8/0 · reviewer_add 7/4 · ack 6/0 · request 6/0 · title_change 6/6(actor NULL 3) · revision 4/0 · project_change 4/1 · completed 3/1 · reviewer_remove 2/1 · collaborator_add 1/1 · **created 0 · due_change 0 · done_feedback 0 · review_cancel 0**

```sql
SELECT h.to_status, h.actor_role, COUNT(*) FROM task_status_history h WHERE event_type='status_change' GROUP BY 1,2;
```
→ actor_role 전부 NULL (in_progress 150 · not_started 120 · completed 6 · canceled 6 · …)

```sql
-- ② 상태별 업무 수 / 이력 없는 업무
SELECT t.status, COUNT(*), SUM(h.cnt IS NULL) no_hist FROM tasks t
LEFT JOIN (SELECT task_id, COUNT(*) cnt FROM task_status_history GROUP BY task_id) h ON h.task_id=t.id GROUP BY t.status;
```
not_started 492(이력 없음 478) · in_progress 58(40) · completed 53(27) · reviewing 12(8) · waiting 8(6) · canceled 7(1) · external_review 3 · revision_requested 2(2) · on_hold 1 — 다수는 4월 시드 데이터(생성 이력 행이 원래 없음).

```sql
SELECT YEAR(created_at),MONTH(created_at),COUNT(*),SUM(EXISTS(SELECT 1 FROM task_status_history h WHERE h.task_id=t.id AND h.to_status='completed')) FROM tasks t WHERE status='completed' GROUP BY 1,2;
```
2026-10 완료 2건 중 이력 1 · 11월 2건 중 1 → 이력 없는 완료 실재.

```sql
-- ③ 감사 원장 (업무·후보 관련)
SELECT action, COUNT(*), SUM(created_at>=NOW()-INTERVAL 90 DAY), MAX(created_at), SUM(acting_for_user_id IS NOT NULL)
FROM audit_logs WHERE action LIKE 'task%' OR action LIKE 'cue.task%' OR action LIKE '%candidate%' OR target_type IN ('task','task_candidate') GROUP BY action;
```
task.create 2,542(최신 12-07 00:13) · task.update 642 · task.action_fulfilled 521 · task.reviewer_add 324 · task.delete 291 · agent.create_task 258 · task_comment.create 257 · task.update_fields 253 · task.tags_update 212 · agent.update_task 191 · task.deliverable_version 104 · task.hold 99 · task.reassign 95 · task.cancel 88 · task.resume 83 · agent.reschedule_task 79 · agent.complete_task 18 · task.status_change 16 · task.time_update 20 · cue.task_executed 21(acting_for 12) · agent.submit_review 6 · **task_candidate.* 0**

```sql
SELECT a.action, COUNT(*), SUM(t.id IS NOT NULL) FROM audit_logs a LEFT JOIN tasks t ON t.id=a.target_id WHERE a.target_type='task' AND a.action IN (...) GROUP BY a.action;
```
task.create 2,542 중 살아있는 업무 283 · task.update 642/48 · agent.reschedule_task 79/0 · agent.complete_task 18/0 → 감사는 남고 히스토리는 CASCADE 로 사라진다는 실측.

```sql
-- ④ 후보
SELECT CASE WHEN email_thread_id IS NOT NULL THEN 'mail' WHEN qnote_session_id IS NOT NULL THEN 'qnote' WHEN conversation_id IS NOT NULL THEN 'chat' END src,
 status, extracted_by_user_id IS NULL auto, hidden_at IS NOT NULL hidden, COUNT(*), SUM(business_id IS NULL), SUM(project_id IS NULL), SUM(similar_task_id IS NOT NULL), MAX(extracted_at)
FROM task_candidates GROUP BY 1,2,3,4;
SELECT COUNT(*) FROM tasks WHERE from_candidate_id IS NOT NULL;   -- 5
SELECT `year_month`, SUM(action_count) FROM cue_usage WHERE action_type='task_extraction' GROUP BY 1;  -- 11월 30·10월 17·9월 24
SELECT COUNT(*), SUM(auto_extract_enabled) FROM conversations;   -- 394 / 88
SELECT auto_extract_scope, COUNT(*) FROM email_accounts GROUP BY 1;  -- off 7
```

```sql
-- ⑤ 보조 신호
task_daily_progress 66,288행(90일 40,515, 최신 2026-12-07 03:28) · task_attachments 4 · task_deliverable_versions 1 · task_action_items 0 · task_comments 18 · task_reviewers 54(approved 8) · task_watchers 348 · focus_sessions(task_id 있음) 127
SELECT source, created_via, COUNT(*) FROM tasks GROUP BY 1,2;
```
manual/NULL 534 · internal_request/NULL 41 · manual/ai_draft 40 · internal_request/board 9 · manual/manual 8 · mail_reply 3 · cue 1 — **반복 회차·템플릿·후보 등록은 created_via 가 비어 구별 안 됨**.

## 5. 정리

### 문제점 상위 5
1. **상태 전이가 길마다 다른 원장에 남는다** — 행동 계층 버튼(히스토리 O, 감사 X) / 상세 PUT(히스토리 O·트랜잭션 밖 조용한 실패, 감사는 status 제외) / **PATCH /time 진행률 100 자동완료(히스토리 X, 감사만)** / **Q talk 체크박스(히스토리 X, 감사만, completed_at 안 찍음)**. «완료됐다» 를 한 테이블로 셀 수 없다.
2. **업무를 지우면 이력 원장이 같이 지워진다**(FK CASCADE + 댓글·일일진행 destroy). dev 에서 감사 2,542 생성 중 283 업무만 살아 있고 그 나머지 이력은 증발 — `due_change` 0행도 이 때문.
3. **히스토리에 주체 종류가 없다** — actor_role 은 status_change 에서 전부 NULL, 외부 AI 앱·앱 안 Cue 가 한 일도 «지시한 사람» 으로만 남는다(감사 `agent.*` 와 시간·대상으로 맞춰야 구별). cron(반복 생성)은 생성 기록 자체가 없다.
4. **승인/수정요청이 낳은 상태 전이(→done_feedback/revision_requested)·ack(→waiting)가 from/to 없이 남고, 생성(`created`) 행이 없다** — 대기·진행 구간 길이를 원장만으로 계산할 수 없다.
5. **후보가 화면 5곳에 흩어지고 일부는 어디에도 안 모인다** — 프로젝트 없는 대화·Q note 후보는 업무 인박스에 안 오고, 프로젝트 없는 메일 후보는 인박스에서 등록/삭제가 조용히 실패, 대시보드는 후보를 꺼둠. 거절·숨김은 60~90일 뒤 **행째 삭제**되고 거절 사유가 없으며, Q note 거절·병합 대상 업무 변경은 감사가 없다. 중복 감지(similar_task_id)는 dev 0/19.

### 자동화에 바로 쓸 수 있는 데이터
- `task_status_history` 의 `review_submit`·`approve`·`revision`·`completed`·`status_change`(보류·재개·취소 포함) — 행동 계층 길 한정.
- `task_reviewers.state/action_at`(승인 대기자·승인 시각), `task_deliverable_versions`(제출 회차), `task_action_items.fulfilled_*`(산출물 완성), `request_ack_at`(요청 확인).
- `task_daily_progress` 일일 스냅샷(진행률·실제시간·상태) — **정체 감지에 가장 좋은 원천**(90일 4만 행).
- 감사 `agent.*`(AI 경유 + 실패 code), `cue.task_*`(acting_for), `task.create`(via), `tasks.created_via`·`from_candidate_id`·`email_thread_id`·`conversation_id`·`qnote_session_id`(출처 연결 키).
- 메일 답변 업무의 «답장 = 완료» 규칙(완료 자동 판단의 선례).

### 추가 수집 필요
- 모든 상태 전이를 한 이벤트로(길 이름 channel: ui/put/time/qtalk_panel/agent/cue/cron/mail_reply/handover, from/to 필수, 트랜잭션 안).
- 업무 생성 이력 행(`created` + 출처: form/request/candidate/template/ai_draft/recurring/mail_reply/agent/cue).
- 지연 진입 사건(마감일 지난 첫날)과 마감 변경의 구조화 값(old_due/new_due, 밀린 일수).
- 첨부 업로드 이벤트, 연결 일정 종료, 댓글 «완료/막힘» 같은 의도(원문 저장 없이 분류만).
- 후보: 추출 실행 기록(입력 범위·결과 0건·실패), 거절 사유·누가, 숨김/삭제 집계, 표시된 화면.

### 개선 우선순위
| 순위 | 할 일 | 난이도 | 위험 |
|---|---|---|---|
| 높 | PATCH /time·Q talk 체크박스·PUT 의 상태 전이를 행동 계층 하나로(히스토리 트랜잭션 안) | 중 | 중 — 생명선 `task_workflow` status 전이(Fable 대상) |
| 높 | 업무 삭제 시 이력 보존(소프트 삭제 또는 이력 FK 분리) | 중 | 높 — 보관·삭제 정책(Fable) |
| 높 | 히스토리에 channel/주체 종류 칸 + approve/revision/ack 의 from/to + `created` 행 | 중 | 낮~중(DB 컬럼 추가) |
| 중 | 후보 화면 통합 조회(출처 무관 한 목록) + 메일 후보 등록 길 버그 + 사적 대화 후보 범위 | 중 | 중(권한) |
| 중 | 후보 거절/숨김을 삭제 대신 보존·사유, Q note 거절 감사 | 낮 | 낮 |
| 중 | 지연 진입 이벤트(일 1회 cron) + due_change 구조화 | 낮 | 낮 |
| 낮 | 반복 회차 생성 기록(created_via 'recurring') | 낮 | 낮 |

## 6. 검증 못 한 항목과 이유
- **due_change 실제 기록**: 코드상 기록되지만 dev 살아있는 업무에 0행(테스트 업무 삭제로 CASCADE) — 실제 행 확인 못 함.
- **반복 auto_skip**: dev 에 actor NULL status_change 0행 — 실행 흔적 미확인.
- **Q talk 체크박스에 옛 상태값 전송 시 동작**(`task_requested` 등 ENUM 밖 값) — 쓰기 시험 금지라 확인 못 함(코드상 위험).
- **채팅 후보 business_id**: 생성 코드엔 없는데 최근 행엔 값이 있음 — 어디서 채우는지(시험 스크립트/훅) 미확인.
- **/api/tasks/extracted-candidates 의 사적 대화 노출**: 코드 읽기로만 판단, 실제 호출 미실시(읽기 API 지만 dev 로그인 필요 — 이번 감사는 DB SELECT 만).
- **메일 자동 추출 실동작**: dev 메일 계정 전부 off — 자동 경로 실행 행 없음.
- 운영 DB 분포는 보지 않음(지시상 금지). dev 수치는 시험 스크립트가 만들고 지운 데이터가 섞여 있어 비율 판단에 한계.
