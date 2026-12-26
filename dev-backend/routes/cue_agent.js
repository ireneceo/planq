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
const { sequelize } = require('../config/database');
const CueAgentApproval = require('../models/CueAgentApproval');
const CueAgentDevice = require('../models/CueAgentDevice');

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

// 대리 로그인(관리자가 사용자로 들어간 세션)은 Cue 에 일을 맡기거나 승인하지 못한다 — 남의 PC·AI 사용량·발송 승인이 된다(1단계 남은 숙제)
function noImpersonation(req, res, next) {
  if (req.user && req.user.impersonator) return errorResponse(res, 'cue_agent_impersonation', 403);
  return next();
}

const gate = [flag.assertOn('businessId'), authenticateToken, checkBusinessAccess, staffOnly];
const actGate = [...gate, noImpersonation];   // 바꾸는 문(맡기기·답·승인·지시)

function serializeJob(j) {
  return {
    id: j.id, business_id: j.business_id, task_id: j.task_id, candidate_id: j.candidate_id,
    requested_by_user_id: j.requested_by_user_id, run_as_user_id: j.run_as_user_id,
    status: j.status, attempt: j.attempt, trigger_type: j.trigger_type, ai_mode: j.ai_mode,
    instruction: j.instruction, instruction_template: j.instruction_template,
    result_summary: j.result_summary, result_refs: j.result_refs,
    decline_reason: j.decline_reason, decline_alternatives: j.decline_alternatives,
    estimated_hours_saved: j.estimated_hours_saved == null ? null : Number(j.estimated_hours_saved),
    exec_place: j.exec_place, key_source: j.key_source, fail_code: j.fail_code, metered_won: Math.round(Number(j.metered_won || 0)),
    stop_reason: j.stop_reason, stop_requested_at: j.stop_requested_at,
    claimed_at: j.claimed_at, heartbeat_at: j.heartbeat_at, started_at: j.started_at, finished_at: j.finished_at,
    created_at: j.created_at, updated_at: j.updated_at,
  };
}

