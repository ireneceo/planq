// Cue 에이전트 새 표 8개 지우기 — 기본은 행 수만 보인다. --apply 일 때만 DROP (docs/cue-agent/CUE_AGENT_DESIGN.md §2-6)
//   ★ Irene 승인 뒤에만 --apply. 기능 끄기는 이 스크립트가 아니라 env CUE_AGENT_ENABLED 를 지우고 재시작이다.
//   기존 표가 새 표를 가리키는 FK 는 없다 — 새 표끼리만 가리키므로 가리키는 쪽부터 지운다.
require('dotenv').config();
const { sequelize } = require('../config/database');

const APPLY = process.argv.includes('--apply');
const ORDER = ['cue_agent_approvals', 'cue_agent_job_events', 'cue_agent_jobs', 'cue_agent_devices',
  'cue_agent_room_reads', 'cue_agent_consents', 'cue_agent_routines', 'cue_agent_rules'];

(async () => {
  // 기존 표 → 새 표 FK 가 생겼다면 멈춘다(설계가 깨진 것)
  const [inbound] = await sequelize.query(
    `SELECT TABLE_NAME t, CONSTRAINT_NAME c FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME LIKE 'cue\\_agent\\_%' AND TABLE_NAME NOT LIKE 'cue\\_agent\\_%'`);
  if (inbound.length) throw new Error(`기존 표가 새 표를 가리킴 — 멈춤: ${inbound.map((r) => `${r.t}.${r.c}`).join(', ')}`);
  for (const t of ORDER) {
    const [[e]] = await sequelize.query('SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?', { replacements: [t] });
    if (!Number(e.n)) { console.log(`- ${t} 없음`); continue; }
    const [[c]] = await sequelize.query(`SELECT COUNT(*) n FROM ${t}`);
    console.log(`${APPLY ? 'DROP' : '행 수'} ${t}: ${c.n}`);
    if (APPLY) await sequelize.query(`DROP TABLE ${t}`);
  }
  if (!APPLY) console.log('(시험 실행 — 지우려면 --apply)');
  await sequelize.close();
})().catch(async (e) => { console.error('[rollback-cue-agent] 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
