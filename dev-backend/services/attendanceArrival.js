// 근태 «사무실 도착» — 도착 알림 · 사무실에서 앱을 열면 자동 출근 · «퇴근하셨어요?» 알림 한 곳
//   설계: docs/ATTENDANCE_ARRIVAL_DESIGN.md (Fable DESIGN-READY 2026-12-22 · Irene «권고대로 진행해 줘»)
//
// 신호는 둘이고 뜻이 다르다 — 섞지 않는다.
//   ① 아이폰 위젯 요약 · 폰이 뒤에서 하는 확인(onPresenceSignal, §9) — 앱이 잠겨 있어도 OS 가 가끔 부른다 → «기기가 사무실에 있다» → 하루 한 번 **묻는 알림**만. 원장에 쓰지 않는다.
//   ② 화면 요청(/today · visible=1) → 이미 묻는 창이 뜬다 → 푸시 없이 문구만 바꾼다(at_office).
//      본인이 «사무실에서 앱을 열면 자동 출근» 을 켰고 방금 손을 댄 화면(active=1)이면 출근을 찍는다.
//   ★ 숨은 탭의 /today 는 신호가 아니다 — 켜 둔 사무실 PC 가 집에 있는 사람에게 «도착하셨나요» 를 보내고
//     하루 한 번뿐인 알림을 써 버린다. 5분마다 다시 읽는 «켜 둔 화면» 도 사람이 아니라서 active 를 따로 받는다.
// 원 IP·«사무실에서 본 시각» 은 저장하지 않는다. 묻는 조건은 attendancePrompt.promptFor 하나(식을 새로 쓰지 않는다).
const { Op } = require('sequelize');
const {
  AttendanceActivity, AttendanceDay, AttendanceEvent, Business, BusinessMember, FocusSession, Notification, User,
} = require('../models');
const { ymd, addDaysStr } = require('../utils/datetime');
const O = require('./attendanceOffice');
const P = require('./attendancePrompt');

const THROTTLE_MS = 5 * 60 * 1000;
const LEAVE_AFTER_MS = 30 * 60 * 1000;      // 근무 시간대 끝 + 30분
const ENTITY = { arrival: 'attendance_arrival', leave: 'attendance_leave' };
const lastSignal = new Map();               // `${biz}:${user}` → ms (판정 비용 절약 — 하루 1번은 아래 DB 선점이 지킨다)

const A = () => require('./attendanceTransition');   // 전이가 settle 을 부르므로 늦게 읽는다(순환)

const TEXT = {
  arrival: {
    ko: { title: '사무실에 도착하셨나요?', body: '사무실 네트워크에서 접속이 보였어요. 출근을 기록할까요?', cta: '출근 기록' },
    en: { title: 'Are you at the office?', body: 'We saw a connection from your office network. Clock in?', cta: 'Clock in' },
  },
  leave: {
    ko: { title: '퇴근하셨어요?', body: '아직 근무 중으로 기록되고 있어요.', cta: '근태 열기' },
    en: { title: 'Done for the day?', body: "You're still clocked in.", cta: 'Open attendance' },
  },
};
const say = (what, lang) => TEXT[what][lang === 'en' ? 'en' : 'ko'];

/** 이 주소가 지금 이 사람에게 «사무실» 인가 — 도착 기능이 켜진 워크스페이스에서만 참. */
async function atOffice({ businessId, userId, ip }) {
  if (!ip) return false;
  const s = await O.settingsOf(businessId);
  if (s.mode === 'off' || !s.arrival) return false;
  const j = await O.judge({ businessId, userId, ip, kind: 'in' });   // 예외 멤버 = null
  return !!j && j.place === 'office';
}

/** 하루 한 번 자리 잡기 — 영향 행이 1일 때만 참(동시에 와도 하나만 이긴다). */
async function claim({ businessId, userId, workDate, column, now }) {
  const row = await P.findOrCreateRow({ businessId, userId, workDate });
  const [n] = await AttendanceActivity.update({ [column]: now }, { where: { id: row.id, [column]: null } });
  return n === 1;
}

