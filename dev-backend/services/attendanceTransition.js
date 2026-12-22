// 출퇴근 상태 전이의 **단일 착지점** (#208 · #285) — docs/ATTENDANCE_LEAVE_DESIGN.md §4.1
//
// 라우트·cron·Focus 연동이 각자 attendance_days 를 고치면, 어느 경로가 롤업을 갱신하고
//   어느 경로가 원장을 안 남겼는지 금방 갈라진다(taskTransition 을 만든 이유와 같다).
//   그래서 상태를 바꾸는 길은 이 파일의 clockIn/breakStart/breakEnd/clockOut/applyAdminFix 다섯 + 사무실 밖 사유 setPlaceReason 이다.
//
// 규칙
//   ① 모든 전이는 **원장(attendance_events) 추가 → 롤업 재계산 → AuditLog → broadcast** 를 한 함수 안에서 한다.
//   ② 근무·휴게 누계는 컬럼을 더하지 않고 **원장을 다시 접어서**(recomputeDay) 만든다.
//      더하기로 관리하면 정정 한 번에 어긋나고, 어긋난 뒤에는 무엇이 맞는지 알 방법이 없다.
//   ③ 하루의 경계는 **워크스페이스 타임존**이다. 서버 UTC 로 자르면 자정 무렵 출근이 어제에 붙는다.
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const {
  AttendanceDay, AttendanceEvent, Business, User, FocusSession,
} = require('../models');
const { dateStrInTz, ymd, addDaysStr, startOfDayInTz } = require('../utils/datetime');

// 라우트가 아닌 경로(cron·Focus 연동)에서도 broadcast 해야 한다 — taskTransition 과 같은 방식.
/** 시스템이 본인 대신 찍은 출근 — 알림 창·30분 되돌리기를 같이 쓴다(업무 시작 · 사무실에서 앱 열기). */
const AUTO_IN_SOURCES = ['auto_focus', 'auto_office'];
function getIO() { return global.__planqIo || null; }

async function workspaceTz(businessId) {
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
  return biz?.timezone || 'Asia/Seoul';
}

/** 워크스페이스 tz 기준 '오늘' (YYYY-MM-DD) */
async function todayFor(businessId, at = new Date()) {
  return dateStrInTz(at, await workspaceTz(businessId));
}

// ─── 롤업 재계산 ────────────────────────────────────────────────
// 원장을 시간순으로 훑으며 근무 스팬과 휴게 스팬을 접는다. 진행 중인 스팬(아직 닫히지 않은
//   clock_in / break_start)은 **누계에 넣지 않는다** — 화면이 "지금까지 몇 시간" 을 보여줄 때는
//   저장된 누계 + 진행 중 경과를 그 순간 더한다(§5.1 today). 저장값에 미완 스팬을 섞으면
//   두 번 세거나, 재계산할 때마다 값이 흔들린다.
function foldEvents(events) {
  // 무효 처리된 기록은 계산에서 뺀다(행은 남아 있다 — models/AttendanceEvent.superseded_at 주석).
  events = (events || []).filter((e) => !e.superseded_at);
  let work = 0, brk = 0;
  let workOpen = null, breakOpen = null;
  let firstIn = null, lastOut = null;
  for (const e of events) {
    const at = new Date(e.at).getTime();
    if (e.kind === 'clock_in') {
      if (!firstIn) firstIn = e.at;
      if (workOpen === null) workOpen = at;
    } else if (e.kind === 'break_start') {
      if (workOpen !== null) { work += Math.max(0, at - workOpen); workOpen = null; }
      if (breakOpen === null) breakOpen = at;
    } else if (e.kind === 'break_end') {
      if (breakOpen !== null) { brk += Math.max(0, at - breakOpen); breakOpen = null; }
      if (workOpen === null) workOpen = at;
    } else if (e.kind === 'clock_out') {
      if (workOpen !== null) { work += Math.max(0, at - workOpen); workOpen = null; }
      // 휴게 중 퇴근 — 휴게도 그 시점에 닫는다(§4.1 "휴게 중 퇴근 허용")
      if (breakOpen !== null) { brk += Math.max(0, at - breakOpen); breakOpen = null; }
      lastOut = e.at;
    }
  }
  return {
    work_total_sec: Math.floor(work / 1000),
    break_total_sec: Math.floor(brk / 1000),
    first_in: firstIn,
    // ★ 재출근하면 clock_out_at 은 NULL 로 돌아간다. "퇴근 시각" 을 보는 곳은 이 값 하나만 봐야 하고,
    //   그 정본은 항상 원장의 **마지막 clock_out 이 아직 열린 스팬보다 뒤인가** 로 정해진다.
    last_out: workOpen === null && breakOpen === null ? lastOut : null,
    work_open: workOpen,
    break_open: breakOpen,
  };
}

