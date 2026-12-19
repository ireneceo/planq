// 메신저 업무 알림 크레딧 잔액 — 워크스페이스당 한 줄 (설계 STEP1_CREDITS_DESIGN.md §3-3)
//   ★ 바꾸는 문은 services/messenger/credits.js 하나 — 잔액과 원장(messenger_credit_ledger)을 같은 트랜잭션에서. Σ원장 = 잔액.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerCreditBalance extends Model {}

MessengerCreditBalance.init({
  business_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  included_period: { type: DataTypes.STRING(7), allowNull: true },          // 'YYYY-MM'(KST) — 이 달 포함량
  included_total: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  included_remaining: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  paid_remaining: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 충전분(S2)
  paid_expires_at: { type: DataTypes.DATE, allowNull: true },
  low_notified_key: { type: DataTypes.STRING(20), allowNull: true },         // 20% 이하 안내를 보낸 기간 — 같은 키면 다시 안 보냄
  empty_notified_key: { type: DataTypes.STRING(20), allowNull: true },
}, { sequelize, tableName: 'messenger_credit_balances', timestamps: true, underscored: true });

module.exports = MessengerCreditBalance;
