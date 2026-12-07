// 업무 컨펌자 (멀티).
// 한 업무에 여러 명의 컨펌자가 붙을 수 있고 각자 독립된 상태(pending/approved/revision)를 가진다.
// 업무의 review_policy 에 따라 전원 승인(all) 또는 1명 승인(any) 시 다음 단계로.

const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskReviewer extends Model {}

TaskReviewer.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  task_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'tasks', key: 'id' },
    onDelete: 'CASCADE',
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' },
    onDelete: 'CASCADE',
  },
  is_client: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    comment: 'true: 고객 컨펌자, false: 내부 컨펌자',
  },
  state: {
    type: DataTypes.ENUM('pending', 'approved', 'revision'),
    defaultValue: 'pending',
    comment: '현재 라운드에서의 컨펌 상태',
  },
  // 이번 라운드에서 본인이 이미 한 번 되돌렸는지 (중복 되돌리기 방지)
  reverted_once: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  action_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: '마지막 승인/수정요청 액션 시각',
  },
  // 이번 회차에 이 컨펌자가 업무 상세를 처음 연 시각 (2026-12-07 docs/TASK_REVIEW_SEEN_DESIGN.md).
  //   단계 계산·확인필요·배지에는 쓰지 않는다 — 기다리는 담당자에게 «열어봄» 을 보여 주는 정보일 뿐.
  //   다시 확인요청(회차 초기화)·확인 중 컨펌자 추가 때 비운다. 찍는 문은 services/actions/task_seen_actions.js 하나.
  seen_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  // 이 행의 «열어봄» 을 믿어도 되는가 — 기능 전에 시작된 회차(옛 행)는 0 이라 «아직 안 열어봄» 을 그리지 않는다.
  //   새 행·새 회차는 1. 운영 칸은 scripts/migrate-task-review-seen.js (옛 행 0 · 기본값 1).
  seen_tracked: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  added_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' },
  },
}, {
  sequelize,
  tableName: 'task_reviewers',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['task_id', 'user_id'] },
    { fields: ['user_id', 'state'] },
  ],
});

module.exports = TaskReviewer;
