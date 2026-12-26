// Cue 에이전트를 쓸 수 있는 사람 — 줄 없음 = 못 씀 (docs/cue-agent/STAGE6_DESIGN.md §3) — 표는 scripts/migrate-cue-agent.js 가 만든다
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentMember extends Model {}

CueAgentMember.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  state: { type: DataTypes.ENUM('requested', 'enabled', 'disabled'), allowNull: false },
  daily_won: { type: DataTypes.INTEGER, allowNull: true },
  monthly_won: { type: DataTypes.INTEGER, allowNull: true },
  requested_at: { type: DataTypes.DATE, allowNull: true },
  request_note: { type: DataTypes.STRING(300), allowNull: true },
  decided_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  decided_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_members', timestamps: true, underscored: true,
  indexes: [{ name: 'uq_cue_agent_member', unique: true, fields: ['business_id', 'user_id'] }],
});

module.exports = CueAgentMember;
