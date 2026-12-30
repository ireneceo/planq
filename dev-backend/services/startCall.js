// 무료 시작 상담 30분 — 실제 시간 고르기·자동 확정·관리자 처리 한 곳 (docs/START_CALL_DESIGN.md B③~⑧ · Fable DESIGN-READY 2026-12-29).
//
// ★ 정본은 contact_inquiries 한 행(kind onboarding_call)이고 calendar_events 는 담당자 달력의 사본 한 줄이다.
//   일정의 booking_status 는 **비운다** — 값이 있으면 고객 예약 화면·recordFinishedBookings·confirmInternal(고객 행·영업 단계·
//   게스트 메일)에 엮인다. 이 길은 clients·conversations·영업 단계·게스트 링크를 만들지 않는다.
// ★ 담당은 운영 .env 두 값(START_CALL_BUSINESS_ID·START_CALL_HOST_USER_ID). 없거나, 그 워크스페이스의 예약 스위치
//   (booking.enabled)가 꺼졌거나, 구글 일정을 못 읽으면 mode 'request'(희망 시간 방식)로 받는다 — 겹쳐 잡히는 것보다 낫다.
// ★ 무인증 응답에는 시작 시각·길이·시간대·mode 만 나간다. 담당자·막힌 까닭은 관리자 화면(status)에만.
const { Op } = require('sequelize');
const { ipKeyGenerator } = require('express-rate-limit');
const { sequelize } = require('../config/database');
const { ContactInquiry, CalendarEvent, Business, BusinessMember, AuditLog, ExternalConnection } = require('../models');
const booking = require('./booking');
const personalCalendar = require('./personalCalendar');
const calendarSync = require('./calendarSync');
const { sendStartCallMail } = require('./startCallMail');
const { writeAudit } = require('./auditService');
const { KIND, summaryMessage } = require('./onboardingCall');

const TZ = 'Asia/Seoul';
const DURATION = 30;
const WINDOW_DAYS = 14;
const PER_HALF_DAY = 2;            // 하루 최대 4개 — 오전 2 · 오후 2(빠른 순)
const MAX_CALLS_PER_DAY = 2;       // 시작 상담은 하루 2건
const MAX_NEW_PER_DAY = 6;         // 새 자동 확정은 전체 하루 6건
const MAX_PER_IP_24H = 2;          // 자동 확정은 IP 당 24시간 2건
const MIN_FORM_MS = 3000;
const CACHE_MS = 60 * 1000;
const EVENT_VIA = 'start_call';
const BOOK_ACTION = 'start_call.book';
const DAY = 86400000;

class StartCallError extends Error {
  constructor(code, status = 409, data = null) { super(code); this.code = code; this.status = status; this.data = data; }
}

const kstDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(t));
const kstStart = (ymd) => new Date(`${ymd}T00:00:00+09:00`).getTime();
const envId = (k) => { const n = Number(process.env[k]); return Number.isInteger(n) && n > 0 ? n : null; };
/** @returns {{businessId:number, hostId:number}|null} */
function hostOf() {
  const businessId = envId('START_CALL_BUSINESS_ID'); const hostId = envId('START_CALL_HOST_USER_ID');
  return businessId && hostId ? { businessId, hostId } : null;
}

// ── 바쁜 시간 ─────────────────────────────────────────────────────────────
/** 구글 종일 일정은 한국 날짜 하루를 통째로 막는다. normalize 의 end_at 은 마지막 날(포함)이다. */
function googleInterval(ev) {
  if (!ev.all_day) return [new Date(ev.start_at).getTime(), new Date(ev.end_at).getTime()];
  return [kstStart(String(ev.start_at).slice(0, 10)), kstStart(String(ev.end_at).slice(0, 10)) + DAY];
}

