// 오늘 물을까 — 판정은 서버 한 곳, 화면은 ask 가 있을 때만 띄운다 (docs/MIND_WEATHER_DESIGN.md 2·4-1절)
//   닷새 셈은 «직접 닫은 날» 만: 답한 날 0 으로, 저절로 사라진 날(passed)과 묻지 않은 날은 세지도 끊지도 않는다.
//   날짜 비교가 «같다» 가 아니라 «오늘 이후까지 답했다(>=)» 인 까닭 — 시간대가 다른 두 워크스페이스를 오가면 저쪽 «내일» 에 이미
//   답했을 수 있다. 같음으로 보면 이쪽에서 닫아도 큰 날짜가 남아 계속 다시 묻는다.
'use strict';
const { ymd, todayInTz } = require('../../utils/datetime');
const { MindError } = require('./errors');
const prefs = require('./prefs');

const MISSED_LIMIT = 5;
const GAP_MS = 12 * 60 * 60 * 1000;   // 직전에 물은 지 12시간이 안 됐으면 날짜가 달라도 묻지 않는다
const ACTIONS = ['shown', 'closed', 'passed', 'answered', 'stop', 'keep'];

/** 오늘 출근이 찍혔나 — 출퇴근을 안 쓰는 사람(기능 꺼짐·«출퇴근 안 함»)은 언제나 참 */
async function arrived(ctx, today) {
  if (!(await require('../modules').moduleOnFor(ctx.businessId, 'attendance'))) return true;
  if (!(await require('../attendanceTracking').isTracked(ctx.businessId, ctx.userId))) return true;
  const d = await require('../../models').AttendanceDay.findOne({
    where: { business_id: ctx.businessId, user_id: ctx.userId, work_date: today }, attributes: ['id'],
  });
  return !!d;
}

const doneFor = (p, today) => (p.answered_date && ymd(p.answered_date) >= today) || (p.closed_date && ymd(p.closed_date) >= today);
const stopDue = (p) => p.missed_days >= MISSED_LIMIT && !p.stop_asked_at;

/** @returns {{date, ask: null|'mood'|'stop', answered: boolean}} */
async function today(ctx, now = new Date()) {
  const p = await prefs.started(ctx.userId);
  const date = todayInTz(ctx.tz);
  const answered = !!(p.answered_date && ymd(p.answered_date) >= date);
  let ask = null;
  const recent = p.shown_at && ymd(p.shown_date) !== date && now - new Date(p.shown_at) < GAP_MS;
  if (p.ask_on && !doneFor(p, date) && !recent && await arrived(ctx, date)) ask = stopDue(p) ? 'stop' : 'mood';
  return { date, ask, answered, mode: p.mode };
}

const later = (a, b) => (a && ymd(a) > b ? ymd(a) : b);

/** 화면이 알리는 것 — 무엇을 골랐는지는 받지 않는다. */
async function mark(ctx, { action }, now = new Date()) {
  if (!ACTIONS.includes(action)) throw new MindError('invalid_action');
  const p = await prefs.started(ctx.userId);
  const date = todayInTz(ctx.tz);
  const patch = {};
  const seen = () => { if (ymd(p.shown_date) !== date) { patch.shown_date = date; patch.shown_at = now; } };
  const close = () => { seen(); patch.closed_date = later(p.closed_date, date); };
  if (action === 'shown') seen();
  else if (action === 'answered') { seen(); patch.answered_date = later(p.answered_date, date); patch.missed_days = 0; }
  else if (action === 'stop' || action === 'keep') {
    close(); patch.stop_asked_at = now; patch.missed_days = 0;
    if (action === 'stop') patch.ask_on = false;
  } else {   // closed(직접 닫음) · passed(60초 뒤 저절로)
    if (stopDue(p)) { patch.stop_asked_at = now; patch.missed_days = 0; }   // «그만 물어볼까요?» 를 닫았다 — 평생 한 번이라 다시 묻지 않는다
    else if (action === 'closed' && !doneFor(p, date)) patch.missed_days = p.missed_days + 1;
    close();
  }
  if (Object.keys(patch).length) await p.update(patch);
  return today(ctx, now);
}

module.exports = { today, mark, MISSED_LIMIT };
