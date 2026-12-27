// Cue 에이전트 — «Cue 전용 연결»(내 PC 의 AI 가 일감을 처리하는 연결)의 판정·보호 한 곳
//   (docs/cue-agent/CUE_AGENT_DESIGN.md §3-1 · §3-4)
//
//   ★ 판정은 권한 하나로만: isCueRunner(p) = p.scopes 에 'cue_agent:write'. 기기 등록 여부 같은 다른 기준은 쓰지 않는다.
//   ★ 이 연결의 쓰기는 «기본 거부» —
//       ① 모든 쓰기는 이 기기가 잡은 일감 1건(active_device_id)에 묶인다. 잡은 일감이 없으면 403 cue_no_active_job.
//       ② 도구마다 cueFree 선언(CUE_POLICY)이 있다. 밖에 닿지 않는 것만 true. 선언이 없으면 레지스트리가 시작을 멈춘다.
//       ③ cueFree 가 아니면 사람 승인 1건을 «실행 전에» 원자 UPDATE 로 소비해야 통과한다(지문 = 도구 + 정규화 인자 · grant 제외).
//   ★ 업로드 길은 전부 막는다 · 쓰기 입력의 이미지·긴 base64 는 거절한다(최선 장치 — 보장은 업로드 차단 + 표에 이미지 칸 없음).
//   ★ OFF 불변: 평소 연결(이 권한 없음)은 isCueRunner 첫 줄에서 끝난다 — DB 조회 0.
'use strict';
const crypto = require('crypto');

const CUE_SCOPE = 'cue_agent:write';
const isCueRunner = (p) => !!(p && Array.isArray(p.scopes) && p.scopes.includes(CUE_SCOPE));

// ── ② 도구별 선언 — 레지스트리의 모든 쓰기 도구는 여기 한 줄이 있어야 한다(registry 시작 검사) ──
//   true  = 승인 없이(밖에 닿지 않음: 초안·나만/내부 메모·Cue 진행 도구)
//   false = 사람 승인 1회 소비 뒤에만
//   함수  = 인자로 판정(add_task_note: personal·internal 만 무승인 — shared 는 고객에게 보인다)
const CUE_POLICY = {
  create_mail_reply_draft: true,
  create_mail_draft: true,
  create_memo: true,
  add_task_note: (a) => (a.visibility || 'internal') !== 'shared',
  // 밖에 닿거나(알림·고객·발송) 남의 것을 바꾸는 것 — 전부 승인
  create_task: false, add_task_reviewers: false, add_task_watchers: false, add_client_interaction: false,
  create_client_inquiry: false, add_project_note: false, create_event: false, update_event: false,
  add_meeting_to_event: false, reschedule_events: false, post_chat_message: false, send_mail_reply: false, send_mail_draft: false,
  create_document: false, append_to_document: false, update_document: false, link_documents: false,
  move_document_to_project: false, attach_files_to_task: false, attach_files_to_document: false,
  create_folder: false, move_files_to_folder: false, create_text_file: false, create_project: false,
  create_workstream: false, create_knowledge_item: false, reschedule_task: false, complete_task: false,
  cancel_task: false, submit_review: false, assign_task: false, move_task_to_project: false,
  update_task: false, set_task_workstream: false, append_to_task: false,
  change_task_status: false,   // 남의 업무 상태를 바꾼다 → 승인(2026-12-22)
  link_tasks_in_order: false, unlink_tasks_in_order: false,   // 이어지는 업무(2026-12-19) — 남의 업무 흐름을 바꾼다 → 승인
  // 업로드 길 — 승인으로도 열지 않는다(UPLOAD_TOOLS 에서 먼저 403)
  upload_file: false, create_upload_link: false,
  // 앱 안 전용(appOnly) — 외부 연결에는 애초에 없다
  move_my_files_to_project_folder: false, remember_for_cue: false, convert_file_to_document: false,
};
const UPLOAD_TOOLS = new Set(['upload_file', 'create_upload_link']);

function isCueFree(tool, args) {
  if (tool.cueOnly) return true;   // cue_* 진행 도구
  const v = CUE_POLICY[tool.name];
  return typeof v === 'function' ? !!v(args || {}) : v === true;
}

