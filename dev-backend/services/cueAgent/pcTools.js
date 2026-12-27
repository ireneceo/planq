// Cue 에이전트 — PC 쪽(Cue 전용 연결) 도구의 몸통 (docs/cue-agent/CUE_AGENT_DESIGN.md §3-4 표)
//
//   registry.js 의 cue_* 도구가 이 함수들을 부른다. 실행은 execute.runTool 하나를 지난다(scope·멱등·감사).
//   ★ 일감은 run_as_user_id === 연결한 사람(p.userId) 인 것만 보인다. 남의 id 는 «없음» 과 같은 NOT_FOUND.
//   ★ 일감 상태는 jobState.transition 한 곳만 바꾼다. 이벤트(글)는 events.append 한 곳.
//   ★ 잡기 열쇠(claim_token)는 PC 에 평문 한 번만 준다 — 저장은 해시만. 이후 호출은 열쇠 + 이 기기 = 그 일감.
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const { err } = require('../agent/errors');
const flag = require('../cueAgentFlag');
const jobState = require('./jobState');
const events = require('./events');
const templates = require('./templates');
const runner = require('./runner');
const refFence = require('./refFence');
const cfg = require('../../config/cueAgentRun');
const steps = require('./jobSteps');   // 진행·질문·제출·거절·시작의 몸통 — 서버 실행(serverRunner)과 같은 함수

const CueAgentJob = () => require('../../models/CueAgentJob');
const CueAgentDevice = () => require('../../models/CueAgentDevice');
const CueAgentApproval = () => require('../../models/CueAgentApproval');
const CueAgentJobEvent = () => require('../../models/CueAgentJobEvent');

const APPROVAL_PENDING_MAX = 5;   // 일감 하나에 결정 안 된 승인 요청 상한

const { signal } = steps;
const channelOf = (p) => ({ kind: 'agent', provider: p.provider, grant_id: p.grantId, client_id: p.clientId });

function stateErr(e) {
  if (e instanceof jobState.JobStateError) {
    if (e.code === 'job_active_exists') return err('CONFLICT', 'device_busy', { hint: 'This PC already holds a job. Finish, decline or report it first.' });
    return err('CONFLICT', e.code);
  }
  return e;
}

async function myDevice(p, { required = true } = {}) {
  const d = await runner.deviceOf(p);
  if (!d && required) throw err('PERMISSION_DENIED', 'cue_device_not_registered', { hint: 'Call cue_register_device first.' });
  return d;
}

async function myJob(p, jobId) {
  const job = await CueAgentJob().findOne({ where: { id: jobId, business_id: p.businessId, run_as_user_id: p.userId, exec_place: 'pc' } });
  if (!job) throw err('NOT_FOUND', 'job_not_found');
  return job;
}

/** 잡은 일감 확인 — 이 기기 + 열쇠. 멈춘 일감이면 409 job_stopped. claimed 면 첫 보고로 running. */
async function heldBy(p, jobId, claimToken) {
  const job = await myJob(p, jobId);
  if (job.status === 'stopped') throw err('CONFLICT', 'job_stopped', { stop_reason: job.stop_reason });
  const device = await myDevice(p);
  const ok = job.active_device_id && Number(job.active_device_id) === Number(device.id)
    && ['claimed', 'running'].includes(job.status)
    && job.claim_token_hash && job.claim_token_hash === jobState.hashClaimToken(claimToken);
  if (!ok) throw err('CONFLICT', 'claim_invalid', { status: job.status, hint: 'This PC does not hold this job (or the claim expired). List jobs and claim again.' });
  await runner.recheckTaskAccess(job).catch((e) => { throw e instanceof runner.RunnerDenied ? err('PERMISSION_DENIED', e.code) : e; });
  let cur = job;
  if (cur.status === 'claimed') cur = await jobState.transition(cur, 'running', {}).catch((e) => { throw stateErr(e); });
  runner.touchHeartbeat(cur.id);
  return { job: cur, device };
}

function jobView(j) {
  return {
    job_id: Number(j.id), task_id: j.task_id, status: j.status, trigger_type: j.trigger_type,
    attempt: j.attempt, created_at: j.createdAt, stop_reason: j.stop_reason || null,
  };
}

