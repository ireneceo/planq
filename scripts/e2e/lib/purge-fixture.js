// scripts/e2e/lib/purge-fixture.js — 카나리가 만든 계정과 그 계정이 대표인 워크스페이스를 끝까지 지운다 (2026-12-29)
//   왜: Business.destroy 만 부르면 business_plan_history 같은 RESTRICT 표가 막아 계정·워크스페이스가 조용히 쌓였다(Fable 지적).
//   ★ 시험 주소가 아닌 계정이 하나라도 섞이면 아무것도 지우지 않고 멈춘다. 개발 DB 에서만 돈다.
//   ★ 못 지웠으면 throw — 부르는 카나리가 빨강으로 낸다(경고만 찍고 초록이던 것이 문제였다).
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const TEST_EMAIL = /^[a-z]+-[a-zA-Z0-9]+-\d{13}@(test\.planq\.kr|[a-z]+\.example)$/;

async function purgeFixture(userIds) {
  const ids = [...new Set((userIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return { users: 0, businesses: 0 };
  if (process.env.NODE_ENV === 'production' || !/dev/.test(String(sequelize.config.database))) throw new Error('개발 DB 가 아니다 — 지우지 않음');
  const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];
  const users = await q('SELECT id, email FROM users WHERE id IN (:ids)', { ids });
  const odd = users.filter((u) => !TEST_EMAIL.test(u.email));
  if (odd.length) throw new Error(`시험 주소가 아닌 계정이 섞였다: ${odd.map((u) => u.id).join()}`);
  const biz = await q('SELECT id FROM businesses WHERE owner_id IN (:ids)', { ids });
  const fks = await q(`SELECT k.TABLE_NAME t, k.COLUMN_NAME c, k.REFERENCED_TABLE_NAME p FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.TABLE_NAME = k.TABLE_NAME
    WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_COLUMN_NAME = 'id' AND r.DELETE_RULE IN ('RESTRICT','NO ACTION')`);
  const kidsOf = (p) => [...new Map(fks.filter((f) => f.p === p).map((f) => [`${f.t}.${f.c}`, f])).values()];
  // 막는 자식부터 줄기를 따라 내려가 지운다(대화 → 메시지 …). 시작은 늘 시험 워크스페이스의 행이다.
  const del = async (t, c, vals, path = []) => {
    if (!vals.length) return;
    const kids = kidsOf(t);
    if (kids.length && !path.includes(t)) {
      const rows = await q(`SELECT id FROM \`${t}\` WHERE \`${c}\` IN (:vals)`, { vals });
      for (const k of kids) if (k.t !== t) await del(k.t, k.c, rows.map((r) => r.id), [...path, t]);
    }
    await q(`DELETE FROM \`${t}\` WHERE \`${c}\` IN (:vals)`, { vals });
  };
  await q('UPDATE users SET active_business_id = NULL WHERE id IN (:ids)', { ids });
  for (const { id } of biz) {
    // 감사 행은 먼저 — SET NULL 이라 남으면 health-check [retention] 고아가 된다
    await q('DELETE FROM audit_logs WHERE business_id = :id', { id });
    // 참여 기록은 대화와 FK 가 없다 — 대화가 있을 때 먼저 지워야 남지 않는다
    await q('DELETE p FROM conversation_participants p JOIN conversations c ON c.id = p.conversation_id WHERE c.business_id = :id', { id });
    await del('businesses', 'id', [id]);
    await q('DELETE FROM users WHERE email = :e AND is_ai = 1', { e: `cue+${id}@system.planq.kr` });
  }
  const inq = await q("SELECT id FROM contact_inquiries WHERE from_user_id IN (:ids) AND source LIKE 'stuck:%'", { ids });
  for (const { id } of inq) {
    await q('DELETE FROM notifications WHERE link = :l', { l: `/admin/inquiries?inquiry=${id}` });
    await q('DELETE FROM contact_inquiries WHERE id = :id', { id });
  }
  await q('DELETE FROM refresh_tokens WHERE user_id IN (:ids)', { ids });
  await q('DELETE FROM users WHERE id IN (:ids)', { ids });
  return { users: users.length, businesses: biz.length };
}

/** 지우고 남은 수를 세어 러너 결과 한 줄로 — 하나라도 남거나 오류면 빨강. pre = 먼저 난 청소 오류 */
async function purgeResult(name, made, pre = '') {
  let err = pre;
  const users = made.users || [];
  const note = (e) => { err = [err, e.message].filter(Boolean).join(' · '); };
  await purgeFixture(users).catch(note);
  const left = async (sql, v) => Number((await sequelize.query(sql, { replacements: [v] }))[0][0].n);
  let nu = '?'; let nb = '?';   // 세지 못했으면 0 이라고 쓰지 않는다
  try {
    nu = users.length ? await left('SELECT COUNT(*) n FROM users WHERE id IN (?)', users) : 0;
    nb = made.biz ? await left('SELECT COUNT(*) n FROM businesses WHERE id = ?', made.biz) : 0;
  } catch (e) { note(e); }
  return { name, fail: nu || nb || err ? 1 : 0, details: [`남은 계정 ${nu} · 워크스페이스 ${nb}${err ? ` · ${err}` : ''}`] };
}
/** 늘 막는 행 하나(주간 보고) — 청소가 막는 표까지 지우는지를 매번 잰다. 옛 주라 cron 행과 겹치지 않는다 */
const seedBlocker = (businessId) => require('/opt/planq/dev-backend/models').BusinessWeeklyReport.create({
  business_id: businessId, week_start: '2020-01-06', week_end: '2020-01-12', finalized_at: new Date(), finalized_by: 'auto', snapshot_data: {},
});
module.exports = { purgeFixture, purgeResult, seedBlocker };
