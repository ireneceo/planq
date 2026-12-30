// routes/notion_import.js — 이사 도우미 «노션에서 옮기기» API (2026-12-30 · docs/NOTION_IMPORT_DESIGN.md)
//
//   GET  /api/notion-import/open                     (공개) 버튼을 그려도 되는가 — 참/거짓 하나뿐
//   GET  /api/notion-import/callback                 (공개) 노션이 돌려보내는 곳 — 서명된 state ∧ 시작한 브라우저 쿠키
//   그 밖은 전부 로그인 ∧ 멤버(고객 차단) ∧ Q docs 쓰기 ∧ **그 이사를 시작한 본인**(대표도 남의 노션 목록을 보지 못한다).
//   응답은 jobView(화이트리스트)만 — 토큰·점유 열쇠는 어떤 길로도 나가지 않는다.
const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { perUserLimiter } = require('../middleware/costGuard');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { ImportJob, ImportItem, User } = require('../models');
const { assertMemberOrAbove } = require('../middleware/access_scope');
const auth = require('../services/notionImport/auth');
const result = require('../services/notionImport/result');
const { sourceName, oauthCall } = require('../services/notionImport/client');
const worker = require('../services/notionImport/worker');
const { recordOnboardingEvent } = require('../services/onboardingEvents');
const { logAudit } = require('../services/auditService');

const PAGE = '/import/notion';
const LIVE = ['scanning', 'ready', 'moving', 'undoing', 'failed'];
const guard = [authenticateToken, checkBusinessAccess, requireMenu('qdocs', 'write')];
const act = perUserLimiter('notion-import', { windowMs: 60 * 1000, max: 20 });

router.get('/open', perUserLimiter('notion-import-open', { windowMs: 60 * 1000, max: 120 }), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return successResponse(res, { open: auth.isOpen() });
});

const cookieOpts = () => ({ httpOnly: true, secure: true, sameSite: 'lax', path: auth.CALLBACK_PATH, maxAge: auth.STATE_TTL_MS });

// audit-exempt: 노션이 돌려보낸 결과를 받아 import.connect 로 감사에 남긴다(아래 logAudit)
router.get('/callback', perUserLimiter('notion-import-cb', { windowMs: 60 * 1000, max: 20 }), async (req, res) => {
  const back = (q) => { res.clearCookie(auth.COOKIE, { ...cookieOpts(), maxAge: undefined }); res.setHeader('Cache-Control', 'no-store'); return res.redirect(302, `${PAGE}${q ? `?r=${q}` : ''}`); };
  try {
    const who = auth.verify(req.query.state, req.cookies && req.cookies[auth.COOKIE]);
    if (!who) return back('expired');
    if (req.query.error) return back(req.query.error === 'access_denied' ? 'denied' : 'failed');
    if (!auth.isConfigured() || !(await assertMemberOrAbove(who.userId, who.businessId, null))) return back('forbidden');
    const u = await User.findByPk(who.userId, { attributes: ['id', 'status'] });
    if (!u || (u.status && u.status !== 'active')) return back('forbidden');
    let t;
    try { t = await auth.exchange(req.query.code); } catch (e) { console.warn('[notionImport] exchange', e.code || 'error'); return back('failed'); }
    const own = { business_id: who.businessId, user_id: who.userId, source: sourceName() };
    const live = await ImportJob.findOne({ where: { ...own, status: { [Op.in]: LIVE } } });
    const same = live && live.source_workspace_id === String(t.workspace_id || '');
    if (live && ['moving', 'undoing', 'scanning'].includes(live.status)) {
      await revokeRaw(t);   // 도는 이사가 있으면 새 연결을 붙이지 않는다
      return back('busy');
    }
    let job;
    if (live && live.status === 'failed' && same) {
      // 같은 노션을 다시 연결했다 → 멈춘 곳부터
      await live.update({ ...auth.tokenFields(t), status: { scan: 'scanning', undo: 'undoing' }[live.phase] || 'moving', error_code: null });
      job = live;
    } else {
      if (live) { await live.update({ status: 'closed' }); await auth.disconnect(live); await ImportItem.destroy({ where: { job_id: live.id, target_id: null } }); }
      job = await ImportJob.create({ ...own, status: 'scanning', phase: 'scan', ...auth.tokenFields(t), source_workspace_id: String(t.workspace_id || '').slice(0, 64), source_workspace_name: String(t.workspace_name || '').slice(0, 200), options: {} });
    }
    logAudit(req, { action: 'import.connect', targetType: 'import_job', targetId: job.id, businessId: job.business_id, userId: who.userId, newValue: { source: 'notion' } });
    await recordOnboardingEvent({ userId: who.userId, businessId: who.businessId, kind: 'import_connected' }).catch(() => {});
    void worker.kick();
    return back('');
  } catch (e) {
    console.error('[notionImport] callback', e.name === 'SequelizeUniqueConstraintError' ? 'busy' : e.message);
    return back(e.name === 'SequelizeUniqueConstraintError' ? 'busy' : 'failed');
  }
});
async function revokeRaw(t) {
  try { await oauthCall('revoke', { token: t.access_token }); } catch { /* 저쪽이 답하지 않아도 우리는 보관하지 않는다 */ }
}

