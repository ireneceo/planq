---
paths:
  - "dev-backend/models/**"
  - "dev-backend/scripts/migrate-*"
  - "dev-backend/sync-database.js"
  - "dev-backend/setup-*.js"
  - "docs/DATABASE_ERD.md"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# DB 테이블 목록·스키마 이력

## DB 테이블 (34개)

**기본 (13):** users, businesses, business_members, clients, conversations, conversation_participants, messages, message_attachments, tasks, files, invoices, invoice_items, audit_logs

**Q Talk / 프로젝트 (6):** projects, project_members, project_clients, project_notes, project_issues, task_candidates

**Q Task 워크플로우 (4):** task_comments, task_daily_progress, **task_reviewers**, **task_status_history** — `task_reviewers.seen_at`·`seen_tracked` + `tasks.revision_seen_at`(2026-12-07 «열어봄» 표시, 운영 `migrate-task-review-seen.js` 배포 슬롯, docs/TASK_REVIEW_SEEN_DESIGN.md)

**업무 참조·함께 하는 사람 (1):** **task_watchers** — `role` ENUM('watcher','collaborator') 기본 watcher · `actual_hours` DECIMAL(6,2) 기본 0(함께 하는 사람 본인이 적은 시간, 업무 실제 시간 합계에 안 들어간다). 2026-12-05 «함께 하는 사람» 이 같은 표의 role 행 — 볼 권한·실시간·반복·인계·흡수가 참조자 길을 그대로 탄다. 운영 `migrate-task-collaborators.js`(배포 슬롯). 설계 docs/TASK_COLLABORATORS_DESIGN.md

**파일 시스템 (3):** **file_folders**, **business_storage_usage**, **ops_capacity_log**

**Q docs (4):** document_templates, documents, document_revisions, document_shares, posts, post_attachments, post_categories

**Q docs 댓글 (1):** **post_comments** (2026-10-15 — 문서에 시간순으로 쌓이는 댓글. visibility internal(팀만)/shared(고객도 봄). 읽기 = 문서와 같은 `canReadPost`, 고객은 shared 만·쓰면 shared 강제, 공개 링크·PDF·검색엔 안 나간다. 쓰는 문 `post_actions.createComment/deleteComment` 한 곳, 실시간 `post:comment` 신호만, 알림 `doc_comment`(ENUM append)·`comment_mention`, 메일 없음. 운영 `migrate-post-comments.js`(배포 슬롯). 설계 docs/DOC_COMMENTS_DESIGN.md)

**프로젝트 연결 (1):** **project_refs** (2026-10-27 — 문서·파일을 소속 말고 다른 프로젝트에도 «연결». 소속(project_id)은 그대로 공개 범위 열쇠 · 연결은 보여 주는 자리만(원본 목록 술어로 거름) · entity_type 'post'|'file'|'kb'(문자열 — kb = Q info 2026-11-10, 다음 단계 'task') · 쓰는 문 `services/projectRefs.js` 한 곳 · 운영 `migrate-project-refs.js`(배포 슬롯). 설계 docs/PROJECT_REFS_DESIGN.md)

**Q docs 청구 조건 (1):** **post_billing_terms** (2026-10-23 — 문서당 1행, 서명이 모두 끝나면 이대로 청구서 초안. invoice_id UNIQUE = 만든 청구서. 운영 `migrate-post-billing-terms.js`(배포 슬롯). 설계 docs/CONTRACT_AUTO_INVOICE_DESIGN.md)

**Q docs 서명 (1):** **signature_requests** (2026-04-26 신규 — Phase A 서명 받기, polymorphic entity_type='post'|'document', OTP hash, 만료, audit)

**Q Bill 분할 (1):** **invoice_installments** (2026-04-26 신규 — Phase B 분할 청구, 회차별 status·결제마킹·세금계산서마킹·milestone_ref). **2026-06-13: cash_receipt_no/cash_receipt_at/cash_receipt_marked_by 3컬럼 추가 — 회차별 현금영수증 발급(세금계산서 회차 필드 미러).**

**Q Bill 첨부 (1):** **invoice_attachments** (2026-11-25 신규 — 청구서 첨부 파일·문서. file_id XOR post_id 가리키기만(CASCADE) · client_visible 기본 0 · 청구서당 20개 · UNIQUE(invoice_id,file_id)/(invoice_id,post_id). 판정 `services/invoiceAttachments` 한 곳 · 설계 `docs/INVOICE_ATTACHMENTS_DESIGN.md`).

**Q Bill 증빙 정정 (1):** **receipt_corrections** (2026-06-13 신규 — 수정세금계산서·증빙 취소 이력. 원 발행은 invoices/installments에 보존, 정정을 참조 이벤트로 기록. kind(tax/cash)·reason(부가세법 §70 6사유: clerical/amount_change/return/cancel/duplicate/other)·corrected_no·written_at·amount_delta. 유효상태(corrected/amended/canceled/correction_pending)는 receiptsDue에서 파생. 설계 docs/RECEIPT_CORRECTION_DESIGN.md. PlanQ는 홈택스/팝빌 자동발행 X — 외부 발행 후 마킹 추적)

