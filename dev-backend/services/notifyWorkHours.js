// 근무 시간 맞춤 알림 — 판정 한 곳 (2026-12-11 · Irene «근무일 설정에 맞게만 알림이 가게 … 개개인이 원하는 설정으로, 요청자가 긴급업무를 보낼 땐 알림 가기»)
// 설계 docs/WORK_HOURS_NOTIFY_DESIGN.md §3 (Fable design DESIGN-READY · Irene «권고대로»)
//
//   설정 = notification_work_hours 사람당 한 행(모든 워크스페이스 공통). 행 없음·꺼짐 = 지금 동작 그대로.
//   근무 밖(시간표 밖 · 그 워크스페이스 휴일 · 승인된 종일 휴가)이면 notify() 가 푸시·메일을 잡아 두고(held_at) 종에만 쌓는다.
//   근무가 시작되면 services/notifyWorkHoursRelease 가 묶어서 한 번 알린다.
//   통과(passReason): 긴급 업무요청(urgent) · 내 일정 시작 알림(bypassQuiet 'reminder') · 결제·구독·체험(종류) · 잠금 안내(bypassQuiet 'always').
//   ★ 오류는 보내는 쪽으로(fail-open) — 편의 기능이 알림을 삼키면 더 나쁘다(대화방 끄기와 같은 원칙).
const { Op } = require('sequelize');

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DEFAULT_SCHEDULE = { sun: null, mon: [9, 18], tue: [9, 18], wed: [9, 18], thu: [9, 18], fri: [9, 18], sat: null };
const ALWAYS_KINDS = new Set(['payment', 'subscription', 'trial']);
const BYPASS_VALUES = new Set(['reminder', 'always']);

class WorkHoursError extends Error {
  constructor(code) { super(code); this.code = code; this.status = 400; }
}

function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

const okHalf = (n) => Number.isFinite(n) && n >= 0 && n <= 24 && Math.round(n * 2) === n * 2;

/** 시간표 검증 — 요일 키 7개 · null 또는 [a,b](0~24 · 0.5 단위 · a≠b · 끝≤시작 = 다음 날까지) · 근무 요일 1개 이상. */
function normalizeSchedule(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkHoursError('invalid_schedule');
  const out = {};
  let any = false;
  for (const k of DAY_KEYS) {
    const v = raw[k];
    if (v === null || v === undefined) { out[k] = null; continue; }
    if (!Array.isArray(v) || v.length !== 2) throw new WorkHoursError('invalid_schedule');
    const a = Number(v[0]); const b = Number(v[1]);
    if (!okHalf(a) || !okHalf(b) || a === b) throw new WorkHoursError('invalid_schedule');
    // 24 는 «끝» 으로만 뜻이 있다 — 시작 24 는 다음 날 0시와 같아 헷갈리므로 막는다.
    if (a === 24) throw new WorkHoursError('invalid_schedule');
    out[k] = [a, b];
    any = true;
  }
  if (!any) throw new WorkHoursError('no_working_day');
  return out;
}

/** PUT 본문 검증 → 저장할 값. */
function normalize(body) {
  const b = body || {};
  if (!isValidTimezone(b.timezone)) throw new WorkHoursError('invalid_timezone');
  return {
    enabled: !!b.enabled,
    timezone: b.timezone,
    schedule: normalizeSchedule(b.schedule),
    skip_holidays: b.skip_holidays === undefined ? true : !!b.skip_holidays,
    skip_leave: b.skip_leave === undefined ? true : !!b.skip_leave,
  };
}

/** 그 시각의 설정 시간대 벽시계 — { ymd, dow(0=일), min }. */
function wallClock(at, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
  }).formatToParts(at);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value;
  const hour = Number(g('hour')) % 24;
  return {
    ymd: `${g('year')}-${g('month')}-${g('day')}`,
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')),
    min: hour * 60 + Number(g('minute')),
  };
}

