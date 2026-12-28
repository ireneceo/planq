// routes/client_notices.js — 고객 안내 메일 (`/api/client-notices`, 인증). 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §8·§9
//   ★ 대표·관리자만. 판정·한도·검증은 services/clientNotice 한 곳 — 여기는 권한·모양·감사만.
//   ★ 이 파일은 메일을 보내지 않는다 — 대기줄에 넣고 끝낸다(발송은 services/clientNoticeWorker).
//   ★ 화면이 ConfirmDialog 로 보낼 주소를 보여 준 뒤에만 POST 한다(CLAUDE.md «외부 발송은 확인»).
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { logAudit } = require('../services/auditService');
const svc = require('../services/clientNotice');

const sendLimit = perUserDaily('client-notice-send', { perMin: 3, perDay: 20 });
const aiLimit = perUserDaily('client-notice-ai', { perMin: 10, perDay: 100 });

async function managerOnly(req, res, next) {
  try {
    const scope = await getUserScope(req.user.id, Number(req.params.businessId), req.user.platform_role);
    if (!(scope.isOwner || scope.isAdmin || scope.isPlatformAdmin)) return errorResponse(res, 'forbidden', 403);
    return next();
  } catch (e) { return next(e); }
}
const gate = [authenticateToken, checkBusinessAccess, requireMenu('qsale', 'write'), managerOnly];
const bizOf = (req) => Number(req.params.businessId);
const fail = (res, next, e) => (e instanceof svc.NoticeError
  ? res.status(e.status).json({ success: false, message: e.code, code: e.code, ...(e.extra || {}) }) : next(e));

router.get('/:businessId/candidates', ...gate, async (req, res, next) => {
  try { return successResponse(res, await svc.candidates(req.user, bizOf(req), req.query.project_id)); } catch (e) { return fail(res, next, e); }
});

// audit-exempt: 초안만 돌려준다 — 저장·발송 없음(사용량은 cue_usage 가 센다)
router.post('/:businessId/ai-draft', ...gate, ...aiLimit, async (req, res, next) => {
  try {
    const b = req.body || {};
    const instruction = String(b.instruction || '').trim();
    if (!instruction) return errorResponse(res, 'instruction_required', 400, 'instruction_required');
    if (instruction.length > 1000) return errorResponse(res, 'instruction_too_long', 400, 'instruction_too_long');
    const business = await svc.loadBusiness(bizOf(req));
    await svc.assertUsable(bizOf(req), business);
    const cur = b.current && (b.current.subject || b.current.body) ? b.current : null;
    const r = await require('../services/cue_orchestrator').generateClientNoticeDraft({ businessId: bizOf(req), userId: req.user.id }, {
      businessName: business.brand_name || business.name, instruction, language: b.lang === 'en' ? 'en' : 'ko', current: cur,
    });
    if (r.error) return errorResponse(res, r.error, r.error === 'usage_limit_exceeded' ? 429 : 502, r.error);
    return successResponse(res, r.draft);
  } catch (e) { return fail(res, next, e); }
});

// audit-exempt: 미리보기 — 저장·발송 없음
router.post('/:businessId/preview', ...gate, async (req, res, next) => {
  try { return successResponse(res, await svc.preview(req.user, bizOf(req), req.body)); } catch (e) { return fail(res, next, e); }
});

router.post('/:businessId', ...gate, ...sendLimit, async (req, res, next) => {
  try {
    const { notice, created, draft } = await svc.create(req.user, bizOf(req), req.body);
    if (created) {
      // 주소 목록·본문은 감사에 싣지 않는다(표에 있다)
      logAudit(req, {
        action: 'client_notice.send', targetType: 'client_notice', targetId: notice.id, businessId: bizOf(req),
        newValue: {
          recipients: draft.recipients.length, direct: draft.recipients.filter((r) => !r.client_id).length,
          buttons: draft.buttons.map((b) => b.kind), promo_flag: draft.promo.flag, promo_words: draft.promo.words,
        },
      });
    }
    return successResponse(res, { notice: { id: notice.id, status: notice.status, recipient_count: notice.recipient_count } }, null, created ? 201 : 200);
  } catch (e) { return fail(res, next, e); }
});

router.get('/:businessId', ...gate, async (req, res, next) => {
  try {
    const page = parsePagination(req, { defaultLimit: 50, maxLimit: 100 });
    const { items, count } = await svc.list(bizOf(req), page);
    return paginatedResponse(res, items, count, page);
  } catch (e) { return fail(res, next, e); }
});

router.get('/:businessId/:id', ...gate, async (req, res, next) => {
  try { return successResponse(res, await svc.detail(bizOf(req), req.params.id)); } catch (e) { return fail(res, next, e); }
});

router.post('/:businessId/:id/resend', ...gate, ...sendLimit, async (req, res, next) => {
  try {
    const { notice, count } = await svc.resend(req.user, bizOf(req), req.params.id, (req.body || {}).recipient_ids);
    logAudit(req, { action: 'client_notice.resend', targetType: 'client_notice', targetId: notice.id, businessId: bizOf(req), newValue: { recipients: count } });
    return successResponse(res, { count });
  } catch (e) { return fail(res, next, e); }
});

module.exports = router;