/** 담당자의 개인 구글 일정(보이기로 한 캘린더 전부). 하나라도 못 읽으면 던진다 — 부르는 쪽이 «희망 시간» 으로 받는다. */
async function googleBusy(hostId, now, { fresh = false } = {}) {
  const conns = await ExternalConnection.findAll({
    where: { owner_scope: 'user', user_id: hostId, provider: 'google_calendar', is_active: true },
  });
  // 조회 창을 시간 단위로 맞춘다 — 초마다 달라지면 personalCalendar 의 60초 캐시가 한 번도 안 맞는다
  const base = Math.floor(now.getTime() / 3600000) * 3600000;
  const range = { timeMin: new Date(base).toISOString(), timeMax: new Date(base + (WINDOW_DAYS + 2) * DAY).toISOString() };
  const lists = await Promise.all(conns.map(async (conn) => {
    const cals = personalCalendar.visibleCalendarsOf(conn, await personalCalendar.readableCalendars(conn)).filter((c) => c.visible);
    return Promise.all(cals.map((cal) => personalCalendar.listEvents(conn, { ...range, maxResults: 2500, cal, useCache: !fresh })));
  }));
  return lists.flat(2).filter((ev) => ev.busy).map(googleInterval);
}

/** 담당자가 다른 PlanQ 워크스페이스에서 잡아 둔 일정 — 구글 쪽에서는 PlanQ 표식으로 걸러지므로 여기서 더한다. */
async function otherWorkspacesBusy(host, now) {
  const rows = await BusinessMember.findAll({
    where: { user_id: host.hostId, business_id: { [Op.ne]: host.businessId }, removed_at: null }, attributes: ['business_id'], raw: true,
  });
  const to = new Date(now.getTime() + (WINDOW_DAYS + 2) * DAY);
  const lists = await Promise.all(rows.map((r) => booking.busyIntervals(r.business_id, host.hostId, now, to)));
  return lists.flat().map(([s, e]) => [s, e]);
}

async function externalBusy(host, now, opts) {
  const [g, o] = await Promise.all([googleBusy(host.hostId, now, opts), otherWorkspacesBusy(host, now)]);
  return g.concat(o);
}

// ── 슬롯 ──────────────────────────────────────────────────────────────────
const BIZ_ATTRS = ['id', 'name', 'brand_name', 'owner_id', 'timezone', 'work_hours', 'permissions', 'default_language', 'deleted_at'];

/** 그 워크스페이스의 예약 설정을 «30분 · 담당 고정» 으로만 바꾼 사본 — computeSlots 를 그대로 쓴다(리드·근무시간·공휴일·겹침). */
function asStartCallBiz(biz, hostId, { force = false } = {}) {
  const plain = biz.get({ plain: true });
  const perms = plain.permissions && typeof plain.permissions === 'object' ? plain.permissions : {};
  const cfg = booking.bookingOf(biz);
  return {
    ...plain,
    permissions: { ...perms, customer_entry: { ...(perms.customer_entry || {}), booking: { ...cfg, enabled: force || cfg.enabled, duration: DURATION, member_id: hostId } } },
  };
}

/** 겹치지 않는 모든 시작 시각(앞으로 14일). */
async function freeSlots(biz, host, { now, busy, transaction, excludeEventId, force }) {
  if (!biz || biz.deleted_at) return { slots: [], reason: 'no_workspace' };
  const shaped = asStartCallBiz(biz, host.hostId, { force });
  if (!booking.bookingOf(shaped).enabled) return { slots: [], reason: 'switch_off' };
  const { slots, memberId } = await booking.computeSlots(shaped, {
    client: { assigned_member_id: host.hostId }, now, transaction, excludeEventId, extraBusy: busy,
  });
  if (memberId !== host.hostId) return { slots: [], reason: 'host_not_member' };
  const last = kstStart(kstDay(now)) + (WINDOW_DAYS + 1) * DAY;
  const out = slots.filter((s) => new Date(s).getTime() < last);
  return { slots: out, reason: out.length ? null : 'no_free_time' };
}

/** 시작 상담이 이미 2건인 날을 빼고, 날마다 오전 2·오후 2 만 남긴다. */
async function thin(slots, host, { transaction } = {}) {
  if (!slots.length) return [];
  const rows = await CalendarEvent.findAll({
    where: {
      business_id: host.businessId, created_by: host.hostId, created_via: EVENT_VIA,
      start_at: { [Op.gte]: new Date(kstStart(kstDay(slots[0]))), [Op.lt]: new Date(kstStart(kstDay(slots[slots.length - 1])) + DAY) },
    },
    attributes: ['start_at'], raw: true, transaction,
  });
  const taken = new Map();
  for (const r of rows) { const d = kstDay(r.start_at); taken.set(d, (taken.get(d) || 0) + 1); }
  const used = new Map();
  return slots.filter((s) => {
    const d = kstDay(s);
    if ((taken.get(d) || 0) >= MAX_CALLS_PER_DAY) return false;
    const half = `${d}|${new Date(new Date(s).getTime() + 9 * 3600000).getUTCHours() < 12 ? 'am' : 'pm'}`;
    const n = used.get(half) || 0;
    if (n >= PER_HALF_DAY) return false;
    used.set(half, n + 1);
    return true;
  });
}

