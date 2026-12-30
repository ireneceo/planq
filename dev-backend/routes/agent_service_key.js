// 서버 연결 열쇠(상황판 → PlanQ 받은편지함 1단계) — 발급·상태·회수. 설계 docs/BOARD_SERVICE_KEY_DESIGN.md (Fable 설계 FIX 7~9).
//
//   대표만(워크스페이스 삭제와 같은 loadOwnedBusiness — 대리 로그인 거절) · 발급은 비밀번호 다시 입력(구글·애플 전용 계정은 이유를 알려 막는다).
//   토큰은 발급 응답에 한 번만 — 저장하지 않는다(refresh 는 해시만). 응답은 no-store.
//   판정·발급·회수는 services/agent_oauth/service 한 곳.
const express = require('express');
const bcrypt = require('bcryptjs');
const { User } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const stepUp = require('../services/stepUp');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { loadOwnedBusiness, OAUTH_SENTINEL_PREFIX } = require('./workspace_deletion');
const svc = require('../services/agent_oauth/service');
const cfg = require('../services/agent_oauth/config');

const router = express.Router();
const issueLimit = perUserLimiter('service-key', { windowMs: 15 * 60 * 1000, max: 10, message: 'too_many_attempts' });

const noStore = (res) => res.set('Cache-Control', 'no-store');

// GET 상태 — 토큰 없음
router.get('/service-key/:id', authenticateToken, async (req, res, next) => {
  try {
    const biz = await loadOwnedBusiness(req, res);
    if (!biz) return;
    noStore(res);
    return successResponse(res, { enabled: cfg.enabled() && !!cfg.tokenSecret(), mcp_url: cfg.RESOURCE, ...(await svc.keyStatus(biz.id)) });
  } catch (err) { next(err); }
});

// POST 발급(다시 발급) — 살아 있는 열쇠는 닫고 새로. 비밀번호 필요.
router.post('/service-key/:id', authenticateToken, issueLimit, async (req, res, next) => { // audit-exempt: 감사는 services/agent_oauth/service.auditKey(agent_grant.create/revoke — 누른 대표가 actor)
  try {
    const biz = await loadOwnedBusiness(req, res);
    if (!biz) return;
    noStore(res);
    const me = await User.findByPk(req.user.id, { attributes: ['id', 'password_hash'] });
    if (!me) return errorResponse(res, 'user_not_found', 404);
    if (await stepUp.isOn(req)) {
      if (!(await stepUp.guard(req, res, 'ai_key'))) return undefined;   // «보안» 이 켜진 사람 — 비밀번호 칸 대신 본인 확인
    } else {
      if (me.password_hash && me.password_hash.startsWith(OAUTH_SENTINEL_PREFIX)) {
        return res.status(400).json({ success: false, message: 'oauth_otp_required', code: 'oauth_otp_required' });
      }
      const password = req.body?.password;
      if (!password) return errorResponse(res, 'password_required', 400);
      if (!(await bcrypt.compare(String(password), me.password_hash || ''))) return errorResponse(res, 'invalid_password', 403);
    }
    try {
      const key = await svc.issueKey(req, biz.id, me.id);
      return successResponse(res, key);
    } catch (e) {
      if (['agent_disabled', 'service_user_invalid', 'owner_only', 'workspace_not_found'].includes(e.code)) {
        return errorResponse(res, e.code, e.code === 'owner_only' ? 403 : e.code === 'workspace_not_found' ? 404 : 409);
      }
      throw e;
    }
  } catch (err) { next(err); }
});

// DELETE 회수 — 다음 호출부터 401
router.delete('/service-key/:id', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 services/agent_oauth/service.auditKey
  try {
    const biz = await loadOwnedBusiness(req, res);
    if (!biz) return;
    noStore(res);
    const n = await svc.revokeKey(req, biz.id, req.user.id);
    return successResponse(res, { revoked: n });
  } catch (err) { next(err); }
});

module.exports = router;
