// Cue 에이전트 동의 기록 — 사람 × 워크스페이스 × 종류 × 문구 판 (§2-1)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentConsent extends Model {}

CueAgentConsent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  consent_kind: { type: DataTypes.STRING(40), allowNull: false },
  text_version: { type: DataTypes.STRING(20), allowNull: false },
  accepted_at: { type: DataTypes.DATE, allowNull: false },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_consents', timestamps: true, underscored: true,
  indexes: [{ name: 'uq_cue_consent', unique: true, fields: ['business_id', 'user_id', 'consent_kind', 'text_version'] }],
});

module.exports = CueAgentConsent;
