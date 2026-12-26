// Cue·도움말 대화 기록 조회·지우기 (2026-12-14 · Fable 설계 docs/CUE_HISTORY_SYNC_DESIGN.md §1-5)
//   본인만 — 모든 쿼리의 첫 조건은 user_id = 나. 대리 로그인 403 history_private. 에이전트·API 토큰·관리자 화면에 노출하지 않는다.
//   workspace 대화는 요청마다 **지금** 그 워크스페이스를 쓸 수 있는지(cueWorkspaceAccess) · 패널 대화는 대상 접근까지 다시 본다. 아니면 404.
//   저장은 여기서 하지 않는다 — /api/cue/help 가 답을 끝낼 때 services/cueHistory.saveTurn 한 곳.
const express = require('express');
const { Op } = require('sequelize');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const H = require('../services/cueHistory');
const TL = require('../services/cueTaskList');
const { workspaceUsable } = require('../services/cueWorkspaceAccess');

const router = express.Router();
const M = () => require('../models');
const KINDS = new Set(['workspace', 'help']);

// 대리 로그인 막기 — 본인 사적 기록(D7).
//   ★ authenticateToken **뒤에** 둔다 — router.use 로 앞에 두면 req.user 가 아직 없어 늘 통과했다(2026-12-14 실측 200).
const ownerOnly = [authenticateToken, (req, res, next) => {
  if (H.isImpersonating(req)) return errorResponse(res, 'history_private', 403);
  return next();
}];

/** 드로어·패널 목록의 워크스페이스 — /help 와 같은 범위(창 헤더 · stale 이면 409). 지금 쓸 수 없으면 null. */
async function currentBiz(req, res) {
  const sc = requestScope(req, undefined);
  if (sc.stale) { staleResponse(res, sc); return { done: true }; }
  if (!sc.businessId || !(await workspaceUsable(req.user.id, sc.businessId))) return { businessId: null };
  return { businessId: sc.businessId };
}

async function loadReadableThread(req, id) {
  const { CueThread } = M();
  const th = await CueThread.findOne({ where: { id, user_id: req.user.id } });
  if (!th || !(await H.threadReadable(req, th))) return null;
  return th;
}

/** 대화 응답 한 벌 — tasks = 이 대화에서 만든 업무의 지금 상태(읽을 때마다 권한을 다시 본다 · AI 0회 · P1-A) */
async function threadPayload(req, th, rows, hasMore) {
  const now = Date.now();
  const turns = rows.map((t) => H.serializeTurn(t, now));
  const tasks = await TL.attachTasks(req, th, turns);
  return { thread: H.serializeThread(th), turns, has_more: hasMore, ...(tasks ? { tasks } : {}) };
}
/** 턴 하나 응답 — 못 보게 된 업무의 제목은 여기서도 지운다 */
async function oneTurn(req, got) {
  const turn = H.serializeTurn(got.turn);
  await TL.attachTasks(req, got.th, [turn]);
  return turn;
}

const intParam = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

// GET /api/cue/threads?kind=workspace|help&limit=30&before_at=ISO&before_id=N — 드로어 대화 목록(최근 순)
router.get('/threads', ownerOnly, async (req, res, next) => {
  try {
    const kind = String(req.query.kind || '');
    if (!KINDS.has(kind)) return errorResponse(res, 'invalid_kind', 400);
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);
    const where = { user_id: req.user.id, kind, surface: 'drawer' };
    if (kind === 'workspace') {
      const b = await currentBiz(req, res);
      if (b.done) return undefined;
      if (!b.businessId) return successResponse(res, [], undefined);
      where.business_id = b.businessId;
    } else {
      where.business_id = null;
    }
    const beforeAt = req.query.before_at ? new Date(String(req.query.before_at)) : null;
    const beforeId = intParam(req.query.before_id);
    if (beforeAt && !Number.isNaN(beforeAt.getTime()) && beforeId) {
      where[Op.or] = [{ last_turn_at: { [Op.lt]: beforeAt } }, { last_turn_at: beforeAt, id: { [Op.lt]: beforeId } }];
    }
    const { CueThread } = M();
    const total = await CueThread.count({ where: { user_id: req.user.id, kind, surface: 'drawer', business_id: where.business_id } });
    const rows = await CueThread.findAll({ where, order: [['last_turn_at', 'DESC'], ['id', 'DESC']], limit: limit + 1 });
    const hasMore = rows.length > limit;
    return res.json({ success: true, data: rows.slice(0, limit).map(H.serializeThread), pagination: { total, limit, page: 1, offset: 0, has_more: hasMore } });
  } catch (e) { return next(e); }
});

