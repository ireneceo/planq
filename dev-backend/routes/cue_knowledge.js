// KNOWLEDGE_LOOP 축1 — Cue 지식 카드 (docs/KNOWLEDGE_LOOP_DESIGN.md · 2단계 docs/CUE_LEARNING_LOOP_2_DESIGN.md)
//   워크스페이스 카드: 조회는 멤버, 바꾸기는 대표·관리자(추가는 멤버도 — 멤버 추가분은 pending).
//   개인 카드(/mine): 본인만 · 대표도 못 본다.
//   ★ 만들기·고치기·지우기는 services/actions/cue_knowledge_actions 한 문 — 상태(active/pending)는 서버가 역할로 정한다.
//   ★ 모든 조회에 scope 술어(Fable 차단 2) — 워크스페이스 목록에 개인 카드가 섞이지 않고, 대표가 남의 개인 카드 id 로 고치지 못한다(404).
const express = require('express');
const router = express.Router();
const { CueKnowledge } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const actions = require('../services/actions/cue_knowledge_actions');

const who = (req) => ({ userId: req.user.id, platformRole: req.user.platform_role || null });
const send = (res, r, created = false) => (r.ok
  ? successResponse(res, r.data, created ? 'created' : undefined, created ? 201 : 200)
  : errorResponse(res, r.code, r.http || 400));

// GET — 워크스페이스 카드 목록 (status 필터). 직원(대표·관리자·멤버)만 — 고객은 403.
router.get('/:businessId/cue-knowledge', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const bid = Number(req.params.businessId);
    if (!(await actions.staffRoleOf(bid, req.user.id, req.user.platform_role))) return errorResponse(res, 'staff_only', 403);
    const where = { business_id: bid, scope: 'workspace' };
    if (req.query.status && ['pending', 'active', 'rejected'].includes(req.query.status)) where.status = req.query.status;
    const rows = await CueKnowledge.findAll({ where, order: [['status', 'ASC'], ['updated_at', 'DESC']], limit: 200 });
    return successResponse(res, rows);
  } catch (err) { next(err); }
});

// ── 개인 카드 «내 Cue 기억» — /:id 경로보다 앞에 둔다 ──
router.get('/:businessId/cue-knowledge/mine', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.listMine(who(req), Number(req.params.businessId))); } catch (err) { next(err); }
});
router.post('/:businessId/cue-knowledge/mine', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const b = req.body || {};
    return send(res, await actions.createCard(who(req), { businessId: Number(req.params.businessId), scope: 'personal', title: b.title, body: b.body, source: 'user' }), true);
  } catch (err) { next(err); }
});
router.put('/:businessId/cue-knowledge/mine/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.updateMine(who(req), Number(req.params.businessId), Number(req.params.id), req.body || {})); } catch (err) { next(err); }
});
router.delete('/:businessId/cue-knowledge/mine/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.deleteMine(who(req), Number(req.params.businessId), Number(req.params.id))); } catch (err) { next(err); }
});

// POST — 워크스페이스 카드 추가. 대표·관리자 = 바로 반영 / 멤버 = 확인 기다림 / reply_style = 누구든 확인 기다림.
router.post('/:businessId/cue-knowledge', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const b = req.body || {};
    return send(res, await actions.createCard(who(req), { businessId: Number(req.params.businessId), scope: 'workspace', kind: b.kind, title: b.title, body: b.body, source: 'user' }), true);
  } catch (err) { next(err); }
});

// PUT — 수정 / 수락(active) / 거절(rejected). 대표·관리자. reply_style 을 켜려면 confirm_customer_facing:true(화면 확인창).
router.put('/:businessId/cue-knowledge/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.updateWorkspaceCard(who(req), Number(req.params.businessId), Number(req.params.id), req.body || {})); } catch (err) { next(err); }
});

// DELETE — 대표·관리자.
router.delete('/:businessId/cue-knowledge/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.deleteWorkspaceCard(who(req), Number(req.params.businessId), Number(req.params.id))); } catch (err) { next(err); }
});

// POST /mine/run — 채굴 수동 트리거 (대표·관리자, 검증·즉시 갱신용)
router.post('/:businessId/cue-knowledge/mine/run', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const role = await actions.staffRoleOf(Number(req.params.businessId), req.user.id, req.user.platform_role);
    if (role !== 'owner' && role !== 'admin') return errorResponse(res, 'admin_required', 403);
    const { mineAll } = require('../services/cueKnowledge');
    const result = await mineAll(Number(req.params.businessId));
    return successResponse(res, result);
  } catch (err) { next(err); }
});

module.exports = router;
