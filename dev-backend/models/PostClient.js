// 문서(posts) ↔ 고객 이름표 — 설계 docs/LINK_SUGGEST_DESIGN.md §2.1 (2026-12-29 · D137)
//   ★ **이름표일 뿐이다.** access_scope 의 어떤 읽기 술어에도 넣지 않는다 — 걸어도 고객 본인·다른 멤버에게 문서가 열리지 않는다.
//     문서를 볼 수 있나는 계속 posts(vlevel·project_id)가 정한다. 목록은 보는 사람 술어로 거른다(services/postClients).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class PostClient extends Model {}

PostClient.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  post_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'posts', key: 'id' }, onDelete: 'CASCADE' },
  client_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'clients', key: 'id' }, onDelete: 'CASCADE' },
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  via: { type: DataTypes.ENUM('manual', 'suggest'), allowNull: false, defaultValue: 'manual' },
}, {
  sequelize, tableName: 'post_clients', timestamps: true, updatedAt: false, underscored: true,
  indexes: [
    { unique: true, name: 'uniq_pc_post_client', fields: ['post_id', 'client_id'] },
    { name: 'idx_pc_biz_client', fields: ['business_id', 'client_id'] },
  ],
});

module.exports = PostClient;
