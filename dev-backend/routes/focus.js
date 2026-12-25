// /api/focus — 업무 흐름 (Focus) 세션 라우트
// 사이클 N+26 신규.
//
// 정책 요약:
//   - 본인 데이터만. owner/admin 도 못 봄 (개인 시간).
//   - 한 user 의 active+paused row 동시 최대 1개 (start 시 기존 stop)
//   - focus_enabled=false 일 때 라우트는 403 (개인 설정에서 활성화 후 사용)
//   - heartbeat rate-limit (분당 60), start/stop (분당 10)

const express = require('express');
const { writeAudit } = require('../services/auditService');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { Op } = require('sequelize');

const { authenticateToken } = require('../middleware/auth');
const { broadcastFocus, broadcastTaskUpdate } = require('../services/focusBroadcast');
const { successResponse, errorResponse } = require('../utils/response');
const {
  FocusSession, User, Task, TaskReviewer, AuditLog, Business,
} = require('../models');
const { sequelize } = require('../config/database');
const { recomputeActualHours } = require('../services/taskActualHours');
const { getUserScope } = require('../middleware/access_scope');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');

// 워크스페이스 접근 확인 — tasks.js 와 같은 술어(owner/member/admin/client).
async function assertBusinessAccess(userId, businessId, platformRole) {
  if (platformRole === 'platform_admin') return true;
  const scope = await getUserScope(userId, businessId, platformRole);
  return scope.isOwner || scope.isMember || scope.isAdmin || scope.isClient;
}

// ─── 헬퍼 ────────────────────────────────────────────────────────
const startStopLimiter = rateLimit({
  windowMs: 60 * 1000, max: 10,
  keyGenerator: (req) => req.user?.id ? `focus-ss-u${req.user.id}` : `focus-ss-ip${ipKeyGenerator(req.ip)}`,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: '포커스 시작·종료를 너무 자주 호출했습니다. 잠시 후 다시 시도하세요.' },
});
const heartbeatLimiter = rateLimit({
  windowMs: 60 * 1000, max: 120,  // 30s 간격 + 여유
  keyGenerator: (req) => req.user?.id ? `focus-hb-u${req.user.id}` : `focus-hb-ip${ipKeyGenerator(req.ip)}`,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'heartbeat rate exceeded' },
});

/** focus_enabled=true 확인. false 면 403. */
async function requireFocusEnabled(req, res) {
  const user = await User.findByPk(req.user.id, { attributes: ['id', 'focus_enabled'] });
  if (!user) { errorResponse(res, 'user_not_found', 404); return null; }
  if (!user.focus_enabled) { errorResponse(res, 'focus_disabled', 403, { hint: 'Enable in /profile work-flow settings' }); return null; }
  return user;
}

/** session 응답 직렬화 — 계산된 actual_seconds 포함 */
function serializeSession(session, taskInfo = null, taskAccumulatedSeconds = 0) {
  if (!session) return null;
  return {
    id: session.id,
    user_id: session.user_id,
    business_id: session.business_id,
    task_id: session.task_id,
    state: session.state,
    started_at: session.started_at,
    ended_at: session.ended_at,
    paused_at: session.paused_at,
    pause_total_sec: session.pause_total_sec,
    actual_seconds: session.computeActualSeconds(),
    // 같은 task 의 종료된(stopped) 세션 누적 — 위젯은 (task_accumulated_seconds + actual_seconds) 로 표시.
    // 재개 시 0 부터가 아니라 이전 누적에서 이어짐 (운영 #17-2). null task 면 0.
    task_accumulated_seconds: taskAccumulatedSeconds || 0,
    auto_paused: session.auto_paused,
    end_reason: session.end_reason,
    task: taskInfo,
  };
}

// 같은 task 의 종료된 focus_session 들의 actual_seconds 합 (현재 진행 세션 제외).
async function sumStoppedFocusSeconds(taskId, userId, excludeSessionId = null) {
  if (!taskId) return 0;
  const where = { task_id: taskId, user_id: userId, state: 'stopped' };
  if (excludeSessionId) where.id = { [Op.ne]: excludeSessionId };
  const rows = await FocusSession.findAll({ where });
  return rows.reduce((sum, r) => sum + r.computeActualSeconds(), 0);
}

