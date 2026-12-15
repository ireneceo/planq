// 앱 설치 권유 효과 — 읽기 전용 (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md §F).
//   카드·variant·사람 종류별: 본 사람 / 누른 사람 / 닫은 사람 / 중단 / 처음 본 뒤 14일 안에 그 앱 세션이 생긴 사람.
//   새 관리자 화면·크론은 만들지 않는다. 전체 채택 추이는 usage_daily.platform 으로 본다.
//   사용: node scripts/check-app-nudge.js [--days 90]
require('dotenv').config();
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const argDays = Number((process.argv.find((a, i, all) => all[i - 1] === '--days')) || 90);

(async () => {
  const rows = await sequelize.query(
    `SELECT s.card, COALESCE(s.variant,'-') variant, COALESCE(s.role_group,'-') role_group,
            COUNT(*) seen,
            SUM(s.click_count > 0) clicked,
            SUM(s.later_count > 0) later,
            SUM(s.stopped_at IS NOT NULL) stopped,
            SUM(EXISTS (
              SELECT 1 FROM refresh_tokens r
               WHERE r.user_id = s.user_id
                 AND r.created_at BETWEEN s.first_shown_at AND s.first_shown_at + INTERVAL 14 DAY
                 AND r.client_kind IN (
                   CASE WHEN s.card = 'desktop' THEN 'desktop' ELSE 'ios' END,
                   CASE WHEN s.card = 'desktop' THEN 'desktop' ELSE 'android' END)
            )) installed_14d
       FROM app_nudge_states s
      WHERE s.first_shown_at >= NOW() - INTERVAL :d DAY
      GROUP BY s.card, variant, role_group
      ORDER BY s.card, variant, role_group`,
    { replacements: { d: argDays }, type: QueryTypes.SELECT });
  console.log(`[app-nudge] 최근 ${argDays}일 처음 본 사람 기준`);
  if (!rows.length) console.log('  (기록 없음)');
  for (const r of rows) {
    console.log(`  ${r.card.padEnd(10)} ${r.variant.padEnd(10)} ${r.role_group.padEnd(6)} 본 ${r.seen} · 누름 ${Number(r.clicked)} · 닫음 ${Number(r.later)} · 중단 ${Number(r.stopped)} · 14일 안 설치 ${Number(r.installed_14d)}`);
  }
  await sequelize.close();
})().catch(async (e) => { console.error('[app-nudge] 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
