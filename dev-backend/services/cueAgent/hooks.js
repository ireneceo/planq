// Cue 에이전트 — 기존 길에 넣는 훅 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-3 · §4-1 S5·S6·S15)
//
//   ★ OFF 불변: 모든 함수가 첫 줄에서 env 를 보고, 꺼져 있으면 DB 조회 없이 끝난다.
//   ★ ON 에서 실패해도 기존 동작(담당자 변경·업무 삭제)을 막지 않는다 — 로그만 남긴다.
//     예외: 서버 Cue 실행기용 shouldSkipServerCue 는 조회가 실패하면 «건너뜀»(true) 으로 닫는다
//     (두 실행자가 겹치는 것보다 한 번 안 도는 쪽이 안전 — 켜진 워크스페이스에서만 해당).
'use strict';
const flag = require('../cueAgentFlag');

// 훅이 일감을 멈춘 것도 감사에 남긴다(사람이 누른 멈춤과 같은 행동 이름 · 1단계 남은 숙제)
function auditHookStop(job, reason, byUserId) {
  require('../auditService').logAudit(null, {
    userId: byUserId || null, businessId: job.business_id, action: 'agent.cue_job_stop',
    targetType: 'cue_agent_job', targetId: job.id, newValue: { reason, by: 'hook' },
  });
}

// 사람·워크스페이스 단위로 멈춤 + 그 PC 연결(기기) 끊기 — 멤버 내보내기·워크스페이스 삭제·탈퇴
//   keepReview: 이미 끝나 «결과 확인» 만 남은 일감은 두고 간다(멤버 끄기 — 만든 결과를 숨기지 않는다)
async function stopAndRevokeWhere(where, reason, byUserId, { keepReview = false } = {}) {
  const { Op } = require('sequelize');
  const CueAgentJob = require('../../models/CueAgentJob');
  const CueAgentDevice = require('../../models/CueAgentDevice');
  const jobState = require('./jobState');
  const events = require('./events');
  const jobs = await CueAgentJob.findAll({ where: { ...where, status: { [Op.in]: keepReview ? jobState.ACTIVE.filter((s) => s !== 'review') : jobState.ACTIVE } } });
  let n = 0;
  for (const job of jobs) {
    try {
      await jobState.transition(job, 'stopped', { reason, byUserId });
      await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'system', meta: { reason } });
      auditHookStop(job, reason, byUserId);
      n += 1;
    } catch (e) { if (e.code !== 'job_state_conflict') throw e; }
  }
  const devWhere = { revoked_at: null };
  if (where.business_id) devWhere.business_id = where.business_id;
  if (where.run_as_user_id) devWhere.user_id = where.run_as_user_id;
  await CueAgentDevice.update({ revoked_at: new Date() }, { where: devWhere });
  // PC 연결 프로그램 짝도 끊는다(5단계) — 남으면 내보낸 사람의 PC 가 계속 신호를 기다린다
  await require('./launchers').revoke({ businessId: where.business_id, userId: where.run_as_user_id, reason });
  return n;
}

