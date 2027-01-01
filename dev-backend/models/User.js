const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class User extends Model {}

User.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  // 사이클 N+61 — column-level unique 제거. indexes 배열 명시 (sync 누적 차단)
  email: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  // 이메일 변경 OTP (P-1.5)
  // 새 이메일에 6자리 코드 발송 → verify 시 email 로 교체. 미검증 동안 pending_email 에 보관.
  pending_email: { type: DataTypes.STRING(100), allowNull: true },
  email_change_otp_hash: { type: DataTypes.STRING(64), allowNull: true },
  email_change_otp_expires_at: { type: DataTypes.DATE, allowNull: true },
  email_change_otp_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  email_change_locked_until: { type: DataTypes.DATE, allowNull: true },
  // primary 이메일 인증 시각 (회원가입 시 가입 인증 메일 클릭한 시점)
  email_verified_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 비밀번호 재설정 (forgot/reset, 2026-05-05) ───
  // 토큰 — 메일로 발송된 1회용 reset 링크. SHA-256 해시 저장 (raw token 은 메일에만).
  password_reset_token: { type: DataTypes.STRING(64), allowNull: true },
  password_reset_expires: { type: DataTypes.DATE, allowNull: true },
  // ─── 회원가입 이메일 인증 (signup verify, 2026-05-05) ───
  // 가입 직후 발송된 verify 링크 토큰 (해시). email_verified_at 가 null 일 때만 의미.
  email_verify_token: { type: DataTypes.STRING(64), allowNull: true },
  email_verify_expires: { type: DataTypes.DATE, allowNull: true },
  // ─── 약관 동의 (legal, 2026-05-05) ───
  // 가입 시 또는 약관 변경 후 재동의 시점·버전 기록. 한국 개인정보보호법 + GDPR 명시 동의.
  terms_accepted_at: { type: DataTypes.DATE, allowNull: true },
  terms_version: { type: DataTypes.STRING(20), allowNull: true },
  privacy_accepted_at: { type: DataTypes.DATE, allowNull: true },
  privacy_version: { type: DataTypes.STRING(20), allowNull: true },
  // 가입 출처(처음 들어온 곳) — 2026-10-01. 'l.threads.com'·'naver'·'direct'·'utm:<값>' 처럼 도메인/표식 하나뿐.
  //   쿠키·IP 는 저장하지 않는다(랜딩 방문 집계와 같은 원칙). NULL = 기록 이전 가입자 또는 출처 미상.
  //   쓰는 문은 하나 — routes/landing_visits.js POST /signup-source (가입 24시간 안 · 비어 있을 때만).
  signup_source: { type: DataTypes.STRING(80), allowNull: true },
  // 가입한 요청의 접속 나라(IP 로 추정, IP 미보관 · services/geoCountry) — NULL = 기록 전 가입 (2026-12-08)
  signup_country: { type: DataTypes.CHAR(2), allowNull: true },
  // 보조 이메일 (복구용) — primary 와 별도. 인증된 후에만 활성.
  secondary_email: { type: DataTypes.STRING(100), allowNull: true },
  secondary_email_verified_at: { type: DataTypes.DATE, allowNull: true },
  pending_secondary_email: { type: DataTypes.STRING(100), allowNull: true },
  secondary_email_otp_hash: { type: DataTypes.STRING(64), allowNull: true },
  secondary_email_otp_expires_at: { type: DataTypes.DATE, allowNull: true },
  secondary_email_otp_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  secondary_email_locked_until: { type: DataTypes.DATE, allowNull: true },
  // ─── 업무 흐름 (Focus) 개인 설정 — 사이클 N+26 ───
  // N+63 — default ON 변경 (사용자 호소). 옛 OFF 사용자는 변경 없음 (column 만 default 변경, 기존 row 영향 X).
  // 사용자가 명시 OFF 만 차단.
  focus_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '업무 흐름 기능 ON/OFF (N+63: 기본 ON)' },
  focus_idle_min: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 15, comment: '유휴 감지 임계 (분)' },
  focus_auto_pause_min: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30, comment: '자동 일시정지 시간 (분)' },
  focus_daily_prompt: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '아침 시작 안내 모달 (focus_enabled=true 시만 효과)' },
  // #208 — 업무를 시작하면 출근도 같이 찍는다. 출근 도장을 따로 누르게 하면
  //   유연근무에서 자꾸 잊고, "어제 출근이 없다" 는 정정 요청만 늘어난다.
  attendance_prompt_on: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '그날 첫 진입 때 «출근하셨어요?» 묻기 (docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md)' },
  attendance_auto_office: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, comment: '사무실 네트워크에서 앱을 열면 자동 출근 (docs/ATTENDANCE_ARRIVAL_DESIGN.md)' },
  auto_clock_in_on_focus: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '업무 시작 시 자동 출근 (#208)' },
  focus_prompt_last_dismissed_date: { type: DataTypes.DATEONLY, allowNull: true, comment: '"오늘 다시 보지 않기" 누른 날짜' },
  username: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  password_hash: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  // 다국어 이름 — 사이클 F (글로벌 클라이언트 정합).
  // 예: { ko: "김오너", en: "Owen Kim" }. 미입력 언어는 name (default) fallback.
  // viewer 의 i18n 언어 기준으로 displayName(user, viewerLang) 헬퍼가 결정.
  name_localized: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  phone: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  avatar_url: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  platform_role: {
    type: DataTypes.ENUM('platform_admin', 'user'),
    defaultValue: 'user'
  },
  status: {
    type: DataTypes.ENUM('active', 'suspended', 'deleted'),
    defaultValue: 'active'
  },
  // 계정 삭제(회원 탈퇴) — ACCOUNT_DELETION_DESIGN. status='deleted'+예약 후 30일 유예→익명화.
  deletion_requested_at: { type: DataTypes.DATE, allowNull: true },
  deletion_scheduled_at: { type: DataTypes.DATE, allowNull: true },
  anonymized_at: { type: DataTypes.DATE, allowNull: true },
  // 이 시각까지 나간 접속 토큰은 받지 않는다(모두 끊기 · services/accessToken)
  sessions_valid_from: { type: DataTypes.DATE, allowNull: true },
  two_factor_on_at: { type: DataTypes.DATE, allowNull: true },   // 2단계 인증을 켠 시각(끄면 NULL) — 판정은 services/twoFactor 한 곳. 응답에 싣지 않는다
  last_login_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 옛 토큰 칸 3개 — 아무도 안 쓴다. 값만 비운다(scripts/migrate-clear-old-user-tokens.js).
  //   ★ 모델에서 빼면 배포의 sync-database(alter)가 **그 자리에서 칸을 지운다** — 도는 옛 코드와 롤백한 코드의 로그인이 500 이 된다.
  //     값 비운 코드가 운영에서 한 배포 주기를 지난 뒤, 그때 모델에서 뺀다.
  refresh_token: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  reset_token: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  reset_token_expires: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 사용자 인터페이스/번역 기본 언어 (ISO 639-1 코드: ko, en, ja, zh, ...)
  // Q Note 등에서 "내가 보고 싶은 언어"의 디폴트로 사용. 회원가입 시 브라우저 언어로 자동 세팅.
  language: {
    type: DataTypes.STRING(10),
    allowNull: false,
    defaultValue: 'ko'
  },
  // 사용자 프로필 (Q Note 답변을 "나"로서 생성할 때 사용)
  bio: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  expertise: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  organization: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  job_title: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  // 언어별 4개 skill (reading/speaking/listening/writing) 수준 1-6
  // 예: {"ko":{"reading":6,"speaking":6,"listening":6,"writing":6},"en":{"reading":4,"speaking":3,"listening":3,"writing":3}}
  language_levels: {
    type: DataTypes.JSON,
    allowNull: true
  },
  // 전문 지식 수준: 'layman' | 'practitioner' | 'expert'
  expertise_level: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  // 답변 스타일 기본값 (회의 시작 시 override 가능)
  answer_style_default: {
    type: DataTypes.STRING(2000),
    allowNull: true
  },
  // 답변 길이 기본값: 'short' | 'medium' | 'long'
  answer_length_default: {
    type: DataTypes.STRING(20),
    allowNull: true,
    defaultValue: 'medium'
  },
  // AI 팀원(Cue) 플래그. true 면 로그인 불가, 자동 생성된 시스템 계정
  is_ai: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  // #259 — 무로그인 게스트의 **그림자 계정**. 로그인·비밀번호 재설정·OAuth 매칭에서 전부 막힌다.
  //   메시지 sender_id 가 NOT NULL 이라 게스트 발언에도 사람 행이 필요한데, 그 자리를 이것이 채운다.
  //   (sender_id 를 nullable 로 푸는 것은 unread 집계·표시명·프론트 소비처 전체의 대수술이다.)
  is_guest: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    comment: '#259 shadow guest account - login blocked',
  },
  // 마지막으로 선택한 워크스페이스 — 로그인 후 자동 진입 + 워크스페이스 스위처 기본값
  // 멤버십이 끊기거나 삭제되면 SET NULL → 첫 가용 워크스페이스로 fallback
  active_business_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  // 개인 타임존 (IANA tz id). null 이면 프론트가 브라우저 tz 로 fallback.
  timezone: {
    type: DataTypes.STRING(64),
    allowNull: true
  },
  // 개인 참조 타임존 배열 (문자열 배열 JSON)
  reference_timezones: {
    type: DataTypes.JSON,
    allowNull: true
  },
  // 날짜·시간 표시 형식 (2026-09-28, Irene 승인 09-27). **NULL = 화면 언어별 자동**
  //   (ko `2026. 9. 27.`·24시간·일요일 시작 / en `Sep 27, 2026`·12시간·일요일 시작).
  //   값의 뜻은 dev-frontend/src/utils/dateFormat.ts 가 정본 — 여기 ENUM 과 같이 바꾼다.
  //   운영 적용: scripts/migrate-user-date-prefs.js (멱등, 코드 배포 전).
  date_format: {
    type: DataTypes.ENUM('ymd', 'mdy', 'dmy'),
    allowNull: true
  },
  time_format: {
    type: DataTypes.ENUM('24h', '12h'),
    allowNull: true
  },
  week_start: {
    type: DataTypes.ENUM('sun', 'mon'),
    allowNull: true
  },
  // #194 제품 공지/체인지로그 — "새 소식" 미읽음 워터마크.
  //   이 시각 이후 발행된 updates 공지(help_articles.blog_category='updates')를 미읽음으로 집계.
  //   null = 아직 한 번도 안 봄 → 최근 공지 전부 미읽음(온보딩).
  whats_new_seen_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  sequelize,
  tableName: 'users',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['email'], name: 'users_email_unique' },
    { unique: true, fields: ['username'], name: 'users_username_unique' },
  ],
});

module.exports = User;
