// 메신저 업무 알림 크레딧 원장 — 추가만 (설계 STEP1_CREDITS_DESIGN.md §3-4). UNIQUE(business, reason, ref, bucket) = 멱등.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerCreditLedger extends Model {}

MessengerCreditLedger.REASONS = ['grant_monthly', 'purchase', 'send', 'send_refund', 'expire', 'refund', 'admin_adjust'];

MessengerCreditLedger.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  bucket: { type: DataTypes.ENUM('included', 'paid'), allowNull: false },
  delta: { type: DataTypes.INTEGER, allowNull: false },
  reason: { type: DataTypes.ENUM(...MessengerCreditLedger.REASONS), allowNull: false },
  ref_type: { type: DataTypes.STRING(20), allowNull: false },   // period · send · payment · admin
  ref_id: { type: DataTypes.STRING(40), allowNull: false },
  balance_after: { type: DataTypes.INTEGER, allowNull: false },   // 그 칸(bucket)의 뒤 잔액
}, {
  sequelize, tableName: 'messenger_credit_ledger', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { unique: true, fields: ['business_id', 'reason', 'ref_type', 'ref_id', 'bucket'], name: 'messenger_credit_ledger_once' },
    { fields: ['business_id', 'created_at'] },
  ],
});

module.exports = MessengerCreditLedger;
