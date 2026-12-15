// GET /api/attendance/stats/daily — 한 사람 × 한 달 날짜별 출근·퇴근·휴게·근무·기준 초과 (2026-12-15 운영 피드백 #477)
//   관리자(owner/admin)는 아무 멤버나, 멤버는 본인만(남의 user_id 는 403) — 월 통계(/stats)와 같은 열람 범위.
//   수식은 services/attendanceDaily.basisFor·overtimeOf — 월 통계와 한 함수(날짜별 합 = 월 «기준 초과»).
//   attendance.js 가 이 라우터를 /stats 앞에 붙인다(server.js 마운트 없음).
const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const { BusinessMember, AttendanceDay } = require('../models');
const A = require('../services/attendanceTransition');
const { requireMember, isManager } = require('../services/attendanceAccess');
const { dailyRows } = require('../services/attendanceDaily');

const router = express.Router();

router.get('/stats/daily', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const userId = req.query.user_id ? Number(req.query.user_id) : req.user.id;
    if (!Number.isInteger(userId) || userId <= 0) return errorResponse(res, 'user_id_invalid', 400);
    if (userId !== req.user.id && !isManager(scope)) return errorResponse(res, 'forbidden', 403);
    if (userId !== req.user.id) {
      // 이 워크스페이스 사람만 — 내보낸 멤버(removed_at, 기본 범위가 숨김)도 지난 기록은 월 표에 나오므로 같이 연다.
      //   멤버 행이 있거나(내보냄 포함) 이 워크스페이스 근태 기록이 있으면 된다. 남의 워크스페이스 사람은 없는 것과 같다(404).
      const m = await BusinessMember.unscoped().findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['id'] })
        || await AttendanceDay.findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['id'] });
      if (!m) return errorResponse(res, 'not_found', 404);
    }
    // 기간 — from&to(통계 › 기간 선택, 최대 366일) 또는 month(옛 호출 그대로)
    let from; let to; let month = null;
    if (req.query.from || req.query.to) {
      from = String(req.query.from || ''); to = String(req.query.to || '');
      const R = require('../services/attendanceReport');
      if (!R.isRealDate(from) || !R.isRealDate(to) || from > to) return errorResponse(res, 'invalid_range', 400);
      if (R.daysBetween(from, to) > R.MAX_REPORT_DAYS) return errorResponse(res, 'range_too_long', 400);
    } else {
      month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : (await A.todayFor(businessId)).slice(0, 7);
      from = `${month}-01`;
      const [y, mo] = month.split('-').map(Number);
      to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
    }
    const tz = await A.workspaceTz(businessId);
    const data = await dailyRows({ businessId, userId, from, to, tz });
    return successResponse(res, { month, from, to, user_id: userId, ...data });
  } catch (err) { next(err); }
});

module.exports = router;