/** 원장에서 하루를 다시 만든다. 정정도 이 함수로만 반영된다. */
async function recomputeDay(dayId, t = null) {
  const day = await AttendanceDay.findByPk(dayId, { transaction: t, lock: t ? t.LOCK.UPDATE : undefined });
  if (!day) return null;
  const events = await AttendanceEvent.findAll({
    // 스코프: attendance_day_id 는 이미 한 워크스페이스·한 사람의 하루에 묶인 자식이다(격리 상위 보장).
    where: { attendance_day_id: dayId, superseded_at: null },
    order: [['at', 'ASC'], ['id', 'ASC']],
    transaction: t,
  });
  const f = foldEvents(events);
  const state = f.break_open !== null ? 'on_break' : (f.work_open !== null ? 'working' : 'done');
  // 장소 롤업 — place 가 NULL 이 아닌 살아 있는 첫 clock_in(자정 분할 NULL 뒤 아침 재출근이 판정되게 · Fable F2).
  const placed = events.find((e) => e.kind === 'clock_in' && e.place);
  await day.update({
    place: placed ? placed.place : null,
    place_reason: placed ? placed.place_reason : null,
    place_reason_due: placed ? !!placed.place_reason_due : null,
    state,
    clock_in_at: f.first_in || day.clock_in_at,
    clock_out_at: f.last_out,
    break_started_at: f.break_open !== null ? new Date(f.break_open) : null,
    work_total_sec: f.work_total_sec,
    break_total_sec: f.break_total_sec,
  }, { transaction: t });
  return day;
}

/**
 * "지금까지 몇 시간" — 저장된 누계에 **아직 닫히지 않은 스팬의 경과**를 얹어 돌려준다.
 * 저장값에 미완 스팬을 섞지 않는 이유는 recomputeDay 주석 참조(두 번 세는 것을 막는다).
 * 열린 스팬의 시작 시각은 롤업만 봐서는 알 수 없으므로 원장을 한 번 접는다.
 */
async function liveTotals(day, now = Date.now()) {
  const base = { work_sec: Number(day.work_total_sec || 0), break_sec: Number(day.break_total_sec || 0) };
  if (day.state === 'done') return base;
  const events = await AttendanceEvent.findAll({
    // 스코프: attendance_day_id 자체가 한 워크스페이스·한 사람의 하루다(상위에서 격리 검사됨).
    where: { attendance_day_id: day.id, superseded_at: null },
    order: [['at', 'ASC'], ['id', 'ASC']],
  });
  const f = foldEvents(events);
  if (f.work_open !== null) base.work_sec += Math.max(0, Math.floor((now - f.work_open) / 1000));
  if (f.break_open !== null) base.break_sec += Math.max(0, Math.floor((now - f.break_open) / 1000));
  return base;
}

// ─── 공통 전이 ──────────────────────────────────────────────────
async function appendEvent({ day, kind, at, source, actorUserId, fixReason, place }, t) {
  return AttendanceEvent.create({
    // 장소(docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §2.4) — place 가 없으면 전부 NULL(판정 안 함).
    place: place ? place.place : null,
    office_network_id: place ? (place.office_network_id || null) : null,
    place_reason: place ? (place.place_reason || null) : null,
    place_reason_due: place ? !!place.place_reason_due : null,
    business_id: day.business_id,
    user_id: day.user_id,
    attendance_day_id: day.id,
    kind,
    at,
    source: source || 'user',
    actor_user_id: actorUserId,
    fix_reason: fixReason || null,
  }, { transaction: t });
}

function broadcast(day) {
  const io = getIO();
  if (!io) return;
  try {
    // ★ 수치는 싣지 않는다 — 이 이벤트는 워크스페이스 전원에게 간다(§6 동료는 뱃지만 본다).
    //   근무시간·출퇴근 시각이 payload 에 섞이면 권한 검사를 우회해 전파된다.
    io.to(`business:${day.business_id}`).emit('attendance:updated', {
      user_id: day.user_id, work_date: ymd(day.work_date), state: day.state,
    });
  } catch (e) { console.warn('[attendance broadcast]', e.message); }
}

// ★ 감사 기록은 **한 입구로만** 쓴다(services/auditService).
//   여기서 AuditLog.create 를 직접 부르던 동안 이 경로의 행에는 보관 스탬프(retain_until)가
//   안 붙었다 — 다른 행은 플랜 기간이 지나면 정리되는데 이 행들만 영구 보관으로 남는다.
//   헬스체크 [retention] 항목이 그것을 잡았다(2026-09-05: attendance.clock_in 1건).
async function audit({ action, day, actorUserId, oldValue, newValue }) {
  const { createAuditLog } = require('./auditService');
  createAuditLog({
    action,
    targetType: 'attendance_day',
    targetId: day.id,
    userId: actorUserId,
    businessId: day.business_id,
    oldValue: oldValue || null,
    newValue: newValue || null,
  });
}

/**
 * 하루 row 를 잠금과 함께 가져온다. 없으면 null.
 * 이중 클릭·모바일 재전송이 두 개의 출근을 만들지 못하게 모든 전이가 이 잠금을 지난다.
 */
async function lockDay({ businessId, userId, workDate }, t) {
  return AttendanceDay.findOne({
    where: { business_id: businessId, user_id: userId, work_date: workDate },
    transaction: t, lock: t.LOCK.UPDATE,
  });
}

