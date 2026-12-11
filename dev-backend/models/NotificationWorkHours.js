// 근무 시간 맞춤 알림 — 사람당 한 행(모든 워크스페이스 공통). 2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §2-1
//   행이 없거나 enabled=false = 지금 동작 그대로(기본 꺼짐). 판정·검증은 services/notifyWorkHours 한 곳.
//   schedule = {mon:[9,18], …, sun:null} — 30분 단위, 끝 ≤ 시작이면 다음 날까지(근태 일정과 같은 키지만 넘김을 허용하므로 booking.normalizeWorkHours 를 쓰지 않는다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class NotificationWorkHours extends Model {}

NotificationWorkHours.init({
  user_id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  timezone: { type: DataTypes.STRING(64), allowNull: false },
  schedule: { type: DataTypes.JSON, allowNull: false },
  skip_holidays: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  skip_leave: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  sequelize, modelName: 'NotificationWorkHours', tableName: 'notification_work_hours', timestamps: true, underscored: true,
});

module.exports = NotificationWorkHours;