const jobView = (j) => ({
  id: j.id, status: j.status, phase: j.phase, error_code: j.error_code, workspace_name: j.source_workspace_name || '',
  vlevel: j.options?.vlevel || 'L1', created_at: j.created_at, finished_at: j.finished_at,
  can_retry: j.status === 'done' && !!j.access_token_encrypted, connected: !!j.access_token_encrypted,
});
async function mine(req, res, statuses = null) {
  const job = await ImportJob.findOne({ where: { id: Number(req.params.jobId) || 0, business_id: Number(req.params.businessId), user_id: req.user.id } });
  if (!job) { errorResponse(res, 'not_found', 404); return null; }
  if (statuses && !statuses.includes(job.status)) { errorResponse(res, 'import_state_changed', 409); return null; }
  return job;
}
/** 상태를 옮기는 쓰기 — 읽은 그 상태일 때만(두 번 눌러도 한 번) */
async function turn(job, patch) {
  const [n] = await ImportJob.update(patch, { where: { id: job.id, status: job.status } });
  await job.reload();
  return n > 0;
}

// 지금 이사(가장 최근 것) — 화면이 여는 첫 요청
router.get('/:businessId', ...guard, async (req, res, next) => {
  try {
    const job = await ImportJob.findOne({ where: { business_id: Number(req.params.businessId), user_id: req.user.id, source: sourceName(), status: { [Op.ne]: 'closed' } }, order: [['id', 'DESC']] });
    const base = { available: auth.isConfigured(), job: job ? jobView(job) : null };
    if (!job) return successResponse(res, base);
    if (['scanning', 'moving', 'undoing', 'failed'].includes(job.status)) {
      base.progress = await result.progress(job);
      base.others = await ImportJob.count({ where: { status: { [Op.in]: worker.ACTIVE }, id: { [Op.ne]: job.id } } });
    }
    if (job.status === 'ready') base.estimate = await result.estimate(job);
    if (['done', 'undone'].includes(job.status)) base.result = await result.reconcile(job);
    base.can_undo = job.status === 'done' && Date.now() - new Date(job.finished_at || job.updated_at).getTime() < worker.TITLE_KEEP_DAYS * 86400000;
    return successResponse(res, base);
  } catch (e) { return next(e); }
});

// audit-exempt: 노션 로그인 주소를 만들어 줄 뿐 — 저장은 콜백에서(그때 감사)
router.post('/:businessId/connect', ...guard, act, async (req, res, next) => {
  try {
    if (!auth.isConfigured()) return errorResponse(res, 'import_not_ready', 503);
    const businessId = Number(req.params.businessId);
    const busy = await ImportJob.findOne({ where: { business_id: businessId, user_id: req.user.id, source: sourceName(), status: { [Op.in]: worker.ACTIVE } }, attributes: ['id'] });
    if (busy) return errorResponse(res, 'import_in_progress', 409);
    const { url, nonce } = auth.begin({ userId: req.user.id, businessId });
    res.cookie(auth.COOKIE, nonce, cookieOpts());
    return successResponse(res, { url });
  } catch (e) { return next(e); }
});

router.get('/:businessId/:jobId/items', ...guard, async (req, res, next) => {
  try {
    const job = await mine(req, res); if (!job) return undefined;
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const r = await result.list(job, String(req.query.filter || ''), offset, 50);
    if (!r) return errorResponse(res, 'invalid_filter', 400);
    return res.json({ success: true, data: r.rows, pagination: { total: r.total, limit: 50, offset, has_more: offset + r.rows.length < r.total } });
  } catch (e) { return next(e); }
});

// audit-exempt: 옮길 것을 고르는 준비 단계 — 아직 아무것도 만들지 않는다
router.post('/:businessId/:jobId/select', ...guard, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['ready']); if (!job) return undefined;
    const { hold, selected } = req.body || {};
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500) : null;
    if (typeof selected !== 'boolean' || (hold ? !['old', 'empty', 'secret'].includes(hold) : !ids || !ids.length)) return errorResponse(res, 'invalid_request', 400);
    await result.select(job, { ids, hold, selected });
    return successResponse(res, await result.estimate(job));
  } catch (e) { return next(e); }
});

