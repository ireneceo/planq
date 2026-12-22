// 이어지는 업무(바통) — «앞 업무 → 다음 업무» 연결 한 줄 (docs/TASK_BATON_DESIGN.md §3-1, 2026-12-19)
//   한 줄이 양쪽에서 다 보인다(앞에서 보면 «다음», 다음에서 보면 «앞»). 업무를 지우면 CASCADE 로 같이 사라진다.
//   ★ 쓰는 문은 services/taskBaton/links.js 하나(가드 --category=baton). 관련 업무(task_links)와 섞지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskBatonLink extends Model {}

TaskBatonLink.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  prev_task_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'tasks', key: 'id' }, onDelete: 'CASCADE' },
  next_task_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'tasks', key: 'id' }, onDelete: 'CASCADE' },
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  // 아침 «순서 어긋남» 경고를 보낸 날 수(최대 3) · 마지막 경고 날짜(하루 한 번)
  warn_count: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  last_warned_on: { type: DataTypes.DATEONLY, allowNull: true },
  // 앞 담당자에게 «완료 부탁» 을 보낸 때 — 같은 연결은 하루 한 번(services/taskBaton/fix.nudge)
  nudged_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'task_baton_links',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  underscored: true,
  indexes: [
    { fields: ['prev_task_id', 'next_task_id'], unique: true },
    { fields: ['next_task_id'] },
    { fields: ['business_id', 'prev_task_id'] },
  ],
});

module.exports = TaskBatonLink;
