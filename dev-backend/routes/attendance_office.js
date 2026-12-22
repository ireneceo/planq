// /api/attendance — 사무실 네트워크 확인 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §9)
//   판정·쓰기는 services/attendanceOffice 한 곳. 여기는 권한·입출력만. 새 공개(무인증) 라우트 없음.
//   «지금 접속한 곳» 은 요청 주소로 서버가 정한다 — 화면이 주소를 보내지 않는다(§4.1). 응답에 원 주소를 싣지 않는다(가린 값만).
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');

const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const A = require('../services/attendanceTransition');
const O = require('../services/attendanceOffice');
const { requireMember, isManager, serializeDay } = require('../services/attendanceAccess');

const officeLimiter = rateLimit({
  windowMs: 60 * 1000, max: 30,
  keyGenerator: (req) => (req.user?.id ? `attnoffice-u${req.user.id}` : `attnoffice-ip${ipKeyGenerator(req.ip)}`),
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'too_many_requests' },
});

function sendErr(res, next, err) {
  if (err && typeof err.code === 'string' && Number.isInteger(err.status)) return errorResponse(res, err.code, err.status);
  return next(err);
}
/** 대표·관리자만. 실패면 응답하고 null. */
async function managerScope(req, res, businessId) {
  const scope = await requireMember(req, res, businessId);
  if (!scope) return null;
  if (!isManager(scope)) { errorResponse(res, 'forbidden', 403); return null; }
  return scope;
}
/** 다른 관리자 창의 설정·팀 화면이 다시 읽게 — 신호만(값 없음). */
function signal(businessId) {
  const io = A.getIO();
  if (io) { try { io.to(`business:${businessId}`).emit('attendance:office', { business_id: businessId }); } catch { /* 신호 실패는 무시 */ } }
}
const bizOf = (req) => Number(req.query.business_id || req.body?.business_id);

// ─── GET /office-settings — 설정 화면 한 벌 ───────────────────────
router.get('/office-settings', authenticateToken, async (req, res, next) => {
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    const today = await A.todayFor(businessId);
    const data = await O.overview({ businessId, adminIp: O.requestIp(req), today });
    data.exempt_user_ids = [...(await O.exemptSet(businessId))];
    return successResponse(res, data);
  } catch (err) { return sendErr(res, next, err); }
});

// ─── PUT /office-settings — 모드·퇴근도 확인 ─────────────────────
router.put('/office-settings', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.setSettings(attendance.office_settings)
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    const s = await O.setSettings({ businessId, actorUserId: req.user.id, mode: req.body.mode, scope: req.body.scope, arrival: req.body.arrival });
    signal(businessId);
    return successResponse(res, s);
  } catch (err) { return sendErr(res, next, err); }
});

// ─── POST /office-networks — {name, from:'current'} 또는 {name, cidr} ─
router.post('/office-networks', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.addNetwork
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    const fromCurrent = req.body.from === 'current';
    const ip = O.requestIp(req);
    if (fromCurrent && !ip) return errorResponse(res, 'office_ip_not_public', 400);
    const row = await O.addNetwork({
      businessId, actorUserId: req.user.id, name: req.body.name,
      ...(fromCurrent ? { fromIp: ip } : { cidr: req.body.cidr }),
    });
    signal(businessId);
    return successResponse(res, { id: row.id, name: row.name, masked: O.maskCidr(row.cidr) });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── PATCH /office-networks/:id — 이름만 ─────────────────────────
router.patch('/office-networks/:id', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.renameNetwork
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    const row = await O.renameNetwork({ businessId, actorUserId: req.user.id, id: Number(req.params.id), name: req.body.name });
    signal(businessId);
    return successResponse(res, { id: row.id, name: row.name, masked: O.maskCidr(row.cidr) });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── DELETE /office-networks/:id — 판정에서 뺀다(행은 남긴다) ──────
router.delete('/office-networks/:id', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.removeNetwork
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    await O.removeNetwork({ businessId, actorUserId: req.user.id, id: Number(req.params.id) });
    signal(businessId);
    return successResponse(res, { id: Number(req.params.id), removed: true });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── POST /office-suggestion/accept|dismiss — {hash} ─────────────
//   accept 는 지금 접속한 주소의 해시가 같을 때만(멀리서 남의 주소를 등록하는 길이 없다 · Fable F3).
router.post('/office-suggestion/accept', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.addNetwork
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    const row = await O.acceptSuggestion({
      businessId, actorUserId: req.user.id, adminIp: O.requestIp(req), hash: String(req.body.hash || ''),
      name: req.body.name, today: await A.todayFor(businessId),
    });
    signal(businessId);
    return successResponse(res, { id: row.id, name: row.name, masked: O.maskCidr(row.cidr) });
  } catch (err) { return sendErr(res, next, err); }
});
router.post('/office-suggestion/dismiss', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.dismissSuggestion
  try {
    const businessId = bizOf(req);
    if (!(await managerScope(req, res, businessId))) return;
    await O.dismissSuggestion({ businessId, actorUserId: req.user.id, hash: req.body.hash });
    signal(businessId);
    return successResponse(res, { dismissed: true });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── PUT /members/:userId/office-exempt — «사무실 확인 안 함» ──────
router.put('/members/:userId/office-exempt', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 services/attendanceOffice.setExempt
  try {
    const businessId = bizOf(req);
    const scope = await managerScope(req, res, businessId);
    if (!scope) return;
    if (typeof req.body?.exempt !== 'boolean') return errorResponse(res, 'invalid_exempt', 400);
    const role = scope.isPlatformAdmin ? 'platform_admin' : (scope.isOwner ? 'owner' : 'admin');
    const exempt = await O.setExempt({ businessId, actorUserId: req.user.id, targetUserId: Number(req.params.userId), exempt: req.body.exempt, actorRole: role });
    signal(businessId);
    return successResponse(res, { user_id: Number(req.params.userId), exempt });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── POST /office-notice/ack — 직원 안내 «알겠어요» ─────────────────
router.post('/office-notice/ack', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 안내를 본 시각만 남긴다(기록 변경 아님)
  try {
    const businessId = bizOf(req);
    if (!(await requireMember(req, res, businessId))) return;
    await O.ackNotice({ businessId, userId: req.user.id });
    return successResponse(res, { ok: true });
  } catch (err) { return sendErr(res, next, err); }
});

// ─── POST /days/:id/place-reason — 사무실 밖 사유(본인 · 오늘·어제 · 한 번) ─
router.post('/days/:id/place-reason', authenticateToken, officeLimiter, async (req, res, next) => { // audit-exempt: 감사는 attendanceTransition.setPlaceReason(attendance.place_reason)
  try {
    const { AttendanceDay } = require('../models');
    const day = await AttendanceDay.findByPk(Number(req.params.id), { attributes: ['id', 'business_id', 'user_id'] });
    if (!day) return errorResponse(res, 'not_found', 404);
    if (!(await requireMember(req, res, day.business_id))) return;
    if (day.user_id !== req.user.id) return errorResponse(res, 'forbidden', 403);
    const updated = await A.setPlaceReason({ dayId: day.id, userId: req.user.id, reason: req.body.reason });
    const live = await A.liveTotals(updated);
    return successResponse(res, serializeDay(updated, live));
  } catch (err) { return sendErr(res, next, err); }
});

module.exports = router;