const newToday = (transaction) => AuditLog.count({
  where: { target_type: 'inquiry', action: BOOK_ACTION, created_at: { [Op.gte]: new Date(kstStart(kstDay(Date.now()))) } }, transaction,
});

async function compute(now = new Date(), { fresh = false } = {}) {
  const off = (reason) => ({ mode: 'request', slots: [], reason });
  const host = hostOf();
  if (!host) return off('env_missing');
  const biz = await Business.findByPk(host.businessId, { attributes: BIZ_ATTRS });
  if (!biz || biz.deleted_at) return off('no_workspace');
  if (!booking.bookingOf(biz).enabled) return off('switch_off');
  if (await newToday() >= MAX_NEW_PER_DAY) return off('daily_cap');
  let busy;
  try { busy = await externalBusy(host, now, { fresh }); } catch (e) {
    console.warn('[startCall] 구글 일정을 읽지 못해 희망 시간 방식으로 받는다:', e.message);
    return off('google_read_failed');
  }
  const free = await freeSlots(biz, host, { now, busy });
  const slots = await thin(free.slots, host);
  return slots.length ? { mode: 'slots', slots, reason: null } : off(free.reason || 'no_free_time');
}

let cache = null;
let inflight = null;
let epoch = 0;
function invalidate() { cache = null; inflight = null; epoch += 1; }
async function current() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  if (!inflight) {
    const mine = epoch;
    const p = compute().then((value) => { if (mine === epoch) cache = { at: Date.now(), value }; return value; })
      .finally(() => { if (inflight === p) inflight = null; });
    inflight = p;
  }
  return inflight;
}

/** 무인증 응답 — 이 네 칸 말고는 싣지 않는다. */
const publicShape = (v) => ({ mode: v.mode, slots: v.slots, duration: DURATION, timezone: TZ });
async function publicSlots() {
  try { return publicShape(await current()); } catch (e) {
    console.warn('[startCall] slots', e.message);
    return publicShape({ mode: 'request', slots: [] });
  }
}
/** 관리자 화면 — 자동으로 시간이 잡히는 중인지, 아니면 왜 아닌지. */
async function status() {
  const v = await current(); const host = hostOf();
  // 구글 연결이 없어도 시간은 열린다(설계 B⑤) — 대신 겹쳐 잡힐 수 있고 회의 링크가 없으니 관리자에게 말한다
  const google = host ? await ExternalConnection.count({ where: { owner_scope: 'user', user_id: host.hostId, provider: 'google_calendar', is_active: true } }) : 0;
  return { mode: v.mode, reason: v.reason, open_slots: v.slots.length, google_connected: google > 0 };
}

// ── 신청 ──────────────────────────────────────────────────────────────────
/** 사람이 아닌 제출 — 숨긴 칸을 채웠거나 3초가 안 됐다. 시간 고르기 화면은 늘 form_ms 를 보낸다(없으면 화면을 거치지 않은 것). */
function looksAutomated(body, mode) {
  if (String((body && body.pq_note2) || '').trim()) return true;
  const ms = body && body.form_ms;
  if (ms === undefined || ms === null) return mode === 'slot';
  return !(Number(ms) >= MIN_FORM_MS);
}

const isUpcoming = (d) => !!d && d.call_status === 'booked' && new Date(d.start_at).getTime() > Date.now();
const ipKey = (ip) => { try { return ip ? String(ipKeyGenerator(ip)) : null; } catch { return null; } };