> **Q Bill 청구서 ↔ 출처 연결 (2026-04-27):** `invoices.source_post_id INT FK posts(id)` — 계약/견적/SOW/제안 post 참조 (1:N, 한 출처로 여러 회차 청구 가능). `Invoice.belongsTo(Post, as: 'sourcePost')` association.
>
> **Q Bill 워크스페이스 청구 설정 (2026-04-27):** `businesses.default_due_days INT default 14`, `businesses.default_currency VARCHAR(3) default 'KRW'` — 청구서 발행 모달에서 자동 prefill. PUT `/api/businesses/:id/billing` 으로 인라인 편집 (`/business/settings/billing` 통합 설정).
> **청구서 기본값 추정 (2026-12-09):** `businesses.invoice_defaults_set_at DATETIME NULL` — 사람이 Q Bill 설정에서 통화·세금 다섯 칸을 정한 시각(NULL = 추정값). 새 워크스페이스·결제창 나라 변경·해외 백필은 `services/invoiceDefaults` 한 곳(해외 = USD·세금 없음 · 한국 = 모델 기본값). 운영 `migrate-invoice-defaults-set-at.js` → `backfill-overseas-invoice-defaults.js --apply`(배포 슬롯).
> **방별 Cue 답변 방식 (2026-12-09):** `conversations.cue_reply_mode ENUM('auto','draft') NULL` — NULL = 워크스페이스 `businesses.cue_mode` 따름 · «답하지 않음» 은 기존 `cue_enabled=false`. `businesses.cue_mode` 의 옛 `smart` 는 `auto` 로 읽는다(ENUM·데이터 그대로, PUT 은 auto|draft 만). 판정은 `services/cueReplyMode` 한 곳(오케스트레이터·GET/PUT `routes/conversation_cue.js` 같이 씀). 운영 `migrate-conversation-cue-reply-mode.js`(배포 슬롯 · 데이터 쓰기 없음).
>
> **Phase D+1 거래 시퀀스 (2026-04-27 신규):** `project_stages` 테이블 — project_id, order_index, kind ('quote'|'proposal'|'contract'|'invoice'|'tax_invoice'|'custom'), label, status ('pending'|'active'|'completed'|'skipped'), linked_entity_type/id, metadata, is_template_seeded. 자동 진행 엔진 (`services/projectStageEngine.js`) 이 entity 상태 기반 멱등 재계산. 4 템플릿 (fixed/subscription/consulting/custom) 자동 시드. GET `/api/projects/:id/transactions` 응답에 stages + next_action 포함.
>
> **Phase E 외화 결제 (2026-04-27 신규):** `businesses.swift_code VARCHAR(20)`, `bank_name_en VARCHAR(200)`, `bank_account_name_en VARCHAR(200)` — 외화 청구서 공개 결제 페이지에 자동 노출. 통화는 청구서별 (KRW/USD/EUR/JPY/CNY 5종), 입금 정보는 단일 (한국+SWIFT/영문 같이). 세금계산서 단계는 한국 사업자(`Client.is_business=true && country='KR'`)만 자동 활성.
>
> **Phase E 메일 (2026-04-27 신규):** `businesses.mail_from_name VARCHAR(100)`, `mail_reply_to VARCHAR(200)` — `"표시이름" <noreply@planq.kr>` 형식 자동. GET/PUT `/api/businesses/:id/mail` (`/business/settings/email`).
>
> **Phase E 알림 매트릭스 (2026-04-27 신규):** `notification_prefs` 테이블 — user × business × event_kind × channel × enabled. event_kind 7종 × channel 3종 = 21 토글. row 없으면 기본 ON (열린 문화), 명시적 OFF row 만 차단. `routes/notifications.isAllowed()` helper 발송 시점 검사.
> **앱 설치 권유 측정 (2026-12-15):** `app_nudge_states`(user_id × card ENUM desktop·phone·mobile_web UNIQUE · variant·surface·role_group · 처음/마지막 보임 · shown_days·ignore_streak · click·later 횟수 · snooze_until·stopped_at). business_id 없음 — 사람 단위, 본인 행만 읽고 씀. «설치했나» 판정은 `services/installedApps` 한 벌(카드·온보딩 install_app 같이). 라우트 `routes/app_nudge.js` · 상태 `services/appNudge` · 통계 `scripts/check-app-nudge.js` · 운영 `migrate-app-nudge.js`(배포 슬롯). 설계 `docs/APP_INSTALL_NUDGE_DESIGN.md`.
> **근무 시간 맞춤 알림 (2026-12-11):** `notification_work_hours`(user_id PK · enabled · timezone · schedule JSON · skip_holidays · skip_leave) + `notifications.held_at·released_at·held_mail·offhours_pass`(idx_held_pending). 행 없음/꺼짐 = 지금 동작 그대로. 판정 `services/notifyWorkHours` · 푸는 크론 `services/notifyWorkHoursRelease` · 마이그레이션 `migrate-work-hours-notify.js`. 설계 `docs/WORK_HOURS_NOTIFY_DESIGN.md`.
>
> **Q-H 사이클 — 계정 vs 워크스페이스 프로필 분리 (2026-05-01):**
> - `users` 7 컬럼 추가 — `email_verified_at`, `secondary_email`, `secondary_email_verified_at`, `pending_secondary_email`, `secondary_email_otp_hash`, `secondary_email_otp_expires_at`, `secondary_email_otp_attempts`, `secondary_email_locked_until` (보조 이메일 OTP 인증 흐름)
> - `business_members` 10 컬럼 추가 — `name`, `name_localized` (워크스페이스별 표시명) + Q Note 답변 생성용 8 필드 (`bio`, `expertise`, `organization`, `job_title`, `expertise_level`, `language_levels`, `answer_style_default`, `answer_length_default`). null 이면 User fallback.
> - `clients.display_name_localized` JSON
> - 신규 라우트 12: `GET/PUT /api/businesses/:id/me/profile`, `POST /api/users/:id/email-verify-request`+confirm, `POST /api/users/:id/secondary-email-{verify,change}-{request,verify,confirm}`, `DELETE /api/users/:id/secondary-email`
> - `users.username` 한 번 정해지면 변경 차단 (안전핀, `routes/users.js:128-143`)
>
> **사이클 N+18~N+21 (2026-05-17~18, v1.13.0):**
> - **워크스페이스 통합 주간보고서** — `business_weekly_reports` 신규 (UNIQUE biz+week_start, JSON snapshot v1: kpi/highlights/risks/blockers/issues/next_week/portfolio/heatmap/decisions/team_highlights). 일 23:59 cron 자동 + 수동 박제 (owner/admin). 개인본 `weekly_reviews` 와 독립.
> - **멤버 메뉴 권한 (PERMISSION_MATRIX 4-Layer 중 Layer 3)** — `BusinessMember.role` ENUM `admin` 추가. `business_member_permissions` 신규 (UNIQUE biz+user+menu_key, level ENUM none/read/write). 11 메뉴 (qtalk/qmail/qtask/qcalendar/qnote/qdocs/qinfo/qfile/qbill/clients/insights) × 3 레벨. 기본값 write (열린 문화) — row 없음 = 전권. `middleware/menu_permission.js requireMenu(menu,level)`. insights READ_ONLY (write 입력 시 read 코어스). admin = owner_only 외 자동 전권.
> - **청구 담당 통합** — `businesses.default_billing_owner_id`. Invoice 발행 owner_user_id selector 는 Q Bill write 권한자만 (owner/admin 자동 포함). PERMISSION_MATRIX §5.10 + §5.11 정렬.
> - **TaskEstimation.business_id 컬럼 추가** — 워크스페이스별 시간 예측 패턴 학습. `callAiEstimate(title,desc,businessId)` 가 같은 워크스페이스 최근 12 사용자 추정 few-shot 사용 (같은 task 제목이어도 워크스페이스마다 다르게 추정).
> - **상태 히스토리 박제** — `project_status_history` + `invoice_status_history` 신규. 상태 전이 시 자동 row insert (changed_by 포함). AuditLog 와 별개 (전용 history).
> - **AuditLog 누락 5 영역 채움** — business_members invite/remove · cloud.disconnect · file.delete · clients.* (이미 호출 중)
> - **사용량 시각화** — `/api/plan/:id/status.cue_actions_by_type` JSON breakdown. PlanSettings #usage 에 기능별 누적 막대 (brief/docs_generate/kb_embed 등). UsageWarningCard 초과 시 Primary CTA "지금 업그레이드" (Danger red). PostAiModal cue 잔여 hint + 임박 시 확인 모달.
> - **Q Note 토큰 예상 endpoint** — `POST /api/plan/:id/qnote/estimate { file_size_bytes }` → `{ estimated_minutes, current_minutes, limit_minutes, will_exceed }`. 향후 음성 업로드 STT 기능에 즉시 적용.
> - **요청 탭 책임선 분리** — `tab='requested'` 시 예측시간/AI UI 숨김 + 백엔드 POST 라우트 sanitize (담당자 ≠ 작성자면 NULL 강제). PERMISSION_MATRIX §5.7 일관.
>   ★ **반복은 예외다(2026-10-12)** — Irene *"왜 내가 담당자가 아니면 반복하기 기능을 못 써? 쓸 수 있어야 해"*. 반복 주기는 의뢰 명세(작성자 영역, FIELD_RULES 와 같은 축)라 남에게 요청하는 업무에도 추가 폼에 칸을 내고 서버도 살린다(`task_actions.createTask`). 옛 sanitize 는 담당자도 FIELD_RULES 상 못 고쳐 «아무도 못 정하는» 상태였다.
> - **디자인 시스템** — `components/Common/ActionButton.tsx` (3톤 × sm 36/md 40/lg 44 + Spinner + focus ring) + `DrawerFooter.tsx` (sticky bottom + safe-area + 좌/우 슬롯). TaskDetailDrawer Action* alias 마이그레이션 (사용처 17곳 무변경).
> - **개인 보관함 정책 재정의** — Drive 연동과 무관, 항상 자체 스토리지. 워크스페이스 공용 quota 안 합산. 개인별 quota 분리 X. 설정 페이지 "파일 저장소" → **"파일·외부 연동"** (캘린더 포함 의도).
> - **GDrive reconnect 옛 폴더 재사용** — drive.file scope 안에서 같은 이름 폴더 search → 가장 오래된 createdTime 재사용. 중복 폴더 자동 차단.

