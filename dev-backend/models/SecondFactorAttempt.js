// SecondFactorAttempt — 두 번째 확인·계정 되찾기 코드를 맞혀 본 기록(24시간 횟수 세기용 · 7일 뒤 지움). 숫자·코드는 싣지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class SecondFactorAttempt extends Model {}

SecondFactorAttempt.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(16), allowNull: false },   // second · recovery
  ok: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  sequelize, tableName: 'second_factor_attempts', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { name: 'second_factor_attempts_user', fields: ['user_id', 'kind', 'created_at'] },
  ],
});

module.exports = SecondFactorAttempt;
