// 플랫폼 범위 기계 열쇠 — 상황판(dev 서버 정기 작업방)이 /api/content-supply/* 를 부르는 자격 (docs/SNS_MARKETING_STRATEGY.md §3.4 · F1 D1 · F3-8).
//   평문(64 hex)은 발급 응답에 한 번만, DB 에는 sha256(token_hash). 판정·발급·끊기는 services/content/machineKeys 한 곳.
//   scopes = 닫힌 목록(supply:read · plan:write · drafts:write · quality:attest · report:write · metrics:read) · allow_ips = 허용 IP 목록(기본 dev 서버).
//   워크스페이스 범위가 아니다(business_id 없음 — 플랫폼 마케팅 도구). 사람 화면은 /api/admin/content-supply(platform_admin).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MachineKey extends Model {}

MachineKey.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(60), allowNull: false },
  token_hash: { type: DataTypes.CHAR(64), allowNull: false },
  scopes: { type: DataTypes.JSON, allowNull: false },
  allow_ips: { type: DataTypes.JSON, allowNull: false },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  last_used_at: { type: DataTypes.DATE, allowNull: true },
  last_ip: { type: DataTypes.STRING(64), allowNull: true },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
  revoked_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'machine_keys',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['token_hash'], name: 'machine_keys_token_hash' }],
});

module.exports = MachineKey;
