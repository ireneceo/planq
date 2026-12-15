// Cue 에이전트 실행 PC = Cue 전용 연결(agent_grants) 1개 (§2-1 · §3-1)
//   ★ 키·토큰 칸이 없다 — 연결 종류만 적는다(원칙: PlanQ 에 AI 자격 저장 안 함).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentDevice extends Model {}

CueAgentDevice.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  grant_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'agent_grants', key: 'id' }, onDelete: 'CASCADE' },
  label: { type: DataTypes.STRING(80), allowNull: true },
  platform: { type: DataTypes.ENUM('mac', 'windows', 'linux', 'other'), allowNull: false, defaultValue: 'other' },
  trigger_kind: { type: DataTypes.ENUM('chat', 'launcher'), allowNull: false, defaultValue: 'chat' },
  ai_mode: { type: DataTypes.ENUM('cloud', 'protected', 'local'), allowNull: false, defaultValue: 'cloud' },
  connection_type: { type: DataTypes.ENUM('subscription', 'api_key', 'local_model'), allowNull: true },
  app_version: { type: DataTypes.STRING(40), allowNull: true },
  last_seen_at: { type: DataTypes.DATE, allowNull: true },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_devices', timestamps: true, underscored: true,
  indexes: [
    { name: 'uq_cue_device_grant', unique: true, fields: ['grant_id'] },
    { name: 'ix_cue_device_user', fields: ['business_id', 'user_id'] },
  ],
});

module.exports = CueAgentDevice;
