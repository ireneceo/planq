// 이 워크스페이스 추천 틀·양식 표시 — 2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §3-3
//   시스템 틀을 복사하지 않고 «추천» 만 건다. 목록 API 가 pick 을 맨 앞에 둔다(보이는 범위는 그대로).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class WorkspaceTemplatePick extends Model {}

WorkspaceTemplatePick.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  template_type: { type: DataTypes.ENUM('task', 'document'), allowNull: false },
  template_id: { type: DataTypes.BIGINT, allowNull: false },
  source: { type: DataTypes.ENUM('setup', 'manual'), allowNull: false, defaultValue: 'setup' },
  sort_order: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
}, {
  sequelize,
  tableName: 'workspace_template_picks',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  underscored: true,
  indexes: [{ unique: true, fields: ['business_id', 'template_type', 'template_id'], name: 'wtp_biz_type_tpl' }],
});

module.exports = WorkspaceTemplatePick;
