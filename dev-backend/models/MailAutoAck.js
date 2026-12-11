// 받은 메일 «접수 확인» 자동 회신 장부 (2026-12-11 · docs/MAIL_AUTOACK_DESIGN.md §1.2)
//
// ★ 자동 회신은 email_messages 에 행을 만들지 않는다(설계 D1) — 이 표가 유일한 기록이다.
//   메일당 1회(UNIQUE inbound_message_id) · 상대별 24시간 1회 · 메일함 상한 · 스레드 화면 한 줄 · 보낸편지함 사본 대조.
// ★ 표는 scripts/migrate-mail-auto-ack.js 가 만든다(FK CASCADE 포함). sync 로 만들지 않는다.
// status: claimed(자리 잡음) → sent | suppressed(개발 서버 발송 정지) | failed. 빈도·상한은 failed 를 세지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MailAutoAck extends Model {}

MailAutoAck.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  account_id: { type: DataTypes.INTEGER, allowNull: false },
  thread_id: { type: DataTypes.INTEGER, allowNull: false },
  inbound_message_id: { type: DataTypes.INTEGER, allowNull: false },
  to_email: { type: DataTypes.STRING(255), allowNull: false },
  from_email: { type: DataTypes.STRING(255), allowNull: true },
  subject: { type: DataTypes.STRING(500), allowNull: true },
  body_text: { type: DataTypes.TEXT, allowNull: true },
  lang: { type: DataTypes.STRING(5), allowNull: true },
  status: { type: DataTypes.STRING(20), allowNull: false },
  sent_message_id: { type: DataTypes.STRING(500), allowNull: true },
  error: { type: DataTypes.STRING(255), allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false },
  sent_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  modelName: 'MailAutoAck',
  tableName: 'mail_auto_acks',
  timestamps: false,
  underscored: true,
});

module.exports = MailAutoAck;