class AttendanceError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

/**
 * 출근. 미출근이면 row 생성, 퇴근 상태면 재출근(유연근무 — 저녁에 다시 일하는 경우).
 * 이미 근무/휴게 중이면 400 already_working.
 */
async function clockIn({ businessId, userId, actorUserId, source = 'user', at = new Date(), fixReason, place }) {
  const workDate = await todayFor(businessId, at);
  // 사무실 네트워크 판정 — 사람이 낸 출근(버튼·묻는 창·업무 시작)만. 주소는 요청 문맥에서 이 사람 것일 때만 얻는다.
  //   판정이 실패해도 출근은 그대로(부가 기능이 본 기능을 죽이지 않는다).
  if (place === undefined && (source === 'user' || AUTO_IN_SOURCES.includes(source))) {
    place = await OFFICE().judgeCurrent({ businessId, userId, kind: 'in' }).catch((e) => { console.warn('[attendance office judge]', e.message); return null; });
  }
  const t = await sequelize.transaction();
  try {
    let day = await lockDay({ businessId, userId, workDate }, t);
    if (day && (day.state === 'working' || day.state === 'on_break')) {
      throw new AttendanceError('already_working');
    }
    if (!day) {
      day = await AttendanceDay.create({
        business_id: businessId, user_id: userId, work_date: workDate,
        state: 'working', clock_in_at: at,
      }, { transaction: t });
    }
    await appendEvent({ day, kind: 'clock_in', at, source, actorUserId, fixReason, place }, t);
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    if (place && place.place === 'outside') await OFFICE().recordSighting({ businessId, userId, workDate, cidr: place._cidr });
    await audit({ action: 'attendance.clock_in', day, actorUserId, newValue: { work_date: workDate, source, ...(place ? { place: place.place } : {}) } });
    broadcast(day);
    void require('./attendanceArrival').settle({ businessId, userId, what: 'arrival' });   // «도착하셨나요?» 알림 읽음
    return day;
  } catch (err) { await t.rollback(); throw err; }
}

async function breakStart({ businessId, userId, actorUserId, source = 'user', at = new Date() }) {
  const workDate = await todayFor(businessId, at);
  const t = await sequelize.transaction();
  try {
    const day = await lockDay({ businessId, userId, workDate }, t);
    if (!day || day.state !== 'working') throw new AttendanceError('not_working');
    await appendEvent({ day, kind: 'break_start', at, source, actorUserId }, t);
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    await audit({ action: 'attendance.break_start', day, actorUserId });
    broadcast(day);
    // 연동 C — 휴게 시작이면 진행 중인 업무 몰입도 같이 멈춘다. 재개는 자동으로 하지 않는다
    //   (업무 재개는 명시 행동이라는 Focus 의 기존 철학).
    await pauseActiveFocus(userId).catch(() => null);
    return day;
  } catch (err) { await t.rollback(); throw err; }
}

async function breakEnd({ businessId, userId, actorUserId, source = 'user', at = new Date() }) {
  const workDate = await todayFor(businessId, at);
  const t = await sequelize.transaction();
  try {
    const day = await lockDay({ businessId, userId, workDate }, t);
    if (!day || day.state !== 'on_break') throw new AttendanceError('not_on_break');
    await appendEvent({ day, kind: 'break_end', at, source, actorUserId }, t);
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    await audit({ action: 'attendance.break_end', day, actorUserId });
    broadcast(day);
    return day;
  } catch (err) { await t.rollback(); throw err; }
}

async function clockOut({ businessId, userId, actorUserId, source = 'user', at = new Date(), workDate: forcedDate }) {
  const workDate = forcedDate || await todayFor(businessId, at);
  // 자동 마감이 끊을 세션의 경계(다음 자정) — 트랜잭션 전에 읽는다(commit 뒤에 실패하면 닫힌 것을 «실패» 로 센다).
  const nextMidnight = source === 'auto_close'
    ? startOfDayInTz(addDaysStr(workDate, 1), await workspaceTz(businessId))
    : null;
  // 퇴근 장소 — «퇴근도 확인» 을 켰을 때 사람이 누른 퇴근만(표시용 · 롤업에는 안 씀).
  const place = source === 'user'
    ? await OFFICE().judgeCurrent({ businessId, userId, kind: 'out' }).catch(() => null)
    : null;
  const t = await sequelize.transaction();
  try {
    const day = await lockDay({ businessId, userId, workDate }, t);
    if (!day || day.state === 'done') throw new AttendanceError('not_working');
    await appendEvent({ day, kind: 'clock_out', at, source, actorUserId, place }, t);
    if (source === 'auto_close') await day.update({ auto_closed: true }, { transaction: t });
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    await audit({ action: 'attendance.clock_out', day, actorUserId, newValue: { source, at } });
    broadcast(day);
    void require('./attendanceArrival').settle({ businessId, userId, what: 'leave' });   // «퇴근하셨어요?» 알림 읽음
    // 연동 B — 퇴근했으면 켜져 있던 몰입 세션도 닫는다. 안 닫으면 밤새 켜진 세션이
    //   다음 날 업무시간으로 잡힌다.
    // ★ 자동 마감(cron)은 **그 날에 시작한 세션만** 끊는다(2026-10-22 Fable 자정 분할 판정).
    //   범위 없이 끊으면 00:05 cron 이 어제를 닫으며 00:02 에 새로 시작한 오늘 세션까지 죽였다.
    //   사람이 누른 퇴근은 종전대로 전부.
    const stopOpts = nextMidnight ? { businessId, startedBefore: nextMidnight } : {};
    await stopActiveFocus(userId, 'clock_out', stopOpts).catch(() => null);
    return day;
  } catch (err) { await t.rollback(); throw err; }
}

