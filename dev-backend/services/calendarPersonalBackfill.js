// services/calendarPersonalBackfill.js — **개인 구글 캘린더로 밀린 내 일정 올려보내기 · 실패 재시도**.
//
// 왜 (2026-12-15 · 운영 읽기 · Fable 원인·설계 판정 DESIGN-READY · docs/CALENDAR_DEFAULT_DEST_DESIGN.md 2단계)
//   운영 최근 30일 «구글 어디에도 없는» 일정 5건 — 4건은 개인 구글을 연결하기 **전에** 만든 일정이었고
//   (reconcile 은 저장할 때만 돈다), 1건은 연결이 있는데 저장 때 push 가 실패한 뒤 다시 시도하는 장치가 없었다.
//   본인이 만든 · 본인이 켠 체크(gcal_sync_personal) · 본인이 연결한 캘린더로 보내는 것 = 연동 계약의 이행.
//   (옛 calendarWorkspaceBackfill 의 «개인은 손대지 않는다 · 비대칭은 의도» 를 이 파일이 뒤집는다.)
//
// 안전장치
//   ① 묘비(`gcal_personal_removed_at`) — 구글에서 본인이 지운 일정은 되살리지 않는다(resolveTargets 도 같이 본다)
//   ② 미래 + 최근 30일 · 만든 지 2분 지난 것(진행 중 저장과 겹치지 않게) · 상한(연결 100 / 청소 사람당 10)
//   ③ push 규칙은 `calendarSync.reconcile` 한 벌 — 목적지·권한·#126(L1/L2 팀 금지)은 거기서만 판정한다.
//      actor 를 넘기지 않는다(created_by 본인 연결만 — 남의 개인 캘린더에 쓰는 일 0)
//   ④ 건별 실패는 삼키고 계속 · 같은 사람을 두 길이 동시에 돌리지 않는다(inFlight) · PM2 1개 전제
//   ⑤ 감사 1건(사람 × 워크스페이스, 올렸거나 실패했을 때만) · 신호는 `user:<id>` 방에만(건수만)
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const {
  CalendarEvent, CalendarEventGcalLink, ExternalConnection, BusinessMember,
} = require('../models');
const calendarSync = require('./calendarSync');
const personalCalendar = require('./personalCalendar');
const { aliveBusinessIds } = require('./workspaceAlive');
const { createAuditLog } = require('./auditService');

const LOOKBACK_DAYS = 30;
const SETTLE_MS = 2 * 60 * 1000;
const CONNECT_LIMIT = 100;
const SWEEP_TOTAL = 20;
const SWEEP_PER_USER = 10;
const RETRY_MAX = 3;
const RETRY_REST_MS = 6 * 60 * 60 * 1000;

const inFlight = new Set();
// 청소 재시도 기록 — 같은 일정 프로세스당 최대 3회 · 실패 뒤 6시간 쉼(영구 400 무한 반복 차단). eventId → {tries, nextAt}
const retryState = new Map();

/** 후보 — 내가 만든 · 개인 체크 켬 · 묘비 없음 · 개인 링크 0 · 기간 안 · 반복 회차·예약 아님 · 살아 있는 워크스페이스 · 활성 멤버. */
async function eligibleEvents(userId, limit) {
  const now = Date.now();
  const members = await BusinessMember.findAll({
    where: { user_id: userId, removed_at: null }, attributes: ['business_id'], raw: true,
  });
  const alive = await aliveBusinessIds(members.map((m) => m.business_id));
  const bizIds = [...alive];
  if (!bizIds.length) return { rows: [], total: 0 };
  const where = {
    created_by: userId,
    business_id: { [Op.in]: bizIds },
    gcal_sync_personal: true,
    gcal_personal_removed_at: null,
    // gcal-sync-audit.sql ③④ 와 같은 술어 — 반복 회차는 마스터와 같은 구글 일정 · 예약은 booking 전이가 맡는다.
    recurrence_parent_id: null,
    booking_status: null,
    start_at: { [Op.gte]: new Date(now - LOOKBACK_DAYS * 86400000) },
    created_at: { [Op.lt]: new Date(now - SETTLE_MS) },
    [Op.and]: [sequelize.literal("NOT EXISTS (SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = `CalendarEvent`.`id` AND l.target = 'personal')")],
  };
  const total = await CalendarEvent.count({ where });
  const rows = total ? await CalendarEvent.findAll({ where, order: [['start_at', 'ASC'], ['id', 'ASC']], limit }) : [];
  return { rows, total };
}