**기타 (2):** kb_chunks, kb_documents, kb_pinned_faqs, cue_usage

**Cue 대화 기록 (2):** **cue_threads** · **cue_turns** (2026-12-14 — Irene «cue는 왜 이전 내용 다 날리는 거야? … 동기화도 안되고» · Fable 설계 `docs/CUE_HISTORY_SYNC_DESIGN.md`).
본인만 보는 사적 기록 — 읽기·지우기 모두 `user_id = 나`(대표·관리자·대리 로그인도 못 본다 · 대리 로그인은 403 `history_private`·저장 안 함).
kind `workspace`(사용자 × 워크스페이스 — 멤버에서 빠지면 바로 404, 30일 뒤 `purgeRemovedMembers` 가 지움) / `help`(business_id NULL — 모든 워크스페이스에서 같은 것).
surface `drawer`(Q helper) / `talk`·`mail`(우측 패널 — 대상마다 1개, UNIQUE(user,business,surface,subject)).
쓰는 문은 `/api/cue/help` 끝 한 곳(`services/cueHistory.saveTurn` · `history_on:1` 일 때만) · 읽기 `routes/cue_history.js` · 카드 실행은 턴 행 FOR UPDATE(24시간 · 위험 카드 10분 뒤 410).
워크스페이스 삭제 정리(`workspacePurge`)·계정 익명화(`accountAnonymize`)가 같이 지운다. 운영 `migrate-cue-history.js`(배포 슬롯).

**AI 실비 장부 (2):** **ai_usage_daily** · **ai_budget_alerts** (2026-12-05 — 게이트웨이 `services/llm.js` 와 Q note(`/api/internal/ai-usage`)가 쓰는 하루 단위 실비. UNIQUE(usage_date UTC, source, provider, business_id, user_id, purpose, model) · business_id·user_id NOT NULL DEFAULT 0(0 = 플랫폼 몫/모름 — NULL 이면 UNIQUE 가 안 걸린다) · 쓰는 문 `services/aiBudget.record` 한 곳(upsert) · 일일 브레이크도 같은 파일. cue_usage 는 Cue 한도용으로 그대로. 운영 `migrate-ai-usage-daily.js`(배포 슬롯). 설계 docs/AI_COST_AUDIT_2026-12-05.md §8)
**사용 통계 (5):** **usage_daily** · **usage_menu_daily** · **adoption_milestones** · **ai_work_daily** · **usage_rollup_days** (2026-12-14 — 플랫폼 관리자 > 사용 통계. 설계·정의 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «Fable 판정» 이 정본. usage_daily UNIQUE(usage_date 워크스페이스 시간대, business_id, user_id, platform web|app|desktop) · 방문 = 30분 넘은 틈 · 쓰는 문 `services/usageAnalytics/ping.recordPing` 한 곳(`POST /api/usage/ping`, 늘 204 · 대리 로그인·고객·AI·비멤버 버림). usage_menu_daily = 닫힌 사전 키(`config/usageMenus.js` ↔ 화면 `config/usageMenus.ts`, 검사 `scripts/check-usage-menus.js`)만 · `MENU_TRACKING_FROM`(처리방침 1.6 시행일) 전엔 안 적는다. adoption_milestones UNIQUE(business_id, user_id 0=워크스페이스, milestone_key) · source observed|backfill · INSERT IGNORE(처음 도달만). ai_work_daily UNIQUE(usage_date, business_id, user_id, domain task|chat|event|mail, by_kind external_ai|ai_auto|ai_assisted|system|human) · 닫힌 날은 다시 안 셈(usage_rollup_days). 밤 크론 server.js «[usage-stats]» · 보관 13개월(`retention.pruneUsage`) · 탈퇴 `deleteUserUsage` · 워크스페이스 정리 `deleteWorkspaceUsage`(user 0 표지는 남김). 운영 `migrate-usage-analytics.js`(배포 슬롯, 멱등). 회귀 `node dev-backend/scripts/check-usage-stats.js --control`)

