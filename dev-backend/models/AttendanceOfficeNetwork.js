// 사무실 네트워크 목록 — 출근 요청 주소가 여기 맞으면 «사무실» (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §2.1)
//   지워도 행은 남긴다(removed_at) — 옛 출근 기록이 어느 네트워크였는지 이름을 잃지 않게. 판정에는 살아 있는 행만.
//   cidr 은 만든 뒤 바꾸지 않는다(이름만) — 옛 기록의 office_network_id 뜻이 바뀌지 않게(Fable 12).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AttendanceOfficeNetwork extends Model {}

AttendanceOfficeNetwork.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  name: { type: DataTypes.STRING(60), allowNull: false },
  /** 정규화된 대역 — 1.2.3.4/32 · 1.2.3.0/24 · 2001:db8:1:2::/64 */
  cidr: { type: DataTypes.STRING(49), allowNull: false },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
  removed_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  modelName: 'AttendanceOfficeNetwork',
  tableName: 'attendance_office_networks',
  timestamps: true,
  underscored: true,
  indexes: [{ fields: ['business_id', 'removed_at'], name: 'att_office_net_biz' }],
});

module.exports = AttendanceOfficeNetwork;
