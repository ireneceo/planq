// 업무 후보 여러 개 → 새 업무 하나로 합쳐 등록 (2026-12-07 · docs/TASK_CANDIDATE_MERGE_DESIGN.md A · Fable DESIGN-READY)
//
// Irene: «수정요청은 일일이 따로 쓰는 거 아닌데 업무 추출이 각각 되거든. 체크해서 합쳐서 한가지 일로»
//
// POST /api/task-candidates/merge-register
//   { candidate_ids:[2~20], title, description?, assignee_id?, start_date?, due_date? }
//
// ★ 접근 검사 = 출처별 «등록» 라우트와 같은 술어 (새 문이 옆 문의 검사를 빠뜨리지 않게):
//   메일   — routes/email_threads.js register: 멤버 + qmail write + accessibleAccountIds(스레드 계정)
//   Q Note — routes/qnote_bridge.js register: 멤버 + qtask write + 후보 business_id
//   프로젝트(채팅 포함) — routes/projects.js register: loadProjectOrForbidden, 고객 403
//   독립 대화 — routes/projects.js register: loadStandaloneConvOrForbidden
// business_id 는 요청값이 아니라 출처에서 해석한다. 같은 출처·pending·잠금은 서비스(registerCandidatesAsOne)가 트랜잭션 안에서 다시 본다.
const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { TaskCandidate } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { menuAllows } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { loadProjectOrForbidden, requireBusinessMember, loadStandaloneConvOrForbidden } = require('../services/projectAccess');
const extractor = require('../services/task_extractor');

// 출처별 접근 판정 — 통과면 null, 막히면 { code, message }
async function sourceAccessError(cand, user) {
  const key = extractor.candidateSourceKey(cand);
  const kind = key ? key.split(':')[0] : null;
  if (kind === 'mail') {
    const EmailThread = require('../models/EmailThread');
    const thread = await EmailThread.findByPk(cand.email_thread_id, { attributes: ['id', 'business_id', 'account_id'] });
    if (!thread) return { code: 404, message: 'thread_not_found' };
    if (!(await requireBusinessMember(user.id, thread.business_id)) && user.platform_role !== 'platform_admin') return { code: 403, message: 'not_workspace_member' };
    if (!(await menuAllows(thread.business_id, user, 'qmail', 'write'))) return { code: 403, message: 'menu_forbidden' };
    const { accessibleAccountIds } = require('../services/mailIdentity');
    const acctIds = await accessibleAccountIds(thread.business_id, user.id);
    if (!acctIds.includes(thread.account_id)) return { code: 404, message: 'thread_not_found' };
    return null;
  }
  if (kind === 'note') {
    if (!cand.business_id) return { code: 400, message: 'candidate_business_unresolved' };
    // 사적 공간 — 세션 주인 또는 뽑은 사람만(services/noteCandidateAccess). 남의 노트 후보는 없는 것과 같은 404.
    if (!(await require('../services/noteCandidateAccess').canHandleNoteCandidate(user.id, cand))) return { code: 404, message: 'candidate_not_found' };
    if (!(await requireBusinessMember(user.id, cand.business_id)) && user.platform_role !== 'platform_admin') return { code: 403, message: 'not_workspace_member' };
    if (!(await menuAllows(cand.business_id, user, 'qtask', 'write'))) return { code: 403, message: 'menu_forbidden' };
    return null;
  }
  if (cand.project_id) {
    const { role, error } = await loadProjectOrForbidden(cand.project_id, user.id);
    if (error) return error;
    if (role === 'client') return { code: 403, message: 'forbidden' };
    return null;
  }
  if (cand.conversation_id) {
    const { error } = await loadStandaloneConvOrForbidden(cand.conversation_id, user.id);
    return error || null;
  }
  return { code: 400, message: 'candidate_unowned' };
}

