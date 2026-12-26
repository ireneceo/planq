// Cue 에이전트 — 일감 한 걸음의 몸통(진행 글·질문·제출·거절·시작) (docs/cue-agent/STAGE6_DESIGN.md §2-4)
//   PC 길(pcTools)과 서버 길(serverRunner)이 **같은 함수**를 부른다. «누가 이 일감을 쥐었나» 는 부르는 쪽이 먼저 확인한다.
//   상태는 jobState.transition 한 곳만 바꾼다.
'use strict';
const jobState = require('./jobState');
const events = require('./events');

function signal(job) {
  const io = global.__planqIo;
  if (io) io.to(`user:${job.run_as_user_id}`).emit('cue_agent:job_changed', { id: Number(job.id), business_id: job.business_id });
}
const ev = (job, kind, actor, text = null, meta = null) => events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind, actor, text, meta });
const taskOf = (job) => (job.task_id ? require('../../models').Task.findOne({ where: { id: job.task_id, business_id: job.business_id } }) : null);
const actorOf = (job, channel) => ({ kind: 'user', userId: job.run_as_user_id, platformRole: null, req: null, channel });

/** 업무 상태 = 진행 중(사람이 «진행» 누른 것과 같은 문 — 이미 진행·검토면 그대로) */
async function startWork(job, channel) {
  try {
    const task = await taskOf(job);
    if (task) await require('../actions/task_actions').startWork(task, actorOf(job, channel), { focus: false });
  } catch (e) { console.warn('[cueAgent startWork]', e.message); }
}

/** 업무 내부 메모 — 담당자 본문에는 쓰지 않는다(Q-6 ②) */
async function internalNote(job, channel, content) {
  try {
    const task = await taskOf(job);
    if (task) await require('../actions/task_actions').createComment(actorOf(job, channel), task, { content, visibility: 'internal' });
  } catch (e) { console.warn('[cueAgent note]', e.message); }
}

async function progress(job, text) {
  await ev(job, 'progress', 'cue', text);
  signal(job);
}

async function ask(job, { question, options }) {
  const next = await jobState.transition(job, 'waiting_user', {});
  await ev(job, 'question', 'cue', question, options && options.length ? { options } : null);
  signal(next);
  await require('./notifyPerson').notifyPerson(next, 'question');
  return next;
}

async function submit(job, { summary, result_refs, estimated_hours_saved }, channel, { notify = false } = {}) {
  const Job = require('../../models/CueAgentJob');
  const next = await jobState.transition(job, 'review', {});
  await Job.update({ result_summary: summary, result_refs: result_refs || null, estimated_hours_saved: estimated_hours_saved ?? null }, { where: { id: next.id } });
  await internalNote(next, channel, summary);
  await ev(next, 'system', 'cue', summary, { reason: 'result_submitted' });
  signal(next);
  if (notify) await require('./notifyPerson').notifyPerson(next, 'review');
  return Job.findByPk(next.id);
}

async function decline(job, { reason, alternatives }) {
  const next = await jobState.transition(job, 'declined', { declineReason: reason, declineAlternatives: alternatives });
  await ev(job, 'declined', 'cue', reason, { options: alternatives });
  signal(next);
  await require('./notifyPerson').notifyPerson(next, 'declined');
  return next;
}

module.exports = { signal, startWork, internalNote, progress, ask, submit, decline };
