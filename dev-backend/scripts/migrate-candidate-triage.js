// 2026-12-07 업무 후보 정리 재료 (docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R9) — 멱등.
//   task_candidates.reject_reason — 버린 사유 코드(done/not_task/duplicate/other, 서버 화이트리스트 · 자유 글 없음)
//   task_candidates.edited_fields — 등록 때 추정값과 달라진 칸(title,assignee,due · 쉼표)
//   ★ 코드보다 먼저(배포 슬롯) — 모델이 새 칸을 SELECT 한다. 롤백: 코드 revert 만(칸 잔존 무해).
//   사용: node scripts/migrate-candidate-triage.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-candidate-triage]';

async function q(sql, rep) { const [r] = await sequelize.query(sql, rep ? { replacements: rep } : undefined); return r; }
async function addColumn(table, column, ddl) {
  if ((await q(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column])).length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return; }
  if (DRY) { console.log(`${TAG} (dry) ${table}.${column} 추가`); return; }
  await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`${TAG} ${table}.${column} 추가`);
}

(async () => {
  try {
    await addColumn('task_candidates', 'reject_reason', 'VARCHAR(20) NULL');
    await addColumn('task_candidates', 'edited_fields', 'VARCHAR(60) NULL');
    console.log(`${TAG} 끝`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