> **2026-12-05 — `guest_links.scope` ENUM 끝에 'project_view'** — 프로젝트 «보기 전용» 외부 링크(고객 지정 없음 · 방·고객 NULL · 쓰기 0). 운영 `migrate-guest-link-scope-project-view.js`(배포 슬롯 · PM2 reload 전). 규칙 `.claude/rules/guest-links.md`.
> **2026-11-27 — `files.source_key` VARCHAR(100) NULL + 색인 (business_id, source_key)** — 서버가 만든 사본의 출처 열쇠. 지금 쓰는 곳은 서명 완료 문서 «파일로 저장» 하나(`signed-post:<post_id>:<회차 지문 16자>` — 같은 회차를 다시 누르면 살아 있는 행을 돌려준다 · 유니크 아님 · 휴지통 뒤 다시 저장 가능). 열쇠·판정은 `services/signedPdfSave` 한 곳 · 쓰는 문은 `driveImport.ingestDownloadedFile` opts.sourceKey · Drive 고침은 이 사본을 덮지 않는다(`gdriveMirrorSync.isEvidenceBound`). 운영 `migrate-file-source-key.js`(배포 슬롯 · PM2 reload 전).
> **2026-11-24 — `conversations.project_auto_join` TINYINT(1) NOT NULL DEFAULT 0** — 프로젝트 방 «프로젝트 멤버 자동 참여»(1 = 프로젝트 멤버가 되는 순간·켜는 순간 이 방에 들어온다). 프로젝트 없는 방은 늘 0 · 고객방 기본 0 · 고객 응답엔 안 싣는다. 넣는 문 `services/project_channel` 한 곳 · 켜기/끄기 `PUT /api/conversations/:biz/:id/auto-join`. 운영 `migrate-project-auto-join.js --apply`(배포 슬롯 · 코드보다 먼저 · 한 번만 백필, 표시 audit_logs). 설계 docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md.
> **2026-11-24 — `business_members.attendance_tracked` TINYINT(1) NOT NULL DEFAULT 1 · `attendance_tracked_since` DATE NULL** — 멤버별 «출퇴근 안 함»(Irene «출퇴근 안하는 그냥 일만 봐주거나 연결되어 있는 경우»). 0 = 그 워크스페이스에서만 출근·휴게 시작 403 · 자동 출근·자정 분할·출근 묻기·활동 흔적 없음 · 위젯 숨김 · 동료 점 대신 tracked:false · 지각/미출근 판정 제외(휴가·지난 기록 그대로). 바로 적용(이력 없음) · 다시 켠 날 = since(판정은 다음 날부터). 읽기·쓰기 `services/attendanceTracking` 한 곳 · 바꾸기 `PUT /api/attendance/members/:userId/tracking`(대표·관리자, 자기 것은 대표만 · 끄면 열린 하루를 측정 안 끊고 닫음). 운영 `migrate-attendance-tracked.js`(배포 슬롯). 설계 docs/ATTENDANCE_MEMBER_TRACKING_DESIGN.md.
> **2026-11-24 — `attendance_schedules` · `attendance_exceptions` 표** — 근태 고정 근무 일정·지각 관리. 일정은 «적용 시작일» 이력(user_id NULL = 워크스페이스 기본 · 값 = 사람별 inherit/flex/fixed · schedule JSON 은 work_hours 와 같은 모양이지만 **다른 뜻**(예약 시간과 섞지 않는다) · 저장은 내일 이후만 · 쓰는 문 `services/attendanceSchedule.save` 한 곳(user_id NULL unique 를 잠금으로)). 행 없음 = 유연 = 종전 그대로. 지각·조퇴·미출근은 **저장하지 않고 조회 때** `services/attendancePunctuality.judgeDays` 한 벌(미출근은 계속 «행 없음») · 사유/인정은 사람이 남길 때만 `attendance_exceptions` 하루 한 행. 판정은 본인·관리자 응답에만(소켓 방송에 싣지 않는다). 운영 `migrate-attendance-fixed-schedule.js`(배포 슬롯). 설계 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md.
> **2026-11-20 — `attendance_fix_requests` · `attendance_activity` 표 + `attendance_days.close_confirmed_at` · `businesses.attendance_fix_approval` · `users.attendance_prompt_on`** — 근태 «출근하셨어요?» 묻기·본인 수정 표시·관리자 확인/승인. 요청(origin prompt_in/prompt_out/manual · status 문자열 applied/pending/confirmed/approved/rejected/withdrawn · before 스냅샷 · events) 쓰는 문 `services/attendanceFix` 한 곳(하루를 바꾸는 길은 계속 applyAdminFix) · 활동(그날 첫 진입·마지막 활동·묻기 답, **본인 전용** — 팀·통계·presence 응답에 없음, 90일 정리) `services/attendancePrompt` · 활동 기록은 `middleware/attendanceTouch` 목록(사람이 직접 한 쓰기, 성공 때만). 승인 설정 기본 끔 = #392 그대로. 운영 `migrate-attendance-checkin.js`(배포 슬롯). 설계 docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md.
> **2026-11-19 — `task_output_kinds` · `task_output_kind_links` 표 + `task_template_items.output_names` JSON** — 업무 «산출물»(만들어야 하는 것의 종류). 사전(UNIQUE biz+name · UNIQUE biz+preset_key, `preset_key` NULL = 직접 입력) + M:N 연결(CASCADE). 기본 목록 22개는 **코드**(`services/taskOutputKindPresets.js`) — 고를 때 행이 생긴다(백필 없음). 코드 이름 `output_kind`(결과물 `deliverable` 과 섞지 않음). 읽고 쓰는 곳 `services/taskOutputKinds` · 바꾸기 `services/actions/task_output_actions` · 라우트 `routes/task_output_kinds.js`. 상세에만 싣는다(고객에게도 보임 · 목록·공개 링크·게스트엔 없음). 운영 `migrate-task-output-kinds.js`(배포 슬롯). 회귀 `dev-backend/scripts/check-task-output-kinds.js`. 설계 docs/TASK_DELIVERABLES_DESIGN.md.
> **2026-11-18 — `files.deleted_via` VARCHAR(20) NULL · `files.drive_sync_issue` VARCHAR(40) NULL** — Drive(파인더) 지우기·고치기 반영. deleted_via: NULL=PlanQ · `gdrive`=Drive 에서 지움 · `gdrive_edit`=Drive 고침 전 «이전 판» 휴지통 행(복구가 NULL 로). drive_sync_issue: 반영 못 한 이유(edit_too_large·edit_quota·edit_ext·edit_download_failed·edit_not_applied·trash_held). 쓰는 곳 `services/gdriveMirrorSync` 한 곳. 운영 `migrate-file-drive-sync.js`(배포 슬롯). 설계 docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md.
> **2026-11-16 — `businesses.team_conversation_id` INT NULL** — 워크스페이스 «전체» 대화방(멤버 전원 · 공지). 공지 = 그 방 text 메시지 + `meta.announcement={title}` + 자동 핀(새 표 없음). 참여자 = 활성 멤버(owner·admin·member) — 맞추는 문 `services/team_channel.syncTeamMembers` 한 곳(가입 afterPromote · 내보내기 · 열 때·공지 때). 방은 처음 열 때 만든다(백필 없음). 나가기·내보내기·참여자 추가·보관·삭제·Cue 켜기 409 `team_channel_locked`. 공지 = 대표·관리자, 알림은 방 알림 꺼도 감(ignoreMute). API `/api/team-channel/:biz`. 운영 `migrate-team-channel.js`(배포 슬롯). Fable 설계 B + 완료 검증 PASS.
> **2026-12-11 — 받은 메일 «접수 확인» 자동 회신** — `email_accounts` 칸 7개 `auto_ack_enabled` TINYINT(1) NOT NULL DEFAULT 0(기본 꺼짐) · `auto_ack_body_ko`·`auto_ack_body_en` TEXT(글자만) · `auto_ack_enabled_by` INT · `auto_ack_enabled_at` · `auto_ack_off_reason` VARCHAR(30)(자동으로 꺼진 사유 cap_hour/cap_day/send_fail — 사람이 켜고 끄면 NULL) · `auto_ack_off_at` + 새 표 **`mail_auto_acks`**(장부 — UNIQUE inbound_message_id = 메일당 1회 · status claimed/sent/suppressed/failed · body_text 사본 · sent_message_id · FK CASCADE business/account/thread/inbound message). ★ 자동 회신은 `email_messages` 에 행을 만들지 않는다(스레드·메시지 칸 불변). 판정·쓰기 `services/mailAutoAck` 한 곳. 운영 `migrate-mail-auto-ack.js`(배포 슬롯, 멱등). 설계 `docs/MAIL_AUTOACK_DESIGN.md`.

