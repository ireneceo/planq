// 1~5단계 시험용 — 6단계부터 Cue 에이전트는 «관리자가 켠 사람» 만 쓴다. 시험 워크스페이스에 설정·쓸 사람을 심는다(스테이징 DB 만).
'use strict';
const { sequelize } = require('../../config/database');
module.exports = async function seedAgent(businessIds = [6, 7]) {
  const [[d]] = await sequelize.query('SELECT DATABASE() d');
  if (d.d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  for (const b of businessIds) {
    await sequelize.query(`INSERT INTO cue_agent_settings (business_id, setup_completed_at, created_at, updated_at) VALUES (?, NOW(), NOW(), NOW())
      ON DUPLICATE KEY UPDATE setup_completed_at = NOW()`, { replacements: [b] });
    await sequelize.query(`INSERT INTO cue_agent_members (business_id, user_id, state, created_at, updated_at)
      SELECT business_id, user_id, 'enabled', NOW(), NOW() FROM business_members WHERE business_id = ? AND removed_at IS NULL AND user_id IS NOT NULL AND role IN ('owner','admin','member')
      ON DUPLICATE KEY UPDATE state = 'enabled'`, { replacements: [b] });
  }
};
