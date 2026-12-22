// 이어지는 업무(바통) — «열렸다고 알린 적 있음» 장부 (docs/TASK_BATON_DESIGN.md §3-2)
//   ★ 화면 칩 판정에는 읽지 않는다(칩은 언제나 앞 업무의 실제 상태로 계산). «알림을 이미 보냈나» 만 답한다.
//   줄이 있고 relocked_at 이 비었다 = 지금 열려 있다. 앞 업무를 되돌려 다시 막히면 relocked_at 을 찍는다(줄은 남긴다 —
//   «완료 → 완료 취소 → 다시 완료» 때 같은 사람에게 또 알리지 않으려고 누구에게 알렸는지 기억한다 · 2026-12-22).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskBatonState extends Model {}

TaskBatonState.init({
  task_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'tasks', key: 'id' }, onDelete: 'CASCADE' },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  opened_at: { type: DataTypes.DATE, allowNull: false },
  opened_by_task_id: { type: DataTypes.INTEGER, allowNull: true },
  relocked_at: { type: DataTypes.DATE, allowNull: true },
  notified_user_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'task_baton_state',
  timestamps: false,
  underscored: true,
});

module.exports = TaskBatonState;
