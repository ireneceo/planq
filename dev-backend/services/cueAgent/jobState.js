// Cue 에이전트 일감 상태 전이 — **이 파일 한 곳만** 상태를 바꾼다 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-2 전이 표)
//
//   표에 없는 전이는 409 job_state_conflict. 전이는 «지금 상태가 허용 목록 안일 때만» 바뀌는 원자 UPDATE 하나라
//   두 요청이 겹쳐도 한쪽만 성공한다(영향 행 1).
//   active_task_id·active_device_id 는 전이와 **같은 UPDATE** 에서 넣고 비운다 — UNIQUE 가 «업무당 활성 1건»·«기기당 1건» 을 지킨다.
'use strict';
const { Op } = require('sequelize');
const crypto = require('crypto');
const CueAgentJob = require('../../models/CueAgentJob');

// 잡기 열쇠는 해시로만 저장한다 — 비교도 해시끼리(2단계 MCP cue_* 도구)
const hashClaimToken = (t) => (t ? crypto.createHash('sha256').update(String(t)).digest('hex') : null);

const ACTIVE = ['queued', 'waiting_device', 'claimed', 'running', 'waiting_user', 'waiting_approval', 'review'];
const TERMINAL = ['done', 'declined', 'failed', 'stopped'];

// to → 허용되는 from 목록 (전이 표 그대로). 같은 to 라도 «누가» 는 호출부가 지킨다.
const FROM = {
  claimed: ['queued', 'waiting_device'],
  running: ['claimed'],
  waiting_user: ['running'],
  waiting_approval: ['running'],
  queued: ['waiting_user', 'waiting_approval', 'review', 'declined', 'failed', 'stopped'],
  review: ['running'],
  done: ['review'],
  declined: ['running'],
  waiting_device: ['claimed', 'running'],
  failed: ['claimed', 'running', 'waiting_device'],
  stopped: [...ACTIVE, 'declined', 'failed'],   // declined·failed → stopped 는 «내가 하기»(POST /jobs/:id/dismiss) 만 — /stop 은 활성만 받는다(4단계 B3)
};

class JobStateError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

// 전이마다 같이 바뀌는 칸 — 표의 «같이 하는 일»
function sideEffects(job, to, opts) {
  const now = new Date();
  const p = { status: to };
  if (ACTIVE.includes(to)) p.active_task_id = job.task_id || null; else p.active_task_id = null;
  // 기기를 붙잡는 것은 claimed·running 뿐 — 질문·승인 대기에서 PC 세션이 끝나도 된다
  if (to === 'claimed') { p.active_device_id = opts.deviceId; p.device_id = opts.deviceId; p.claimed_at = now; p.heartbeat_at = now; p.not_before = null; p.claim_token_hash = hashClaimToken(opts.claimToken); }
  else if (to !== 'running') { p.active_device_id = null; p.claim_token_hash = null; }
  if (to === 'running') { p.started_at = job.started_at || now; p.heartbeat_at = now; }
  if (TERMINAL.includes(to) || to === 'done') p.finished_at = now;
  if (to === 'stopped') {
    p.stop_requested_at = now;
    p.stop_requested_by_user_id = opts.byUserId || null;
    p.stop_reason = String(opts.reason || 'user').slice(0, 40);
  }
  if (to === 'queued' && TERMINAL.includes(job.status)) {
    // 사람 retry — 처음부터(attempt·중지 표시 초기화)
    Object.assign(p, { attempt: 0, stop_requested_at: null, stop_requested_by_user_id: null, stop_reason: null, finished_at: null });
  }
  // 사람이 다시 시킴(다시 하기·결과 보고 다시) — 건당 상한을 새로 센다. 쓴 합계(cost_usd)는 지우지 않는다(6단계)
  if (to === 'queued' && (TERMINAL.includes(job.status) || job.status === 'review')) Object.assign(p, { seg: 0, turns_used: 0, cost_base_usd: job.cost_usd || 0, model_tier: null, fail_code: null, not_before: null });
  if (to === 'claimed' && job.status === 'waiting_device') p.attempt = job.attempt + 1;
  if (to === 'waiting_device') { if (opts.notBefore) p.not_before = opts.notBefore; if (opts.modelTier) p.model_tier = opts.modelTier; }
  if (to === 'failed') p.fail_code = opts.failCode || null;
  if (to === 'declined') { p.decline_reason = opts.declineReason; p.decline_alternatives = opts.declineAlternatives; }
  return p;
}