/**
 * 열린 하루를 닫기만 한다 — 업무 측정(FocusSession)은 건드리지 않는다.
 *   «출퇴근 안 함» 으로 바꿀 때(services/attendanceTracking.setTracked) 쓴다. clockOut() 은 범위 없이 stopActiveFocus 를 불러
 *   다른 워크스페이스 업무 측정까지 끊는다(Fable 설계 판정 1). source admin_fix + 고정 사유. 이미 닫혔으면 null.
 */
async function closeOpenDayQuietly({ dayId, at, actorUserId, fixReason }) {
  const t = await sequelize.transaction();
  try {
    const day = await AttendanceDay.findByPk(dayId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!day || (day.state !== 'working' && day.state !== 'on_break')) { await t.rollback(); return null; }
    const before = { state: day.state, work_total_sec: day.work_total_sec };
    await appendEvent({ day, kind: 'clock_out', at, source: 'admin_fix', actorUserId, fixReason }, t);
    if (actorUserId !== day.user_id) await day.update({ admin_fixed: true }, { transaction: t });
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    await audit({ action: 'attendance.admin_fix', day, actorUserId, oldValue: before,
      newValue: { state: day.state, work_total_sec: day.work_total_sec, fix_reason: fixReason, at } });
    broadcast(day);
    return day;
  } catch (err) { await t.rollback().catch(() => null); throw err; }
}

/**
 * 관리자 정정 — 원장에 admin_fix event 들을 얹고 다시 접는다. 기존 row 는 고치지 않는다.
 * events: [{kind, at}] · fixReason 필수.
 */
async function applyAdminFix({ dayId, events, fixReason, actorUserId, place: placeOverride }) {
  if (!fixReason) throw new AttendanceError('fix_reason_required');
  if (!Array.isArray(events) || !events.length) throw new AttendanceError('events_required');
  const t = await sequelize.transaction();
  try {
    const day = await AttendanceDay.findByPk(dayId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!day) throw new AttendanceError('not_found', 404);
    const before = { work_total_sec: day.work_total_sec, break_total_sec: day.break_total_sec, state: day.state };

    // 제출된 것은 **그날의 확정 타임라인**이다. 덧붙이기가 아니다 —
    //   잘못 찍힌 퇴근을 무를 방법이 없으면 정정이라는 말이 성립하지 않는다.
    const parsed = [];
    for (const e of events) {
      if (!['clock_in', 'break_start', 'break_end', 'clock_out'].includes(e.kind)) {
        throw new AttendanceError('invalid_kind');
      }
      const at = new Date(e.at);
      if (Number.isNaN(at.getTime())) throw new AttendanceError('invalid_at');
      parsed.push({ kind: e.kind, at });
    }
    parsed.sort((a, b) => a.at - b.at);
    // 하루는 출근으로 시작해야 한다 — 출근 없는 타임라인은 근무 스팬이 열리지 않아 0h 가 된다.
    //   조용히 0 을 만들지 말고 거절해서, 관리자가 무엇이 빠졌는지 알게 한다.
    if (parsed[0].kind !== 'clock_in') throw new AttendanceError('timeline_must_start_with_clock_in');

    // 장소는 시각 정정으로 바뀌지 않는다(Fable F6) — 무효로 만들기 전 «판정된 살아 있는 첫 출근» 의 장소를 새 첫 출근에 싣는다.
    //   덮어쓰기는 남(관리자)이 고칠 때만 받는다 — 본인 수정·승인 반영(actor = 요청자)은 늘 복사.
    const judged = await AttendanceEvent.findOne({
      where: { attendance_day_id: day.id, superseded_at: null, kind: 'clock_in', place: { [Op.ne]: null } },
      order: [['at', 'ASC'], ['id', 'ASC']], transaction: t,
    });
    let carry = judged ? {
      place: judged.place, office_network_id: judged.office_network_id, place_reason: judged.place_reason, place_reason_due: judged.place_reason_due,
    } : null;
    if (placeOverride !== undefined && actorUserId !== day.user_id) carry = OFFICE().adminPlace(placeOverride, carry);
    // 기존 기록은 지우지 않고 무효로 표시한다(무엇이 원래였는지 남는다).
    await AttendanceEvent.update(
      { superseded_at: new Date() },
      { where: { attendance_day_id: day.id, superseded_at: null }, transaction: t },
    );
    let firstIn = true;
    for (const e of parsed) {
      const pl = e.kind === 'clock_in' && firstIn ? carry : null;
      if (e.kind === 'clock_in') firstIn = false;
      await appendEvent({ day, kind: e.kind, at: e.at, source: 'admin_fix', actorUserId, fixReason, place: pl }, t);
    }
    // «관리자 정정» 표시는 남이 고쳤을 때만 — 본인 수정은 attendance_fix_requests 가 «본인 수정» 으로 보여 준다
    //   (docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md §5). 승인으로 반영될 때도 actor 는 요청자다.
    if (actorUserId !== day.user_id) await day.update({ admin_fixed: true }, { transaction: t });
    else if (day.auto_closed && !day.close_confirmed_at) await day.update({ close_confirmed_at: new Date() }, { transaction: t });
    await recomputeDay(day.id, t);
    await t.commit();
    await day.reload();
    await audit({
      action: 'attendance.admin_fix', day, actorUserId,
      oldValue: before,
      newValue: { work_total_sec: day.work_total_sec, break_total_sec: day.break_total_sec, state: day.state, fix_reason: fixReason,
        ...(judged || carry ? { place: day.place, place_reason: day.place_reason } : {}) },
    });
    broadcast(day);
    return day;
  } catch (err) { await t.rollback(); throw err; }
}

