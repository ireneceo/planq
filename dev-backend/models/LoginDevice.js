// LoginDevice — 로그인한 기기 한 줄 (사람 × 브라우저 표식). docs/ACCOUNT_SECURITY_DESIGN.md 2-1 · FIX-2·3 (2026-12-30)
//
// ★ 로그아웃해도 이 행은 남는다(아는 기기). «로그인된 기기» 목록은 살아 있는 refresh 행이 있는 것만 보인다.
// ★ browser_id 는 어떤 응답에도 싣지 않는다(models/index.js 전역 toJSON 이 지운다). 화면은 id 만 쓴다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LoginDevice extends Model {}

LoginDevice.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  browser_id: { type: DataTypes.CHAR(36), allowNull: false },
  client_kind: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'web' },
  user_agent: { type: DataTypes.STRING(500), allowNull: true },
  country: { type: DataTypes.CHAR(2), allowNull: true },
  login_method: { type: DataTypes.STRING(24), allowNull: true },
  first_seen_at: { type: DataTypes.DATE, allowNull: false },
  last_seen_at: { type: DataTypes.DATE, allowNull: false },
  alerted_at: { type: DataTypes.DATE, allowNull: true },
  step_up_at: { type: DataTypes.DATE, allowNull: true },
  step_up_method: { type: DataTypes.STRING(24), allowNull: true },
  trusted_until: { type: DataTypes.DATE, allowNull: true },   // 2단계 «이 기기 기억» — 1단계에서는 쓰지 않는다
  revoked_at: { type: DataTypes.DATE, allowNull: true },
  revoked_reason: { type: DataTypes.STRING(32), allowNull: true },
}, {
  sequelize, tableName: 'login_devices', timestamps: true, underscored: true,
  indexes: [
    { name: 'login_devices_user_browser', unique: true, fields: ['user_id', 'browser_id'] },
    { name: 'login_devices_revoked', fields: ['revoked_at'] },   // 서버 시작 때 «방금 끊긴 기기» 를 다시 읽는다
  ],
});

module.exports = LoginDevice;
