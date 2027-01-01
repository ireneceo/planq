const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessageAttachment extends Model {}

MessageAttachment.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  message_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'messages', key: 'id' }
  },
  file_name: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  file_path: {
    type: DataTypes.STRING(500),
    allowNull: false
  },
  file_size: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  mime_type: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  storage_provider: { type: DataTypes.ENUM('planq', 'gdrive', 'gdrive_link'), allowNull: false, defaultValue: 'planq' },
  external_id: { type: DataTypes.STRING(255), allowNull: true },
  external_url: { type: DataTypes.STRING(500), allowNull: true },
  // 사이클 O4 — 워크스페이스 파일에서 link 한 경우의 원본 file_id (dedup, "기존 파일 첨부" 흐름)
  file_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'files', key: 'id' },
  },
  // 원본 파일 휴지통을 따라 숨김 (2026-12-08, Fable 설계 qmxee0csz — 11-25 «채팅 첨부 = 사본» 을 채팅만 뒤집음).
  //   deleted_via_file_id = 어느 원본의 휴지통이 숨겼나 — 복구가 «그 삭제가 숨긴 것만» 되돌린다.
  //   칸은 scripts/migrate-message-attachment-trash.js 가 만든다(PM2 reload 전).
  deleted_at: { type: DataTypes.DATE, allowNull: true },
  deleted_by: { type: DataTypes.INTEGER, allowNull: true },
  deleted_via_file_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'message_attachments',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  underscored: true,
  // ★ 읽는 곳은 기본으로 숨긴 첨부를 못 본다 — 읽는 곳이 11개 파일 20곳이라 열거하면 샌다.
  //   숨긴 행이 필요한 곳(휴지통 연동·복구·자리표시 개수·백필)만 `MessageAttachment.unscoped()`.
  //   원시 SQL 은 defaultScope 가 못 막는다 — `ma.deleted_at IS NULL` 을 손으로 넣는다.
  //   (countLiveRefs 도 이 기본 범위로 센다 → 숨긴 첨부는 바이트를 붙잡지 않는다 = 영구삭제 때 바이트가 지워진다.)
  defaultScope: { where: { deleted_at: null } },
});

module.exports = MessageAttachment;