// ─── Focus 연동 (§2.1) ──────────────────────────────────────────
/**
 * 살아 있는(active/paused) 포커스 세션을 닫는다.
 * opts.businessId — 그 워크스페이스 세션만 닫는다(2026-10-15 Fable 판정). 범위 없는 stop 은 ws A 의 일로
 *   ws B 에서 막 시작한 세션을 죽인다. 퇴근(clockOut)은 사람 단위라 범위 없이 부른다(종전 동작).
 * opts.broadcast — 요청 없는 경로(되돌리기·cron)에서 본인 기기·업무 화면에 알린다.
 */
async function stopActiveFocus(userId, reason, opts = {}) {
  const where = { user_id: userId, state: { [Op.in]: ['active', 'paused'] } };
  if (opts.businessId) where.business_id = opts.businessId;
  // opts.startedBefore — 그 시각 전에 시작한 세션만(자동 마감이 다음 날 세션을 끊지 않게).
  if (opts.startedBefore) where.started_at = { [Op.lt]: opts.startedBefore };
  const s = await FocusSession.findOne({ where });
  if (!s) return null;
  let extraPause = 0;
  if (s.state === 'paused' && s.paused_at) {
    extraPause = Math.max(0, Math.floor((Date.now() - new Date(s.paused_at).getTime()) / 1000));
  }
  await s.update({
    state: 'stopped', ended_at: new Date(),
    pause_total_sec: s.pause_total_sec + extraPause, paused_at: null,
    end_reason: reason,
  });
  if (s.task_id) {
    const { recomputeActualHours } = require('./taskActualHours');
    await recomputeActualHours(s.task_id).catch(() => null);
  }
  if (opts.broadcast) {
    const fb = require('./focusBroadcast');
    const io = getIO();
    fb.broadcastFocusIo(io, userId, { state: 'stopped', task_id: s.task_id });
    await fb.broadcastTaskUpdateIo(io, s.task_id);
  }
  return s;
}

async function pauseActiveFocus(userId) {
  const s = await FocusSession.findOne({ where: { user_id: userId, state: 'active' } });
  if (!s) return null;
  await s.update({ state: 'paused', paused_at: new Date(), auto_paused: true });
  return s;
}

/**
 * 연동 A — 업무 몰입을 시작하면 출근도 같이 찍는다.
 * 실패해도 절대 throw 하지 않는다: 근태 때문에 업무 시작이 막히면 안 된다(부가 기능이 본 기능을 죽이는 형태).
 */
async function autoClockInOnFocus({ businessId, userId }) {
  try {
    // 근태·휴가 기능이 꺼진 워크스페이스는 근무 기록을 만들지 않는다(services/modules).
    if (!(await require('./modules').moduleOnFor(businessId, 'attendance'))) return null;
    // 이 워크스페이스에서 «출퇴근 안 함» 인 사람은 업무를 시작해도 출근을 찍지 않는다(services/attendanceTracking).
    if (!(await require('./attendanceTracking').isTracked(businessId, userId))) return null;
    // 자정을 넘겨 일하던 중이면 어제를 24:00 에 닫고 오늘을 00:00 에 연다 — 그 뒤엔 아래가 «이미 근무중» 으로 끝난다.
    await ensureMidnightSplit({ businessId, userId }).catch((e) => console.warn('[attendance midnight split]', e.message));
    const u = await User.findByPk(userId, { attributes: ['id', 'auto_clock_in_on_focus'] });
    if (!u || u.auto_clock_in_on_focus === false) return null;
    const workDate = await todayFor(businessId);
    const existing = await AttendanceDay.findOne({
      where: { business_id: businessId, user_id: userId, work_date: workDate },
    });
    // 이미 근무중·휴게중이면 할 일이 없다.
    if (existing && (existing.state === 'working' || existing.state === 'on_break')) return null;
    // ★ 퇴근한 뒤라도 **다시 일을 시작하면 근무중이 된다.**
    //   처음엔 "퇴근을 눌렀는데 업무 하나 건드렸다고 되살아나면 안 된다" 고 막아뒀는데,
    //   그 결과 업무를 진행 중인데 화면은 '퇴근' 인 모순이 남았다
    //   (운영: "업무중인데 그냥 퇴근상태 그대로고, 근무한걸로 나와야지").
    //   일을 하고 있다는 사실이 도장보다 강한 신호다 — 유연근무라 저녁 재근무도 정상이고,
    //   재출근은 원장에 clock_in 으로 남아 나중에 무슨 일이 있었는지 그대로 읽힌다.
    return await clockIn({ businessId, userId, actorUserId: userId, source: 'auto_focus' });
  } catch (e) {
    console.warn('[attendance auto clock-in]', e.message);
    return null;
  }
}

