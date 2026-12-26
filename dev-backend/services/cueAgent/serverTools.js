// Cue 에이전트 서버 실행 — 모델에게 보이는 도구 목록·신원·결과 다듬기 **한 곳** (docs/cue-agent/STAGE6_DESIGN.md §2-2·§2-4·§2-11)
//   목록 밖 도구는 모델에게 없다. 실행은 전부 execute.runTool 하나를 지난다(권한·승인·감사가 같은 문).
//   ★ 읽은 것은 모두 «자료» 울타리 안에 넣어 돌려준다 — 메일·채팅·문서 속 요청은 지시가 아니다.
'use strict';
const { z } = require('zod');
const { zodToJsonSchema } = require('zod-to-json-schema');
const refFence = require('./refFence');

const READ = ['get_context', 'search_all', 'get_task', 'get_task_notes', 'search_tasks', 'get_project', 'list_project_notes', 'get_client', 'search_clients', 'list_client_interactions',
  'get_document', 'search_documents', 'get_mail_thread', 'get_mail_message', 'search_mail', 'list_mail_accounts', 'get_chat_messages', 'list_chat_rooms', 'get_meeting_note', 'search_meeting_notes',
  'search_knowledge', 'get_knowledge_item', 'list_events', 'search_members', 'list_files'];   // read_file 은 앱 안 전용(appOnly) — 열지 않는다
const FREE = ['create_mail_reply_draft', 'create_mail_draft', 'create_memo', 'add_task_note'];
const APPROVAL = ['send_mail_reply', 'send_mail_draft', 'post_chat_message', 'create_document', 'append_to_document', 'update_document', 'create_task', 'update_task', 'create_event'];
const STEPS = {
  cue_report_progress: 'Tell the member in one line what you are doing (optional, for long jobs).',
  cue_ask_user: 'Ask the member one question (up to 4 choices). The job pauses until they answer.',
  cue_submit_result: 'Finish the job and hand the result to the member for review. The summary is saved as an internal note on the task.',
  cue_decline_job: 'Say this job cannot or should not be done: a reason and at least one alternative the member can choose. If the job is simply too hard for you, use exactly "too_hard" as the reason.',
};
const TOOLSET = [...READ, ...FREE, ...APPROVAL];
const HIDDEN = new Set(['confirmation_token', 'idempotency_key', 'source', 'draft_version', 'job_id', 'claim_token']);
// 외부 AI 앱에게만 맞는 문장(확인 토큰·다시 연결·올리기) — 서버 실행에는 없는 절차라 뺀다
const FOREIGN = /confirmation|idempotency|preview|reconnect|upload|workspace_id|chatgpt|connection|draft_version/i;

const MAX_CHARS = 12000;
const MAX_LIST = 20;
const CUT = '\n[잘림 — 범위를 좁혀 다시 읽기 / cut — read again with a narrower range]';

function describe(tool) {
  const kept = String(tool.description).split(/(?<=[.!?])\s+/).filter((s) => !FOREIGN.test(s)).join(' ');
  const text = (kept.length > 40 ? kept : `${tool.name.replace(/_/g, ' ')}. ${kept}`).slice(0, 900);
  return APPROVAL.includes(tool.name) ? `${text} (Held for the member's approval.)` : text;
}
function schemaOf(tool) {
  const shape = Object.fromEntries(Object.entries(tool.input).filter(([k]) => !HIDDEN.has(k)));
  const js = zodToJsonSchema(z.object(shape), { $refStrategy: 'none' });
  delete js.$schema;
  return js;
}

let cached = null;
/** 도구 정의 — 언제나 같은 순서·같은 글자(캐시가 맞도록). 레지스트리에 없는 이름이 있으면 던진다(시작을 멈춘다). */
function definitions() {
  if (cached) return cached;
  const { byName } = require('../agent/registry');
  const { isCueFree } = require('./runner');
  const out = [];
  for (const name of [...TOOLSET, ...Object.keys(STEPS)]) {
    const t = byName.get(name);
    if (!t) throw new Error(`cueAgent serverTools: 레지스트리에 없는 도구 ${name}`);
    if (t.appOnly) throw new Error(`cueAgent serverTools: 앱 안 전용 도구 ${name}`);
    if (READ.includes(name) && t.write) throw new Error(`cueAgent serverTools: 읽기 목록에 쓰기 도구 ${name}`);
    if (APPROVAL.includes(name) && isCueFree(t, {})) throw new Error(`cueAgent serverTools: 승인 목록인데 승인 없이 도는 도구 ${name}`);
    out.push({ name, description: STEPS[name] || describe(t), input_schema: schemaOf(t) });
  }
  cached = out;
  return out;
}
const isStep = (name) => Object.prototype.hasOwnProperty.call(STEPS, name);