// GET /api/cue/threads/by-subject?surface=talk|mail&subject_id=N — 우측 패널 대화(최근 30턴). 없으면 data:null
router.get('/threads/by-subject', ownerOnly, async (req, res, next) => {
  try {
    const surface = String(req.query.surface || '');
    const subjectId = intParam(req.query.subject_id);
    if (!['talk', 'mail'].includes(surface) || !subjectId) return errorResponse(res, 'invalid_request', 400);
    const b = await currentBiz(req, res);
    if (b.done) return undefined;
    if (!b.businessId) return errorResponse(res, 'not_found', 404);
    if (!(await H.panelSubjectAccessible(req.user.id, req.user.platform_role, b.businessId, surface, subjectId))) return errorResponse(res, 'not_found', 404);
    const { CueThread, CueTurn } = M();
    const th = await CueThread.findOne({ where: { user_id: req.user.id, business_id: b.businessId, surface, subject_id: subjectId } });
    if (!th) return successResponse(res, null);
    const rows = await CueTurn.findAll({ where: { thread_id: th.id, user_id: req.user.id }, order: [['id', 'DESC']], limit: 31 });
    const hasMore = rows.length > 30;
    return successResponse(res, await threadPayload(req, th, rows.slice(0, 30).reverse(), hasMore));
  } catch (e) { return next(e); }
});

// GET /api/cue/threads/:id/turns?limit=30&before=<turn id>&after=<turn id> — 오래된→새 순
router.get('/threads/:id/turns', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    if (!id) return errorResponse(res, 'not_found', 404);
    const th = await loadReadableThread(req, id);
    if (!th) return errorResponse(res, 'not_found', 404);
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);
    const where = { thread_id: th.id, user_id: req.user.id };
    const before = intParam(req.query.before);
    const after = intParam(req.query.after);
    const { CueTurn } = M();
    let rows; let hasMore = false;
    if (after) {
      rows = await CueTurn.findAll({ where: { ...where, id: { [Op.gt]: after } }, order: [['id', 'ASC']], limit: 50 });
    } else {
      if (before) where.id = { [Op.lt]: before };
      const desc = await CueTurn.findAll({ where, order: [['id', 'DESC']], limit: limit + 1 });
      hasMore = desc.length > limit;
      rows = desc.slice(0, limit).reverse();
    }
    return successResponse(res, await threadPayload(req, th, rows, hasMore));
  } catch (e) { return next(e); }
});

/** 주인 턴 + 대화 읽기 권한 — 피드백·카드 넘김 공통 */
async function loadOwnTurn(req, turnId) {
  const { CueTurn, CueThread } = M();
  const turn = await CueTurn.findOne({ where: { id: turnId, user_id: req.user.id } });
  if (!turn) return null;
  const th = await CueThread.findOne({ where: { id: turn.thread_id, user_id: req.user.id } });
  if (!th || !(await H.threadReadable(req, th))) return null;
  return { turn, th };
}

