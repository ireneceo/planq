// 1~5단계 시험용 — 6단계부터 Cue 에이전트는 «관리자가 켠 사람» 만 쓴다. 시험 워크스페이스에 설정·쓸 사람을 심는다(스테이징 DB 만).
'use strict';
const { sequelize } = require('../../config/database');
module.exports = async function seedAgent(businessIds = [6, 7]) {
  const [[d]] = await sequelize.query('SELECT DATABASE() d');
  if (d.d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  // 앞 시험이 남긴 것 치우기 — 대기 일감(다음 시험이 «대기열 첫 것» 으로 집는다)·내보낸 시험 멤버·시험 계정의 메일 초안
  await sequelize.query('DELETE FROM cue_agent_jobs WHERE business_id IN (?)', { replacements: [businessIds] });
  const [us] = await sequelize.query("SELECT id FROM users WHERE email IN ('owner@test.planq.kr','member1@test.planq.kr','member2@test.planq.kr')");
  await sequelize.query('UPDATE business_members SET removed_at = NULL WHERE business_id = 6 AND user_id IN (?)', { replacements: [us.map((u) => u.id)] });
  await sequelize.query('DELETE FROM email_drafts WHERE business_id IN (?) AND user_id IN (?)', { replacements: [businessIds, us.map((u) => u.id)] });
  await sequelize.query('DELETE FROM cue_agent_launchers WHERE business_id IN (?)', { replacements: [businessIds] });
  await sequelize.query('DELETE FROM cue_agent_devices WHERE business_id IN (?)', { replacements: [businessIds] });
  // 시험 워크스페이스 원래 요금제(프로) — 6단계 시험이 낮춰 둔 채 끝나면 Cue 한도에 걸려 줄줄이 실패한다
  await sequelize.query("UPDATE businesses SET plan = 'pro', subscription_status = 'active', plan_expires_at = NULL WHERE id = 6");
  for (const b of businessIds) {
    await sequelize.query(`INSERT INTO cue_agent_settings (business_id, setup_completed_at, created_at, updated_at) VALUES (?, NOW(), NOW(), NOW())
      ON DUPLICATE KEY UPDATE setup_completed_at = NOW()`, { replacements: [b] });
    await sequelize.query(`INSERT INTO cue_agent_members (business_id, user_id, state, created_at, updated_at)
      SELECT business_id, user_id, 'enabled', NOW(), NOW() FROM business_members WHERE business_id = ? AND removed_at IS NULL AND user_id IS NOT NULL AND role IN ('owner','admin','member')
      ON DUPLICATE KEY UPDATE state = 'enabled'`, { replacements: [b] });
  }
};
