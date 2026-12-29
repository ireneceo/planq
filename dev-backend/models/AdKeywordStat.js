// 키워드별 매체 숫자(노출·클릭·광고비) — 구글 보고서 파일 올리기로만 쓴다 (2026-12-29 · services/adKeywordImport 한 곳).
//   ★ 캠페인·광고그룹 단가는 ad_spend 만 읽는다 — 이 표와 더하지 않는다(이중 계산).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AdKeywordStat extends Model {}

AdKeywordStat.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  stat_date: { type: DataTypes.DATEONLY, allowNull: false },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false },
  adgroup: { type: DataTypes.STRING(60), allowNull: false },
  keyword_code: { type: DataTypes.STRING(60), allowNull: false },
  impressions: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  clicks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  cost_krw: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  updated_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'ad_keyword_stats',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['stat_date', 'source', 'campaign', 'adgroup', 'keyword_code'], name: 'uk_ad_keyword_stat' }],
});

module.exports = AdKeywordStat;