function emitSignal(req, job) {
  const io = req.app.get('io');
  if (io) io.to(`user:${job.run_as_user_id}`).emit('cue_agent:job_changed', { id: Number(job.id), business_id: job.business_id });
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
router.post('/:businessId/jobs', ...actGate, async (req, res, next) => {
  try {
    const businessId = req.businessId;
    const b = req.body || {};
    const taskId = Number(b.task_id);
    if (!taskId) return errorResponse(res, 'task_id_required', 400);
    const candidateId = b.candidate_id == null ? null : Number(b.candidate_id);
    if (b.candidate_id != null && !(candidateId > 0)) return errorResponse(res, 'candidate_id_invalid', 400);
    // from_candidate 틀은 «원문 메시지» 를 말한다 — 후보 없이 쓰면 가리킬 원문이 없다(Fable 3단계 비차단 6)
    if (b.instruction_template === 'from_candidate' && !candidateId) return errorResponse(res, 'candidate_id_required', 400);

    let instruction = b.instruction == null ? null : String(b.instruction).trim();
    const tpl = b.instruction_template == null ? null : String(b.instruction_template);
    if (instruction === '') instruction = null;
    if (instruction && instruction.length > INSTRUCTION_MAX) return errorResponse(res, 'instruction_too_long', 400);
    if (tpl && !templates.isTemplate(tpl)) return errorResponse(res, 'instruction_template_unknown', 400);
    if (!instruction && !tpl) return errorResponse(res, 'instruction_required', 400);

    const task = await Task.findOne({ where: { id: taskId, business_id: businessId } });
    if (!task || !(await canAccessTask(req.user.id, task, req.scope))) return errorResponse(res, 'not_found', 404);

    // 1차: 맡기는 사람 = 그 업무 담당자 본인(Q-4) — run_as 도 본인. 자격은 «맡겨 볼 업무» 목록과 같은 한 함수(4단계 B10)
    const biz = await Business.findByPk(businessId, { attributes: ['id', 'cue_user_id'] });
    const denied = require('../services/cueAgent/suggest').delegateError(task, req.user.id, biz);
    if (denied) return errorResponse(res, denied.code, denied.status);
    // 쓸 수 있는 사람인가 · 어디서 돌고 누구 키로 도나 · 한도가 남았나(6단계 — 판정은 placement 한 곳)
    const place = await require('../services/cueAgent/placement').forNewJob({ businessId, userId: req.user.id, execPlace: b.exec_place });
    if (!place.ok) return errorResponse(res, place.reason, place.status);

    // 후보에서 맡기기(3단계 §4) — 화면이 먼저 기존 등록 문으로 업무를 만든다. 후보는 연결만 남기고 참고 자료는 업무 + 출처 메시지.
    //   후보 제목·설명은 참고 자료에 넣지 않는다(메일 파생물 · 사람이 등록 때 고친 것을 건너뛴다 — Fable B3-b).
    const refs = [{ source: 'task', ref_id: task.id, author_kind: 'staff' }];
    if (candidateId) {
      const { TaskCandidate } = require('../models');
      const cand = await TaskCandidate.findByPk(candidateId);
      const denied = await require('../services/candidateAccess').actError(req.user, cand);
      if (denied) return errorResponse(res, denied.code === 403 ? 'forbidden' : 'candidate_not_found', denied.code === 403 ? 403 : 404);
      if (cand.status !== 'registered' || Number(cand.registered_task_id) !== task.id) return errorResponse(res, 'candidate_not_registered_to_task', 409);
      const client = (await require('../services/cueAgent/candidateView').clientAuthored([cand])).get(Number(cand.id)) === 'client';
      const kind = client ? 'client' : 'staff';
      if (cand.email_thread_id) for (const id of (cand.source_email_message_ids || []).map(Number).filter(Boolean).slice(0, 5)) refs.push({ source: 'mail_message', ref_id: id, author_kind: kind });
      else if (cand.conversation_id) for (const id of (cand.source_message_ids || []).map(Number).filter(Boolean).slice(0, 5)) refs.push({ source: 'chat_message', ref_id: id, conversation_id: Number(cand.conversation_id), author_kind: kind });
    }

    // 일감 + 첫 지시 이벤트는 한 트랜잭션(이벤트 없는 일감이 남지 않게 — 1단계 남은 숙제)
    let job;
    const t = await sequelize.transaction();
    try {
      job = await CueAgentJob.create({
        business_id: businessId, task_id: task.id, active_task_id: task.id, candidate_id: candidateId,
        requested_by_user_id: req.user.id, run_as_user_id: req.user.id,
        status: 'queued', trigger_type: 'chat', ai_mode: 'cloud',
        instruction, instruction_template: tpl,
        reference_refs: refs, exec_place: place.execPlace, key_source: place.keySource,
      }, { transaction: t });
      await events.append({
        businessId, userId: req.user.id, jobId: job.id, kind: 'instruction', actor: 'user',
        text: instruction || templates.text(tpl, req.user.language), meta: tpl ? { template: tpl } : null, transaction: t,
      });
      await t.commit();
    } catch (e) {
      await t.rollback();
      if (e.name === 'SequelizeUniqueConstraintError') return errorResponse(res, 'job_active_exists', 409);
      throw e;
    }
    await logAudit(req, { action: 'agent.cue_job_create', targetType: 'cue_agent_job', targetId: job.id, newValue: { task_id: task.id, template: tpl, candidate_id: candidateId, exec_place: place.execPlace, key_source: place.keySource } });
    emitSignal(req, job);
    // 그 사람 PC 연결 프로그램이 있으면 깨운다(5단계 — 없으면 아무 일 없음)
    require('../services/cueAgent/launchers').requestSoft({ businessId, userId: req.user.id, reason: 'job' });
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
router.post('/:businessId/jobs/:jobId/stop', ...actGate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    if (!jobState.ACTIVE.includes(job.status)) return errorResponse(res, 'job_state_conflict', 409);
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
router.post('/:businessId/jobs/:jobId/retry', ...actGate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    if (!jobState.TERMINAL.includes(job.status) || job.status === 'done') return errorResponse(res, 'job_state_conflict', 409);
    // 못 한 일의 대안 고르기(4단계 B3) — 화면은 번호만 보낸다. 글은 서버가 저장된 대안에서 꺼낸다(지시를 화면이 만들지 않는다 · 원칙 4)
    let alt = null;
    if (req.body?.alternative_index != null) {
      // 번호(숫자) 또는 숫자만 든 글자만 — 빈 글자 «» 가 Number 로 0 이 되어 첫 대안으로 가던 것을 막는다(Fable 비차단 4)
      const raw = req.body.alternative_index;
      const i = (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw))) ? Number(raw) : NaN;
      const list = Array.isArray(job.decline_alternatives) ? job.decline_alternatives : [];
      if (job.status !== 'declined' || !Number.isInteger(i) || i < 0 || i >= list.length) return errorResponse(res, 'alternative_invalid', 400);
      alt = { index: i, text: String(list[i]).slice(0, 300) };
    }
    if (job.task_id) {
      // 그사이 권한·담당이 바뀌었을 수 있다 — 맡길 때와 같은 판정
      const task = await Task.findOne({ where: { id: job.task_id, business_id: job.business_id } });
      if (!task || !(await canAccessTask(req.user.id, task, req.scope))) return errorResponse(res, 'not_found', 404);
      const biz = await Business.findByPk(job.business_id, { attributes: ['id', 'cue_user_id'] });
      const denied = require('../services/cueAgent/suggest').delegateError(task, req.user.id, biz);
      if (denied) return errorResponse(res, denied.code, denied.status);
    } else {
      return errorResponse(res, 'task_gone', 409);
    }
    const again = await require('../services/cueAgent/placement').forResume(job);
    if (!again.ok) return errorResponse(res, again.reason, again.status);
    let next1;
    try { next1 = await jobState.transition(job, 'queued', { byUserId: req.user.id }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'resumed', actor: 'user', meta: { from: job.status } });
    if (alt) await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'answer', actor: 'user', text: alt.text, meta: { alternative_index: alt.index } });
    await logAudit(req, { action: 'agent.cue_job_retry', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status }, newValue: alt ? { alternative_index: alt.index } : undefined });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/dismiss — «내가 할게요»(declined·failed → stopped · 이유 user_took_over · 4단계 B3) ───
//   못 한 일 버킷(확인 필요)에서 빠지는 길. 업무는 그대로 — 담당자가 직접 한다.
router.post('/:businessId/jobs/:jobId/dismiss', ...actGate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    if (!['declined', 'failed'].includes(job.status)) return errorResponse(res, 'job_state_conflict', 409);
    let next1;
    try { next1 = await jobState.transition(job, 'stopped', { byUserId: req.user.id, reason: 'user_took_over' }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'user', meta: { reason: 'user_took_over' } });
    await logAudit(req, { action: 'agent.cue_job_dismiss', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status } });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/answer — Cue 질문에 답(waiting_user → queued, attempt 불변) ───
router.post('/:businessId/jobs/:jobId/answer', ...actGate, async (req, res, next) => {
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

// ─── POST /:businessId/jobs/:jobId/confirm — 결과 확인(review → done). 업무를 닫는 것은 사람의 기존 완료·컨펌 흐름 ───
router.post('/:businessId/jobs/:jobId/confirm', ...actGate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    let next1;
    try { next1 = await jobState.transition(job, 'done', { byUserId: req.user.id }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'system', actor: 'user', meta: { reason: 'confirmed' } });
    await logAudit(req, { action: 'agent.cue_job_confirm', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status } });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/jobs/:jobId/redo — 결과를 보고 다시 하기(review → queued) + 지시 한 줄 ───
router.post('/:businessId/jobs/:jobId/redo', ...actGate, async (req, res, next) => {
  try {
    const job = await loadMyJob(req, res);
    if (!job) return;
    const text = String(req.body?.text || '').trim();
    if (!text) return errorResponse(res, 'instruction_required', 400);
    if (text.length > INSTRUCTION_MAX) return errorResponse(res, 'instruction_too_long', 400);
    if (job.status !== 'review') return errorResponse(res, 'job_state_conflict', 409);
    const again = await require('../services/cueAgent/placement').forResume(job);
    if (!again.ok) return errorResponse(res, again.reason, again.status);
    let next1;
    try { next1 = await jobState.transition(job, 'queued', { byUserId: req.user.id }); }
    catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'instruction', actor: 'user', text });
    await logAudit(req, { action: 'agent.cue_job_redo', targetType: 'cue_agent_job', targetId: job.id, newValue: { length: text.length } });
    emitSignal(req, next1);
    return successResponse(res, serializeJob(next1));
  } catch (err) { next(err); }
});

// 승인 카드의 principal — 그 사람의 «지금 살아 있는» Cue 전용 연결로 미리보기를 그린다(실행과 같은 판정 · 같은 몸통
//   grants.principalFromGrantRow — 끊긴 연결·꺼진 워크스페이스·멤버 이탈이면 null). 일감의 옛 기기를 먼저 본다.
//   하나도 없으면 null → 카드는 잠긴다(Fable 완료 검증 차단 1 — 미리보기 없이 승인되던 구멍).
async function runnerPrincipalFor(job) {
  const grants = require('../services/agent_oauth/grants');
  const devs = await CueAgentDevice.findAll({ where: { business_id: job.business_id, user_id: job.run_as_user_id, revoked_at: null }, order: [['last_seen_at', 'DESC']], limit: 10 });
  devs.sort((a, b) => (Number(b.id) === Number(job.device_id)) - (Number(a.id) === Number(job.device_id)));
  for (const d of devs) {
    const pr = await grants.principalFromGrantRow(d.grant_id, { uid: job.run_as_user_id, bid: job.business_id }).catch(() => ({ ok: false }));
    if (pr.ok && require('../services/cueAgent/runner').isCueRunner(pr.principal)) return pr.principal;
  }
  return null;
}

async function loadMyApproval(req, res) {
  const id = Number(req.params.approvalId);
  const row = id ? await CueAgentApproval.findOne({ where: { id, business_id: req.businessId } }) : null;
  const job = row ? await CueAgentJob.findOne({ where: { id: row.job_id, business_id: req.businessId, run_as_user_id: req.user.id } }) : null;
  if (!row || !job) { errorResponse(res, 'not_found', 404); return {}; }
  return { row, job };
}

// 카드 = 실시간 전문(§3-4 5) — 승인 행에는 지문·인자만. 열 때마다 tool.preview 로 «지금 실제로 나갈 것» 을 그리고,
//   지문이 달라졌으면(초안이 바뀜) 잠근다(stale) — 마스킹된 사본으로 승인하지 않는다.
async function approvalCard(row, job) {
  const runner = require('../services/cueAgent/runner');
  const { byName } = require('../services/agent/registry');
  const tool = byName.get(row.tool);
  const args = (row.target_ref && row.target_ref.args) || {};
  const out = {
    id: Number(row.id), job_id: Number(row.job_id), task_id: job.task_id, tool: row.tool, arguments: args,
    decision: row.decision || null, decision_note: row.decision_note || null, decided_at: row.decided_at,
    consumed: !!row.consumed_at, requested_at: row.requested_at, preview: null, stale: false, preview_error: null,
    // 화면이 먼저 보는 한 칸(4단계 B6) — 승인과 실제 실행은 다른 시각이다(승인 → 대기 → PC 가 다시 잡아야 나간다)
    state: !row.decision ? 'pending' : row.decision === 'approved' ? (row.consumed_at ? 'executed' : 'approved_waiting') : row.decision,
    target: null,
  };
  const p = await runnerPrincipalFor(job);
  // 미리보기를 못 그리면 잠근다 — 본 것 없이 승인할 수 없다
  if (!tool || !p) { out.preview_error = 'runner_unavailable'; out.stale = true; return out; }
  // 그 연결이 실행할 수 없는 승인은 잠근다(실행 때 scope 판정과 같은 식 — 쓰기 scope 만 cue_agent:write 가 대신한다)
  const lacks = (tool.scopes || []).filter((s) => !(s.endsWith(':write') || s === 'mail:send') && !(p.scopes || []).includes(s));
  if (lacks.length) { out.preview_error = 'runner_scope_missing'; out.missing_scopes = lacks; out.stale = true; return out; }
  try {
    out.preview = typeof tool.preview === 'function' ? await tool.preview(p, args) : null;
    out.stale = (await runner.fingerprintOf(p, row.tool, args)) !== row.fingerprint;
    // 미리보기가 없는 도구 — 대상을 이름으로(그 순간 다시 읽음). 못 풀면 잠근다(4단계 B6)
    const at = require('../services/cueAgent/approvalTarget');
    if (at.NO_PREVIEW_TOOLS.has(row.tool)) {
      const r = await at.resolve(p, args);
      out.target = r.items;
      if (r.unresolved) { out.preview_error = 'target_unresolved'; out.stale = true; }
    }
  } catch (e) {
    console.warn('[cue_agent] approval preview', row.tool, e.message);   // 원문은 로그에만 — 화면에는 고정 코드
    out.preview_error = 'preview_failed';
    out.stale = true;
  }
  return out;
}

// ─── GET /:businessId/approvals/:approvalId — 승인 카드 ───
router.get('/:businessId/approvals/:approvalId', ...gate, async (req, res, next) => {
  try {
    const { row, job } = await loadMyApproval(req, res);
    if (!row) return;
    return successResponse(res, await approvalCard(row, job));
  } catch (err) { next(err); }
});

// ─── POST /:businessId/approvals/:approvalId/decide — approved | revise | rejected (맡긴 사람만 · Q-7) ───
//   approved·revise → 일감 queued(attempt 불변) · rejected → 일감 stopped(이유 «승인 거절»).
//   승인은 카드가 지금 그리는 내용과 같을 때만 — 바뀌었으면 409 approval_stale(다시 확인).
router.post('/:businessId/approvals/:approvalId/decide', ...actGate, async (req, res, next) => {
  try {
    const { row, job } = await loadMyApproval(req, res);
    if (!row) return;
    const decision = String(req.body?.decision || '');
    if (!['approved', 'revise', 'rejected'].includes(decision)) return errorResponse(res, 'decision_invalid', 400);
    const note = req.body?.note == null ? null : String(req.body.note).trim().slice(0, 1000) || null;
    if (decision === 'revise' && !note) return errorResponse(res, 'note_required', 400);
    if (row.decision) return errorResponse(res, 'already_decided', 409);
    if (job.status !== 'waiting_approval') return errorResponse(res, 'job_state_conflict', 409);
    if (decision === 'approved') {
      const card = await approvalCard(row, job);
      if (card.stale || card.preview_error) return errorResponse(res, card.preview_error === 'runner_unavailable' ? 'approval_runner_unavailable' : card.preview_error === 'runner_scope_missing' ? 'approval_runner_scope_missing' : card.preview_error === 'target_unresolved' ? 'approval_target_unresolved' : 'approval_stale', 409);
    }
    const [n] = await CueAgentApproval.update(
      { decision, decision_note: note, decided_by_user_id: req.user.id, decided_at: new Date() },
      { where: { id: row.id, decision: null } });
    if (n !== 1) return errorResponse(res, 'already_decided', 409);
    let next1;
    try {
      next1 = decision === 'rejected'
        ? await jobState.transition(job, 'stopped', { byUserId: req.user.id, reason: 'approval_rejected' })
        : await jobState.transition(job, 'queued', { byUserId: req.user.id });
    } catch (e) { return stateError(res, e); }
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'approval_decided', actor: 'user', text: note, meta: { approval_id: Number(row.id), decision } });
    await logAudit(req, { action: 'agent.cue_approval_decide', targetType: 'cue_agent_approval', targetId: row.id, newValue: { decision, tool: row.tool, job_id: Number(job.id) } });
    emitSignal(req, next1);
    return successResponse(res, { approval_id: Number(row.id), decision, job: serializeJob(next1) });
  } catch (err) { next(err); }
});

