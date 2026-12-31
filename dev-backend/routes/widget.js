// 아이폰 위젯 — 열쇠 발급·회수 + «오늘 요약» + «완료 체크» (2026-12-08 · docs/IOS_WIDGET_DESIGN.md · Fable 설계 DESIGN-FIX)
//
//   POST   /api/widget/token    보통 로그인(JWT) — 앱이 로그인한 채로 위젯 열쇠를 받는다(직원 멤버만)
//   DELETE /api/widget/token    보통 로그인(JWT) — 로그아웃·계정 전환 직전 그 기기 열쇠 회수
//   GET    /api/widget/summary  **위젯 열쇠**(Bearer planq_wgt_…) — 오늘 요약
//   POST   /api/widget/tasks/:id/check **위젯 열쇠 중 can_act** — 내 담당 업무 완료 · 확인 요청 하나만 (2026-12-31 · 설계 «2차» · 판정 services/widgetTaskAction)
//   POST   /api/widget/presence **확인 열쇠**(Bearer planq_prs_…) — 폰이 뒤에서 «사무실 네트워크인가» 를 묻는 문. 업무 내용 0 (2026-12-23 · docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
//
//   ★ 위젯 열쇠는 이 파일의 summary·check 둘만 받는다(가드 widgetaction). req.user 를 만들지 않는다(req.widget 만) — 다른 라우터가
//     이 열쇠로 열리는 길이 생기지 않게. 반대로 JWT·MCP 열쇠로는 summary 가 열리지 않는다(접두어 planq_wgt_ 만).
//   ★ 숫자·집합은 새로 만들지 않는다 — 확인 필요 = dashboard.computeTodo · 오늘 업무 = weekTaskSet.myWeekWhere ∩
//     services/todayTaskSet.inTodaySet(화면 미러, 가드 todayparity) · 마감 임박 = today_review.dueSoonWhere ·
//     오늘 미팅 = today_review.todayEventsOf(calendarListWhere).
//   ★ 범위는 열쇠의 워크스페이스 하나 — 쿼리·본문의 business_id 는 읽지 않는다(Fable 필수 4).
const express = require('express');
const rateLimit = require('express-rate-limit');
const { Op } = require('sequelize');
const router = express.Router();
const { Task, TaskReviewer } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const widgetTokens = require('../services/widgetTokens');
const widgetTaskAction = require('../services/widgetTaskAction');
const { myWeekWhere } = require('../services/weekTaskSet');
const { inTodaySet } = require('../services/todayTaskSet');
const { taskListWhere } = require('../middleware/access_scope');
const { dateStrInTz, mondayOfDateStr, addDaysStr, tzOffsetOf } = require('../utils/datetime');

const ITEM_CAP = 5;
const SCAN_CAP = 500;
const issueLimiter = perUserLimiter('widget-token', { windowMs: 60 * 1000, max: 10 });
const presenceIssueLimiter = perUserLimiter('presence-token', { windowMs: 60 * 1000, max: 10 });
const issueLimit = (req, res, next) => (req.body?.purpose === 'presence' ? presenceIssueLimiter : issueLimiter)(req, res, next);

// POST /api/widget/token { business_id, device_id, purpose?: 'widget'|'presence', act?: true(완료 체크 단추가 있는 앱) }
router.post('/token', authenticateToken, issueLimit, async (req, res, next) => {
  try {
    // 대리 로그인(관리자가 남의 계정으로 30분 들어온 것)으로는 30일 열쇠를 만들 수 없다 — 기록상 본인이 만든 열쇠로 보이게 된다(Fable 완료 검증 차단 1)
    if (req.user.impersonator) return errorResponse(res, 'impersonation_forbidden', 403);
    const r = await widgetTokens.issue({
      userId: req.user.id, businessId: req.body?.business_id, deviceId: req.body?.device_id, purpose: req.body?.purpose || 'widget', loginDeviceId: req.user.did || null,
      act: req.body?.act === true,
    });
    if (!r.ok) return errorResponse(res, r.message, r.status);
    require('../services/auditService').logAudit(req, {
      action: 'widget_token.create', targetType: 'widget_token', targetId: r.id, businessId: r.business.id,
      newValue: { purpose: req.body?.purpose || 'widget', can_act: r.can_act, expires_at: new Date(r.expires_at).toISOString() },
    });
    res.set('Cache-Control', 'no-store');
    // token 은 여기서만 — 다시 볼 수 없다
    return successResponse(res, { token: r.token, expires_at: r.expires_at, can_act: r.can_act, business: r.business }, 'created', 201);
  } catch (err) { next(err); }
});

