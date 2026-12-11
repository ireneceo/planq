// «사무실 주소가 바뀐 것 같아요» 재료 — outside 판정 때만 한 줄 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §7)
//   원 IP 는 없다 — cidr_hash = 서버 키 HMAC(정규화 cidr). 14일 지나면 지운다(services/attendanceOffice.purgeOld).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AttendanceOfficeSighting extends Model {}

AttendanceOfficeSighting.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  cidr_hash: { type: DataTypes.STRING(64), allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  work_date: { type: DataTypes.DATEONLY, allowNull: false },
}, {
  sequelize,
  modelName: 'AttendanceOfficeSighting',
  tableName: 'attendance_office_sightings',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['business_id', 'cidr_hash', 'user_id', 'work_date'], name: 'att_office_sight_uniq' },
    { fields: ['business_id', 'work_date'], name: 'att_office_sight_biz_date' },
  ],
});

module.exports = AttendanceOfficeSighting;
