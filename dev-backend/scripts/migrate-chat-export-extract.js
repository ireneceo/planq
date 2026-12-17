// 대화 내보내기 파일에서 업무 찾기 — task_candidates.source_file_id·source_line_keys + 새 표 chat_export_seen_lines. 멱등. 2026-12-17
//   설계 docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 (Fable DESIGN-FIX 반영)
//   ★ PM2 reload 앞 — 새 코드가 칸을 읽는다(없으면 후보 목록이 500).
// 롤백: 코드만 revert. 칸·표는 남긴다(옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function cols(table, names) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME IN (${names.map((n) => `'${n}'`).join(',')})`);
  return new Set(rows.map((r) => r.COLUMN_NAME));
}

async function run() {
  const c = await cols('task_candidates', ['source_file_id', 'source_line_keys']);
  if (!c.has('source_file_id')) {
    await sequelize.query('ALTER TABLE `task_candidates` ADD COLUMN `source_file_id` INT NULL AFTER `qnote_session_id`, ADD INDEX `task_candidates_source_file_id` (`source_file_id`)');
    console.log('[migration] task_candidates.source_file_id 추가');
  }
  if (!c.has('source_line_keys')) {
    await sequelize.query('ALTER TABLE `task_candidates` ADD COLUMN `source_line_keys` JSON NULL AFTER `source_email_message_ids`');
    console.log('[migration] task_candidates.source_line_keys 추가');
  }
  // «본 줄» 원장 — 사람별·파일 무관(다시 내보낸 새 파일·기간 넓히기·후보 정리 뒤에도 같은 줄을 다시 보내지 않는다). 해시만.
  await sequelize.query(`CREATE TABLE IF NOT EXISTS chat_export_seen_lines (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    line_key CHAR(15) NOT NULL,
    seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_chat_export_seen (business_id, user_id, line_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const c2 = await cols('task_candidates', ['source_file_id', 'source_line_keys']);
  const [t] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_export_seen_lines'");
  if (c2.size !== 2 || Number(t[0].n) !== 1) throw new Error('ALTER/CREATE 는 돌았는데 칸·표가 없다 — 판정 실패');
  console.log('[migration] chat export extract 칸·표 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] chat_export_extract 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
