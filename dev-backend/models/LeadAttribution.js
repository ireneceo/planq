// 문의 귀속 — 랜딩 문의(contact_inquiries)·자가진단(diagnosis_responses)에 접점 두 벌 (2026-12-14 · 광고 측정 §5-1 · Fable 비차단 10).
//   리드는 가입자가 아니라 signup_attributions 로는 안 잡힌다. 개인정보 없음(캠페인 이름·경로·클릭 id 종류만).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LeadAttribution extends Model {}

LeadAttribution.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  lead_kind: { type: DataTypes.ENUM('inquiry', 'diagnosis'), allowNull: false },
  lead_id: { type: DataTypes.INTEGER, allowNull: false },
  touch: { type: DataTypes.ENUM('first', 'last_paid'), allowNull: false },
  channel: { type: DataTypes.STRING(80), allowNull: true },
  source: { type: DataTypes.STRING(60), allowNull: true },
  medium: { type: DataTypes.STRING(60), allowNull: true },
  campaign: { type: DataTypes.STRING(60), allowNull: true },
  adgroup: { type: DataTypes.STRING(60), allowNull: true },
  creative: { type: DataTypes.STRING(60), allowNull: true },
  term: { type: DataTypes.STRING(60), allowNull: true },
  landing_path: { type: DataTypes.STRING(200), allowNull: true },
  click_id_kind: { type: DataTypes.STRING(10), allowNull: true },
  touched_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'lead_attributions',
  timestamps: true,
  updatedAt: false,
  underscored: true,
  indexes: [
    { unique: true, fields: ['lead_kind', 'lead_id', 'touch'], name: 'uk_lead_attr' },
    { fields: ['source', 'campaign', 'adgroup'], name: 'idx_la_campaign' },
  ],
});

module.exports = LeadAttribution;
