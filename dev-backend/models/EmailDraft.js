// EmailDraft — 작성 중인 메일. 답장은 스레드당 하나, 새 메일(thread_id NULL)은 여러 개 (docs/MAIL_MULTI_DRAFT_DESIGN.md)
//   쓰기는 services/mailDrafts 한 곳.
// AutoSaveField 2초 debounce 로 저장. 발송 시 message 로 전환되고 draft delete.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class EmailDraft extends Model {}

EmailDraft.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  thread_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'email_threads', key: 'id' }, onDelete: 'CASCADE' },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  in_reply_to_message_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'email_messages', key: 'id' } },
  account_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'email_accounts', key: 'id' } },
  to_emails: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  cc_emails: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  bcc_emails: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  subject: { type: DataTypes.STRING(500), allowNull: true },
  body_html: { type: DataTypes.TEXT('long'), allowNull: true },
  attachment_file_ids: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  created_via: { type: DataTypes.STRING(20), allowNull: true },    // 'agent:<provider>' = AI 가 만든 초안 · 사람 = NULL
  client_key: { type: DataTypes.STRING(40), allowNull: true },     // 화면이 새 글마다 만든 이름(첫 저장이 겹쳐도 한 행) · 'legacy' = 옛 화면 칸
  sending_at: { type: DataTypes.DATE, allowNull: true },           // 발송 잠금(mailDrafts.withSendLock)
}, {
  sequelize, tableName: 'email_drafts', timestamps: true, underscored: true,
  indexes: [
    { fields: ['user_id', 'updated_at'], name: 'email_drafts_user_time' },
    { fields: ['thread_id'], name: 'email_drafts_thread' },
    { fields: ['business_id', 'user_id', 'client_key'], name: 'email_drafts_client_key', unique: true },
  ],
});

module.exports = EmailDraft;
