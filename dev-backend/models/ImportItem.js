// 이사 도우미 원장 — 저쪽 것 하나 = 한 줄 (docs/NOTION_IMPORT_DESIGN.md §4). 제목·개수만, 본문·파일 주소는 저장하지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ImportItem extends Model {}

ImportItem.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  job_id: { type: DataTypes.INTEGER, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(12), allowNull: false },                 // page | table | file
  source_id: { type: DataTypes.STRING(120), allowNull: false },
  parent_source_id: { type: DataTypes.STRING(120), allowNull: true },
  alt_id: { type: DataTypes.STRING(120), allowNull: true },               // 표의 데이터베이스 id(본문 링크는 이쪽을 가리킨다)
  root_title: { type: DataTypes.STRING(200), allowNull: true },
  title: { type: DataTypes.STRING(300), allowNull: false, defaultValue: '' },
  depth: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  in_table: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  size: { type: DataTypes.BIGINT, allowNull: true },
  row_count: { type: DataTypes.INTEGER, allowNull: true },
  last_edited_at: { type: DataTypes.DATE, allowNull: true },
  scanned: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  verdict: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'as_is' },   // as_is | changed | cannot
  reasons: { type: DataTypes.JSON, allowNull: true },
  hold: { type: DataTypes.STRING(12), allowNull: true },                  // old | empty | secret — 기본으로 빼 둔 까닭
  selected: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  state: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'pending' },   // pending|done|already|failed|undone|kept
  error_code: { type: DataTypes.STRING(60), allowNull: true },
  target_type: { type: DataTypes.STRING(12), allowNull: true },           // post | file
  target_id: { type: DataTypes.INTEGER, allowNull: true },
  target_hash: { type: DataTypes.STRING(64), allowNull: true },           // 이사가 마지막으로 쓴 내용의 지문 — «사람이 고쳤나» 를 이것으로 가른다
  links_state: { type: DataTypes.STRING(8), allowNull: true },            // pending | done | kept
}, { sequelize, modelName: 'ImportItem', tableName: 'import_items', timestamps: true, underscored: true });

module.exports = ImportItem;
