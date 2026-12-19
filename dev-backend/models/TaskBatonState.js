// 이어지는 업무(바통) — «열렸다고 알린 적 있음» 장부 (docs/TASK_BATON_DESIGN.md §3-2)
//   ★ 화면 칩 판정에는 읽지 않는다(칩은 언제나 앞 업무의 실제 상태로 계산). «알림을 이미 보냈나» 만 답한다.
//   줄이 있다 = 열림 알림을 보냈다. 앞 업무를 되돌려 다시 막히면 줄을 지운다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskBatonState extends Model {}

TaskBatonState.init({
  task_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'tasks', key: 'id' }, onDelete: 'CASCADE' },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  opened_at: { type: DataTypes.DATE, allowNull: false },
  opened_by_task_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'task_baton_state',
  timestamps: false,
  underscored: true,
});

module.exports = TaskBatonState;