async function send({ what, businessId, userId, workDate, dayId }) {
  const [memberships, biz] = await Promise.all([
    BusinessMember.count({ where: { user_id: userId, removed_at: null } }),
    Business.findByPk(businessId, { attributes: ['name', 'brand_name'] }),
  ]);
  const ws = biz ? (biz.brand_name || biz.name) : null;
  await require('../routes/notifications').notify({
    userId, businessId, eventKind: 'attendance',
    title: (lang) => say(what, lang).title,
    body: (lang) => `${memberships > 1 && ws ? `[${ws}] ` : ''}${say(what, lang).body}`,
    ctaLabel: (lang) => say(what, lang).cta,
    link: '/attendance',
    tag: `attendance-${what}-${businessId}-${workDate}`,
    entityType: ENTITY[what], entityId: dayId || null,
    workspaceName: ws,
    skipChannels: ['email', 'chat', 'kakao', 'whatsapp'],
    suppressEscalation: true,       // 5분 뒤 재알림 메일 없음
    bypassQuiet: 'reminder',        // 본인 근무 알림 — 근무 시작에 묶여 낡은 채 나가지 않게
  });
}

/**
 * 위젯 요약이 왔다 — 사무실이면 «도착하셨나요?» 하루 한 번. 부르는 쪽은 기다리지 않는다. 던지지 않는다.
 * @returns {Promise<string>} 까닭(검사용)
 */
async function onWidgetSignal({ businessId, userId, ip, now = new Date() }) {
  try {
    if (!ip) return 'no_ip';
    const key = `${businessId}:${userId}`;
    if (now.getTime() - (lastSignal.get(key) || 0) < THROTTLE_MS) return 'throttled';
    if (lastSignal.size > 20000) lastSignal.clear();
    lastSignal.set(key, now.getTime());
    if (!(await require('./modules').moduleOnFor(businessId, 'attendance'))) return 'module_off';
    if (!(await atOffice({ businessId, userId, ip }))) return 'not_office';
    const workDate = await A().todayFor(businessId, now);
    const day = await AttendanceDay.findOne({ where: { business_id: businessId, user_id: userId, work_date: workDate }, attributes: ['id'] });
    if (day) return 'has_day';
    const { prompt, prompt_status: st } = await P.promptFor({ businessId, userId, day: null, now });
    if (!prompt) return `not_asking:${st && st.state}`;
    if (!(await claim({ businessId, userId, workDate, column: 'arrival_notified_at', now }))) return 'already';
    await send({ what: 'arrival', businessId, userId, workDate });
    return 'sent';
  } catch (e) {
    console.warn('[attendanceArrival widget]', e.message);
    return 'error';
  }
}

/** 이 사람에게 도착 확인이 켜져 있나 — 폰이 뒤에서 확인할지(열쇠 발급·유지)를 가른다. 주소는 보지 않는다. */
async function enabledFor({ businessId, userId }) {
  if (!(await require('./modules').moduleOnFor(businessId, 'attendance'))) return false;
  const s = await O.settingsOf(businessId);
  if (s.mode === 'off' || !s.arrival) return false;
  if ((await O.exemptSet(businessId)).has(Number(userId))) return false;
  const u = await User.findByPk(userId, { attributes: ['id', 'attendance_prompt_on'] });
  if (!u || u.attendance_prompt_on === false) return false;
  return require('./attendanceTracking').isTracked(businessId, userId);
}

const NEXT_MIN_SEC = 15 * 60;
const NEXT_MAX_SEC = 72 * 3600;
const clampSec = (ms) => Math.min(NEXT_MAX_SEC, Math.max(NEXT_MIN_SEC, Math.ceil(ms / 1000)));

/**
 * 폰이 다음에 언제 물으면 되나(초) — 물을 까닭이 없는 동안 폰을 깨우지 않는다. 묻는 조건은 promptFor 한 벌.
 *   오늘 끝난 일(출근함·이미 알림·쉬는 날·휴가·«오늘은 안 해요»·시간 지남) → 다음 근무일 창 시작.
 */
