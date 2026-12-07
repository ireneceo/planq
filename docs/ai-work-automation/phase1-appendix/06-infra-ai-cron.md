# 06 — 이벤트 기반 자체 · AI 주체 · 백그라운드 작업 · 외부 연동 (가로축 감사)

> [Opus] 2026-12-07 · 읽기 전용 · dev DB(planq_dev_db) SELECT 만 · 코드 변경 0

## 1. 범위

**본 파일**
- 감사 원장: `models/AuditLog.js`, `services/auditService.js`(writeAudit·logAudit·createAuditLog·auditDiff), `middleware/audit.js`(재수출만), `services/retentionPolicy.js`, `services/retentionPurge.js`, `config/plans.js`(보관 일수)
- 통합 읽기: `services/event_stream.js`, `routes/activity.js`, `services/activityLabels.js`
- AI 주체: `services/agent/execute.js`, `services/agent/registry.js`, `services/actions/_subject.js`·`task_actions.js`·`event_actions.js`·`folder_actions.js`, `services/cue_task_executor.js`, `services/agent_oauth/service.js`, `mcp/server.js`
- 백그라운드: `server.js` 680~980줄(자정 묶음·setInterval·init*Cron), cron 서비스 30여 개(아래 표)
- 외부 연동: `routes/stripeWebhook.js`·`stripeWorkspaceWebhook.js`, `services/calendarReverseSync.js`, `services/emailImapCron.js`(중복 검사), `services/aiBudget.js`·`llm.js`·`cue_orchestrator.js`(비용 장부)
- 실시간: `routes`·`services`·`server.js` 의 `.emit('…')` 전수 grep
- 중복 방지: `models/Invoice.js`·`SurveyIssue.js`·`PostBillingTerms.js`, `services/refund.js`, `services/agent/execute.js`(agent_idem)

**조사 못 한 범위**
- 운영 DB(접속 금지) — 운영 누적 숫자는 없음. dev 는 시험 하니스(e2e)가 대량으로 행을 만들기 때문에 **숫자 = 실제 사용량이 아니다**(예: auth.login 37,039건).
- Q Note(Python, `q-note/`)의 자체 백그라운드 작업·기록.
- 구글 캘린더·드라이브 실제 연동: dev 에 `external_connections` 0행 · `calendar_event_gcal_links` 0행 → 실제 경로를 못 태움.
- 메일 발송·푸시 실발송: dev 는 거의 전부 `skipped`(발송 억제) → 성공/실패 기록의 실제 모양은 운영에서만 확인 가능.
- pm2 로그는 하루 단위로 돌아가 과거 크론 실행 이력을 못 봄(오늘 00:00 회차만 확인).

## 2. 기능 목록 (이 영역이 다루는 «기록 장치»)

| 장치 | 위치 | 쓰는 곳 |
|---|---|---|
| 감사 원장 `audit_logs` | `services/auditService.js` | 185개 파일이 호출(logAudit/createAuditLog/writeAudit) |
| 보관기간 스탬프·정리 | `retentionPolicy.js` · `retentionPurge.js`(매일 04:00 UTC) | audit_logs.retain_until |
| 활동 타임라인 | `GET /api/activity/:businessId`(대표·관리자) | event_stream 6원장 병합 |
| 프로젝트 히스토리 | `event_stream.getProjectStream` | 12 소스 병합(업무·문서·파일·노트·메일·회의록·청구…) |
| AI 에이전트 실행 문 | `services/agent/execute.js runTool` | 외부(MCP·ChatGPT·Claude)·앱 안 Cue·서버 열쇠 모두 |
| Cue 업무 자동 실행 | `cue_task_executor.js` | 담당=Cue 업무 |
| AI 비용 장부 | `ai_usage_daily`(새 · 12-05~) · `cue_usage`(월 합계) | `llm.js` 게이트웨이 |
| 발송 기록 | `email_logs` · `push_logs` · `social_post_logs` · `gdrive_sync_logs` | 메일·푸시·SNS·드라이브 |
| 실시간 신호 | Socket.IO 92종 이벤트 | 휘발(저장 안 됨) |

## 3. 이벤트 인벤토리

