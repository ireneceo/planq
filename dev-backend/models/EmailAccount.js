// EmailAccount — 워크스페이스 단위 IMAP/SMTP 계정 (Q Mail M1)
// 비밀번호는 AES-256-GCM 암호화 (services/encryption.js).
// admin only — middleware/menu_permission.js requireMenu('qmail', 'admin')
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class EmailAccount extends Model {}

EmailAccount.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  email: { type: DataTypes.STRING(255), allowNull: false },
  display_name: { type: DataTypes.STRING(100), allowNull: true },
  // 서명 — 계정마다 다르다 (회사 공용 메일과 내 개인 메일의 서명이 같을 리 없다).
  //   HTML 로 저장하고 발송 시 본문 끝에 붙인다. 자동 삽입은 계정별로 끌 수 있다.
  signature_html: { type: DataTypes.TEXT, allowNull: true },
  // ★ 2026-09-18 — **언어별 서명** (Irene: "이메일이 영어일 때랑 한글내용일 때 서명이 따로 붙어야 하는데
  //   다 한글 기본서명이 가네"). `signature_html` 이 기본(한국어), 이쪽이 영문.
  //   **비워두면 기본 서명을 쓴다** — 한국어 서명이 «비우면 윗층» 인 것과 같은 규칙이라
  //   별도 «언어별 사용» 스위치를 두지 않는다(규칙이 두 벌이 되면 갈라진다).
  signature_html_en: { type: DataTypes.TEXT, allowNull: true },
  signature_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  // 인증 방식 — N+70 Task C/D 통합
  //   password: IMAP/SMTP 비밀번호 직접 (앱 비밀번호) — 옛 방식
  //   google_oauth: Gmail API + XOAUTH2 — OAuth 2.0
  //   microsoft_oauth: Microsoft Graph + XOAUTH2 — 향후 D
  auth_type: {
    type: DataTypes.ENUM('password', 'google_oauth', 'microsoft_oauth'),
    allowNull: false, defaultValue: 'password',
  },
  // OAuth 토큰 (auth_type !== 'password' 일 때)
  oauth_access_token_encrypted: { type: DataTypes.TEXT, allowNull: true },
  oauth_refresh_token_encrypted: { type: DataTypes.TEXT, allowNull: true },
  oauth_expires_at: { type: DataTypes.DATE, allowNull: true },
  oauth_scope: { type: DataTypes.TEXT, allowNull: true },
  // IMAP (auth_type='password' 시 필수, oauth 시 host/port 만 사용)
  imap_host: { type: DataTypes.STRING(200), allowNull: false },
  imap_port: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 993 },
  imap_username: { type: DataTypes.STRING(255), allowNull: false },
  imap_password_encrypted: { type: DataTypes.TEXT, allowNull: true },  // OAuth 시 null
  imap_tls: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  imap_folder: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'INBOX' },
  imap_last_uid: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  // SMTP (account 단위 — 없으면 businesses.smtp_config 또는 PlanQ default fallback)
  smtp_host: { type: DataTypes.STRING(200), allowNull: true },
  smtp_port: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 587 },
  smtp_username: { type: DataTypes.STRING(255), allowNull: true },
  smtp_password_encrypted: { type: DataTypes.TEXT, allowNull: true },
  smtp_tls: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: true },
  // 개인 메일 소유자 — NULL = 회사 공용 (모든 멤버 접근), set = 개인 (본인만 접근, 외부 연동 Phase 3)
  owner_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  // 회사 공용 메일함의 1차 책임자(2026-11-06 · Fable 설계). owner_user_id(개인 주인 = 접근 격리)와 다른 축 —
  //   보는 권한은 그대로, 화면 표시와 확인필요 귀속만 바꾼다(services/mailTodoWhere). NULL = 지정 안 함.
  //   개인 메일함에는 두지 않는다(PUT 400 · 개인 전환 시 NULL). 스레드 «답변 담당»(is_assigned)이 이 값보다 이긴다.
  responsible_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  // 공용 메일함 «볼 수 있는 사람» — 'all' 모든 멤버(옛 행 기본) · 'list' 명단만(email_account_viewers). 개인 메일함은 읽지 않는다.
  //   판정은 services/mailViewers 한 곳 (2026-12-19, docs/MAIL_VIEWER_LIST_DESIGN.md)
  viewer_mode: { type: DataTypes.ENUM('all', 'list'), allowNull: false, defaultValue: 'all' },
  // 상태
  is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  is_default: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // #207 — 이 계정의 메일 중 무엇을 알림으로 받을지. 기본은 확인권장+답변필요(Irene 지정).
  notify_scope: {
    type: DataTypes.ENUM('all', 'recommended', 'reply_only'),
    allowNull: false,
    defaultValue: 'recommended',
  },
  // #235 — 메일 업무 자동추출 범위. notify_scope 의 미러(같은 어휘를 쓴다).
  //   'off'(기본) · 'reply_needed'(답변 필요만) · 'recommended'(확인 권장까지)
  //   판정은 services/mailAutoExtract.matchesScope 하나만 읽는다.
  auto_extract_scope: {
    type: DataTypes.ENUM('off', 'reply_needed', 'recommended'),
    allowNull: false,
    defaultValue: 'off',
  },
  // 2026-11-17 연결 길 — direct(직접) / relay(한국 중계) / NULL(모름). 정하고 쓰는 곳은 services/mailRoute 한 곳.
  //   해외 IP 를 막는 한국 메일 서버만 relay. 설계 docs/MAIL_KR_RELAY_DESIGN.md
  connect_route: { type: DataTypes.ENUM('direct', 'relay'), allowNull: true },
  connect_route_checked_at: { type: DataTypes.DATE, allowNull: true },
  // 받은 메일 «접수 확인» 자동 회신 (2026-12-11 · docs/MAIL_AUTOACK_DESIGN.md §1.1). 판정·발송은 services/mailAutoAck 한 곳.
  //   기본 꺼짐. off_reason/off_at 은 «자동으로» 꺼졌을 때만(cap_hour|cap_day|send_fail) — 사람이 켜고 끄면 NULL.
  auto_ack_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  auto_ack_body_ko: { type: DataTypes.TEXT, allowNull: true },
  auto_ack_body_en: { type: DataTypes.TEXT, allowNull: true },
  auto_ack_enabled_by: { type: DataTypes.INTEGER, allowNull: true },
  auto_ack_enabled_at: { type: DataTypes.DATE, allowNull: true },
  auto_ack_off_reason: { type: DataTypes.STRING(30), allowNull: true },
  auto_ack_off_at: { type: DataTypes.DATE, allowNull: true },
  last_sync_at: { type: DataTypes.DATE, allowNull: true },
  last_sync_error: { type: DataTypes.TEXT, allowNull: true },
  fail_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, {
  sequelize, tableName: 'email_accounts', timestamps: true, underscored: true,
  indexes: [
    { fields: ['business_id', 'is_active'], name: 'email_accounts_biz_active' },
    { unique: true, fields: ['business_id', 'email'], name: 'email_accounts_biz_email_unique' },
  ],
});

module.exports = EmailAccount;
