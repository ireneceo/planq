// 이미 휴지통·영구삭제된 파일의 채팅 첨부를 숨긴다 — 멱등 (2026-12-08, Fable 설계 qmxee0csz 6-g).
//   Irene 이 «그대로 남아» 로 보는 줄이 바로 이미 지운 파일이다 — 백필 없이는 운영에서 신고가 안 끝난다.
//   대상: message_attachments.file_id → files.deleted_at IS NOT NULL 인 행만. 경로만 같은 옛 행(file_id NULL)은 뺀다.
//   바이트는 지우지 않는다. 숨긴 id 목록을 출력한다(되돌리기: 그 id 들의 deleted_at·deleted_by·deleted_via_file_id 를 NULL 로).
//   사용: node scripts/backfill-message-attachment-trash.js          (시험 실행 — 건수·id 만)
//         node scripts/backfill-message-attachment-trash.js --apply  (적용 — 같은 건수를 출력하고 메시지 숨김 깃발도 맞춘다)
// ★ migrate-message-attachment-trash.js 를 먼저 돌린다(칸이 있어야 한다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[backfill-message-attachment-trash]';
const APPLY = process.argv.includes('--apply');

(async () => {
  try {
    const [rows] = await sequelize.query(
      `SELECT ma.id, ma.message_id, f.id AS file_id, f.deleted_by
         FROM message_attachments ma JOIN files f ON f.id = ma.file_id
        WHERE ma.deleted_at IS NULL AND f.deleted_at IS NOT NULL
        ORDER BY ma.id`);
    console.log(TAG, APPLY ? '적용' : '시험 실행', '— 대상', rows.length, '건');
    if (rows.length) console.log(TAG, 'ids', JSON.stringify(rows.map((r) => r.id)));
    if (!APPLY || !rows.length) { process.exit(0); }
    const t = await sequelize.transaction();
    try {
      await sequelize.query(
        `UPDATE message_attachments ma JOIN files f ON f.id = ma.file_id
            SET ma.deleted_at = f.deleted_at, ma.deleted_by = f.deleted_by, ma.deleted_via_file_id = f.id
          WHERE ma.deleted_at IS NULL AND f.deleted_at IS NOT NULL AND ma.id IN (:ids)`,
        { replacements: { ids: rows.map((r) => r.id) }, transaction: t });
      await require('../services/chatAttachmentTrash').refreshMessageFlags([...new Set(rows.map((r) => r.message_id))], t);
      await t.commit();
    } catch (e) { await t.rollback(); throw e; }
    const [[left]] = await sequelize.query(
      `SELECT COUNT(*) n FROM message_attachments ma JOIN files f ON f.id = ma.file_id
        WHERE ma.deleted_at IS NULL AND f.deleted_at IS NOT NULL`);
    console.log(TAG, '적용', rows.length, '건 · 남은 대상', Number(left.n));
    process.exit(Number(left.n) === 0 ? 0 : 1);
  } catch (e) {
    console.error(TAG, 'FAIL', e.message);
    process.exit(1);
  }
})();