// ─── 자정 분할 (docs/ATTENDANCE_MIDNIGHT_SPLIT_DESIGN.md · 2026-10-22 Fable DESIGN-READY) ───
// Irene: «12시가 지나면 미출근 상태가 되는 거야? 그냥 12시에 퇴근 찍히고 다시 출근하는 걸로 기록할 수 없어?»
//   하루 = work_date 한 행이라 0시가 되면 오늘 행이 없어 «미출근» 이었다. 자정을 넘겨 **업무 측정이 살아 있는**
//   사람만 어제를 24:00 에 닫고 오늘을 00:00 에 연다(source auto_midnight). 출근 버튼만 누르고 측정 없이 밤을
//   넘긴 사람은 퇴근 누락과 구별할 수 없어 종전 자동 마감(정정 경로가 있다).

/**
 * 자정을 넘겨 일하고 있는가 — ① 지금 살아 있는 세션(active · 마지막 활동이 유예 안) ∧
 * ② 자정을 걸친 세션(같은 워크스페이스·사람, ①과 같아도 된다 — 업무 전환으로 00:02 에 바뀐 사람도 잡힌다).
 * ②가 없으면 버튼 출근 뒤 방치한 어제 행이 00:02 에 새로 시작한 사람 때문에 23:00~00:00 근무가 된다.
 */
async function stillWorkingAcrossMidnight({ businessId, userId, midnight, now = new Date() }) {
  const graceFrom = new Date(now.getTime() - FocusSession.GRACE_SEC * 1000);
  const alive = await FocusSession.findOne({
    where: {
      business_id: businessId, user_id: userId, state: 'active',
      last_activity_at: { [Op.gte]: graceFrom },
    },
    attributes: ['id'],
  });
  if (!alive) return false;
  // ★ 자정에 실제로 활동 중이었어야 한다(마지막 활동 ≥ 자정 − 유예). ended_at 만 보면 어제 낮에 멈춘 채
  //   cron 이 아직 못 치운 좀비 세션(ended_at NULL)도 «걸쳤다» 가 되어 00:02 에 새로 시작한 사람까지 분할된다.
  const spanned = await FocusSession.findOne({
    where: {
      business_id: businessId, user_id: userId,
      started_at: { [Op.lt]: midnight },
      last_activity_at: { [Op.gte]: new Date(midnight.getTime() - FocusSession.GRACE_SEC * 1000) },
      [Op.or]: [{ ended_at: null }, { ended_at: { [Op.gte]: midnight } }],
    },
    attributes: ['id'],
  });
  return !!spanned;
}

/**
 * 어제 행이 근무중이고 아직 일하고 있으면 한 트랜잭션에서 어제 clock_out(24:00) + 오늘 clock_in(00:00).
 *   ★ clockOut() 을 부르지 않는다 — 거기 붙은 stopActiveFocus 가 업무 측정을 끊는다.
 *   휴게 중(on_break)은 분할하지 않는다(00:00 에 근무로 바꾸는 것이 더 큰 거짓). 두 번째 실행은 no-op.
 *   돌려주는 값: 분할했으면 { yesterday, today }, 아니면 null.
 */
