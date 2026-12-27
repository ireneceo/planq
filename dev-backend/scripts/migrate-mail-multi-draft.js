// 새 메일 초안 여러 개 — email_drafts 에 created_via·client_key·sending_at + 유일 색인. 멱등. 2026-12-27
//   설계 docs/MAIL_MULTI_DRAFT_DESIGN.md §7. 채우는 값은 하나 — 사람마다 가장 최근 새 메일 초안 1행에 client_key='legacy'
//   (배포 전에 열어 둔 옛 화면이 쓰는 고정 칸. 안 달면 옛 화면이 새 행을 만들어 같은 초안이 둘로 남는다).
//   ★ PM2 reload 앞 — EmailDraft 모델이 SELECT 해서 없으면 초안 저장·복원이 500. 되돌리기 = 코드만(칸은 남겨도 무해).
// 사용: node scripts/migrate-mail-multi-draft.js
require('dotenv').config();
const { sequelize } = require('../config/database');

const COLS = [
  ['created_via', 'VARCHAR(20) NULL'],
  ['client_key', 'VARCHAR(40) NULL'],
  ['sending_at', 'DATETIME NULL'],
];
const IDX = 'email_drafts_client_key';

(async () => {
  try {
    const have = async () => (await sequelize.query("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'email_drafts'"))[0].map((r) => r.c);
    const before = await have();
    for (const [c, def] of COLS) {
      if (before.includes(c)) continue;
      await sequelize.query(`ALTER TABLE email_drafts ADD COLUMN ${c} ${def}`);
      console.log(`[migrate-mail-multi-draft] ${c} 추가함`);
    }
    const [idx] = await sequelize.query('SHOW INDEX FROM email_drafts WHERE Key_name = ?', { replacements: [IDX] });
    if (!idx.length) {
      await sequelize.query(`ALTER TABLE email_drafts ADD UNIQUE INDEX ${IDX} (business_id, user_id, client_key)`);
      console.log('[migrate-mail-multi-draft] 유일 색인 추가함');
    }
    // 'legacy' 가 아직 없는 사람만 — 코드가 나간 뒤 다시 돌아도 새 화면이 만든 초안(client_key 있음)·AI 초안은 건드리지 않는다
    const [, meta] = await sequelize.query(`
      UPDATE email_drafts d JOIN (
        SELECT SUBSTRING_INDEX(GROUP_CONCAT(id ORDER BY updated_at DESC, id DESC), ',', 1) + 0 AS id
          FROM email_drafts WHERE thread_id IS NULL AND created_via IS NULL
         GROUP BY business_id, user_id
        HAVING SUM(client_key IS NOT NULL) = 0
      ) x ON x.id = d.id
      SET d.client_key = 'legacy'`);
    const after = await have();
    const missing = COLS.filter(([c]) => !after.includes(c));
    if (missing.length) throw new Error(`칸이 없음: ${missing.map(([c]) => c).join(', ')}`);
    const [[{ dup }]] = await sequelize.query("SELECT COUNT(*) AS dup FROM (SELECT 1 FROM email_drafts WHERE client_key = 'legacy' GROUP BY business_id, user_id HAVING COUNT(*) > 1) z");
    console.log(`[migrate-mail-multi-draft] 옛 화면 칸 표시 ${Number(meta && meta.affectedRows) || 0}행 · 겹침 ${dup}`);
    if (Number(dup)) throw new Error('legacy 칸이 한 사람에게 둘');
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-mail-multi-draft] 실패:', e.message);
    process.exit(1);
  }
})();
