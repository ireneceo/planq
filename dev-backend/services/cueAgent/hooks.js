// Cue 에이전트 — 기존 길에 넣는 훅 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-3 · §4-1 S5·S6·S15)
//
//   ★ OFF 불변: 모든 함수가 첫 줄에서 env 를 보고, 꺼져 있으면 DB 조회 없이 끝난다.
//   ★ ON 에서 실패해도 기존 동작(담당자 변경·업무 삭제)을 막지 않는다 — 로그만 남긴다.
//     예외: 서버 Cue 실행기용 shouldSkipServerCue 는 조회가 실패하면 «건너뜀»(true) 으로 닫는다
//     (두 실행자가 겹치는 것보다 한 번 안 도는 쪽이 안전 — 켜진 워크스페이스에서만 해당).
'use strict';
const flag = require('../cueAgentFlag');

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

module.exports = { onAssigneeChanged, onTaskDeleting, onTasksDeleting, shouldSkipServerCue };
