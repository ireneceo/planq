// AccountSecurityToken — 보안 메일 속 한 번 쓰는 링크(«내가 아닙니다» · 이메일 변경 되돌리기). docs/ACCOUNT_SECURITY_DESIGN.md FIX-9
//   원문은 메일에만, 여기는 sha256. 쓰는 것은 조건부 UPDATE 한 문장(services/securityLinks.consume).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AccountSecurityToken extends Model {}

AccountSecurityToken.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  kind: { type: DataTypes.STRING(24), allowNull: false },   // not_me · email_undo
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  token_hash: { type: DataTypes.CHAR(64), allowNull: false },
  payload: { type: DataTypes.JSON, allowNull: true },
  // email_undo: 되돌릴 수 있는 옛 주소(소문자) — 7일 동안 다른 계정이 가져가지 못하게 찾는 칸
  held_email: { type: DataTypes.STRING(100), allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  used_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'account_security_tokens', timestamps: true, underscored: true,
  indexes: [
    { name: 'account_security_tokens_hash', unique: true, fields: ['token_hash'] },
    { name: 'account_security_tokens_user', fields: ['user_id', 'kind'] },
    { name: 'account_security_tokens_held', fields: ['held_email'] },
  ],
});

module.exports = AccountSecurityToken;