/**
 * 전이 한 번. 성공하면 다시 읽은 행을 돌려준다.
 * @param {CueAgentJob} job  지금 읽은 행(business_id·id 로 다시 묶는다)
 * @param {string} to
 * @param {object} opts { byUserId, reason, deviceId, claimToken, declineReason, declineAlternatives, notBefore, modelTier, failCode, transaction }
 */
async function transition(job, to, opts = {}) {
  const from = FROM[to];
  if (!from) throw new JobStateError('job_state_unknown', 400);
  if (!from.includes(job.status)) throw new JobStateError('job_state_conflict');
  const patch = sideEffects(job, to, opts);
  let n;
  try {
    // 멈춤은 «지금 활성이면 무엇이든» — PC 가 claimed→running 같은 정상 전이를 사이에 넣어도 멈춤이 지지 않는다(Fable 1단계 검증 ②).
    //   멈춤의 같이 하는 일(sideEffects)은 어느 활성 상태에서 오든 같다.
    const statusWhere = to === 'stopped' ? { [Op.in]: from } : job.status;
    [n] = await CueAgentJob.update(patch, {
      where: { id: job.id, business_id: job.business_id, status: statusWhere },
      transaction: opts.transaction,
    });
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') throw new JobStateError('job_active_exists');
    throw e;
  }
  if (n !== 1) throw new JobStateError('job_state_conflict');
  // 서버 일감이 승인 대기를 떠나면 결정 안 된 승인 행을 닫는다 — 남으면 다음 승인 때 옛 인자가 실행될 수 있다(Fable 6-2 비차단 2).
  if (job.exec_place === 'server' && !['waiting_approval', 'running'].includes(to)) {
    await require('../../models/CueAgentApproval').update({ decision: 'rejected', decided_at: new Date(), pending_args: null, exec_result: { ok: false, code: 'superseded' } },
      { where: { job_id: job.id, decision: null }, transaction: opts.transaction });
  }
  // 다시 기다리게 된 일감 — 그 사람 PC 연결 프로그램을 깨운다(5단계 STAGE5_DESIGN §2-4).
  //   연결을 끊어서 기다리게 된 것(connection_revoked)은 깨우지 않는다 — 깨워도 연결이 없어 실패만 한다.
  //   서버 일감은 PC 를 깨우지 않고 실행기에 신호만 — 손을 떠나면 left(진행 중 AI 호출을 끊는다), 다시 기다리면 kick(바로 집는다).
  if (job.exec_place === 'server') {
    const tell = () => {
      const signals = require('./serverSignals');
      if (!['claimed', 'running'].includes(to)) signals.emit('left', Number(job.id));
      if (to === 'queued' || to === 'waiting_device') signals.emit('kick');
    };
    if (opts.transaction && opts.transaction.afterCommit) opts.transaction.afterCommit(tell); else tell();
  } else if ((to === 'queued' || to === 'waiting_device') && opts.reason !== 'connection_revoked') {
    const wake = () => require('./launchers').requestSoft({
      businessId: job.business_id, userId: job.run_as_user_id, reason: to === 'queued' ? 'requeue' : 'device_lost',
    });
    if (opts.transaction && opts.transaction.afterCommit) opts.transaction.afterCommit(wake); else wake();
  }
  return CueAgentJob.findByPk(job.id, { transaction: opts.transaction });
}

// 활성 일감(업무 기준) — 훅·서버 Cue 실행기가 쓴다
function activeForTask(taskId, opts = {}) {
  return CueAgentJob.findOne({ where: { active_task_id: taskId, status: { [Op.in]: ACTIVE } }, transaction: opts.transaction });
}

module.exports = { ACTIVE, TERMINAL, FROM, transition, activeForTask, hashClaimToken, JobStateError };
