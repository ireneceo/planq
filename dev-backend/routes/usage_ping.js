// 사용 통계 접속 신호 — POST /api/usage/ping (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md · Fable 차단 5)
//   body { business_id, client_kind?, device?(phone|tablet|pc), menu?, idle? }(idle = 창은 보이는데 2분 입력 없음 — 접속 상태만, DB 안 씀) → 204(거절 사유를 화면에 알리지 않는다 · 화면은 재시도하지 않는다).
//   예외: 로그인 없음 401 · 분당 30 넘음 429(공용 한도기 응답 — 화면은 결과를 보지 않으므로 같은 뜻이다).
//   판정·쓰기는 services/usageAnalytics/ping.recordPing 한 곳.
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { perUserLimiter } = require('../middleware/costGuard');
const { recordPing } = require('../services/usageAnalytics/ping');
const { deviceOf } = require('../services/usageAnalytics/devices');

// 정상 화면은 분당 몇 번이다(메뉴 바꿀 때·창 복귀·2분 맥박). 넘치면 조용히 버린다.
const pingLimit = perUserLimiter('usage-ping', { windowMs: 60_000, max: 30 });

// audit-exempt: 접속·메뉴 신호(사용 통계 집계) — 사용자 데이터 변경이 아니고 분당 수십 번 와서 감사 로그를 묻는다
router.post('/ping', authenticateToken, pingLimit, async (req, res) => {
  try {
    const b = req.body || {};
    const menu = typeof b.menu === 'string' && b.menu.length <= 30 ? b.menu : null;
    await recordPing({
      userId: req.user.id,
      businessId: Number(b.business_id),
      clientKind: typeof b.client_kind === 'string' ? b.client_kind.slice(0, 12) : null,
      device: deviceOf(b.device),
      menu,
      idle: b.idle === true,
      impersonator: req.user.impersonator,
    });
  } catch (e) {
    console.warn('[usage-ping]', e.message);
  }
  res.status(204).end();
});

module.exports = router;