// ── cue_register_device ──
async function registerDevice(p, a) {
  const D = CueAgentDevice();
  // 트리거 종류는 서버가 정한다 — 이 사람·이 워크스페이스의 확인된 연결 프로그램 머리가 왔을 때만 launcher(5단계 §2-4)
  const bound = await require('./launchers').bindDevice({ publicId: p.launcherPublicId, userId: p.userId, businessId: p.businessId });
  if (bound.mismatch) throw err('PERMISSION_DENIED', 'cue_launcher_workspace_mismatch', { hint: 'This PC program is paired with a different PlanQ workspace than this connection. Pair again or reconnect.' });
  const fields = {
    label: a.label ? String(a.label).slice(0, 80) : null, platform: a.platform || 'other',
    trigger_kind: bound.kind === 'launcher' ? 'launcher' : 'chat', ai_mode: 'cloud',   // 1차는 클라우드만(Q-A)
    connection_type: a.connection_type || null, app_version: a.app_version ? String(a.app_version).slice(0, 40) : null,
    last_seen_at: new Date(),
  };
  const cur = await D.findOne({ where: { grant_id: p.grantId } });
  if (cur && cur.revoked_at) throw err('PERMISSION_DENIED', 'cue_device_revoked', { hint: 'This PC was disconnected in PlanQ. Connect again.' });
  let d;
  if (cur) { await cur.update(fields); d = cur; } else {
    try { d = await D.create({ business_id: p.businessId, user_id: p.userId, grant_id: p.grantId, ...fields }); }
    catch (e) { if (e.name !== 'SequelizeUniqueConstraintError') throw e; d = await D.findOne({ where: { grant_id: p.grantId } }); }
  }
  if (bound.launcher && Number(bound.launcher.device_id) !== Number(d.id)) await bound.launcher.update({ device_id: d.id });
  return { device: { device_id: Number(d.id), label: d.label, platform: d.platform, trigger_kind: d.trigger_kind, ai_mode: d.ai_mode } };
}

// ── cue_heartbeat ── 생존 신호 + 멈춤 여부
async function heartbeat(p, a) {
  const device = await myDevice(p);
  device.update({ last_seen_at: new Date() }).catch(() => {});
  if (!a.job_id) {
    const held = await runner.heldJob(device);
    return { held_job_id: held ? Number(held.id) : null, stop: false };
  }
  const job = await myJob(p, a.job_id);
  if (job.status === 'stopped') return { job_id: Number(job.id), stop: true, stop_reason: job.stop_reason };
  if (Number(job.active_device_id) === Number(device.id)) runner.touchHeartbeat(job.id);
  return { job_id: Number(job.id), status: job.status, stop: false };
}

// ── cue_list_jobs ── 내 대기열
async function listJobs(p) {
  const device = await myDevice(p, { required: false });
  const rows = await CueAgentJob().findAll({
    where: { business_id: p.businessId, run_as_user_id: p.userId, exec_place: 'pc', status: { [Op.in]: ['queued', 'waiting_device', 'claimed', 'running'] } },
    order: [['id', 'ASC']], limit: 50,
  });
  return {
    jobs: rows.map((j) => ({ ...jobView(j), held_by_this_pc: !!(device && Number(j.active_device_id) === Number(device.id)) })),
    device_registered: !!device,
  };
}

