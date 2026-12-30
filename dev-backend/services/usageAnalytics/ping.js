// 사용 통계 — 접속 신호 한 번을 기록한다 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의 — 접속» · Fable 차단 4·5·6).
//
//   방문 1회 = 같은 사람 × 워크스페이스 × 기기 종류에서 직전 신호와 30분 «넘게» 떨어진 신호가 시작하는 묶음
//   (정확히 30분 00초는 같은 방문). 방문은 시작한 날에 센다 — 자정을 넘겨 이어진 방문은 다음 날 줄이 visits 0 으로 생긴다.
//   날짜 = 워크스페이스 시간대(없으면 Asia/Seoul).
//
// ★ 버리는 신호(서버가 판정 — 화면에 기대지 않는다): 대리 로그인 · is_ai 계정 · 그 워크스페이스의 사람 멤버(owner·admin·member,
//   removed_at 없음)가 아닌 사람(고객·게스트 포함) · 지운 워크스페이스. 메뉴 키는 사전 밖·시행일 전이면 키만 버린다(접속 줄은 생긴다).
// ★ 실패는 삼킨다 — 신호일 뿐이다. 감사 로그 안 씀 · refresh_tokens 안 건드림.
//
// 2차(2026-12-16 · 설계 문서 «2차» · Fable DESIGN-READY):
//   활동 시간 = 직전 «활동 신호»(그 사람×워크스페이스의 모든 기기 MAX(last_at))와의 틈이 300초 이하면 틈 전체를 usage_hourly 에 더한다
//   (넘으면 0 · 잘라 더하지 않음). 기준점이 기기 공통이라 동시 접속은 합집합 — 그래서 한 줄 세우기 키가 uid:biz 다.
//   틈은 시(時) 경계(워크스페이스 시간대)에서 나눠 두 줄에. ACTIVE_TIME_FROM(처리방침 1.7 시행일) 전 날짜에는 쌓지 않는다.
//   idle 신호(창은 보이는데 2분 동안 입력 없음)는 DB 를 건드리지 않는다 — 접속 상태(online.js)만.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { localDate, localHourParts, addDays, safeTz } = require('./tz');
const online = require('./online');
const { platformOf, groupOf, visitPeers } = require('./devices');
const { isUsageMenu, MENU_TRACKING_FROM, ACTIVE_TIME_FROM } = require('../../config/usageMenus');

const VISIT_GAP_MS = 30 * 60 * 1000;
const ACTIVE_GAP_MS = 300 * 1000;
const HOUR_MS = 3600 * 1000;
const MEMBER_CACHE_MS = 5 * 60 * 1000;
const HUMAN_ROLES = ['owner', 'admin', 'member'];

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

/** [fromMs, toMs) 를 시간대의 시 경계에서 나눈다 → [{ date, hour, seconds }] */
function splitByHour(fromMs, toMs, tz) {
  const out = [];
  let cur = fromMs;
  while (cur < toMs) {
    const lp = localHourParts(new Date(cur), tz);
    const end = Math.min(toMs, cur + (HOUR_MS - lp.intoHourMs));
    const sec = Math.round((end - cur) / 1000);
    const last = out[out.length - 1];
    if (last && last.date === lp.date && last.hour === lp.hour) last.seconds += sec;
    else if (sec > 0) out.push({ date: lp.date, hour: lp.hour, seconds: sec });
    cur = end;
  }
  return out;
}

/**
 * @param {{ userId:number, businessId:number, clientKind?:string, device?:string|null, menu?:string|null, idle?:boolean, impersonator?:any, now?:Date }} p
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
  const platform = platformOf(p.clientKind, p.device);
  const day = localDate(now, info.tz);

  const nowMs = now.getTime();
  const menuOk = !!(p.menu && isUsageMenu(p.menu) && day >= MENU_TRACKING_FROM);

  // idle — 창은 보이는데 입력 없음: DB 안 씀(방문·last_at·적립 기준점이 밀리지 않게 · Fable 차단 2)
  if (p.idle) {
    online.touch({ userId, businessId, platform, menu: null, active: false, nowMs });
    return { recorded: false, reason: 'idle', idle: true };
  }

  return serial(`${userId}:${businessId}`, async () => {
    const prev = await sequelize.query(
      `SELECT MAX(last_at) any_last, MAX(CASE WHEN platform IN (:peers) THEN last_at END) pf_last FROM usage_daily
        WHERE user_id = :uid AND business_id = :biz AND usage_date >= :since AND usage_date <= :day AND last_at <= :now`,
      { replacements: { uid: userId, biz: businessId, peers: visitPeers(platform), since: addDays(day, -1), day, now }, type: QueryTypes.SELECT });
    const pfLast = prev[0] && prev[0].pf_last ? new Date(prev[0].pf_last) : null;
    const anyLast = prev[0] && prev[0].any_last ? new Date(prev[0].any_last) : null;
    const newVisit = !pfLast || nowMs - pfLast.getTime() > VISIT_GAP_MS;
    await sequelize.query(
      `INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at)
       VALUES (:day, :biz, :uid, :pf, :inc, :now, :now)
       ON DUPLICATE KEY UPDATE visits = visits + VALUES(visits), last_at = GREATEST(last_at, VALUES(last_at)), first_at = LEAST(first_at, VALUES(first_at))`,
      { replacements: { day, biz: businessId, uid: userId, pf: platform, inc: newVisit ? 1 : 0, now } });

    // 활동 시간 — 기기 공통 기준점 · 300초 이하 틈만 · 시 경계에서 나눔 · 시행일 전 날짜 버림
    let activeSeconds = 0;
    const gap = anyLast ? nowMs - anyLast.getTime() : Infinity;
    if (gap > 0 && gap <= ACTIVE_GAP_MS) {
      for (const piece of splitByHour(anyLast.getTime(), nowMs, info.tz)) {
        if (piece.date < ACTIVE_TIME_FROM) continue;
        await sequelize.query(
          `INSERT INTO usage_hourly (usage_date, business_id, user_id, hour, active_seconds) VALUES (:d, :biz, :uid, :h, :s)
           ON DUPLICATE KEY UPDATE active_seconds = LEAST(3600, active_seconds + VALUES(active_seconds))`,
          { replacements: { d: piece.date, biz: businessId, uid: userId, h: piece.hour, s: piece.seconds } });
        activeSeconds += piece.seconds;
      }
    }

    if (menuOk) {
      // 기기 몫은 두 칸(모바일·PC)만 — 구분 안 된 신호는 opens 에만 든다(opens_mobile + opens_pc ≤ opens)
      const g = groupOf(platform);
      await sequelize.query(
        `INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens, opens_mobile, opens_pc) VALUES (:day, :biz, :uid, :menu, 1, :m, :p)
         ON DUPLICATE KEY UPDATE opens = opens + 1, opens_mobile = opens_mobile + VALUES(opens_mobile), opens_pc = opens_pc + VALUES(opens_pc)`,
        { replacements: { day, biz: businessId, uid: userId, menu: p.menu, m: g === 'mobile' ? 1 : 0, p: g === 'pc' ? 1 : 0 } });
    }
    online.touch({ userId, businessId, platform, menu: menuOk ? p.menu : null, active: true, nowMs });
    return { recorded: true, usage_date: day, new_visit: newVisit, menu_recorded: menuOk, active_seconds: activeSeconds };
  });
}

function _clearCache() { memberCache.clear(); }

module.exports = { recordPing, platformOf, splitByHour, VISIT_GAP_MS, ACTIVE_GAP_MS, _clearCache };