// ─── POST /:businessId/instructions — Cue 방 입력칸(직원이 친 글만 지시가 된다 · 브라우저 로그인만) ───
//   job_id 를 주면 그 일감(내 것·끝나지 않은 것)에 붙는다. 없으면 방 글로만 남는다(다음 일감 지시는 맡길 때 따로).
router.post('/:businessId/instructions', ...actGate, async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) return errorResponse(res, 'instruction_required', 400);
    if (text.length > INSTRUCTION_MAX) return errorResponse(res, 'instruction_too_long', 400);
    let job = null;
    if (req.body?.job_id != null) {
      job = await CueAgentJob.findOne({ where: { id: Number(req.body.job_id) || 0, business_id: req.businessId, run_as_user_id: req.user.id } });
      if (!job) return errorResponse(res, 'not_found', 404);
      if (!jobState.ACTIVE.includes(job.status)) return errorResponse(res, 'job_state_conflict', 409);
    }
    const ev = await events.append({ businessId: req.businessId, userId: req.user.id, jobId: job ? job.id : null, kind: 'instruction', actor: 'user', text });
    await logAudit(req, { action: 'agent.cue_instruction', targetType: 'cue_agent_job', targetId: job ? job.id : null, newValue: { length: text.length } });
    if (job) emitSignal(req, job);
    return successResponse(res, events.serialize(ev), undefined, 201);
  } catch (err) { next(err); }
});