/** task 정보 (응답에 포함) */
async function loadTaskInfo(taskId) {
  if (!taskId) return null;
  const t = await Task.findByPk(taskId, { attributes: ['id', 'title', 'status', 'project_id', 'business_id'] });
  return t ? { id: t.id, title: t.title, status: t.status, project_id: t.project_id } : null;
}

// ─── GET /current ────────────────────────────────────────────────
router.get('/current', authenticateToken, async (req, res, next) => {
  try {
    const session = await FocusSession.findOne({
      where: { user_id: req.user.id, state: { [Op.in]: ['active', 'paused'] } },
      order: [['id', 'DESC']],
    });
    if (!session) return successResponse(res, null);
    const wsScope = requestScope(req, req.query.business_id);
    if (wsScope.stale) return staleResponse(res, wsScope);
    const scopeId = Number(wsScope.businessId) || null;
    if (scopeId && session.business_id !== scopeId) return successResponse(res, { other_workspace: true, business_id: session.business_id }); // 범위(Fable 2026-10-15): 다른 워크스페이스 세션은 내용 없이 «다른 곳에서 진행 중» 만 — 한 창 한 워크스페이스, 숨기면 안 보이는 타이머가 돈다
    const taskInfo = await loadTaskInfo(session.task_id);
    const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
    return successResponse(res, serializeSession(session, taskInfo, taskAccum));
  } catch (err) { next(err); }
});

// ─── POST /start ─────────────────────────────────────────────────
// body: { business_id, task_id?: number }
// 동작: 기존 active/paused 있으면 stop (end_reason='switch') → 새 session insert

