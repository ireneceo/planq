// Cue 에이전트 — 승인 카드와 결정 (docs/cue-agent/CUE_AGENT_DESIGN.md §3-4 · STAGE6_DESIGN.md §2-8·§2-10·§2-11)
//   PC 일감: 승인 → 대기열 → PC 가 같은 인자로 다시 부름. 서버 일감: 승인 → **서버가 저장된 인자로 바로 한 번 실행** → 대기열.
//   routes/cue_agent.js 가 같은 문(gate·actGate)으로 붙인다.
'use strict';
const { successResponse, errorResponse } = require('../utils/response');
const CueAgentJob = require('../models/CueAgentJob');
const CueAgentApproval = require('../models/CueAgentApproval');
const CueAgentDevice = require('../models/CueAgentDevice');
const jobState = require('../services/cueAgent/jobState');
const events = require('../services/cueAgent/events');
const { logAudit } = require('../services/auditService');

const onServer = (job) => job.exec_place === 'server';

// 승인 카드의 principal — 그 사람의 «지금 살아 있는» Cue 전용 연결로 미리보기를 그린다(실행과 같은 판정 · 같은 몸통
//   grants.principalFromGrantRow — 끊긴 연결·꺼진 워크스페이스·멤버 이탈이면 null). 일감의 옛 기기를 먼저 본다.
//   하나도 없으면 null → 카드는 잠긴다(Fable 완료 검증 차단 1 — 미리보기 없이 승인되던 구멍).
//   서버 일감은 실행 때와 같은 신원(serverTools.principalOf)으로 그린다.
async function runnerPrincipalFor(job) {
  if (onServer(job)) {
    const a = await require('../services/cueAgent/agentAccess').canRun(job.business_id, job.run_as_user_id);
    return a.ok ? require('../services/cueAgent/serverTools').principalOf(job) : null;
  }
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

function stateOf(row) {
  if (!row.decision) return 'pending';
  if (row.decision !== 'approved') return row.decision;
  if (row.exec_result && row.exec_result.ok === false) return 'failed';
  return row.consumed_at ? 'executed' : 'approved_waiting';
}

// 카드 = 실시간 전문(§3-4 5) — 열 때마다 tool.preview 로 «지금 실제로 나갈 것» 을 그리고,
//   지문이 달라졌으면(초안이 바뀜) 잠근다(stale) — 마스킹된 사본으로 승인하지 않는다.
async function approvalCard(row, job) {
  const runner = require('../services/cueAgent/runner');
  const { byName } = require('../services/agent/registry');
  const tool = byName.get(row.tool);
  const args = row.pending_args || (row.target_ref && row.target_ref.args) || {};
  const out = {
    id: Number(row.id), job_id: Number(row.job_id), task_id: job.task_id, tool: row.tool, arguments: args,
    decision: row.decision || null, decision_note: row.decision_note || null, decided_at: row.decided_at,
    consumed: !!row.consumed_at, requested_at: row.requested_at, preview: null, stale: false, preview_error: null,
    // 화면이 먼저 보는 한 칸(4단계 B6) — 승인과 실제 실행은 다른 시각이다(PC 일감: 승인 → 대기 → PC 가 다시 잡아야 나간다)
    state: stateOf(row),
    target: null,
    // 6단계 — 요청 순간의 전문 · 바깥 글을 읽은 작업인가 · 처음 보내는 주소(확인 칸을 눌러야 승인됨)
    full_text: row.preview_text || null, external_content: !!job.tainted, new_recipients: [], changed: false, server: onServer(job),
    exec_error: row.exec_result && row.exec_result.ok === false ? row.exec_result.code : null,
  };
  if (onServer(job) && row.decision) return out;   // 결정된 서버 승인은 기록이다 — 다시 그릴 «지금 나갈 것» 이 없다
  const p = await runnerPrincipalFor(job);
  // 미리보기를 못 그리면 잠근다 — 본 것 없이 승인할 수 없다
  if (!tool || !p) { out.preview_error = 'runner_unavailable'; out.stale = true; return out; }
  // 그 연결이 실행할 수 없는 승인은 잠근다(실행 때 scope 판정과 같은 식 — 쓰기 scope 만 cue_agent:write 가 대신한다)
  const lacks = (tool.scopes || []).filter((s) => !(s.endsWith(':write') || s === 'mail:send') && !(p.scopes || []).includes(s));
  if (lacks.length) { out.preview_error = 'runner_scope_missing'; out.missing_scopes = lacks; out.stale = true; return out; }
  try {
    out.preview = typeof tool.preview === 'function' ? await tool.preview(p, args) : null;
    out.new_recipients = (out.preview && out.preview.first_time_recipients) || [];
    out.changed = (await runner.fingerprintOf(p, row.tool, args)) !== row.fingerprint;
    out.stale = out.changed;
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

const LOCK_CODE = {
  runner_unavailable: 'approval_runner_unavailable', runner_scope_missing: 'approval_runner_scope_missing', target_unresolved: 'approval_target_unresolved',
};

module.exports = (router, { gate, actGate, serializeJob, emitSignal }) => {
  // ─── GET /:businessId/approvals/:approvalId — 승인 카드 ───
  router.get('/:businessId/approvals/:approvalId', ...gate, async (req, res, next) => {
    try {
      const { row, job } = await loadMyApproval(req, res);
      if (!row) return;
      return successResponse(res, await approvalCard(row, job));
    } catch (err) { next(err); }
  });

  // ─── POST /:businessId/approvals/:approvalId/decide — approved | revise | rejected (맡긴 사람만 · Q-7) ───
  //   PC: approved·revise → queued · rejected → stopped(이유 «승인 거절»).
  //   서버: approved → 그 자리에서 1회 실행 → queued · revise·rejected → 실행 없이 queued(모델이 메모를 보고 마무리).
  //   승인은 카드가 지금 그리는 내용과 같을 때만 — 바뀌었으면 409(다시 확인).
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
      const server = onServer(job);
      const decide = async (patch) => (await CueAgentApproval.update(
        { decided_by_user_id: req.user.id, decided_at: new Date(), ...patch }, { where: { id: row.id, decision: null } }))[0] === 1;
      const record = async (d, extra = {}) => {
        await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'approval_decided', actor: 'user', text: note, meta: { approval_id: Number(row.id), decision: d, ...(extra.code ? { reason: extra.code } : {}) } });
        await logAudit(req, { action: 'agent.cue_approval_decide', targetType: 'cue_agent_approval', targetId: row.id, newValue: { decision: d, tool: row.tool, job_id: Number(job.id), ...extra } });
      };
      if (decision === 'approved') {
        const card = await approvalCard(row, job);
        if (server && card.changed) {
          // 요청 뒤 내용이 바뀌었다 — 실행하지 않고 닫은 뒤, 모델이 바뀐 내용으로 다시 요청하게 한다
          if (!(await decide({ decision: 'rejected', pending_args: null, exec_result: { ok: false, code: 'changed_since_request' } }))) return errorResponse(res, 'already_decided', 409);
          await record('rejected', { code: 'changed_since_request' });
          await toQueue(req, job, emitSignal);
          return errorResponse(res, 'changed_since_request', 409);
        }
        if (card.stale || card.preview_error) return errorResponse(res, LOCK_CODE[card.preview_error] || 'approval_stale', 409);
        if (server && card.new_recipients.length && req.body?.confirm_new_recipients !== true) return errorResponse(res, 'new_recipient_confirm_required', 409);
      }
      if (!(await decide({ decision, decision_note: note, ...(server && decision !== 'approved' ? { pending_args: null } : {}) }))) return errorResponse(res, 'already_decided', 409);
      await record(decision);
      if (server) {
        const ran = decision === 'approved' ? await require('../services/cueAgent/serverApproval').execute(job, row) : null;
        const cur = await toQueue(req, job, emitSignal);
        return successResponse(res, { approval_id: Number(row.id), decision, executed: ran ? ran.ok : false, exec_error: ran ? ran.code : null, job: serializeJob(cur) });
      }
      let next1;
      try {
        next1 = decision === 'rejected'
          ? await jobState.transition(job, 'stopped', { byUserId: req.user.id, reason: 'approval_rejected' })
          : await jobState.transition(job, 'queued', { byUserId: req.user.id });
      } catch (e) {
        if (e instanceof jobState.JobStateError) return errorResponse(res, e.code, e.status);
        throw e;
      }
      emitSignal(req, next1);
      return successResponse(res, { approval_id: Number(row.id), decision, job: serializeJob(next1) });
    } catch (err) { next(err); }
  });
};

/** 서버 일감을 대기로 — 실행하는 사이 사람이 멈췄으면 멈춘 그대로 둔다(이미 한 일은 기록에 남는다) */
async function toQueue(req, job, emitSignal) {
  let cur;
  try { cur = await jobState.transition(job, 'queued', { byUserId: req.user.id }); } catch (e) {
    if (!(e instanceof jobState.JobStateError)) throw e;
    cur = await CueAgentJob.findByPk(job.id);
  }
  emitSignal(req, cur);
  return cur;
}
