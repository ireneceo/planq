// UserTotp — 인증 앱(6자리 · 30초) 한 사람에 하나. docs/ACCOUNT_SECURITY_DESIGN.md 3절 4 · 2027-01-01
//   비밀값은 keyring 으로 잠근다(services/credentialFields). pending_* = 연결하는 중(첫 숫자를 맞혀야 secret_enc 로 옮긴다) —
//   새 휴대폰으로 바꾸다 그만둬도 쓰던 인증 앱이 그대로 산다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');
const { sealedSetter } = require('../services/credentialFields');

class UserTotp extends Model {}

UserTotp.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  secret_enc: { type: DataTypes.TEXT, allowNull: true, set: sealedSetter('user_totp', 'secret_enc') },
  confirmed_at: { type: DataTypes.DATE, allowNull: true },
  last_step: { type: DataTypes.BIGINT, allowNull: true },   // 마지막으로 쓴 30초 칸 — 이 이하는 거절(같은 숫자 두 번 금지)
  pending_secret_enc: { type: DataTypes.TEXT, allowNull: true, set: sealedSetter('user_totp', 'pending_secret_enc') },
  pending_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'user_totp', timestamps: true, underscored: true,
  indexes: [
    { name: 'user_totp_user', unique: true, fields: ['user_id'] },
  ],
});

module.exports = UserTotp;
