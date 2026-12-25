// 오늘의 업무 리뷰(routes/today_review.js)와 아이폰 위젯(routes/widget.js)이 **같이 쓰는** 조각 (2026-12-08 분리 — god-file 래칫)
//   경계(startOfDayUtc) · 일정 가시성(visibleCalendarWhere) · 기한 임박(dueSoonWhere) · 오늘 일정(todayEventsOf).
//   공식이 두 벌이 되지 않게 여기 한 곳에 둔다.
const { Op } = require('sequelize');
const { CalendarEvent } = require('../models');
const { allDayDateOf } = require('../utils/allDayDate');

/**
 * `YYYY-MM-DD` 의 그 날 0시를 **워크스페이스 시간대**로 해석해 UTC 시각으로 돌려준다.
 *   ★ `new Date('2026-09-05T00:00:00')` 는 **서버 로컬(UTC)** 0시다. 그래서 KST 00~09시 시작
 *     일정이 "어제" 로 걸러졌다(Fable 실측 2026-09-05). 날짜는 tz 로 계산해 놓고 경계만 UTC 로
 *     쓰면 그 아홉 시간이 조용히 사라진다.
 */
/**
 * 이 사용자가 **볼 수 있는** 일정의 where. 워크스페이스가 여럿이면 각각의 술어를 OR 로 잇는다.
 *
 * 판정은 middleware/access_scope.calendarListWhere 한 곳이다 — 캘린더 목록 화면이 쓰는 그 함수다.
 * 여기서 `business_id IN (...)` 만 보던 동안 **동료의 개인(L1) 일정이 오늘의 리뷰에 떴다**
 * (Fable 게이트 2026-09-05 F2 실측: owner 의 personal/L1 일정이 member 의 리뷰 today_events 에 노출).
 *
 * @returns {Promise<object|null>} 볼 수 있는 것이 하나도 없으면 null (호출부가 블록을 건너뛴다)
 */
async function visibleCalendarWhere(userId, bizIds) {
  const { calendarListWhere } = require('../middleware/access_scope');
  const parts = [];
  for (const b of bizIds) {
    const w = await calendarListWhere(userId, b);
    if (w) parts.push(w);       // null = 그 워크스페이스에서 볼 일정 없음(고객 등)
  }
  return parts.length > 0 ? { [Op.or]: parts } : null;
}

function startOfDayUtc(dateStr, timeZone) {
  const probe = new Date(`${dateStr}T00:00:00Z`);
  const asLocal = new Date(probe.toLocaleString('en-US', { timeZone }));
  const asUtc = new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(probe.getTime() + (asUtc.getTime() - asLocal.getTime()));
}

/** 기한 임박 = 내 담당 · 활성 · 마감이 오늘~내일. 오늘의 업무 리뷰와 아이폰 위젯이 같이 쓴다(공식 한 벌). */
function dueSoonWhere(userId, bizIds, today, tomorrow) {
  return {
    business_id: { [Op.in]: bizIds }, assignee_id: userId,
    status: { [Op.notIn]: ['completed', 'canceled', 'on_hold'] },
    due_date: { [Op.between]: [today, tomorrow] },
  };
}

/**
 * 오늘 시작하는 일정(반복 펼침 포함) — 오늘의 업무 리뷰와 아이폰 위젯(routes/widget.js)이 **같이 쓴다**.
 * @param calListWhere  visibleCalendarWhere 결과(null 이면 빈 배열)
 * @param today         'YYYY-MM-DD' (워크스페이스 시간대)
 * @param todayStart/tomorrowStart  그 날 0시·다음 날 0시(UTC 시각)
 * @returns [{ id, title, start_at, all_day, location, link }] 시작 시각 순
 */