function eventFields(inquiry, host, startAt, category) {
  const who = [inquiry.from_company, inquiry.from_name].filter(Boolean).join(' ').slice(0, 150);
  const { APP_URL } = require('./platformNotify');
  return {
    business_id: host.businessId, project_id: null,
    title: `[시작 상담] ${who}`,
    // 이메일·적은 글은 싣지 않는다 — 구글 사본으로 나간다
    description: `문의 #${inquiry.id}\n${APP_URL}/admin/inquiries?inquiry=${inquiry.id}`,
    start_at: startAt, end_at: new Date(startAt.getTime() + DURATION * 60000), all_day: false,
    category: 'meeting', category_id: category ? category.id : null,
    visibility: 'personal', vlevel: 'L1',
    created_by: host.hostId, created_via: EVENT_VIA, booking_status: null,
    reminder_minutes: null, gcal_sync_workspace: false, gcal_sync_personal: true,
  };
}
const meetingCategory = (businessId) => require('./calendarCategories').resolveByCode(businessId, 'meeting').catch(() => null);

function tellCalendar(ev, kind) {
  if (global.__planqIo) global.__planqIo.to(`user:${ev.created_by}`).emit(kind, { id: ev.id, business_id: ev.business_id });
}

/** 담당자 본인 구글로 회의 링크 — 참석자를 넣지 않으므로 구글이 신청자에게 메일을 보내지 않는다. @returns {'created'|'failed'|'none'} */
async function makeMeet(ev) {
  let src = null; let meet = 'none';
  try {
    src = await calendarSync.resolveMeetSource({ businessId: ev.business_id, userId: ev.created_by, prefer: 'personal' });
    if (src.kind === 'personal') {
      meet = 'failed';
      const m = await calendarSync.createMeeting(src, {
        title: ev.title, summary: ev.title, description: ev.description, location: null, startAt: ev.start_at, endAt: ev.end_at, rrule: null,
      });
      if (m && m.meetUrl) {
        await ev.update({ meeting_url: m.meetUrl, meeting_provider: 'google_meet' });
        meet = 'created';
        if (m.id) await calendarSync.linkMeeting(ev.id, src, m.id, ev.business_id);
      }
    }
  } catch (e) {
    console.warn('[startCall] 회의 링크', ev.id, e.message);
    if (meet !== 'created' && src && src.kind) await calendarSync.recordMeetError(src, e).catch(() => null);
  }
  return meet;
}
async function syncGoogle(ev) {
  try { await calendarSync.reconcile(ev, { businessId: ev.business_id, userId: ev.created_by }); } catch (e) { console.warn('[startCall] 구글 동기화', ev.id, e.message); }
}

/** 문의 행의 details 를 잠그고 고친다 — 신청 마무리와 관리자 처리가 서로를 덮지 않게. */
async function patchDetails(id, fn) {
  return sequelize.transaction(async (t) => {
    const row = await ContactInquiry.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (row) await row.update({ details: fn(row.details || {}) }, { transaction: t });
    return row;
  });
}
const logged = (d, entry) => ({ ...d, call_log: [...(Array.isArray(d.call_log) ? d.call_log : []), { at: new Date().toISOString(), ...entry }].slice(-50) });

/**
 * 시간 바로 잡기.
 * @param {object} row ContactInquiry 에 넣을 값(라우트가 검증·정리한 것) — row.details.start_at 이 고른 시각
 * @returns {Promise<{inquiry, startAt:string, meet:boolean, mail:boolean, meetingUrl:string|null}>}
 */
