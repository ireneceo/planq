// «아니에요» — 그 주소(해시)는 until 까지 다시 제안하지 않는다 (Fable 9 — sightings 와 수명이 달라 표를 나눔)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AttendanceOfficeDismissal extends Model {}

AttendanceOfficeDismissal.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  cidr_hash: { type: DataTypes.STRING(64), allowNull: false },
  until: { type: DataTypes.DATE, allowNull: false },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  modelName: 'AttendanceOfficeDismissal',
  tableName: 'attendance_office_dismissals',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['business_id', 'cidr_hash'], name: 'att_office_dismiss_uniq' }],
});

module.exports = AttendanceOfficeDismissal;