/**
 * 한 사람의 밀린 일정을 개인 구글로 올린다.
 * @param {number} userId
 * @param {{limit?:number, trigger?:'connect'|'sync_on'|'sweep', io?:object, useRetryState?:boolean}} opts
 * @returns {Promise<{eligible:number, pushed:number, failed:number, remaining:number, skipped:string|null}>}
 */
async function backfillPersonal(userId, { limit = CONNECT_LIMIT, trigger = 'connect', io = null, useRetryState = false } = {}) {
  const out = { eligible: 0, pushed: 0, failed: 0, remaining: 0, skipped: null };
  if (!userId) { out.skipped = 'no_user'; return out; }
  if (inFlight.has(userId)) { out.skipped = 'already_running'; return out; }
  inFlight.add(userId);
  try {
    const { rows, total } = await eligibleEvents(userId, limit * (useRetryState ? 3 : 1));
    out.eligible = total;
    const perBiz = new Map();
    const now = Date.now();
    let tried = 0;
    for (const ev of rows) {
      if (tried >= limit) break;
      if (useRetryState) {
        const st = retryState.get(ev.id);
        if (st && (st.tries >= RETRY_MAX || st.nextAt > now)) continue;
      }
      // ★ 막 올리기 직전에 다시 읽는다 — 연결 때 100건이면 수십 초가 걸리고, 그 사이 사람이 고쳤으면 낡은 내용으로 구글을 덮고,
      //   지웠으면 insert 뒤 링크 FK 가 실패해 구글에 고아가 남는다. 후보 조건을 벗어났으면 건너뛴다.
      try { await ev.reload(); } catch (_) { continue; }
      if (!ev.gcal_sync_personal || ev.gcal_personal_removed_at) continue;
      if (await CalendarEventGcalLink.count({ where: { event_id: ev.id, target: 'personal' } })) continue;
      tried += 1;
      const b = perBiz.get(ev.business_id) || { pushed: 0, failed: 0 };
      try {
        const r = await calendarSync.reconcile(ev, {
          businessId: ev.business_id, userId: ev.created_by, authOnlyErrors: trigger === 'sweep',
        });
        const linked = await CalendarEventGcalLink.count({ where: { event_id: ev.id, target: 'personal' } });
        if (linked > 0) { b.pushed += 1; retryState.delete(ev.id); }
        else if ((r.errors || []).some((e) => e.target === 'personal')) { b.failed += 1; noteFailure(ev.id, now); }
        // 둘 다 아니면 목적지가 없다(연결 없음·쓰기 권한 없음·동기화 끔) — 실패가 아니다. 청소에서는 쉼만 적는다
        //   (안 적으면 그런 일정이 앞자리를 차지해 진짜 실패 건이 영영 차례를 못 받는다 · 팀 링크 헛 갱신도 15분마다 나간다).
        else if (useRetryState) { tried -= 1; noteRest(ev.id, now); }
      } catch (e) {
        b.failed += 1; noteFailure(ev.id, now);
        console.warn('[personalBackfill] 일정', ev.id, '실패:', e.message);
      }
      perBiz.set(ev.business_id, b);
    }
    for (const [businessId, b] of perBiz) {
      out.pushed += b.pushed; out.failed += b.failed;
      if (b.pushed > 0 || b.failed > 0) {
        createAuditLog({
          action: 'calendar.gcal_personal_backfill', targetType: 'user', targetId: userId, businessId, userId,
          newValue: { eligible: total, pushed: b.pushed, failed: b.failed, remaining: Math.max(0, total - b.pushed), trigger },
        });
      }
    }
    out.remaining = Math.max(0, total - out.pushed);
    if (out.pushed > 0 && io) {
      try { io.to(`user:${userId}`).emit('calendar:sync-changed', { count: out.pushed }); } catch (_) { /* 신호 실패 무시 */ }
    }
    return out;
  } finally {
    inFlight.delete(userId);
  }
}

