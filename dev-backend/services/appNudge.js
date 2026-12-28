// 앱 설치 권유 카드 — 쉼·중단 판정과 기록 (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md §A·F · Fable 설계).
//   표 app_nudge_states(사람 × 카드 한 줄). 판정은 서버 한 곳 — 기기(브라우저 ↔ 데스크탑 앱)끼리 같은 상태를 본다.
//
//   × («나중에») 1번째 → 14일 쉼 · 2번째 → 30일 쉼 · 3번째 → 그 카드 영구 중단
//   주 버튼 → 7일 쉼(설치되면 설치 술어가 카드를 지운다)
//   «보임» 은 하루(서울 날짜) 한 번만 센다 · 서로 다른 3일 보였는데 아무것도 안 함 → × 한 번으로 처리
//   하루 한 카드: 다른 카드(desktop ↔ phone)가 최근 20시간 안에 보였으면 오늘은 못 띄운다
//   mobile_web 은 세기만 한다(그 배너의 닫기 규칙은 화면 localStorage 그대로).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { installedApps } = require('./installedApps');

// mac_remove·mac_cleanup — 맥 앱 갈아타기(2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md B·D). 권유가 아니라 «알림 두 번» 막기라
//   하루 한 카드(20시간 간격)를 서로 걸지 않는다. stop = «다시 안 봄»(맥 카드의 ×).
const CARDS = ['desktop', 'phone', 'mobile_web', 'mac_remove', 'mac_cleanup'];
const EVENTS = ['shown', 'click', 'later', 'stop'];
const VARIANTS = ['app', 'pwa', 'switch', 'qr', 'store', 'native', 'homescreen', 'remove', 'cleanup'];
const SURFACES = ['web', 'pwa', 'desktop', 'mobile_web', 'tablet'];
const ROLE_GROUPS = ['staff', 'client'];
const LATER_DAYS = [14, 30];        // 1·2번째 × — 3번째는 중단
const CLICK_DAYS = 7;
const IGNORE_LIMIT = 3;
const OTHER_CARD_GAP_MS = 20 * 60 * 60 * 1000;
const RECENT_DAYS = 60;             // 카드 판정의 «설치됨» — 앱을 지운 사람이 1년 «설치됨» 으로 남지 않게
const DAY_MS = 24 * 60 * 60 * 1000;