// 참고 자료 — ref 만 저장돼 있다. 지금 이 연결 권한으로 다시 읽는다(지워졌거나 권한이 없으면 한 줄 상태만).
async function readReferences(p, job, lang) {
  const items = [];
  for (const r of Array.isArray(job.reference_refs) ? job.reference_refs : []) {
    if (r.source === 'task') {
      try {
        const t = await require('../agent/tools/tasks').getTask(p, { task_id: Number(r.ref_id) });
        const tk = t.task || t;
        const parts = [`# ${tk.title || ''}`];
        if (tk.description) parts.push(`## description\n${tk.description}`);
        if (tk.body) parts.push(`## body\n${tk.body}`);
        items.push({ source: 'task', ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: parts.join('\n\n') });
      } catch (e) {
        items.push({ source: 'task', ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: null, unavailable: e.code === 'NOT_FOUND' ? 'deleted' : 'not_readable' });
      }
    } else if (r.source === 'mail_message') {
      // 핸들러 직접 호출은 runTool 의 scope 검사를 건너뛴다 — 여기서 본다(Fable B3-a). 메일함·스위치·메뉴는 핸들러(mailGate)가 본다.
      if (!(p.scopes || []).includes('mail:read')) { items.push({ source: r.source, ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: null, unavailable: 'no_mail_read_permission' }); continue; }
      try {
        const out = await require('../agent/tools/mail').getMailMessage(p, { message_id: Number(r.ref_id) });
        const m = out.message || {};
        const from = m.from ? (m.from.email || m.from.name || '') : '';
        const head = [m.subject ? `Subject: ${m.subject}` : null, from ? `From: ${from}` : null].filter(Boolean).join('\n');
        items.push({ source: r.source, ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: `${head}${head ? '\n\n' : ''}${m.body_text || ''}` });
      } catch (e) {
        items.push({ source: r.source, ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: null, unavailable: e.code === 'NOT_FOUND' ? 'deleted' : 'not_readable' });
      }
    } else if (r.source === 'chat_message') {
      // 채팅은 포인터만 — PC 가 get_chat_messages 로 읽는다(한 메시지 읽기 표면을 새로 만들지 않는다)
      if (!(p.scopes || []).includes('chat:read')) { items.push({ source: r.source, ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: null, unavailable: 'no_chat_read_permission' }); continue; }
      items.push({ source: r.source, ref_id: Number(r.ref_id), author_kind: r.author_kind || null, text: null, unavailable: 'read_with_get_chat_messages', room_id: Number(r.conversation_id) || null });
    } else {
      items.push({ source: r.source, ref_id: r.ref_id ?? null, author_kind: r.author_kind || null, text: null, unavailable: 'not_supported_yet' });
    }
  }
  return refFence.wrapMaterial(items, lang);
}

async function historyOf(job) {
  const rows = await CueAgentJobEvent().findAll({
    where: { job_id: job.id, kind: { [Op.in]: ['instruction', 'question', 'answer', 'approval_requested', 'approval_decided', 'resumed', 'stopped', 'declined'] } },
    order: [['id', 'ASC']], limit: 200,
  });
  return rows.map((e) => ({ kind: e.kind, actor: e.actor, text: e.text, meta: e.meta, at: e.createdAt }));
}

function permissionsSummary(p) {
  const sc = p.scopes || [];
  return [
    sc.includes('mail:read') ? 'Mail: read + save reply drafts. Sending needs the person\'s approval.' : 'Mail: not allowed on this connection.',
    'Internal notes on tasks, memos and drafts: allowed. Anything that leaves PlanQ or changes someone else\'s work (send, post, assign, complete, client-visible notes, events…) needs the person\'s approval first — use cue_request_approval.',
    'Uploading files is not allowed. Images are refused.',
  ].join(' ');
}

