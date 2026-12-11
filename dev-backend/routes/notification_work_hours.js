// /api/notifications/work-hours — 근무 시간 맞춤 알림 설정 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §4)
//   GET  /          본인 설정 + 추천값 + 지금 상태(business_id 를 주면 그 워크스페이스 휴일·휴가까지)
//   PUT  /          본인 설정 저장(upsert) — 소켓 user 방 `work-hours:changed`(다른 기기 갱신)
//   GET  /status    그 워크스페이스 직원만 — 담당자들이 지금 근무 밖인지 불리언만(시간표·사유는 내보내지 않는다)
// server.js 에서 /api/notifications 보다 **앞**에 붙는다(그쪽 라우터의 /:id 류와 겹치지 않게).
const express = require('express');
const MAX_STATUS_IDS = 50;
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const { perUserLimiter } = require('../middleware/costGuard');
const { assertWorkspaceAccess, isMemberOrAbove } = require('../middleware/access_scope');
const { NotificationWorkHours, BusinessMember } = require('../models');
const WH = require('../services/notifyWorkHours');

const writeLimiter = perUserLimiter('notif-work-hours', { windowMs: 60 * 1000, max: 30 });
const statusLimiter = perUserLimiter('notif-work-hours-status', { windowMs: 60 * 1000, max: 60 });

function settingView(row) {
  if (!row) return null;
  let schedule = row.schedule;
  if (typeof schedule === 'string') { try { schedule = JSON.parse(schedule); } catch { schedule = null; } }
  return { enabled: !!row.enabled, timezone: row.timezone, schedule, skip_holidays: !!row.skip_holidays, skip_leave: !!row.skip_leave };
}

/** business_id 가 있으면 그 워크스페이스 사람인지 본다. 없으면 null(시간표만 판정). 없는 권한이면 false. */
async function scopedBiz(req) {
  const raw = req.query.business_id ?? req.body?.business_id;
  if (raw === undefined || raw === null || raw === '') return null;
  const bizId = Number(raw);
  if (!Number.isInteger(bizId) || bizId <= 0) return false;
  const scope = await assertWorkspaceAccess(req.user.id, bizId, req.user.platform_role);
  return scope ? bizId : false;
}

async function respond(req, res, row, bizId) {
  const [suggested, now] = await Promise.all([
    WH.suggest(req.user.id, bizId || null),
    WH.isOffNow(req.user.id, bizId || null),
  ]);
  return successResponse(res, { setting: settingView(row), suggested, now: { off: !!now.off, reason: now.off ? now.reason : null } });
}

router.get('/', authenticateToken, async (req, res) => {
  try {
    const bizId = await scopedBiz(req);
    if (bizId === false) return errorResponse(res, 'forbidden', 403);
    const row = await NotificationWorkHours.findByPk(req.user.id);
    return respond(req, res, row, bizId);
  } catch (e) {
    console.error('[work-hours GET]', e.message);
    return errorResponse(res, 'server_error', 500);
  }
});

// audit-exempt: 본인 알림 수신 설정(NotificationPref PUT 과 같은 계열 — 남의 데이터를 바꾸지 않는다)
router.put('/', authenticateToken, writeLimiter, async (req, res) => {
  try {
    const bizId = await scopedBiz(req);
    if (bizId === false) return errorResponse(res, 'forbidden', 403);
    let value;
    try { value = WH.normalize(req.body); } catch (e) {
      if (e instanceof WH.WorkHoursError) return errorResponse(res, e.code, 400);
      throw e;
    }
    const [row] = await NotificationWorkHours.upsert({ user_id: req.user.id, ...value }, { returning: true });
    const fresh = row && row.user_id ? row : await NotificationWorkHours.findByPk(req.user.id);
    try {
      const io = req.app.get('io') || global.__planqIo;
      if (io) io.to(`user:${req.user.id}`).emit('work-hours:changed', { user_id: req.user.id });
    } catch { /* 소켓 실패해도 저장은 됐다 */ }
    return respond(req, res, fresh, bizId);
  } catch (e) {
    console.error('[work-hours PUT]', e.message);
    return errorResponse(res, 'server_error', 500);
  }
});

router.get('/status', authenticateToken, statusLimiter, async (req, res) => {
  try {
    const bizId = Number(req.query.business_id);
    if (!Number.isInteger(bizId) || bizId <= 0) return errorResponse(res, 'business_id_required', 400);
    const scope = await assertWorkspaceAccess(req.user.id, bizId, req.user.platform_role);
    if (!scope || !isMemberOrAbove(scope)) return errorResponse(res, 'forbidden', 403);
    const ids = [...new Set(String(req.query.user_ids || '').split(',').map((s) => Number(s)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_STATUS_IDS);
    if (!ids.length) return successResponse(res, []);
    // 그 워크스페이스 활성 직원만 답한다 — 나머지(고객·다른 워크스페이스 사람)는 빠뜨린다
    const members = await BusinessMember.findAll({
      where: { business_id: bizId, user_id: ids, removed_at: null },
      attributes: ['user_id', 'role'],
      limit: MAX_STATUS_IDS,   // 한 번에 묻는 사람 수 상한 — 목록이 아니라 지정한 사람만 답한다
    });
    const staff = members.filter((m) => ['owner', 'admin', 'member'].includes(m.role)).map((m) => Number(m.user_id));
    const out = [];
    for (const uid of staff) out.push({ user_id: uid, off_now: !!(await WH.isOffNow(uid, bizId)).off });
    return successResponse(res, out);
  } catch (e) {
    console.error('[work-hours status]', e.message);
    return errorResponse(res, 'server_error', 500);
  }
});

module.exports = router;
