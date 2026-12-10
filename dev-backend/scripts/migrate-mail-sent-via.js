// AI 앱이 PlanQ 로 보낸 메일 답장 표시 — email_messages.sent_via VARCHAR(20) NULL. 멱등. 2026-12-10
//   설계 docs/AGENT_CHAT_SEND_DESIGN.md §5-B (Irene «권고대로»). 값 = 'agent:<provider>'(anthropic·openai…), 사람 발송은 NULL.
//   채울 값 없음(옛 행은 전부 사람 발송). 되돌리기 = 코드만(칸은 남겨도 무해).
//   ★ PM2 reload 앞 — EmailMessage 모델이 SELECT 해서 없으면 메일 화면이 500.
// 사용: node scripts/migrate-mail-sent-via.js
require('dotenv').config();
const { sequelize } = require('../config/database');

async function hasColumn() {
  const [rows] = await sequelize.query(`
    SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'email_messages' AND COLUMN_NAME = 'sent_via'`);
  return rows.length > 0;
}

(async () => {
  try {
    if (await hasColumn()) {
      console.log('[migrate-mail-sent-via] 이미 있음 — 할 일 없음');
    } else {
      await sequelize.query('ALTER TABLE email_messages ADD COLUMN sent_via VARCHAR(20) NULL AFTER sent_by_user_id');
      if (!(await hasColumn())) throw new Error('sent_via 칸을 만들지 못했다');
      console.log('[migrate-mail-sent-via] 추가함');
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-mail-sent-via] 실패:', e.message);
    process.exit(1);
  }
})();
