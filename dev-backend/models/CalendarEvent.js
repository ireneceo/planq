const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CalendarEvent extends Model {}

CalendarEvent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  project_id: { type: DataTypes.BIGINT, allowNull: true },
  title: { type: DataTypes.STRING(300), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  location: { type: DataTypes.STRING(300), allowNull: true },
  start_at: { type: DataTypes.DATE, allowNull: false },
  end_at: { type: DataTypes.DATE, allowNull: false },
  all_day: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // 개인일정 팔레트/분류
  category: {
    type: DataTypes.ENUM('personal', 'work', 'meeting', 'deadline', 'other'),
    allowNull: false,
    defaultValue: 'work',
  },
  // 일정 분류(2026-11-27, docs/CALENDAR_CATEGORIES_DESIGN.md) — 정본. NULL 이면 같은 business 의 code = category 행으로 읽는다.
  //   위 category 는 거울(시스템 = 그 code, 커스텀 = 'other'). 쓰기는 services/calendarCategories.resolveInput 을 거친다.
  //   운영 스키마: scripts/migrate-calendar-categories.js (코드 배포 전).
  category_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'calendar_categories', key: 'id' } },
  // hex #RRGGBB — null 이면 프로젝트 색 상속 또는 카테고리 팔레트
  color: { type: DataTypes.STRING(20), allowNull: true },
  // RFC5545 RRULE (Phase C)
  rrule: { type: DataTypes.STRING(500), allowNull: true },
  // 화상 미팅 (Phase D — N+13 사이클에 Daily.co 폐지, Google Meet 채택)
  // ENUM 에 'daily' 잔존 = 옛 row 호환 (운영에 옛 daily row 가 있을 경우).
  //   새 row 는 'google_meet' / 'manual' 만 작성됨.
  //   마이그레이션 후 잔존 'daily' row 가 0건이면 다음 사이클에 ENUM 정리.
  meeting_url: { type: DataTypes.STRING(500), allowNull: true },
  meeting_provider: {
    type: DataTypes.ENUM('google_meet', 'manual', 'daily'),
    allowNull: true,
  },
  // N+63 — Google Calendar event id. PlanQ → Google Calendar 단방향 sync.
  // Meet 자동 발급 시 생성되는 Google Calendar event 의 id 저장 →
  // 이후 PUT (시간/제목/설명 변경) / DELETE 시 같은 google event 를 update/delete 하여 sync.
  // null = PlanQ only (Meet 발급 안 한 일반 이벤트).
  gcal_event_id: { type: DataTypes.STRING(100), allowNull: true },
  // 일정 단위 "구글 캘린더에 올리기" — **팀/개인 각각** (Irene 지적 2026-07-27).
  //   팀 캘린더와 개인 캘린더는 연결된 구글 계정이 다르다. 스위치가 하나면
  //   "팀엔 올리고 내 캘린더엔 안 올린다" 를 표현할 수 없다.
  //   끄면 calendarSync.reconcile 이 그 목적지에서 회수한다 — 남겨두면 "안 지워진다" 호소가 반복된다.
  //   ★ DB 컬럼만 추가하고 이 필드를 빠뜨리면 값이 undefined 라 토글이 조용히 무시된다.
  gcal_sync_workspace: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  gcal_sync_personal: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  // 묘비 — 개인 구글 사본이 회수됐다는 표시: 구글에서 지워짐(역동기화 cancelled · update 404/410) · 연결 해제(revoke 뒤라 구글 사본은 남는다) · 권한이 없어 못 지운 채 링크만 걷힘. 2026-12-15 · docs/CALENDAR_DEFAULT_DEST_DESIGN.md 2단계.
  //   이 값이 있으면 개인 캘린더로 다시 올리지 않는다(백필·재시도·팀 백필·예약 전이 모두 — resolveTargets 가 본다).
  //   지우는 곳은 사람이 그 일정을 저장하는 길(화면 PUT·행동 계층 update)뿐 — «다음 저장 때 다시 만들어진다» 는 종전 계약.
  gcal_personal_removed_at: { type: DataTypes.DATE, allowNull: true },
  // N+63 — 임박 알림 (start_at - reminder_minutes 시점에 attendees 에게 알림 발송).
  // null = 알림 비활성. 5/10/15/30/60 분 등. EventDrawer 셀렉트로 사용자 설정.
  reminder_minutes: { type: DataTypes.INTEGER, allowNull: true },
  // 중복 발송 방지 — cron 이 한 이벤트당 한 번만 발송. null = 아직 안 보냄.
  reminder_sent_at: { type: DataTypes.DATE, allowNull: true },
  // N+63 P2a — 정기일정 "이 일정만" / "앞으로 모두" 변경 (RFC 5545 exception pattern).
  //   recurrence_parent_id: null = master (rrule 보유) 또는 일반 단일. 값 = exception child (이 회차만 다름)
  //   recurrence_id: exception child 가 대체하는 master 의 회차 date (YYYY-MM-DD)
  //   exception_dates: master 의 EXDATE 배열 — rrule expansion 시 이 date 의 회차는 skip
  recurrence_parent_id: { type: DataTypes.BIGINT, allowNull: true },
  recurrence_id: { type: DataTypes.DATEONLY, allowNull: true },
  exception_dates: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  // 공용(business) / 개인(personal) — personal 은 created_by 본인만 조회 [legacy]
  // N+65 — vlevel 통합. visibility 컬럼은 backward-compat 으로 유지 (hook 가 vlevel ↔ visibility 양방향 동기).
  visibility: {
    type: DataTypes.ENUM('personal', 'business'),
    allowNull: false,
    defaultValue: 'business',
  },
  // ─── N+65 — 4단계 Visibility (VISIBILITY_VOCABULARY.md 정합) ───
  // L1=개인(created_by 본인만) / L2=팀 (project_id 또는 target_member_ids) /
  // L3=워크스페이스 전체 / L4=외부(특정 고객 + share_token)
  vlevel: {
    type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'),
    allowNull: true,
    defaultValue: null,
  },
  // L2-members 분기: 워크스페이스 안 특정 user 만 접근
  target_member_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // L4 분기: 특정 client 다중
  target_client_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  created_by: { type: DataTypes.INTEGER, allowNull: false },
  // 공유 링크 (사이클 N+4 — 통합 공유 시스템)
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  shared_at: { type: DataTypes.DATE, allowNull: true },
  share_password_hash: { type: DataTypes.STRING(255), allowNull: true },
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  // provenance(정보성 표시 전용) — 'cue'=Cue 대화형 실행. 권한/전이 로직 무접촉 display-only.
  created_via: { type: DataTypes.STRING(20), allowNull: true, defaultValue: null },
  // 고객 창구 상담 예약(CLIENT_ENTRY P2) — NULL = 보통 일정. 값이 있으면 «고객이 신청한 일정» 이다.
  //   ★ 이 값을 바꾸는 문은 **services/booking.js 하나**다(승인·제안·거절·수락·취소).
  //     다른 곳에서 update 하면 메일·알림·감사·영업 단계가 조용히 빠진다(salesStage.setStage 와 같은 규약).
  //   ★ 끝남(done)은 값이 아니다 — confirmed && end_at < now 로 파생한다(설계 §4.6).
  //   운영 스키마: scripts/migrate-calendar-booking-status.js (코드 배포 전).
  // 업무 연결(2026-10-07) — 이 일정이 어느 업무를 위한 것인가. 제목은 복사하지 않는다(보여줄 때 보는 사람 기준으로 읽는다).
  task_id: { type: DataTypes.INTEGER, allowNull: true },
  booking_status: {
    type: DataTypes.ENUM('requested', 'proposed', 'confirmed', 'declined', 'canceled'),
    allowNull: true,
    defaultValue: null,
  },
  // ★ DATETIME(3) — 역방향 동기화(구글→PlanQ)의 충돌 판정 기준 컬럼이다.
  //   구글의 `updated` 는 밀리초인데 이쪽이 초 정밀도면 **같은 초 안의 두 변경이 동률**이 되어
  //   "최신 우선" 규칙이 사실상 동전 던지기가 된다. posts 에서 같은 계열의 사고가 이미 있었다
  //   (같은 초 두 저장이 낙관적 잠금을 통과해 남의 본문을 덮음 → DATETIME(3) 승격으로 해결).
  //   정밀도 확대라 기존 값은 .000 패딩될 뿐 잘리지 않는다.
  createdAt: { type: DataTypes.DATE(3), allowNull: false, field: 'created_at' },
  updatedAt: { type: DataTypes.DATE(3), allowNull: false, field: 'updated_at' },
}, {
  sequelize,
  tableName: 'calendar_events',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'calendar_events_share_token_hash_unique' },
    
    { fields: ['business_id', 'start_at'] },
    { fields: ['business_id', 'project_id'] },
    { fields: ['created_by'] },
    { unique: true, fields: ['share_token'], name: 'calendar_events_share_token_unique' },
    { fields: ['business_id', 'vlevel'], name: 'calendar_events_biz_vlevel' },
    { fields: ['business_id', 'booking_status'], name: 'calendar_events_biz_booking' },
    { fields: ['business_id', 'task_id'], name: 'calendar_events_biz_task' },
    { fields: ['business_id', 'category_id'], name: 'calendar_events_biz_category' },
  ],
});

// N+65 — vlevel ↔ visibility 양방향 동기 hook (옛 라우트도 정합 유지)
// vlevel 명시되면 visibility 도 동기 (personal=L1, business=L2/L3/L4)
// vlevel 없으면 visibility 로 추론 (personal→L1, business→L3)
CalendarEvent.addHook('beforeSave', (event) => {
  if (event.vlevel) {
    event.visibility = event.vlevel === 'L1' ? 'personal' : 'business';
  } else {
    event.vlevel = event.visibility === 'personal' ? 'L1' : 'L3';
  }
});

module.exports = CalendarEvent;
