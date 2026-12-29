// 사용 통계 — 보관·삭제 (Fable 차단 7)
//   ① 계정 삭제(익명화) → 그 사람의 usage_daily·usage_menu_daily·usage_hourly·ai_work_daily 줄 · 사람 단위 표지(user_id = 그 사람)
//   ② 워크스페이스 영구 정리 → 그 워크스페이스의 네 표 줄. 단 워크스페이스 단위 표지(user_id 0, 사람 정보 없음)는 businesses 행이
//      남아 있는 동안 둔다(지운 워크스페이스가 흐름 통계 분모에서 사라지면 전환율이 부풀려진다).
//   ③ 사람 단위 방문·메뉴 줄은 13개월(전년 같은 달 비교까지) — 매일 정리.
//   ai_work_daily 는 사람 단위 줄이 있지만 건수뿐이라 ① ② 에서만 지운다(처리방침 «이용 통계 13개월» 에 맞춰 같이 13개월 정리).
// cronalive-exempt: 날짜 기준 보관기간 정리(13개월) — 지운 워크스페이스의 행도 지워야 한다.
const { sequelize } = require('../../config/database');
const online = require('./online');

const KEEP_MONTHS = 13;

async function deleteUserUsage(userId, transaction) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) return;
  const o = { replacements: { uid }, transaction };
  online.forget(uid, null); // 지금 접속중 메모리에서도 뺀다
  await sequelize.query('DELETE FROM usage_daily WHERE user_id = :uid', o);
  await sequelize.query('DELETE FROM usage_menu_daily WHERE user_id = :uid', o);
  await sequelize.query('DELETE FROM usage_hourly WHERE user_id = :uid', o);
  await sequelize.query('DELETE FROM ai_work_daily WHERE user_id = :uid', o);
  await sequelize.query('DELETE FROM adoption_milestones WHERE user_id = :uid', o);
  await sequelize.query('DELETE FROM onboarding_events WHERE user_id = :uid', o);
}

async function deleteWorkspaceUsage(businessId, transaction) {
  const biz = Number(businessId);
  if (!Number.isInteger(biz) || biz <= 0) return;
  const o = { replacements: { biz }, transaction };
  online.forget(null, biz);
  await sequelize.query('DELETE FROM usage_daily WHERE business_id = :biz', o);
  await sequelize.query('DELETE FROM usage_menu_daily WHERE business_id = :biz', o);
  await sequelize.query('DELETE FROM usage_hourly WHERE business_id = :biz', o);
  await sequelize.query('DELETE FROM ai_work_daily WHERE business_id = :biz', o);
  await sequelize.query('DELETE FROM menu_work_daily WHERE business_id = :biz', o); // 4차 — 사람 칸이 없어 탈퇴 연결은 없다
  await sequelize.query('DELETE FROM adoption_milestones WHERE business_id = :biz AND user_id <> 0', o);
  await sequelize.query('DELETE FROM onboarding_events WHERE business_id = :biz', o);
}

async function pruneUsage(now = new Date()) {
  const cut = new Date(now);
  cut.setUTCMonth(cut.getUTCMonth() - KEEP_MONTHS);
  const d = cut.toISOString().slice(0, 10);
  const out = {};
  for (const t of ['usage_daily', 'usage_menu_daily', 'usage_hourly', 'ai_work_daily', 'menu_work_daily']) {
    const [res] = await sequelize.query(`DELETE FROM ${t} WHERE usage_date < :d`, { replacements: { d } });
    out[t] = Number((res && res.affectedRows) || 0);
  }
  // 첫날 기록은 1년(docs/FIRST_DAY_DESIGN.md §8)
  const evCut = new Date(now.getTime() - require('../onboardingEvents').KEEP_DAYS * 24 * 60 * 60 * 1000);
  const [ev] = await sequelize.query('DELETE FROM onboarding_events WHERE created_at < :c', { replacements: { c: evCut } });
  out.onboarding_events = Number((ev && ev.affectedRows) || 0);
  return out;
}

module.exports = { deleteUserUsage, deleteWorkspaceUsage, pruneUsage, KEEP_MONTHS };
