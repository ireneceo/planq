// 붙여 넣은 부탁의 원문 — 업무 하나에 하나 (docs/FIRST_DAY_DESIGN.md §5). 고객의 말이 들어 있다.
// ★ tasks 에 칸을 더하지 않은 까닭: 업무 응답 전부(목록·방송·고객·공개 링크·AI 도구)에 실려 샌다. 읽는 문은 services/taskSource 하나.
// ★ 표는 scripts/migrate-first-request.js 가 만든다(FK CASCADE). sync 로 만들지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskSource extends Model {}

TaskSource.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  task_id: { type: DataTypes.INTEGER, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'paste' },
  text: { type: DataTypes.TEXT, allowNull: false },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { sequelize, modelName: 'TaskSource', tableName: 'task_sources', timestamps: false, underscored: true });

module.exports = TaskSource;