async function book(row, { ip } = {}) {
  const now = new Date();
  const host = hostOf();
  const toRequest = () => new StartCallError('request_only', 409, publicShape({ mode: 'request', slots: [] }));
  if (!host) throw toRequest();
  let busy;
  try { busy = await externalBusy(host, now, { fresh: true }); } catch (e) {
    console.warn('[startCall] 구글 일정 읽기 실패:', e.message); invalidate(); throw toRequest();
  }
  const startAt = new Date(row.details.start_at);
  const startIso = startAt.toISOString();
  const key = ipKey(ip);
  const category = await meetingCategory(host.businessId);

  let inquiry; let ev;
  await sequelize.transaction(async (t) => {
    // ★ 담당 워크스페이스 행을 잠근 뒤 다시 계산한다 — 같은 시각을 둘이 누르면 뒤 사람은 여기서 «이미 찼음» 을 본다(booking.requestForActor 와 같은 방식)
    const biz = await Business.findByPk(host.businessId, { attributes: BIZ_ATTRS, transaction: t, lock: t.LOCK.UPDATE });
    const mine = await ContactInquiry.findAll({
      where: { from_email: row.from_email, kind: KIND }, attributes: ['id', 'details'], order: [['id', 'DESC']], limit: 50, transaction: t,
    });
    if (mine.some((r) => isUpcoming(r.details))) throw new StartCallError('already_booked');
    if (await newToday(t) >= MAX_NEW_PER_DAY) throw toRequest();
    if (key) {
      const n = await AuditLog.count({ where: { target_type: 'inquiry', action: BOOK_ACTION, ip_address: key, created_at: { [Op.gte]: new Date(now.getTime() - DAY) } }, transaction: t });
      if (n >= MAX_PER_IP_24H) throw toRequest();
    }
    const free = await freeSlots(biz, host, { now, busy, transaction: t });
    const slots = await thin(free.slots, host, { transaction: t });
    if (!slots.length) throw toRequest();
    if (!slots.includes(startIso)) throw new StartCallError('slot_taken', 409, publicShape({ mode: 'slots', slots }));

    const details = { ...row.details, mode: 'slot', start_at: startIso, end_at: new Date(startAt.getTime() + DURATION * 60000).toISOString(), meet: 'none', call_status: 'booked' };
    inquiry = await ContactInquiry.create({ ...row, details, message: summaryMessage(details, details.timezone || TZ) }, { transaction: t });
    ev = await CalendarEvent.create(eventFields(inquiry, host, startAt, category), { transaction: t });
    await inquiry.update({ details: logged({ ...details, event_id: ev.id }, { by: null, action: 'book', to: startIso }) }, { transaction: t });
    await writeAudit({
      userId: row.from_user_id || null, businessId: null, action: BOOK_ACTION, targetType: 'inquiry', targetId: inquiry.id,
      newValue: { start_at: startIso, event_id: ev.id }, ipAddress: key,
    }, { transaction: t });
  }).catch((e) => { if (e instanceof StartCallError) invalidate(); throw e; });
  invalidate();

  const meet = await makeMeet(ev);
  await syncGoogle(ev);
  tellCalendar(ev, 'event:created');
  const mail = await sendStartCallMail('confirm', inquiry, { meetingUrl: ev.meeting_url || null });
  const saved = await patchDetails(inquiry.id, (d) => ({ ...d, meet, confirm_mail: mail }));
  return { inquiry: saved || inquiry, startAt: startIso, meet: meet === 'created', mail, meetingUrl: ev.meeting_url || null };
}

// ── 관리자 처리 ───────────────────────────────────────────────────────────
const ACTIONS = ['done', 'no_show', 'cancel', 'reschedule', 'remake_meet'];
const eventOf = (d) => (d && d.event_id ? CalendarEvent.findOne({ where: { id: d.event_id, created_via: EVENT_VIA } }) : null);

/** 관리자 «시간 변경» 이 고를 수 있는 시각 — 겹치지 않는 전부(오전·오후 2개로 줄이지 않는다). 예약 스위치가 꺼져 있어도 이미 잡은 상담은 옮길 수 있다. */
async function adminSlots(inquiryId) {
  const host = hostOf();
  if (!host) return { slots: [], reason: 'env_missing' };
  const row = await ContactInquiry.findOne({ where: { id: inquiryId, kind: KIND } });
  if (!row) throw new StartCallError('not_found', 404);
  const now = new Date();
  let busy;
  try { busy = await externalBusy(host, now, { fresh: true }); } catch { return { slots: [], reason: 'google_read_failed' }; }
  const biz = await Business.findByPk(host.businessId, { attributes: BIZ_ATTRS });
  const ev = await eventOf(row.details);
  return freeSlots(biz, host, { now, busy, excludeEventId: ev ? ev.id : undefined, force: true });
}

const remaking = new Set();
/**
 * @param {{ action:string, start_at?:string, linked_business_id?:number|null }} input
 * @returns {Promise<{ inquiry, mail:boolean|null, meet?:string }>} mail null = 메일이 나가지 않는 처리
 */
