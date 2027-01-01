const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Task extends Model {}

Task.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  business_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'businesses', key: 'id' }
  },
  conversation_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'conversations', key: 'id' }
  },
  source_message_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'messages', key: 'id' }
  },
  // N+87 Phase B — 메일 스레드에서 추출된 업무 (Q Mail ↔ Q Task 통합)
  email_thread_id: { type: DataTypes.INTEGER, allowNull: true },
  source_email_message_id: { type: DataTypes.INTEGER, allowNull: true },
  // N+88 — Q Note 세션에서 추출된 업무 (Q Note ↔ Q Task 브릿지, cross-DB 역참조)
  qnote_session_id: { type: DataTypes.INTEGER, allowNull: true },
  title: {
    type: DataTypes.STRING(300),
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  // 결과물 — 리치 HTML (TipTap). 업무 완료 시 산출물 본문
  body: {
    type: DataTypes.TEXT('long'),
    allowNull: true
  },
  assignee_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' }
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'clients', key: 'id' }
  },
  status: {
    // 메인 상태 (단일 포커스). 각 컨펌자의 상태는 task_reviewers.state 에 별도 추적.
    //  not_started     — 미진행
    //  waiting         — 진행대기 (기간 도래) — 조회 시점에 on-the-fly 로도 계산
    //  in_progress     — 진행중 (진행률 > 0)
    //  reviewing       — 컨펌중 (담당자가 컨펌 요청 보낸 상태)
    //  revision_requested — 수정요청 (컨펌자 중 1명이라도 revision)
    //  done_feedback   — **승인완료 · 마무리 대기** (2026-09-12 부활. 2026-04-25~09-12 은 폐지 상태였다).
    //                     컨펌 정책이 충족되면 여기로 온다 — 완료가 아니다. `completed_at`·진행률 100 을
    //                     찍지 않으며, 담당자가 "최종 완료" 를 눌러야 completed 로 간다.
    //                     Irene: *"컨펌 다 받으면 완료 상태가 되는데 그러면 담당자가 확인을 못하잖아.
    //                     승인완료함 << 이렇게 단계 하나 완료 앞에 있어야 하지 않아?"*
    //                     ★ 폐지값을 되살린 것이라 **운영 ENUM ALTER 가 없다**(값이 계속 살아 있었다).
    //                     옛 축(요청자 피드백)과 다르다 — 지금은 **담당자가 닫는다**.
    //                     전이 정본: services/actions/task_actions.js recalcStatusFromReviewers
    //  completed       — 최종 완료 (컨펌 정책 충족 시 자동, 또는 컨펌자 0명일 때 담당자가 직접)
    //  canceled        — 취소
    //  on_hold         — 보류 (#206). 활성 상태 어디서든 진입. 해제 시 hold_prev_status 로 복귀.
    //                     "일이 멈춤"의 선언 — 이번 주 목록에서 빠지고 실제시간 누적이 멈춘다.
    //  external_review — 외부컨펌중 (#206). 고객·외주 등 PlanQ **밖**의 회신 대기.
    //                     내부 컨펌(reviewing, task_reviewers)과 다른 축 — reviewer row 도 승인 액션도 없다.
    //                     in_progress 에서만 진입/복귀. 이번 주 목록에는 남는다 (마감 책임 = 담당자).
    // ★ ENUM 값은 **끝에 append 만** — 중간 삽입·순서 변경 금지 (테이블 리빌드 + 기존 행 재매핑 리스크).
    type: DataTypes.ENUM(
      'not_started', 'waiting', 'in_progress',
      'reviewing', 'revision_requested', 'done_feedback',
      'completed', 'canceled',
      'on_hold', 'external_review'
    ),
    defaultValue: 'not_started'
  },
  // #206 보류 — 해제 시 복귀 목적지. TaskStatusHistory 에서 파생하지 않는 이유:
  // routes/tasks.js 의 PUT history 기록이 try/catch silent-fail 이라 권위 소스로 부적합.
  hold_prev_status: {
    type: DataTypes.STRING(30),
    allowNull: true,
    defaultValue: null,
  },
  // #206 보류 사유 (선택). 해제 시 NULL 초기화 — 영구 이력은 TaskStatusHistory.note 에 남는다.
  hold_reason: {
    type: DataTypes.STRING(500),
    allowNull: true,
    defaultValue: null,
  },
  // ─── 사이클 P8 — Cue 팀원화 ───
  // assignee_id 가 워크스페이스의 Cue 사용자(is_ai=true) 면 자동 실행.
  // cue_kind 가 정의된 종류 → cue_orchestrator 호출 → 결과물 task.body 에 저장 + status=reviewing
  // null 이거나 unknown → status=blocked (사용자가 무엇을 시킬지 명세 보강 필요)
  cue_kind: {
    type: DataTypes.ENUM('summarize', 'draft_reply', 'categorize', 'research'),
    allowNull: true,
    defaultValue: null,
  },
  // Cue 가 결과물 만들면 어디서 가져올 컨텍스트인지 — task 가 직접 들고있는 자료 ID
  cue_context_ref: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
    comment: 'e.g. {meeting_id, conversation_id, kb_doc_ids, post_ids}',
  },
  // ─── 컨펌 정책 + 라운드 ───
  review_policy: {
    type: DataTypes.ENUM('all', 'any'),
    defaultValue: 'all',
    comment: 'all: 전원 승인 / any: 1명이라도 승인',
  },
  review_round: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    comment: '컨펌 요청 라운드 번호. 담당자가 재제출할 때마다 +1',
  },
  // ─── 고객 컨펌 옵션 ───
  requires_client_review: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  client_share_custom: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    comment: 'true 면 고객에게 별도 내용 공유, false 면 업무 내용 그대로',
  },
  client_share_content: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  // ─── 출처 (Q Talk / 내부요청 / 수동) ───
  source: {
    type: DataTypes.ENUM('manual', 'internal_request', 'qtalk_extract'),
    defaultValue: 'manual',
  },
  // provenance(정보성 표시 전용) — 어떤 경로로 생성됐는지. 'cue'=Cue 대화형 실행(확인 카드 클릭).
  //   source(워크플로우 필드)와 분리: source 는 담당자 배정에 따라 override 되므로 provenance 로 못 씀.
  //   권한/재무/전이 로직에 절대 물리지 않는 display-only 컬럼. ENUM 아님(값 확장 시 수동 ALTER 회피).
  created_via: {
    type: DataTypes.STRING(20),
    allowNull: true,
    defaultValue: null,
  },
  request_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
    comment: '요청자 user_id. 수동 생성 시 null, 내부요청/qtalk 이면 요청자',
  },
  request_ack_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: '담당자가 [요청 확인완료] 누른 시각',
  },
  // 수정요청 뒤 담당자가 업무 상세를 처음 연 시각(2026-12-07 docs/TASK_REVIEW_SEEN_DESIGN.md) — 표시 정보일 뿐(단계·배지 X).
  //   수정요청이 올 때마다 비운다. 화면은 마지막 수정요청 시각보다 뒤일 때만 «담당자 열어봄» 으로 그린다. 고객에게는 싣지 않는다.
  revision_seen_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  // ★ 아래 둘은 **이름이 비슷하지만 완전히 다른 개념**이다. 헷갈리면 사고가 난다.
  //   · priority_order — 사용자가 **주간 목록에서 손으로 매기는 랭킹**(1=맨 위).
  //     쓰기 경로가 routes/task_priority.js 하나뿐이고(다른 경로는 400 으로 막힘),
  //     정렬 사슬 3곳(서버 taskPriority.js · QTaskPage · TaskPopoutView)이 문자 그대로 같아야 한다.
  //   · priority_level — **이 일이 얼마나 중요한가**(#353 ⑤). AI 가 판단하거나 사람이 고른다.
  //     정렬에 개입하지 않는다 — 개입하면 위 랭킹 체계가 오염된다.
  priority_order: {
    type: DataTypes.INTEGER,
    allowNull: true,
    comment: 'User-defined sort order (1=highest) — 주간 랭킹. priority_level(중요도)과 다름',
  },
  // #353 ⑤ — LLM 은 여태 우선순위를 **만들고 있었는데 저장할 자리가 없어 매번 버려졌다**
  //   (task_actions.js 옛 주석: "저장되는 척만 하는 죽은 코드").
  //   NULL = 미지정. 기본값을 'normal' 로 두면 옛 업무 251건이 전부 "보통" 으로 표시돼
  //   **시스템이 채운 값이 사용자 입력처럼 보인다**(memory feedback_system_filled_not_user_input).
  priority_level: {
    type: DataTypes.ENUM('low', 'normal', 'high', 'urgent'),
    allowNull: true,
    defaultValue: null,
    comment: '#353 ⑤ 중요도(AI/사람). priority_order(주간 랭킹)와 다른 개념',
  },
  start_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  due_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  completed_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // ─── 시간 추적 ───
  estimated_hours: {
    type: DataTypes.DECIMAL(5, 1),
    allowNull: true,
  },
  actual_hours: {
    type: DataTypes.DECIMAL(5, 1),
    defaultValue: 0,
  },
  // 'auto' (status 전환 시간 자동 누적) vs 'user' (사용자 직접 입력 — 자동 누적 정지). 사이클 N+6.
  actual_source: {
    type: DataTypes.ENUM('auto', 'user'),
    defaultValue: 'auto',
    allowNull: false,
  },
  progress_percent: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  planned_week_start: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Monday of the week this task is planned for',
  },
  // D3 #65 프로젝트 캔버스 — 핵심 추진과제(워크스트림) 귀속. 같은 프로젝트의 workstream 만.
  workstream_id: {
    type: DataTypes.BIGINT,
    allowNull: true,
    references: { model: 'project_workstreams', key: 'id' },
    onDelete: 'SET NULL',
    comment: 'project_workstreams.id (nullable)',
  },
  // R1 — 주요 업무(마일스톤) 표시. 일정 타임라인에서 강조 포인트로 노출.
  is_milestone: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    comment: '주요 업무(마일스톤) — 타임라인 강조 + 주요만 보기 필터',
  },
  category: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' }
  },
  from_candidate_id: {
    type: DataTypes.BIGINT,
    allowNull: true,
    references: { model: 'task_candidates', key: 'id' }
  },
  // ─── 정기업무 (recurring task) ───
  // RRULE 표준 문자열 (예: 'FREQ=WEEKLY;BYDAY=MO;COUNT=10').
  // 시리즈의 "원본"(parent)에만 채워짐. 자동 생성된 인스턴스는 null.
  recurrence_rule: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  // 시리즈 parent task id. 본인이 parent 면 자기 id, 자동 생성된 인스턴스면 parent id.
  // 시리즈 추적 + "이 시리즈의 모든 향후 인스턴스 수정/삭제" 동작 지원.
  // #349 — 시리즈의 **미수행 회차 정책**. 루틴은 원래 "그날 안 하면 넘어가는" 성격인데,
  //   안 한 회차가 not_started 로 남아 지연으로 쌓이면 인사이트 경고 + 프로젝트 health red 가 된다
  //   (평일 데일리 2~3건이면 하루만 놓쳐도 문턱에 닿는다). 그 정리를 사람이 매주 손으로 하고 있었다.
  //   carry(기본) = 현행 그대로 남긴다 / auto_skip = 다음 회차를 만들 때 지난 미수행 회차를 자동 마감.
  //   ★ 기본값을 carry 로 두는 이유: 기존 시리즈의 동작을 바꾸지 않기 위해서다(옵트인).
  miss_policy: {
    type: DataTypes.ENUM('carry', 'auto_skip'),
    allowNull: false,
    defaultValue: 'carry',
  },
  recurrence_parent_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'tasks', key: 'id' },
  },
  // cron generator 가 다음 인스턴스를 생성할 마감일. parent 의 다음 occurrence date.
  // 종료 조건 (COUNT/UNTIL) 도달 시 null.
  next_occurrence_at: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  // 공유 링크 (사이클 N+4 — 통합 공유 시스템)
  // share_token NOT NULL 이면 /public/tasks/:token 미리보기 가능. NULL 이면 공유 비활성.
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  shared_at: { type: DataTypes.DATE, allowNull: true },
  share_password_hash: { type: DataTypes.STRING(255), allowNull: true },
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 공개 범위·보안등급 (2026-10-12) — 문서(Post)·일정과 **같은 두 축**. docs/TASK_SECURITY_LEVEL_DESIGN.md ───
  //   Irene: *"문서랑 일정처럼 워크스페이스 특정 멤버 나만보기 등 같은 기능 … 보안등급도 있잖아. 기존 기능 그대로."*
  //   vlevel: L1 나만 보기 · L2 프로젝트(이 업무의 프로젝트) 또는 특정 멤버(target_member_ids) · L3 워크스페이스 · L4 외부.
  //     ★ 업무에 이름이 박힌 사람(담당·요청·컨펌자)은 범위와 무관하게 본다 — 일정의 «초대받은 참석자» 와 같은 규칙.
  //     ★ owner/admin 도 남의 L1 은 못 본다(2026-10-09 D2 — 문서·일정과 같다).
  //   security_level: general / internal / confidential — 일반 외에는 외부 공유(공개 링크·게스트 링크) 차단.
  //   판정 한 곳: middleware/access_scope canAccessTask · taskListWhere. 기존 행 = L3·general(지금 그대로).
  //   운영 스키마: scripts/migrate-task-security-level.js (배포 슬롯, 코드보다 먼저).
  vlevel: {
    type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'),
    allowNull: false,
    defaultValue: 'L3',
  },
  target_member_ids: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  security_level: {
    type: DataTypes.ENUM('general', 'internal', 'confidential'),
    allowNull: false,
    defaultValue: 'general',
  },
  // ─── 마감 알림 (2026-12-15 · Irene «중요한 건 일정처럼 알림설정» · Fable 설계 docs/TASK_REMINDER_DESIGN.md) ───
  //   업무 한 건에 설정 하나(공유) · 기본 꺼짐 · 기준 = 마감일 09:00(워크스페이스 시간대) − reminder_minutes.
  //   허용값·발송 시각·«이미 지난 시각이면 보내지 않음» 판정은 services/taskReminder 한 곳 — 아래 beforeSave 훅이 부른다
  //   (마감일이 바뀌는 모든 길: 상세 저장·일정 옮기기·반복 회차·복사). 발송은 services/taskReminderCron.
  reminder_minutes: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
  reminder_sent_at: { type: DataTypes.DATE, allowNull: true, defaultValue: null },
  reminder_set_by: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
}, {
  sequelize,
  tableName: 'tasks',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'tasks_share_token_hash_unique' },
    
    { unique: true, fields: ['share_token'], name: 'tasks_share_token_unique' },
    { fields: ['reminder_minutes', 'reminder_sent_at', 'due_date'], name: 'idx_tasks_reminder' },
  ],
});

// 마감일·알림 설정이 바뀌면 «이 설정 몫» 을 다시 정한다 — 판정은 services/taskReminder.applyOnSave 한 곳.
Task.addHook('beforeSave', 'taskReminder', (task, options) => require('../services/taskReminder').applyOnSave(task, options));

module.exports = Task;
