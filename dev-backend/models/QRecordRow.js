// 표(Q docs 문서 kind='table')의 행 — values JSON 으로 모든 셀 데이터 저장.
//   ⚠️ 이름 주의: Q info(kb_documents)와 다른 물건이다. models/QRecord.js 주석 참조.
// values: { col_id: value }. col_id 는 q_records.columns[].id 와 매핑.
// secret 타입 컬럼 값은 저장 전 암호화(services/secretCells · 2026-12-14) — 응답은 라우터가 가리고 «보기» 문만 푼다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class QRecordRow extends Model {}

QRecordRow.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  q_record_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'q_records', key: 'id' } },
  values: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
  position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  // NULL = 설문(#460)으로 들어온 외부 응답 — 사람 계정이 없다. 화면은 «설문 응답» 으로 보인다(docs/SURVEY_DESIGN.md)
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  updated_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  // 설문 v2 — 어느 회차·누구의 응답인가. NULL = 손으로 넣은 줄 / 공개 링크 응답 / 익명 응답(받는 사람만 NULL)
  survey_issue_id: { type: DataTypes.INTEGER, allowNull: true },
  survey_recipient_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize, tableName: 'q_record_rows', timestamps: true, underscored: true,
  indexes: [
    { fields: ['q_record_id', 'position'] },
    { fields: ['survey_issue_id'] },
  ],
});

// ★ 비밀 칸 암호화 — 칸 정의는 부모 표(q_records.columns)에 있다. 쓰는 문이 몇 개든 이 훅을 지난다.
async function sealRowSecretCells(row, options) {
  if (!row.changed('values')) return;
  const QRecord = require('./QRecord');
  const secretCells = require('../services/secretCells');
  const t = options && options.transaction;
  const rec = await QRecord.findByPk(row.q_record_id, { attributes: ['id', 'business_id', 'columns'], transaction: t, hooks: false });
  // ★ 직전 값은 DB 에서 — 사람이 보낸 'pq1:…' 를 «이미 잠긴 값» 으로 믿지 않는다(Fable 12-14 FAIL)
  const dbRow = (!row.isNewRecord && row.id)
    ? await QRecordRow.findByPk(row.id, { attributes: ['id', 'values'], transaction: t, hooks: false })
    : null;
  // 행 저장은 칸 정의를 바꾸지 않는다 — 직전 칸 정의 = 지금 표 정의
  const r = secretCells.normalizeForStore(rec ? rec.columns : [], row.values, secretCells.aadRecord(rec && rec.business_id, row.q_record_id),
    dbRow ? dbRow.values : null, rec ? rec.columns : []);
  if (r.changed) row.set('values', r.values);
}
QRecordRow.addHook('beforeSave', sealRowSecretCells);
QRecordRow.addHook('beforeBulkCreate', async (rows, options) => { for (const x of rows) await sealRowSecretCells(x, options); });

module.exports = QRecordRow;
