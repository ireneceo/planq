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
  kind: { type: DataTypes.ENUM('alert', 'verify'), allowNull: false, defaultValue: 'alert' },
  notification_ids: { type: DataTypes.JSON, allowNull: true },
  template: { type: DataTypes.STRING(60), allowNull: true },
  status: { type: DataTypes.ENUM('sent', 'failed', 'skipped'), allowNull: false },
  skip_reason: { type: DataTypes.STRING(40), allowNull: true },
  provider_message_id: { type: DataTypes.STRING(120), allowNull: true },
  status_code: { type: DataTypes.INTEGER, allowNull: true },
  error_message: { type: DataTypes.STRING(500), allowNull: true },
  cost_krw: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 추정(보낸 것만)
}, {
  sequelize, tableName: 'messenger_logs', timestamps: true, underscored: true,
  indexes: [
    { fields: ['user_id', 'created_at'] },
    { fields: ['business_id', 'created_at'] },
    { fields: ['status', 'created_at'] },
  ],
});

module.exports = MessengerLog;