| 기능 | 사용자 행동/시스템 동작 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 감사 원장 공통 | 모든 CUD | 누가·언제·무엇을·전후 | **불완전 기록** | audit_logs (`auditService.js:58-124`) | user_id 만. «사람/AI/시스템/게스트» 칸 없음 | old/new JSON(마스킹) | target_type+target_id 만. project_id·client_id 칸 없음 | 모든 판단의 바탕 | ① action 칼럼 인덱스 없음(업무 판단 질의가 전수 스캔) ② fire-and-forget(logAudit·createAuditLog) — 실패 시 `console.warn` 만, 재시도 없음 ③ 대상이 업무 하나만 가리켜 «어느 프로젝트/고객 일인가» 는 매번 조인 | `actor_kind`(user/ai_cue/agent/system/guest) · `project_id`·`client_id` 칸 추가, `(business_id, action, created_at)` 인덱스 | SHOW CREATE TABLE: 인덱스 4개(business_id+created_at, user_id+created_at, target_type+target_id, business_id+retain_until) · 전체 117,118행, 90일 110,757행 |
| 감사 원장 | action 이름 규칙 | 한 규칙 | **기록 오류(이름 제각각)** | audit_logs.action | — | — | — | 자동화가 action 이름으로 분류 | 90일 안 597개 action · 648개 action×대상 조합. 동사형 섞임(`task.create` vs `event.created`·`client.deleted`·`client_subscription.created`) · 접두어 없는 것(`create`·`delete`·`addon_canceled`·`addon_request_created`·`drive_picker_token_issued`) · 대상 이름 대소문자 둘(`Task`/`task`, `Post`/`post`, `User`/`user`, `Message`/`message`, `GuestLink`/`guest_link`, `Business`/`business`, `Conversation`/`conversation`) · `platform_setting`/`platform_settings` | action 사전(코드 상수 1곳) + 가드로 새 이름 검사. 대상 이름 소문자 snake 로 통일(읽을 때 별칭 표) | 쿼리 §4-②③. 예: `User` 38,722 vs `user` 14 · `Post` 1,422(서명) vs `post` 10,445 |
| 감사 원장 | 코드에 있는데 한 번도 안 찍힌 action | — | **검증 필요** | — | — | — | — | — | 감사 호출 근처에서 뽑은 action 문자열 549개 중 **103개가 dev DB 에 한 번도 없음**: `task_comment.delete`·`task.share_revoke`·`task.move_project`·`task_candidate.reject/merge`·`project_note.delete`·`project.stage_create/delete`·`project.link_create/delete`·`project.workstream_update`·`org.*`(7개)·`user.email_change`·`plan.upgrade`·`payment.canceled`·`payroll.person_update/delete`·`cue.task_failed/skipped/transition_blocked`·`event.reverse_sync`·`calendar.push_to_gcal`·`mail.bulk_handled`·`wiki_article.*` 등. 시험이 안 탄 길인지, 실행 경로가 끊긴 것인지 구분 안 됨 | 각 action 에 «실행 시험 1개» 를 붙이는 카탈로그 가드 | `/tmp` 비교: code_audit(549) − dball(640) = 103 |
| 감사 원장 | 활동 화면 «관리 행위» 표 | 표에 있는 action 이 실제로 찍힘 | **불완전 기록** | `activityLabels.js` 130개 | — | — | — | 대표 활동 타임라인 | 표의 22개가 dev 에서 한 번도 안 찍힘(`org.*` 7 · `task_comment.delete` · `task.share_revoke` · `project_note.delete` · `plan.upgrade` · `subscription.stripe_checkout` · `addon.apply` · `email_account.disconnect` · `file.trash_empty` · `kb.share_revoke` · `kb.share_bundle_revoke` · `mail_domain_rule.update` · `payroll.person_delete` · `business.storage_change` · `data_export.request`) | 위와 같음 | comm labels.txt vs dball.txt |
| 보관기간 | 감사 행 수명 | 업무 판단에 충분한 기간 | **불완전 기록(짧음)** | `config/plans.js` audit_log_retention_days | — | — | — | 지연·패턴 분석은 몇 달 치 필요 | Free 30일 · Starter 90일 · Basic 365 · Pro 3년 · Enterprise 7년 · 플랫폼 행 7년. **Free/Starter 워크스페이스는 30/90일 뒤 감사가 지워진다**(APPLY=1 일 때). 업무 자동화가 감사를 근거로 쓰면 무료 고객은 «한 달 전 일» 을 모름 | 업무 판단용 원장(업무 이벤트)은 감사와 분리하고 별도 보관 규칙 | 최근 30일 retain 일수 분포: 365일 21,040 · 2555일 20,221 · 1095일 9,289 · 90일 375 · 30일 69 · NULL 152(보존) · dev 는 RETENTION_PURGE_APPLY 없음 → 매일 report 만 |
| 보관 정리 | 매일 04:00 UTC 정리 회차 | 회차 결과 | **정상 기록** | audit_logs `retention.report`/`retention.purge` (`retentionPurge.js:110` — 유일한 직접 AuditLog.create, 가드 auditentry 0/0 통과) | user_id NULL = 시스템 | 결과 JSON | — | — | 정리 자체가 감사를 지운다 → 지운 행 내용은 남지 않음(개수만) | — | report 1,568 · purge 1,473(시험) · 최신 2026-12-07 04:00 |
| 활동 타임라인 | 대표가 «활동» 화면을 봄 | 6원장 병합 | **불완전 기록** | `event_stream.js:38-180` | `users.is_ai` 로 사람/AI 판정 | 상태 전이만(from/to) | entity_type/id | 진행·지연 판단의 통합 뷰 | 빠진 원장: client_stage_history · attendance_events · payroll_status_history · task_candidates · task_comments · email_messages · notifications · project_history_entries(프로젝트 뷰엔 있음) · push/email_logs. **외부 에이전트가 한 일은 사람으로 보인다** — 에이전트 감사의 user_id 가 지시한 사람이고, AI 표시는 new_value JSON 안에만 있는데 event_stream 은 new_value 를 읽지 않음. acting_for_user_id 칸도 안 읽음 | 통합 스트림에 actor_kind·via 를 싣고 빠진 원장 추가 | `event_stream.js:58-72` select 칸에 new_value·acting_for_user_id 없음 |
| 외부 AI 에이전트(MCP·ChatGPT·Claude) | 쓰기 도구 38종 실행 | «에이전트가 했다» + 지시한 사람 + 성공/실패 | **정상 기록(원장 1행)** + **불완전(도메인 행)** | `agent/execute.js:34-49` → audit `agent.<도구>` | user_id = 지시한 사람, `new_value.acting_for.{provider,client_id,grant_id,permission_basis}` | args(120자 넘는 글은 길이만) · result.ok/code | target_type/id(도구별 매핑 `execute.js:219-231`) | AI 가 한 일 구분·재실행 | 성공·실패 **둘 다** 남음(좋음). 단 ① acting_for 가 **JSON 안**이라 칸 질의 불가 ② 읽기 도구도 전부 기록(search_mail 980·list_mail_accounts 835) → 소음 ③ 도메인 행(task.create 등)의 `via` 가 경로마다 다름 — 아래 | acting_for 를 칸으로 승격, 읽기 도구는 별도 집계 | 90일 provider별 ok/fail: local 2,287/361 · cue 466/117 · openai 460/365 · chatgpt 422/221 · service 24/196 · claude 25/60 · fable 4/0 |
| 외부 AI 에이전트 | 에이전트가 일정 만듦 | event.created 가 «에이전트» 표시 | **기록 오류** | `services/actions/event_actions.js:278` | `via: actor.kind==='cue'?'cue':'user'` — 외부 에이전트도 **'user'** | 제목·시각 | calendar_event | — | agent.create_event 직후 3초 안 event.created 184건 전부 via='user'. 일정 본행(calendar_events.created_via='agent')은 맞음. event.updated 는 via='agent'(제공자 없음) — 업무·문서·폴더는 'agent:chatgpt' 형식 → 세 가지 표기 | event_actions 도 task_actions 의 via 헬퍼(`task_actions.js:589-594`) 사용 | 쿼리 §4-⑤ |
| 외부 AI 에이전트 | 업무·프로젝트·문서·폴더 생성/수정 | 도메인 행에 via | **정상 기록** | task_actions.js:589 · folder_actions.js:28 · post/project actions | `via:'agent:<provider>'`, `agent_grant_id` | 있음 | task/project/post | — | `via` 키를 다른 뜻으로도 씀: post.create via='user' 4,089 · file.upload via='editor_image' · intake.case_create via='intake_review' · task.request_to_assigned via='script:…' — **«채널» 과 «출처 화면» 이 한 키에 섞임** | `channel`(사람/AI/시스템) 과 `source`(화면/스크립트) 분리 | §4-④ via 분포 |
| 서버 연결 열쇠(상황판 AI) | service 제공자로 업무 생성·취소 | AI 사용자 표시 | **정상 기록** | agent.* + task.create | user_id = 워크스페이스 AI 사용자(is_ai=1, role 'ai') | — | — | — | 외부 OAuth 에이전트(user_id=사람)와 표기 방식이 반대 | — | is_ai 사용자 감사 90일: agent.create_task 126 · agent.cancel_task 94 · task.create 12 · task.cancel 7 · auth.login_failed 5 |
| Cue 업무 자동 실행 | 담당=Cue 업무 처리 | 누구 권한으로 했나 | **정상 기록** | `cue_task_executor.js:57-62` → audit `cue.task_*` | user_id = Cue, **acting_for_user_id 칸 = 위임자** | value | task | 완료 근거 | 칸 acting_for_user_id 를 쓰는 곳이 **여기 하나뿐**(전체 13행) — 에이전트는 JSON, 앱 안 Cue 도구는 user_id=사람. AI 주체 표기 3벌 | AI 주체 표기 1벌로 | acting_for_user_id 있는 행: cue.task_executed 12 · cue.task_skipped_limit 1. 최신 2026-10-22(그 뒤 0) |
| 앱 안 Cue 대화 | Cue 답변·무응답 | 답한 기록 | **정상 기록** | audit `cue.message`·`cue.no_reply`(Message 대상) | user_id = Cue | — | conversation(메시지) | 대기 업무 발견 | — | — | 90일 cue.message 138 · cue.no_reply 17 (최신 11-25) |
| 앱 안 Cue 도구(카드 실행) | Cue 가 업무 만들기·수정 | Cue 가 했다 | **불완전 기록** | agent.* (provider 'cue') + task.create via 'agent:cue' | user_id = **사람**(세션) | — | — | — | Cue 가 했는지 사람 했는지 user_id 로는 못 가름 — JSON 을 열어야 함 | 위와 같음 | provider cue ok 466 / fail 117 |
| 에이전트 연결 | 동의·해제 | 연결 수명 | **정상 기록** | `agent_grant.create/revoke`·`agent_client.register` | agent_client.register 는 user_id NULL(동적 등록, 무인증) | — | business | — | — | — | agent_grants 90행(살아 있는 것 4) · agent_clients 54 · agent_client.register 513(NULL user) |
| 백그라운드 작업 공통 | cron 이 바꾼 것 | 시스템이 했다 + 실행 회차 성공/실패 | **미기록(대부분)** | pm2 로그만(`/opt/planq/logs/dev-backend-out.log`, 하루 단위 회전) | 감사에 남는 경우 user_id NULL — 그러나 NULL 은 **게스트·서명자·무인증 요청과 구분 불가** | — | — | 자동화 엔진이 «cron 이 처리했는가» 를 알아야 함 | 실행 회차 기록 표 없음(retention 만 예외). 실패는 `console.warn` 뿐. 자정 묶음은 setTimeout 체인이라 그 시각에 프로세스가 내려가 있으면 그날 회차를 건너뛰고 아무 기록도 없음 | `job_runs`(작업·시작·끝·결과·건수·오류) 표 1개 | 아래 §3-b 표 · user_id NULL 상위: booking.request 566/566 · client.stage_change 502/572 · task.action_fulfilled 500/521 · signature.sign 207/207 · task.create 112/2,125 |
| 청구서 연체 표시(cron) | 마감 지난 청구서를 overdue 로 | 상태 이력 | **미기록** | `overdue_handler.js:58-59` `invoice.update({status:'overdue'})` — InvoiceStatusHistory·감사 없음 | — | 없음 | invoice | 지연 판단 핵심 | dev 에 overdue 청구서 13건인데 invoice_status_history 의 overdue 는 1건(사람이 바꾼 것) | 상태 전이 단일 함수로 이력 기록 | `SELECT COUNT(*) FROM invoices WHERE status='overdue'`=13 · history to_status='overdue' 1 |
| 반복 업무 생성(cron) | 매일 회차 생성·못 한 회차 넘김 | 업무 생성 + 시스템 주체 | **불완전 기록** | TaskStatusHistory(actor NULL) · 감사 task.create 없음 | actor_user_id NULL | — | task | 신규 업무 | 감사 원장엔 안 남음 → 활동 «audit» 소스에서 안 보임(task 소스엔 보임) | — | `recurringTaskGenerator.js:239,384-410` · 오늘 00:00 회차 ok 5 |
| 업무 후보 정리(cron 03:00 KST) | 30일 숨김·90일 거절 삭제·60일 숨김 삭제 | 삭제 기록 | **미기록** | `candidateCleanup.js` 감사 0 | — | — | task_candidate | 후보 처리 근거 | 후보가 사라진 이유를 모름 | 정리 회차 기록 | task_candidates pending 9 · registered 10 · rejected 0 |
| 체험·구독 cron | 체험 종료·강등 | 플랜 이력 | **정상 기록** | business_plan_history (`trial.js:193`, `billing.js`) | changed_by | from/to plan | business | — | — | — | 사유별: trial_start 93 · trial_end 65 · downgrade 45 · refund 24 · admin_adjust 14 · upgrade 6 · expire 3 |
| 근무 자동 마감(cron 매시 5분) | 퇴근 안 누른 기록 닫기 | 근태 이벤트 | **정상 기록** | attendance_events | — | — | — | — | — | — | `attendanceAutoClose.js` |
| 계정 익명화(cron) | 탈퇴 유예 끝난 계정 익명화·개인 문서 삭제 | 삭제 기록 | **미기록** | `accountAnonymize.js` 감사 0 (Post.destroy·KbDocument.destroy 등) | — | — | — | — | 되돌리기 어려운 삭제인데 원장에 회차가 없음 | — | grep logAudit 0 |
| 메일 IMAP(cron 3분 + IDLE) | 메일 받아 스레드에 붙임 | 수신 | **정상 기록(본행)** | email_messages(본행이 곧 기록) · 감사 3곳 | — | — | thread·client | 신규 업무 발견 | 중복 방지가 앱 쪽 `findOne(message_id)` 뿐 — DB 유일 제약 없음(동시 두 회차면 중복 가능) | `(business_id, message_id)` UNIQUE | `emailImapCron.js:804-806` · SHOW INDEX email_messages Non_unique=0 → PRIMARY 만 |
| 구글 캘린더 역방향(cron 매분) | 구글에서 고친 일정 반영 | 변경 + 출처 | **검증 필요** | audit `event.reverse_sync`(`calendarReverseSync.js:444-450`) | user_id = 연결 주인 | before/patch | calendar_event + gcal_event_id | — | dev 연결 0이라 한 번도 안 찍힘. 코드 주석: 운영 누적도 0건이었던 적 있음 | 운영에서 행수 확인 | dev external_connections 0 · gcal_links 0 |
| 구글 캘린더 보내기 | PlanQ → 구글 | 보냄/실패 | **검증 필요** | audit `calendar.push_to_gcal`(routes/calendar.js) | — | — | — | — | dev 0건 | — | — |
| 구글 드라이브 미러 | 드라이브 변경 반영 | 동기화 로그 | **정상 기록** | gdrive_sync_logs | — | action·reason | file_id·gdrive_file_id | — | 90일 skip 1,926 · rename 69 · trash 64 · unmirror 63 | — | — |
| Stripe 웹훅 | 결제 성공 통지 | 수신 기록·중복 방지 | **불완전 기록** | 착지점 `billing.markPaymentPaid` 가 감사 기록 · 웹훅 수신 자체는 기록 없음 | — | — | payment | 결제 완료 근거 | Stripe event.id 저장·중복 검사 없음 — `payment.status==='pending'` 검사로만 멱등. 서명 실패·모르는 이벤트 유형은 흔적 없음(주석 `audit-exempt`) | 웹훅 수신표(event_id UNIQUE) | `routes/stripeWebhook.js:12-40` |
| 메일 발송 | 시스템 메일 | 보냄/실패/건너뜀 | **정상 기록** | email_logs (template·status·related_entity·initiated_by) | initiated_by | — | related_entity 일부만 채움 | 발송 완료 근거 | related_entity_id 가 대부분 빈칸: notify:task 3,048 중 0 · signature_request 4,780 중 0 · notify:event 1,525 중 0 → 어느 업무 알림인지 못 이음 | related_entity 채우기 | §4-⑦ |
| 푸시 발송 | 푸시 | 보냄/실패 | **불완전 기록** | push_logs | user_id | — | **업무 연결 키 없음**(category·payload_title 만) | — | category 가 거의 NULL(57,763+1,791 중 NULL) | category·entity 채우기 | §4-⑦ |
| SNS 발송 | 글 승인·발송 | 상태 이력 | **정상 기록** | social_post_logs | user_id | from/to | post_id | — | 플랫폼 마케팅용 — 업무 자동화 무관 | — | create 26 · approve 8 · cancel_by_unpublish 23 |
| AI 호출 비용 | LLM 호출마다 | 호출·토큰·비용 | **정상 기록(집계)** | ai_usage_daily(`aiBudget.js record`, 12-05 시작) · cue_usage(월 합계) | user_id·business_id(AsyncLocalStorage) | — | **업무 연결 없음**(용도 purpose 만) | 비용 산정 | 호출 단위 기록이 아님 — 어느 업무/대화에 쓴 비용인지 모름. ai_usage_daily 는 12-05 부터라 30일 치가 없음. cue_usage `agent_tool` 은 횟수만(토큰 0) | 자동화 엔진 호출에 purpose 를 따로 주면 됨(새 표 불필요) | §4-⑥ |
| 실시간 신호 | 입력 중·문서 동시 편집·읽음 | — | **기록 불필요(대부분)** | Socket.IO 92종 | — | — | — | 아래 §3-c | — | — | — |