async function todayEventsOf(calListWhere, today, todayStart, tomorrowStart) {
  const todayEvents = [];
  if (!calListWhere) return todayEvents;
  const evs = await CalendarEvent.findAll({
    where: {
      // calendarListWhere 술어 — business_id 와 노출 등급을 함께 본다.
      [Op.and]: [calListWhere, {
        [Op.or]: [
          { start_at: { [Op.gte]: todayStart, [Op.lt]: tomorrowStart } },
          // 종일 = UTC 자정 부호화 날짜(utils/allDayDate) — 벽시계 «오늘» 과 반나절 어긋나므로 넓혀 가져와 날짜로 자른다
          { all_day: true, rrule: null, start_at: { [Op.gte]: new Date(todayStart.getTime() - 86400000), [Op.lt]: new Date(tomorrowStart.getTime() + 86400000) } },
          { rrule: { [Op.ne]: null }, start_at: { [Op.lt]: new Date(tomorrowStart.getTime() + 86400000) } },
        ],
      }],
    },
    order: [['start_at', 'ASC']], limit: 50,
    attributes: ['id', 'title', 'start_at', 'all_day', 'location', 'rrule', 'exception_dates'],
  });
  for (const e of evs) {
    let at = new Date(e.start_at);
    if (e.rrule) {
      // 오늘 회차가 있는지 — 없으면 목록에 넣지 않는다.
      try {
        const { rrulestr } = require('rrule');
        const wide = e.all_day ? 86400000 : 0;
        const occ = rrulestr(e.rrule, { dtstart: new Date(e.start_at) })
          .between(new Date(todayStart.getTime() - wide), new Date(tomorrowStart.getTime() + wide), true);
        const except = new Set((Array.isArray(e.exception_dates) ? e.exception_dates : [])
          .map((d) => new Date(d).toISOString().slice(0, 10)));
        const hit = occ.find((o) => !except.has(o.toISOString().slice(0, 10))
          && (!e.all_day || allDayDateOf(o) === today));
        if (!hit) continue;
        at = hit;
      } catch { continue; }
    } else if (e.all_day ? allDayDateOf(at) !== today : (at < todayStart || at >= tomorrowStart)) continue;
    todayEvents.push({
      id: e.id, title: e.title, start_at: at, all_day: !!e.all_day,
      location: e.location || null, link: `/calendar?event=${e.id}`,
    });
  }
  todayEvents.sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  return todayEvents;
}

/** 월요일 시작 주 범위 ('YYYY-MM-DD' → {monday, sunday}) */
function weekRange(todayStr) {
  const d = new Date(`${todayStr}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;               // 월=0
  const mon = new Date(d.getTime() - dow * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  return { monday: mon.toISOString().slice(0, 10), sunday: sun.toISOString().slice(0, 10) };
}

/**
 * 오늘 처리 필요 = 이번 주 내 담당 집합 중 **마감이 오늘 이하**(지연 포함) 인 활성 업무 수.
 * 오늘의 업무 리뷰(today_tasks)와 매일 아침 요약 알림(services/dailyBriefCron)이 **같이 쓴다**(공식 한 벌).
 */
async function todayTaskCount(userId, bizIds, today) {
  const { Task } = require('../models');
  const { myAssignedWeekWhere } = require('./weekTaskSet');
  const { monday, sunday } = weekRange(today);
  return Task.count({
    where: {
      business_id: { [Op.in]: bizIds },
      status: { [Op.notIn]: ['completed', 'canceled', 'on_hold'] },
      [Op.and]: [myAssignedWeekWhere(userId, monday, sunday), await require('./clientTaskReach').namedTaskReachWhere(userId, bizIds)],
      due_date: { [Op.lte]: today },
    },
  });
}

/**
 * 매일 아침 요약 숫자 (docs/DAILY_BRIEF_DESIGN.md §5) — 화면과 같은 함수만 부른다.
 *   today_tasks = todayTaskCount(오늘 리뷰와 같은 식) · todo_total = computeTodo().total(확인 필요 배지와 같은 수)
 *   today_events = todayEventsOf 길이 · recurring_new = 지난 24시간 매일 생성이 만든 내 담당 정기업무 회차
 * @param user  { id, language, platform_role } — 요청 값이 아니라 DB 에서 읽은 사람
 */
async function briefCounts(user, businessId, tz, now = new Date()) {
  const { Task } = require('../models');
  const { dateStrInTz } = require('../utils/datetime');
  const { computeTodo } = require('../routes/dashboard');
  const today = dateStrInTz(now, tz);
  const todayStart = startOfDayUtc(today, tz);
  const tomorrowStart = new Date(todayStart.getTime() + 86400000);
  const [todayTasks, todo, calWhere, recurringNew] = await Promise.all([
    todayTaskCount(user.id, [businessId], today),
    computeTodo(user, businessId),
    visibleCalendarWhere(user.id, [businessId]),
    Task.count({
      where: {
        business_id: businessId, assignee_id: user.id,
        recurrence_parent_id: { [Op.ne]: null },
        status: { [Op.notIn]: ['completed', 'canceled'] },
        created_at: { [Op.gte]: new Date(now.getTime() - 86400000), [Op.lte]: now },
      },
    }),
  ]);
  const events = await todayEventsOf(calWhere, today, todayStart, tomorrowStart);
  return {
    today: today,
    today_tasks: todayTasks,
    todo_total: Number(todo && todo.total) || 0,
    today_events: events.length,
    recurring_new: recurringNew,
  };
}

module.exports = { visibleCalendarWhere, startOfDayUtc, dueSoonWhere, todayEventsOf, weekRange, todayTaskCount, briefCounts };
