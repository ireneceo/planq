// 2026-12-28 업무 후보 — «역할(디자인·개발)로 첫 사람을 고른» 옛 추정 담당을 비운다 (docs/CANDIDATE_OWNER_DESIGN.md · Fable 설계 2절).
//   대상: 아직 대기 중 ∧ 담당 있음 ∧ guessed_role 이 찬 행. 처리 끝난 행은 그대로.
//   멱등 — 새 코드는 담당이 이름으로 확인되면 guessed_role 을 비워 저장하므로 다시 돌려도 새 후보를 건드리지 않는다.
//   ★ 새 코드가 뜬 **뒤**에 돌린다(옛 코드가 도는 사이 생긴 행까지 정리).
//   사용: node scripts/clear-candidate-role-guess.js [--apply]   (기본 = 세기만)
require('dotenv').config();
const { sequelize } = require('../config/database');
const APPLY = process.argv.includes('--apply');
const TAG = '[cand-role-guess]';
const WHERE = "status = 'pending' AND guessed_assignee_user_id IS NOT NULL AND guessed_role IS NOT NULL AND TRIM(guessed_role) NOT IN ('', 'null', 'none')";
(async () => {
  try {
    const [rows] = await sequelize.query(`SELECT id, guessed_assignee_user_id a FROM task_candidates WHERE ${WHERE}`, { logging: false });
    console.log(`${TAG} 대상 ${rows.length}건${APPLY ? '' : ' (세기만 — 적용은 --apply)'}`);
    if (APPLY && rows.length) {
      console.log(`${TAG} 비우는 것(후보:담당 — 되살릴 때) ${rows.map((r) => `${r.id}:${r.a}`).join(',')}`);
      await sequelize.query(`UPDATE task_candidates SET guessed_assignee_user_id = NULL WHERE ${WHERE}`, { logging: false });
      const [left] = await sequelize.query(`SELECT COUNT(*) n FROM task_candidates WHERE ${WHERE}`, { logging: false });
      console.log(`${TAG} 비움 ${rows.length}건 · 남음 ${left[0].n}`);
    }
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