// DELETE /api/widget/token { device_id }
router.delete('/token', authenticateToken, async (req, res, next) => {
  try {
    const n = await widgetTokens.revokeDevice({ userId: req.user.id, deviceId: req.body?.device_id || req.query.device_id, reason: 'logout' });
    if (n) {
      require('../services/auditService').logAudit(req, {
        action: 'widget_token.revoke', targetType: 'widget_token', targetId: null, businessId: null, newValue: { count: n },
      });
    }
    return successResponse(res, { revoked: n });
  } catch (err) { next(err); }
});

// 위젯을 놓은 적이 있나 — 아이폰 «위젯 놓기» 안내 카드가 뜰지(본인 것만). arrival = 도착 알림을 켠 워크스페이스인가(문구)
router.get('/used', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isInteger(businessId) || businessId <= 0) return errorResponse(res, 'business_id_required', 400);
    if (!(await require('../services/userDismissals').isMember(req.user.id, businessId))) return errorResponse(res, 'forbidden', 403);
    const { WidgetToken } = require('../models');
    const { Op } = require('sequelize');
    const used = await WidgetToken.count({ where: { user_id: req.user.id, purpose: 'widget', last_used_at: { [Op.ne]: null } } });
    const { office } = await require('../services/attendanceOffice').todayView(businessId, req.user.id);
    return successResponse(res, { used: used > 0, arrival: !!office.arrival });
  } catch (err) { return next(err); }
});

/** 위젯 열쇠 판정 — 이 라우터 안에서만 쓴다. */
async function widgetAuth(req, res, next) {
  try {
    const w = await widgetTokens.authenticate(req.headers.authorization);
    if (!w) return errorResponse(res, 'widget_token_invalid', 401);
    req.widget = w;
    return next();
  } catch (err) { return next(err); }
}

// 열쇠당 분 30회 — 위젯은 30분에 한 번 정도 부른다. 인증 전 실패는 /api 전역 IP 한도가 센다.
const summaryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `widget-sum-${req.widget.tokenId}`,
  message: { success: false, message: 'rate_limited' },
});

/** 업무 한 줄 — 제목·날짜·상태만. 보안등급이 일반이 아니면 제목을 서버가 가린다(홈·잠금 화면은 남이 본다 — Fable 필수 6). */
//   action — 위젯이 그릴 단추('complete' 완료 · 'submit' 확인 요청 · null 단추 없음, 누르면 앱).
function taskItem(t, actions) {
  const masked = !!t.security_level && t.security_level !== 'general';
  return {
    id: t.id,
    title: masked ? null : t.title,
    masked,
    status: t.status,
    due_date: t.due_date || null,
    link: `/tasks?task=${t.id}`,
    action: actions.get(t.id) || null,
  };
}