### 3-b. 백그라운드 작업 전수 (server.js 기준)

| 작업 | 주기 | 하는 일 | 쓰는 표 | 실행 기록 |
|---|---|---|---|---|
| 자정 묶음(`scheduleNextMidnight`, 서버 시각 00:00 = KST 09:00) — 아래 22개를 차례로 | 매일 | | | **pm2 로그만** |
| ├ task_snapshot | | 업무 일일 스냅샷 | task_daily_progress | 로그 |
| ├ seoWorkspacePages.sweepIneligible · seoArtifacts · landing_visits prune · cue-question prune | | 공개 페이지 내리기·사이트맵·방문/질문 정리 | businesses·landing_* · cue_question_* | 로그 |
| ├ billing.runDailyBillingCron · trial.runDailyTrialCron | | 구독 연체·강등·체험 종료 | subscriptions·businesses·payments | business_plan_history + 감사 일부 |
| ├ providerCredit.runCreditAlerts · monthlyReport(1일) · workspaceHolidays | | 크레딧 경보·월 보고·공휴일 채움 | provider_credits·reports·workspace_holidays | 로그 |
| ├ recurring_invoice · contractBilling retry · clientSubscriptionBilling | | 정기 청구서·계약서→청구서·구독 청구 발행 | invoices(idempotency_key)·email_logs·bill_events | bill_events created · 감사 없음 |
| ├ recurringTaskGenerator.runDailyRecurringTaskGen | | 반복 업무 회차 | tasks·task_status_history | 상태 이력(actor NULL) |
| ├ workspacePurge · uploadCleanup · contentTrash | | 지운 워크스페이스·임시 업로드·휴지통 만료 | files·posts 등 | workspacePurge·contentTrash 감사 1곳씩 |
| ├ mailFollowUpCron | | 답 없는 보낸 메일 알림 | notifications | 로그 |
| ├ accountAnonymize | | 탈퇴 계정 익명화 | users·posts·kb·files | **없음** |
| ├ overdue_handler | | 청구서 overdue 표시·독촉 제안 알림 | invoices.status·meta · notifications | **상태 이력 없음** |
| ├ guestContactCleanup · workspaceInquiry.purgeOld · shareTokenCleanup · shareExpiryNotify | | 보관기간 삭제·공유 만료 알림 | guest·inquiry·share 토큰 | 로그 |
| └ cueTaskRecovery | | 갇힌 Cue 업무 재실행(+부팅 2분 뒤 1회) | tasks · audit cue.* | 감사(cue.*) |
| retentionPurge | 매일 04:00 UTC | 감사·휴지통 보관 정리(기본 리포트) | audit_logs | **감사 retention.*** |
| weeklyReviewCron | 매시 0분 | 주간 보고 박제 | weekly_reviews | 로그 |
| reportUnitCron | 매시 7분 | 주/월 보고서 확정 | report_units | 로그 |
| calendarReminderCron | 5분 | 일정 임박 알림 | notifications | 로그 |
| booking cron | 15분 | 끝난 상담 예약 → 상담 원장 1행 | client_interactions | 본행 |
| attendanceAutoClose | 매시 5분 | 퇴근 안 누른 기록 마감 | attendance_days·events | attendance_events |
| calendarReverseSyncCron | 매분 | 구글 → PlanQ 일정 | calendar_events | 감사 event.reverse_sync |
| gdriveWatchCron | 30분(setInterval) | 드라이브 watch 채널 갱신·공백 메우기 | business_cloud_tokens·files | gdrive_sync_logs |
| emailImapCron | 3분 tick · 5분 IDLE 재조정 · 04:40 스팸 비우기 | 메일 수신 | email_* | 본행 · mail.spam_purge 감사(63) |
| emailFaqCluster | 매일 04:10 KST | 메일 FAQ 묶기 | email_faq_suggestions | 로그 |
| wikiQuestionCluster | 월 05:00 KST | 위키 미답변 질문 묶기 | help_question_logs | 로그(`wiki.question_cluster_run` 감사 코드는 있으나 0건) |
| cueKnowledge | 월 05:20·05:40 · 매일 04:50 | Cue 지식 채굴 | cue_knowledge | 로그 |
| candidateCleanup | 매일 03:00 KST | 업무 후보 만료 | task_candidates | **없음** |
| driveCache | 1시간 | 드라이브 내려받기 캐시 정리 | 디스크 | 로그 |
| exportJobWorker | 30초 · 6시간 | 내보내기 작업 · 만료 정리 | export_jobs | export_jobs 행 상태 |
| invoiceDelivery.sweepStaleDeliveries | 부팅 20초 · 5분 | 죽은 «보내는 중» 정리 | invoices | bill_events |
| recurringTask.runMissedOccurrenceCleanup | 1시간 | 못 한 회차 넘김 | tasks | 상태 이력 |
| unreadEscalationCron | 1분 | 미읽음 알림 메일 에스컬레이션 | notifications·email_logs | email_logs(unread_escalation 2,044) |
| socialSender | 2분(SOCIAL_PUBLISH_ENABLED 일 때) | SNS 발송 | social_posts | social_post_logs |
| taskExtractorScheduler | 메시지 60초 디바운스 + 매분 fallback | 대화 → 업무 후보 추출 | task_candidates | 본행(extracted_at) · cue_usage task_extraction |
| aiBudget 새로고침 | 60초 | 오늘 AI 지출 합 다시 맞춤 | ai_usage_daily·ai_budget_alerts | ai_budget_alerts |
| ephemeralStore sweeper | 60초 | 임시 토큰 만료 정리 | ephemeral_tokens | 없음 |

