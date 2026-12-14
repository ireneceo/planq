// Cue 대화 기록 테이블 2개 — 멱등 (2026-12-14 · docs/CUE_HISTORY_SYNC_DESIGN.md §1-2 · Fable DESIGN-READY).
//   cue_threads(사용자 × 워크스페이스/도움말 × 화면 대상 대화) · cue_turns(질문·답·카드 — 본인만 읽는다).
//   재조회로 판정하고 없으면 exit 1. 롤백: 코드만 — 표는 남겨도 무해(옛 코드는 읽지 않는다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-cue-history]';
const SQL = [
  `CREATE TABLE IF NOT EXISTS cue_threads (
     id BIGINT NOT NULL AUTO_INCREMENT,
     user_id INT NOT NULL,
     kind ENUM('workspace','help') NOT NULL,
     business_id INT NULL COMMENT 'workspace 면 필수 · help 면 항상 NULL',
     surface VARCHAR(16) NOT NULL DEFAULT 'drawer' COMMENT 'drawer · talk · mail',
     subject_id INT NULL COMMENT 'talk = 대화방 id · mail = 메일 스레드 id · drawer = NULL',
     title VARCHAR(120) NOT NULL,
     turn_count INT NOT NULL DEFAULT 0,
     last_turn_at DATETIME NOT NULL,
     created_at DATETIME NOT NULL,
     updated_at DATETIME NOT NULL,
     PRIMARY KEY (id),
     UNIQUE KEY uq_cue_threads_subject (user_id, business_id, surface, subject_id),
     KEY idx_cue_threads_list (user_id, kind, business_id, surface, last_turn_at),
     KEY idx_cue_threads_biz (business_id),
     CONSTRAINT fk_cue_threads_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
     CONSTRAINT fk_cue_threads_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS cue_turns (
     id BIGINT NOT NULL AUTO_INCREMENT,
     thread_id BIGINT NOT NULL,
     user_id INT NOT NULL,
     business_id INT NULL,
     q TEXT NOT NULL,
     a MEDIUMTEXT NOT NULL,
     sources JSON NULL,
     actions JSON NULL COMMENT '[{proposal,status,result?}] 최대 3',
     files JSON NULL COMMENT '[{id,name}] — 번호·이름만',
     log_id INT NULL COMMENT 'help_question_logs.id (도움말 피드백 대상)',
     feedback ENUM('helpful','not_helpful') NULL,
     correction ENUM('active','pending') NULL,
     created_at DATETIME NOT NULL,
     PRIMARY KEY (id),
     KEY idx_cue_turns_thread (thread_id, id),
     KEY idx_cue_turns_user (user_id),
     CONSTRAINT fk_cue_turns_thread FOREIGN KEY (thread_id) REFERENCES cue_threads (id) ON DELETE CASCADE ON UPDATE CASCADE,
     CONSTRAINT fk_cue_turns_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
(async () => {
  try {
    for (const q of SQL) await sequelize.query(q);
    const [r] = await sequelize.query(`SELECT TABLE_NAME t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('cue_threads','cue_turns')`);
    if (r.length !== 2) { console.error(TAG, '검증 실패', r); process.exit(1); }
    console.log(TAG, 'OK', r.map((x) => x.t).join(','));
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