async function nextAfterSec({ businessId, userId, now = new Date() }) {
  const tz = await P.tzOf(businessId);
  const workDate = await A().todayFor(businessId, now);
  const nextWorkday = async () => {
    for (let i = 1; i <= 7; i += 1) {
      const win = await P.workWindow({ businessId, userId, workDate: addDaysStr(workDate, i), tz });
      if (win) return clampSec(win[0].getTime() - now.getTime());
    }
    return 86400;
  };
  const where = { business_id: businessId, user_id: userId, work_date: workDate };
  if (await AttendanceDay.count({ where })) return nextWorkday();
  if (await AttendanceActivity.count({ where: { ...where, arrival_notified_at: { [Op.ne]: null } } })) return nextWorkday();
  const { prompt_status: st } = await P.promptFor({ businessId, userId, day: null, now });
  if (st.state === 'before') return clampSec(new Date(st.from).getTime() - now.getTime());
  if (st.state === 'snoozed') return clampSec(new Date(st.until).getTime() - now.getTime());
  if (st.state !== 'asking') return nextWorkday();
  const sec = now.getTime() < new Date(st.from).getTime() + 4 * 3600000 ? NEXT_MIN_SEC : 3600;
  return now.getTime() + sec * 1000 > new Date(st.until).getTime() ? nextWorkday() : sec;
}

/**
 * 폰이 뒤에서 확인했다(위젯 없이 · 다음 앱 버전 §9) — 뜻도 하는 일도 위젯 신호와 같다. 다음 확인 시각만 더 준다. 던지지 않는다.
 * @returns {{ enabled:false } | { enabled:true, next_after_sec:number, reason:string }}
 */
async function onPresenceSignal({ businessId, userId, ip, now = new Date() }) {
  try {
    if (!(await enabledFor({ businessId, userId }))) return { enabled: false };
    const reason = await onWidgetSignal({ businessId, userId, ip, now });
    return { enabled: true, next_after_sec: await nextAfterSec({ businessId, userId, now }), reason };
  } catch (e) {
    console.warn('[attendanceArrival presence]', e.message);
    return { enabled: true, next_after_sec: 3600, reason: 'error' };   // 잠깐의 오류로 열쇠를 끊지 않는다
  }
}

/**
 * 보이는 화면의 /today — 오늘 기록이 없을 때만 부른다. 던지지 않는다(실패 = 지금까지와 같은 화면).
 *   active = 방금 사람이 손을 댄 화면인가. 자동 출근은 이때만 — 켜 둔 PC 가 매일 출근을 찍지 않게.
 * @returns {{ at_office:boolean, clocked:object|null, waiting:boolean }}
 *   waiting = 자동 출근을 켰는데 아직 손을 안 댔다 → 화면은 묻는 창 대신 첫 손길을 기다린다.
 */
async function onVisible({ businessId, userId, active = false, now = new Date() }) {
  const none = { at_office: false, clocked: null, waiting: false };
  try {
    if (!(await atOffice({ businessId, userId, ip: O.ipOf(userId) }))) return none;
    const asked = { ...none, at_office: true };
    const u = await User.findByPk(userId, { attributes: ['id', 'attendance_auto_office'] });
    if (!u || !u.attendance_auto_office) return asked;
    // «묻기» 를 꺼 둔 사람도 자동 출근은 따로 켠 것이라 된다 — 시간대·휴일·휴가·«오늘은 안 해요» 는 그대로 지킨다.
    const { prompt } = await P.promptFor({ businessId, userId, day: null, now, ignorePref: true });
    if (!prompt) return asked;
    const workDate = await A().todayFor(businessId, now);
    const row = await P.findOrCreateRow({ businessId, userId, workDate });
    // 방금(15초) 자리를 잡았다 = 다른 창·기기가 지금 찍는 중 — 묻는 창을 띄우지 않고 기다린다
    const pending = { at_office: true, clocked: null, waiting: true };
    if (row.auto_office_at && now.getTime() - new Date(row.auto_office_at).getTime() < 15000) return pending;
    if (row.auto_office_at) return asked;   // 오늘 한 번 찍었다가 되돌렸다 — 다시 찍지 않고 묻는다
    if (!active) return pending;
    if (!(await claim({ businessId, userId, workDate, column: 'auto_office_at', now }))) return pending;
    try {
      const day = await A().clockIn({ businessId, userId, actorUserId: userId, source: 'auto_office', at: now });
      // 되돌린 뒤 위젯이 또 «도착하셨나요?» 를 보내지 않게 오늘 몫을 같이 쓴다
      await AttendanceActivity.update({ arrival_notified_at: now }, { where: { id: row.id, arrival_notified_at: null } });
      return { at_office: true, clocked: day, waiting: false };
    } catch (e) {
      // 못 찍었으면 자리를 돌려준다 — 다음 손길에 다시(다른 기기가 먼저 출근했으면 다음 읽기가 그 기록을 보여 준다)
      await AttendanceActivity.update({ auto_office_at: null }, { where: { id: row.id } });
      throw e;
    }
  } catch (e) {
    console.warn('[attendanceArrival visible]', e.message);
    return none;
  }
}

