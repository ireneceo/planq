const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CalendarEventAttendee extends Model {}

CalendarEventAttendee.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  event_id: { type: DataTypes.BIGINT, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  response: {
    type: DataTypes.ENUM('pending', 'accepted', 'declined', 'tentative'),
    allowNull: false,
    defaultValue: 'pending',
  },
  responded_at: { type: DataTypes.DATE, allowNull: true },
  // 고객 초대 메일 원장(2026-12-14 · services/eventClientInvite) — 변경·취소 메일은 받은 주소로만, 같은 지문은 다시 안 보낸다.
  invite_mail_to: { type: DataTypes.STRING(200), allowNull: true },
  invite_mail_at: { type: DataTypes.DATE, allowNull: true },
  invite_mail_fp: { type: DataTypes.STRING(64), allowNull: true },
  invite_mail_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, {
  sequelize,
  tableName: 'calendar_event_attendees',
  // ★ 초대 메일 원장(받은 주소·지문·순번)은 읽을 때부터 뺀다 — 일정 상세는 고객 참석자도 읽고, 일정에 딸려 읽히는 참석자 행은
  //   모델 toJSON 이 걸리지 않는다(부모가 통째로 직렬화). 원장을 쓰는 곳은 services/eventClientInvite 하나 — 거기만 unscoped().
  //   «보낸 때»(invite_mail_at)는 남긴다.
  defaultScope: { attributes: { exclude: ['invite_mail_to', 'invite_mail_fp', 'invite_mail_seq'] } },
  timestamps: true,
  underscored: true,
  indexes: [
    { fields: ['event_id'] },
    { fields: ['user_id'] },
    { fields: ['client_id'] },
  ],
});

module.exports = CalendarEventAttendee;