오늘 dev 자정 회차 로그(실측): daily-snapshot created 632 · recurring-task ok 5 · overdue total 13(asked 2) · recurring-invoice 0 · client-subscription due 0 · retention report null_stamp 152.

### 3-c. 실시간(Socket.IO) — 휘발 이벤트 중 업무 판단에 쓸 만한 것

이름 92종(정적 문자열 기준). 대부분은 DB 변경의 «다시 읽어라» 신호라 원천이 이미 DB 에 있다(task:updated, invoice:updated, mail:new …). **저장되지 않는 것**만 추리면:

| 이벤트 | 지금 저장? | 업무 판단 가치 |
|---|---|---|
| `conversation:typing`(chatTyping.js) | 아니오 | 낮음 — 응답 대기 판단은 메시지 시각으로 충분 |
| `post:presence`(postPresence.js, 문서 동시 편집자) | 아니오(메모리) | 중 — «문서를 실제로 손대고 있다» = 진행 신호. 저장본은 post_revisions 로 대체 가능 |
| `conversation:read`/`self-read` | conversation_participants.last_read_at 으로 저장 | 높음 — 고객이 읽었는지·답 대기 |
| `notification:read` | notifications.read_at 저장 | 중 |
| `focus:updated` | focus_sessions 저장(403행) | 높음 — 업무별 실제 작업 시간 |
| `candidates:created`·`candidate:new` | task_candidates 저장 | 높음 |
| `server:build`·`workspace:switched` | — | 불필요 |

