// Cue 에이전트가 배운 규칙(사람이 보고 지울 수 있음) — 민감값 꼴은 저장 문에서 거절 (§2-1)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentRule extends Model {}

CueAgentRule.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  rule_text: { type: DataTypes.STRING(500), allowNull: false },
  source: { type: DataTypes.ENUM('user', 'learned'), allowNull: false, defaultValue: 'user' },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  sequelize, tableName: 'cue_agent_rules', timestamps: true, underscored: true,
  indexes: [{ name: 'ix_cue_rule_user', fields: ['business_id', 'user_id'] }],
});

module.exports = CueAgentRule;
