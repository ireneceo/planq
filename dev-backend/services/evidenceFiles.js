// evidenceFiles — «증빙·법정 보관에 묶인 파일» 의 정의 한 벌 (2026-12-15 · Fable 설계 docs/LIMIT_HELP_DESIGN.md §5-2).
//
// 쓰는 곳 두 군데가 같은 목록을 본다:
//   · Drive 파인더 고침 반영 안 함(services/gdriveMirrorSync.isEvidenceBound)
//   · 오래된 파일 정리 후보에서 빼기(services/fileCleanup)
// 목록을 늘리면 두 곳이 같이 바뀐다. 따로 적지 않는다.
//
// 각 조각은 `${alias}.id` / `${alias}.source_key` 를 가리키는 EXISTS 조건이다(집합 SQL 로 쓰려고).
const { sequelize } = require('../config/database');

function evidenceSqlParts(alias) {
  const id = `${alias}.id`;
  return [
    `EXISTS (SELECT 1 FROM invoices ev1 WHERE ev1.tax_invoice_file_id = ${id} OR ev1.cash_receipt_file_id = ${id})`,
    `EXISTS (SELECT 1 FROM invoice_installments ev2 WHERE ev2.tax_invoice_file_id = ${id} OR ev2.cash_receipt_file_id = ${id})`,
    `EXISTS (SELECT 1 FROM payroll_runs ev3 WHERE ev3.statement_file_id = ${id})`,
    `EXISTS (SELECT 1 FROM email_attachments ev4 WHERE ev4.file_id = ${id})`,
    `EXISTS (SELECT 1 FROM signature_requests ev5 WHERE JSON_CONTAINS(ev5.attachments_snapshot, JSON_OBJECT('file_id', ${id})))`,
    // 서명 완료 문서 «파일로 저장» 사본(services/signedPdfSave)
    `(COALESCE(${alias}.source_key, '') LIKE 'signed-post:%')`,
    // 청구서 첨부(가리키기만 하지만 보낸 청구서의 일부다) — 2026-12-15 Fable 이 목록에 더함
    `EXISTS (SELECT 1 FROM invoice_attachments ev6 WHERE ev6.file_id = ${id})`,
  ];
}

/** 집합 SQL 조각 — 증빙이면 참. */
function evidenceSql(alias) {
  return `(${evidenceSqlParts(alias).join(' OR ')})`;
}

/** 한 파일이 증빙에 묶였나. 표·칸이 없으면(옛 DB) «묶였다» 로 본다 — 틀려도 «안 건드림» 쪽이 안전하다. */
async function isEvidenceBound(fileId) {
  try {
    const [rows] = await sequelize.query(
      `SELECT 1 FROM files f WHERE f.id = :id AND ${evidenceSql('f')} LIMIT 1`,
      { replacements: { id: fileId } });
    return rows.length > 0;
  } catch (e) {
    console.warn('[evidenceFiles] 증빙 확인 실패 — 묶인 것으로 본다', e.message);
    return true;
  }
}

module.exports = { evidenceSql, evidenceSqlParts, isEvidenceBound };