// GET /api/widget/summary
router.get('/summary', widgetAuth, summaryLimiter, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { userId, businessId, business, user } = req.widget;
    const tz = business.timezone;
    const today = dateStrInTz(new Date(), tz);
    const monday = mondayOfDateStr(today);
    const sunday = addDaysStr(monday, 6);
    const tomorrow = addDaysStr(today, 1);
    const review = require('../services/todayBrief');
    const { computeTodo } = require('./dashboard');

    const listWhere = await taskListWhere(userId, businessId);
    const visible = listWhere ? [listWhere] : [{ id: null }];
    const TASK_ATTRS = ['id', 'title', 'status', 'due_date', 'start_date', 'completed_at', 'security_level',
      'assignee_id', 'request_by_user_id', 'request_ack_at', 'priority_order', 'created_at', 'created_by', 'source'];
    const REVIEWERS = { model: TaskReviewer, as: 'reviewers', attributes: ['user_id', 'state', 'is_client'], required: false };

    const [todo, weekTasks, dueSoonRows, meetings] = await Promise.all([
      computeTodo(user, businessId),
      Task.findAll({
        where: { [Op.and]: [myWeekWhere(userId, businessId, monday, sunday, { tzOffset: tzOffsetOf(tz) }), ...visible] },
        attributes: TASK_ATTRS,
        include: [REVIEWERS],
        order: [['priority_order', 'ASC'], ['created_at', 'ASC']],   // 아래에서 마감 순으로 다시 정렬(안정 정렬 — 같은 마감 안에서는 이 순서)
        limit: SCAN_CAP,   // 목록 API 가 아니다 — 위젯은 수와 5줄만 쓴다. 한 사람 한 주 업무가 이보다 많을 일은 없지만 상한은 둔다.
      }),
      Task.findAll({
        where: { [Op.and]: [review.dueSoonWhere(userId, [businessId], today, tomorrow), ...visible] },
        attributes: TASK_ATTRS,
        include: [REVIEWERS],
        order: [['due_date', 'ASC'], ['priority_order', 'ASC'], ['created_at', 'ASC']],
        limit: SCAN_CAP,
      }),
      (async () => {
        const startOfToday = review.startOfDayUtc(today, tz);
        const calWhere = await review.visibleCalendarWhere(userId, [businessId]);
        try {
          return await review.todayEventsOf(calWhere, today, startOfToday, new Date(startOfToday.getTime() + 86400000));
        } catch { return []; }
      })(),
    ]);

    // 위젯은 5줄만 보인다 — 지연·오늘 마감이 먼저, 마감 없는 일(진행 중 등)은 뒤로. DB 는 빈 마감을 맨 앞에 둔다.
    //   ★ due_date 는 Date 객체로 온다 — String(Date) 는 «Wed Jan 01…» 라 slice 로 날짜가 안 나온다(toISOString 으로).
    const dueKey = (t) => {
      if (!t.due_date) return '9999-12-31';
      return t.due_date instanceof Date ? t.due_date.toISOString().slice(0, 10) : String(t.due_date).slice(0, 10);
    };
    const todayTasks = weekTasks
      .map((t) => t.get({ plain: true }))
      .filter((t) => inTodaySet(t, today, userId, tz, false))
      .sort((a, b) => (dueKey(a) < dueKey(b) ? -1 : dueKey(a) > dueKey(b) ? 1 : 0));

    const todayItems = todayTasks.slice(0, ITEM_CAP);
    const dueItems = dueSoonRows.slice(0, ITEM_CAP).map((t) => t.get({ plain: true }));
    const actions = req.widget.canAct ? await widgetTaskAction.actionsFor([...todayItems, ...dueItems], { userId, businessId }) : new Map();

    // 사무실 도착 알림(docs/ATTENDANCE_ARRIVAL_DESIGN.md) — 앱이 잠겨 있어도 오는 유일한 신호. 하루 한 번 본인 알림뿐이고 출근은 찍지 않는다.
    //   기다리지 않는다 · 실패해도 요약은 그대로 · 응답 모양 불변.
    void require('../services/attendanceArrival').onWidgetSignal({
      businessId, userId, ip: require('../services/attendanceOffice').requestIp(req),
    });
    return successResponse(res, {
      business: { id: business.id, name: business.name },
      generated_at: new Date(),
      today,
      tz,
      todo_total: todo.total,
      today_tasks: { count: todayTasks.length, items: todayItems.map((t) => taskItem(t, actions)) },
      due_soon: { count: dueSoonRows.length, items: dueItems.map((t) => taskItem(t, actions)) },
      // 장소(location)는 싣지 않는다 — 회의 링크·비밀번호가 들어가는 칸이다(Fable 판정). 개인(L1) 일정은 본인 것만 보이므로 그대로.
      meetings: {
        count: meetings.length,
        items: meetings.slice(0, ITEM_CAP).map((e) => ({ id: e.id, title: e.title, start_at: e.start_at, all_day: e.all_day, link: e.link })),
      },
      links: { new_task: '/tasks?create=1', todo: '/inbox', tasks: '/tasks', calendar: '/calendar' },
    });
  } catch (err) { next(err); }
});

