// 권유 카드 닫기 — 본인 기록 읽기·쓰기 (2026-12-17 · docs/NOTICE_FATIGUE_DESIGN.md §2.4).
//   GET    /api/me/dismissals?business_id=N        → { <key>: { count, last_at } }
//   POST   /api/me/dismissals { business_id, key } → 204 (닫은 횟수 +1)
//   DELETE /api/me/dismissals { business_id, key } → 204 (사람이 되돌림 — 기록 지움)
//   ★ user_id 는 늘 토큰의 본인 · business_id 는 멤버일 때만(아니면 403) · 대리 로그인은 쓰지 않는다(읽기는 됨).
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { perUserLimiter } = require('../middleware/costGuard');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const svc = require('../services/userDismissals');

const writeLimit = perUserLimiter('me-dismissals', { windowMs: 60_000, max: 30 });

async function scope(req, res, src) {
  const bid = Number(src.business_id);
  if (!Number.isInteger(bid) || bid <= 0) { errorResponse(res, 'business_id_required', 400); return null; }
  if (!(await svc.isMember(req.user.id, bid))) { errorResponse(res, 'forbidden', 403); return null; }
  return bid;
}

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const bid = await scope(req, res, req.query);
    if (!bid) return;
    return successResponse(res, await svc.list(req.user.id, bid));
  } catch (e) { next(e); }
});

// audit-exempt: 권유 카드 닫기·펼치기 — 화면 표시 기록(본인 것만)이고 업무 데이터 변경이 아니다
router.post('/', authenticateToken, writeLimit, async (req, res, next) => {
  try {
    const bid = await scope(req, res, req.body || {});
    if (!bid) return;
    const key = String((req.body || {}).key || '');
    if (!svc.KEYS.includes(key)) return errorResponse(res, 'invalid_key', 400);
    if (!req.user.impersonator) await svc.record(req.user.id, bid, key);
    return res.status(204).end();
  } catch (e) { next(e); }
});

// audit-exempt: 위와 같음
router.delete('/', authenticateToken, writeLimit, async (req, res, next) => {
  try {
    const bid = await scope(req, res, req.body || {});
    if (!bid) return;
    const key = String((req.body || {}).key || '');
    if (!svc.KEYS.includes(key)) return errorResponse(res, 'invalid_key', 400);
    if (!req.user.impersonator) await svc.clear(req.user.id, bid, key);
    return res.status(204).end();
  } catch (e) { next(e); }
});

module.exports = router;