## 4. dev DB 실측 (쿼리 그대로)

DB 접속: `cd /opt/planq/dev-backend && MYSQL_PWD=… mysql -u planq_admin planq_dev_db -e "…"`

① 원장 규모
```sql
SELECT COUNT(*), MIN(created_at), MAX(created_at), SUM(created_at>=NOW()-INTERVAL 90 DAY) d90,
       SUM(acting_for_user_id IS NOT NULL) actfor, SUM(user_id IS NULL) nouser, SUM(retain_until IS NULL) noret
FROM audit_logs;
-- 117118 | 2026-04-14 07:18:53 | 2026-12-07 04:40:00 | 110757 | 13 | 11960 | 152
SELECT DATE_FORMAT(created_at,'%Y-%m') m, COUNT(*) FROM audit_logs GROUP BY m;
-- 04:77 05:423 06:242 07:717 08:975 09:10393 10:44450 11:48170 12:11671
```

② action 분포(90일) — 648 조합 / 597 action
```sql
SELECT action, target_type, COUNT(*), MAX(created_at), SUM(user_id IS NULL), SUM(acting_for_user_id IS NOT NULL)
FROM audit_logs WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY action,target_type ORDER BY COUNT(*) DESC;
```
상위: auth.login 37,039 · post.create 4,614 · file.upload 4,295 · file.delete 2,603 · file.purge 2,536 · event.created 2,365 · task.create 2,125 · post.update 1,876 · retention.report 1,457 · signature.request 1,405 · retention.purge 1,367 · post.delete 1,346 · record.update 1,083 · event.updated 1,074 · file_folder.create 1,063 · agent.search_mail 980 · guest_link.create 941 · platform_settings.update 873 · message.create 864 · agent.list_mail_accounts 835 · … task.update 642.
접두어별 action 수: agent 106 · task 49 · project 26 · invoice 26 · payroll 25 · client 25 · file 23 · mail 22 · post 21 · attendance 21 · business 20 · cue 17 …

