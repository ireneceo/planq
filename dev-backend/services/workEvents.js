// 업무 사건 기록 — 쓰는 문 하나 (Phase 2 단계 ① · docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md §2)
//
// 무엇: 업무·업무 후보에 일어난 일을 «정해진 사전의 이름 + 누가 + 어느 길로» 남긴다. 업무 판단(완료 제안·자동 배치)의 재료.
// ★ 파생 기록 — 정본은 tasks.status + task_status_history / task_candidates. 권한·상태 판정에 이 표를 읽지 않는다.
// ★ 기록은 원본과 **같은 트랜잭션**(모델 훅이 options.transaction 을 받는다) 안의 **저장점(savepoint)** 에서 쓴다 —
//   기록이 실패해도 사용자의 완료·등록은 롤백되지 않는다(실패는 로그 + 하루 1회 대조가 원본에서 채운다).
// ★ 멱등 — UNIQUE(business_id, dedupe_key) + INSERT IGNORE. 대조 작업이 같은 행을 다시 써도 한 줄.
// ★ 사전 밖 kind 는 거절한다(던지지 않고 로그 — 원본 저장을 막지 않는다). 호출부의 kind 글자는 가드가 정적으로 검사한다
//   (scripts/guard-invariants.js --category=workevents).
// 보관: 기록 후 2년 고정(D2, Irene 2026-12-07 «권고대로»). 워크스페이스 삭제 정리 때 같이 지운다(workspacePurge).
//
// 기록하는 곳(모델 훅 — 길마다 부르지 않는다, models/index.js 끝에서 등록):
//   Task afterCreate → task.created · Task afterDestroy → task.deleted
//   TaskStatusHistory afterCreate → task.status_changed(이전≠이후) · task.assignee_changed · task.due_changed
//                                   · task.output_submitted(review_submit) · task.review_decided(approve·revision)
//   TaskCandidate afterCreate → candidate.extracted · afterUpdate(status 바뀜) → candidate.sent·merged·rejected
//   candidateCleanup(30일 숨김) → candidate.expired
//
// 주체(누가·어느 길로): 요청 문맥(AsyncLocalStorage)에 실린 actor — 외부 AI·Cue·서버 열쇠는 services/agent/execute 가,
//   자동 작업은 withActor({kind:'system', via:'cron:<이름>'}) 로 싣는다. 없으면 요청 안 = 사람(screen), 요청 밖 = system(cron).
//   감사와 같은 함수(_subject.eventActor)로 채운다.
// cronalive-exempt: 대조·2년 정리는 지운 워크스페이스도 같은 규칙(원본 행 재기록·삭제뿐, 외부 발송 없음)
const { AsyncLocalStorage } = require('async_hooks');

const RETENTION_DAYS = 730;   // 2년 고정(D2)

// ── 사전 — kind 별로 meta 에 실을 수 있는 키(값은 id·숫자·짧은 코드만, 자유 글 금지) ──
const KINDS = {
  'task.created': ['source', 'is_request', 'from_candidate_id', 'recurrence_parent_id'],
  'task.status_changed': ['event', 'round'],
  'task.assignee_changed': ['to_user_id'],
  'task.due_changed': [],
  'task.assignee_opened': [],   // 맡은 사람이 상세를 처음 열어 본 때(남이 만든 업무만) — 첫날 재기의 «열어 본 때»
  'task.output_submitted': ['round'],
  'task.review_decided': ['decision', 'round'],
  'task.deleted': [],
  'candidate.extracted': ['source', 'bundle'],
  'candidate.sent': ['task_id', 'edited'],   // edited = 추정값과 달라진 칸(title,assignee,due — 2-C R9)
  'candidate.merged': ['task_id'],
  'candidate.rejected': ['reason'],
  'candidate.expired': [],
};
const ACTOR_KINDS = new Set(['user', 'cue', 'agent', 'service', 'system', 'guest', 'signer']);

const als = new AsyncLocalStorage();
/** 이 함수 안에서 일어난 기록의 주체를 정한다(외부 AI 도구 실행·자동 작업). */
function withActor(actor, fn) { return als.run({ actor: { ...actor } }, fn); }
/** 지금 문맥의 주체 칸을 채운다(실행 중에 알게 된 값 — Cue 자동 실행의 계정·맡긴 사람). 문맥 밖이면 아무것도 안 한다. */
function updateActor(fields) { const st = als.getStore(); if (st && st.actor) Object.assign(st.actor, fields); }

