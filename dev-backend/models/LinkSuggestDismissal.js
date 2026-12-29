// «연결 제안» 의 [아니요] 기억 — 설계 docs/LINK_SUGGEST_DESIGN.md §2.1 (2026-12-29 · D137)
//   워크스페이스 단위(자료에 대한 사실 판단이라 사람마다 다시 묻지 않는다). 제안 자체는 저장하지 않는다 — 열 때 계산.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class LinkSuggestDismissal extends Model {}

LinkSuggestDismissal.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  source_type: { type: DataTypes.ENUM('email_thread', 'post'), allowNull: false },
  source_id: { type: DataTypes.INTEGER, allowNull: false },
  client_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'clients', key: 'id' }, onDelete: 'CASCADE' },
  dismissed_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
}, {
  sequelize, tableName: 'link_suggest_dismissals', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { unique: true, name: 'uniq_lsd_source_client', fields: ['source_type', 'source_id', 'client_id'] },
    { name: 'idx_lsd_biz_client', fields: ['business_id', 'client_id'] },
  ],
});

module.exports = LinkSuggestDismissal;
