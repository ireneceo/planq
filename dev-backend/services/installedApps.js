// «이 사람이 어떤 앱을 쓰고 있나» — 단일 술어 (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md §D · Fable 설계).
//   온보딩 «앱 설치» 칸과 설치 권유 카드(/api/app-nudge)가 같이 쓴다. 따로 세면 둘이 갈라진다.
//
//   살아 있는 세션 = refresh_tokens.revoked_at IS NULL ∧ expires_at > now
//                    (+ recentDays 면 COALESCE(last_used_at, created_at) ≥ now − N일)
//   desktop = 살아 있는 세션 client_kind 'desktop'  — ★ PWA 는 데스크탑 앱으로 치지 않는다
//   phone   = 살아 있는 세션 client_kind ios|android ∨ push_subscriptions kind apns|fcm (expired_at NULL, 같은 recentDays)
//   phone_ios·phone_android = phone 을 OS 로 가른 것 — 폰 브라우저의 «앱으로 보기» 띠가 «이 기기 OS 의 앱을 쓰는 계정인가» 를 본다
//                 (아이폰 앱을 쓰는 사람이 안드로이드 태블릿으로 올 수 있다 · 2026-12-28)
//   desktop_mac = desktop 중 user_agent 에 'Macintosh'(맥 앱) — 2026-12-21 맥 앱 갈아타기(docs/MAC_APP_SWITCH_DESIGN.md B5).
//                 «이 계정이 맥 앱을 쓴다» 일 뿐 «이 맥» 은 모른다 — 카드는 이 기기의 PWA·구독 여부와 AND 로 쓴다.
//   pwa     = 살아 있는 세션 client_kind 'pwa' — 기기 종류를 못 가르므로 카드 판정에는 쓰지 않는다(화면이 이 기기 PWA 를 본다)
//
//   ★ 데스크탑 토큰은 365일이라 앱을 지운 사람이 1년간 «설치됨» 으로 남는다 — 카드는 recentDays 60 으로 부른다.
//     온보딩은 recentDays 없이(옛 결과와 같게 — 완료가 뒤로 가지 않게).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * @param {number} userId
 * @param {{ recentDays?: number }} [opts]
 * @returns {Promise<{ desktop: boolean, desktop_mac: boolean, phone: boolean, phone_ios: boolean, phone_android: boolean, pwa: boolean }>}
 */
async function installedApps(userId, opts = {}) {
  const uid = Number(userId);
  if (!uid) return { desktop: false, desktop_mac: false, phone: false, phone_ios: false, phone_android: false, pwa: false };
  const days = Number(opts.recentDays) > 0 ? Math.floor(Number(opts.recentDays)) : 0;
  const recentTok = days ? 'AND COALESCE(last_used_at, created_at) >= NOW() - INTERVAL :days DAY' : '';
  const recentSub = days ? 'AND COALESCE(last_used_at, created_at) >= NOW() - INTERVAL :days DAY' : '';
  const [kinds, subs] = await Promise.all([
    sequelize.query(
      `SELECT client_kind, MAX(client_kind = 'desktop' AND user_agent LIKE '%Macintosh%') AS mac
         FROM refresh_tokens
        WHERE user_id = :uid AND revoked_at IS NULL AND expires_at > NOW()
          AND client_kind IN ('desktop','ios','android','pwa') ${recentTok}
        GROUP BY client_kind`,
      { replacements: { uid, days }, type: QueryTypes.SELECT }),
    sequelize.query(
      `SELECT DISTINCT kind FROM push_subscriptions
        WHERE user_id = :uid AND expired_at IS NULL AND kind IN ('apns','fcm') ${recentSub}`,
      { replacements: { uid, days }, type: QueryTypes.SELECT }),
  ]);
  const set = new Set(kinds.map((r) => r.client_kind));
  const sub = new Set(subs.map((r) => r.kind));
  const ios = set.has('ios') || sub.has('apns');
  const android = set.has('android') || sub.has('fcm');
  return {
    desktop: set.has('desktop'),
    desktop_mac: kinds.some((r) => r.client_kind === 'desktop' && Number(r.mac) === 1),
    phone: ios || android,
    phone_ios: ios,
    phone_android: android,
    pwa: set.has('pwa'),
  };
}

module.exports = { installedApps };
