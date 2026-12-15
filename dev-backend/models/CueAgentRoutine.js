// Cue 에이전트 반복 작업(기본 하루 2회) (§2-1)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentRoutine extends Model {}

CueAgentRoutine.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  kind: { type: DataTypes.STRING(40), allowNull: false },
  times_per_day: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 2 },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  last_run_at: { type: DataTypes.DATE, allowNull: true },
  next_run_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_routines', timestamps: true, underscored: true,
  indexes: [{ name: 'ix_cue_routine_user', fields: ['business_id', 'user_id'] }],
});

module.exports = CueAgentRoutine;
