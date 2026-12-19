// Cue 에이전트가 낸 업무 후보 표시 — 후보 1건 0~1행 (docs/cue-agent/STAGE3_DESIGN.md §1)
//   task_candidates 에 칸을 더하지 않는다(기존 표 칸 0). 지연 require 로만 쓴다(models/index 에 올리지 않는다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentCandidateMark extends Model {}

CueAgentCandidateMark.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  candidate_id: { type: DataTypes.BIGINT, allowNull: false, references: { model: 'task_candidates', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  opinion: { type: DataTypes.STRING(300), allowNull: true },
  submitted_at: { type: DataTypes.DATE, allowNull: false },
}, {
  sequelize, tableName: 'cue_agent_candidate_marks', timestamps: false, underscored: true,
  indexes: [
    { name: 'uq_cue_mark_candidate', unique: true, fields: ['candidate_id'] },
    { name: 'ix_cue_mark_user_day', fields: ['business_id', 'user_id', 'submitted_at'] },
  ],
});

module.exports = CueAgentCandidateMark;
