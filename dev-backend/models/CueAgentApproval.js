// Cue 에이전트 사람 승인 — 1회 소비 (§2-1 · §3-4)
//   ★ 미리보기 원문을 저장하지 않는다 — 카드는 열 때마다 tool.preview 로 실제로 나갈 전문을 그린다.
//   fingerprint = 도구 + 대상 + 정규화 인자(grant 는 넣지 않는다 · 메일은 서버가 다시 계산한 초안 버전 포함).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentApproval extends Model {}

CueAgentApproval.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  job_id: { type: DataTypes.BIGINT, allowNull: false, references: { model: 'cue_agent_jobs', key: 'id' }, onDelete: 'CASCADE' },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  tool: { type: DataTypes.STRING(60), allowNull: false },
  target_ref: { type: DataTypes.JSON, allowNull: true },
  fingerprint: { type: DataTypes.CHAR(64), allowNull: false },
  requested_at: { type: DataTypes.DATE, allowNull: false },
  decided_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  decision: { type: DataTypes.ENUM('approved', 'revise', 'rejected'), allowNull: true },
  decision_note: { type: DataTypes.STRING(1000), allowNull: true },
  decided_at: { type: DataTypes.DATE, allowNull: true },
  consumed_at: { type: DataTypes.DATE, allowNull: true },
  // 6단계 — 서버 실행: 결정되면 pending_args 는 비운다(본문을 오래 두지 않는다)
  pending_args: { type: DataTypes.JSON, allowNull: true },
  preview_text: { type: DataTypes.TEXT('medium'), allowNull: true },
  executed_at: { type: DataTypes.DATE, allowNull: true },
  exec_result: { type: DataTypes.JSON, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_approvals', timestamps: true, underscored: true,
  indexes: [{ name: 'ix_cue_approval_job', fields: ['job_id'] }],
});

module.exports = CueAgentApproval;
