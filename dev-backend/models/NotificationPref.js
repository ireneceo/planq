// NotificationPref — 사용자별 알림 채널 ON/OFF 매트릭스 (Phase E4 + 사이클 J4 push)
//
// 매트릭스: event × channel × enabled
//   event (워크스페이스):    'signature' | 'invoice' | 'tax_invoice' | 'task' | 'event' | 'invite' | 'mention' | 'message'
//   event (플랫폼 관리자):    'inquiry' | 'signup' | 'payment' | 'subscription' | 'trial' | 'feedback'
//   channel:  'inbox' | 'chat' | 'email' | 'push'
//
// 설계:
//   - row 가 없으면 기본값 ON (열린 문화).
//   - row 가 있고 enabled=false 면 차단.
//   - 사용자가 명시적으로 끈 항목만 row 생성 (storage 절약).
//   - business_id NULL = 사용자 전역 (platform_admin 의 'inquiry' 등 워크스페이스 무관 이벤트).

const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// ★ 알림 종류 목록은 **여기 한 곳**이다 (2026-10-08 0-H). DB ENUM 순서 그대로 — 새 값은 끝에 append.
//   라우트(routes/notifications.js EVENT_KINDS)가 따로 목록을 들고 있었더니 `leave`·`survey` 가
//   라우트에만 빠져 PUT /prefs 가 invalid_event_kind 로 거절했다 = 사용자가 끌 수 없는 알림.
const NOTIFICATION_EVENT_KINDS = [
  // 워크스페이스 멤버 알림
  'signature', 'invoice', 'tax_invoice', 'task', 'event', 'invite',
  'message',          // 채팅 일반 메시지
  'mention',          // 채팅 @멘션 (사이클 N+16-C 부터 채팅 전용)
  'comment_mention',  // 업무/문서 댓글 @멘션 (사이클 N+16-C 신규 — 채팅 멘션과 분리)
  // 플랫폼 관리자 알림 (business_id NULL row 로 저장)
  'inquiry', 'signup', 'payment', 'subscription', 'trial', 'feedback',
  'share_expiry',     // 외부 공유 링크 만료 임박 (여태 이 ENUM 에만 빠져 '끌 수 없는 알림' 이었다)
  'mail',             // #203 — Q Mail 새 메일 (범위는 email_accounts.notify_scope)
  'system',           // 메일 계정 sync 실패 등 시스템 경고
  'leave',            // #208 — 휴가 신청·승인·반려 (ENUM 은 반드시 끝에 append)
  'sale',             // Q sale — 통화 전사 완료·단계 자동 변경·답 안 한 문의 (끝에 append)
  'push_fallback',    // 푸시 실패 시 메일 재알림 안전망 — DB(migrate-push-fallback-pref)에는 있었는데 모델에만 빠져 있었다(2026-10-05 맞춤)
  'client_crash',     // 2026-10-05 — 화면 크래시 관리자 알림 (플랫폼, business_id NULL · 끝에 append)
  'survey',           // #460 설문 새 응답 (끝에 append — migrate-survey)
  'doc_comment',      // 2026-10-15 문서 댓글 — «업무» 를 끈 사람이 문서 댓글까지 끄지 않게 따로 (끝에 append — migrate-post-comments)
  'payroll',          // 2026-10-15 급여 명세서·확정 (끝에 append — migrate-payroll)
  'doc_editor',       // 2026-10-23 문서 공동 편집자로 지정됨 (끝에 append — migrate-post-editors)
  'mail_followup',    // 2026-11-30 보낸 메일에 답장 없음 — 새 메일('mail')과 따로 끈다 (끝에 append — migrate-mail-followup-pref)
  'daily_brief',      // 2026-12-14 매일 아침 요약(오늘 업무·확인 필요·새 정기업무) — 종·푸시만 (끝에 append — migrate-daily-brief · docs/DAILY_BRIEF_DESIGN.md)
  'attendance',       // 2026-12-22 사무실 도착 알림 · «퇴근하셨어요?» — 종·푸시만 (끝에 append — migrate-attendance-arrival)
  // 2026-12-31 알림 피로 2단계(migrate-notice-kinds · docs/NOTICE_FATIGUE_DESIGN.md §2.1) — 끝에 append
  'workspace_notice', // «전체» 방 공지(앱 안 기록은 못 끔 · 푸시·메일만 끔)
  'planq_support',    // 안내방 PlanQ 팀 메시지 · 내 문의·피드백 답
  'planq_guide',      // 기능 안내·팁·일괄 안내 — 안내방 [기능 안내 끄기] 와 한 스위치
  'planq_news',       // 새 소식 배지 — 끄면 숫자만 숨긴다
  'planq_promo',      // 혜택·이벤트(광고) — 동의 칸이 생기기 전까지 어느 길로도 안 간다(D56)
  'digest_report',    // 업무 점검·주간 결과
];

class NotificationPref extends Model {}

NotificationPref.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: {
    type: DataTypes.INTEGER, allowNull: false,
    references: { model: 'users', key: 'id' },
  },
  business_id: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'businesses', key: 'id' },
    comment: 'null 이면 사용자 전역 기본, 값 있으면 워크스페이스별 override',
  },
  event_kind: {
    // ★ 값 목록은 위 NOTIFICATION_EVENT_KINDS 하나 — 라우트(PUT /prefs 검증·매트릭스)도 같은 배열을 쓴다.
    type: DataTypes.ENUM(...NOTIFICATION_EVENT_KINDS),
    allowNull: false,
  },
  channel: {
    // kakao·whatsapp = 메신저 알림(2026-12-07, docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md) — 기본 꺼짐, 판정은 notificationPrefs.isOptedIn
    type: DataTypes.ENUM('inbox', 'chat', 'email', 'push', 'kakao', 'whatsapp'),
    allowNull: false,
  },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  sequelize, tableName: 'notification_prefs', timestamps: true, underscored: true,
  indexes: [
    { fields: ['user_id', 'business_id', 'event_kind', 'channel'], unique: true, name: 'uq_user_biz_event_channel' },
    { fields: ['user_id'] },
  ],
});

NotificationPref.EVENT_KINDS = NOTIFICATION_EVENT_KINDS;

module.exports = NotificationPref;
