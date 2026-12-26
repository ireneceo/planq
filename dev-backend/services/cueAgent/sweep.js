// Cue 에이전트 하트비트 스윕 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-2 «하트비트» · §4-1 S7)
//
//   PC 가 잡은 일감(claimed·running)에서 생존 신호가 끊기면 waiting_device 로 되돌린다(열쇠 새로 · 기기 놓음).
//   기준: 트리거 (a)(chat — 사람이 대화로 시킴, 긴 생각이 있다) 20분 · (b)(launcher) 5분.
//   이미 3번 다시 잡았는데 또 끊기면 failed(무한 반복 방지 — attempt 는 PC 가 죽어서 다시 잡은 횟수만 센다).
//   서버에서 도는 일감(exec_place server)은 serverRunner.sweep 이 따로 본다(90초).
//   ★ 켜진 워크스페이스(허용 목록)만 본다. 서버는 env CUE_AGENT_ENABLED 가 없으면 이 파일을 싣지도 않는다.
// cronalive-exempt: 켜진 워크스페이스(허용 목록)의 일감만 고른다 — 지운 워크스페이스의 일감은 삭제 훅(hooks.onWorkspaceDeleted)이 먼저 멈춘다
'use strict';
const { Op } = require('sequelize');
const flag = require('../cueAgentFlag');

const STALE_MS = { chat: 20 * 60 * 1000, launcher: 5 * 60 * 1000 };
const MAX_ATTEMPT = 3;

async function run({ now = new Date() } = {}) {
  if (!flag.envOn()) return { checked: 0, released: 0, failed: 0 };
  const ids = [...flag.workspaceIds()];
  if (!ids.length) return { checked: 0, released: 0, failed: 0 };
  const CueAgentJob = require('../../models/CueAgentJob');
  const CueAgentDevice = require('../../models/CueAgentDevice');
  const jobState = require('./jobState');
  const events = require('./events');
  const oldest = new Date(now.getTime() - STALE_MS.launcher);
  const jobs = await CueAgentJob.findAll({
    where: { exec_place: 'pc', business_id: { [Op.in]: ids }, status: { [Op.in]: ['claimed', 'running'] }, heartbeat_at: { [Op.lt]: oldest } },
    limit: 200,
  });
  let released = 0; let failed = 0;
  for (const job of jobs) {
    const dev = job.device_id ? await CueAgentDevice.findByPk(job.device_id, { attributes: ['trigger_kind'] }) : null;
    const limit = STALE_MS[dev && dev.trigger_kind === 'launcher' ? 'launcher' : 'chat'];
    if (now.getTime() - new Date(job.heartbeat_at).getTime() < limit) continue;
    const to = job.attempt >= MAX_ATTEMPT ? 'failed' : 'waiting_device';
    try {
      const next = await jobState.transition(job, to, { reason: 'heartbeat_lost' });
      await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'system', actor: 'system', meta: { reason: to === 'failed' ? 'heartbeat_lost_final' : 'heartbeat_lost' } });
      const io = global.__planqIo;
      if (io) io.to(`user:${next.run_as_user_id}`).emit('cue_agent:job_changed', { id: Number(next.id), business_id: next.business_id });
      if (to === 'failed') { failed += 1; await require('./notifyPerson').notifyPerson(next, 'failed'); } else released += 1;
    } catch (e) {
      if (!(e instanceof jobState.JobStateError)) console.warn('[cueAgent sweep]', e.message);
    }
  }
  return { checked: jobs.length, released, failed };
}

module.exports = { run, STALE_MS, MAX_ATTEMPT };
