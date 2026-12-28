// 고객 안내 메일을 받는 사람 1명 = 1줄. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §1.2 · 상태 전이 §1.4
//   queued 로 만드는 곳은 만들기·[다시 보내기] 둘뿐이다. unknown(보냈는지 확인 못 함)은 기계가 다시 보내지 않는다.
//   queued_at = 대기줄에 선 시각(다시 보내면 새로) — 6시간 만료와 사용량 기간을 이것으로 센다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ClientNoticeRecipient extends Model {}

ClientNoticeRecipient.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  notice_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'client_notices', key: 'id' } },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  email: { type: DataTypes.STRING(254), allowNull: false },
  email_norm: { type: DataTypes.STRING(254), allowNull: false },
  display_name: { type: DataTypes.STRING(100), allowNull: true },
  status: { type: DataTypes.ENUM('queued', 'sending', 'sent', 'failed', 'unknown', 'skipped'), allowNull: false, defaultValue: 'queued' },
  reason: { type: DataTypes.STRING(60), allowNull: true },
  attempt: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  queued_at: { type: DataTypes.DATE, allowNull: false },
  claimed_at: { type: DataTypes.DATE, allowNull: true },
  sent_at: { type: DataTypes.DATE, allowNull: true },
  email_log_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize, tableName: 'client_notice_recipients', timestamps: true, underscored: true,
  indexes: [
    { unique: true, name: 'uniq_cnr_notice_email', fields: ['notice_id', 'email_norm'] },
    { name: 'idx_cnr_status', fields: ['status', 'id'] },
    { name: 'idx_cnr_biz_queued', fields: ['business_id', 'queued_at'] },
    { name: 'idx_cnr_email_queued', fields: ['email_norm', 'queued_at'] },
  ],
});

module.exports = ClientNoticeRecipient;
