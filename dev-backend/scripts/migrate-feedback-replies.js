// feedback_replies 표 — 피드백·문의에 보낸 답 기록(덮어쓰지 않음). 멱등. 2026-12-15.
//   모델 models/FeedbackReply.js · 쓰는 문 services/feedbackRespond 하나.
//   ① 표가 없으면 만든다(sync-database 가 먼저 만들었으면 건너뛰고 FK 만 확인).
//   ② 옛 답 옮기기 — admin_response 가 있는데 기록이 0줄인 건만 1줄(본문 = admin_response, 시각 = responded_at).
//      두 번 돌려도 같은 결과(기록이 있는 건은 건드리지 않는다). 고객 알림·상태·responded_* 는 건드리지 않는다.
//   코드보다 먼저(PM2 reload 전) — /mine·관리자 목록이 이 표를 읽는다. 롤백은 코드만(표는 남겨도 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function tableExists() {
  const [r] = await sequelize.query("SHOW TABLES LIKE 'feedback_replies'");
  return r.length > 0;
}
(async () => {
  try {
    if (await tableExists()) {
      console.log('[migrate-feedback-replies] 표 이미 있음 — 만들기 건너뜀');
    } else {
      await sequelize.query(`CREATE TABLE feedback_replies (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        feedback_item_id INT NOT NULL,
        body TEXT NOT NULL,
        sent_by INT NULL,
        status_after VARCHAR(20) NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        KEY fr_item_created (feedback_item_id, created_at),
        CONSTRAINT fr_item_fk FOREIGN KEY (feedback_item_id) REFERENCES feedback_items(id) ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT fr_sender_fk FOREIGN KEY (sent_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      console.log('[migrate-feedback-replies] 표 만듦');
    }
    if (!(await tableExists())) { console.error('[migrate-feedback-replies] 검증 실패: 표 없음'); process.exit(1); }
    const [fks] = await sequelize.query(`SELECT REFERENCED_TABLE_NAME t FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'feedback_replies'`);
    if (!fks.some((f) => f.t === 'feedback_items')) { console.error('[migrate-feedback-replies] 검증 실패: feedback_items FK 없음'); process.exit(1); }

    const [[{ n0: before }]] = await sequelize.query('SELECT COUNT(*) AS n0 FROM feedback_replies');
    await sequelize.query(`INSERT INTO feedback_replies (feedback_item_id, body, sent_by, status_after, created_at, updated_at)
      SELECT fi.id, fi.admin_response, fi.responded_by, NULL,
             COALESCE(fi.responded_at, fi.updated_at), COALESCE(fi.responded_at, fi.updated_at)
      FROM feedback_items fi
      WHERE fi.admin_response IS NOT NULL AND TRIM(fi.admin_response) <> ''
        AND NOT EXISTS (SELECT 1 FROM feedback_replies r WHERE r.feedback_item_id = fi.id
          AND r.id = (SELECT MAX(r2.id) FROM feedback_replies r2 WHERE r2.feedback_item_id = fi.id)
          AND TRIM(r.body) = TRIM(fi.admin_response))`);
    const [[{ n1: after }]] = await sequelize.query('SELECT COUNT(*) AS n1 FROM feedback_replies');
    const moved = Number(after) - Number(before);
    const [[{ n }]] = await sequelize.query("SELECT COUNT(*) n FROM feedback_items WHERE admin_response IS NOT NULL AND TRIM(admin_response) <> '' AND NOT EXISTS (SELECT 1 FROM feedback_replies r WHERE r.feedback_item_id = feedback_items.id AND r.id = (SELECT MAX(r2.id) FROM feedback_replies r2 WHERE r2.feedback_item_id = feedback_items.id) AND TRIM(r.body) = TRIM(feedback_items.admin_response))");
    if (Number(n) !== 0) { console.error(`[migrate-feedback-replies] 검증 실패: 기록 없는 답 ${n}건`); process.exit(1); }
    console.log(`[migrate-feedback-replies] OK (옛 답 옮김 ${moved}건)`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[migrate-feedback-replies] 실패:', e.message); process.exit(1); }
})();
