// 공용 메일함 «볼 수 있는 사람» 명단 API (2026-12-19 · Irene «회사 공용메일로 해도 보기도 권한 주는 사람만» ·
//   Fable 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §4.4)
//
//   GET  /:businessId/email-accounts/:id/viewers           대표·관리자, 또는 그 메일함을 보는 사람 → { mode, viewers, can_manage }
//   POST /:businessId/email-accounts/:id/viewers/preview   대표·관리자 → { removed, cleared:{assigned,responsible} } (쓰기 없음)
//   PUT  /:businessId/email-accounts/:id/viewers           대표·관리자 → 저장 + 감사 + 신호(viewers_changed)
//
//   ★ 대표·관리자는 자기가 명단에 없어도 바꿀 수 있다(접속 정보를 쥔 사람 — 숨기는 편이 거짓말). 대신 감사에 남고 명단은 보는 사람 모두에게 보인다.
//   ★ 판정·쓰기는 services/mailViewers 한 곳. 미리보기 수 = 저장 수(같은 removalImpact).
const express = require('express');
const router = express.Router();
const { EmailAccount } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../middleware/audit');
const { broadcastMail } = require('../services/mailBroadcast');
const MV = require('../services/mailViewers');
const { activeMemberIds } = require('../services/mailResponsible');

// 대표·관리자 — 공용 판정 한 벌(플랫폼 관리자는 첫 겹이 이미 «들어가 있는 워크스페이스의 역할» 로 내렸다 · 멤버 아닌 곳만 통과)
const { isWorkspaceAdminReq: canManage } = require('../middleware/access_scope');

async function loadShared(req) {
  const acc = await EmailAccount.findOne({
    where: { id: Number(req.params.id), business_id: Number(req.params.businessId) },
    attributes: ['id', 'business_id', 'owner_user_id', 'viewer_mode', 'responsible_user_id', 'email'],
  });
  return acc ? acc.get({ plain: true }) : null;
}

// body → { mode, ids } | { error }
async function parseBody(req, acc) {
  const b = req.body || {};
  const mode = b.mode === 'all' ? 'all' : b.mode === 'list' ? 'list' : null;
  if (!mode) return { error: 'invalid_mode' };
  if (mode === 'all') return { mode, ids: [] };
  const raw = Array.isArray(b.user_ids) ? b.user_ids : [];
  const ids = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return { error: 'viewers_required' };
  const ok = await activeMemberIds(acc.business_id, ids);
  if (ids.some((u) => !ok.has(u))) return { error: 'invalid_viewer' };
  return { mode, ids };
}

router.get('/:businessId/email-accounts/:id/viewers', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const acc = await loadShared(req);
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!MV.isShared(acc)) return errorResponse(res, 'viewers_team_only', 400);
    const manage = canManage(req);
    if (!manage && !(await MV.canViewAccount(acc, req.user.id))) return errorResponse(res, 'not_found', 404);   // 있다는 것도 말하지 않는다
    const viewers = acc.viewer_mode === 'list'
      ? await MV.storedViewers(acc)
      : await MV.viewerIdsOf(acc.business_id, acc);
    const login_owner = await require('../services/mailLoginOwner').loginOwnersOf(acc, req.user.id);   // 이 주소로 PlanQ 에 로그인하는 사람(있으면 화면이 알린다)
    return successResponse(res, { mode: acc.viewer_mode || 'all', viewers, can_manage: manage, login_owner });
  } catch (err) { next(err); }
});

// audit-exempt: 미리보기 — 쓰지 않는다(저장은 아래 PUT 이 감사 email_account.viewers 를 남긴다)
router.post('/:businessId/email-accounts/:id/viewers/preview', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!canManage(req)) return errorResponse(res, 'admin_required', 403);
    const acc = await loadShared(req);
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!MV.isShared(acc)) return errorResponse(res, 'viewers_team_only', 400);
    const p = await parseBody(req, acc);
    if (p.error) return errorResponse(res, p.error, 400);
    const r = await MV.removalImpact(acc, p.mode, p.ids);
    return successResponse(res, { removed: r.removed, cleared: r.cleared });
  } catch (err) { next(err); }
});

router.put('/:businessId/email-accounts/:id/viewers', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!canManage(req)) return errorResponse(res, 'admin_required', 403);
    const acc = await loadShared(req);
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!MV.isShared(acc)) return errorResponse(res, 'viewers_team_only', 400);
    const p = await parseBody(req, acc);
    if (p.error) return errorResponse(res, p.error, 400);
    const before = { mode: acc.viewer_mode || 'all', user_ids: (await MV.storedViewers(acc)).map((v) => v.user_id) };
    // 보는 사람이 늘 때만 본인 확인 — 줄이는 것은 묻지 않는다
    const widen = before.mode === 'list' && (p.mode === 'all' || p.ids.some((id) => !before.user_ids.map(Number).includes(id)));
    if (widen && !(await require('../services/stepUp').guard(req, res, 'mail_viewers'))) return undefined;
    const r = await MV.setViewers({ account: acc, mode: p.mode, userIds: p.ids, actorId: req.user.id });
    // 답변 업무 맞추기 — «고른 사람만» 이면 «나만 보기»로 · 빠진 사람이 담당인 열린 답변 업무는 담당 비움(services/mailReplyTask)
    const fresh = await EmailAccount.findByPk(acc.id, { attributes: ['id', 'business_id', 'owner_user_id', 'viewer_mode', 'responsible_user_id'] });
    const tasksFix = await require('../services/mailReplyTask').afterViewersChanged({
      actor: { kind: 'user', userId: req.user.id, onBehalfOfUserId: null, platformRole: req.user.platform_role || null, req },
      account: fresh, removedIds: r.removed.map((x) => x.user_id),
    });
    if (tasksFix.errors.length) console.warn('[email_account_viewers] reply tasks', tasksFix.errors.join(','));
    await createAuditLog({
      userId: req.user.id, businessId: acc.business_id,
      action: 'email_account.viewers', targetType: 'EmailAccount', targetId: acc.id,
      oldValue: before,
      newValue: { mode: p.mode, user_ids: p.ids, cleared: r.cleared, removed_user_ids: r.removed.map((x) => x.user_id), reply_tasks: { narrowed: tasksFix.narrowed, unassigned: tasksFix.unassigned } },
    });
    broadcastMail(req, acc.business_id, 'mail:updated', { viewers_changed: true });
    return successResponse(res, { mode: r.mode, cleared: r.cleared, removed: r.removed });
  } catch (err) { next(err); }
});

module.exports = router;
