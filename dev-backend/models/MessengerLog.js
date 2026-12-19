// 메신저 알림 발송 기록 (ops 규칙 6 — 외부 발송은 처음부터 로그). 상한·예산도 이 표로 센다(재시작 무관).
//   ★ 번호는 남기지 않는다(끝자리도) — 설계 §11 비차단 4. 보관 180일(services/messenger/escalation 정리).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerLog extends Model {}

MessengerLog.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  business_id: { type: DataTypes.INTEGER, allowNull: true },
  channel: { type: DataTypes.ENUM('kakao', 'whatsapp'), allowNull: false },
  // 용도: alert = 안 읽은 업무 알림(A-1) · verify = 번호 확인 코드 · account = 결제·체험 안내(A-2) · biz = 워크스페이스가 고객에게(B — 아직 없음)
  kind: { type: DataTypes.ENUM('alert', 'verify', 'account', 'biz'), allowNull: false, defaultValue: 'alert' },
  recipient_type: { type: DataTypes.ENUM('user', 'client_contact', 'booker'), allowNull: false, defaultValue: 'user' },
  sender_profile: { type: DataTypes.STRING(40), allowNull: true },   // 보낸 발신 채널 이름(카카오 pfId 묶음 — 'planq' 등) · 번호·키 아님
  event_key: { type: DataTypes.STRING(160), allowNull: true },       // 사건당 한 번(UNIQUE event_key+channel) — 결제·체험 안내
  send_after: { type: DataTypes.DATE, allowNull: true },             // status=queued 일 때 이 시각 뒤에 보낸다(밤에 생긴 안내 → 아침 9시)
  payload: { type: DataTypes.JSON, allowNull: true },                // queued 일 때 문구 변수(워크스페이스 이름·날짜 — 번호 없음)
  notification_ids: { type: DataTypes.JSON, allowNull: true },
  template: { type: DataTypes.STRING(60), allowNull: true },
  status: { type: DataTypes.ENUM('sent', 'failed', 'skipped', 'queued'), allowNull: false },
  skip_reason: { type: DataTypes.STRING(40), allowNull: true },
  provider_message_id: { type: DataTypes.STRING(120), allowNull: true },
  status_code: { type: DataTypes.INTEGER, allowNull: true },
  error_message: { type: DataTypes.STRING(500), allowNull: true },
  cost_krw: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 추정(보낸 것만) — config/messengerRates 단가표 값
  country: { type: DataTypes.STRING(2), allowNull: true },                   // 받는 번호 나라(단가표) — 번호 자체는 남기지 않는다
  credits_charged: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 업무 알림이 쓴 크레딧(보낸 것만 — 실패·건너뜀은 환원돼 0)
  credit_ref: { type: DataTypes.STRING(40), allowNull: true },               // 크레딧 원장 ref_id(차감·환원 짝)
}, {
  sequelize, tableName: 'messenger_logs', timestamps: true, underscored: true,
  indexes: [
    { fields: ['user_id', 'created_at'] },
    { fields: ['business_id', 'created_at'] },
    { fields: ['status', 'created_at'] },
    { unique: true, fields: ['event_key', 'channel'], name: 'messenger_logs_event_key_channel' },
    { fields: ['status', 'send_after'], name: 'messenger_logs_status_send_after' },
  ],
});

module.exports = MessengerLog;
