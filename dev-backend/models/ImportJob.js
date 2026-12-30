// 이사 도우미 — 한 번의 이사 (docs/NOTION_IMPORT_DESIGN.md §4). 표는 scripts/migrate-import-jobs.js 가 만든다(sync 로 만들지 않는다).
//   ★ 토큰은 잠가서 두고, 이사가 끝나면 지운다. 응답은 routes/notion_import 의 jobView(화이트리스트)로만 나간다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ImportJob extends Model {
  toJSON() { const v = { ...this.get() }; delete v.access_token_encrypted; delete v.refresh_token_encrypted; return v; }
}

ImportJob.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'notion' },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'scanning' },   // scanning|ready|moving|done|failed|undoing|undone|closed
  phase: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'scan' },        // scan|move|links|undo — 멈춘 곳에서 이어 간다
  access_token_encrypted: { type: DataTypes.TEXT, allowNull: true },
  refresh_token_encrypted: { type: DataTypes.TEXT, allowNull: true },
  source_workspace_id: { type: DataTypes.STRING(64), allowNull: true },
  source_workspace_name: { type: DataTypes.STRING(200), allowNull: true },
  options: { type: DataTypes.JSON, allowNull: true },
  totals: { type: DataTypes.JSON, allowNull: true },
  error_code: { type: DataTypes.STRING(60), allowNull: true },
  served_at: { type: DataTypes.DATE(3), allowNull: true },
  revoke_at: { type: DataTypes.DATE, allowNull: true },
  lease_until: { type: DataTypes.DATE, allowNull: true },
  lease_key: { type: DataTypes.STRING(40), allowNull: true },
  scanned_at: { type: DataTypes.DATE, allowNull: true },
  move_started_at: { type: DataTypes.DATE, allowNull: true },
  finished_at: { type: DataTypes.DATE, allowNull: true },
}, { sequelize, modelName: 'ImportJob', tableName: 'import_jobs', timestamps: true, underscored: true });

module.exports = ImportJob;
