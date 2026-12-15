// Cue 에이전트 진행 로그·질문·답·Cue 방 글 — **글만**(이미지·바이너리 칸 없음) (§2-1)
//   seq = 방(business,user)별 증가 — services/cueAgent/events.js 한 곳이 매긴다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentJobEvent extends Model {}

CueAgentJobEvent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  job_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'cue_agent_jobs', key: 'id' }, onDelete: 'CASCADE' },
  seq: { type: DataTypes.BIGINT, allowNull: false },
  kind: {
    type: DataTypes.ENUM('instruction', 'progress', 'question', 'answer', 'approval_requested',
      'approval_decided', 'declined', 'stopped', 'resumed', 'system'),
    allowNull: false,
  },
  actor: { type: DataTypes.ENUM('user', 'cue', 'system'), allowNull: false },
  text: { type: DataTypes.STRING(2000), allowNull: true },
  meta: { type: DataTypes.JSON, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_job_events', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { name: 'uq_cue_event_room_seq', unique: true, fields: ['business_id', 'user_id', 'seq'] },
    { name: 'ix_cue_event_job', fields: ['job_id', 'id'] },
  ],
});

module.exports = CueAgentJobEvent;