function prevYmd(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * 순수 판정 — 시간표만. 근무 구간이면 { work:true, day:D(그 근무가 시작한 날짜) }, 아니면 { work:false }.
 *   시작 포함 · 끝 제외. 넘김 근무(끝≤시작)는 시작한 요일의 것.
 */
function hoursState(schedule, tz, at = new Date()) {
  const wc = wallClock(at, tz);
  const today = schedule[DAY_KEYS[wc.dow]];
  if (today) {
    const s = today[0] * 60; const e = today[1] * 60;
    if (e > s) { if (wc.min >= s && wc.min < e) return { work: true, day: wc.ymd }; }
    else if (wc.min >= s) return { work: true, day: wc.ymd };
  }
  const yest = schedule[DAY_KEYS[(wc.dow + 6) % 7]];
  if (yest) {
    const s = yest[0] * 60; const e = yest[1] * 60;
    if (e <= s && wc.min < e) return { work: true, day: prevYmd(wc.ymd) };
  }
  return { work: false };
}

/** 그 워크스페이스에서 day 가 휴일인가 (근무 요일에 떨어진 휴일 — workspaceHolidays 한 원천). */
async function isHoliday(businessId, day) {
  const { getWorkCalendar } = require('./workspaceHolidays');
  const cal = await getWorkCalendar(businessId, day, day);
  return cal.holidaySet.has(day);
}

/** 그 워크스페이스에서 day 에 승인된 종일 휴가 중인가 (근태 기능이 켜졌을 때만). */
async function isOnLeave(businessId, userId, day) {
  const { moduleOnFor } = require('./modules');
  if (!(await moduleOnFor(businessId, 'attendance'))) return false;
  const { LeaveRequest } = require('../models');
  const n = await LeaveRequest.count({
    where: { business_id: businessId, user_id: userId, status: 'approved', unit: 'full_day', start_date: { [Op.lte]: day }, end_date: { [Op.gte]: day } },
  });
  return n > 0;
}

/**
 * 설정 + 워크스페이스 기준 지금 상태. 설정 없음·꺼짐 = { off:false }.
 *   deps 로 휴일·휴가 판정을 바꿔 끼울 수 있다(검사 스크립트 — DB 없이).
 */
async function offState(setting, businessId, at = new Date(), deps = {}) {
  if (!setting || !setting.enabled) return { off: false };
  const st = module.exports.hoursState(setting.schedule, setting.timezone, at);   // exports 로 불러 검사 스크립트의 양성 대조가 바꿔 끼울 수 있게
  if (!st.work) return { off: true, reason: 'hours' };
  if (businessId) {
    const holiday = deps.isHoliday || isHoliday;
    const leave = deps.isOnLeave || isOnLeave;
    if (setting.skip_holidays && await holiday(businessId, st.day)) return { off: true, reason: 'holiday' };
    if (setting.skip_leave && await leave(businessId, setting.user_id, st.day)) return { off: true, reason: 'leave' };
  }
  return { off: false };
}

async function loadSetting(userId) {
  const { NotificationWorkHours } = require('../models');
  return NotificationWorkHours.findByPk(userId);
}

/** 설정 행을 판정용 평범한 값으로(스케줄이 깨졌으면 throw — 호출부가 fail-open). */
function plain(row) {
  if (!row) return null;
  const v = row.get ? row.get({ plain: true }) : row;
  const schedule = typeof v.schedule === 'string' ? JSON.parse(v.schedule) : v.schedule;
  return { user_id: v.user_id, enabled: !!v.enabled, timezone: v.timezone, schedule: normalizeSchedule(schedule), skip_holidays: !!v.skip_holidays, skip_leave: !!v.skip_leave };
}

async function isOffNow(userId, businessId, at = new Date()) {
  try {
    const s = plain(await loadSetting(userId));
    return await offState(s, businessId, at);
  } catch (e) {
    console.warn('[notifyWorkHours isOffNow] fail-open', userId, e.message);
    return { off: false };
  }
}

/** 근무 밖에도 바로 가는 사유. */
function passReason({ eventKind, urgent, bypassQuiet }) {
  if (urgent) return 'urgent';
  if (bypassQuiet === 'reminder') return 'reminder';
  if (bypassQuiet === 'always' || ALWAYS_KINDS.has(eventKind)) return 'always';
  return null;
}

/** notify() 관문 — { held, pass }. */
async function gate({ userId, businessId, eventKind, urgent, bypassQuiet }) {
  try {
    const row = await loadSetting(userId);
    if (!row || !row.enabled) return { held: false, pass: null };
    const st = await offState(plain(row), businessId);
    if (!st.off) return { held: false, pass: null };
    const pass = passReason({ eventKind, urgent, bypassQuiet: BYPASS_VALUES.has(bypassQuiet) ? bypassQuiet : null });
    if (pass) return { held: false, pass };
    return { held: true, pass: null, reason: st.reason };
  } catch (e) {
    console.warn('[notifyWorkHours gate] fail-open', userId, e.message);
    return { held: false, pass: null };
  }
}

/** 켜 둔 사람 id 집합 — 크론이 회차마다 한 번 읽어 나머지 사람은 판정을 건너뛴다. */
async function enabledUserIds() {
  const { NotificationWorkHours } = require('../models');
  const rows = await NotificationWorkHours.findAll({ where: { enabled: true }, attributes: ['user_id'] });
  return new Set(rows.map((r) => Number(r.user_id)));
}

/** 처음 값 추천 — 내 근태 고정 일정 → 워크스페이스 work_hours → 월~금 9~18. 시간대 = 내 시간대 → 워크스페이스 → 서울. */
async function suggest(userId, businessId) {
  const { User, Business } = require('../models');
  const user = await User.findByPk(userId, { attributes: ['timezone'] });
  let biz = null;
  if (businessId) biz = await Business.findByPk(businessId, { attributes: ['id', 'timezone', 'work_hours'] });
  const timezone = (user && isValidTimezone(user.timezone) && user.timezone) || (biz && isValidTimezone(biz.timezone) && biz.timezone) || 'Asia/Seoul';
  if (biz) {
    try {
      const { resolveSchedule } = require('./attendanceSchedule');
      const { ymd } = require('../utils/datetime');
      const r = await resolveSchedule(biz.id, userId, ymd(new Date()));
      if (r && r.mode === 'fixed' && r.row && r.row.schedule) return { schedule: normalizeSchedule(r.row.schedule), timezone, source: 'attendance' };
    } catch { /* 추천값일 뿐 — 다음 후보로 */ }
    try {
      const { serializeWorkHours } = require('./booking');
      const wh = serializeWorkHours(biz.work_hours);
      if (wh) return { schedule: normalizeSchedule(wh), timezone, source: 'workspace' };
    } catch { /* 다음 후보로 */ }
  }
  return { schedule: { ...DEFAULT_SCHEDULE }, timezone, source: 'default' };
}

// notify() 의 근무 밖 마무리 — 메일·푸시는 건너뛰고, 푸시가 켜진 사람이면 PushLog 에 «건너뜀» 한 줄(9시 요약과 짝을 맞춰 보는 측정).
//   routes/notifications.js 에서 옮김(그 파일 500줄 상한). isAllowed 는 부르는 쪽 것을 받는다(순환 require 피함).
async function finishHeld({ results, userId, businessId, eventKind, title, skip, isAllowed }) {
  results.email = { skipped: 'quiet_hours' };
  results.push = { skipped: 'quiet_hours' };
  results.held = true;
  if (!skip.has('push') && await isAllowed(userId, businessId, eventKind, 'push')) {
    try {
      const { PushLog } = require('../models');
      await PushLog.create({ user_id: userId, status: 'skipped', error_message: 'quiet_hours', category: eventKind, payload_title: title || null });
    } catch { /* 기록 실패해도 잡아 두기는 유지 */ }
  }
  return results;
}

module.exports = {
  finishHeld,
  DAY_KEYS, DEFAULT_SCHEDULE, WorkHoursError,
  isValidTimezone, normalize, normalizeSchedule, wallClock, hoursState, offState,
  loadSetting, plain, isOffNow, passReason, gate, enabledUserIds, suggest,
  isHoliday, isOnLeave,   // 매일 아침 요약(services/dailyBriefCron)이 같은 판정을 쓴다
};
