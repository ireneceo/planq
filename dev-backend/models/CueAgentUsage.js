// Cue 에이전트 사용량 장부 — API 호출 1번 = 1줄 · 고치지 않는다 (docs/cue-agent/STAGE6_DESIGN.md §3) — 표는 scripts/migrate-cue-agent.js 가 만든다
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentUsage extends Model {}

CueAgentUsage.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  job_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'cue_agent_jobs', key: 'id' }, onDelete: 'SET NULL' },
  user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  year_month_key: { type: DataTypes.CHAR(7), allowNull: false },
  usage_day: { type: DataTypes.DATEONLY, allowNull: false },
  key_source: { type: DataTypes.ENUM('platform', 'workspace', 'personal'), allowNull: false },
  model: { type: DataTypes.STRING(60), allowNull: false },
  input_tokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  cache_write_tokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  cache_read_tokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  output_tokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  cost_usd: { type: DataTypes.DECIMAL(12, 6), allowNull: false },
  metered_won: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  charged_won: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  provider_request_id: { type: DataTypes.STRING(80), allowNull: true },
  seg: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  turn: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
  created_at: { type: DataTypes.DATE, allowNull: false },
}, {
  sequelize, tableName: 'cue_agent_usage', timestamps: false, underscored: true,
  indexes: [
    { name: 'ix_cau_pool', fields: ['business_id', 'year_month_key', 'key_source'] },
    { name: 'ix_cau_member', fields: ['business_id', 'user_id', 'usage_day'] },
    { name: 'ix_cau_job', fields: ['job_id'] },
    { name: 'ix_cau_platform_day', fields: ['key_source', 'created_at'] },
  ],
});

module.exports = CueAgentUsage;
