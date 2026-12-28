// 업무 후보 — 통합 목록·처리 문 (2-C · docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R4·R5·R8·R9)
//
//   GET  /api/task-candidates?business_id=&scope=mine|all[&conversation_id|email_thread_id|qnote_session_id|project_id][&include_hidden=true]
//        → { items, mine_count, all_count }  (scope=mine 의 수 = 확인 필요 todo 의 candidateCount — 같은 함수)
//   POST /api/task-candidates/:id/register     { title?, assignee_id?, start_date?, due_date?, description? }
//   POST /api/task-candidates/:id/reject       { reason? } — 한 번 눌러 버린다(사유는 선택 · 보내면 done|not_task|duplicate|other 만)
//   POST /api/task-candidates/restore          { ids } — 내가 10분 안에 버린 것 되돌리기 → { restored, failed:[{id,code}] }
//   POST /api/task-candidates/:id/merge-into   { task_id }  — 그 후보의 «비슷한 업무» 에만(임의 업무 합치기는 2-C 밖)
//
//   ★ 보기·처리 판정은 services/candidateAccess 한 곳(못 보면 404 · 볼 수 있지만 못 쓰면 403 · 이미 처리 409).
//   ★ 처리는 권한자만(정리 책임자 · 뽑은 사람 · 대표·관리자·PM·메일함 책임자 — candidateAccess.authorityOf). 아니면 403 not_triage_owner (2026-12-28).
//   ★ 처리 뒤 신호(candidate:updated + inbox:refresh)는 서비스(task_extractor)가 커밋 뒤에 한 번 쏜다.
const express = require('express');
const router = express.Router();
const { TaskCandidate, Task } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const ca = require('../services/candidateAccess');
const extractor = require('../services/task_extractor');

const FILTERS = ['conversation_id', 'email_thread_id', 'qnote_session_id', 'source_file_id', 'project_id'];

// 비슷한 업무 — 같은 워크스페이스 ∧ 볼 수 있음 ∧ 남아 있음일 때만(R8). 아니면 null(버튼·경고 줄 없음).
async function similarOf(user, businessId, c) {
  if (!c.similar_task_id) return null;
  const t = await Task.findByPk(c.similar_task_id, { attributes: ['id', 'title', 'status', 'business_id', 'project_id', 'assignee_id', 'created_by'] });
  if (!t || Number(t.business_id) !== Number(businessId)) return null;
  const { canAccessTask } = require('../middleware/access_scope');
  if (!(await canAccessTask(user.id, t))) return null;
  return { id: t.id, title: t.title, status: t.status };
}

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isInteger(businessId) || businessId <= 0) return errorResponse(res, 'business_id required', 400);
    const { getUserScope, isMemberOrAbove } = require('../middleware/access_scope');
    const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    if (!isMemberOrAbove(scope)) return errorResponse(res, 'forbidden', 403);   // 고객·비소속 — 후보는 내부 자산
    const filter = {};
    for (const k of FILTERS) {
      if (req.query[k] === undefined || req.query[k] === '') continue;
      const v = Number(req.query[k]);
      // 출처 id 는 양의 정수만 — `=0`·`=abc` 로 «출처 없이 전체» 403 을 비껴가던 것(Fable 비차단 2)
      if (!Number.isInteger(v) || v <= 0) return errorResponse(res, `invalid_${k}`, 400);
      filter[k] = v;
    }
    const want = req.query.scope === 'all' ? 'all' : 'mine';
    // 출처 없이 «전체» 는 대표·관리자만(R10 [전체 보기]). 출처 패널은 «그 출처에서 내가 볼 수 있는 전부».
    if (want === 'all' && !Object.keys(filter).length && !(scope.isOwner || scope.isAdmin || scope.isPlatformAdmin)) {
      return errorResponse(res, 'forbidden', 403);
    }
    const memo = ca.newMemo();
    const rows = await ca.listFor(req.user, businessId, { scope: 'all', filter, includeHidden: req.query.include_hidden === 'true', memo });
    const mineRows = rows.filter((c) => c._mine);
    if (req.query.scope === 'others' && !Object.keys(filter).length) return errorResponse(res, 'source_required', 400);
    // others = 개수만(출처 패널의 한 줄) · all = 내가 처리할 수 있는 것(볼 수만 있는 후보의 제목은 내보내지 않는다)
    const pick = req.query.scope === 'others' ? [] : want === 'all' ? rows.filter((c) => c._role) : mineRows;
    const others = rows.filter((c) => !c._role);
    const nameMap = await ca.ownerNames(businessId, [...pick, ...others]);
    // 권한 없는 후보 — 제목 없이 개수와 정리하는 사람 이름(최대 2명)만
    const othersInfo = { others_count: others.length, others_owner_names: [...new Set(others.flatMap((c) => c._owners).map((id) => nameMap.get(Number(id))).filter(Boolean))].slice(0, 2) };
    const items = [];
    const adminLike = !!(scope.isOwner || scope.isAdmin || scope.isPlatformAdmin);
    for (const c of pick) items.push({ ...ca.serialize(c, nameMap, await similarOf(req.user, businessId, c)), auto_source: ca.autoSourceOf(c, req.user, { isAdmin: adminLike }) });
    await require('../services/cueAgent/candidateView').decorate(items, businessId);   // Cue 에이전트 표시 칸(S10) — 꺼지면 첫 줄에서 끝(DB 0)
    return successResponse(res, { items, mine_count: mineRows.length, all_count: rows.filter((c) => c._role).length, ...othersInfo });
  } catch (err) { next(err); }
});

