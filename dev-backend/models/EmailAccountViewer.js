// 공용 메일함 «볼 수 있는 사람» 명단 (2026-12-19, docs/MAIL_VIEWER_LIST_DESIGN.md §3)
//   email_accounts.viewer_mode = 'list' 일 때만 읽는다. 'all' 로 돌려도 행은 남긴다(다시 'list' 로 돌릴 때 초깃값).
//   ★ 판정·쓰기는 services/mailViewers 한 곳 — 이 표를 다른 곳에서 직접 읽지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class EmailAccountViewer extends Model {}

EmailAccountViewer.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  email_account_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'email_accounts', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  added_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  modelName: 'EmailAccountViewer',
  tableName: 'email_account_viewers',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['email_account_id', 'user_id'], name: 'uq_mail_viewer_account_user' },
    { fields: ['business_id', 'user_id'], name: 'mail_viewer_biz_user' },
  ],
});

module.exports = EmailAccountViewer;
