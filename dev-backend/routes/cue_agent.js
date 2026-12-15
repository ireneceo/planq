// Cue 에이전트 — 사람 쪽 API (docs/cue-agent/CUE_AGENT_DESIGN.md §3-3) · 1단계 골격
//
//   마운트 /api/cue-agent — server.js 는 env CUE_AGENT_ENABLED 가 없으면 이 파일을 아예 싣지 않는다(S1).
//   문 순서: 플래그(꺼진 워크스페이스 = 404, Q-3) → 로그인 → 워크스페이스 멤버 → 내부 직원만(owner·admin·member).
//   ★ 브라우저 로그인 토큰만 받는다 — AI 연결 토큰은 MCP 쪽(/agent/mcp)이라 여기 못 들어온다.
//   ★ 지시는 «직원이 친 글» 또는 고정 틀 키뿐(§2-4). 업무 제목·본문은 지시로 옮기지 않는다.
//   ★ 응답은 화이트리스트(serializeJob) — 잡기 열쇠(claim_token_hash)는 어떤 응답에도 싣지 않는다.
//   1단계 범위: 맡기기·목록·상세·중지·다시 하기·답하기·상태. 승인·Cue 방·제안·패널은 2~4단계.
'use strict';
const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { canAccessTask } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../utils/response');   // code 칸을 싣는 쪽(화면이 i18n 키로 옮긴다)
const { Task, Business } = require('../models');
const CueAgentJob = require('../models/CueAgentJob');
const CueAgentJobEvent = require('../models/CueAgentJobEvent');
const flag = require('../services/cueAgentFlag');
const jobState = require('../services/cueAgent/jobState');
const events = require('../services/cueAgent/events');
const templates = require('../services/cueAgent/templates');
const { logAudit } = require('../services/auditService');

const INSTRUCTION_MAX = 2000;
const ANSWER_MAX = 2000;
const BUCKETS = {
  // 3구분(§1-2): Cue가 하는 중 · 사람이 볼 것 · 끝남
  working: ['queued', 'waiting_device', 'claimed', 'running'],
  needs_me: ['waiting_user', 'waiting_approval', 'review', 'declined', 'failed'],
  closed: ['done', 'stopped'],
};

function staffOnly(req, res, next) {
  const s = req.scope || {};
  if (s.isOwner || s.isAdmin || s.isMember) return next();
  return errorResponse(res, 'cue_agent_staff_only', 403);
}

const gate = [flag.assertOn('businessId'), authenticateToken, checkBusinessAccess, staffOnly];

function serializeJob(j) {
  return {
    id: j.id, business_id: j.business_id, task_id: j.task_id, candidate_id: j.candidate_id,
    requested_by_user_id: j.requested_by_user_id, run_as_user_id: j.run_as_user_id,
    status: j.status, attempt: j.attempt, trigger_type: j.trigger_type, ai_mode: j.ai_mode,
    instruction: j.instruction, instruction_template: j.instruction_template,
    result_summary: j.result_summary, result_refs: j.result_refs,
    decline_reason: j.decline_reason, decline_alternatives: j.decline_alternatives,
    estimated_hours_saved: j.estimated_hours_saved == null ? null : Number(j.estimated_hours_saved),
    stop_reason: j.stop_reason, stop_requested_at: j.stop_requested_at,
    claimed_at: j.claimed_at, heartbeat_at: j.heartbeat_at, started_at: j.started_at, finished_at: j.finished_at,
    created_at: j.created_at, updated_at: j.updated_at,
  };
}

function emitSignal(req, job) {
  const io = req.app.get('io');
  if (io) io.to(`user:${job.run_as_user_id}`).emit('cue_agent:job', { id: job.id, business_id: job.business_id });
}

function stateError(res, e) {
  if (e instanceof jobState.JobStateError) return errorResponse(res, e.code, e.status);
  throw e;
}

// 내 일감만(run_as = 나). 남의 것은 «없음» 과 같은 404.
async function loadMyJob(req, res) {
  const id = Number(req.params.jobId);
  const job = id ? await CueAgentJob.findOne({ where: { id, business_id: req.businessId, run_as_user_id: req.user.id } }) : null;
  if (!job) { errorResponse(res, 'not_found', 404); return null; }
  return job;
}

// ─── POST /:businessId/jobs — 맡기기 ───
router.post('/:businessId/jobs', ...gate, async (req, res, next) => {
  try {
    const businessId = req.businessId;
    const b = req.body || {};
    const taskId = Number(b.task_id);
    if (!taskId) return errorResponse(res, 'task_id_required', 400);
    if (b.candidate_id != null) return errorResponse(res, 'candidate_not_supported_yet', 400);

    let instruction = b.instruction == null ? null : String(b.instruction).trim();
    const tpl = b.instruction_template == null ? null : String(b.instruction_template);
    if (instruction === '') instruction = null;
    if (instruction && instruction.length > INSTRUCTION_MAX) return errorResponse(res, 'instruction_too_long', 400);
    if (tpl && !templates.isTemplate(tpl)) return errorResponse(res, 'instruction_template_unknown', 400);
    if (!instruction && !tpl) return errorResponse(res, 'instruction_required', 400);

    const task = await Task.findOne({ where: { id: taskId, business_id: businessId } });
    if (!task || !(await canAccessTask(req.user.id, task, req.scope))) return errorResponse(res, 'not_found', 404);

    const biz = await Business.findByPk(businessId, { attributes: ['id', 'cue_user_id'] });
    if (biz?.cue_user_id && task.assignee_id === biz.cue_user_id) return errorResponse(res, 'assignee_is_server_cue', 409);
    // 1차: 맡기는 사람 = 그 업무 담당자 본인(Q-4) — run_as 도 본인
    if (task.assignee_id !== req.user.id) return errorResponse(res, 'not_assignee', 403);
    if (['completed', 'canceled'].includes(task.status)) return errorResponse(res, 'task_closed', 409);

    let job;
    try {
      job = await CueAgentJob.create({
        business_id: businessId, task_id: task.id, active_task_id: task.id,
        requested_by_user_id: req.user.id, run_as_user_id: req.user.id,
        status: 'queued', trigger_type: 'chat', ai_mode: 'cloud',
        instruction, instruction_template: tpl,
        reference_refs: [{ source: 'task', ref_id: task.id, author_kind: 'staff' }],
      });
    } catch (e) {
      if (e.name === 'SequelizeUniqueConstraintError') return errorResponse(res, 'job_active_exists', 409);
      throw e;
    }
    await events.append({
      businessId, userId: req.user.id, jobId: job.id, kind: 'instruction', actor: 'user',
      text: instruction || templates.text(tpl, req.user.language), meta: tpl ? { template: tpl } : null,
    });
    await logAudit(req, { action: 'agent.cue_job_create', targetType: 'cue_agent_job', targetId: job.id, newValue: { task_id: task.id, template: tpl } });
    emitSignal(req, job);
    return successResponse(res, serializeJob(job), undefined, 201);
  } catch (err) { next(err); }
});