③ 대상 이름 대소문자 갈림
```sql
SELECT CAST(target_type AS BINARY) tt, COUNT(*), LEFT(GROUP_CONCAT(DISTINCT action),300)
FROM audit_logs WHERE created_at>=NOW()-INTERVAL 90 DAY
  AND LOWER(target_type) IN ('task','post','user','message','guestlink','guest_link','platform_setting','platform_settings','business','conversation') GROUP BY tt;
-- User 38722 / user 14 · Post 1422 / post 10445 · Task 6 / task 6150 · Message 1122 / message 224
-- GuestLink 1456 / guest_link 14 · Business 3 / business 6277 · Conversation 11 / conversation 885
-- platform_setting 883 / platform_settings 3
```

④ via 분포
```sql
SELECT action, JSON_UNQUOTE(JSON_EXTRACT(new_value,'$.via')) v, COUNT(*) FROM audit_logs
WHERE created_at>=NOW()-INTERVAL 90 DAY AND JSON_EXTRACT(new_value,'$.via') IS NOT NULL GROUP BY action, v ORDER BY 3 DESC LIMIT 40;
-- post.create user 4089 · event.created user 2365 · task.create user 1890 · kb.document_create user 443
-- file.upload editor_image 336 · task.update_fields agent:chatgpt 155 · intake.case_create intake_review 110
-- task.create agent:cue 69 · task.update_fields agent:local 63 · task.create agent:openai 56 · event.updated cue 37 …
SELECT JSON_UNQUOTE(JSON_EXTRACT(new_value,'$.acting_for.provider')) p, JSON_EXTRACT(new_value,'$.result.ok') ok, COUNT(*)
FROM audit_logs WHERE action LIKE 'agent.%' AND created_at>=NOW()-INTERVAL 90 DAY GROUP BY p, ok;
-- local 2287/361 · cue 466/117 · openai 460/365 · chatgpt 422/221 · service 24/196 · claude 25/60 · fable 4/0 · test 0/35 · anthropic 1/0
SELECT action, COUNT(*), MAX(created_at) FROM audit_logs WHERE acting_for_user_id IS NOT NULL GROUP BY action;
-- cue.task_executed 12 (2026-10-22) · cue.task_skipped_limit 1
SELECT a.action, COUNT(*) FROM audit_logs a JOIN users u ON u.id=a.user_id AND u.is_ai=1
WHERE a.created_at>=NOW()-INTERVAL 90 DAY GROUP BY a.action;   -- users.is_ai=1: 307명
-- cue.message 138 · agent.create_task 126 · agent.cancel_task 94 · cue.no_reply 17 · task.create 12 · task.cancel 7 …
```

⑤ 에이전트 일정 생성 직후 도메인 행의 via
```sql
SELECT b.action, JSON_UNQUOTE(JSON_EXTRACT(b.new_value,'$.via')) via, COUNT(*)
FROM audit_logs a JOIN audit_logs b ON b.business_id<=>a.business_id AND b.user_id<=>a.user_id AND b.id<>a.id
  AND b.action NOT LIKE 'agent.%' AND b.created_at BETWEEN a.created_at - INTERVAL 3 SECOND AND a.created_at
WHERE a.action IN ('agent.create_event', …15개 쓰기 도구) AND JSON_EXTRACT(a.new_value,'$.result.ok')=true
  AND a.created_at>=NOW()-INTERVAL 90 DAY GROUP BY b.action, via ORDER BY 3 DESC;
-- event.created user 184 ← 외부 에이전트인데 'user' · event.updated cue 86 · event.updated agent 16
-- file_folder.create agent:local 155 · task.create agent:openai 82 · post.update agent:chatgpt 49 …
```