const seoulDay = (d) => new Date(new Date(d).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const pick = (v, list) => (list.includes(v) ? v : null);

async function rowsOf(userId) {
  const rows = await sequelize.query(
    'SELECT * FROM app_nudge_states WHERE user_id = :uid',
    { replacements: { uid: userId }, type: QueryTypes.SELECT });
  const m = {};
  for (const r of rows) m[r.card] = r;
  return m;
}

/** 이 카드를 지금 띄울 수 있나(설치 여부 빼고). */
function cardOpen(row, other, now) {
  if (row) {
    if (row.stopped_at) return false;
    if (row.snooze_until && new Date(row.snooze_until).getTime() > now) return false;
  }
  if (other && other.last_shown_at && now - new Date(other.last_shown_at).getTime() < OTHER_CARD_GAP_MS) return false;
  return true;
}

/**
 * @returns {Promise<{installed:{desktop:boolean,desktop_mac:boolean,phone:boolean,phone_ios:boolean,phone_android:boolean}, can_show:{desktop:boolean,phone:boolean,remove:boolean,cleanup:boolean}}>}
 */
async function nudgeState(userId, nowDate = new Date()) {
  const now = nowDate.getTime();
  const [inst, rows] = await Promise.all([installedApps(userId, { recentDays: RECENT_DAYS }), rowsOf(userId)]);
  return {
    installed: { desktop: inst.desktop, desktop_mac: inst.desktop_mac, phone: inst.phone, phone_ios: inst.phone_ios, phone_android: inst.phone_android },
    can_show: {
      desktop: !inst.desktop && cardOpen(rows.desktop, rows.phone, now),
      phone: !inst.phone && cardOpen(rows.phone, rows.desktop, now),
      // 맥 앱을 쓰는 계정이 브라우저·PWA 로 왔을 때 «이 웹앱 지워도 됩니다» — 기기 조건(맥·PWA/구독)은 화면이 본다
      remove: inst.desktop_mac && cardOpen(rows.mac_remove, null, now),
      // 맥 앱 첫 실행 한 번(계정당) — 앱 안·맥 UA 조건은 화면이 본다
      cleanup: cardOpen(rows.mac_cleanup, null, now),
    },
  };
}

function laterPatch(row, now) {
  const n = Number(row.later_count || 0) + 1;
  const patch = { later_count: n, ignore_streak: 0 };
  if (n > LATER_DAYS.length) patch.stopped_at = new Date(now);
  else patch.snooze_until = new Date(now + LATER_DAYS[n - 1] * DAY_MS);
  return patch;
}

/**
 * 카드 사건 한 건. 잘못된 값은 조용히 버린다(신호일 뿐).
 * @returns {Promise<boolean>} 기록했나
 */
async function recordEvent(userId, body, nowDate = new Date()) {
  const uid = Number(userId);
  const card = pick(body && body.card, CARDS);
  const event = pick(body && body.event, EVENTS);
  if (!uid || !card || !event) return false;
  const now = nowDate.getTime();
  const meta = {
    variant: pick(body.variant, VARIANTS),
    surface: pick(body.surface, SURFACES),
    role_group: pick(body.role_group, ROLE_GROUPS),
  };
  return sequelize.transaction(async (t) => {
    await sequelize.query(
      'INSERT IGNORE INTO app_nudge_states (user_id, card) VALUES (:uid, :card)',
      { replacements: { uid, card }, transaction: t });
    const [row] = await sequelize.query(
      'SELECT * FROM app_nudge_states WHERE user_id = :uid AND card = :card FOR UPDATE',
      { replacements: { uid, card }, type: QueryTypes.SELECT, transaction: t });
    const patch = {};
    for (const k of Object.keys(meta)) if (meta[k]) patch[k] = meta[k];
    if (event === 'shown') {
      const newDay = !row.last_shown_at || seoulDay(row.last_shown_at) !== seoulDay(now);
      if (!row.first_shown_at) patch.first_shown_at = new Date(now);
      patch.last_shown_at = new Date(now);
      if (newDay) {
        patch.shown_days = Number(row.shown_days || 0) + 1;
        const streak = Number(row.ignore_streak || 0) + 1;
        // 앞서 서로 다른 날 보였는데 아무것도 안 했다 → 이번이 그 한계째면 × 한 번(mobile_web 은 세기만)
        if (card === 'mac_cleanup' && streak >= IGNORE_LIMIT) Object.assign(patch, { stopped_at: new Date(now), ignore_streak: streak });
        else if (card !== 'mobile_web' && streak >= IGNORE_LIMIT) Object.assign(patch, laterPatch(row, now));
        else patch.ignore_streak = streak;
      }
    } else if (event === 'click') {
      Object.assign(patch, {
        click_count: Number(row.click_count || 0) + 1, clicked_at: new Date(now), ignore_streak: 0,
      });
      if (card !== 'mobile_web') patch.snooze_until = new Date(now + CLICK_DAYS * DAY_MS);
    } else if (event === 'stop') {
      // «다시 안 봄» — 맥 카드의 × · mac_cleanup 의 [지우는 법]. mobile_web 은 세기만 하는 카드라 받지 않는다.
      if (card !== 'mobile_web') Object.assign(patch, { stopped_at: new Date(now), ignore_streak: 0 });
    } else if (event === 'later') {
      if (card === 'mobile_web') Object.assign(patch, { later_count: Number(row.later_count || 0) + 1, ignore_streak: 0 });
      else Object.assign(patch, laterPatch(row, now));
    }
    const keys = Object.keys(patch);
    if (keys.length) {
      await sequelize.query(
        `UPDATE app_nudge_states SET ${keys.map((k) => `\`${k}\` = :${k}`).join(', ')} WHERE id = :id`,
        { replacements: { ...patch, id: row.id }, transaction: t });
    }
    return true;
  });
}

module.exports = { nudgeState, recordEvent, CARDS, RECENT_DAYS, LATER_DAYS, CLICK_DAYS, IGNORE_LIMIT };