// ─── GET /:businessId/jobs?bucket=working|needs_me|closed&task_id= ───
router.get('/:businessId/jobs', ...gate, async (req, res, next) => {
  try {
    const where = { business_id: req.businessId, run_as_user_id: req.user.id };
    if (req.query.bucket) {
      const st = BUCKETS[req.query.bucket];
      if (!st) return errorResponse(res, 'bucket_unknown', 400);
      where.status = { [Op.in]: st };
    }
    if (req.query.task_id) where.task_id = Number(req.query.task_id) || 0;
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
    const { rows, count } = await CueAgentJob.findAndCountAll({ where, order: [['id', 'DESC']], limit, offset });
    return paginatedResponse(res, rows.map(serializeJob), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// ─── GET /:businessId/jobs/:jobId — 상세 + 이벤트 ───
router.get('/:businessId/jobs/:jobId', ...gate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    const evs = await CueAgentJobEvent.findAll({ where: { job_id: job.id }, order: [['id', 'ASC']], limit: 500 });
    return successResponse(res, { ...serializeJob(job), events: evs.map(events.serialize) });
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/stop ───
router.post('/:businessId/jobs/:jobId/stop', ...gate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    let next1;
    try { next1 = await jobState.transition(job, 'stopped', { byUserId: req.user.id, reason: 'user' }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'user', meta: { reason: 'user' } });
    await logAudit(req, { action: 'agent.cue_job_stop', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status } });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/retry — declined·failed·stopped → queued ───
router.post('/:businessId/jobs/:jobId/retry', ...gate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    if (!jobState.TERMINAL.includes(job.status) || job.status === 'done') return errorResponse(res, 'job_state_conflict', 409);
    if (job.task_id) {
      // 그사이 권한·담당이 바뀌었을 수 있다 — 맡길 때와 같은 판정
      const task = await Task.findOne({ where: { id: job.task_id, business_id: job.business_id } });
      if (!task || !(await canAccessTask(req.user.id, task, req.scope))) return errorResponse(res, 'not_found', 404);
      const biz = await Business.findByPk(job.business_id, { attributes: ['id', 'cue_user_id'] });
      if (biz?.cue_user_id && task.assignee_id === biz.cue_user_id) return errorResponse(res, 'assignee_is_server_cue', 409);
      if (task.assignee_id !== req.user.id) return errorResponse(res, 'not_assignee', 403);
      if (['completed', 'canceled'].includes(task.status)) return errorResponse(res, 'task_closed', 409);
    } else {
      return errorResponse(res, 'task_gone', 409);
    }
    let next1;
    try { next1 = await jobState.transition(job, 'queued', { byUserId: req.user.id }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'resumed', actor: 'user', meta: { from: job.status } });
    await logAudit(req, { action: 'agent.cue_job_retry', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status } });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/answer — Cue 질문에 답(waiting_user → queued, attempt 불변) ───
router.post('/:businessId/jobs/:jobId/answer', ...gate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    const text = String(req.body?.text || '').trim();
    if (!text) return errorResponse(res, 'answer_required', 400);
    if (text.length > ANSWER_MAX) return errorResponse(res, 'answer_too_long', 400);
    if (job.status !== 'waiting_user') return errorResponse(res, 'job_state_conflict', 409);
    let next1;
    try { next1 = await jobState.transition(job, 'queued', { byUserId: req.user.id }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'answer', actor: 'user', text });
    await logAudit(req, { action: 'agent.cue_job_answer', targetType: 'cue_agent_job', targetId: job.id, newValue: { length: text.length } });   // 답 내용은 감사에 싣지 않는다
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── GET /:businessId/status — 사이드바 한 줄용 숫자 ───
router.get('/:businessId/status', ...gate, async (req, res, next) => {
  try {
    const rows = await CueAgentJob.findAll({
      where: { business_id: req.businessId, run_as_user_id: req.user.id, status: { [Op.in]: [...BUCKETS.working, ...BUCKETS.needs_me] } },
      attributes: ['status'],
    });
    const out = { working: 0, needs_me: 0 };
    for (const r of rows) out[BUCKETS.working.includes(r.status) ? 'working' : 'needs_me'] += 1;
    return successResponse(res, out);
  } catch (err) { next(err); }
});

module.exports = router;
