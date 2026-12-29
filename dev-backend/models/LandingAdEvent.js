// 광고 랜딩에서 한 일 — 하루 단위 해시 × 캠페인 × 그룹 × 키워드 × 사건, 한 사람 하루 한 줄 (2026-12-29 · Fable 설계).
//   이탈률 = 1 − engaged ÷ visit 을 **이 표 하나로** 낸다. IP·브라우저는 해시에만 쓰고 버린다. 쓰는 곳 services/adTouch.recordAdEvent 한 곳.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LandingAdEvent extends Model {}

LandingAdEvent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  visit_date: { type: DataTypes.DATEONLY, allowNull: false },
  visitor_hash: { type: DataTypes.CHAR(32), allowNull: false },
  source: { type: DataTypes.STRING(60), allowNull: false },
  campaign: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  adgroup: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  term: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
  event: { type: DataTypes.ENUM('visit', 'engaged', 'cta_diag', 'cta_signup'), allowNull: false },
  creative: { type: DataTypes.STRING(60), allowNull: false, defaultValue: '' },
}, {
  sequelize,
  tableName: 'landing_ad_events',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['visit_date', 'visitor_hash', 'source', 'campaign', 'adgroup', 'term', 'event'], name: 'uk_landing_ad_event' }],
});

module.exports = LandingAdEvent;
