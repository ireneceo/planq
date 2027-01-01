// UserRecoveryCode — 복구 코드 한 줄(한 벌 10개 · 한 번씩). docs/ACCOUNT_SECURITY_DESIGN.md 3절 5 · 2027-01-01
//   원문은 만들 때 한 번만 화면에 나간다. 여기는 열쇠 섞은 해시(keyring 지문)뿐. active_at 이 비어 있으면 아직 «저장했습니다» 를 누르지 않은 벌이다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class UserRecoveryCode extends Model {}

UserRecoveryCode.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  batch_id: { type: DataTypes.CHAR(36), allowNull: false },
  code_hmac: { type: DataTypes.STRING(80), allowNull: false },
  active_at: { type: DataTypes.DATE, allowNull: true },
  used_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'user_recovery_codes', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { name: 'user_recovery_codes_user', fields: ['user_id', 'code_hmac'] },
  ],
});

module.exports = UserRecoveryCode;