async function adminAction(inquiryId, input, { userId, ip } = {}) {
  const action = String(input.action || '');
  if (!ACTIONS.includes(action)) throw new StartCallError('call_action_invalid', 400);
  if (action === 'remake_meet') return remakeMeet(inquiryId, { userId, ip });

  const host = hostOf();
  const now = new Date();
  let busy = null; let nextStart = null; let category = null;
  if (action === 'reschedule') {
    nextStart = new Date(String(input.start_at || ''));
    if (Number.isNaN(nextStart.getTime())) throw new StartCallError('onboarding_slot_invalid', 400);
    if (!host) throw new StartCallError('request_only');
    try { busy = await externalBusy(host, now, { fresh: true }); } catch { throw new StartCallError('google_read_failed', 503); }
    category = await meetingCategory(host.businessId);
  }
  let linked;
  if (action === 'done' && input.linked_business_id !== undefined) {
    linked = input.linked_business_id === null ? null : Number(input.linked_business_id);
    if (linked !== null && !(Number.isInteger(linked) && await Business.count({ where: { id: linked, deleted_at: null } }))) throw new StartCallError('linked_business_invalid', 400);
  }

  let row; let ev = null; let before;
  await sequelize.transaction(async (t) => {
    // 잠금 순서는 신청과 같다(워크스페이스 → 문의)
    const biz = action === 'reschedule' ? await Business.findByPk(host.businessId, { attributes: BIZ_ATTRS, transaction: t, lock: t.LOCK.UPDATE }) : null;
    row = await ContactInquiry.findOne({ where: { id: inquiryId, kind: KIND }, transaction: t, lock: t.LOCK.UPDATE });
    if (!row) throw new StartCallError('not_found', 404);
    const d = row.details || {};
    before = { call_status: d.call_status || null, start_at: d.start_at || null, linked_business_id: d.linked_business_id || null };
    const slot = d.mode === 'slot' && !!d.start_at;
    const passed = slot && new Date(d.start_at).getTime() <= now.getTime();
    const bad = () => new StartCallError('call_state_invalid');
    const entry = { by: userId || null, action };
    let next; let nextStatusOf = 'resolved';

    if (action === 'done') {
      if (d.call_status === 'canceled' || (slot && !passed && d.call_status !== 'done')) throw bad();   // 아직 안 온 상담은 완료가 아니다
      next = { ...d, call_status: 'done' };
      if (linked !== undefined) next.linked_business_id = linked;
    } else if (action === 'no_show') {
      if (d.call_status === 'canceled' || (slot && !passed)) throw bad();
      next = { ...d, call_status: 'no_show' };
    } else if (action === 'cancel') {
      if (!slot || passed || d.call_status !== 'booked') throw bad();
      next = { ...d, call_status: 'canceled', meet: 'none' };
      entry.from = d.start_at;
    } else {
      if (!slot || !['booked', 'no_show'].includes(d.call_status)) throw bad();
      ev = d.event_id ? await CalendarEvent.findOne({ where: { id: d.event_id, created_via: EVENT_VIA }, transaction: t }) : null;
      const free = await freeSlots(biz, host, { now, busy, transaction: t, excludeEventId: ev ? ev.id : undefined, force: true });
      if (!free.slots.includes(nextStart.toISOString())) throw new StartCallError('slot_taken');
      // 담당자가 달력에서 직접 지웠을 수 있다 — 그러면 새로 만든다(회의 링크는 없는 상태)
      if (ev) await ev.update({ start_at: nextStart, end_at: new Date(nextStart.getTime() + DURATION * 60000) }, { transaction: t });
      else ev = await CalendarEvent.create(eventFields(row, host, nextStart, category), { transaction: t });
      next = { ...d, call_status: 'booked', start_at: nextStart.toISOString(), end_at: ev.end_at.toISOString(), event_id: ev.id, meet: ev.meeting_url ? 'created' : (d.meet === 'created' ? 'none' : d.meet) };
      entry.from = d.start_at; entry.to = next.start_at;
      nextStatusOf = 'new';
    }
    await row.update({ details: logged(next, entry), status: nextStatusOf }, { transaction: t });
    await writeAudit({
      userId, businessId: null, action: `start_call.${action}`, targetType: 'inquiry', targetId: row.id, oldValue: before,
      newValue: { call_status: next.call_status, start_at: next.start_at || null, linked_business_id: next.linked_business_id || null }, ipAddress: ip || null,
    }, { transaction: t });
  });
  invalidate();

  let mail = null;
  if (action === 'cancel') {
    ev = await eventOf(row.details);
    if (ev) {
      await calendarSync.removeEverywhere(ev.id, ev.business_id).catch((e) => console.warn('[startCall] 구글 사본 삭제', ev.id, e.message));
      await ev.destroy();
      tellCalendar(ev, 'event:deleted');
    }
    mail = await sendStartCallMail('cancel', row);
  } else if (action === 'reschedule') {
    await syncGoogle(ev);
    tellCalendar(ev, 'event:updated');
    mail = await sendStartCallMail('move', row, { meetingUrl: ev.meeting_url || null });
  }
  if (mail !== null) row = (await patchDetails(row.id, (d) => withLastMail(d, mail))) || row;
  return { inquiry: row, mail };
}
function withLastMail(d, mail) {
  const log = Array.isArray(d.call_log) ? d.call_log.slice() : [];
  if (log.length) log[log.length - 1] = { ...log[log.length - 1], mail };
  return { ...d, call_log: log };
}

