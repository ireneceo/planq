// StepUpAttempt — «본인 확인 한 번 더» 를 맞혀 본 기록(횟수 세기용 · 7일 뒤 지움). docs/ACCOUNT_SECURITY_DESIGN.md FIX-10
//   로그인 한도와 따로 센다 — 여기서 막혀도 로그인은 그대로 된다. 비밀번호·코드는 싣지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class StepUpAttempt extends Model {}

StepUpAttempt.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  login_device_id: { type: DataTypes.INTEGER, allowNull: false },
  ok: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  sequelize, tableName: 'step_up_attempts', timestamps: true, updatedAt: false, underscored: true,
  indexes: [{ name: 'step_up_attempts_user', fields: ['user_id', 'created_at'] }],
});

module.exports = StepUpAttempt;
