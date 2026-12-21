const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// 문서 템플릿 — Q Docs §3.1
// system 템플릿 (PlanQ 기본 제공) + 워크스페이스 정의 템플릿.
class DocumentTemplate extends Model {}

DocumentTemplate.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  // NULL = 시스템 템플릿 (모든 워크스페이스 공용)
  business_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'businesses', key: 'id' } },
  kind: {
    type: DataTypes.ENUM('quote', 'invoice', 'tax_invoice', 'contract', 'nda',
                          'proposal', 'sow', 'meeting_note', 'sop', 'custom'),
    allowNull: false,
  },
  name: { type: DataTypes.STRING(200), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  mode: { type: DataTypes.ENUM('form', 'editor', 'hybrid'), allowNull: false, defaultValue: 'form' },
  // form 모드 schema — 필드 정의 (label, type, required, default, validation)
  schema_json: { type: DataTypes.JSON, allowNull: true },
  // editor 모드 본문 (TipTap JSON / Markdown)
  body_template: { type: DataTypes.TEXT, allowNull: true },
  // 변수 정의 — Cue 가 자동 채울 변수 ({{client.name}} 등)
  variables_json: { type: DataTypes.JSON, allowNull: true },
  // AI 생성용 시스템 프롬프트 (kind 별 기본값 + 커스텀)
  ai_prompt_template: { type: DataTypes.TEXT, allowNull: true },
  visibility: {
    type: DataTypes.ENUM('workspace_only', 'client_shareable'),
    defaultValue: 'workspace_only',
  },
  // N+68 — 4단계 visibility 통합. workspace_only→L3 / client_shareable→L4.
  vlevel: {
    type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'),
    allowNull: true,
    defaultValue: null,
  },
  target_member_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  locale: { type: DataTypes.ENUM('ko', 'en', 'bilingual'), defaultValue: 'ko' },
  // 시스템 양식을 이름이 아니라 열쇠로 찾는다(세팅 초안 묶음 · scripts/seed-setup-templates.js). 워크스페이스 양식은 NULL.
  seed_key: { type: DataTypes.STRING(60), allowNull: true },  // 유일 색인은 아래 indexes(migrate-setup-draft 와 같은 이름)
  is_system: { type: DataTypes.BOOLEAN, defaultValue: false },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true },
  preview_image: { type: DataTypes.STRING(500), allowNull: true },
  usage_count: { type: DataTypes.INTEGER, defaultValue: 0 },
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
}, {
  sequelize,
  tableName: 'document_templates',
  timestamps: true,
  underscored: true,
  indexes: [
    { fields: ['business_id', 'kind'] },
    { fields: ['is_system'] },
    { unique: true, fields: ['seed_key'], name: 'document_templates_seed_key_unique' },
    { fields: ['kind', 'is_active'] },
  ],
});

// N+68 — vlevel ↔ visibility 양방향 동기 (workspace_only=L3, client_shareable=L4)
DocumentTemplate.addHook('beforeSave', (t) => {
  if (t.vlevel) {
    t.visibility = t.vlevel === 'L4' ? 'client_shareable' : 'workspace_only';
  } else {
    t.vlevel = t.visibility === 'client_shareable' ? 'L4' : 'L3';
  }
});

module.exports = DocumentTemplate;