function noteRest(eventId, now) {
  const st = retryState.get(eventId) || { tries: 0, nextAt: 0 };
  st.nextAt = now + RETRY_REST_MS;
  retryState.set(eventId, st);
}

function noteFailure(eventId, now) {
  const st = retryState.get(eventId) || { tries: 0, nextAt: 0 };
  st.tries += 1; st.nextAt = now + RETRY_REST_MS;
  retryState.set(eventId, st);
}

/** 연결 직후·동기화 켬 — 응답을 막지 않는다. 쓰기 권한·동기화 켬이 아니면 아무것도 안 한다. */
function triggerAfterConnect(conn, { trigger = 'connect', io = null } = {}) {
  if (!conn || conn.provider !== 'google_calendar' || conn.owner_scope !== 'user') return;
  if (conn.sync_enabled === false || conn.is_active === false || !personalCalendar.hasCalendarWrite(conn)) return;
  setImmediate(() => {
    backfillPersonal(conn.user_id, { limit: CONNECT_LIMIT, trigger, io })
      .then((r) => { if (r.pushed || r.failed) console.log(`[personalBackfill] ${trigger} user=${conn.user_id}`, JSON.stringify(r)); })
      .catch((e) => console.warn('[personalBackfill] 실패:', e.message));
  });
}

/**
 * 주기 청소 — 저장 때 실패한 push 를 다시 시도하고, 연결 전 일정 중 남은 것을 조금씩 올린다.
 * 대상 연결: 활성 · 쓰기 권한 · 동기화 켬 · 권한·토큰 오류 아님(일시 오류 표시는 대상). 한 번에 전체 20건 · 사람당 10건.
 */
// cronalive-exempt: 후보 일정은 eligibleEvents 가 aliveBusinessIds 로 거른다(연결 행은 사람 단위라 워크스페이스로 고르지 않는다)
async function sweep({ io = null } = {}) {
  const conns = await ExternalConnection.findAll({
    where: {
      owner_scope: 'user', provider: 'google_calendar', is_active: true,
      sync_enabled: { [Op.ne]: false },
    },
    attributes: ['id', 'user_id', 'scope', 'provider', 'owner_scope', 'sync_enabled', 'is_active', 'last_sync_error'],
  });
  // 연결 오류 중 **권한·토큰 계열만** 건너뛴다(다시 연결해야 풀린다). 일시 오류(5xx·네트워크)로 남은 표시까지 건너뛰면
  //   저장 때 한 번 실패한 일정(운영 85)이 영영 재시도되지 않는다 — 저장 길은 모든 실패를 연결에 적기 때문이다.
  const usable = conns.filter((c) => personalCalendar.hasCalendarWrite(c)
    && !(c.last_sync_error && calendarSync.AUTH_ERR_RE.test(c.last_sync_error)));
  const users = [...new Set(usable.map((c) => c.user_id))];
  const total = { users: 0, pushed: 0, failed: 0 };
  let budget = SWEEP_TOTAL;
  for (const uid of users) {
    if (budget <= 0) break;
    const r = await backfillPersonal(uid, { limit: Math.min(SWEEP_PER_USER, budget), trigger: 'sweep', io, useRetryState: true });
    if (r.skipped) continue;
    total.users += 1; total.pushed += r.pushed; total.failed += r.failed;
    budget -= (r.pushed + r.failed);
  }
  if (total.pushed || total.failed) console.log('[personalBackfill] sweep', JSON.stringify(total));
  return total;
}

module.exports = {
  backfillPersonal, triggerAfterConnect, sweep,
  // 시험용
  _retryState: retryState, _eligibleEvents: eligibleEvents,
};