async function stopActiveForTasks(taskIds, reason, byUserId) {
  const { Op } = require('sequelize');
  const CueAgentJob = require('../../models/CueAgentJob');
  const jobState = require('./jobState');
  const events = require('./events');
  const ids = [...new Set((taskIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return 0;
  const jobs = await CueAgentJob.findAll({ where: { active_task_id: { [Op.in]: ids }, status: { [Op.in]: jobState.ACTIVE } } });
  let n = 0;
  for (const job of jobs) {
    if (!flag.isOn(job.business_id)) continue;
    try {
      await jobState.transition(job, 'stopped', { reason, byUserId });
      await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'system', meta: { reason } });
      auditHookStop(job, reason, byUserId);
      n += 1;
    } catch (e) {
      if (e.code !== 'job_state_conflict') throw e;   // 이미 다른 요청이 바꿈
    }
  }
  return n;
}

// 담당자가 바뀐 업무들 — task_actions.afterAssigneeChange(재배정) · handoverNamedRoles(인수인계) 두 곳이 부른다
async function onAssigneeChanged(taskIds, byUserId) {
  if (!flag.envOn()) return 0;
  try { return await stopActiveForTasks(taskIds, 'assignee_changed', byUserId); }
  catch (e) { console.warn('[cueAgent hook assignee]', e.message); return 0; }
}

// 업무 실삭제 직전 — FK 는 SET NULL 이라 지운 뒤에는 활성 일감을 찾을 수 없다
async function onTaskDeleting(taskId, byUserId) {
  if (!flag.envOn()) return 0;
  try { return await stopActiveForTasks([taskId], 'task_deleted', byUserId); }
  catch (e) { console.warn('[cueAgent hook task delete]', e.message); return 0; }
}

// 서버 Cue(OpenAI) 실행기 첫머리 — 이 업무에 활성 일감이 있으면 건너뛴다
async function shouldSkipServerCue(taskId, businessId) {
  if (!flag.envOn()) return false;
  if (!flag.isOn(businessId)) return false;   // 허용 목록 밖 워크스페이스는 조회도 하지 않는다(Fable 1단계 검증 ③)
  try {
    const job = await require('./jobState').activeForTask(taskId);
    return !!(job && flag.isOn(job.business_id));
  } catch (e) {
    console.warn('[cueAgent hook server cue]', e.message);
    return true;
  }
}

// 여러 업무를 한꺼번에 지우기 직전 — taskSeriesRecurrence(반복 규칙 변경으로 이후 회차 삭제)
async function onTasksDeleting(taskIds, byUserId) {
  if (!flag.envOn()) return 0;
  try { return await stopActiveForTasks(taskIds, 'task_deleted', byUserId); }
  catch (e) { console.warn('[cueAgent hook tasks delete]', e.message); return 0; }
}

// 멤버 내보내기 — 그 사람이 그 워크스페이스에 맡긴 일감 멈춤 + 그 PC 연결 끊기(연결 자체도 canConnect 로 닫힌다)
async function onMemberRemoved(businessId, userId, byUserId) {
  if (!flag.envOn()) return 0;
  if (!flag.isOn(businessId)) return 0;
  try {
    // 다시 초대돼도 저절로 켜져 있지 않게 — 관리자가 새로 켠다(6단계)
    await require('./agentAccess').disableMember(businessId, userId, { byUserId });
    const n = await stopAndRevokeWhere({ business_id: businessId, run_as_user_id: userId }, 'member_removed', byUserId);
    if (n) await require('./agentNotify').memberStopped(businessId, userId, n);
    return n;
  }
  catch (e) { console.warn('[cueAgent hook member removed]', e.message); return 0; }
}

// 워크스페이스 삭제(대표 삭제·탈퇴 동반) — 그 워크스페이스의 일감 전부 멈춤 + 기기 끊기
async function onWorkspaceDeleted(businessId, byUserId) {
  if (!flag.envOn()) return 0;
  if (!flag.isOn(businessId)) return 0;
  try { return await stopAndRevokeWhere({ business_id: businessId }, 'workspace_deleted', byUserId); }
  catch (e) { console.warn('[cueAgent hook workspace deleted]', e.message); return 0; }
}

// 계정 탈퇴 — 켜진 워크스페이스들에서 그 사람 일감 멈춤 + 기기 끊기
async function onUserWithdrawn(userId) {
  if (!flag.envOn()) return 0;
  const { Op } = require('sequelize');
  const ids = [...flag.workspaceIds()];
  if (!ids.length) return 0;
  try { return await stopAndRevokeWhere({ business_id: { [Op.in]: ids }, run_as_user_id: userId }, 'account_deleted', userId); }
  catch (e) { console.warn('[cueAgent hook withdrawn]', e.message); return 0; }
}

// 연결(grant)이 끊기면 그 연결로 등록한 기기도 회수한다 — 남아 있으면 승인 카드가 «끊긴 연결» 로 미리보기를 그리려 든다(Fable 2단계 비차단).
//   잡고 있던 일감은 멈추지 않고 «PC 기다림» 으로 — 같은 사람이 다시 연결하면 이어서 잡는다(사람이 맡긴 일은 그대로).
async function onGrantRevoked(grantId) {
  if (!flag.envOn()) return 0;
  const { Op } = require('sequelize');
  const CueAgentJob = require('../../models/CueAgentJob');
  const CueAgentDevice = require('../../models/CueAgentDevice');
  const jobState = require('./jobState');
  const devs = await CueAgentDevice.findAll({ where: { grant_id: grantId, revoked_at: null } });
  if (!devs.length) return 0;
  const ids = devs.map((d) => d.id);
  const held = await CueAgentJob.findAll({ where: { active_device_id: { [Op.in]: ids }, status: { [Op.in]: ['claimed', 'running'] } } });
  for (const job of held) {
    try { await jobState.transition(job, 'waiting_device', { reason: 'connection_revoked' }); } catch (e) { if (e.code !== 'job_state_conflict') throw e; }
  }
  await CueAgentDevice.update({ revoked_at: new Date() }, { where: { id: ids, revoked_at: null } });
  // 그 기기에 묶였던 연결 프로그램은 짝은 그대로 두고 묶음만 푼다 — 다시 연결하면 다음 기기 등록이 새로 묶는다
  await require('../../models/CueAgentLauncher').update({ device_id: null }, { where: { device_id: { [Op.in]: ids } } });
  return ids.length;
}

module.exports = { stopAndRevokeWhere, onGrantRevoked, onAssigneeChanged, onTaskDeleting, onTasksDeleting, shouldSkipServerCue, onMemberRemoved, onWorkspaceDeleted, onUserWithdrawn };