// ── 글 속 이미지 거절(최선) — data: URI · 이미지 매직 앞머리(base64) · 400자 넘는 base64 덩어리 ──
const DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+;base64,/i;
const IMG_MAGIC_B64 = /(iVBORw0KGgo|\/9j\/[0-9A-Za-z+/]{2}|R0lGOD|UklGR|Qk[0-9A-Za-z+/]{2}AAAAA)/;
const LONG_B64 = /[A-Za-z0-9+/]{400,}={0,2}/;
function binaryish(v, depth = 0) {
  if (depth > 6 || v == null) return false;
  if (typeof v === 'string') return DATA_URI.test(v) || (v.length >= 40 && IMG_MAGIC_B64.test(v)) || LONG_B64.test(v.replace(/\s+/g, ''));
  if (Array.isArray(v)) return v.some((x) => binaryish(x, depth + 1));
  if (typeof v === 'object') return Object.values(v).some((x) => binaryish(x, depth + 1));
  return false;
}

// ── 바깥 그림 거절(서버 실행) — 글에 넣은 그림 주소로 내용이 새는 길. 우리 화면 안 주소(«/» 하나로 시작)만 둔다 ──
//   ★ 태그 안 속성을 하나씩 브라우저처럼 떼어 **전부** 본다(Fable 6-2 차단 B1 — 옛 정규식은 둘째 속성을 못 봤다).
//     저절로 불러오는 속성만 막는다: 사람이 눌러야 가는 <a href>·<area href> 는 둔다. 헷갈리면 거절한다(글로 다시 쓰면 된다).
const LOADS = new Set(['src', 'srcset', 'imagesrcset', 'poster', 'data', 'background', 'lowsrc', 'dynsrc', 'icon', 'xlink:href', 'href']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', sol: '/', bsol: '\\', excl: '!', lsqb: '[', lbrack: '[', rsqb: ']', rbrack: ']', lpar: '(', rpar: ')', tab: '\t', newline: '\n', equals: '=', period: '.', num: '#' };
const chr = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ');
const entities = (s) => s.replace(/&#x([0-9a-f]+);?/gi, (_, h) => chr(parseInt(h, 16))).replace(/&#(\d+);?/g, (_, d) => chr(Number(d))).replace(/&([a-z]+);?/gi, (m, n) => NAMED[n.toLowerCase()] || m);
function noCssComments(s) {
  let out = ''; let k = 0;
  for (;;) { const a = s.indexOf('/*', k); const z = a < 0 ? -1 : s.indexOf('*/', a + 2); if (z < 0) return out + s.slice(k); out += s.slice(k, a); k = z + 2; }
}
const cssPlain = (s) => noCssComments(s.replace(/\s+/g, ' ')).replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h) => chr(parseInt(h, 16))).replace(/\\([^\n])/g, '$1');
// 브라우저는 주소의 탭·줄바꿈을 지우고 앞 빈칸을 뗀다 — 그 뒤에 «/» 하나(다음이 / \ 아님)로 시작하거나 같은 글 안(#)이면 안쪽
const inner = (v) => { const u = entities(v).replace(/[\t\r\n]/g, '').replace(/^[\u0000-\u0020]+/, ''); return u === '' || u[0] === '#' || (u[0] === '/' && !/^\/[/\\\s]/.test(u)); };
const innerSet = (v) => entities(v).split(/[\s,]+/).every((x) => !x || /^[\d.]+[wxh]$/i.test(x) || inner(x));
/** s[i] 바로 뒤(태그 이름 다음)부터 닫는 > 까지 속성 [이름, 값] — 닫히지 않은 따옴표는 글 끝까지 값이다 */
function attrsFrom(s, i) {
  const out = []; let k = i;
  while (k < s.length) {
    while (k < s.length && /[\s/]/.test(s[k])) k += 1;
    if (k >= s.length || s[k] === '>') break;
    const n0 = k; k += 1; while (k < s.length && !/[\s/>=]/.test(s[k])) k += 1;
    const name = s.slice(n0, k).toLowerCase();
    let e = k; while (e < s.length && /\s/.test(s[e])) e += 1;
    if (s[e] !== '=') continue;
    k = e + 1; while (k < s.length && /\s/.test(s[k])) k += 1;
    const quote = s[k] === '"' || s[k] === "'" ? s[k] : null;
    if (quote) { const q1 = s.indexOf(quote, k + 1); const end = q1 < 0 ? s.length : q1; out.push([name, s.slice(k + 1, end)]); k = end + 1; }
    else { const v0 = k; while (k < s.length && !/[\s>]/.test(s[k])) k += 1; out.push([name, s.slice(v0, k)]); }
  }
  return { list: out, end: k };
}
const SCAN_MAX = 1e6;   // 안 닫힌 태그가 수만 개인 글은 끝까지 재지 않고 거절한다(서버가 멈추지 않게)
function remoteTag(s) {
  let cost = 0;
  for (const m of s.matchAll(/<([a-z][^\s/>]*)/gi)) {
    const tag = m[1].toLowerCase();
    if (tag === 'base' || tag === 'meta') return true;   // 안쪽 주소의 뜻을 통째로 바꾸거나(base) 저절로 옮겨 간다(meta refresh)
    const at = m.index + m[0].length; const { list, end } = attrsFrom(s, at);
    cost += end - at; if (cost > SCAN_MAX) return true;
    for (const [name, v] of list) {
      if (name === 'srcdoc' && v) return true;
      if (!LOADS.has(name) || ((tag === 'a' || tag === 'area') && name !== 'background')) continue;
      if (!(/srcset$/.test(name) ? innerSet(v) : inner(v))) return true;
    }
  }
  return false;
}
// ![글](주소) · ![글][번호] · ![글] + «[글]: 주소». 대괄호가 겹쳐도(![a [b]](…)) 짝을 맞춰 본다
function remoteMarkdown(s) {
  const open = []; let image = false;
  for (let k = 0; k < s.length; k += 1) {
    const c = s[k];
    if (c === '\\') k += 1;
    else if (c === '[') open.push(s[k - 1] === '!');
    else if (c === ']' && open.length && open.pop()) {
      image = true;
      let e = k + 1; while (e < s.length && /\s/.test(s[e])) e += 1;
      if (s[e] === '[') return true;
      if (s[e] === '(') { const z = s.indexOf(')', e); if (!inner(s.slice(e + 1, Math.min(z < 0 ? s.length : z, e + 300)).replace(/^[\s<]+/, ''))) return true; }
    }
  }
  return image && [...s.matchAll(/^[ >]{0,6}\[[^\]\n]*\]:[ \t]*\n?[ \t]*<?(\S*)/gm)].some((m) => !inner(m[1]));
}
function remoteCss(s) {
  const c = cssPlain(s);
  if (/@import\b/i.test(c)) return true;
  if (/image-set\(/i.test(c)) return true;
  return /url\(\s*["']?\s*(?:https?:|[/\\]{2})/i.test(c) || /\bbackground\s*=\s*["']?\s*(?:https?:|\/\/)/i.test(c);
}
function remoteImageText(s) {
  const d = entities(s);   // 이스케이프한 글을 뒤에서 다시 푸는 화면도 있다 — 원문과 푼 글을 둘 다 본다
  return [s, d].some((x) => remoteTag(x) || remoteMarkdown(x) || remoteCss(x));
}
function remoteImage(v, depth = 0) {
  if (depth > 6 || v == null) return false;
  if (typeof v === 'string') return remoteImageText(v);
  if (typeof v === 'object') return Object.values(v).some((x) => remoteImage(x, depth + 1));
  return false;
}

// ── ③ 지문 — 도구 + 정규화 인자(+ 메일은 서버가 다시 계산한 초안 버전). grant 는 넣지 않는다(다시 잡은 PC 도 같은 승인). ──
function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
const DROP_KEYS = ['idempotency_key', 'confirmation_token', 'workspace_id'];
function normalizedArgs(tool, args) {
  const out = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (DROP_KEYS.includes(k)) continue;
    if (PIN_ARG[tool] === k) continue;   // 호출 인자의 버전은 믿지 않는다(빠지면 비교를 건너뛰는 지금 동작)
    out[k] = v;
  }
  return out;
}
// 도구마다 «지금 실제로 나갈 것» 의 서버 계산 값 — 승인 뒤 바뀌면 지문이 달라져 거부된다
//   arg = 실행 인자로 넣을 값 · extra = 지문에만 더할 값.
//   메일 draft_version 은 초안 «시각(초)» 을 보므로 같은 초 안에 본문만 바뀌면 같다 → 본문·제목 해시를 지문에 더한다(Fable 2단계 비차단).
//   받는 사람·첨부도 지문에 넣는다(6단계 — 새 메일은 받는 사람을 스레드로 묶을 수 없다).
const mailPrint = (pl) => crypto.createHash('sha256').update(JSON.stringify([pl.draft.subject || '', pl.draft.body_html || '', pl.to, pl.cc, pl.draft.attachment_file_ids || []])).digest('hex');
const PINS = {
  send_mail_reply: async (p, a) => {
    const pl = await require('../agent/tools/mail_send').planSend(p, { thread_id: a.thread_id });
    return { arg: pl.version, extra: mailPrint(pl) };
  },
  send_mail_draft: async (p, a) => {
    const pl = await require('../agent/tools/mail_send').planSendNew(p, { draft_id: a.draft_id });
    return { arg: pl.version, extra: mailPrint(pl) };
  },
};
// 고정값이 실행 인자로 들어갈 칸 — 승인을 소비할 때 서버가 방금 계산한 값을 넣는다(PC 는 그 값을 받을 길이 없다 · Fable 완료 검증 차단 2).
//   지문에 같은 값이 들어 있으므로 «승인 때 본 초안 버전 = 지금 버전» 이 아니면 소비부터 안 된다.
const PIN_ARG = { send_mail_reply: 'draft_version', send_mail_draft: 'draft_version' };
async function pinAndPrint(p, toolName, args) {
  const norm = normalizedArgs(toolName, args);
  const got = PINS[toolName] ? await PINS[toolName](p, norm) : null;
  const pin = got ? got.arg : null;
  const fp = crypto.createHash('sha256').update(`${toolName}|${stableStringify(norm)}|${got ? `${got.arg}|${got.extra}` : ''}`).digest('hex');
  return { fp, pin };
}
async function fingerprintOf(p, toolName, args) {
  return (await pinAndPrint(p, toolName, args)).fp;
}

// ── ① 일감 묶기 — 이 연결(grant)의 기기 → 그 기기가 잡은 일감 ──
async function deviceOf(p) {
  const CueAgentDevice = require('../../models/CueAgentDevice');
  return CueAgentDevice.findOne({ where: { grant_id: p.grantId, business_id: p.businessId, user_id: p.userId, revoked_at: null } });
}
async function heldJob(device) {
  const CueAgentJob = require('../../models/CueAgentJob');
  return CueAgentJob.findOne({ where: { active_device_id: device.id, status: ['claimed', 'running'] } });
}
// 방금 멈춘 일감인가(PC 가 아직 모름) — 409 job_stopped 로 알린다(403 cue_no_active_job 과 구별)
async function recentlyStopped(device) {
  const CueAgentJob = require('../../models/CueAgentJob');
  return CueAgentJob.findOne({ where: { device_id: device.id, status: 'stopped' }, order: [['updated_at', 'DESC']] });
}

class RunnerDenied extends Error {
  constructor(code, http, extra = {}) { super(code); this.code = code; this.http = http; this.extra = extra; }
}

/**
 * 서버 실행의 «일감 1건 묶기» — 기기 대신 실행마다 새로 뽑은 열쇠(해시)로. 읽기 도구도 매번 지난다.
 *   평소 실행 = 도는 중(running) + 열쇠 일치. 승인 실행(p.approvalId) = 승인 대기 중 + 그 승인이 «승인» 이고 아직 안 쓰임.
 *   멤버를 끄거나 요금제가 바뀌면 cue_run_denied — 다음 도구에서 바로 멈춘다.
 */
async function serverJobOf(p) {
  const job = await require('../../models/CueAgentJob').findOne({ where: { id: p.jobId, business_id: p.businessId, run_as_user_id: p.userId, exec_place: 'server' } });
  let held = false;
  if (job && p.approvalId) {
    held = job.status === 'waiting_approval' && (await require('../../models/CueAgentApproval').count({ where: { id: p.approvalId, job_id: job.id, decision: 'approved', consumed_at: null } })) === 1;
  } else if (job) held = job.status === 'running' && !!p.runTokenHash && job.claim_token_hash === p.runTokenHash;
  if (!held) throw new RunnerDenied(job && job.status === 'stopped' ? 'job_stopped' : 'cue_no_active_job', 403);
  const a = await require('./agentAccess').canRun(job.business_id, job.run_as_user_id, { keySource: p.approvalId ? null : job.key_source });
  if (!a.ok) throw new RunnerDenied('cue_run_denied', 403, { reason: a.reason });
  return job;
}

/**
 * 일감의 업무에 대한 권한을 다시 본다(호출마다) — 줄었으면 그 순간 failed + 403.
 */
async function recheckTaskAccess(job) {
  if (!job.task_id) return;
  const { Task } = require('../../models');
  const { canAccessTask, getUserScope } = require('../../middleware/access_scope');
  const task = await Task.findOne({ where: { id: job.task_id, business_id: job.business_id } });
  const scope = task ? await getUserScope(job.run_as_user_id, job.business_id, null) : null;
  const ok = !!(task && scope && (scope.isOwner || scope.isAdmin || scope.isMember) && (await canAccessTask(job.run_as_user_id, task, scope)));
  if (ok) return;
  const jobState = require('./jobState');
  try { await jobState.transition(job, 'failed', { reason: 'access_lost' }); } catch (_) { /* 이미 바뀜 */ }
  await require('./events').append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'system', actor: 'system', meta: { reason: 'access_lost' } }).catch(() => {});
  throw new RunnerDenied('cue_access_lost', 403);
}

