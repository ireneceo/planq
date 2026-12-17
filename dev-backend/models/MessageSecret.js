// MessageSecret — 채팅 «비밀값으로 보내기» 의 값 금고 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md · Fable DESIGN-FIX)
//
// ★ 값은 messages 에 두지 않는다 — 메시지 행은 통째로 방송·직렬화·내보내기·AI 문맥으로 흘러 다닌다.
//   메시지에는 표지 meta.secret = { v:1, state } 만. 값은 pq1(용도 vault) · AAD = message_secrets|b<biz>|c<conv>|m<msg>.
// ★ 여는 문은 하나(routes/chat_secrets.js reveal) — 볼 때마다 감사 chat.secret_reveal. 판정·잠그기는 services/chatSecret 한 곳.
// ★ value_enc 는 `_enc` 접미사라 전역 toJSON 이 내린다(models/index.js).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessageSecret extends Model {}

MessageSecret.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  conversation_id: { type: DataTypes.INTEGER, allowNull: false },
  message_id: { type: DataTypes.INTEGER, allowNull: false, unique: 'message_secrets_message' },
  sender_id: { type: DataTypes.INTEGER, allowNull: false },
  value_enc: { type: DataTypes.TEXT, allowNull: true },   // NULL = 지워짐
  erased_at: { type: DataTypes.DATE, allowNull: true },
  erased_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize, tableName: 'message_secrets', timestamps: true, updatedAt: false, underscored: true,
  indexes: [{ name: 'message_secrets_conv', fields: ['conversation_id'] }],
});

module.exports = MessageSecret;
