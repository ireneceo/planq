// AccountRecoveryRequest — 두 번째 확인 수단을 모두 잃었을 때의 요청. docs/ACCOUNT_SECURITY_DESIGN.md 3절 7 · 2027-01-01
//   status: need_owner(대표 확인 기다림) · need_staff(운영팀 두 사람 확인 기다림) · waiting(72시간) · done · cancelled · expired
//   풀리는 시각은 ready_at 하나 — waiting 이고 ready_at 이 지났으면 본인이 다시 로그인해 이메일을 확인할 때 풀린다(저절로 풀리지 않는다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class AccountRecoveryRequest extends Model {}

AccountRecoveryRequest.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  path: { type: DataTypes.STRING(16), allowNull: false },   // backup_email · owner · staff · not_me
  status: { type: DataTypes.STRING(16), allowNull: false },
  ready_at: { type: DataTypes.DATE, allowNull: true },
  ready_noticed_at: { type: DataTypes.DATE, allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  approvals: { type: DataTypes.JSON, allowNull: true },      // [{ by, role, business_id, at }]
  closed_at: { type: DataTypes.DATE, allowNull: true },
  closed_by: { type: DataTypes.INTEGER, allowNull: true },
  closed_how: { type: DataTypes.STRING(32), allowNull: true },
}, {
  sequelize, tableName: 'account_recovery_requests', timestamps: true, underscored: true,
  indexes: [
    { name: 'account_recovery_user', fields: ['user_id', 'status'] },
    { name: 'account_recovery_ready', fields: ['status', 'ready_at'] },
  ],
});

module.exports = AccountRecoveryRequest;
