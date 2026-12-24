// 세팅 초안 API — 2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §4
//   «/:businessId/setup…» 꼬리 경로만 — server.js 에서 businesses.js 보다 앞에 마운트.
//   대표·관리자만(멤버·고객 403). 권한 줄(재무 좁히기)·모듈 줄은 대표만 적용된다(관리자면 skipped_not_owner).
//   계산·쓰기는 services/setupDraft 한 곳. 여기는 문·감사·신호만.
const express = require('express');
const router = express.Router();
const { BusinessMember } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { logAudit } = require('../services/auditService');
const S = require('../services/setupDraft');
const { RoleError } = require('../services/memberRoles');

async function adminRole(req, res) {
  const businessId = Number(req.params.businessId);
  const bm = await BusinessMember.findOne({ where: { business_id: businessId, user_id: req.user.id, removed_at: null }, attributes: ['role'] });
  if (!bm || !['owner', 'admin'].includes(bm.role)) { errorResponse(res, 'workspace_admin_required', 403); return null; }
  // 대표 판정은 실제 멤버십 한 곳(급여·모듈 스위치와 같은 함수) — 권한·모듈 줄은 대표만
  const isOwner = await require('../services/payrollAccess').isOwnerOf(req.user.id, businessId);
  return { businessId, isOwner };
}
// 역할 사전 한도(memberRoles RoleError role_limit 409 — 역할 50개)도 그 코드 그대로 — 500 으로 떨어지면 화면이 이유를 못 말한다
const fail = (res, next, e) => (e instanceof S.SetupError || e instanceof RoleError ? errorResponse(res, e.code, e.http) : next(e));

// 신호는 기존 이름만 — 받는 화면이 이미 다시 읽는다
async function emitEffects(req, businessId, effects) {
  const io = req.app.get('io');
  if (!io) return;
  const room = io.to(`business:${businessId}`);
  if (effects.org) room.emit('org:updated', { businessId });
  if (effects.roles) room.emit('member_role:updated', { business_id: businessId, actor_user_id: req.user.id });
  if (effects.modules) room.emit('workspace:modules', { business_id: businessId });
  if (effects.perms) {
    const mems = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, role: 'member' }, attributes: ['user_id'], limit: 5000 });
    for (const m of mems) if (m.user_id) io.to(`user:${m.user_id}`).emit('permissions:updated', { business_id: businessId });
  }
}

router.get('/:businessId/setup', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const ctx = await adminRole(req, res); if (!ctx) return;
    return successResponse(res, { ...(await S.state(ctx.businessId)), is_owner: ctx.isOwner });
  } catch (e) { return fail(res, next, e); }
});

// 메일 종류 짐작 — 주소는 서버가 로그인한 사람 것만 읽는다. 짐작 실패도 200(unknown)
router.get('/:businessId/setup/mail-hint', authenticateToken, checkBusinessAccess,
  perUserLimiter('setup-mail-hint', { windowMs: 60 * 1000, max: 20 }),
  async (req, res, next) => {
    try {
      const ctx = await adminRole(req, res); if (!ctx) return;
      return successResponse(res, await require('../services/setupMailHint').mailHint({ businessId: ctx.businessId, userId: req.user.id }));
    } catch (e) { return fail(res, next, e); }
  });

// audit-exempt: 미리보기 계산만 — 쓰기 없음(적용·되돌리기·건너뛰기가 감사를 남긴다)
router.post('/:businessId/setup/preview', authenticateToken, checkBusinessAccess,
  perUserLimiter('setup-preview', { windowMs: 60 * 1000, max: 60 }),
  async (req, res, next) => {
    try {
      const ctx = await adminRole(req, res); if (!ctx) return;
      const plan = await S.preview(ctx.businessId, req.body?.answers);
      return successResponse(res, { ...plan, is_owner: ctx.isOwner });
    } catch (e) { return fail(res, next, e); }
  });

router.post('/:businessId/setup/apply', authenticateToken, checkBusinessAccess,
  perUserLimiter('setup-apply', { windowMs: 60 * 1000, max: 10 }),
  async (req, res, next) => {
    try {
      const ctx = await adminRole(req, res); if (!ctx) return;
      const b = req.body || {};
      if (!Array.isArray(b.items) || b.items.length > 200) return errorResponse(res, 'invalid_items', 400);
      const r = await S.apply(ctx.businessId, { userId: req.user.id, isOwner: ctx.isOwner, answers: b.answers, items: b.items, bundle_version: b.bundle_version });
      logAudit(req, { action: 'setup.apply', targetType: 'workspace_setup_run', targetId: r.run_id, businessId: ctx.businessId,
        newValue: { applied_count: r.applied_count, preview_count: r.preview_count, created: r.items.filter((i) => ['created', 'updated', 'removed'].includes(i.outcome)).map((i) => i.key) } });
      await emitEffects(req, ctx.businessId, r.effects);
      return successResponse(res, { run_id: r.run_id, applied_count: r.applied_count, items: r.items });
    } catch (e) { return fail(res, next, e); }
  });

router.post('/:businessId/setup/runs/:runId/revert', authenticateToken, checkBusinessAccess,
  perUserLimiter('setup-revert', { windowMs: 60 * 1000, max: 20 }),
  async (req, res, next) => {
    try {
      const ctx = await adminRole(req, res); if (!ctx) return;
      // 되돌리기는 대표만(설계 §4) — 권한·모듈 줄을 관리자가 되돌려 «대표만» 스위치를 넘지 않게(Fable 게이트 12-21 차단 1)
      if (!ctx.isOwner) return errorResponse(res, 'owner_only', 403);
      const runId = Number(req.params.runId);
      if (!Number.isInteger(runId) || runId <= 0) return errorResponse(res, 'run_not_found', 404);
      const r = await S.revert(ctx.businessId, runId);
      logAudit(req, { action: 'setup.revert', targetType: 'workspace_setup_run', targetId: runId, businessId: ctx.businessId, newValue: { results: r.results } });
      await emitEffects(req, ctx.businessId, r.effects);
      return successResponse(res, { run_id: r.run_id, results: r.results });
    } catch (e) { return fail(res, next, e); }
  });

router.put('/:businessId/setup/prompt', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const ctx = await adminRole(req, res); if (!ctx) return;
    const changed = await S.setPrompt(ctx.businessId, req.body?.status);
    if (changed) logAudit(req, { action: 'setup.skip', targetType: 'business', targetId: ctx.businessId, businessId: ctx.businessId, newValue: { setup_prompt: 'skipped' } });
    return successResponse(res, { prompt: changed ? 'skipped' : undefined, changed });
  } catch (e) { return fail(res, next, e); }
});

module.exports = router;
