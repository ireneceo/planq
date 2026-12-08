// 채팅 첨부가 원본 파일 휴지통을 따라가게 — 멱등 (2026-12-08, Fable 설계 qmxee0csz).
//   message_attachments.deleted_at DATETIME NULL · deleted_by INT NULL · deleted_via_file_id INT NULL + 인덱스.
//   deleted_via_file_id = «어느 원본의 휴지통이 이 첨부를 숨겼나» — 복구가 그 삭제가 숨긴 것만 되돌린다.
// ★ 순서: PM2 reload 보다 먼저 — 모델이 이 칸들을 선언(+defaultScope)하므로 없으면 대화 조회 전체가 500.
// 롤백: additive. 코드만 되돌리고 칸은 남긴다(옛 코드는 이 칸을 모른다 = 숨긴 첨부가 다시 보일 뿐).
// 이미 지운 파일의 옛 첨부 숨기기는 따로 `scripts/backfill-message-attachment-trash.js`(시험 실행 → --apply).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-message-attachment-trash]';

async function col(name) {
  const [r] = await sequelize.query(`SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_attachments' AND COLUMN_NAME = ?`, { replacements: [name] });
  return r[0] || null;
}
async function idx(name) {
  const [r] = await sequelize.query(`SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_attachments' AND INDEX_NAME = ? LIMIT 1`, { replacements: [name] });
  return r.length > 0;
}

(async () => {
  try {
    if (!(await col('deleted_at'))) {
      await sequelize.query('ALTER TABLE message_attachments ADD COLUMN deleted_at DATETIME NULL, ADD COLUMN deleted_by INT NULL, ADD COLUMN deleted_via_file_id INT NULL');
      console.log(TAG, 'deleted_at·deleted_by·deleted_via_file_id 추가');
    }
    for (const c of ['deleted_by', 'deleted_via_file_id']) {
      if (!(await col(c))) {
        await sequelize.query(`ALTER TABLE message_attachments ADD COLUMN ${c} INT NULL`);
        console.log(TAG, c, '추가');
      }
    }
    if (!(await idx('idx_msg_att_deleted_via'))) {
      await sequelize.query('ALTER TABLE message_attachments ADD INDEX idx_msg_att_deleted_via (deleted_via_file_id)');
      console.log(TAG, 'idx_msg_att_deleted_via 추가');
    }
    const ok = (await col('deleted_at')) && (await col('deleted_by')) && (await col('deleted_via_file_id')) && (await idx('idx_msg_att_deleted_via'));
    if (!ok) { console.error(TAG, 'FAIL — 칸·인덱스 확인 실패'); process.exit(1); }
    console.log(TAG, 'OK');
    process.exit(0);
  } catch (e) {
    console.error(TAG, 'FAIL', e.message);
    process.exit(1);
  }
})();