⑥ AI 비용
```sql
SELECT source, provider, SUM(calls), SUM(blocked_calls), SUM(tokens_in), SUM(tokens_cached), SUM(tokens_out), ROUND(SUM(cost_usd),4)
FROM ai_usage_daily WHERE usage_date>=CURDATE()-INTERVAL 30 DAY GROUP BY source, provider WITH ROLLUP;
-- backend/openai 1,230 호출(막힘 60) · 입력 2,678,685(캐시 1,670,528) · 출력 90,196 · $2.1943
-- qnote/openai 40 호출 · $0.0047 → 합계 1,270 호출 · $2.1990  (★ 장부 시작 2026-12-05 — 실제로는 3일 치)
-- 날짜별: 12-05 329호출 $1.5569 · 12-06 673 $0.6393 · 12-07 268 $0.0027
-- 용도별 상위: kb_answer gpt-5.1 112호출 $0.871 · kb_answer gpt-5-mini 9 $0.636 · generic gpt-5.1 31 $0.295 · video_youtube_meta 30 $0.274 · embed 937 $0.005
SELECT `year_month`, SUM(action_count), SUM(token_input), SUM(token_output), ROUND(SUM(cost_usd),4) FROM cue_usage GROUP BY `year_month`;
-- 2026-12(7일) 107회 · 1,559,181/13,917 토큰 · $0.6787
-- 2026-11 994회 · 1,712,544/94,807 · $1.7458
-- 2026-10 1,290회 · 2,488,362/175,240 · $2.2097
-- 11~12월 기능별: agent_tool 459(토큰 0) · kb_embed 278 · answer 149 $0.748 · help 91 $1.089 · ai_task_create 38 $0.551 · thread_summary 35 · task_extraction 30 $0.009
```
→ **Phase 5 비용 기초 숫자**: 최근 30일(11-07~12-07) 근사 = cue_usage 11월 후반+12월 ≈ 월 $1.7~2.4, 호출 ~1,000/월(dev, 시험 포함). 업무 추출(task_extraction) 1회 ≈ $0.0003, 대화 요약(thread_summary) 1회 ≈ $0.0003, ai_task_create 1회 ≈ $0.0145. 호출 단위 기록이 없어 «업무 1건당 비용» 은 직접 못 잼.

⑦ 발송 기록
```sql
SELECT template, status, COUNT(*), MAX(created_at), SUM(related_entity_id IS NOT NULL) FROM email_logs
WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY template,status ORDER BY 3 DESC LIMIT 40;
-- notify:feedback skipped 41,138(연결 40,719) · signature_request 4,780(연결 0) · notify:task 3,048(연결 0)
-- unread_escalation 2,044(0) · notify:event 1,525(0) · invite 792(0) · invoice sent 44(21) …
SELECT category, status, COUNT(*) FROM push_logs WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY category,status;
-- NULL skipped 57,763 · NULL sent 1,791 · message skipped 143 · NULL expired 23
SELECT direction, action, COUNT(*) FROM gdrive_sync_logs WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY direction, action;
-- drive_to_planq skip 1,926 · rename 69 · trash 64 · unmirror 63
```

⑧ 기타
```sql
SELECT COUNT(*) FROM invoices WHERE status='overdue';                         -- 13
SELECT to_status, COUNT(*) FROM invoice_status_history GROUP BY to_status;    -- sent 88 · paid 41 · partially_paid 47 · canceled 8 · overdue 1
SELECT status, COUNT(*), MAX(extracted_at) FROM task_candidates GROUP BY status;  -- pending 9 (12-07) · registered 10 (06-05)
SELECT COUNT(*), MAX(created_at) FROM notifications;                          -- 57,686 (90일 54,766)
SELECT event_type, COUNT(*) FROM bill_events WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY event_type; -- created 8,472 · sent 83 · paid_full 49 · paid_partial 44 · tax_issued 39 · overdue 2
SELECT SUBSTRING_INDEX(idempotency_key,':',1), COUNT(*) FROM invoices WHERE idempotency_key IS NOT NULL GROUP BY 1; -- post-terms 93 · sub 7 · proj 1
SELECT DATEDIFF(retain_until, created_at) d, COUNT(*) FROM audit_logs WHERE created_at>=NOW()-INTERVAL 30 DAY GROUP BY d; -- 365:21040 · 2555:20221 · 1095:9289 · 90:375 · 30:69
```
가드: `node scripts/guard-invariants.js --category=auditentry` → ✓ 0 / 베이스 0.

### 중복 방지 키·재처리 (조사 ⑦)
| 곳 | 방식 | DB 가 막나 |
|---|---|---|
| 청구서 `invoices.idempotency_key` | `post-terms:<id>`·`sub:…`·`proj:…` | UNIQUE(`invoices_idempotency_key`) — 예 |
| 계약서→청구서 `post_billing_terms.invoice_id` | 문서당 1건 | UNIQUE — 예 |
| 설문 회차 `survey_issues.idempotency_key` | 사건당 1회 | UNIQUE — 예 |
| 환불 Stripe `planq-refund-<payment.id>` | Stripe 쪽 멱등 키 | Stripe 가 막음 |
| 에이전트 쓰기 `agent_idem`(ephemeral_tokens) | 키 > 확인 토큰+지문 > 파라미터 지문, 10분 · 상태 도구는 60초 잠금 | 예(setIfAbsent) — 재실행은 `replayed:true` 로 감사에도 남음 |
| 구글 일정 링크 | `uniq_event_target_conn` | 예 |
| 메일 수신 | `findOne(message_id)` | **아니오**(앱 검사만) |
| Stripe 웹훅 | payment.status==='pending' 검사 | **아니오**(event.id 저장 없음) |
| 상담 예약 → 상담 원장(15분 cron) | 코드 멱등 | 확인 못 함(UNIQUE 없음 — client_interactions 는 PRIMARY 만) |
| 업무 추출(디바운스 60초 + 매분 fallback) | 코드 | 확인 못 함 |
| 순서 보장 | 감사·이력 모두 `created_at`(초 단위 datetime) 정렬 — 같은 초 안 순서는 id 로만 | — |