function inRequest() {
  try { return require('./aiUsageContext').inRequest(); } catch { return false; }
}

/** 지금 문맥의 주체 칸 — { actor_kind, actor_user_id, on_behalf_of_user_id, via, meta } */
function currentActor(fallbackUserId) {
  const s = als.getStore();
  if (s && s.actor) return require('./actions/_subject').eventActor(s.actor, fallbackUserId);
  if (inRequest()) {
    // 요청 안 — 원본 행에 주체(이력 actor·업무 created_by·후보 처리자)가 있으면 **그 사람**, 없을 때만(삭제) 요청 보낸 사람.
    //   요청자를 먼저 쓰면 같은 요청 안에서 Cue 가 낸 제출이 «사람» 으로 남는다(Fable 2-A B1).
    let uid = null;
    if (!fallbackUserId) { try { uid = require('./aiUsageContext').currentOwner().userId || null; } catch { /* 없음 */ } }
    return { actor_kind: 'user', actor_user_id: fallbackUserId || uid || null, on_behalf_of_user_id: null, via: 'screen', meta: {} };
  }
  // 요청 밖·문맥 없음 — 자동 작업. 설계 §2-2: system 의 사람 칸은 비운다.
  return { actor_kind: 'system', actor_user_id: null, on_behalf_of_user_id: null, via: 'cron', meta: {} };
}

const short = (v, n = 40) => (v === null || v === undefined ? null : String(v).slice(0, n));
const intOrNull = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

function cleanMeta(kind, meta) {
  const allow = KINDS[kind] || [];
  const out = {};
  for (const k of allow.concat(['agent_grant_id'])) {
    const v = meta ? meta[k] : undefined;
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else out[k] = String(v).slice(0, 40);   // 짧은 코드만
  }
  return Object.keys(out).length ? out : null;
}

/** 한 행 모양으로 다듬는다 — 사전 밖이면 null(호출부가 로그). */
function shape(evt) {
  if (!evt || !KINDS[evt.kind]) return null;
  const businessId = intOrNull(evt.business_id);
  if (!businessId || !evt.dedupe_key) return null;
  const a = evt.actor || currentActor(evt.fallback_user_id);
  const actorKind = ACTOR_KINDS.has(a.actor_kind) ? a.actor_kind : 'system';
  return {
    occurred_at: evt.occurred_at || new Date(),
    business_id: businessId,
    kind: evt.kind,
    actor_kind: actorKind,
    actor_user_id: intOrNull(a.actor_user_id),
    on_behalf_of_user_id: intOrNull(a.on_behalf_of_user_id),
    via: short(a.via),
    task_id: intOrNull(evt.task_id),
    project_id: intOrNull(evt.project_id),
    client_id: intOrNull(evt.client_id),
    source_type: short(evt.source_type, 30),
    source_id: intOrNull(evt.source_id),
    from_value: short(evt.from_value),
    to_value: short(evt.to_value),
    meta: cleanMeta(evt.kind, { ...(a.meta || {}), ...(evt.meta || {}) }),
    dedupe_key: String(evt.dedupe_key).slice(0, 80),
  };
}

/**
 * 사건 기록 — 원본 트랜잭션이 있으면 그 안의 저장점에서, 없으면 바로. 절대 던지지 않는다.
 * @returns {Promise<boolean>} 썼으면(또는 이미 있으면) true
 */
