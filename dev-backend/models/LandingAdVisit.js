// 광고 방문 세부 집계 — utm_medium=paid_* 로 들어온 «진입» 방문만, 날짜 × 캠페인 × 광고그룹 × 소재 × 경로 (2026-12-14 · 광고 측정 §5-1 · Fable 차단 4).
//   숫자만 · 쿠키·IP 없음. 캠페인 대장(ad_campaigns)에 없는 값은 '(unregistered)' 한 양동이(임의 문자열로 행을 불리는 것 차단).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LandingAdVisit extends Model {}

LandingAdVisit.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  visit_date: { type: DataTypes.DATEONLY, allowNull: false },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  adgroup: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  creative: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  path: { type: DataTypes.STRING(200), allowNull: false },
  views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, {
  sequelize,
  tableName: 'landing_ad_visits',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['visit_date', 'source', 'campaign', 'adgroup', 'creative', 'path'], name: 'uk_landing_ad_visit' },
    { fields: ['visit_date'] },
  ],
});

module.exports = LandingAdVisit;
