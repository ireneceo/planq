// 사용 통계 — 접속 신호 한 번을 기록한다 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의 — 접속» · Fable 차단 4·5·6).
//
//   방문 1회 = 같은 사람 × 워크스페이스 × 기기 종류에서 직전 신호와 30분 «넘게» 떨어진 신호가 시작하는 묶음
//   (정확히 30분 00초는 같은 방문). 방문은 시작한 날에 센다 — 자정을 넘겨 이어진 방문은 다음 날 줄이 visits 0 으로 생긴다.
//   날짜 = 워크스페이스 시간대(없으면 Asia/Seoul).
//
// ★ 버리는 신호(서버가 판정 — 화면에 기대지 않는다): 대리 로그인 · is_ai 계정 · 그 워크스페이스의 사람 멤버(owner·admin·member,
//   removed_at 없음)가 아닌 사람(고객·게스트 포함) · 지운 워크스페이스. 메뉴 키는 사전 밖·시행일 전이면 키만 버린다(접속 줄은 생긴다).
// ★ 실패는 삼킨다 — 신호일 뿐이다. 감사 로그 안 씀 · refresh_tokens 안 건드림.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { localDate, addDays, safeTz } = require('./tz');
const { isUsageMenu, MENU_TRACKING_FROM } = require('../../config/usageMenus');

const VISIT_GAP_MS = 30 * 60 * 1000;
const MEMBER_CACHE_MS = 5 * 60 * 1000;
const HUMAN_ROLES = ['owner', 'admin', 'member'];
const PLATFORM_BY_KIND = { web: 'web', pwa: 'app', ios: 'app', android: 'app', desktop: 'desktop' };

const memberCache = new Map(); // `${uid}:${biz}` → { ok, tz, until }

async function memberInfo(userId, businessId, nowMs) {
  const key = `${userId}:${businessId}`;
  const hit = memberCache.get(key);
  if (hit && hit.until > nowMs) return hit;
  const rows = await sequelize.query(
    `SELECT b.timezone tz FROM business_members bm
       JOIN businesses b ON b.id = bm.business_id AND b.deleted_at IS NULL
       JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
      WHERE bm.business_id = :biz AND bm.user_id = :uid AND bm.removed_at IS NULL AND bm.role IN (:roles)
      LIMIT 1`,
    { replacements: { biz: businessId, uid: userId, roles: HUMAN_ROLES }, type: QueryTypes.SELECT });
  const info = { ok: rows.length > 0, tz: safeTz(rows[0] && rows[0].tz), until: nowMs + MEMBER_CACHE_MS };
  if (memberCache.size > 5000) memberCache.clear();
  memberCache.set(key, info);
  return info;
}

// 같은 (사람·워크스페이스·기기) 신호가 동시에 둘 오면 둘 다 «첫 신호» 로 보고 방문 2가 된다 — 한 줄로 세운다(프로세스 하나 · fork).
const chains = new Map();
function serial(key, fn) {
  const prev = chains.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  chains.set(key, next);
  next.finally(() => { if (chains.get(key) === next) chains.delete(key); }).catch(() => {});
  return next;
}

function platformOf(kind) {
  return PLATFORM_BY_KIND[String(kind || '').toLowerCase()] || 'web';
}

/**
 * @param {{ userId:number, businessId:number, clientKind?:string, menu?:string|null, impersonator?:any, now?:Date }} p
 * @returns {Promise<{recorded:boolean, reason?:string, usage_date?:string, new_visit?:boolean, menu_recorded?:boolean}>}
 */
async function recordPing(p) {
  const now = p.now instanceof Date ? p.now : new Date();
  const userId = Number(p.userId);
  const businessId = Number(p.businessId);
  if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(businessId) || businessId <= 0) return { recorded: false, reason: 'bad_input' };
  if (p.impersonator) return { recorded: false, reason: 'impersonation' };
  const info = await memberInfo(userId, businessId, now.getTime());
  if (!info.ok) return { recorded: false, reason: 'not_member' };
  const platform = platformOf(p.clientKind);
  const day = localDate(now, info.tz);

  return serial(`${userId}:${businessId}:${platform}`, async () => {
    const prev = await sequelize.query(
      `SELECT MAX(last_at) last_at FROM usage_daily
        WHERE user_id = :uid AND business_id = :biz AND platform = :pf AND usage_date >= :since AND usage_date <= :day AND last_at <= :now`,
      { replacements: { uid: userId, biz: businessId, pf: platform, since: addDays(day, -1), day, now }, type: QueryTypes.SELECT });
    const last = prev[0] && prev[0].last_at ? new Date(prev[0].last_at) : null;
    const newVisit = !last || now.getTime() - last.getTime() > VISIT_GAP_MS;
    await sequelize.query(
      `INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at)
       VALUES (:day, :biz, :uid, :pf, :inc, :now, :now)
       ON DUPLICATE KEY UPDATE visits = visits + VALUES(visits), last_at = GREATEST(last_at, VALUES(last_at)), first_at = LEAST(first_at, VALUES(first_at))`,
      { replacements: { day, biz: businessId, uid: userId, pf: platform, inc: newVisit ? 1 : 0, now } });

    let menuRecorded = false;
    if (p.menu && isUsageMenu(p.menu) && day >= MENU_TRACKING_FROM) {
      await sequelize.query(
        `INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens) VALUES (:day, :biz, :uid, :menu, 1)
         ON DUPLICATE KEY UPDATE opens = opens + 1`,
        { replacements: { day, biz: businessId, uid: userId, menu: p.menu } });
      menuRecorded = true;
    }
    return { recorded: true, usage_date: day, new_visit: newVisit, menu_recorded: menuRecorded };
  });
}

function _clearCache() { memberCache.clear(); }

module.exports = { recordPing, platformOf, VISIT_GAP_MS, _clearCache };
