// UserBackupEmail — 예비 이메일(최대 2개) 정본. docs/ACCOUNT_SECURITY_DESIGN.md 3절 8 · 2027-01-01
//   slot 1 은 users.secondary_email 에 거울로 적힌다(초대 매칭이 그 칸을 읽는다). 쓰는 문은 services/backupEmails 하나.
//   usable_at = 확인 + 7일. 그 전에는 계정을 되찾는 데 못 쓴다(알림은 바로 받는다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class UserBackupEmail extends Model {}

UserBackupEmail.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  slot: { type: DataTypes.TINYINT, allowNull: false },
  email: { type: DataTypes.STRING(100), allowNull: false },
  verified_at: { type: DataTypes.DATE, allowNull: false },
  usable_at: { type: DataTypes.DATE, allowNull: false },
}, {
  sequelize, tableName: 'user_backup_emails', timestamps: true, underscored: true,
  indexes: [
    { name: 'user_backup_emails_slot', unique: true, fields: ['user_id', 'slot'] },
    { name: 'user_backup_emails_email', fields: ['email'] },
  ],
});

module.exports = UserBackupEmail;
