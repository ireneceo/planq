// Cue 에이전트 회사 설정 — 워크스페이스당 한 줄 (docs/cue-agent/STAGE6_DESIGN.md §3) — 표는 scripts/migrate-cue-agent.js 가 만든다
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentSetting extends Model {}

CueAgentSetting.init({
  business_id: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true, autoIncrement: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  setup_completed_at: { type: DataTypes.DATE, allowNull: true },
  setup_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  key_mode: { type: DataTypes.ENUM('platform', 'workspace'), allowNull: false, defaultValue: 'platform' },
  on_exhaust: { type: DataTypes.ENUM('stop', 'workspace_key'), allowNull: false, defaultValue: 'stop' },
  monthly_cap_won: { type: DataTypes.INTEGER, allowNull: true },
  member_daily_won_default: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3000 },
  member_monthly_won_default: { type: DataTypes.INTEGER, allowNull: true },
  // 회사 API 키 — services/encryption(pq1). 응답·로그·감사에 싣지 않는다(끝 4자리·상태만)
  api_key_enc: { type: DataTypes.TEXT, allowNull: true },
  api_key_last4: { type: DataTypes.CHAR(4), allowNull: true },
  api_key_status: { type: DataTypes.ENUM('none', 'ok', 'invalid'), allowNull: false, defaultValue: 'none' },
  api_key_checked_at: { type: DataTypes.DATE, allowNull: true },
  api_key_set_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  consent_version: { type: DataTypes.STRING(20), allowNull: true },
  consent_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  consent_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_settings', timestamps: true, underscored: true,
  indexes: [],
});

module.exports = CueAgentSetting;
