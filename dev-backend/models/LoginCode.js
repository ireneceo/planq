// LoginCode — 이메일 6자리 코드 로그인의 한 번 쓰는 코드 (2026-12-16 · docs/EMAIL_CODE_LOGIN_DESIGN.md · Fable 설계 FIX 반영)
//
// ★ 원문은 저장하지 않는다 — challenge = sha256, 코드 = HMAC(challenge_id:code). 다만 DB 를 읽은 사람은
//   6자리를 전수로 풀 수 있으므로(EphemeralToken 주석과 같은 사정) **진짜 방패는 10분 · 행당 5회 · 사람당 24시간 10회** 다.
// ★ email_hash = 보낸 주소. 확인 때 지금 주소와 다르면(이메일 변경) 쓰지 못한다(Fable FIX 5).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LoginCode extends Model {}

LoginCode.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  challenge_hash: { type: DataTypes.CHAR(64), allowNull: false, unique: 'login_codes_challenge' },
  code_hmac: { type: DataTypes.CHAR(64), allowNull: false },
  email_hash: { type: DataTypes.CHAR(64), allowNull: false },
  attempts: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  consumed_at: { type: DataTypes.DATE, allowNull: true },
  // used = 로그인에 씀 · superseded = 새 코드 · locked = 5회 오답 · revoked = 비번 재설정·이메일 변경. 끝에만 append.
  consumed_reason: { type: DataTypes.ENUM('used', 'superseded', 'locked', 'revoked'), allowNull: true },
  // 'login' = 로그인 코드 · 'step_up' = 본인 확인 한 번 더(그 기기에서만) — 서로의 코드를 닫거나 세지 않는다(ACCOUNT_SECURITY FIX-10)
  purpose: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'login' },
  login_device_id: { type: DataTypes.INTEGER, allowNull: true },
  ip: { type: DataTypes.STRING(64), allowNull: true },
}, {
  sequelize, tableName: 'login_codes', timestamps: true, updatedAt: false, underscored: true,
  indexes: [{ name: 'login_codes_user', fields: ['user_id', 'created_at'] }],
});

module.exports = LoginCode;