> **2026-12-14 — 매일 아침 요약 알림** — 두 알림 표 `event_kind` 끝 `'daily_brief'` + 새 표 **`daily_brief_sends`**(장부 — user_id·business_id·brief_date DATE(워크스페이스 시간대) · status claimed/sent/skipped_zero/skipped_off/skipped_leave/skipped_rollout · counts JSON · UNIQUE(user,business,brief_date) = 하루 한 번 자리 잡기 · 30일 지난 행 정리). 쓰기 `services/dailyBriefCron` 한 곳. 운영 `migrate-daily-brief.js`(배포 슬롯, 멱등 · «업무» 를 종·푸시에서 꺼 둔 사람은 요약도 꺼 둠 · 첫 배포 날 skipped_rollout). 설계 `docs/DAILY_BRIEF_DESIGN.md`.

> **2026-12-11 — 무료 «내 업무 점검»** — 새 표 **`work_check_snapshots`**(id BIGINT · business_id · user_id · source VARCHAR(20) first/weekly/manual(숫자 기록) · interest(관심 표시) · visit(마지막 방문, 사람당 1행) · pending(첫 결과 기다림) · period_start/end · metrics JSON(허용 키 `services/workCheck.METRIC_KEYS` 만 — 제목·주소·본문 없음) · prescriptions/interests JSON · created_at · 인덱스 (business_id,user_id,created_at) · FK CASCADE business/user). 지우는 곳 셋 — 멤버 내보내기 `workCheckStore.forgetMember` · 워크스페이스 퍼지 `workspacePurge` · 계정 익명화 `accountAnonymize`(워크스페이스 삭제는 soft 라 FK CASCADE 가 안 돈다). 정기 실행은 `filterAliveRows` 로 지운 워크스페이스를 거른다. ★ 마이그레이션은 배포 슬롯에서 **sync-database 앞**(sync 가 먼저 만들면 FK·인덱스 없는 표 — 스크립트가 빠진 것을 채우기도 한다). 숫자는 `services/workCheck` 한 곳(②-a = Q mail «답변 필요» 폴더와 같은 술어). 운영 `migrate-work-check.js`(배포 슬롯, 멱등). 설계 `docs/diagnosis/WORK_CHECK_DESIGN.md`.
> **2026-11-13 — `email_thread_participants.marked_unread` TINYINT(1) NOT NULL DEFAULT 0** — Q mail «안 읽음으로 표시»(나만). 판정·쓰기는 `services/mailRead` 한 곳(가드 mailread). 운영 `migrate-mail-mark-unread.js`(배포 슬롯 · 코드보다 먼저). 설계 `docs/QMAIL_MARK_UNREAD_DESIGN.md`.
> **2026-11-13 — `conversation_participants.muted_at` DATETIME NULL** — Q talk 대화방 알림 끄기(사람별, NULL = 켜짐). 참여자 아닌 대표·관리자는 «보는 중» 행에 담는다(핀과 같다). 보통 메시지 알림만 막고 @멘션·담당 배정은 통과 — 판정은 `routes/notifications.js notify()` 한 곳. 안읽음 합계 3곳(`/me/unread-total-all`·`/:biz/unread-total` total·`chatBadge`)에서 뺀다. 운영 `migrate-conv-mute.js`(배포 슬롯). 설계 `docs/QTALK_MUTE_DESIGN.md`.
> **2026-11-12 — `conversation_care` 표** — Q talk 고객 문의 «응대 상태(open/hold/resolved) · 담당자 한 명», 방당 0~1행(PK conversation_id, FK cascade). `conversations` 에 칸을 더하지 않는다(통째 toJSON 이 고객에게 샌다). 읽고 쓰는 곳은 `services/convCare` 하나 · 직원 응답에만 `care` · 실시간 `conversation:care` 는 emitConvWide. 운영 `migrate-conversation-care.js`(배포 슬롯 · 한 번 백필). 설계 `docs/QTALK_CARE_DESIGN.md`.
> **2026-11-06 — `workspace_join_requests` 표 + `businesses.join_by_domain·join_domain·join_code(UNIQUE)·join_code_rotated_at`** — 워크스페이스 참여 신청(사람×워크스페이스 한 행 · pending/approved/rejected/canceled · 만료는 읽을 때 `services/joinRequests.isLive`). 열림 판정 `services/joinPolicy.domainJoinOpen` 한 곳(대표의 인증된 회사 메일 도메인과 다시 맞춘다). `join_code` 는 응답 비밀값(models/index SECRET_HASH_KEYS — `GET …/join-settings` 만). 운영 `migrate-join-requests.js`(배포 슬롯). 설계 `docs/SIGNUP_START_JOIN_DESIGN.md`.
> **2026-11-06 — `business_members.invited_role` ENUM(member,admin) NULL** — 멤버 초대 때 고른 권한(Irene «초대할 때부터 권한»). 수락 전 행의 `role` 은 늘 member(user_id NULL 행이 owner/admin 목록 13곳에 끼지 않게) · `services/invites.acceptInvite` 가 role 로 옮긴다 · NULL = 옛 초대 = member. 운영 `migrate-invited-role.js`(배포 슬롯).
> **2026-11-06 — `email_accounts.responsible_user_id` INT NULL FK users SET NULL** — 회사 공용 메일함 «책임자» 한 사람(Fable 설계). 보는 권한은 그대로, 표시(설정 카드·계정 고르기·목록·상세)와 확인필요 귀속만(`services/mailTodoWhere` — 스레드 답변 담당 > 책임자(활성 멤버) > 전원). 판정 `services/mailResponsible`. 개인 메일함엔 없음. 운영 `migrate-mail-responsible.js`(배포 슬롯).
> **2026-10-30 — `email_messages.signature_read` JSON NULL** — 메일 서명 AI 읽기 결과 `{ values, found }`(Q sale 고객 추가 창, `routes/sale_contacts.js` 한 곳). 같은 마이그레이션 스크립트.
> **2026-10-30 — `email_messages.translations` JSON NULL** — 메일 본문 번역 저장 `{ <lang>: { text, detected_language, at } }`. 읽고 쓰는 곳은 `services/mailTranslate` 하나(JSON_SET 으로 그 언어만). 운영 `migrate-mail-translations.js`(배포 슬롯, PM2 reload 전).
>   ★ attributes 로 고른 `created_at` 은 인스턴스 속성으로 안 붙는다(`m.created_at === undefined`, `m.get('created_at')` 은 값) — 비교에 쓰면 «언제나 옛것» 으로 거짓 판정(메일 요약 재사용 대조군이 잡음).

