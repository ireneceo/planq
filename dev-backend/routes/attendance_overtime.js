// GET/PUT /api/attendance/overtime-settings — «기준 초과 계산» 설정(대표·관리자) · routes/attendance.js 가 붙인다.
//   읽기·검증·저장은 services/attendanceOtSettings 한 곳. 멤버는 /stats/daily 응답의 settings 로만 본다.
//   2026-12-15 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §13 · Fable calc 설계.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const { requireMember, isManager } = require('../services/attendanceAccess');
const OT = require('../services/attendanceOtSettings');

const router = express.Router();
const writeLimiter = rateLimit({
  windowMs: 60 * 1000, max: 20,
  keyGenerator: (req) => (req.user?.id ? `attnot-u${req.user.id}` : `attnot-ip${ipKeyGenerator(req.ip)}`),
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again shortly.' },
});

function sendErr(res, next, err) {
  if (err && typeof err.code === 'string' && Number.isInteger(err.status)) return errorResponse(res, err.code, err.status);
  return next(err);
}

router.get('/overtime-settings', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, await OT.load(businessId));
  } catch (err) { return sendErr(res, next, err); }
});

// audit-exempt: 감사는 services/attendanceOtSettings.save 가 바뀐 것이 있을 때 attendance.overtime_settings 로 남긴다
router.put('/overtime-settings', authenticateToken, writeLimiter, async (req, res, next) => {
  try {
    const businessId = Number(req.body.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const { ot_hours, flex_break_min, early } = req.body || {};
    const payload = {};
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'ot_hours')) payload.ot_hours = ot_hours;
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'flex_break_min')) payload.flex_break_min = flex_break_min;
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'early')) payload.early = early;
    return successResponse(res, await OT.save({ businessId, actorUserId: req.user.id, payload }));
  } catch (err) { return sendErr(res, next, err); }
});

module.exports = router;
