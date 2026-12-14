// 광고 순방문자 — 하루 단위 해시 × 캠페인 × 광고그룹 (2026-12-14 · 광고 측정 §5-1). IP·브라우저는 해시에만 쓰고 버린다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LandingAdVisitor extends Model {}

LandingAdVisitor.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  visit_date: { type: DataTypes.DATEONLY, allowNull: false },
  visitor_hash: { type: DataTypes.CHAR(32), allowNull: false },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  adgroup: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
}, {
  sequelize,
  tableName: 'landing_ad_visitors',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['visit_date', 'visitor_hash', 'source', 'campaign', 'adgroup'], name: 'uk_landing_ad_visitor' },
  ],
});

module.exports = LandingAdVisitor;
