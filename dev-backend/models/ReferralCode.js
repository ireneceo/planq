// 리퍼럴(추천) 링크 코드 — 워크스페이스당 하나 (2026-12-08 · docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//   링크 /r/<code> → 새 워크스페이스를 만들 때 귀속(services/referral.attributeNewWorkspace).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ReferralCode extends Model {}

ReferralCode.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, unique: 'uq_referral_codes_business' },
  code: { type: DataTypes.STRING(16), allowNull: false, unique: 'uq_referral_codes_code' },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'referral_codes',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  underscored: true,
});

module.exports = ReferralCode;
