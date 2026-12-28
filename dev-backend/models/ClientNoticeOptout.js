// 안내 메일 «더 받지 않기» — 워크스페이스 × 주소. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §5
//   살아 있는 거부 = cleared_at IS NULL. 안내 메일만 이 표를 읽는다(청구·서명·초대·설문은 영향 없음).
//   푸는 것은 받는 사람 본인만(메일 속 링크) — 직원이 푸는 길을 만들지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ClientNoticeOptout extends Model {}

ClientNoticeOptout.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  email_norm: { type: DataTypes.STRING(254), allowNull: false },
  source: { type: DataTypes.ENUM('page', 'one_click'), allowNull: false },
  cleared_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'client_notice_optouts', timestamps: true, underscored: true,
  indexes: [{ unique: true, name: 'uniq_cno_biz_email', fields: ['business_id', 'email_norm'] }],
});

module.exports = ClientNoticeOptout;
