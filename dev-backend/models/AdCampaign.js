// 광고 캠페인 대장 — 매체 × 캠페인 × 광고그룹 × 소재 (2026-12-14 · 광고 측정 §3-1·§5-1 · Fable 차단 5).
//   광고비 입력의 키 · 방문 비콘 허용 목록 · UTM 오타 검출이 이 한 표에서 나온다.
//   광고 관리자 화면의 캠페인·광고그룹 이름은 이 키와 글자 그대로 같게 짓는다. 플랫폼 관리자만 쓴다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AdCampaign extends Model {}

AdCampaign.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false },
  adgroup: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  creative: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  copy_summary: { type: DataTypes.STRING(300), allowNull: true },
  landing_path: { type: DataTypes.STRING(200), allowNull: true },
  starts_on: { type: DataTypes.DATEONLY, allowNull: true },
  ends_on: { type: DataTypes.DATEONLY, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'ad_campaigns',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['source', 'campaign', 'adgroup', 'creative'], name: 'uk_ad_campaign' }],
});

module.exports = AdCampaign;