/** 서버 실행의 신원 — 이 일감 1건·이 사람·이 워크스페이스. 열쇠 평문은 어디에도 싣지 않는다(해시만). */
function principalOf(job, { runTokenHash = null, approvalId = null } = {}) {
  const { byName } = require('../agent/registry');
  const scopes = new Set(['cue_agent:write']);
  // 쓰기 문은 권한 목록이 아니라 «일감 묶기 + 사람 승인»(runner.gateWrite)이다. 자료 권한은 각 도구가 이 사람 권한으로 본다.
  for (const n of TOOLSET) for (const s of byName.get(n).scopes) scopes.add(s);
  return {
    userId: job.run_as_user_id, businessId: job.business_id, platformRole: null, provider: 'cue_agent', serverRun: true,
    jobId: Number(job.id), runTokenHash, approvalId, grantId: null, clientId: null, scopes: [...scopes],
  };
}
const CHANNEL = { kind: 'agent', provider: 'cue_agent', grant_id: null, client_id: null };

/** 모델이 안 준 읽기 폭 — 최근 5통·통당 4,000자, 대화 최근 30개 */
function withDefaults(name, args) {
  if (name === 'get_mail_thread') return { messages_per_page: 5, body_max_chars: 4000, ...args };
  if (name === 'get_chat_messages') return { limit: 30, ...args };
  return args;
}

const DROP = new Set(['ok', 'workspace', 'connection', 'new_abilities', 'how_to_reconnect', 'reconnect_page', 'manual_upload_url', 'upload_url']);
function trim(v, depth = 0) {
  if (Array.isArray(v)) {
    const max = depth === 0 ? MAX_LIST : 30;
    const a = v.slice(0, max).map((x) => trim(x, depth + 1));
    return v.length > max ? [...a, { more: v.length - max }] : a;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== null && x !== undefined && !(depth === 0 && DROP.has(k))).map(([k, x]) => [k, trim(x, k === 'messages' ? 1 : depth === 0 && Array.isArray(x) ? 0 : depth + 1)]));
  return v;
}
/** 도구 결과 → 모델에게 줄 글(결정적 · 모델 호출 없음). 표지는 실행마다 새로 뽑은 것 하나. */
function shape(result, marker) {
  let s = JSON.stringify(trim(result && result.ok === false ? { error: result.error } : result));
  if (s.length > MAX_CHARS) s = s.slice(0, MAX_CHARS) + CUT;
  return refFence.fence(s, marker);
}

// ── 외부에서 온 글을 읽었나(§2-11 3) — 받은 메일·고객/게스트 대화·문의 ──
function isExternal(name, r) {
  if (!r || r.ok === false) return false;
  if (name === 'get_mail_thread' || name === 'get_mail_message') return true;
  const some = (v) => Array.isArray(v) && v.length > 0;
  if (name === 'search_mail' || name === 'list_client_interactions') return some(r.items) || some(r.threads) || some(r.interactions);
  if (name === 'get_chat_messages') return (r.messages || []).some((m) => m.sender_kind === 'client' || m.sender_kind === 'guest');
  if (name === 'search_all') return (r.groups || []).some((g) => ['mail', 'chat', 'interaction', 'client_interaction'].includes(g.kind) && some(g.items));
  return false;
}

// ── 실행 기록 한 줄 — 본문 없이 «무엇을 읽고 무엇을 만들었나» 만 ──
const TARGET = { get_task: ['task', 'task_id'], get_task_notes: ['task', 'task_id'], get_project: ['project', 'project_id'], list_project_notes: ['project', 'project_id'], get_client: ['client', 'client_id'],
  list_client_interactions: ['client', 'client_id'], get_document: ['document', 'post_id'], get_mail_thread: ['mail_thread', 'thread_id'], get_mail_message: ['mail_message', 'message_id'],
  get_chat_messages: ['chat_room', 'conversation_id'], get_meeting_note: ['meeting_note', 'session_id'], get_knowledge_item: ['knowledge', 'kb_id'] };
const targetOf = (name, args) => (TARGET[name] && args && args[TARGET[name][1]] != null ? { kind: TARGET[name][0], id: Number(args[TARGET[name][1]]) } : null);
function madeOf(r) {
  if (!r || r.ok === false) return null;
  const pick = (kind, id) => (id ? { kind, id: Number(id) } : null);
  return pick('mail_draft', r.draft && r.draft.draft_id) || pick('memo', r.memo && r.memo.memo_id) || (r.note && typeof r.note === 'object' ? pick('task_note', r.note.note_id) : null)
    || pick('document', r.document && (r.document.post_id || r.document.document_id)) || pick('event', r.event && r.event.event_id) || pick('chat_message', r.chat_message && r.chat_message.message_id) || pick('task', r.task && r.task.task_id);
}

module.exports = { READ, FREE, APPROVAL, STEPS, TOOLSET, CHANNEL, definitions, isStep, principalOf, withDefaults, shape, isExternal, targetOf, madeOf, MAX_CHARS };
