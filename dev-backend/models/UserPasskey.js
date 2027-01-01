// UserPasskey — 패스키 한 개(지문·얼굴·기기 비밀번호로 로그인). docs/ACCOUNT_SECURITY_DESIGN.md 3절 · 2027-01-01
//   여기 있는 것은 **공개** 열쇠뿐이다 — 지문·얼굴 정보와 개인 열쇠는 기기 밖으로 나오지 않는다.
//   credential_id·public_key 는 어떤 응답에도 싣지 않는다(models/index.js 전역 toJSON 이 지운다). 화면은 id·name 만 쓴다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class UserPasskey extends Model {}

UserPasskey.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  credential_id: { type: DataTypes.STRING(1400), allowNull: false },   // base64url · 표에서는 ascii_bin(대소문자 구별)
  public_key: { type: DataTypes.TEXT, allowNull: false },              // base64url
  counter: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
  rp_id: { type: DataTypes.STRING(190), allowNull: false },
  transports: { type: DataTypes.JSON, allowNull: true },
  name: { type: DataTypes.STRING(60), allowNull: false },
  last_used_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'user_passkeys', timestamps: true, underscored: true,
  indexes: [
    { name: 'user_passkeys_credential', unique: true, fields: ['credential_id'] },
    { name: 'user_passkeys_user', fields: ['user_id'] },
  ],
});

module.exports = UserPasskey;
