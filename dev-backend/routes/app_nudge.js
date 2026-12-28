// 앱 설치 권유 카드 — 본인 상태 읽기·사건 기록 (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md §D·F).
//   GET  /api/app-nudge        → { installed:{desktop,desktop_mac,phone,phone_ios,phone_android}, can_show:{desktop,phone,remove,cleanup} }  (본인 것만)
//   POST /api/app-nudge/event  { card, variant, surface, role_group, event: shown|click|later|stop } → 204
//   ★ 사람 단위 기기 상태 — 워크스페이스 자료가 아니다(business_id 없음). user_id 는 늘 토큰의 본인.
//   ★ 대리 로그인은 기록하지 않고 카드도 안 띄운다(can_show 전부 false).
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { perUserLimiter } = require('../middleware/costGuard');
const { successResponse } = require('../middleware/errorHandler');
const { nudgeState, recordEvent } = require('../services/appNudge');

const eventLimit = perUserLimiter('app-nudge-event', { windowMs: 60_000, max: 20 });

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const s = await nudgeState(req.user.id);
    if (req.user.impersonator) {
      s.can_show = { desktop: false, phone: false, remove: false, cleanup: false };
      s.installed.phone_ios = false; s.installed.phone_android = false;   // «앱으로 보기» — 관리자 폰의 앱은 그 사람 계정이 아니다
    }
    return successResponse(res, s);
  } catch (e) { next(e); }
});

// audit-exempt: 설치 권유 카드의 보임·누름·닫기 신호(측정·쉼 판정) — 사용자 데이터 변경이 아니다
router.post('/event', authenticateToken, eventLimit, async (req, res) => {
  try {
    if (!req.user.impersonator) await recordEvent(req.user.id, req.body || {});
  } catch (e) {
    console.warn('[app-nudge]', e.message);
  }
  res.status(204).end();
});

module.exports = router;