// ─── GET /:businessId/inbox?after_seq= — Cue 방 이벤트(내 방 · seq 순) ───
router.get('/:businessId/inbox', ...gate, async (req, res, next) => {
  try {
    const after = Number(req.query.after_seq) || 0;
    const { limit } = parsePagination(req, { defaultLimit: 100, maxLimit: 500 });
    const where = { business_id: req.businessId, user_id: req.user.id };
    // 방을 열 때는 최신 창(latest=1) · 위로 더 보기는 before_seq — 오래된 100개가 오던 것(4단계 B5). 돌려주는 순서는 늘 seq 오름차순.
    if (req.query.before_seq != null || req.query.latest === '1') {
      const before = Number(req.query.before_seq) || 0;
      if (before > 0) where.seq = { [Op.lt]: before };
      if (req.query.job_id) where.job_id = Number(req.query.job_id) || 0;
      const rows = await CueAgentJobEvent.findAll({ where, order: [['seq', 'DESC']], limit: limit + 1 });
      const has_older = rows.length > limit;
      return successResponse(res, { events: rows.slice(0, limit).reverse().map(events.serialize), has_older, has_more: false });
    }
    where.seq = { [Op.gt]: after };
    if (req.query.job_id) where.job_id = Number(req.query.job_id) || 0;
    const rows = await CueAgentJobEvent.findAll({ where, order: [['seq', 'ASC']], limit: limit + 1 });
    const has_more = rows.length > limit;
    return successResponse(res, { events: rows.slice(0, limit).map(events.serialize), has_more });
  } catch (err) { next(err); }
});