router.post('/start', authenticateToken, startStopLimiter, async (req, res, next) => {
  try {
    const user = await requireFocusEnabled(req, res);
    if (!user) return;
    const { business_id, task_id } = req.body;
    if (!business_id) return errorResponse(res, 'business_id_required', 400);
    // ★ 2026-09-11 (워크스페이스 단일 정본 설계 · Fable 감사) — body 의 business_id 를 **멤버십 확인 없이 저장**하고 있었다.
    //   남의 워크스페이스 id 로 포커스 세션을 만들 수 있었고, 그 세션이 근태 자동출근·실제시간 누적에 들어간다.
    //   같은 파일의 assertBusinessAccess(= tasks.js 와 같은 술어)를 쓴다. 업무도 그 워크스페이스 것이어야 한다.
    const bizIdNum = Number(business_id);
    if (!(await assertBusinessAccess(req.user.id, bizIdNum, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (task_id) {
      const owned = await Task.findOne({ where: { id: Number(task_id), business_id: bizIdNum }, attributes: ['id'] });
      if (!owned) return errorResponse(res, 'task_not_found', 404);
    }

    const t = await sequelize.transaction();
    try {
      // 1) 기존 active/paused stop
      const existing = await FocusSession.findOne({
        where: { user_id: req.user.id, state: { [Op.in]: ['active', 'paused'] } },
        transaction: t, lock: t.LOCK.UPDATE,
      });
      if (existing) {
        // pause_total_sec 정리 (paused 였으면 진입 후 경과 더함)
        let extraPause = 0;
        if (existing.state === 'paused' && existing.paused_at) {
          extraPause = Math.max(0, Math.floor((Date.now() - new Date(existing.paused_at).getTime()) / 1000));
        }
        await existing.update({
          state: 'stopped',
          ended_at: new Date(),
          pause_total_sec: existing.pause_total_sec + extraPause,
          paused_at: null,
          end_reason: 'switch',
        }, { transaction: t });
      }
      // 2) 신규 session
      const session = await FocusSession.create({
        user_id: req.user.id,
        business_id: Number(business_id),
        task_id: task_id ? Number(task_id) : null,
        state: 'active',
        started_at: new Date(),
        last_activity_at: new Date(),
      }, { transaction: t });
      await t.commit();

      // 이전 task 의 actual_hours 재계산 (커밋 후 — 세션 stop 이 보이는 상태에서) + 실시간 반영(#38)
      if (existing?.task_id) {
        await recomputeActualHours(existing.task_id).catch(() => null);
        await broadcastTaskUpdate(req, existing.task_id);
      }

      await writeAudit({
        user_id: req.user.id,
        business_id: Number(business_id),
        action: 'focus.start',
        entity_type: 'focus_session',
        entity_id: session.id,
        new_value: { task_id: session.task_id, switched_from: existing?.id || null },
      }).catch(() => null);

      // #208 연동 A — 업무를 시작하면 출근도 찍는다(미출근·퇴근일 때). 실패는 무시 — 근태 때문에 업무 시작이 막히면 안 된다.
      await require('../services/attendanceTransition')
        .autoClockInOnFocus({ businessId: session.business_id, userId: req.user.id })
        .catch(() => null);

      const taskInfo = await loadTaskInfo(session.task_id);
      const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
      broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
      return successResponse(res, serializeSession(session, taskInfo, taskAccum));
    } catch (e) { await t.rollback(); throw e; }
  } catch (err) { next(err); }
});

// ─── POST /pause ─────────────────────────────────────────────────
// body: { session_id, reason?: 'manual' | 'auto_idle' }
router.post('/pause', authenticateToken, startStopLimiter, async (req, res, next) => {
  try {
    const { session_id, reason } = req.body;
    const session = await FocusSession.findOne({ where: { id: session_id, user_id: req.user.id } });
    if (!session) return errorResponse(res, 'session_not_found', 404);
    if (session.state !== 'active') return errorResponse(res, 'not_active', 400);
    await session.update({
      state: 'paused',
      paused_at: new Date(),
      auto_paused: reason === 'auto_idle',
    });
    await writeAudit({
      user_id: req.user.id, business_id: session.business_id,
      action: reason === 'auto_idle' ? 'focus.auto_pause' : 'focus.pause',
      entity_type: 'focus_session', entity_id: session.id,
    }).catch(() => null);
    // 운영 #38: 일시중단 시점까지 측정된 시간도 '실제'(actual_hours) 에 즉시 반영.
    // (paused 세션도 computeActualSeconds 가 그때까지 누적을 계산 — recompute 가 SSOT 로 합산)
    await recomputeActualHours(session.task_id).catch(() => null);
    await broadcastTaskUpdate(req, session.task_id);
    const taskInfo = await loadTaskInfo(session.task_id);
    const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
    broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
    return successResponse(res, serializeSession(session, taskInfo, taskAccum));
  } catch (err) { next(err); }
});

// ─── POST /resume ────────────────────────────────────────────────
router.post('/resume', authenticateToken, startStopLimiter, async (req, res, next) => {
  try {
    const { session_id } = req.body;
    const session = await FocusSession.findOne({ where: { id: session_id, user_id: req.user.id } });
    if (!session) return errorResponse(res, 'session_not_found', 404);
    if (session.state !== 'paused') return errorResponse(res, 'not_paused', 400);
    const pausedFor = session.paused_at
      ? Math.max(0, Math.floor((Date.now() - new Date(session.paused_at).getTime()) / 1000))
      : 0;
    await session.update({
      state: 'active',
      paused_at: null,
      pause_total_sec: session.pause_total_sec + pausedFor,
      auto_paused: false,
      last_activity_at: new Date(),
    });
    await writeAudit({
      user_id: req.user.id, business_id: session.business_id,
      action: 'focus.resume',
      entity_type: 'focus_session', entity_id: session.id,
      new_value: { paused_for_sec: pausedFor },
    }).catch(() => null);
    await require('../services/attendanceTransition').autoClockInOnFocus({ businessId: session.business_id, userId: req.user.id }).catch(() => null); // 재개도 «업무 시작» — /start 와 같이 근태 근무중(빠져 있어 퇴근 뒤 재개해도 «퇴근» 그대로였다, 2026-10-12)
    const taskInfo = await loadTaskInfo(session.task_id);
    const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
    broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
    return successResponse(res, serializeSession(session, taskInfo, taskAccum));
  } catch (err) { next(err); }
});

// ─── POST /stop ──────────────────────────────────────────────────
// body: { session_id, end_reason?: 'manual' | 'logout' | 'browser_close' }
router.post('/stop', authenticateToken, startStopLimiter, async (req, res, next) => {
  try {
    const { session_id, end_reason } = req.body;
    // ★ 2026-09-07 — session_id 가 없으면 Sequelize 가 던져 500 이었다. 빠뜨린 인자는 400 으로 말한다.
    if (!session_id) return errorResponse(res, 'session_id_required', 400);
    const session = await FocusSession.findOne({ where: { id: session_id, user_id: req.user.id } });
    if (!session) return errorResponse(res, 'session_not_found', 404);
    // ★ broadcast 는 상태를 바꾼 뒤에 한다(먼저 쏘면 듣는 쪽이 옛 상태를 되읽는다).
    if (session.state === 'stopped') {
      broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
      return successResponse(res, serializeSession(session, await loadTaskInfo(session.task_id)));
    }
    let extraPause = 0;
    if (session.state === 'paused' && session.paused_at) {
      extraPause = Math.max(0, Math.floor((Date.now() - new Date(session.paused_at).getTime()) / 1000));
    }
    await session.update({
      state: 'stopped',
      ended_at: new Date(),
      pause_total_sec: session.pause_total_sec + extraPause,
      paused_at: null,
      end_reason: end_reason || 'manual',
    });
    if (session.task_id) {
      await recomputeActualHours(session.task_id).catch(() => null);
      await broadcastTaskUpdate(req, session.task_id);
    }
    await writeAudit({
      user_id: req.user.id, business_id: session.business_id,
      action: 'focus.stop',
      entity_type: 'focus_session', entity_id: session.id,
      new_value: { actual_seconds: session.computeActualSeconds(), end_reason: session.end_reason },
    }).catch(() => null);
    const taskInfo = await loadTaskInfo(session.task_id);
    const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
    broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
    return successResponse(res, serializeSession(session, taskInfo, taskAccum));
  } catch (err) { next(err); }
});

// ─── POST /heartbeat ─────────────────────────────────────────────
// 활동 기록만 — 응답 body 없음 (가벼움). 30s 간격 권장.
router.post('/heartbeat', authenticateToken, heartbeatLimiter, async (req, res, next) => {
  try {
    const { session_id } = req.body;
    const session = await FocusSession.findOne({ where: { id: session_id, user_id: req.user.id, state: 'active' } });
    if (!session) return successResponse(res, null);  // 활성 아니면 silent (race)
    await session.update({ last_activity_at: new Date() });
    return successResponse(res, { last_activity_at: session.last_activity_at });
  } catch (err) { next(err); }
});

// ─── POST /idle-discard ──────────────────────────────────────────
// 유휴 감지된 N초 를 pause_total_sec 에 더해 빼버리기
// body: { session_id, idle_seconds }
router.post('/idle-discard', authenticateToken, async (req, res, next) => {
  try {
    const { session_id, idle_seconds } = req.body;
    const sec = Number(idle_seconds);
    if (!Number.isFinite(sec) || sec <= 0 || sec > 24 * 3600) return errorResponse(res, 'invalid_seconds', 400);
    const session = await FocusSession.findOne({ where: { id: session_id, user_id: req.user.id } });
    if (!session) return errorResponse(res, 'session_not_found', 404);
    if (session.state === 'stopped') return errorResponse(res, 'already_stopped', 400);
    await session.update({ pause_total_sec: session.pause_total_sec + Math.floor(sec) });
    await writeAudit({
      user_id: req.user.id, business_id: session.business_id,
      action: 'focus.idle_discard',
      entity_type: 'focus_session', entity_id: session.id,
      new_value: { discarded_seconds: Math.floor(sec) },
    }).catch(() => null);
    const taskInfo = await loadTaskInfo(session.task_id);
    const taskAccum = await sumStoppedFocusSeconds(session.task_id, req.user.id, session.id);
    broadcastFocus(req, req.user.id, { state: session.state, task_id: session.task_id });
    return successResponse(res, serializeSession(session, taskInfo, taskAccum));
  } catch (err) { next(err); }
});

// ─── GET /daily-prompt-items ─────────────────────────────────────
// 오늘 시작 모달용 — 오늘마감 + 확인요청 + 지연된 업무 (담당자=me)
// 사용자가 진입 시 한 번 호출하여 모달 본문 채움.
//
// ★ 운영 신고(Irene 2026-08-24) — "선택하면 좌측메뉴 업무상태가 엄청 늦게 바뀌고 콘텐츠는 계속 Loading".
//   원인: 이 라우트가 `business_id` 없이 `assignee_id` 만으로 조회해 **모든 워크스페이스**의 업무를
//   섞어 내려줬다. 다른 워크스페이스 업무를 고르면 포커스는 그 워크스페이스에서 시작되는데
//   화면은 **현재 워크스페이스**의 /tasks 로 이동해 그 업무를 못 찾고 영원히 Loading 이 된다.
//   → `business_id` 필수 + 멤버십 확인. 팝업이 제시하는 업무는 지금 보고 있는 워크스페이스 것만이다.
//   (멀티테넌트 격리 관점에서도 무스코프 조회는 원칙 위반이다 — CLAUDE.md 보안 §멀티테넌트 격리.)
//
// ★ 날짜 경계는 **워크스페이스 타임존** 기준이다 (Irene: "모든 시간은 워크스페이스 시간").
//   서버 로컬 setHours 는 tz 가 다른 워크스페이스에서 하루가 밀린다.
router.get('/daily-prompt-items', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const businessId = Number(req.query.business_id || 0);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    if (!(await assertBusinessAccess(userId, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const { todayInTz } = require('../utils/datetime');
    const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
    const tz = biz?.timezone || 'Asia/Seoul';
    // due_date 는 DATEONLY 다 — 워크스페이스 tz 의 '오늘' 문자열로 비교하면 tz 왜곡이 없다.
    //   (옛 코드는 서버 로컬 setHours 로 Date 를 만들어 tz 가 다른 워크스페이스에서 하루가 밀렸다.)
    const todayStr = todayInTz(tz);
    const [today, yesterday] = [todayStr, todayStr];   // due_date <= 오늘 · >= 오늘(오늘 마감 구간의 하한)

    const reach = await require('../services/clientTaskReach').namedTaskReachWhere(userId, businessId);   // 빠진 프로젝트의 업무는 고객에게 안 보인다(D98)
    // 1) 오늘 마감 (담당자=me, due_date <= 오늘, 미완료)
    const todayDue = await Task.findAll({
      where: {
        business_id: businessId, [Op.and]: [reach],
        assignee_id: userId,
        status: { [Op.in]: ['not_started', 'waiting', 'in_progress', 'revision_requested'] },
        due_date: { [Op.lte]: today, [Op.gte]: yesterday },
      },
      attributes: ['id', 'title', 'status', 'due_date', 'progress_percent', 'business_id', 'project_id'],
      order: [['due_date', 'ASC']], limit: 3,
    });

    // 2) 확인 요청 받음 (reviewer=me, state=pending, task.status in reviewing/revision_requested)
    const reviewerRows = await TaskReviewer.findAll({
      where: { user_id: userId, state: 'pending' },
      include: [{
        model: Task,
        where: { business_id: businessId, [Op.and]: [require('../services/reviewStage').stageWhere(), reach] },   // 외부컨펌으로 넘어간 컨펌 단계 포함
        attributes: ['id', 'title', 'status', 'due_date', 'progress_percent', 'business_id', 'project_id'],
        required: true,
      }],
      limit: 2,
    });

    // 3) 지연된 업무 (담당자=me, due_date < 오늘 시작, 미완료)
    const overdue = await Task.findAll({
      where: {
        business_id: businessId, [Op.and]: [reach],
        assignee_id: userId,
        status: { [Op.in]: ['not_started', 'waiting', 'in_progress', 'revision_requested'] },
        due_date: { [Op.lt]: yesterday },
      },
      attributes: ['id', 'title', 'status', 'due_date', 'progress_percent', 'business_id', 'project_id'],
      order: [['due_date', 'ASC']], limit: 2,
    });

    const seen = new Set();
    const pack = (arr, kind) => arr.filter(t => {
      if (seen.has(t.id)) return false;
      seen.add(t.id); return true;
    }).map(t => ({
      id: t.id, title: t.title, status: t.status, due_date: t.due_date,
      progress_percent: t.progress_percent, business_id: t.business_id,
      project_id: t.project_id, kind,
    }));

    return successResponse(res, {
      today: pack(todayDue, 'today'),
      review: pack(reviewerRows.map(r => r.Task), 'review'),
      overdue: pack(overdue, 'overdue'),
    });
  } catch (err) { next(err); }
});

// ─── GET /today-summary ──────────────────────────────────────────
// 오늘 누적 focus 시간 + session 수 (대시보드/위젯용)
router.get('/today-summary', authenticateToken, async (req, res, next) => {
  try {
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const sessions = await FocusSession.findAll({
      where: { user_id: req.user.id, started_at: { [Op.gte]: dayStart } },
      attributes: ['id', 'state', 'started_at', 'ended_at', 'pause_total_sec', 'paused_at'],
    });
    let totalSec = 0;
    for (const s of sessions) totalSec += s.computeActualSeconds();
    return successResponse(res, {
      total_seconds: totalSec,
      session_count: sessions.length,
      active_now: sessions.some(s => s.state === 'active'),
    });
  } catch (err) { next(err); }
});

// ─── GET /task-time?task_id=X ────────────────────────────────────
// WORK_FLOW §6-B — 업무별 포커스 시간: 전체 / 이번 주. 드로어 연속성('이번주 X · 전체 N').
//   본인 세션만 집계 → user 스코프로 자연 격리(남의 task 면 0). #94 캡(last_activity_at) 적용.
router.get('/task-time', authenticateToken, async (req, res, next) => {
  try {
    const taskId = Number(req.query.task_id);
    if (!taskId) return errorResponse(res, 'task_id required', 400);
    const sessions = await FocusSession.findAll({
      where: { user_id: req.user.id, task_id: taskId },
      attributes: ['started_at', 'ended_at', 'state', 'pause_total_sec', 'paused_at', 'last_activity_at'],
    });
    // 이번 주 월요일 00:00 (로컬)
    const mon = new Date(); const off = (mon.getDay() + 6) % 7; mon.setDate(mon.getDate() - off); mon.setHours(0, 0, 0, 0);
    let total = 0, week = 0;
    for (const s of sessions) {
      const sec = s.computeActualSeconds();
      total += sec;
      if (new Date(s.started_at) >= mon) week += sec;
    }
    return successResponse(res, { total_seconds: total, week_seconds: week });
  } catch (err) { next(err); }
});

// ─── GET /settings / PUT /settings ───────────────────────────────
// 개인 설정 — 5컬럼
router.get('/settings', authenticateToken, async (req, res, next) => {
  try {
    const u = await User.findByPk(req.user.id, {
      attributes: ['id', 'focus_enabled', 'focus_idle_min', 'focus_auto_pause_min', 'focus_daily_prompt', 'focus_prompt_last_dismissed_date'],
    });
    if (!u) return errorResponse(res, 'user_not_found', 404);
    return successResponse(res, u);
  } catch (err) { next(err); }
});

router.put('/settings', authenticateToken, async (req, res, next) => {
  try {
    const u = await User.findByPk(req.user.id);
    if (!u) return errorResponse(res, 'user_not_found', 404);
    const patch = {};
    if (typeof req.body.focus_enabled === 'boolean') patch.focus_enabled = req.body.focus_enabled;
    if (Number.isFinite(req.body.focus_idle_min) && req.body.focus_idle_min >= 5 && req.body.focus_idle_min <= 120) {
      patch.focus_idle_min = Math.floor(req.body.focus_idle_min);
    }
    if (Number.isFinite(req.body.focus_auto_pause_min) && req.body.focus_auto_pause_min >= 10 && req.body.focus_auto_pause_min <= 240) {
      patch.focus_auto_pause_min = Math.floor(req.body.focus_auto_pause_min);
    }
    if (typeof req.body.focus_daily_prompt === 'boolean') patch.focus_daily_prompt = req.body.focus_daily_prompt;
    if (req.body.focus_prompt_last_dismissed_date === null) patch.focus_prompt_last_dismissed_date = null;
    if (typeof req.body.focus_prompt_last_dismissed_date === 'string') patch.focus_prompt_last_dismissed_date = req.body.focus_prompt_last_dismissed_date;
    await u.update(patch);
    return successResponse(res, {
      focus_enabled: u.focus_enabled,
      focus_idle_min: u.focus_idle_min,
      focus_auto_pause_min: u.focus_auto_pause_min,
      focus_daily_prompt: u.focus_daily_prompt,
      focus_prompt_last_dismissed_date: u.focus_prompt_last_dismissed_date,
    });
  } catch (err) { next(err); }
});

module.exports = router;
