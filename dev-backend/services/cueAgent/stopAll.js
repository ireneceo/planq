// 한 사람의 «하는 중» 일감 전부 멈추기 — 사이드바 [중지](사람)와 연결 프로그램의 [멈추기](launcher)가 같이 쓴다 (STAGE5_DESIGN §2-5)
//   승인·결과 대기(needs_me)는 멈추지 않는다 — 확인창 숫자 = 사이드바 N(4단계 비차단 1).
//   ★ 멈추면 그 사람 PC 프로그램에도 멈춤 신호를 보낸다(돌고 있는 Claude 를 끊고 쌓인 깨우기를 비운다).
'use strict';
const { Op } = require('sequelize');

const WORKING = ['queued', 'waiting_device', 'claimed', 'running'];

async function stopAllFor({ businessId, userId, byUserId, reason = 'user_stop_all', by = 'user', req = null, io = null }) {
  const CueAgentJob = require('../../models/CueAgentJob');
  const jobState = require('./jobState');
  const events = require('./events');
  const { logAudit } = require('../auditService');
  const rows = await CueAgentJob.findAll({ where: { business_id: businessId, run_as_user_id: userId, status: { [Op.in]: WORKING } } });
  let stopped = 0;
  for (const job of rows) {
    let next1;
    try { next1 = await jobState.transition(job, 'stopped', { byUserId, reason }); }
    catch (e) { if (e instanceof jobState.JobStateError) continue; throw e; }
    stopped += 1;
    await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'user', meta: { reason, by } });
    logAudit(req, { action: 'agent.cue_job_stop', targetType: 'cue_agent_job', targetId: job.id, businessId, userId: byUserId, oldValue: { status: job.status }, newValue: { reason, by } });
    const room = io || (req && req.app && req.app.get('io')) || global.__planqIo;
    if (room) room.to(`user:${next1.run_as_user_id}`).emit('cue_agent:job_changed', { id: Number(next1.id), business_id: next1.business_id });
  }
  await require('./launchers').requestStop({ businessId, userId }).catch((e) => console.warn('[cue-launcher stop]', e.message));
  return { stopped, seen: rows.length };
}

module.exports = { stopAllFor, WORKING };