// PATCH /api/cue/turns/:id { feedback? , correction? } — 비어 있을 때만 한 번
// audit-exempt: 본인만 보는 사적 대화 기록의 표시 상태(피드백·카드 넘김·결과) — 업무 데이터는 안 바뀐다(실행은 execute-action 이 감사)
router.patch('/turns/:id', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    const got = id && await loadOwnTurn(req, id);
    if (!got) return errorResponse(res, 'not_found', 404);
    const { feedback, correction } = req.body || {};
    const patch = {};
    if (feedback !== undefined) {
      if (!['helpful', 'not_helpful'].includes(feedback)) return errorResponse(res, 'invalid_request', 400);
      if (got.turn.feedback) return errorResponse(res, 'already_submitted', 409);
      patch.feedback = feedback;
    }
    if (correction !== undefined) {
      if (!['active', 'pending'].includes(correction)) return errorResponse(res, 'invalid_request', 400);
      if (got.turn.correction) return errorResponse(res, 'already_submitted', 409);
      patch.correction = correction;
    }
    if (!Object.keys(patch).length) return errorResponse(res, 'invalid_request', 400);
    await got.turn.update(patch);
    H.emitChanged(req, req.user.id, { kind: got.th.kind, business_id: got.th.business_id || null, thread_id: Number(got.th.id), turn_id: Number(got.turn.id), change: 'feedback' });
    return successResponse(res, await oneTurn(req, got));
  } catch (e) { return next(e); }
});

// POST /api/cue/turns/:id/cards/:idx/dismiss — pending 일 때만 넘김
// audit-exempt: 본인만 보는 사적 대화 기록의 표시 상태(피드백·카드 넘김·결과) — 업무 데이터는 안 바뀐다(실행은 execute-action 이 감사)
router.post('/turns/:id/cards/:idx/dismiss', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    const idx = Number(req.params.idx);
    const got = id && await loadOwnTurn(req, id);
    if (!got || !Number.isInteger(idx) || idx < 0) return errorResponse(res, 'not_found', 404);
    const actions = Array.isArray(got.turn.actions) ? got.turn.actions.map((c) => ({ ...c })) : [];
    if (!actions[idx]) return errorResponse(res, 'not_found', 404);
    if (actions[idx].status !== 'pending') return errorResponse(res, 'card_not_pending', 409);
    actions[idx] = { ...actions[idx], status: 'dismissed' };
    await got.turn.update({ actions });
    H.emitChanged(req, req.user.id, { kind: got.th.kind, business_id: got.th.business_id || null, thread_id: Number(got.th.id), turn_id: Number(got.turn.id), change: 'card' });
    return successResponse(res, await oneTurn(req, got));
  } catch (e) { return next(e); }
});

// POST /api/cue/turns/:id/cards/:idx/done { result } — **업무 묶음(task_batch) 카드만**: 그 카드는 execute-action 이 아니라
//   업무 후보 확정 문(/api/tasks/ai-create/confirm — 권한·감사 그쪽)으로 실행되므로, 저장된 카드에 «완료» 만 적는다(다른 기기·나중에 완료로 보이게).
//   결과는 화이트리스트 칸만(숫자·고정 경로) — 이 문으로 아무것도 실행되지 않는다.
// audit-exempt: 본인만 보는 사적 대화 기록의 표시 상태(피드백·카드 넘김·결과) — 업무 데이터는 안 바뀐다(실행은 execute-action 이 감사)
router.post('/turns/:id/cards/:idx/done', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    const idx = Number(req.params.idx);
    const got = id && await loadOwnTurn(req, id);
    if (!got || !Number.isInteger(idx) || idx < 0) return errorResponse(res, 'not_found', 404);
    const actions = Array.isArray(got.turn.actions) ? got.turn.actions.map((c) => ({ ...c })) : [];
    const card = actions[idx];
    if (!card) return errorResponse(res, 'not_found', 404);
    if (!card.proposal || card.proposal.tool !== 'task_batch') return errorResponse(res, 'card_mismatch', 400);
    if (card.status !== 'pending') return successResponse(res, await oneTurn(req, got));
    const r = (req.body && req.body.result) || {};
    const n = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
    actions[idx] = { ...card, status: 'done', result: { tool: 'task_batch', entity_type: 'task', entity_id: n(r.entity_id), open_url: '/tasks', count: n(r.count) || 0 } };
    await got.turn.update({ actions });
    H.emitChanged(req, req.user.id, { kind: got.th.kind, business_id: got.th.business_id || null, thread_id: Number(got.th.id), turn_id: Number(got.turn.id), change: 'card' });
    return successResponse(res, await oneTurn(req, got));
  } catch (e) { return next(e); }
});

