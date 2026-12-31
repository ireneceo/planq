// PlanQ 안내방 — 워크스페이스 쪽(2026-11-04, docs/PLANQ_GUIDE_ROOM_DESIGN.md §1).
// 메시지 읽기·쓰기는 Q talk 의 보통 대화 라우트를 그대로 쓴다(참여자만 — access_scope 사적 방 줄).
// 여기는 «방 찾기 · 들어가기 · PlanQ 팀에게 묻기» + «기능 안내»(메뉴 열람 신호 · 끄기/켜기). 워크스페이스 사람 멤버만(고객·게스트·비멤버 403).
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const supportRoom = require('../services/supportRoom');

router.use(authenticateToken);

const bizOf = (req) => Number(req.query.business_id || (req.body && req.body.business_id)) || null;

// GET /api/support-room?business_id= → { conversation_id, joined, can_join, human_requested }
router.get('/', async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const r = await supportRoom.roomForMember(biz, req.user.id, req.app.get('io'));
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// audit-exempt: 자기 자신을 이 방 참여자로 넣는 것뿐(다른 사람 권한 변화 없음)
router.post('/join', async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const r = await supportRoom.join(biz, req.user.id, req.app.get('io'));
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// audit-exempt: 안내방 상태 표시(human_requested_at)만 바꾼다 — 방에 남는 안내 줄이 기록이다
router.post('/human', perUserLimiter('support-human', { windowMs: 60 * 1000, max: 3, message: 'too_many' }), async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const r = await supportRoom.requestHuman(biz, req.user.id, req.app.get('io'));
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// «기능 안내»(2026-12-11, docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md) — 화면이 «이 메뉴를 열었다» 를 알린다.
//   판정·기록은 services/supportTour 한 곳. 메뉴 열람 자체는 저장하지 않는다(방이 받은 팁 키만). 비멤버·고객 403 · 모르는 메뉴는 200 never.
// audit-exempt: 화면 신호 — 바뀌는 것은 안내방에 Cue 안내 한 줄(방에 남는 글이 기록이다)
router.post('/seen', perUserLimiter('support-seen', { windowMs: 60 * 1000, max: 20, message: 'too_many' }), async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const menu = String((req.body && req.body.menu) || '').slice(0, 40);
    const r = await require('../services/supportTour').onSeen({ businessId: biz, userId: req.user.id, menu, io: req.app.get('io') });
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, { status: r.status });
  } catch (err) { next(err); }
});

// [기능 안내 끄기]/[다시 받기] — 안내방 참여자, 방 단위(PlanQ 가 먼저 거는 말 전부). 감사는 서비스가 쓴다(support.tour_off/on).
// audit-exempt: 감사는 services/supportTour.setOff 가 쓴다(support.tour_off/on — 바뀐 경우에만)
router.post('/tour', perUserLimiter('support-tour', { windowMs: 60 * 1000, max: 10, message: 'too_many' }), async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const r = await require('../services/supportTour').setOff({ businessId: biz, userId: req.user.id, off: !!(req.body && req.body.off) });
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// audit-exempt: 본인 알림 설정(알림 설정 화면의 한 줄과 같은 값) — 다른 사람에게 영향 없음
router.post('/notify', perUserLimiter('support-notify', { windowMs: 60 * 1000, max: 20, message: 'too_many' }), async (req, res, next) => {
  try {
    const biz = bizOf(req);
    if (!biz) return errorResponse(res, 'business_id_required', 400);
    const r = await supportRoom.setNotifyOff(biz, req.user.id, !!(req.body && req.body.off));
    if (!r) return errorResponse(res, 'forbidden', 403);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

module.exports = router;
