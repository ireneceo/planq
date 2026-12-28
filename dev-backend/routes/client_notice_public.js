// routes/client_notice_public.js — 안내 메일 «더 받지 않기» **무인증** 표면 (`/api/notice-optout`). 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §5
//   ★ GET 은 아무것도 바꾸지 않는다 — 회사 메일 보안 장치가 링크를 미리 열어 본다.
//   ★ 틀린 열쇠·없는 줄·지워진 워크스페이스는 전부 같은 404. 응답은 세 칸뿐(제목·본문·다른 받는 사람 없음).
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const optout = require('../services/clientNoticeOptout');

const ipLimiter = (name, windowMs, max) => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (r) => `${name}-${ipKeyGenerator(r.ip)}`,
  message: { success: false, message: 'too_many_requests' },
});
router.use(ipLimiter('notice-optout-m', 60 * 1000, 20), ipLimiter('notice-optout-h', 60 * 60 * 1000, 100));

function maskEmail(e) {
  const [name, domain] = String(e).split('@');
  return `${Array.from(name)[0] || ''}***@${domain || ''}`;
}
async function view(ctx) {
  const stopped = await optout.optedOutSet(ctx.business.id, [ctx.recipient.email_norm]);
  return { workspace_name: ctx.business.brand_name || ctx.business.name || '', email_masked: maskEmail(ctx.recipient.email_norm), stopped: stopped.size > 0 };
}
const load = async (req, res) => {
  const ctx = await optout.resolve(req.params.token);
  if (!ctx) errorResponse(res, 'not_found', 404);
  return ctx;
};

router.get('/:token', async (req, res, next) => {
  try {
    const ctx = await load(req, res); if (!ctx) return undefined;
    return successResponse(res, await view(ctx));
  } catch (e) { return next(e); }
});

// audit-exempt: 로그인 없는 받는 사람의 선택 — 누가·언제·어느 길로는 client_notice_optouts 줄이 남긴다
router.post('/:token', async (req, res, next) => {
  try {
    const ctx = await load(req, res); if (!ctx) return undefined;
    const action = (req.body || {}).action;
    if (!['stop', 'resume'].includes(action)) return errorResponse(res, 'invalid_action', 400);
    await optout.setStopped(ctx.business.id, ctx.recipient.email_norm, action === 'stop', 'page');
    return successResponse(res, await view(ctx));
  } catch (e) { return next(e); }
});

// 메일 앱의 «수신 거부» 단추(RFC 8058) — POST 만
// audit-exempt: 위와 같다(client_notice_optouts 에 남는다)
router.post('/:token/one-click', async (req, res, next) => {
  try {
    const ctx = await load(req, res); if (!ctx) return undefined;
    await optout.setStopped(ctx.business.id, ctx.recipient.email_norm, true, 'one_click');
    return successResponse(res, null);
  } catch (e) { return next(e); }
});

module.exports = router;