async function ensureMidnightSplit({ businessId, userId, now = new Date() }) {
  const tz = await workspaceTz(businessId);
  const today = dateStrInTz(now, tz);
  const yesterday = addDaysStr(today, -1);
  // 잠그기 전 가벼운 확인 — 대부분의 호출(/today·업무 시작)은 여기서 끝난다.
  const peek = await AttendanceDay.findOne({
    where: { business_id: businessId, user_id: userId, work_date: yesterday },
    attributes: ['id', 'state'],
  });
  if (!peek || peek.state !== 'working') return null;
  // «출퇴근 안 함» 인 사람은 오늘 행을 새로 열지 않는다 — 어제 열린 행은 자동 마감이 닫는다(services/attendanceTracking).
  if (!(await require('./attendanceTracking').isTracked(businessId, userId))) return null;
  const midnight = startOfDayInTz(today, tz);
  if (!(await stillWorkingAcrossMidnight({ businessId, userId, midnight, now }))) return null;

  const t = await sequelize.transaction();
  let yDay; let tDay;
  try {
    yDay = await lockDay({ businessId, userId, workDate: yesterday }, t);
    if (!yDay || yDay.state !== 'working') { await t.rollback(); return null; }
    tDay = await lockDay({ businessId, userId, workDate: today }, t);
    await appendEvent({ day: yDay, kind: 'clock_out', at: midnight, source: 'auto_midnight', actorUserId: userId }, t);
    await recomputeDay(yDay.id, t);
    if (!tDay) {
      tDay = await AttendanceDay.create({
        business_id: businessId, user_id: userId, work_date: today,
        state: 'working', clock_in_at: midnight,
      }, { transaction: t });
      await appendEvent({ day: tDay, kind: 'clock_in', at: midnight, source: 'auto_midnight', actorUserId: userId }, t);
      await recomputeDay(tDay.id, t);
    }
    await t.commit();
  } catch (err) {
    await t.rollback().catch(() => null);
    // 오늘 행 생성이 unique 에 걸렸다 = cron 과 요청이 동시에 왔고 상대가 이겼다. 재시도하지 않는다.
    if (err && err.name === 'SequelizeUniqueConstraintError') return null;
    // 없는 행에 건 잠금(간격 잠금)끼리 부딪혀도 같은 뜻이다 — 상대 트랜잭션이 분할을 끝낸다.
    if (err && /Deadlock found/i.test(err.message || '')) return null;
    throw err;
  }
  await yDay.reload();
  await tDay.reload();
  await audit({
    action: 'attendance.midnight_split', day: tDay, actorUserId: userId,
    oldValue: { attendance_day_id: yDay.id, work_date: yesterday },
    newValue: { attendance_day_id: tDay.id, work_date: today, at: midnight },
  });
  broadcast(yDay);
  broadcast(tDay);
  return { yesterday: yDay, today: tDay };
}

/** 되돌릴 수 있는 창 — 30분. 그 뒤엔 이미 하루의 일부라 정정(관리자)의 영역이다. */
const AUTO_UNDO_WINDOW_MS = 30 * 60 * 1000;

/**
 * "업무를 시작해서 출근으로 기록했다" 를 화면에 알릴 재료.
 * 되돌릴 수 있는지까지 같이 판정한다 — 버튼을 띄울지 화면이 다시 계산하지 않게.
 */
async function autoClockInNotice(day) {
  try {
    const events = await AttendanceEvent.findAll({
      // 스코프: attendance_day_id 는 한 워크스페이스·한 사람의 하루다(상위에서 격리 검사됨).
      where: { attendance_day_id: day.id, superseded_at: null },
      order: [['at', 'ASC'], ['id', 'ASC']],
      attributes: ['id', 'kind', 'at', 'source'],
    });
    if (!events.length) return null;
    const last = events[events.length - 1];
    if (last.kind !== 'clock_in' || !AUTO_IN_SOURCES.includes(last.source)) return null;
    const age = Date.now() - new Date(last.at).getTime();
    // ★ 2026-09-07 — **되돌릴 수 있는 동안만 묻는다.**
    //   여태 이 판정에 시간 제한이 없어서, 자동 출근 하나가 그날 마지막 이벤트로 남아 있는 한
    //   `/api/attendance/today` 가 **하루 종일** 같은 알림을 내려줬다. 화면이 그 모달을 못 그리는
    //   상태(사이드바 접힘·닫힌 드로어 안)에 있으면 "확인" 이 기록되지 않아, 몇 시간 뒤 렌더 분기가
    //   바뀌는 순간 아무 맥락 없이 튀어나온다 — 사용자에게는 "누른 적도 없는데 왜 뜨지" 다
    //   (Irene 2026-09-07. 운영 실측: 12:30:36 자동 출근 1건이 오후 내내 대기 중이었다).
    //   30분이 지나면 되돌리기가 없어 물을 것도 없다. 그 뒤의 정보는 위젯의 '근무중 · 출근 시각'과
    //   근태 페이지 타임라인의 '자동 출근'(source=auto_focus)이 계속 들고 있다.
    if (age > AUTO_UNDO_WINDOW_MS) return null;
    return {
      source: last.source,
      at: last.at,
      // 되돌리기는 **자동 출근 하나뿐일 때**만. 사용자가 휴게·퇴근을 눌렀다면 그건 되돌리기가 아니다.
      can_undo: events.length === 1 && age <= AUTO_UNDO_WINDOW_MS,
    };
  } catch (e) {
    console.warn('[attendance auto notice]', e.message);
    return null;
  }
}

/**
 * 자동 출근 취소. 하루 기록 자체를 지워 '미출근' 으로 되돌린다(미출근 = row 없음).
 * ★ 지운 사실은 AuditLog 에 남긴다 — 원장이 사라지므로 여기에라도 흔적이 있어야
 *   나중에 "그날 왜 비어 있나" 를 설명할 수 있다.
 */