// PATCH /api/cue/turns/:id/cards/:idx { goal?, rows:[{idx,…}] } — 아직 추가 전인 업무 목록을 고친 그대로 저장(P1-A).
//   «전부 추가해 줘» 가 고치기 전 목록을 올리지 않게 하고, 다른 기기에서도 고친 목록이 보이게 한다. 아무것도 만들지 않는다.
// audit-exempt: 본인만 보는 사적 대화 기록의 초안 — 업무 데이터는 안 바뀐다(만들기는 /api/tasks/ai-create/confirm 이 감사)
router.patch('/turns/:id/cards/:idx', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id); const idx = Number(req.params.idx);
    const got = id && await loadOwnTurn(req, id);
    if (!got || !Number.isInteger(idx) || idx < 0) return errorResponse(res, 'not_found', 404);
    const { goal, rows } = req.body || {};
    const http = await TL.saveEdits(req, { turnId: id, cardIdx: idx, goal, rows });
    if (http !== 200) return errorResponse(res, http === 409 ? 'card_not_pending' : 'not_found', http);
    return successResponse(res, { saved: true });
  } catch (e) { return next(e); }
});

// DELETE /api/cue/threads/:id — 대화 하나 지우기(즉시 실제 삭제)
router.delete('/threads/:id', ownerOnly, async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    if (!id) return errorResponse(res, 'not_found', 404);
    const { CueThread, CueTurn } = M();
    // 지우기는 «주인» 만 본다 — 멤버에서 빠진 뒤에도 자기 기록은 지울 수 있게 하되, 다른 사람 것은 404.
    const th = await CueThread.findOne({ where: { id, user_id: req.user.id } });
    if (!th) return errorResponse(res, 'not_found', 404);
    const turns = await CueTurn.destroy({ where: { thread_id: th.id, user_id: req.user.id } });
    await th.destroy();
    require('../services/auditService').logAudit(req, { action: 'cue.thread_delete', targetType: 'cue_thread', targetId: Number(th.id), businessId: th.business_id || null, newValue: { turns } });
    H.emitChanged(req, req.user.id, { kind: th.kind, business_id: th.business_id || null, thread_id: Number(th.id), change: 'deleted' });
    return successResponse(res, { id: Number(th.id), turns });
  } catch (e) { return next(e); }
});

// DELETE /api/cue/threads?kind=workspace|help — 전체 지우기(workspace: 지금 워크스페이스 것만 · 패널 대화 포함 / help: 내 도움말 전부)
router.delete('/threads', ownerOnly, async (req, res, next) => {
  try {
    const kind = String(req.query.kind || '');
    if (!KINDS.has(kind)) return errorResponse(res, 'invalid_kind', 400);
    const where = { user_id: req.user.id, kind };
    if (kind === 'workspace') {
      const b = await currentBiz(req, res);
      if (b.done) return undefined;
      if (!b.businessId) return errorResponse(res, 'no_workspace', 400);
      where.business_id = b.businessId;
    } else {
      where.business_id = null;
    }
    const { CueThread, CueTurn } = M();
    const ids = (await CueThread.findAll({ where, attributes: ['id'] })).map((r) => r.id);
    let turns = 0;
    if (ids.length) {
      turns = await CueTurn.destroy({ where: { thread_id: { [Op.in]: ids }, user_id: req.user.id } });
      await CueThread.destroy({ where: { id: { [Op.in]: ids }, user_id: req.user.id } });
    }
    require('../services/auditService').logAudit(req, { action: 'cue.thread_clear', targetType: 'cue_thread', targetId: null, businessId: where.business_id || null, newValue: { kind, threads: ids.length, turns } });
    H.emitChanged(req, req.user.id, { kind, business_id: where.business_id || null, change: 'cleared' });
    return successResponse(res, { threads: ids.length, turns });
  } catch (e) { return next(e); }
});

module.exports = router;