/** 출근·퇴근이 기록됐다 — 그 일로 보낸 묻는 알림을 읽음으로(다른 기기 종도 같이 내려간다). 던지지 않는다. */
async function settle({ businessId, userId, what }) {
  try {
    const rows = await Notification.findAll({
      where: { user_id: userId, business_id: businessId, event_kind: 'attendance', entity_type: ENTITY[what], read_at: null },
      attributes: ['id'], limit: 20,
    });
    if (!rows.length) return;
    await Notification.update({ read_at: new Date() }, { where: { id: { [Op.in]: rows.map((r) => r.id) } } });
    require('./badgeSync').touchUser(userId);   // 폰 아이콘 숫자
    const io = global.__planqIo || null;
    if (io) rows.forEach((r) => io.to(`user:${userId}`).emit('notification:read', { id: r.id }));
  } catch (e) { console.warn('[attendanceArrival settle]', e.message); }
}

/**
 * «퇴근하셨어요?» — 근태 매시 cron 안(새 cron 없음). 오늘 아직 근무·휴게 중이고 근무 시간대 끝 + 30분이 지난 사람에게 하루 한 번.
 *   퇴근을 대신 찍지 않는다 — 떠난 것을 알 방법이 없다(점심·모바일 데이터·꺼진 폰과 구별 못 함).
 *   onlyUserIds — 검사용 좁히기(개발 검증 중 다른 사람에게 보내지 않게).
 */
async function askLeave(now = new Date(), { onlyUserIds = null } = {}) {
  let sent = 0;
  const open = await AttendanceDay.findAll({
    where: {
      state: { [Op.in]: ['working', 'on_break'] },
      work_date: { [Op.gte]: new Date(now.getTime() - 36 * 3600000).toISOString().slice(0, 10) },
      ...(onlyUserIds ? { user_id: { [Op.in]: onlyUserIds } } : {}),
    },
    attributes: ['id', 'business_id', 'user_id', 'work_date'], limit: 5000,
  });
  const days = await require('./workspaceAlive').filterAliveRows(open);
  for (const d of days) {
    try {
      const businessId = d.business_id; const userId = d.user_id; const workDate = ymd(d.work_date);
      if (!(await require('./modules').moduleOnFor(businessId, 'attendance'))) continue;
      if (workDate !== await A().todayFor(businessId, now)) continue;          // 어제 것은 자동 마감의 일
      const u = await User.findByPk(userId, { attributes: ['id', 'attendance_prompt_on'] });
      if (!u || u.attendance_prompt_on === false) continue;                     // «출근·퇴근 확인 묻기» 를 끈 사람
      if (!(await require('./attendanceTracking').isTracked(businessId, userId))) continue;
      const win = await P.workWindow({ businessId, userId, workDate, tz: await P.tzOf(businessId) });
      if (!win || now.getTime() < win[1].getTime() + LEAVE_AFTER_MS) continue;  // 쉬는 날이면 끝 시각이 없다 — 묻지 않는다
      // 근무 시간대가 끝난 뒤에 (다시) 출근한 사람은 일하러 온 것이다 — 묻지 않는다
      const lateIn = await AttendanceEvent.count({
        where: { attendance_day_id: d.id, kind: { [Op.in]: ['clock_in', 'break_end'] }, superseded_at: null, at: { [Op.gte]: win[1] } },
      });
      if (lateIn) continue;
      const focusing = await FocusSession.count({ where: { user_id: userId, business_id: businessId, state: 'active' } });
      if (focusing) continue;                                                   // 업무 측정 중 = 일하는 중
      if (!(await claim({ businessId, userId, workDate, column: 'leave_asked_at', now }))) continue;
      await send({ what: 'leave', businessId, userId, workDate, dayId: d.id });
      sent += 1;
    } catch (e) { console.warn('[attendanceArrival leave] day', d.id, e.message); }
  }
  return sent;
}

module.exports = { onWidgetSignal, onPresenceSignal, nextAfterSec, enabledFor, onVisible, settle, askLeave, atOffice, TEXT, _lastSignal: lastSignal };
