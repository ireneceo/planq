const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ProjectClient extends Model {}

ProjectClient.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  project_id: { type: DataTypes.BIGINT, allowNull: false },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  contact_user_id: { type: DataTypes.INTEGER, allowNull: true },
  contact_name: { type: DataTypes.STRING(100), allowNull: true },
  contact_email: { type: DataTypes.STRING(255), allowNull: true },
  invite_token: { type: DataTypes.STRING(255), allowNull: true },
  invite_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  invite_token_used_at: { type: DataTypes.DATE, allowNull: true },
  invited_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  invited_by: { type: DataTypes.INTEGER, allowNull: true },
  // 수락하면(또는 계정이 있으면 바로) 들어갈 고객 채팅방 — 사람이 고른 값. 지워지거나 보관된 방이면 읽을 때 무시한다.
  //   docs/CUSTOMER_ROOM_CREATION_DESIGN.md §6 (2026-12-14)
  join_conversation_id: { type: DataTypes.BIGINT, allowNull: true },
}, {
  sequelize,
  tableName: 'project_clients',
  timestamps: false,
  underscored: true,
});

module.exports = ProjectClient;