## 5. 정리

### 문제점 상위 5
1. **«누가 했나» 표기가 4벌** — ① 사람: user_id ② Cue 자동 실행: user_id=Cue + `acting_for_user_id` 칸(13행뿐) ③ 외부 에이전트·앱 안 Cue 도구: user_id=**사람** + `new_value.acting_for` JSON ④ 서버 열쇠: user_id=AI 사용자. 시스템(cron)·게스트·서명자는 모두 user_id NULL 로 구분 불가. 통합 타임라인(event_stream)은 `users.is_ai` 만 봐서 **외부 에이전트가 한 일을 사람이 한 일로 보여 준다**.
2. **백그라운드 작업 30여 개의 실행 기록이 pm2 로그뿐**(retention 하나만 감사에 남김). cron 이 바꾼 상태 중 청구서 overdue 표시(13건 중 이력 0)·업무 후보 만료 삭제·계정 익명화 삭제는 원장 어디에도 안 남는다. 자정 묶음은 setTimeout 체인이라 놓친 회차도 흔적 없음.
3. **action·대상 이름 규칙이 없음** — 597개 action, 동사형·과거형 혼재, 대상 이름 대소문자 7쌍, `via` 키 하나에 «채널(사람/에이전트)» 과 «출처 화면» 이 섞임, 에이전트 일정 생성의 도메인 행은 `via:'user'`(기록 오류). 자동화가 이름으로 분류하면 틀린다.
4. **감사 원장은 업무 판단용으로 짧고 느리다** — Free 30일·Starter 90일 보관(APPLY 켜면 삭제), action 칼럼 인덱스 없음, 대상에 project_id·client_id 없음, fire-and-forget 이라 실패 시 경고 로그 한 줄로 유실.
5. **코드에 있는 감사 action 103개가 dev 에 한 번도 안 찍힘**(활동 화면 «관리 행위» 표 130개 중 22개 포함) — 시험이 안 탄 것인지 끊긴 것인지 모른다. 외부 연동 쪽 중복 방지는 메일 수신·Stripe 웹훅이 DB 제약 없이 앱 검사만.

### 자동화에 바로 쓸 수 있는 데이터
- `agent.*` 감사(성공·실패·제공자·대상) — «AI 가 한 일» 목록, 실패 재시도 판단
- `cue.task_*`(acting_for 칸) — Cue 업무 처리 결과
- task_status_history · project_status_history · invoice_status_history(사람이 바꾼 것) · bill_events · business_plan_history · client_stage_history
- conversation_participants.last_read_at · notifications.read_at · focus_sessions(업무별 작업 시간) · task_candidates(extracted_at·status)
- email_logs(발송 성공/실패 — 운영에서) · gdrive_sync_logs
- ai_usage_daily(용도·모델·사용자·워크스페이스별 일 합계)

### 추가 수집 필요 데이터
- 감사 행의 **주체 종류 칸**(user/cue/agent/service/system/guest) + 위임자 칸 하나로 통일
- 감사 행의 **project_id·client_id**
- **작업 실행 기록 표**(작업명·시작·끝·성공/실패·처리 건수·오류)
- cron 이 바꾼 상태의 이력(청구서 overdue, 후보 만료, 익명화)
- email_logs.related_entity · push_logs.category/entity 채우기
- Stripe 웹훅 수신 기록(event_id UNIQUE)
- AI 호출의 대상 연결(업무/대화 id) — 업무 1건당 비용 산정용

### 개선 우선순위
| 우선 | 항목 | 난이도 | 위험 |
|---|---|---|---|
| 높 | 주체 표기 통일(actor_kind 칸 + 위임자 칸) · event_stream 이 그것을 읽게 | 중(호출부 185파일이지만 헬퍼 3개에서 채움) | 중 — 감사 스키마 변경(운영 마이그레이션·Fable gate 대상) |
| 높 | 작업 실행 기록 표 + 자정 묶음 각 단계 기록 | 하 | 하 |
| 높 | event_actions via 기록 오류 수정(task_actions 헬퍼 재사용) | 하 | 하 |
| 중 | action·대상 이름 사전 + 가드(새 이름만 검사하는 래칫) | 중 | 하 |
| 중 | 업무 판단용 이벤트를 감사 보관기간과 분리 | 중 | 중(보관 약속·개인정보처리방침과 묶임) |
| 중 | overdue·후보 만료·익명화에 이력 기록 | 하 | 하 |
| 낮 | email_messages (business_id, message_id) UNIQUE · Stripe 웹훅 수신표 | 하~중 | 중(운영 중복 행 정리 선행) |
| 낮 | audit_logs (business_id, action, created_at) 인덱스 | 하 | 하(11만 행) |

## 6. 검증 못 한 항목과 이유
- 운영 숫자 전부 — 운영 접속 금지. dev 숫자는 e2e 시험이 섞여 실제 사용량이 아님.
- 감사 쓰기 실패 건수 — logAudit 실패는 pm2 로그 `[auditService]` 한 줄뿐인데 현재 로그(하루 회전)에 0건. 과거 유실 규모는 알 수 없음.
- 구글 캘린더 양방향·Gmail OAuth·드라이브 OAuth 실동작 — dev 연결 0.
- 메일·푸시 실제 발송 성공/실패 기록 — dev 는 거의 전부 skipped.
- 코드에만 있는 action 103개가 «끊긴 경로» 인지 «시험 안 탄 경로» 인지 — 경로별 실행이 필요(쓰기 금지라 못 함).
- 상담 예약 → 상담 원장 cron, 업무 추출 디바운스의 중복 방지 — 코드 판독만, 동시 실행 실측 못 함.
- Q Note(Python) 쪽 백그라운드·기록 — 범위 밖.
- AI 비용 30일 정확 합계 — ai_usage_daily 가 12-05 시작(3일 치), cue_usage 는 월 단위라 30일 경계로 못 자름.