router.post('/merge-register', authenticateToken, async (req, res, next) => {
  try {
    const body = req.body || {};
    const ids = Array.isArray(body.candidate_ids)
      ? [...new Set(body.candidate_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    if (ids.length < 2 || ids.length > 20) return errorResponse(res, 'candidate_count_invalid', 400);
    if (typeof body.title !== 'string' || !body.title.trim()) return errorResponse(res, 'title_required', 400);
    if (body.title.trim().length > 300) return errorResponse(res, 'title_too_long', 400);

    const cands = await TaskCandidate.findAll({ where: { id: { [Op.in]: ids } } });
    if (cands.length !== ids.length) return errorResponse(res, 'candidate_not_found', 404);
    const keys = new Set(cands.map(extractor.candidateSourceKey));
    if (keys.size !== 1 || keys.has(null)) return errorResponse(res, 'mixed_sources', 400);
    // 후보마다 검사한다 — «같은 출처라 하나만 보면 된다» 는 가정이 Q Note 세션 번호 겹침으로 깨졌다(Fable 검증 FAIL 2026-12-07).
    //   검사 결과가 갈리는 칸 묶음(출처·프로젝트·대화·워크스페이스)이 같은 것은 한 번만 본다.
    const seen = new Set();
    for (const c of cands) {
      // 노트 후보는 후보마다 권한이 다르다(뽑은 사람 축 — services/noteCandidateAccess) → 뽑은 사람까지 묶음 기준에 넣는다.
      //   빠뜨리면 «자기 후보 1개 + 같은 세션의 남의 후보» 가 첫 후보 검사만 통과하고 남의 본문이 업무 설명으로 나왔다(Fable 2차 FAIL 실측).
      const sig = [c.email_thread_id, c.qnote_session_id, c.conversation_id, c.project_id, c.business_id,
        c.qnote_session_id ? `by:${c.extracted_by_user_id || 0}` : ''].join('|');
      if (seen.has(sig)) continue;
      seen.add(sig);
      const denied = await sourceAccessError(c, req.user);
      if (denied) return errorResponse(res, denied.message, denied.code);
    }

    const overrides = { title: body.title };
    if (typeof body.description === 'string') overrides.description = body.description;
    for (const k of ['assignee_id', 'start_date', 'due_date']) {
      if (Object.prototype.hasOwnProperty.call(body, k)) overrides[k] = body[k];
    }
    // 날짜는 비우기(null·'') 또는 실제 있는 YYYY-MM-DD 만 — 틀린 값이 DB 까지 가서 500(SQL 문구 노출)이 되지 않게
    for (const k of ['start_date', 'due_date']) {
      const v = overrides[k];
      if (v === undefined || v === null || v === '') continue;
      const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
      const ok = !!d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
      if (!ok) return errorResponse(res, 'invalid_date', 400);
    }
    if (overrides.assignee_id !== undefined && overrides.assignee_id !== null
      && !(Number.isInteger(Number(overrides.assignee_id)) && Number(overrides.assignee_id) > 0)) {
      return errorResponse(res, 'invalid_assignee', 400);
    }
    // 업무 생성·broadcast·알림·task.create 감사는 행동 계층(createTask)이 한다.
    const out = await extractor.registerCandidatesAsOne(ids, req.user.id, overrides);
    logAudit(req, {
      action: 'task_candidate.merge_register', targetType: 'task', targetId: out.task.id, businessId: out.business_id,
      newValue: { candidate_ids: out.candidates.map((c) => c.id), source: [...keys][0] },
    });
    return successResponse(res, out, 'registered', 201);
  } catch (err) {
    // 행동 계층·서비스의 거부는 그 상태 그대로 (cannot_assign·menu_forbidden 403 · already_resolved 409 …)
    if (err.http) return errorResponse(res, err.message, err.http);
    if (err.message === 'candidate_business_unresolved') return errorResponse(res, err.message, 400);
    next(err);
  }
});

module.exports = router;