> **운영 라이브 풀세트 (2026-05-05):**
> - `users` 6 컬럼 추가 — `password_reset_token`, `password_reset_expires`, `email_verify_token`, `email_verify_expires`, `terms_accepted_at`, `terms_version`, `privacy_accepted_at`, `privacy_version` (비밀번호 재설정 / signup 이메일 인증 / 약관 동의 시점·버전)
> - `platform_settings` 7 컬럼 추가 — `terms_version`, `privacy_version` (현재 약관 버전 — 사용자가 다른 버전이면 재동의 모달), `maintenance_mode` BOOLEAN, `maintenance_message`, `announcement_text`, `announcement_dismissible`, `announcement_severity` ENUM('info','warn','critical')
> - `kb_documents` 5 컬럼 추가 — `source_language` ENUM('ko','en'), `auto_translate` BOOLEAN, `translation_visibility` ENUM('translate','show_original','hide_other'), `translations` JSON, `parent_doc_id` (다중 포스트 분리)
> - `contact_inquiries.from_user_timezone` (admin 페이지 양쪽 시간 동시 표시)
> - `notification_prefs.event_kind` ENUM 6종 추가 — `signup`, `payment`, `subscription`, `trial`, `feedback`, `inquiry` (총 13종, business_id NULL = platform-wide)
> - `payments` 7 컬럼 추가 (Q-R) — `kind` ENUM('plan','addon'), `addon_code`, `addon_quantity`, `tax_invoice_requested`, `tax_invoice_status`, `tax_invoice_data` JSON, `tax_invoice_issued_at`
> - `services/platformNotify.js` 헬퍼 — platform_admin role 사용자 fan-out 발송 (notification_prefs business_id NULL 검사)
> - `middleware/maintenance.js` — 점검 모드 미들웨어 (platform_admin 통과 + ALLOW_PATHS)
> - `services/shareTokenCleanup.js` — Post/Document/Invoice share_token 30일 비사용 NULL cron
> - 운영자 도구 라우트: `POST /admin/users/:id/impersonate` (30분 토큰 + AuditLog 강제), `GET /admin/audit-logs` (필터), `GET /admin/users/:id/data-export` (GDPR JSON)
> - 인증 라우트: `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/verify-email-confirm`, `POST /auth/resend-verify-email`
> - emailService 신규 표준 함수 — `sendPasswordResetEmail`, `sendSignupVerifyEmail`, `sendInquiryReceivedEmail`, `sendBillingInstructionEmail` (모두 emailWrap layout 통일)
> - placeholder 가드 — `<예: 토스뱅크>` 같은 .env example 복사 사고 차단 (`getPlanqBankInfo()` 헬퍼)
> - `Sequelize.Model.prototype.toJSON` 글로벌 override — `createdAt → created_at` 자동 매핑 (Invalid Date 근본 fix)

---

> **2026-11-20 — 공개 페이지 P2·P3** — `workspace_inquiries` 표(공개 페이지·창구 문의 건 · status new/handled/held/spam · via public_page/entry_link · ip_hash(하루 비밀 해시, 원문 없음) · message_hash · client_id 등록 시 · 보존 보류/스팸 30일·미등록 1년, 운영 `migrate-workspace-inquiries.js`) ·
> `businesses.public_page_status` ENUM(off,pending,public,blocked) NOT NULL DEFAULT 'off' · `public_category`·`public_region` VARCHAR(32) · `public_published_at` · `public_block_reason` + 색인 · `platform_settings.public_pages_enabled`(전체 끄기, 기본 1) · `contact_inquiries.kind` 끝에 'report'(운영 `migrate-public-page.js`). 둘 다 배포 슬롯 등록(코드보다 먼저). 설계 docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md.

> **2026-11-26 — 접수 양식 → 사건** — `intake_cases` 표(설문 응답 1줄 → 프로젝트·업무 · `q_record_row_id` UNIQUE = 멱등 키 · status running/done/error · step claimed/project_done/tasks_done · client_choice linked/created/recipient/none · 응답 행이 지워져도 남음(외래키 없음)). 운영 `dev-backend/scripts/migrate-intake-cases.js`(배포 슬롯, PM2 reload 전). 설계 `docs/INTAKE_AUTO_CASE_DESIGN.md` §6 · 판정 `services/intakeCase` 한 곳.