// ── cue_claim_job ── 원자적 잡기 → 열쇠 + 지시 + 이력 + 참고 자료
async function claimJob(p, a) {
  const device = await myDevice(p);
  if (device.revoked_at) throw err('PERMISSION_DENIED', 'cue_device_revoked');
  let job;
  if (a.job_id) job = await myJob(p, a.job_id);
  else {
    job = await CueAgentJob().findOne({
      where: { business_id: p.businessId, run_as_user_id: p.userId, exec_place: 'pc', status: { [Op.in]: ['queued', 'waiting_device'] } },
      order: [['id', 'ASC']],
    });
    if (!job) return { claimed: false, reason: 'queue_empty' };
  }
  if (!['queued', 'waiting_device'].includes(job.status)) throw err('CONFLICT', 'job_not_claimable', { status: job.status });
  // 일감의 업무를 지금도 볼 수 있어야 잡는다
  await runner.recheckTaskAccess(job).catch((e) => { throw e instanceof runner.RunnerDenied ? err('PERMISSION_DENIED', e.code) : e; });
  const token = crypto.randomBytes(24).toString('base64url');
  let claimed;
  try { claimed = await jobState.transition(job, 'claimed', { deviceId: device.id, claimToken: token }); }
  catch (e) { throw stateErr(e); }
  await steps.startWork(claimed, channelOf(p));
  const lang = await langOf(p.userId);
  const instruction = claimed.instruction || templates.text(claimed.instruction_template, lang);
  signal(claimed);
  const material = await readReferences(p, claimed, lang);
  const patch = {};
  // 바깥에서 온 글이 섞였을 수 있다 — 승인 화면이 알린다. PC 프로그램은 폴더 파일(받은 첨부 등)을 읽는데 서버는 그 내용을 모르므로 처음부터 켠다
  if (p.launcherPublicId || refsExternal(claimed)) patch.tainted = true;
  // 실행 조건(모델·상한·도구 이름)은 서버가 정한다 — 연결 프로그램이 부른 잡기에만(대화로 붙은 연결은 자기 AI 로 돈다)
  let engine = null;
  if (p.launcherPublicId) {
    const tier = claimed.model_tier || cfg.pickTier(claimed, material.items.reduce((n, i) => n + (i.text ? i.text.length : 0), 0));
    if (!claimed.model_tier) patch.model_tier = tier;
    const m = cfg.MODELS[tier]; const l = cfg.LIMITS[tier];
    const left = cfg.LIMITS.jobTurns - (Number(claimed.turns_used) || 0);
    engine = { model: m.id, effort: m.effort, turns: Math.max(1, Math.min(l.turns, left)), max_tokens: l.maxTokens, input_tokens: l.inputTokens, tools: require('./serverTools').TOOLSET, lang };
  }
  if (Object.keys(patch).length) await claimed.update(patch);
  return {
    claimed: true,
    ...(engine ? { engine } : {}),
    job: jobView(claimed),
    claim_token: token,
    instruction,
    history: await historyOf(claimed),
    reference_material: material,
    permissions_summary: permissionsSummary(p),
    how_to: 'Work only on "instruction". Report progress with cue_report_progress, ask the person with cue_ask_user, ask approval with cue_request_approval before anything that needs it, finish with cue_submit_result, or cue_decline_job with at least one alternative. If a reply says stop, stop at once.',
  };
}

const refsExternal = (job) => (Array.isArray(job.reference_refs) ? job.reference_refs : []).some((r) => r.author_kind === 'client' || r.source === 'mail_message');

async function langOf(userId) {
  const { User } = require('../../models');
  const u = await User.findByPk(userId, { attributes: ['language'] });
  return u && u.language === 'en' ? 'en' : 'ko';
}

// ── cue_report_progress ──
async function reportProgress(p, a) {
  const { job } = await heldBy(p, a.job_id, a.claim_token);
  await steps.progress(job, a.text);
  return { ok_job: Number(job.id), stop: false };
}

// ── cue_ask_user ── → waiting_user (기기를 놓는다 — PC 세션이 끝나도 된다)
async function askUser(p, a) {
  const { job } = await heldBy(p, a.job_id, a.claim_token);
  const next = await steps.ask(job, a).catch((e) => { throw stateErr(e); });
  return { job: jobView(next), note: 'The question was sent to the person. This PC no longer holds the job — when they answer it returns to the queue; claim it again then.' };
}

