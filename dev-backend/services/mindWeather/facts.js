// 그날의 회의 수·끝낸 일·일한 시간·실제 날씨 — 본인이 화면에서 볼 수 있는 자기 것만, 읽을 때 센다(기록에 박제하지 않는다).
//   docs/MIND_WEATHER_DESIGN.md 5절. 알 수 없으면 null — 0 과 섞지 않는다(나간 회사·기능 꺼짐·메뉴 없음·도시 안 고름).
'use strict';
const { Op } = require('sequelize');
const { ymd, dateStrInTz, startOfDayInTz, addDaysStr } = require('../../utils/datetime');
const { staffOf } = require('./flag');

const M = () => require('../../models');
const CHUNK_DAYS = 366;   // 반복 일정 펼치기 폭 — 캘린더 목록의 상한(400일)과 같은 까닭

/** 날짜 → 본인이 참석자인 일정 수(취소·아직 확정 안 된 예약·종일·본인이 거절한 것은 뺀다) */
async function meetingsByDay({ userId, businessId, tz, from, to }) {
  const { CalendarEvent, CalendarEventAttendee } = M();
  const att = await CalendarEventAttendee.findAll({ where: { user_id: userId, response: { [Op.ne]: 'declined' } }, attributes: ['event_id'], raw: true });
  const hit = new Map();   // 날짜 → Set(회차)
  if (!att.length) return hit;
  const { expandRecurring } = require('../calendarExpand');
  const own = { business_id: businessId, id: { [Op.in]: att.map((a) => a.event_id) }, all_day: false, booking_status: { [Op.or]: [null, 'confirmed'] } };
  const attributes = ['id', 'start_at', 'end_at', 'all_day', 'rrule', 'exception_dates', 'recurrence_parent_id', 'recurrence_id'];
  for (let a = from; a <= to; a = addDaysStr(a, CHUNK_DAYS)) {
    const last = addDaysStr(a, CHUNK_DAYS - 1);
    const b = last < to ? last : to;
    const start = startOfDayInTz(a, tz); const end = startOfDayInTz(addDaysStr(b, 1), tz);
    const overlap = { start_at: { [Op.lt]: end }, end_at: { [Op.gt]: start } };
    const rows = (await CalendarEvent.findAll({
      where: { ...own, [Op.or]: [overlap, { rrule: { [Op.ne]: null }, start_at: { [Op.lt]: end } }] }, attributes,
    })).map((e) => e.toJSON());
    for (const e of expandRecurring(rows, rows.filter((r) => r.recurrence_parent_id), start, end)) {
      const s = new Date(e.start_at); const f = new Date(Math.max(new Date(e.end_at).getTime() - 1, s.getTime()));
      const lastDay = dateStrInTz(f, tz);
      for (let d = dateStrInTz(s, tz), i = 0; d <= lastDay && i < CHUNK_DAYS; d = addDaysStr(d, 1), i += 1) {
        if (d < a || d > b) continue;
        if (!hit.has(d)) hit.set(d, new Set());
        hit.get(d).add(`${e.id}@${s.getTime()}`);
      }
    }
  }
  return hit;
}

async function doneByDay({ userId, businessId, tz, from, to }) {
  const rows = await M().Task.findAll({
    where: { business_id: businessId, assignee_id: userId, status: 'completed', completed_at: { [Op.gte]: startOfDayInTz(from, tz), [Op.lt]: startOfDayInTz(addDaysStr(to, 1), tz) } },
    attributes: ['completed_at'], raw: true,
  });
  const n = new Map();
  for (const r of rows) { const d = dateStrInTz(r.completed_at, tz); n.set(d, (n.get(d) || 0) + 1); }
  return n;
}

async function attendanceByDay({ userId, businessId, from, to }) {
  const rows = await M().AttendanceDay.findAll({
    where: { business_id: businessId, user_id: userId, work_date: { [Op.between]: [from, to] } },
    attributes: ['work_date', 'state', 'clock_in_at', 'clock_out_at', 'work_total_sec'], raw: true,
  });
  return new Map(rows.map((r) => [ymd(r.work_date), r]));
}

/** rows = entries.readRange 의 줄 → Map(날짜 → {meetings, done, work_sec, clock_in_at, clock_out_at, sky, temp}) */
async function factsFor(userId, rows) {
  const out = new Map(rows.map((r) => [r.date, { meetings: null, done: null, work_sec: null, clock_in_at: null, clock_out_at: null, sky: null, temp: null }]));
  const byBiz = new Map();
  for (const r of rows) if (r.business_id) byBiz.set(r.business_id, [...(byBiz.get(r.business_id) || []), r.date]);
  const { menuAllows } = require('../../middleware/menu_permission');
  const { moduleOnFor } = require('../modules');
  for (const [businessId, dates] of byBiz) {
    const staff = await staffOf(userId, businessId);
    if (!staff) continue;   // 나간 회사·지워진 워크스페이스 — 지금 볼 수 없는 것은 세지 않는다
    const me = { id: userId };
    const q = { userId, businessId, tz: staff.tz, from: dates.reduce((a, b) => (a < b ? a : b)), to: dates.reduce((a, b) => (a > b ? a : b)) };
    const meetings = await menuAllows(businessId, me, 'qcalendar') ? await meetingsByDay(q) : null;
    const done = await menuAllows(businessId, me, 'qtask') ? await doneByDay(q) : null;
    const att = await moduleOnFor(businessId, 'attendance') ? await attendanceByDay(q) : new Map();
    for (const d of dates) {
      const f = out.get(d);
      if (meetings) f.meetings = (meetings.get(d) || new Set()).size;
      if (done) f.done = done.get(d) || 0;
      const a = att.get(d);
      if (a) {
        f.clock_in_at = a.clock_in_at; f.clock_out_at = a.clock_out_at;
        if (a.state === 'done') f.work_sec = Number(a.work_total_sec) || 0;   // 아직 퇴근 전이면 «모름»
      }
    }
  }
  const withCity = rows.filter((r) => r.city);
  if (withCity.length) {
    const sky = await M().CityWeatherDay.findAll({
      where: { city_key: { [Op.in]: [...new Set(withCity.map((r) => r.city))] }, date: { [Op.in]: withCity.map((r) => r.date) } },
      attributes: ['city_key', 'date', 'weather_condition', 'temp'], raw: true,
    });
    const at = new Map(sky.map((s) => [`${s.city_key}|${ymd(s.date)}`, s]));
    for (const r of withCity) {
      const s = at.get(`${r.city}|${r.date}`);
      if (s) { const f = out.get(r.date); f.sky = s.weather_condition; f.temp = s.temp === null ? null : Number(s.temp); }
    }
  }
  return out;
}

module.exports = { factsFor };