> **2026-11-27 — 일정 분류 커스텀** — `calendar_categories` 표(워크스페이스 공용 · code 시스템 5개 meeting/work/deadline/personal/other만, 커스텀 NULL · name 30자(시스템 NULL = i18n 라벨) · color #RRGGBB(시스템 NULL = 기존 팔레트) · is_active · sort_order · UNIQUE(business_id, code)) ·
> `calendar_events.category_id` INT NULL FK RESTRICT + 색인(business_id, category_id) — 정본. 옛 `category` ENUM 은 거울(시스템 = code · 커스텀 = 'other')로 남긴다. 운영 `dev-backend/scripts/migrate-calendar-categories.js`(표·칸·씨앗·백필, 멱등, 배포 슬롯 PM2 reload 전). 설계 `docs/CALENDAR_CATEGORIES_DESIGN.md` · 문 `services/calendarCategories` 한 곳.

> **2026-12-07 — 업무 사건 기록(work_events) + `task_candidates.owner_user_id`** (Phase 2 ① · Irene «권고대로» · 보관 2년 고정 D2) — 업무·후보에 일어난 일을 사전 이름(task.* 7 · candidate.* 5 — `services/workEvents.KINDS`)·주체(actor_kind user/cue/agent/service/system · via screen·cue·agent:<공급자>·cron:<이름>)로 남기는 **파생 기록**(정본은 tasks·task_status_history·task_candidates — 권한·상태 판정에 읽지 않는다). 쓰는 곳은 **모델 훅 한 곳**(Task·TaskStatusHistory·TaskCandidate, models/index.js 끝) — 원본 트랜잭션 안 저장점 + INSERT IGNORE(UNIQUE business_id+dedupe_key), 실패해도 원본은 롤백 안 됨. 주체는 `workEvents.withActor`(외부 AI·Cue·서버 열쇠 = agent/execute · 반복 생성 cron) → 없으면 요청 안 = 사람/screen. 하루 1회 03:20 KST 대조(`reconcileAndPurge` — 원본에서 빠진 사건 채움 + 2년 지난 행 삭제) · 워크스페이스 정리 때 같이 지움. 가드 `--category=workevents`(사전 밖 이름·직접 쓰기 HARD) · health `--category=workevents`(빠진 사건 0). owner_user_id = Q note 후보의 세션 주인(뽑은 사람이 주인일 때만 — 남이 공유 노트에서 뽑은 후보는 주인에게 안 보인다, `services/noteCandidateAccess`). 운영 `dev-backend/scripts/migrate-work-events.js`(배포 슬롯, reload 전, 백필 없음).
> **2026-12-07 — `task_candidates.reject_reason`·`edited_fields`** (2-C 업무 후보 정리 · Fable DESIGN-FIX R9·R12 · 설계 `docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md`) — reject_reason VARCHAR(20) = 버린 이유(done·not_task·duplicate·other 화이트리스트, `task_extractor.REJECT_REASONS` — 다른 값 400) · edited_fields VARCHAR(60) = 업무로 보낼 때 사람이 고친 칸(title·assignee·due — 보낸 칸만 비교, 서버가 채운 칸은 고침 아님; `candidate.sent` 사건 meta.edited 로도 남김). 뽑기 품질 측정용 — 권한·목록 판정에 읽지 않는다. 운영 `dev-backend/scripts/migrate-candidate-triage.js`(배포 슬롯, 멱등).

> **2026-12-07 — 결재자 지정** — `approval_approvers` 표(business_id · kind VARCHAR(32) 화이트리스트 leave/attendance_fix/join · user_id · created_by · created_at · UNIQUE(business_id,kind,user_id)). 행 0개 = 옛 동작(대표·관리자 누구나). 읽고 쓰는 문 `services/approvers` 한 곳(유효 = 지정 ∩ 활성 owner/admin · 행 있는데 유효 0 = 대표만). 운영 `dev-backend/scripts/migrate-approval-approvers.js`(배포 슬롯, reload 전, 백필 없음) · 롤백 코드만. 설계 `docs/APPROVERS_DESIGN.md` · 회귀 `node dev-backend/scripts/check-approvers.js`.

> **세금계산서 결제 전 발행(선발행) (2026-12-07 · Fable 설계 `docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md`):** `clients.tax_invoice_before_payment` TINYINT(1) NOT NULL DEFAULT 0 — 그 고객 청구서의 세금계산서 기본 시점(살아서 읽는다 · 청구서에 복사하지 않는다). 청구서별 확정·고객 희망은 `invoices.meta.receipt_timing {mode, by:'issuer'|'client', at}`. 운영 `migrate-client-tax-before-payment.js`(멱등 · 배포 슬롯).

> **2026-12-08 — `widget_tokens`(아이폰 위젯 열쇠)** — id · user_id(FK CASCADE) · business_id(FK CASCADE) · device_id VARCHAR(64) · token_hash CHAR 64(sha256, UNIQUE) · expires_at(30일) · last_used_at · revoked_at · revoked_reason VARCHAR(32)(rotated·logout·password_reset·suspended·account_deleted·admin) · created_at/updated_at · INDEX(user_id, device_id). 평문 `planq_wgt_…` 는 발급 응답에만. 발급·회수·판정은 `services/widgetTokens.js` 한 곳(직원 멤버만 · 같은 사람×기기 하나만 살아 있음 · 요청마다 사람 상태·멤버십·워크스페이스 다시 봄). `api_tokens` 를 쓰지 않는 까닭: MCP 인증이 scope 를 안 봐서 위젯 열쇠로 MCP 가 열린다. 운영 `dev-backend/scripts/migrate-widget-tokens.js`(배포 슬롯, reload 전, 멱등) · 롤백 코드만. 설계 `docs/IOS_WIDGET_DESIGN.md` · 회귀 `node dev-backend/scripts/check-widget.js`(53개).

> **2026-12-08 — 방문·가입 나라** — `landing_visits.country` CHAR(2) NOT NULL DEFAULT 'ZZ' + `uk_landing_visit`(visit_date,path,source,device,country) · `landing_visitors.country` CHAR(2) DEFAULT 'ZZ'(그날 첫 값) · `users.signup_country` CHAR(2) NULL(NULL = 기록 전). IP 미보관. 운영 `migrate-country-stats.js`(배포 슬롯 sync_database 안, reload 전 · 키 열 구성으로 멱등 판정) · 롤백 코드만. 규칙 `.claude/rules/seo-landing.md`.

> **2026-12-08 — `message_attachments.deleted_at`·`deleted_by`·`deleted_via_file_id`** (+ INDEX idx_msg_att_deleted_via) — 채팅 첨부가 원본 파일 휴지통을 따라 숨는다(Irene «파일 삭제해도 채팅에 남았다 … 모든 곳에서 삭제» · Fable 설계 qmxee0csz). 모델 **defaultScope `deleted_at IS NULL`** — 읽는 곳은 자동으로 숨긴 행을 못 본다. 숨긴 행이 필요한 곳(연동·복구·자리표시 개수·백필)만 `unscoped()` · 원시 SQL 은 `ma.deleted_at IS NULL` 을 손으로. 메시지 본문 없이 첨부가 전부 숨으면 `messages.meta.att_trashed='1'`(고객·게스트에게 메시지째 안 보임 — `utils/messageVisibility` 세 판). 문 `services/chatAttachmentTrash` 한 곳. 운영 `dev-backend/scripts/migrate-message-attachment-trash.js`(배포 슬롯, reload 전) · 옛 데이터 `backfill-message-attachment-trash.js`(시험 실행 기본 · `--apply` 는 Irene 지시 뒤) · 롤백 코드만(칸은 남김).

> **2026-12-12 — SNS 통합 자동 운영** (`docs/SNS_AUTOPILOT_DESIGN.md` §7 · Fable DESIGN-READY) — `social_posts.attempt_count` TINYINT NOT NULL DEFAULT 0(자동 재시도 횟수 · 3번까지) · `next_attempt_at` DATETIME NULL(다음 시도 — 그 전엔 발송 큐가 집지 않는다) · `video_project_id` INT NULL(유튜브 올리기 게시물의 대상 영상 요청 · 다른 게시물은 NULL) + UNIQUE `social_posts_upload_unique`(video_project_id, provider, angle — 같은 요청을 두 번 줄 세우지 못하게). ENUM 불변(`provider` 에 youtube 가 처음부터 있다) · 올린 뒤 발행 단계는 칸이 아니라 `media.yt.publish_state`(pending·done·locked_private·rejected·gave_up·publish_failed — `socialTransition.noteFollowUp` 한 문). 운영 `dev-backend/scripts/migrate-social-autopilot.js`(배포 슬롯 migrate-social-stage2 뒤, reload 전, 멱등) · 롤백 코드만(칸·색인 잔존 무해). 회귀 `node dev-backend/scripts/check-social-autopilot.js`(34개 · `--control` 양성 대조).

> **2026-12-13 — SNS 한/영 자리 · 캐러셀 · 첫 답글 · 글 품질 판 2** (`docs/SNS_LANG_CAROUSEL_DESIGN.md` §2.2 · Fable 설계 판정) — `social_accounts.lang` ENUM(ko,en) NOT NULL DEFAULT 'ko'(자리 = 채널 × 언어 · 옛 행 전부 ko) · `new_account_mode` TINYINT(1) NOT NULL DEFAULT 1 · `reply_ok` TINYINT(1) NULL(첫 답글 권한 NULL/1/0) · `social_posts.lang` 같은 ENUM · `link_mode` ENUM(body,reply,none) NULL(NULL = 옛 방식) · `reply_state` ENUM(pending,done,failed) NULL · `reply_external_id` VARCHAR(200) · `reply_attempts` TINYINT NOT NULL DEFAULT 0 · `reply_error` VARCHAR(300) · `sent_media_count` TINYINT NULL · UNIQUE 교체 `social_posts_video_lang_unique`(marketing_video_id, provider, lang, angle) · `social_posts_upload_lang_unique`(video_project_id, provider, lang, angle)(옛 두 키 DROP — migrate-social-autopilot·migrate-marketing-videos 는 새 키가 있으면 옛 키를 되살리지 않는다) · INDEX `social_posts_article_lang`(article_id, lang, provider) · 새 표 **`social_draft_sets`**(article_id · lang · angle · hooks/channels/tags/self_check JSON · prompt_version · UNIQUE (article_id, lang, angle)) · `ephemeral_tokens.kind` 끝에 `social_oauth_pick`. `platform_settings.social_ready` 는 DDL 없음(모양만 provider×lang 로 — 읽기 호환). 운영 `dev-backend/scripts/migrate-social-lang.js`(배포 슬롯 migrate-social-autopilot 뒤, reload 전, 멱등) · 롤백 코드만.

> **2026-12-14 — `business_members.calendar_prefs`** JSON NULL — 새 일정 기본 공개 범위·구글 올리기(사람 × 워크스페이스, NULL = 안 정함). 해석 `services/calendarPrefs` 한 곳 · 바꾸기 `PUT /api/calendar/by-business/:biz/prefs` · 운영 `migrate-calendar-prefs.js`(배포 슬롯 · 코드보다 먼저 — BusinessMember 를 거의 모든 요청이 읽는다). 설계 `docs/CALENDAR_DEFAULT_DEST_DESIGN.md`.

> **2026-12-14 — `project_clients.join_conversation_id`** BIGINT NULL (`docs/CUSTOMER_ROOM_CREATION_DESIGN.md` §6 · Fable DESIGN-READY) — 사람이 골라 둔 고객 채팅방(수락하면·계정 있으면 바로 들어감). 고객 추가·초대 수락은 방을 새로 만들지 않는다. 멱등 `scripts/migrate-project-client-join-room.js`(배포 슬롯 · reload 앞) · 백필 없음.
> **2026-12-15 — 업무 마감 알림** — `tasks.reminder_minutes`(1·1440·2880·10080, NULL = 끔)·`reminder_sent_at`(이 설정 몫 끝남)·`reminder_set_by`(켠 사람) + `idx_tasks_reminder`. 발송 몫 판정은 Task 모델 beforeSave 훅 → `services/taskReminder.applyOnSave` 한 곳 · 발송 `services/taskReminderCron`(5분). 운영 `dev-backend/scripts/migrate-task-reminder.js`(배포 슬롯, reload 전, 백필 없음). 설계 `docs/TASK_REMINDER_DESIGN.md`.

- 2026-12-15 — `calendar_events.gcal_personal_removed_at DATETIME NULL` (개인 구글 묘비 — 구글에서 지워진 일정을 백필·재시도가 되살리지 않게. 사람이 저장하면 NULL). `migrate-calendar-personal-tombstone.js`. `rules/calendar.md` «개인 구글 백필».