const aiUserCache = new Map();   // users.is_ai 는 바뀌지 않는다(Cue 계정)
async function record(evts, { transaction } = {}) {
  const list = (Array.isArray(evts) ? evts : [evts]).map((e) => {
    const r = shape(e);
    if (!r && e) console.warn('[workEvents] rejected', e.kind, e.dedupe_key || '');
    return r;
  }).filter(Boolean);
  if (!list.length) return false;
  const WorkEvent = require('../models/WorkEvent');
  const { sequelize } = require('../config/database');
  try {
    // 주체 문맥 없이 원본 행의 사람이 Cue 계정(users.is_ai)이면 «사람» 이 아니라 Cue 다 — 방어선(정상 길은 executeForTask 의 withActor).
    const ask = [...new Set(list.filter((r) => r.actor_kind === 'user' && r.actor_user_id && !aiUserCache.has(r.actor_user_id)).map((r) => r.actor_user_id))];
    if (ask.length) {
      const rows = await sequelize.query('SELECT id, is_ai FROM users WHERE id IN (:ids)', { replacements: { ids: ask }, type: require('sequelize').QueryTypes.SELECT, transaction });
      for (const id of ask) aiUserCache.set(id, !!(rows.find((x) => Number(x.id) === id) || {}).is_ai);
    }
    for (const r of list) {
      if (r.actor_kind === 'user' && aiUserCache.get(r.actor_user_id)) { r.actor_kind = 'cue'; r.via = 'cue'; }
    }
    if (transaction) {
      await sequelize.transaction({ transaction }, (sp) => WorkEvent.bulkCreate(list, { ignoreDuplicates: true, transaction: sp }));
    } else {
      await WorkEvent.bulkCreate(list, { ignoreDuplicates: true });
    }
    return true;
  } catch (e) {
    // 교착·잠금 대기 초과는 **바깥 트랜잭션이 이미 롤백된** 상태다 — 삼키면 호출부가 죽은 트랜잭션 위에서 계속 쓴다(Fable 2-A N4).
    const code = e?.parent?.code || e?.original?.code || e?.code;
    if (transaction && (code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT')) throw e;
    console.warn('[workEvents] write failed (대조 작업이 채운다):', list[0].kind, e.message);
    return false;
  }
}

// ── 원본 행 → 사건 (훅과 대조 작업이 같은 함수를 쓴다) ──
function historyEvents(h, task, actor) {
  const base = {
    business_id: task.business_id, task_id: h.task_id, project_id: task.project_id, client_id: task.client_id,
    occurred_at: h.created_at || new Date(), actor, fallback_user_id: h.actor_user_id,
  };
  const out = [];
  if (h.from_status && h.to_status && h.from_status !== h.to_status) {
    out.push({ ...base, kind: 'task.status_changed', from_value: h.from_status, to_value: h.to_status,
      meta: { event: h.event_type, round: h.round }, dedupe_key: `tsh:${h.id}:status` });
  }
  if (h.event_type === 'assignee_change') out.push({ ...base, kind: 'task.assignee_changed', meta: { to_user_id: h.target_user_id }, dedupe_key: `tsh:${h.id}:assignee` });
  if (h.event_type === 'due_change') out.push({ ...base, kind: 'task.due_changed', dedupe_key: `tsh:${h.id}:due` });
  if (h.event_type === 'review_submit') out.push({ ...base, kind: 'task.output_submitted', meta: { round: h.round }, dedupe_key: `tsh:${h.id}:submit` });
  if (h.event_type === 'approve' || h.event_type === 'revision') {
    out.push({ ...base, kind: 'task.review_decided', meta: { decision: h.event_type, round: h.round }, dedupe_key: `tsh:${h.id}:review` });
  }
  return out;
}

function taskCreatedEvent(task, actor) {
  return {
    kind: 'task.created', business_id: task.business_id, task_id: task.id, project_id: task.project_id, client_id: task.client_id,
    occurred_at: task.created_at || new Date(), actor, fallback_user_id: task.created_by,
    source_type: task.from_candidate_id ? 'candidate' : null, source_id: task.from_candidate_id || null,
    to_value: task.status,
    meta: { source: task.source, is_request: !!task.request_by_user_id, from_candidate_id: task.from_candidate_id, recurrence_parent_id: task.recurrence_parent_id },
    dedupe_key: `task:${task.id}:created`,
  };
}

const CAND_RESULT = { registered: 'candidate.sent', merged: 'candidate.merged', rejected: 'candidate.rejected' };
function candidateSource(c) {
  return c.email_thread_id ? 'mail' : c.qnote_session_id ? 'note' : c.source_file_id ? 'chatfile' : c.conversation_id ? 'chat' : 'project';
}
function candidateEvents(c, { created = false, actor } = {}) {
  const base = { business_id: c.business_id, project_id: c.project_id, source_type: 'candidate', source_id: c.id, actor };
  const out = [];
  if (created) {
    out.push({ ...base, kind: 'candidate.extracted', occurred_at: c.extracted_at || new Date(), fallback_user_id: c.extracted_by_user_id,
      meta: { source: candidateSource(c), bundle: c.bundle_key ? 1 : 0 }, dedupe_key: `cand:${c.id}:extracted` });
  }
  const kind = CAND_RESULT[c.status];
  if (!created && kind) {
    out.push({ ...base, kind, occurred_at: c.resolved_at || new Date(), fallback_user_id: c.resolved_by_user_id,
      task_id: c.registered_task_id || null, to_value: c.status,
      meta: { task_id: c.registered_task_id || null, reason: c.reject_reason || null, edited: c.edited_fields || null }, dedupe_key: `cand:${c.id}:${c.status}` });
  }
  return out;
}

// 후보의 워크스페이스가 비어 있는 옛 행(채팅·프로젝트 후보) — 프로젝트·대화에서 찾는다.
async function candidateBusinessId(c, transaction) {
  if (c.business_id) return c.business_id;
  const { Project, Conversation } = require('../models');
  if (c.project_id) { const p = await Project.findByPk(c.project_id, { attributes: ['business_id'], transaction }); if (p) return p.business_id; }
  if (c.conversation_id) { const v = await Conversation.findByPk(c.conversation_id, { attributes: ['business_id'], transaction }); if (v) return v.business_id; }
  return null;
}

// ── 모델 훅 등록 (models/index.js 끝에서 한 번) ──
function registerHooks({ Task, TaskStatusHistory, TaskCandidate }) {
  Task.addHook('afterCreate', 'workEvents', async (task, options) => {
    await record(taskCreatedEvent(task), { transaction: options?.transaction });
  });
  Task.addHook('afterDestroy', 'workEvents', async (task, options) => {
    await record({ kind: 'task.deleted', business_id: task.business_id, task_id: task.id, project_id: task.project_id,
      client_id: task.client_id, from_value: task.status, dedupe_key: `task:${task.id}:deleted` }, { transaction: options?.transaction });
  });
  TaskStatusHistory.addHook('afterCreate', 'workEvents', async (h, options) => {
    const t = options?.transaction;
    const evts = historyEvents(h, { business_id: 0 });
    if (!evts.length) return;
    try {
      const task = await Task.findByPk(h.task_id, { attributes: ['id', 'business_id', 'project_id', 'client_id'], transaction: t });
      if (!task) return;
      await record(historyEvents(h, task), { transaction: t });
    } catch (e) { console.warn('[workEvents] history hook:', e.message); }
  });
  TaskCandidate.addHook('afterCreate', 'workEvents', async (c, options) => {
    try {
      const bid = await candidateBusinessId(c, options?.transaction);
      if (!bid) return;
      await record(candidateEvents({ ...c.get(), business_id: bid }, { created: true }), { transaction: options?.transaction });
    } catch (e) { console.warn('[workEvents] candidate hook:', e.message); }
  });
  TaskCandidate.addHook('afterUpdate', 'workEvents', async (c, options) => {
    if (!c.changed || !c.changed('status') || !CAND_RESULT[c.status]) return;
    try {
      const bid = await candidateBusinessId(c, options?.transaction);
      if (!bid) return;
      await record(candidateEvents({ ...c.get(), business_id: bid }), { transaction: options?.transaction });
    } catch (e) { console.warn('[workEvents] candidate hook:', e.message); }
  });
}

/** 숨김 처리된 후보(30일 cron) — 일괄 update 라 훅이 안 탄다. 호출부가 id 를 넘긴다. */
async function recordCandidatesExpired(rows) {
  const evts = [];
  for (const c of rows) {
    const bid = await candidateBusinessId(c);
    if (!bid) continue;
    evts.push({ kind: 'candidate.expired', business_id: bid, project_id: c.project_id, source_type: 'candidate', source_id: c.id,
      actor: { actor_kind: 'system', via: 'cron:candidateCleanup' }, dedupe_key: `cand:${c.id}:expired` });
  }
  if (evts.length) await record(evts);
}

/**
 * 하루 1회 대조 — 원본 표에서 빠진 사건을 채운다(원본이 정본, dedupe_key 로 멱등). 기록 시작 이후만(백필 안 함).
 * 그리고 2년 지난 기록을 지운다.
 */
async function reconcileAndPurge({ sinceHours = 48 } = {}) {
  const { sequelize } = require('../config/database');
  const { QueryTypes } = require('sequelize');
  const startRow = await sequelize.query('SELECT MIN(created_at) AS s FROM work_events', { type: QueryTypes.SELECT });
  const start = startRow[0] && startRow[0].s;
  let filled = 0;
  if (start) {
    const since = new Date(Math.max(new Date(start).getTime(), Date.now() - sinceHours * 3600 * 1000));
    const sys = { actor_kind: 'system', via: 'reconcile' };
    const hist = await sequelize.query(
      `SELECT h.id, h.task_id, h.event_type, h.from_status, h.to_status, h.actor_user_id, h.target_user_id, h.round, h.created_at, t.business_id, t.project_id, t.client_id FROM task_status_history h JOIN tasks t ON t.id = h.task_id
        WHERE h.created_at >= :since`, { replacements: { since }, type: QueryTypes.SELECT });
    const evts = [];
    for (const h of hist) {
      for (const e of historyEvents(h, h)) evts.push({ ...e, actor: { ...sys, actor_user_id: h.actor_user_id } });
    }
    const tasks = await sequelize.query('SELECT id, business_id, project_id, client_id, created_by, created_at, source, request_by_user_id, from_candidate_id, recurrence_parent_id FROM tasks WHERE created_at >= :since', { replacements: { since }, type: QueryTypes.SELECT });
    for (const t of tasks) evts.push({ ...taskCreatedEvent(t), actor: { ...sys, actor_user_id: t.created_by } });
    const cands = await sequelize.query('SELECT id, business_id, project_id, conversation_id, email_thread_id, qnote_session_id, source_file_id, bundle_key, status, extracted_at, extracted_by_user_id, resolved_at, resolved_by_user_id, registered_task_id FROM task_candidates WHERE extracted_at >= :since OR resolved_at >= :since',
      { replacements: { since }, type: QueryTypes.SELECT });
    for (const c of cands) {
      const bid = await candidateBusinessId(c);
      if (!bid) continue;
      const cc = { ...c, business_id: bid };
      if (new Date(c.extracted_at) >= since) evts.push(...candidateEvents(cc, { created: true, actor: { ...sys, actor_user_id: c.extracted_by_user_id } }));
      evts.push(...candidateEvents(cc, { actor: { ...sys, actor_user_id: c.resolved_by_user_id } }));
    }
    // 이미 있는 행은 INSERT IGNORE 로 건너뛴다 — 새로 들어간 수만 센다.
    const before = (await sequelize.query('SELECT COUNT(*) n FROM work_events', { type: QueryTypes.SELECT }))[0].n;
    for (let i = 0; i < evts.length; i += 500) await record(evts.slice(i, i + 500));
    const after = (await sequelize.query('SELECT COUNT(*) n FROM work_events', { type: QueryTypes.SELECT }))[0].n;
    filled = Number(after) - Number(before);
  }
  const [, meta] = await sequelize.query('DELETE FROM work_events WHERE created_at < :cut LIMIT 50000',
    { replacements: { cut: new Date(Date.now() - RETENTION_DAYS * 86400 * 1000) } });
  const purged = meta && typeof meta.affectedRows === 'number' ? meta.affectedRows : 0;
  if (filled || purged) console.log(`[workEvents] reconcile filled=${filled} purged=${purged}`);
  return { filled, purged };
}

function initWorkEventsCron() {
  const cron = require('node-cron');
  // 03:20 KST — 후보 정리(03:00) 뒤. 대조는 지운 워크스페이스도 같은 규칙(원본 행 재기록·2년 삭제뿐, 외부 발송 없음).
  cron.schedule('20 3 * * *', () => withActor({ kind: 'system', via: 'cron:workEventsReconcile' }, () => reconcileAndPurge())
    .catch((e) => console.warn('[workEvents] reconcile failed:', e.message)), { timezone: 'Asia/Seoul' });
}

module.exports = {
  KINDS, RETENTION_DAYS, record, withActor, updateActor, currentActor, registerHooks, recordCandidatesExpired,
  reconcileAndPurge, initWorkEventsCron, _historyEvents: historyEvents,
};
