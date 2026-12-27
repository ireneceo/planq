// Cue 에이전트 서버 실행 — 승인 (docs/cue-agent/STAGE6_DESIGN.md §2-8·§2-10)
//   ① hold  = 모델이 승인 도구를 부르면 실행하지 않고 «실제로 나갈 것» 전문·인자·지문을 저장하고 사람을 부른다.
//   ② execute = 사람이 승인하면 **모델 없이** 서버가 저장된 인자로 runTool 을 한 번 부른다(기존 승인 소비 UPDATE 를 그대로 지남).
//      실행하는 동안 일감은 waiting_approval 그대로다 — 다른 실행이 끼어들 틈이 없고, 승인 1건은 원자 UPDATE 로 한 번만 소비된다.
'use strict';
const CueAgentApproval = require('../../models/CueAgentApproval');
const cfg = require('../../config/cueAgentRun');
const jobState = require('./jobState');
const events = require('./events');
const runner = require('./runner');
const steps = require('./jobSteps');
const serverTools = require('./serverTools');
const { err, envelope } = require('../agent/errors');

const SKIP = new Set(['warning', 'hint', 'draft_version', 'draft_id', 'draft_made_by', 'url', 'note']);
const label = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
function lines(obj, skip = SKIP) {
  return Object.entries(obj || {}).filter(([k, v]) => !skip.has(k) && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map(label).join(', ') : label(v)}`).join('\n');
}
/** «실제로 나갈 것» 전문 — 도구의 미리보기 + 미리보기가 자르거나 빼는 글은 인자 원문으로 */
function fullText(preview, args, targets) {
  return [
    targets && targets.length ? targets.map((t) => `${t.kind}: ${t.title}`).join('\n') : null,
    preview ? lines(preview) : null,
    lines(args, new Set()),
  ].filter(Boolean).join('\n\n');
}

/** 반환 { held:true, job } | { held:false, error } | { held:false, over:true } */
async function hold({ job, p, tool, args, text }) {
  const { z } = require('zod');
  const parsed = z.object(tool.input).strict().safeParse(args || {});
  if (!parsed.success) return { held: false, error: envelope(err('VALIDATION_ERROR', 'invalid_input', { fields: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) })) };
  const norm = runner.normalizedArgs(tool.name, parsed.data);
  if (await CueAgentApproval.count({ where: { job_id: job.id } }) >= cfg.LIMITS.approvals) return { held: false, over: true };
  let preview = null; let targets = null; let fp;
  try {
    if (runner.binaryish(norm)) throw err('VALIDATION_ERROR', 'cue_binary_rejected');
    if (runner.remoteImage(norm)) throw err('VALIDATION_ERROR', 'cue_remote_image_rejected', { hint: 'Images from web addresses are not allowed. Write text only.' });
    // 거절될 요청으로 사람을 부르지 않는다 — 실행과 같은 판정으로 먼저 그려 본다
    if (typeof tool.preview === 'function') preview = await tool.preview(p, norm);
    // 새 메일 초안 번호를 안 주고 불렀으면 미리본 그 초안으로 못박는다 — 승인 뒤 초안이 하나 더 생겨도 승인한 것만 나간다
    if (tool.name === 'send_mail_draft' && !norm.draft_id && preview) norm.draft_id = preview.draft_id;
    const at = require('./approvalTarget');
    if (at.NO_PREVIEW_TOOLS.has(tool.name)) {
      const r = await at.resolve(p, norm);
      if (r.unresolved) throw err('VALIDATION_ERROR', 'approval_target_unresolved', { hint: 'An id in the arguments is not visible to this member.' });
      targets = r.items;
    }
    fp = await runner.fingerprintOf(p, tool.name, norm);
  } catch (e) {
    if (e.name !== 'AgentError' && !e.extra) console.warn('[cueAgent hold]', tool.name, e.message);
    return { held: false, error: envelope(e) };
  }
  if (text) await steps.progress(job, text);
  const row = await CueAgentApproval.create({
    job_id: job.id, business_id: job.business_id, tool: tool.name, target_ref: null, fingerprint: fp, requested_at: new Date(),
    pending_args: norm, preview_text: fullText(preview, norm, targets),
  });
  let next;
  try { next = await jobState.transition(job, 'waiting_approval', {}); }
  catch (e) { await row.destroy(); throw e; }   // 그 사이 멈췄다 — 부를 사람도 할 일도 없다
  await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'approval_requested', actor: 'cue', meta: { approval_id: Number(row.id) } });
  steps.signal(next);
  await require('./notifyPerson').notifyPerson(next, 'approval');
  return { held: true, job: next, approvalId: Number(row.id) };
}

/** 승인된 것을 한 번 실행. row 는 decision='approved' 로 이미 바뀐 뒤다. 반환 { ok, code } */
async function execute(job, row) {
  const p = serverTools.principalOf(job, { approvalId: Number(row.id) });
  const r = await require('../agent/execute').runTool(p, row.tool, row.pending_args || {});
  const ok = r.ok !== false;
  await CueAgentApproval.update({
    executed_at: ok ? new Date() : null, pending_args: null,
    exec_result: ok ? { ok: true, made: serverTools.madeOf(r) } : { ok: false, code: String((r.error && r.error.message) || 'failed').slice(0, 80) },
  }, { where: { id: row.id } });
  return { ok, code: ok ? null : (r.error && r.error.message) || 'failed' };
}

/** 결정은 됐는데 서버가 죽어 이어지지 못한 일감 — 3분 뒤 대기로 돌린다(실행 여부는 넘김 기록이 사실대로 적는다). 다시 실행하지는 않는다. */
async function recover(now = new Date()) {
  const { sequelize } = require('../../config/database');
  const flag = require('../cueAgentFlag');
  const ids = [...flag.workspaceIds()];
  if (!ids.length) return 0;
  const [rows] = await sequelize.query(
    `SELECT j.id FROM cue_agent_jobs j WHERE j.exec_place = 'server' AND j.status = 'waiting_approval' AND j.business_id IN (?)
       AND NOT EXISTS (SELECT 1 FROM cue_agent_approvals a WHERE a.job_id = j.id AND (a.decision IS NULL OR a.decided_at > ?))`,
    { replacements: [ids, new Date(now.getTime() - 3 * 60 * 1000)] });
  let n = 0;
  for (const { id } of rows) {
    await CueAgentApproval.update({ pending_args: null }, { where: { job_id: id } });
    const job = await require('../../models/CueAgentJob').findByPk(id);
    try { await jobState.transition(job, 'queued', {}); n += 1; } catch (e) { if (!(e instanceof jobState.JobStateError)) throw e; }
  }
  return n;
}

module.exports = { hold, execute, recover, fullText };
