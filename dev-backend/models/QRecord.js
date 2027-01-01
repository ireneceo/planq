// Q docs 문서 안의 '표' — 동적 테이블 (Notion DB 패턴) 메타.
//
// ⚠️ 이름 주의 (#359): 테이블명은 q_records 지만 **Q info 와 다른 기능이다.**
//    - Q info  = kb_documents  (화면 /info · 정보 1건 = 항목 여러 개)
//    - 이 모델 = q_records     (Q docs 문서 kind='table' 의 행 저장소, posts.q_record_id 로 연결)
//    옛 이름 'Q record' 가 남아 있어 사람도 AI 도 두 기능을 헷갈린다. 새 코드는 Q info 를 여기 넣지 말 것.
//
// project_id NULL = 워크스페이스 전역, NOT NULL = 프로젝트 소속.
// columns JSON — 사용자 정의 컬럼 배열. 각: { id, name, type, options?, order }.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class QRecord extends Model {}

QRecord.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  project_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'projects', key: 'id' } },
  name: { type: DataTypes.STRING(200), allowNull: false },
  category: { type: DataTypes.STRING(80), allowNull: true },
  description: { type: DataTypes.STRING(500), allowNull: true },
  // 컬럼 스키마 — 동적 추가/이름변경/타입변경 가능
  // [{ id: "c1", name: "회사명", type: "text", order: 0 }, ...]
  // 지원 타입: text, longtext, number, date, datetime, checkbox, url, email, phone, select, multi_select, secret
  columns: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  // #460 설문 — 응답 링크 열쇠(쓰기만 되는 열쇠, 문서 공유 링크와 따로). NULL = 꺼짐. 다시 켜면 새 값.
  //   ★ 이 값은 설정 라우트(GET /api/records/:id/survey)에서만 내린다 — 상세·목록 응답에서는 뺀다(stripRecordSecrets).
  survey_token: { type: DataTypes.STRING(255), allowNull: true, unique: true },
  survey_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  // { title, intro, required:[colId], hidden:[colId], help:{colId:text}, closes_at, max_responses, owner_id }
  survey_settings: { type: DataTypes.JSON, allowNull: true },
  // 워크스페이스 단위 read 정책 — all (모든 멤버) | owner (owner+admin 만)
  read_policy: { type: DataTypes.ENUM('all', 'owner'), allowNull: false, defaultValue: 'all' },
  // N+68 — 4단계 visibility 통합 (VISIBILITY_VOCABULARY.md). hook 가 read_policy + project_id 와 양방향 동기.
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
  position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  created_by: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
}, {
  sequelize, tableName: 'q_records', timestamps: true, underscored: true,
  indexes: [
    { unique: true, fields: ['survey_token_hash'], name: 'q_records_survey_token_hash_unique' },
    
    { fields: ['business_id', 'project_id'] },
    { fields: ['business_id', 'category'] },
    { fields: ['business_id', 'vlevel'], name: 'q_records_biz_vlevel' },
  ],
});

// N+68 — vlevel ↔ read_policy/project_id 양방향 동기 (옛 라우트도 자동 정합)
// project_id → L2-project / read_policy='owner' → L2-members / 그 외 L3
QRecord.addHook('beforeSave', (r) => {
  if (r.vlevel) {
    if (r.vlevel === 'L1') r.read_policy = 'owner';
    else if (r.vlevel === 'L2' && r.target_member_ids) r.read_policy = 'owner';
    else r.read_policy = 'all';
  } else {
    if (r.project_id) r.vlevel = 'L2';
    else if (r.read_policy === 'owner') r.vlevel = 'L2';
    else r.vlevel = 'L3';
  }
});

// ★ 칸 종류가 바뀌면(보통 ↔ 비밀) 그 표의 행 값을 다시 정규화한다 — 비밀이 된 칸은 잠그고, 비밀이 풀린 칸은 푼다(services/secretCells).
//   직전 칸 정의는 저장 전에 DB 에서 읽어 둔다 — 푸는 것은 «직전에 비밀 칸이었던» 값뿐(Fable 12-14 재검증 FAIL).
QRecord.addHook('beforeSave', async (rec, options) => {
  if (rec.isNewRecord || !rec.id || !rec.changed('columns')) return;
  const db = await QRecord.findByPk(rec.id, { attributes: ['columns'], transaction: options && options.transaction, hooks: false });
  rec._prevColumnsForSecret = db ? db.columns : [];
});
QRecord.addHook('afterSave', async (rec, options) => {
  if (!rec.changed('columns')) return;
  const prevCols = rec._prevColumnsForSecret || [];
  delete rec._prevColumnsForSecret;
  const QRecordRow = require('./QRecordRow');
  const secretCells = require('../services/secretCells');
  const rows = await QRecordRow.findAll({ where: { q_record_id: rec.id }, attributes: ['id', 'q_record_id', 'values'], transaction: options && options.transaction });
  for (const row of rows) {
    const r = secretCells.normalizeForStore(rec.columns, row.values, secretCells.aadRecord(rec.business_id, rec.id), row.values, prevCols);   // 값은 그대로 · 칸 정의만 바뀜
    if (r.changed) await row.update({ values: r.values }, { transaction: options && options.transaction, hooks: false });
  }
});

module.exports = QRecord;
