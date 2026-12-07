// 2026-12-07 업무 후보 덩어리 제안 (docs/TASK_CANDIDATE_MERGE_DESIGN.md B) — 멱등.
//   task_candidates.bundle_key  — 같은 추출 묶음 안에서 «한 가지 일로 보이는» 후보끼리 같은 값(AI 제안, null = 혼자)
//   task_candidates.bundle_title — 그 덩어리의 제안 제목(합치기 창 기본값)
//   ★ 코드보다 먼저(배포 슬롯) — 모델이 새 칸을 SELECT 한다. 롤백: 코드 revert 만(칸 잔존 무해).
//   사용: node scripts/migrate-candidate-bundle.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-candidate-bundle]';

async function q(sql, rep) { const [r] = await sequelize.query(sql, rep ? { replacements: rep } : undefined); return r; }
async function addColumn(table, column, ddl) {
  if ((await q(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column])).length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return; }
  if (DRY) { console.log(`${TAG} (dry) ${table}.${column} 추가`); return; }
  await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`${TAG} ${table}.${column} 추가`);
}

(async () => {
  try {
    await addColumn('task_candidates', 'bundle_key', 'VARCHAR(64) NULL');
    await addColumn('task_candidates', 'bundle_title', 'VARCHAR(300) NULL');
    console.log(`${TAG} 끝`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
