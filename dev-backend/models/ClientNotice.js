// 고객 안내 메일 1건 — 워크스페이스가 자기 고객 여러 명에게 한 사람에 한 통씩. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §1.1
//   ★ buttons 에는 «무엇을 여는가» 만 담는다 — 문서·프로젝트의 풀린 주소는 저장하지 않고 보낼 때 다시 만든다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ClientNotice extends Model {}

ClientNotice.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  created_by: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  idempotency_key: { type: DataTypes.STRING(64), allowNull: false, unique: true },
  subject: { type: DataTypes.STRING(120), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  buttons: { type: DataTypes.JSON, allowNull: false },
  lang: { type: DataTypes.ENUM('ko', 'en'), allowNull: false, defaultValue: 'ko' },
  status: { type: DataTypes.ENUM('sending', 'done', 'stopped'), allowNull: false, defaultValue: 'sending' },
  stop_reason: { type: DataTypes.STRING(40), allowNull: true },
  recipient_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  promo_flag: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  finished_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'client_notices', timestamps: true, underscored: true,
  indexes: [{ fields: ['business_id', 'id'] }],
});

module.exports = ClientNotice;
