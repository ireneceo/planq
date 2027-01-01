const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class BusinessMember extends Model {}

BusinessMember.init({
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
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: true, // 초대 pending 단계에서는 아직 user 매칭 전이라 null 허용
    references: { model: 'users', key: 'id' }
  },
  invite_token: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  invite_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  invite_email: {
    type: DataTypes.STRING(200),
    allowNull: true,
  },
  invited_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  removed_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: '워크스페이스에서 제거된 시각 (soft delete). null 이면 활성 멤버',
  },
  removed_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
  },
  // 제거 사유 — 계정 탈퇴로 removed 된 것만 복구 시 되살리기 위한 구분 마커 (ACCOUNT_DELETION_DESIGN 🔴B).
  //   'account_deletion' = 탈퇴 유예 진입 시 마크. 복구 시 이 값 + removed_at>=deletion_requested_at 인 row 만 원복.
  removed_reason: {
    type: DataTypes.STRING(40),
    allowNull: true,
  },
  // 'owner' = 사업자 대표, 'admin' = 관리자급 직원 (owner급 위임 — 타인 자원 관리·멤버 권한 관리, 재무 owner_only 제외), 'member' = 멤버, 'ai' = Cue 전용
  // ENUM 순서는 모델·dev DB·운영 DB 3곳 동일해야 sync-database 가 재-ALTER 를 반복하지 않음 (admin 은 append)
  role: {
    type: DataTypes.ENUM('owner', 'member', 'ai', 'admin'),
    defaultValue: 'member'
  },
  // 초대할 때 정한 권한(2026-11-06 Irene «초대할 때부터 권한») — 수락(services/invites.acceptInvite)이 role 로 옮긴다.
  //   수락 전 행의 role 은 늘 'member'(user_id NULL 행이 owner/admin 목록에 끼지 않게). NULL = 옛 초대 = member.
  //   운영: scripts/migrate-invited-role.js(배포 슬롯 — 모델이 SELECT 하므로 코드보다 먼저).
  invited_role: {
    type: DataTypes.ENUM('member', 'admin'),
    allowNull: true,
  },
  // 워크스페이스별 이름 (null 이면 User.name 사용). 한 사용자가 여러 워크스페이스에서 다른 표시 이름을 가질 수 있음.
  name: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  // 워크스페이스별 다국어 이름 — 예: { ko: "김오너", en: "Owen Kim" }. null 이면 User.name_localized fallback.
  name_localized: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 사이드바 «메뉴 편집» — 이 워크스페이스에서 이 사람이 고른 순서·숨김(2026-10-16).
  //   { v:1, sections: { features: { order:[key], hidden:[key] }, personal: {...} } } · NULL = 기본 그대로.
  //   검증·정규화는 services/navPrefs.normalizeNavPrefs 한 곳. 운영: scripts/migrate-nav-prefs.js(배포 슬롯).
  nav_prefs: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 사이드바 «빠른 이동» 즐겨찾기(2026-12-19) — { v:1, items:[{id,type:'menu'|'path',key|path,label,icon,color,kind}] } · NULL = 없음.
  //   메뉴 편집(nav_prefs)과 칸을 가른다(Fable — 한 JSON 이면 «기본으로» 가 즐겨찾기를 지운다). 검증 services/navFavorites 한 곳.
  //   운영: scripts/migrate-nav-favorites.js(배포 슬롯). 설계 docs/SIDEBAR_QUICKNAV_DESIGN.md
  nav_favorites: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 표 열 설정 — 업무 목록 등에서 이 사람이 고른 열 순서·폭·숨김(2026-10-27, Irene «권고대로» 계정별).
  //   { v:1, tables: { '<tableId>': { order:[key], widths:{key:px}, hidden:[key] } } } · NULL = 전부 기본.
  //   검증·정규화는 services/tablePrefs 한 곳. 운영: scripts/migrate-table-prefs.js(배포 슬롯).
  table_prefs: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 새 일정 기본 등록처 — 이 워크스페이스에서 이 사람이 새 일정을 만들 때(화면·Cue·외부 AI) 기본 공개 범위·구글 체크(2026-12-14).
  //   { v:1, visibility:'team'|'private', gcal_workspace:bool, gcal_personal:bool } · NULL = 지금 동작(화면 팀 · AI 나만).
  //   검증·정규화·판정은 services/calendarPrefs 한 곳. 운영: scripts/migrate-calendar-prefs.js(배포 슬롯). docs/CALENDAR_DEFAULT_DEST_DESIGN.md
  calendar_prefs: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 이 워크스페이스 기본 명함(내 명함 중 하나) — 동료가 사람 팝오버·멤버 상세·조직도에서 본다(docs/NAME_CARD_V2_DESIGN.md 결정 3).
  //   운영 칸은 scripts/migrate-name-card-default.js(FK name_cards ON DELETE SET NULL). 모델이 SELECT 하므로 배포 슬롯이 먼저 돈다.
  default_card_id: { type: DataTypes.INTEGER, allowNull: true },
  // 공개 페이지·창구 «멤버 소개» 에 본인이 올린 명함 — **본인만** 켠다(대표도 남의 것은 못 켬). 기본 명함과 다른 칸이다(services/workspaceMembersPublic).
  //   운영 칸은 scripts/migrate-public-card.js(배포 슬롯 — 모델이 SELECT 하므로 코드보다 먼저).
  public_card_id: { type: DataTypes.INTEGER, allowNull: true },
  public_card_at: { type: DataTypes.DATE, allowNull: true },
  // 기본 역할 — 프로젝트에 넣을 때 미리 채워진다. 워크스페이스 역할 사전(member_roles)과 같은 목록(docs/MEMBER_ROLES_DESIGN.md)
  default_role: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  // 근태 대상 여부 — false = 이 워크스페이스에서 이 사람은 출퇴근을 기록하지 않는다(출근 묻기·자동 출근·위젯·지각/미출근 판정 없음).
  //   바로 적용(효력일 이력 아님 — 판정 규칙이 아니라 «기록을 만들지 말지»). 읽기·쓰기는 services/attendanceTracking 한 곳.
  //   운영 칸은 scripts/migrate-attendance-tracked.js(배포 슬롯 — 모델이 SELECT 하므로 코드보다 먼저). docs/ATTENDANCE_MEMBER_TRACKING_DESIGN.md
  attendance_tracked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  // 다시 켠 날(워크스페이스 날짜) — 판정은 그 다음 날부터(꺼 둔 동안이 미출근으로 뜨지 않게 · Fable 설계 판정 2). NULL = 처음부터 켜짐.
  attendance_tracked_since: { type: DataTypes.DATEONLY, allowNull: true },
  // 사무실 네트워크 확인 예외(상시 재택·외근직) · 직원 안내를 본 시각 — services/attendanceOffice 한 곳. docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §2.3
  attendance_office_exempt: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  attendance_office_notice_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 가용시간 설정 ───
  daily_work_hours: {
    type: DataTypes.DECIMAL(4, 1),
    defaultValue: 8.0,
  },
  weekly_work_days: {
    type: DataTypes.INTEGER,
    defaultValue: 5,
  },
  participation_rate: {
    type: DataTypes.DECIMAL(3, 2),
    defaultValue: 1.00,
  },
  // 운영 #50 — 이번 주 휴일 일수 (가용시간 = daily × (days - holidays) × rate). 페이지 이탈 후에도 유지.
  weekly_holidays: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  invited_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' }
  },
  joined_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // ─── Q Bill (Phase 0) — 단가·급여 (민감정보, owner 만 조회/편집) ───
  // 본인 단가 조회는 허용. 동료 단가는 owner 만.
  hourly_rate: { type: DataTypes.STRING(128), allowNull: true, comment: '시간당 단가 (청구/수익성 계산용)' },
  monthly_salary: { type: DataTypes.STRING(128), allowNull: true, comment: '월급 (내부 원가 계산용)' },
  // ─── Q Note 답변 생성용 프로필 (워크스페이스 단위) ───
  // 워크스페이스마다 다른 역할/전문성을 가질 수 있어 BusinessMember 단위로 저장.
  // null 이면 User 의 같은 필드 fallback.
  bio: { type: DataTypes.TEXT, allowNull: true },
  expertise: { type: DataTypes.STRING(500), allowNull: true },
  organization: { type: DataTypes.STRING(200), allowNull: true },
  job_title: { type: DataTypes.STRING(100), allowNull: true },
  // Q조직 D1 — 부서/팀 소속 (표시·집계 단위). organization 은 부서 미배정 시 legacy fallback.
  department_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'departments', key: 'id' } },
  team_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'teams', key: 'id' } },
  expertise_level: { type: DataTypes.STRING(20), allowNull: true, comment: 'novice/beginner/intermediate/advanced/expert (5단계)' },
  language_levels: { type: DataTypes.JSON, allowNull: true },
  answer_style_default: { type: DataTypes.STRING(2000), allowNull: true },
  answer_length_default: { type: DataTypes.STRING(20), allowNull: true, defaultValue: 'medium' },
  // 온보딩 «나» 묶음(알림·캘린더·앱·AI 앱)을 이 사람이 이 워크스페이스에서 닫은 시각. NULL = 아직 보임.
  //   워크스페이스 묶음은 businesses.onboarding_dismissed_at — 축이 다르다(services/onboarding.js).
  //   운영 적용: scripts/migrate-onboarding-personal-dismiss.js (멱등, 배포 슬롯)
  onboarding_dismissed_at: { type: DataTypes.DATE, allowNull: true, comment: 'personal onboarding dismissed at' }
}, {
  sequelize,
  tableName: 'business_members',
  timestamps: true,
  underscored: true,
  // 기본 스코프: 제거된 멤버는 권한 체크/조회에서 자동 제외
  // 제거된 멤버도 조회해야 하면 BusinessMember.unscoped() 사용
  defaultScope: {
    where: { removed_at: null }
  },
  indexes: [
    { unique: true, fields: ['business_id', 'user_id'] },
    { unique: true, fields: ['invite_token'], name: 'business_members_invite_token_unique' },
    { unique: true, fields: ['invite_token_hash'], name: 'business_members_invite_token_hash_unique' },
  ]
});

module.exports = BusinessMember;