/**
 * Cue 전용 연결의 기존 쓰기 도구 호출 한 번 — 실행 전 문. 통과하면 { job, approved } 를 돌려준다.
 *   approved = 사람 승인을 소비했다(확인 2단계 토큰 대신 — execute 가 humanConfirmed 와 같은 길로 넘긴다).
 */
async function gateWrite(p, tool, args) {
  if (UPLOAD_TOOLS.has(tool.name)) throw new RunnerDenied('cue_upload_blocked', 403);
  if (binaryish(args)) throw new RunnerDenied('cue_binary_rejected', 400);
  const device = p.serverRun ? null : await deviceOf(p);
  if (!device && !p.serverRun) throw new RunnerDenied('cue_no_active_job', 403);
  let job = p.serverRun ? await serverJobOf(p) : await heldJob(device);
  if (!job) {
    const st = await recentlyStopped(device);
    if (st && st.claimed_at && (!st.finished_at || Date.now() - new Date(st.finished_at).getTime() < 24 * 3600e3)) throw new RunnerDenied('job_stopped', 409, { job_id: Number(st.id) });
    throw new RunnerDenied('cue_no_active_job', 403);
  }
  await recheckTaskAccess(job);
  // 첫 쓰기 = 첫 보고(claimed → running)
  if (job.status === 'claimed') job = await require('./jobState').transition(job, 'running', {});
  touchHeartbeat(job.id);
  if (isCueFree(tool, args)) return { job, approved: false };
  // 승인 소비 — 실행 전에 원자 UPDATE(영향 행 1). 핸들러가 실패해도 소비된 채로 둔다(다시 하려면 새 승인).
  const { fp, pin } = await pinAndPrint(p, tool.name, args);
  const { sequelize } = require('../../config/database');
  const [, meta] = await sequelize.query(
    `UPDATE cue_agent_approvals SET consumed_at = NOW(), updated_at = NOW()
      WHERE job_id = ? AND business_id = ? AND consumed_at IS NULL AND decision = 'approved' AND fingerprint = ?${p.serverRun ? ' AND id = ?' : ''}
      ORDER BY id ASC LIMIT 1`,
    { replacements: [job.id, job.business_id, fp, ...(p.serverRun ? [p.approvalId || 0] : [])] });
  const n = meta && typeof meta.affectedRows === 'number' ? meta.affectedRows : 0;
  if (n !== 1) throw new RunnerDenied('cue_approval_required', 403, { job_id: Number(job.id), tool: tool.name });
  require('./events').append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'system', actor: 'system', meta: { reason: 'approval_consumed' } }).catch(() => {});
  const pinned = PIN_ARG[tool.name] && pin != null ? { [PIN_ARG[tool.name]]: pin } : null;
  return { job, approved: true, pinned };
}

