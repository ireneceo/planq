// Cue 방 읽음 위치 — 사람 × 워크스페이스 1행 (§2-1)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentRoomRead extends Model {}

CueAgentRoomRead.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  last_seq: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
}, {
  sequelize, tableName: 'cue_agent_room_reads', timestamps: true, createdAt: false, underscored: true,
  indexes: [{ name: 'uq_cue_room_read', unique: true, fields: ['business_id', 'user_id'] }],
});

module.exports = CueAgentRoomRead;