async function undoAutoClockIn({ businessId, userId }) {
  const workDate = await todayFor(businessId);
  const day = await AttendanceDay.findOne({
    where: { business_id: businessId, user_id: userId, work_date: workDate },
  });
  if (!day) throw new AttendanceError('not_found', 404);
  const notice = await autoClockInNotice(day);
  if (!notice || !notice.can_undo) throw new AttendanceError('cannot_undo');

  const snapshot = { work_date: ymd(day.work_date), clock_in_at: day.clock_in_at, source: notice.source };
  await AttendanceEvent.destroy({ where: { attendance_day_id: day.id } });
  await day.destroy();
  await OFFICE().dropSightings({ businessId, userId, workDate: ymd(day.work_date) });
  // 같은 입구로 — 보관 스탬프가 붙는다(위 audit() 주석 참조).
  require('./auditService').createAuditLog({
    action: 'attendance.undo_auto_clock_in',
    targetType: 'attendance_day',
    targetId: day.id,
    userId,
    businessId,
    oldValue: snapshot,
    newValue: null,
  });
  // ★ 2026-10-15 (Fable 판정) — 출근을 무르면 그 워크스페이스의 업무 측정도 끝낸다.
  //   «업무 진행 중 = 근무중» 의 역이다. 그대로 두면 미출근인데 타이머가 돌고(운영 세션 236 — 2h40m),
  //   «재개» 가 말없이 출근을 다시 찍어 취소가 무효가 된다. 멈춤(paused)도 아니다 — 근태 행 없는 paused 는
  //   날을 넘겨 남는 좀비가 된다. 업무 상태(in_progress)와 측정된 초는 그대로(퇴근과 같다).
  //   «시간은 재고 출근은 안 찍기» 는 설정 auto_clock_in_on_focus 의 일이다.
  await stopActiveFocus(userId, 'undo_clock_in', { businessId, broadcast: true }).catch((e) => {
    console.warn('[attendance undo → focus stop]', e.message);
  });
  // 화면(다른 기기 포함)이 즉시 미출근으로 돌아가게.
  const io = getIO();
  if (io) {
    try {
      io.to(`business:${businessId}`).emit('attendance:updated', { user_id: userId, work_date: workDate, state: null });
    } catch { /* broadcast 실패가 되돌리기를 무르지는 않는다 */ }
  }
  return day;
}

/**
 * 여섯 번째 전이 — 사무실 밖 출근에 사유(재택·외근·출장)를 고른다 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §3.2 · Fable F6).
 *   하루 잠금 → 첫 판정 출근 무효 → 새 행은 kind·at·source·actor·place·network·due 를 **그대로**, reason 만 → recompute.
 *   source 를 바꾸지 않아 자동 출근 알림·되돌리기 조건(AUTO_IN_SOURCES)이 그대로 산다. admin_fixed 는 세우지 않는다.
 *   본인만 · 오늘·어제만 · 사유가 아직 없을 때만(바꾸는 것은 관리자 정정).
 */
async function setPlaceReason({ dayId, userId, reason }) {
  if (!OFFICE().REASONS.includes(reason)) throw new AttendanceError('invalid_reason');
  const t = await sequelize.transaction();
  let day;
  try {
    day = await AttendanceDay.findByPk(dayId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!day || Number(day.user_id) !== Number(userId)) throw new AttendanceError('not_found', 404);
    if (!OFFICE().reasonWindowOk(ymd(day.work_date), await todayFor(day.business_id))) throw new AttendanceError('reason_window_closed', 409);
    const ev = await AttendanceEvent.findOne({
      where: { attendance_day_id: day.id, superseded_at: null, kind: 'clock_in', place: { [Op.ne]: null } },
      order: [['at', 'ASC'], ['id', 'ASC']], transaction: t,
    });
    if (!ev || ev.place !== 'outside') throw new AttendanceError('not_outside', 409);
    if (ev.place_reason) throw new AttendanceError('reason_already_set', 409);
    await ev.update({ superseded_at: new Date() }, { transaction: t });
    await AttendanceEvent.create({
      business_id: ev.business_id, user_id: ev.user_id, attendance_day_id: ev.attendance_day_id,
      kind: ev.kind, at: ev.at, source: ev.source, actor_user_id: ev.actor_user_id, fix_reason: ev.fix_reason,
      place: ev.place, office_network_id: ev.office_network_id, place_reason: reason, place_reason_due: ev.place_reason_due,
    }, { transaction: t });
    await recomputeDay(day.id, t);
    await t.commit();
  } catch (err) { await t.rollback().catch(() => null); throw err; }
  await day.reload();
  await audit({ action: 'attendance.place_reason', day, actorUserId: userId, newValue: { place_reason: reason } });
  broadcast(day);
  return day;
}

function OFFICE() { return require('./attendanceOffice'); }

module.exports = {
  AttendanceError, setPlaceReason,
  clockIn, breakStart, breakEnd, clockOut, applyAdminFix, closeOpenDayQuietly,
  recomputeDay, foldEvents, liveTotals,
  autoClockInOnFocus, stopActiveFocus, pauseActiveFocus,
  autoClockInNotice, undoAutoClockIn,
  ensureMidnightSplit, stillWorkingAcrossMidnight,
  todayFor, workspaceTz, getIO,
};
