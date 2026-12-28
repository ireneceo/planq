// Expense — 나간 돈 한 건 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §2.2)
//   손으로 넣은 비용과 홈택스 매입 세금계산서가 같이 산다. 프로젝트가 없으면 «공통 비용».
//   ★ UNIQUE (business_id, source, source_key) 가 같은 세금계산서를 두 번 세는 것을 막는다(손 입력은 source_key NULL).
//   ★ counted=0 — 통계에서 뺀 줄(고정비에 이미 있음·비용 아님). 지우지 않고 남겨야 같은 자료를 다시 올려도 또 묻지 않는다.
//   옛 project_expenses 를 대신한다(그 표는 읽지 않는다 — scripts/migrate-expenses.js 가 옮긴다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Expense extends Model {}

Expense.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  project_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'projects', key: 'id' }, onDelete: 'SET NULL' },
  incurred_on: { type: DataTypes.DATEONLY, allowNull: false },
  vendor_name: { type: DataTypes.STRING(200), allowNull: true },
  vendor_biz_no: { type: DataTypes.STRING(10), allowNull: true },
  description: { type: DataTypes.STRING(300), allowNull: true },
  category: { type: DataTypes.STRING(30), allowNull: false },
  supply_amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
  vat_amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  total_amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },   // = 공급가 + 부가세 (서버가 계산)
  currency: { type: DataTypes.STRING(3), allowNull: false },
  counted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  exclude_reason: { type: DataTypes.STRING(20), allowNull: true },       // 'overhead' | 'not_expense'
  source: { type: DataTypes.ENUM('manual', 'hometax', 'legacy'), allowNull: false },
  source_key: { type: DataTypes.STRING(64), allowNull: true },           // 승인번호 · 'h:…' · 'pe:<옛 id>'
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  updated_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
}, {
  sequelize,
  tableName: 'expenses',
  timestamps: true, underscored: true,
  indexes: [
    { fields: ['business_id', 'source', 'source_key'], unique: true, name: 'uq_expense_source' },
    { fields: ['business_id', 'incurred_on'], name: 'idx_expense_biz_date' },
    { fields: ['project_id'], name: 'idx_expense_project' },
  ],
});

module.exports = Expense;
