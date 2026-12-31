// 권유 카드 닫기 — 계정 단위 기록 (2026-12-17 · docs/NOTICE_FATIGUE_DESIGN.md §2.4 · Fable 설계 · Irene «권고대로»).
//   표 user_dismissals(사람 × 워크스페이스 × 카드). 판정 규칙(같은 권유는 14일 뒤 한 번 더, 두 번 닫으면 끝)은
//   카드마다 다를 수 있어 화면이 dismiss_count·last_dismissed_at 으로 정한다(hooks/useAccountDismiss 한 곳).
//   ★ 본인 행만 — user_id 는 늘 토큰의 본인. business_id 는 그 워크스페이스 멤버일 때만(아니면 거절).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

// 카드 이름은 여기 한 곳 — 모르는 이름은 거절한다(아무 문자열이나 행을 만들지 않게).
const KEYS = ['signup_survey', 'onboarding_call', 'support_app_qr', 'ios_widget_guide', 'arrival_bg_notice', 'trial_band'];

async function isMember(userId, businessId) {
  const rows = await sequelize.query(
    'SELECT 1 FROM business_members WHERE user_id = :uid AND business_id = :bid AND removed_at IS NULL LIMIT 1',
    { replacements: { uid: userId, bid: businessId }, type: QueryTypes.SELECT });
  return rows.length > 0;
}

async function list(userId, businessId) {
  const rows = await sequelize.query(
    'SELECT dkey, dismiss_count, last_dismissed_at FROM user_dismissals WHERE user_id = :uid AND business_id = :bid',
    { replacements: { uid: userId, bid: businessId }, type: QueryTypes.SELECT });
  const out = {};
  for (const r of rows) {
    if (!KEYS.includes(r.dkey) || !r.dismiss_count) continue;
    out[r.dkey] = { count: Number(r.dismiss_count), last_at: r.last_dismissed_at };
  }
  return out;
}

async function record(userId, businessId, key) {
  await sequelize.query(
    `INSERT INTO user_dismissals (user_id, business_id, dkey, dismiss_count, last_dismissed_at)
     VALUES (:uid, :bid, :k, 1, NOW())
     ON DUPLICATE KEY UPDATE dismiss_count = dismiss_count + 1, last_dismissed_at = NOW()`,
    { replacements: { uid: userId, bid: businessId, k: key } });
}

// «다시 펼치기» 처럼 사람이 되돌린 것 — 행을 지운다(횟수도 처음부터).
async function clear(userId, businessId, key) {
  await sequelize.query(
    'DELETE FROM user_dismissals WHERE user_id = :uid AND business_id = :bid AND dkey = :k',
    { replacements: { uid: userId, bid: businessId, k: key } });
}

module.exports = { KEYS, isMember, list, record, clear };