async function loadGated(req, res) {
  const cand = await TaskCandidate.findByPk(Number(req.params.id));
  const denied = await ca.actError(req.user, cand);
  if (denied) { errorResponse(res, denied.message, denied.code); return null; }
  return cand;
}

function fail(res, next, err) {
  if (err.message === 'candidate_already_resolved') return errorResponse(res, 'candidate_already_resolved', 409);
  if (err.http) return errorResponse(res, err.message, err.http);
  if (err.message === 'candidate_not_found') return errorResponse(res, 'candidate_not_found', 404);
  return next(err);
}

router.post('/:id/register', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 registerCandidate → taskActions.createTask 가 쓴다(task.create) — 한 사건을 두 행으로 쓰지 않는다
  try {
    const cand = await loadGated(req, res);
    if (!cand) return undefined;
    const b = req.body || {};
    const overrides = {};
    if (typeof b.title === 'string') {
      if (!b.title.trim()) return errorResponse(res, 'title_required', 400);
      if (b.title.trim().length > 300) return errorResponse(res, 'title_too_long', 400);
      overrides.title = b.title;
    }
    if (typeof b.description === 'string') overrides.description = b.description;
    for (const k of ['assignee_id', 'start_date', 'due_date']) if (Object.prototype.hasOwnProperty.call(b, k)) overrides[k] = b[k];
    for (const k of ['start_date', 'due_date']) {
      const v = overrides[k];
      if (v === undefined || v === null || v === '') continue;
      const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
      if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return errorResponse(res, 'invalid_date', 400);
    }
    if (overrides.assignee_id != null && overrides.assignee_id !== '' && !(Number.isInteger(Number(overrides.assignee_id)) && Number(overrides.assignee_id) > 0)) {
      return errorResponse(res, 'invalid_assignee', 400);
    }
    const out = await extractor.registerCandidate(cand.id, req.user.id, overrides);
    return successResponse(res, out, 'registered', 201);
  } catch (err) { return fail(res, next, err); }
});

router.post('/restore', authenticateToken, async (req, res, next) => {
  try {
    const raw = (req.body || {}).ids;
    const ids = Array.isArray(raw) ? [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
    if (!ids.length || ids.length > 100) return errorResponse(res, 'candidate_count_invalid', 400);
    const restored = [], failed = [];
    for (const id of ids) {
      try {
        const cand = await TaskCandidate.findByPk(id);
        const denied = await ca.actError(req.user, cand);
        if (denied) { failed.push({ id, code: denied.message, status: denied.code }); continue; }
        const out = await extractor.restoreCandidate(id, req.user.id);
        logAudit(req, { action: 'task_candidate.restore', targetType: 'task_candidate', targetId: id, businessId: await ca.businessOf(cand), oldValue: { status: 'rejected', rejected_at: out.rejected_at }, newValue: { status: 'pending' } });
        restored.push(id);
      } catch (e) {
        if (!e.http && e.message !== 'candidate_not_found') throw e;
        failed.push({ id, code: e.message, status: e.http || 404 });
      }
    }
    // 하나도 못 되돌렸으면 그 상태로 답한다 — 200 이면 «되돌렸다» 로 읽힌다
    if (!restored.length) return res.status(failed[0].status).json({ success: false, message: failed[0].code, data: { restored, failed } });
    return successResponse(res, { restored, failed });
  } catch (err) { return next(err); }
});

router.post('/:id/reject', authenticateToken, async (req, res, next) => {
  try {
    const reason = (req.body || {}).reason || null;
    if (reason !== null && !extractor.REJECT_REASONS.includes(reason)) return errorResponse(res, 'invalid_reason', 400);
    const cand = await loadGated(req, res);
    if (!cand) return undefined;
    const out = await extractor.rejectCandidate(cand.id, req.user.id, reason);
    logAudit(req, { action: 'task_candidate.reject', targetType: 'task_candidate', targetId: cand.id, businessId: await ca.businessOf(cand), oldValue: { title: cand.title }, newValue: { reason } });
    return successResponse(res, { id: out.id, status: out.status, reject_reason: out.reject_reason });
  } catch (err) { return fail(res, next, err); }
});

router.post('/:id/merge-into', authenticateToken, async (req, res, next) => {
  try {
    const cand = await loadGated(req, res);
    if (!cand) return undefined;
    const taskId = Number((req.body || {}).task_id);
    const businessId = await ca.businessOf(cand);
    // 2-C 는 «비슷한 업무» 에만 — 임의 업무 고르기는 범위 밖(R13). 볼 수 없는 업무는 없는 것과 같은 404.
    if (!taskId || Number(cand.similar_task_id) !== taskId) return errorResponse(res, 'target_task_not_found', 404);
    const sim = await similarOf(req.user, businessId, cand);
    if (!sim) return errorResponse(res, 'target_task_not_found', 404);
    const out = await extractor.mergeCandidate(cand.id, taskId, req.user.id);
    logAudit(req, { action: 'task_candidate.merge', targetType: 'task_candidate', targetId: cand.id, businessId, newValue: { task_id: taskId, as: 'internal_comment' } });
    return successResponse(res, out);
  } catch (err) { return fail(res, next, err); }
});

module.exports = router;
