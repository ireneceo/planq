// 광고비 — 날짜 × 매체 × 캠페인 × 광고그룹 (2026-12-14 · 광고 측정 §5-1 · Fable 차단 5).
//   부가세 제외 금액(원)으로 통일한다(Meta 한국 청구는 VAT 10%). 플랫폼 일별 내보내기를 주 1회 손입력.
//   platform_conversions = 그날 플랫폼이 보고한 가입 전환 수(귀속 커버리지 계산용 — L1 숫자).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AdSpend extends Model {}

AdSpend.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  spend_date: { type: DataTypes.DATEONLY, allowNull: false },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false },
  adgroup: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  amount_krw: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  impressions: { type: DataTypes.INTEGER, allowNull: true },   // 2026-12-29 검색광고 노출
  clicks: { type: DataTypes.INTEGER, allowNull: true },
  platform_conversions: { type: DataTypes.INTEGER, allowNull: true },
  note: { type: DataTypes.STRING(300), allowNull: true },
  updated_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'ad_spend',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['spend_date', 'source', 'campaign', 'adgroup'], name: 'uk_ad_spend' },
    { fields: ['source', 'campaign'] },
  ],
});

module.exports = AdSpend;