// ── cue_request_approval ── 도구 + 인자 → 지문 · 미리보기 가능 확인 → waiting_approval
async function requestApproval(p, a) {
  const { job } = await heldBy(p, a.job_id, a.claim_token);
  const { byName } = require('../agent/registry');
  const tool = byName.get(a.tool);
  if (!tool || !tool.write || tool.cueOnly || tool.appOnly) throw err('VALIDATION_ERROR', 'approval_tool_unknown', { tool: a.tool });
  if (runner.UPLOAD_TOOLS.has(tool.name)) throw err('PERMISSION_DENIED', 'cue_upload_blocked');
  const { z } = require('zod');
  const parsed = z.object(tool.input).strict().safeParse(a.arguments || {});
  if (!parsed.success) throw err('VALIDATION_ERROR', 'invalid_arguments', { fields: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  const args = runner.normalizedArgs(tool.name, parsed.data);
  if (runner.isCueFree(tool, args)) throw err('VALIDATION_ERROR', 'approval_not_needed', { hint: 'This call does not need approval. Call the tool directly.' });
  if (runner.binaryish(args)) throw err('VALIDATION_ERROR', 'cue_binary_rejected');
  // 승인 뒤 초안이 하나 더 생기면 «어느 것» 인지 갈리므로 번호를 꼭 받는다(PC 는 승인받은 인자 그대로 다시 부른다)
  if (tool.name === 'send_mail_draft' && !args.draft_id) throw err('VALIDATION_ERROR', 'draft_id_required', { hint: 'Pass the draft_id returned by create_mail_draft.' });
  // 미리보기가 되는지 먼저 — 거절될 요청으로 사람을 부르지 않는다(실행과 같은 판정)
  if (typeof tool.preview === 'function') await tool.preview(p, args);
  // 미리보기 없는 도구는 대상을 이름으로 풀 수 있어야 사람을 부른다(카드가 잠길 요청이면 지금 거절 · 4단계 B6)
  const at = require('./approvalTarget');
  if (at.NO_PREVIEW_TOOLS.has(tool.name) && (await at.resolve(p, args)).unresolved) throw err('VALIDATION_ERROR', 'approval_target_unresolved', { hint: 'An id in the arguments is not visible to this person. Check the ids.' });
  const pending = await CueAgentApproval().count({ where: { job_id: job.id, decision: null } });
  if (pending >= APPROVAL_PENDING_MAX) throw err('CONFLICT', 'too_many_pending_approvals');
  const fp = await runner.fingerprintOf(p, tool.name, args);
  const row = await CueAgentApproval().create({
    job_id: job.id, business_id: job.business_id, tool: tool.name,
    target_ref: { args }, fingerprint: fp, requested_at: new Date(),
  });
  let next;
  try { next = await jobState.transition(job, 'waiting_approval', {}); } catch (e) { throw stateErr(e); }
  await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'approval_requested', actor: 'cue', text: a.reason || null, meta: { approval_id: Number(row.id) } });
  signal(next);
  await require('./notifyPerson').notifyPerson(next, 'approval');
  return {
    approval_id: Number(row.id), job: jobView(next),
    note: 'Sent to the person for approval. This PC no longer holds the job. When they approve, the job returns to the queue: claim it, then call the same tool with exactly the same arguments (once).',
  };
}

// ── cue_check_approval ──
async function checkApproval(p, a) {
  const row = await CueAgentApproval().findOne({ where: { id: a.approval_id, business_id: p.businessId } });
  const job = row ? await CueAgentJob().findOne({ where: { id: row.job_id, run_as_user_id: p.userId, exec_place: 'pc' } }) : null;
  if (!row || !job) throw err('NOT_FOUND', 'approval_not_found');
  return {
    approval_id: Number(row.id), job_id: Number(row.job_id), tool: row.tool,
    decision: row.decision || 'pending', note: row.decision_note || null, consumed: !!row.consumed_at,
  };
}

// ── cue_submit_result ── → review · 결과는 업무 메모(내부)로도 남긴다(담당자 본문에는 쓰지 않는다 — Q-6 ②)
async function submitResult(p, a) {
  const { job } = await heldBy(p, a.job_id, a.claim_token);
  const next = await steps.submit(job, a, channelOf(p)).catch((e) => { throw stateErr(e); });
  return { job: jobView(next) };
}

// ── cue_decline_job ── 이유 + 대안 1개 이상
async function declineJob(p, a) {
  const { job } = await heldBy(p, a.job_id, a.claim_token);
  const next = await steps.decline(job, a).catch((e) => { throw stateErr(e); });
  return { job: jobView(next) };
}

// ── cue_check_stop ──
async function checkStop(p, a) {
  const job = await myJob(p, a.job_id);
  return { job_id: Number(job.id), stop: job.status === 'stopped', status: job.status, stop_reason: job.stop_reason || null };
}

module.exports = {
  registerDevice, heartbeat, listJobs, claimJob, reportProgress, askUser, requestApproval, checkApproval,
  submitResult, declineJob, checkStop, readReferences, refsExternal, flagOn: (p) => flag.isOn(p.businessId),
};
