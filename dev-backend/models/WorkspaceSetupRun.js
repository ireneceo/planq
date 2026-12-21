// 세팅 초안 적용 한 번(«이대로 시작») — 2026-12-21 · 설계 docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §3-1
//   ★ 쓰는 문은 services/setupDraft.js 하나. answers 에 개인정보 없음(크기·업종·방식·부서 열쇠·직접 입력한 이름).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class WorkspaceSetupRun extends Model {}

WorkspaceSetupRun.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  bundle_version: { type: DataTypes.SMALLINT, allowNull: false },
  answers: { type: DataTypes.JSON, allowNull: false },
  preview_count: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
  applied_count: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
  status: { type: DataTypes.ENUM('applied', 'reverted', 'partly_reverted'), allowNull: false, defaultValue: 'applied' },
  reverted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'workspace_setup_runs',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  underscored: true,
  indexes: [{ fields: ['business_id', 'created_at'] }],
});

module.exports = WorkspaceSetupRun;