// ─── GET /:businessId/suggest — «N건 맡기면 약 Xh» (3단계 §5 · 규칙 판정만, AI 호출 없음) ───
//   PC 도구 cue_suggest_delegable 과 같은 함수. 목록은 최대 20건(요약 숫자는 전체).
router.get('/:businessId/suggest', ...gate, async (req, res, next) => {
  try {
    return successResponse(res, await require('../services/cueAgent/suggest').delegable(req.user.id, req.businessId, { withIds: req.query.ids === '1' }));
  } catch (err) { next(err); }
});

// ─── GET /:businessId/status — 사이드바 한 줄용 숫자 ───
router.get('/:businessId/status', ...gate, async (req, res, next) => {
  try {
    const rows = await CueAgentJob.findAll({
      where: { business_id: req.businessId, run_as_user_id: req.user.id, status: { [Op.in]: [...BUCKETS.working, ...BUCKETS.needs_me] } },
      attributes: ['status', 'trigger_type'],
    });
    const out = { working: 0, needs_me: 0, declined: 0, waiting_trigger: 0, mode: 'cloud', device: null };
    for (const r of rows) {
      out[BUCKETS.working.includes(r.status) ? 'working' : 'needs_me'] += 1;
      if (r.status === 'declined') out.declined += 1;
      // 트리거 (a)(대화로만 시작)에서 아직 아무도 안 잡은 것 — «AI 앱에서 ‘대기열 처리해’ 라고 말하면 시작» 안내(4단계 B7)
      if ((r.status === 'queued' || r.status === 'waiting_device') && r.trigger_type === 'chat') out.waiting_trigger += 1;
    }
    // 기기는 회수 안 된 것 중 마지막으로 연결된 것 — online 판정은 하지 않는다(트리거 a 에선 거의 늘 꺼짐으로 보여 틀린 안내가 된다)
    const d = await CueAgentDevice.findOne({ where: { business_id: req.businessId, user_id: req.user.id, revoked_at: null }, order: [['last_seen_at', 'DESC']] });
    if (d) out.device = { label: d.label ? String(d.label).slice(0, 60) : null, platform: d.platform || null, trigger_kind: d.trigger_kind || null, last_seen_at: d.last_seen_at };
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// 화면용 읽기·한꺼번에 하기(4단계) — 같은 문·직렬화로 붙인다
// 회사 설정·쓸 사람·사용량·감사(6단계)
require('./cue_agent_admin')(router, { gate, actGate });
require('./cue_agent_view')(router, { gate, actGate, BUCKETS, serializeJob, emitSignal });

module.exports = router;