router.post('/:businessId/:jobId/move', ...guard, act, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['ready']); if (!job) return undefined;
    const vlevel = req.body?.vlevel === 'L3' ? 'L3' : 'L1';
    if (!(await ImportItem.count({ where: { job_id: job.id, selected: true, kind: { [Op.ne]: 'file' }, verdict: { [Op.ne]: 'cannot' } } }))) return errorResponse(res, 'import_nothing_selected', 400);
    if (!(await turn(job, { status: 'moving', phase: 'move', move_started_at: new Date(), options: { ...(job.options || {}), vlevel } }))) return errorResponse(res, 'import_state_changed', 409);
    logAudit(req, { action: 'import.start', targetType: 'import_job', targetId: job.id, businessId: job.business_id, newValue: { source: 'notion', vlevel } });
    await recordOnboardingEvent({ userId: req.user.id, businessId: job.business_id, kind: 'import_move' }).catch(() => {});
    void worker.kick();
    return successResponse(res, jobView(job));
  } catch (e) { return next(e); }
});

// 이어서 하기(멈춤) · 빠진 것 다시 하기(완료 뒤 24시간)
router.post('/:businessId/:jobId/retry', ...guard, act, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['failed', 'done']); if (!job) return undefined;
    if (job.phase !== 'undo' && !job.access_token_encrypted) return errorResponse(res, 'import_reconnect', 409);
    const patch = job.status === 'done' ? { status: 'moving', phase: 'move', revoke_at: null } : { status: { scan: 'scanning', undo: 'undoing' }[job.phase] || 'moving', error_code: null };
    if (!(await turn(job, patch))) return errorResponse(res, 'import_state_changed', 409);
    if (job.status === 'moving') await result.requeue(job);
    logAudit(req, { action: 'import.retry', targetType: 'import_job', targetId: job.id, businessId: job.business_id, newValue: { phase: job.phase } });
    void worker.kick();
    return successResponse(res, jobView(job));
  } catch (e) { return next(e); }
});

// 그만두기 — 견적·멈춤에서. 이미 옮긴 것이 있으면 되돌리기를 쓴다.
router.post('/:businessId/:jobId/stop', ...guard, act, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['scanning', 'ready', 'moving', 'failed']); if (!job) return undefined;
    const moved = await ImportItem.count({ where: { job_id: job.id, target_id: { [Op.ne]: null }, state: { [Op.in]: ['done', 'pending'] } } });
    // 옮기다 멈추면 지금까지 옮긴 것을 맞춰 보기로 보여 준다
    if (!(await turn(job, moved ? { status: 'done', finished_at: new Date(), lease_key: null, lease_until: null, revoke_at: null } : { status: 'closed', lease_key: null, lease_until: null }))) return errorResponse(res, 'import_state_changed', 409);
    await auth.disconnect(job);
    await result.settle(job);
    if (!moved) await ImportItem.destroy({ where: { job_id: job.id, target_id: null } });
    logAudit(req, { action: 'import.stop', targetType: 'import_job', targetId: job.id, businessId: job.business_id, newValue: { moved } });
    return successResponse(res, jobView(await job.reload()));
  } catch (e) { return next(e); }
});

router.post('/:businessId/:jobId/share-team', ...guard, act, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['done']); if (!job) return undefined;
    const r = await result.widen(job);
    logAudit(req, { action: 'import.share_team', targetType: 'import_job', targetId: job.id, businessId: job.business_id, newValue: { posts: r.posts.length, files: r.files.length } });
    const io = global.__planqIo; if (io && r.posts.length) for (const ev of ['post:new', 'file:new']) io.to(`business:${job.business_id}`).emit(ev, { business_id: job.business_id });
    return successResponse(res, { posts: r.posts.length, files: r.files.length });
  } catch (e) { return next(e); }
});

router.post('/:businessId/:jobId/undo', ...guard, act, async (req, res, next) => {
  try {
    const job = await mine(req, res, ['done']); if (!job) return undefined;
    if (Date.now() - new Date(job.finished_at || job.updated_at).getTime() > worker.TITLE_KEEP_DAYS * 86400000) return errorResponse(res, 'import_undo_expired', 409);
    if (!(await turn(job, { status: 'undoing', phase: 'undo' }))) return errorResponse(res, 'import_state_changed', 409);
    logAudit(req, { action: 'import.undo_start', targetType: 'import_job', targetId: job.id, businessId: job.business_id });
    void worker.kick();
    return successResponse(res, jobView(job));
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return errorResponse(res, 'import_in_progress', 409);
    return next(e);
  }
});

module.exports = router;