// POST /api/widget/tasks/:id/check { expect:'complete'|'submit' } — 위젯에서 누른 체크.
//   본문에서 읽는 것은 expect(사람이 본 단추)뿐. 상태·워크스페이스·사람은 열쇠와 서버 판정에서 온다.
//   404 없음·못 봄·다른 워크스페이스(같은 답) · 409 stale 지금 판정이 본 것과 다름 · 403 widget_read_only 읽기만 되는 열쇠·스위치 꺼짐.
const checkLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `widget-chk-${req.widget.tokenId}`,
  message: { success: false, message: 'rate_limited' },
});
router.post('/tasks/:id/check', widgetAuth, checkLimiter, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { userId, businessId, tokenId, canAct } = req.widget;
    const expect = req.body?.expect;
    const r = canAct
      ? await widgetTaskAction.check({ taskId: req.params.id, expect, userId, businessId, req })
      : { ok: false, http: 403, code: 'widget_read_only' };
    // 제목은 싣지 않는다. 상태가 바뀐 사실 자체는 task_status_history 가 원장이다.
    require('../services/auditService').logAudit(req, {
      action: 'widget.task_check', targetType: 'task', targetId: /^[1-9]\d{0,9}$/.test(req.params.id) ? Number(req.params.id) : null, userId, businessId,
      newValue: { widget_key_id: tokenId, expect: ['complete', 'submit'].includes(expect) ? expect : null, result: r.ok ? r.status : r.code, ...(r.why ? { why: r.why } : {}) },
    });
    if (!r.ok) return errorResponse(res, r.code, r.http);
    return successResponse(res, { id: r.id, status: r.status });
  } catch (err) { return next(err); }
});

// POST /api/widget/presence — 폰이 뒤에서 하는 사무실 도착 확인. 본문·쿼리를 읽지 않는다(범위는 열쇠 것).
//   하는 일은 위젯 신호와 같은 하나(본인에게 하루 한 번 «도착하셨나요?») — 출근은 찍지 않는다. 응답은 «언제 다시 물을지» 뿐.
async function presenceAuth(req, res, next) {
  try {
    const w = await widgetTokens.authenticate(req.headers.authorization, 'presence');
    if (!w) return errorResponse(res, 'presence_token_invalid', 401);
    req.widget = w;
    return next();
  } catch (err) { return next(err); }
}
const presenceLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `presence-${req.widget.tokenId}`,
  message: { success: false, message: 'rate_limited' },
});
router.post('/presence', presenceAuth, presenceLimiter, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { userId, businessId, tokenId } = req.widget;
    const r = await require('../services/attendanceArrival').onPresenceSignal({
      businessId, userId, ip: require('../services/attendanceOffice').requestIp(req),
    });
    if (!r.enabled) {
      await widgetTokens.revokeToken(tokenId, 'arrival_off');
      // 접속 주소를 남기지 않게 req 를 넘기지 않는다(logAudit 은 IP 를 적는다)
      await require('../services/auditService').writeAudit({
        userId, businessId, action: 'widget_token.revoke', targetType: 'widget_token', targetId: tokenId, newValue: { purpose: 'presence', reason: 'arrival_off' },
      }).catch(() => null);
      return successResponse(res, { enabled: false });
    }
    return successResponse(res, { enabled: true, next_after_sec: r.next_after_sec });
  } catch (err) { return next(err); }
});

module.exports = router;
