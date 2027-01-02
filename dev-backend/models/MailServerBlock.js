// 메일 서버가 PlanQ 서버(해외)의 접속에 응답하지 않는 «막힘» 기록 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   계정 하나에 한 줄(slot 'a:<계정 번호>') · 아직 등록하지 못한 주소는 시도한 사람마다 한 줄(slot 'r:<워크스페이스>:<사람>:<주소>').
//   resolved_at 이 비어 있으면 지금 막힘. 다시 막히면 같은 줄을 다시 연다(first_detected_at 새로).
//   ★ 읽고 쓰는 곳은 services/mailBlocks 한 곳. 비밀번호·메일 내용은 담지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MailServerBlock extends Model {}

MailServerBlock.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  slot: { type: DataTypes.STRING(300), allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  email_account_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'email_accounts', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },   // 등록을 시도한 사람(계정 줄이면 NULL)
  scope: { type: DataTypes.ENUM('team', 'personal'), allowNull: false, defaultValue: 'team' },
  email: { type: DataTypes.STRING(255), allowNull: false },
  imap_host: { type: DataTypes.STRING(200), allowNull: true },
  imap_port: { type: DataTypes.INTEGER, allowNull: true },
  smtp_host: { type: DataTypes.STRING(200), allowNull: true },
  smtp_port: { type: DataTypes.INTEGER, allowNull: true },
  imap_blocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  smtp_blocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  first_detected_at: { type: DataTypes.DATE, allowNull: false },
  last_tried_at: { type: DataTypes.DATE, allowNull: false },
  notified_at: { type: DataTypes.DATE, allowNull: true },                                  // 마지막으로 «막혔어요» 를 알린 때(하루 1번)
  notice_open: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },         // 이번 막힘을 알렸다 → 풀리면 «다시 연결됐어요» 1번
  resolved_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, modelName: 'MailServerBlock', tableName: 'mail_server_blocks', timestamps: true, underscored: true,
  indexes: [
    { unique: true, fields: ['slot'], name: 'uq_mail_server_blocks_slot' },
    { fields: ['business_id', 'resolved_at'], name: 'mail_server_blocks_biz_open' },
    { fields: ['resolved_at', 'last_tried_at'], name: 'mail_server_blocks_open_tried' },
  ],
});

module.exports = MailServerBlock;
