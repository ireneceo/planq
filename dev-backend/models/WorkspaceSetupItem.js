// 세팅 초안 줄 하나 = 만든 것·건너뛴 것·바꾼 값 하나 — 2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §3-2
//   되돌리기 근거(before/after) · 측정(끈 줄·이름 고침). «지웠나·썼나» 는 저장하지 않는다 — target_id 로 원본을 다시 본다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class WorkspaceSetupItem extends Model {}

WorkspaceSetupItem.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  run_id: { type: DataTypes.INTEGER, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  item_key: { type: DataTypes.STRING(80), allowNull: false },
  kind: {
    type: DataTypes.ENUM('department', 'team', 'member_role', 'role_cleanup', 'leave_type', 'module', 'holiday_country',
      'work_hours', 'template_pick', 'member_default', 'public_page', 'booking'),
    allowNull: false,
  },
  outcome: {
    type: DataTypes.ENUM('created', 'updated', 'removed', 'skipped_exists', 'skipped_off', 'skipped_not_owner'),
    allowNull: false,
  },
  target_id: { type: DataTypes.BIGINT, allowNull: true },
  renamed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  before_value: { type: DataTypes.JSON, allowNull: true },
  after_value: { type: DataTypes.JSON, allowNull: true },
  reverted: { type: DataTypes.ENUM('removed', 'restored', 'kept_in_use', 'kept_edited'), allowNull: true },
}, {
  sequelize,
  tableName: 'workspace_setup_items',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  underscored: true,
  indexes: [{ fields: ['run_id'] }, { fields: ['business_id', 'item_key'] }],
});

module.exports = WorkspaceSetupItem;
