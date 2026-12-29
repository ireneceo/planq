// 광고 키워드 대장 — utm_term 코드(a01…) ↔ 실제 키워드 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md).
//   방문·문의·가입의 utm_term 은 여기 있는 코드만 그대로 남고 나머지는 '(unregistered)' 로 모인다. 심는 곳 scripts/seed-google-campaign.js.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AdKeyword extends Model {}

AdKeyword.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false },
  adgroup: { type: DataTypes.STRING(60), allowNull: false },
  code: { type: DataTypes.STRING(60), allowNull: false },
  keyword: { type: DataTypes.STRING(120), allowNull: false },
  match_type: { type: DataTypes.STRING(10), allowNull: false },
}, {
  sequelize,
  tableName: 'ad_keywords',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['source', 'campaign', 'adgroup', 'code'], name: 'uk_ad_keyword' }],
});

module.exports = AdKeyword;
