// Cue 학습 루프 2단계 — cue_knowledge 칸 2 + ENUM 확장 2 + cue_corrections 표. 멱등. 2026-12-05.
//   설계 docs/CUE_LEARNING_LOOP_2_DESIGN.md §2·§8(Fable DESIGN-FIX). 백필 없음 — 옛 카드는 전부 scope='workspace'(기본값).
// ★ 순서: PM2 reload 보다 먼저 — 모델이 scope·user_id 를 선언하므로 없으면 Cue 답·설정 지식 화면이 500.
// 롤백: 코드만 되돌린다. 칸·표는 남아도 무해. (ENUM 을 좁히는 롤백은 하지 않는다 — 새 값 행이 있으면 잘린다.)
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-cue-learning]';
const SOURCES = ['auto_mined', 'user', 'cue_chat', 'correction', 'feedback'];
const KINDS = ['work_pattern', 'client_trait', 'terminology', 'decision', 'custom', 'preference', 'reply_style'];
const enumSql = (vals) => `ENUM(${vals.map((v) => `'${v}'`).join(',')})`;
async function colType(table, col) {
  const [r] = await sequelize.query(`SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, { replacements: [table, col] });
  return r[0] ? String(r[0].t) : null;
}
async function hasIndex(table, name) {
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`, { replacements: [table, name] });
  return Number(r[0].n) > 0;
}
const hasAll = (t, vals) => !!t && vals.every((v) => t.includes(`'${v}'`));
(async () => {
  try {
    let changed = 0;
    if (!hasAll(await colType('cue_knowledge', 'source'), SOURCES)) {
      await sequelize.query(`ALTER TABLE cue_knowledge MODIFY COLUMN source ${enumSql(SOURCES)} NOT NULL DEFAULT 'user'`);
      console.log(TAG, 'source ENUM 확장'); changed += 1;
    }
    if (!hasAll(await colType('cue_knowledge', 'kind'), KINDS)) {
      await sequelize.query(`ALTER TABLE cue_knowledge MODIFY COLUMN kind ${enumSql(KINDS)} NOT NULL DEFAULT 'custom'`);
      console.log(TAG, 'kind ENUM 확장'); changed += 1;
    }
    if (!(await colType('cue_knowledge', 'scope'))) {
      await sequelize.query(`ALTER TABLE cue_knowledge ADD COLUMN scope ENUM('workspace','personal') NOT NULL DEFAULT 'workspace' AFTER business_id`);
      console.log(TAG, 'scope 추가'); changed += 1;
    }
    if (!(await colType('cue_knowledge', 'user_id'))) {
      await sequelize.query('ALTER TABLE cue_knowledge ADD COLUMN user_id INT NULL AFTER scope');
      console.log(TAG, 'user_id 추가'); changed += 1;
    }
    if (!(await hasIndex('cue_knowledge', 'cue_knowledge_biz_scope_user_status'))) {
      await sequelize.query('CREATE INDEX cue_knowledge_biz_scope_user_status ON cue_knowledge (business_id, scope, user_id, status)');
      console.log(TAG, '색인 추가'); changed += 1;
    }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS cue_corrections (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL,
      source_type ENUM('chat_draft') NOT NULL DEFAULT 'chat_draft',
      source_id INT NOT NULL,
      conversation_id INT NULL,
      action ENUM('edited','rejected') NOT NULL,
      original_text TEXT NOT NULL,
      final_text TEXT NULL,
      user_id INT NULL,
      mined_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      KEY cue_corrections_biz_mined (business_id, mined_at),
      KEY cue_corrections_conv (conversation_id),
      KEY cue_corrections_created (created_at),
      CONSTRAINT fk_cue_corr_biz FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const ok = hasAll(await colType('cue_knowledge', 'source'), SOURCES) && hasAll(await colType('cue_knowledge', 'kind'), KINDS)
      && !!(await colType('cue_knowledge', 'scope')) && !!(await colType('cue_knowledge', 'user_id'))
      && !!(await colType('cue_corrections', 'original_text'));
    if (!ok) { console.error(TAG, '검증 실패'); process.exit(1); }
    console.log(TAG, 'OK', { changed });
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