/** 회의 링크 다시 만들기 — 성공하면 원본 확인 메일이 나간다. */
async function remakeMeet(inquiryId, { userId, ip }) {
  if (remaking.has(inquiryId)) throw new StartCallError('call_state_invalid');
  remaking.add(inquiryId);
  try {
    let row = await ContactInquiry.findOne({ where: { id: inquiryId, kind: KIND } });
    if (!row) throw new StartCallError('not_found', 404);
    const ev = await eventOf(row.details);
    if (!isUpcoming(row.details) || !ev || ev.meeting_url) throw new StartCallError('call_state_invalid');
    const meet = await makeMeet(ev);
    let mail = null;
    if (meet === 'created') { await syncGoogle(ev); tellCalendar(ev, 'event:updated'); mail = await sendStartCallMail('confirm', row, { meetingUrl: ev.meeting_url }); }
    row = (await patchDetails(row.id, (d) => logged({ ...d, meet }, { by: userId || null, action: 'remake_meet', meet, mail }))) || row;
    await writeAudit({ userId, businessId: null, action: 'start_call.remake_meet', targetType: 'inquiry', targetId: row.id, newValue: { meet, mail }, ipAddress: ip || null });
    return { inquiry: row, mail, meet };
  } finally { remaking.delete(inquiryId); }
}

/** 관리자 상세 — 회의 링크와 «연결 후보»(신청 메일과 회사 도메인이 같은 대표의 워크스페이스. 자동으로 잇지 않는다). */
async function adminDetail(inquiryId) {
  const row = await ContactInquiry.findOne({ where: { id: inquiryId, kind: KIND } });
  if (!row) throw new StartCallError('not_found', 404);
  const d = row.details || {};
  const ev = await eventOf(d);
  const domain = String(row.from_email || '').split('@')[1] || '';
  const { PUBLIC_MAIL_DOMAINS } = require('../utils/publicMailDomains');
  const pick = 'SELECT b.id, COALESCE(NULLIF(b.brand_name, \'\'), b.name) name, u.email owner_email FROM businesses b JOIN users u ON u.id = b.owner_id WHERE b.deleted_at IS NULL';
  const [same] = await sequelize.query(`${pick} AND LOWER(u.email) = :email ORDER BY b.id DESC LIMIT 5`, { replacements: { email: row.from_email } });
  const [near] = domain && !PUBLIC_MAIL_DOMAINS.has(domain)
    ? await sequelize.query(`${pick} AND SUBSTRING_INDEX(LOWER(u.email), '@', -1) = :domain AND LOWER(u.email) <> :email ORDER BY b.id DESC LIMIT 10`, { replacements: { domain, email: row.from_email } })
    : [[]];
  const linkedId = Number(d.linked_business_id) || null;
  const candidates = [...same, ...near];
  if (linkedId && !candidates.some((c) => c.id === linkedId)) {
    const [extra] = await sequelize.query(`${pick} AND b.id = :id`, { replacements: { id: linkedId } });
    candidates.push(...extra);
  }
  return { meeting_url: ev ? ev.meeting_url || null : null, event_exists: !!ev, candidates };
}

module.exports = {
  StartCallError, publicSlots, status, looksAutomated, book, adminAction, adminSlots, adminDetail, invalidate, hostOf, DURATION, TZ,
};