/** PC 연결이 도구를 쓴 뒤 — 읽은 자료(번호만)와 «바깥에서 온 글을 읽음» 을 일감에 남긴다(서버 실행은 serverRunner 가 직접). 실패해도 도구 결과는 그대로. */
async function noteUse(p, tool, args, data) {
  const t = require('./serverTools');
  const device = await deviceOf(p); const job = device && await heldJob(device);
  if (!job) return;
  const row = { seg: job.seg || 0, tool, target: t.targetOf(tool, args), ok: true, ...(t.madeOf(data) ? { made: t.madeOf(data) } : {}) };
  const log = [...(Array.isArray(job.run_log) ? job.run_log : []), row].slice(-60);
  await job.update({ run_log: log, ...(t.isExternal(tool, data) ? { tainted: true } : {}) });
}

function touchHeartbeat(jobId) {
  const CueAgentJob = require('../../models/CueAgentJob');
  CueAgentJob.update({ heartbeat_at: new Date() }, { where: { id: jobId } }).catch(() => {});
}

module.exports = {
  noteUse,
  remoteImageText,
  CUE_SCOPE, CUE_POLICY, UPLOAD_TOOLS, isCueRunner, isCueFree, binaryish, remoteImage, serverJobOf, normalizedArgs, fingerprintOf,
  deviceOf, heldJob, gateWrite, recheckTaskAccess, touchHeartbeat, RunnerDenied, stableStringify,
};
