// 초대를 수락하면 넘겨줄 할 일 (docs/FIRST_DAY_DESIGN.md §4). 수락 전 담당은 만든 사람 그대로다 — 업무 하나에 대기 하나.
// ★ tasks 에 칸을 더하지 않은 까닭: 업무 응답 전부에 실린다. 읽고 쓰는 문은 services/taskPendingAssign 하나.
// ★ 표는 scripts/migrate-task-pending-assigns.js 가 만든다(FK CASCADE). sync 로 만들지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskPendingAssign extends Model {}

TaskPendingAssign.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  task_id: { type: DataTypes.INTEGER, allowNull: false },
  member_id: { type: DataTypes.INTEGER, allowNull: false },   // 초대 행 business_members.id
  created_by: { type: DataTypes.INTEGER, allowNull: false },
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { sequelize, modelName: 'TaskPendingAssign', tableName: 'task_pending_assigns', timestamps: false, underscored: true });

module.exports = TaskPendingAssign;
