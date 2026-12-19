// 주간 계획 — 상황판이 저장(같은 주는 덮어씀 · week_start 유일) · 리듬 엔진이 «그 자리에 무엇» 을 고를 때 먼저 본다 (docs/SNS_MARKETING_STRATEGY.md §3.3).
//   items = [{slot_at, provider?, kind, ref:{post_id|article_id|video_project_id}, pillar, hook_type}] — 값은 서버가 검사한 정해진 모양만.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ContentPlan extends Model {}

ContentPlan.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  week_start: { type: DataTypes.DATEONLY, allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'planned' },
  items: { type: DataTypes.JSON, allowNull: true },
  note: { type: DataTypes.TEXT, allowNull: true },
  created_by_key: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'content_plans',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['week_start'], name: 'content_plans_week' }],
});

module.exports = ContentPlan;
