// 업무 후보 — 누가 보고, 누가 처리할 수 있고, 누가 «정리 책임자» 인가 (한 곳)
//   설계 정본: docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R1~R5 (Fable DESIGN-FIX 2026-12-07)
//
//   ★ 확인 필요 todo · Q task 인박스 · 통합 후보 라우트 · 옛 처리 라우트가 **이 파일만** 쓴다.
//     술어가 둘이면 «숫자엔 있는데 목록엔 없는» 후보가 생긴다(배지 계약 · .claude/rules/badges.md).
//   ★ 규칙을 새로 쓰지 않는다 — 대화는 access_scope.canAccessConversation, 메일은 accessibleAccountIds + 메뉴,
//     노트는 noteCandidateAccess(뽑은 사람 ∨ 주인), 프로젝트는 canSeeProject. 넓히지 않고 모으기만 한다.
//     대화 파일(chatfile, 2026-12-17 · docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11)은 **뽑은 사람만** ∧ 지금도 그 파일을
//     읽음(canAccessFileByLevel) ∧ 파일 살아 있음 — 대표도 아니다(D6·D47: 나만 보기 파일 발췌가 새지 않게). 파일이 사라지면 후보도 안 보인다.
//   ★ 워크스페이스 범위는 출처로 건다 — task_candidates.business_id 는 옛 대화 행에 비어 있다(노트만 직접).
'use strict';
const { Op } = require('sequelize');

const SAFE_CAP = 500;   // 한 워크스페이스 대기 후보 안전 상한 — 넘으면 경고(목록이 잘리는 것을 조용히 넘기지 않는다)

// 출처 — workEvents.candidateSource 와 같은 순서(mail > note > chat > project)
function sourceOf(c) {
  return c.email_thread_id ? 'mail' : c.qnote_session_id ? 'note' : c.source_file_id ? 'chatfile' : c.conversation_id ? 'chat' : 'project';
}

// ── 사람별 문맥 (요청 안 메모) ─────────────────────────────
//   { userId, scope, member(활성 멤버 이상), isAi, mailRead, mailWrite, taskWrite, acctIds:Set }
async function userCtx(memo, userId, businessId) {
  const key = `${businessId}:${userId}`;
  if (memo.users.has(key)) return memo.users.get(key);
  const p = (async () => {
    const { getUserScope, isMemberOrAbove } = require('../middleware/access_scope');
    const { menuAllows } = require('../middleware/menu_permission');
    const { User } = require('../models');
    const u = await User.findByPk(userId, { attributes: ['id', 'platform_role', 'is_ai', 'status'], raw: true });
    if (!u) return { userId, member: false };
    const scope = await getUserScope(u.id, businessId, u.platform_role);
    const member = isMemberOrAbove(scope) && !scope.isAi;
    if (!member) return { userId, member: false, scope };
    const user = { id: u.id, platform_role: u.platform_role };
    const [mailRead, mailWrite, taskWrite] = await Promise.all([
      menuAllows(businessId, user, 'qmail', 'read'),
      menuAllows(businessId, user, 'qmail', 'write'),
      menuAllows(businessId, user, 'qtask', 'write'),
    ]);
    const acctIds = new Set(mailRead ? (await require('./mailIdentity').accessibleAccountIds(businessId, u.id)).map(Number) : []);
    return { userId: u.id, member: true, isAi: !!u.is_ai || u.status === 'deleted', scope, mailRead, mailWrite, taskWrite, acctIds };
  })();
  memo.users.set(key, p);
  return p;
}

function newMemo() { return { users: new Map(), convAccess: new Map(), fileAccess: new Map() }; }

async function fileAccess(memo, ctx, file) {
  const key = `${ctx.userId}:${file.id}`;
  if (!memo.fileAccess.has(key)) {
    memo.fileAccess.set(key, require('../middleware/access_scope').canAccessFileByLevel(ctx.userId, file, ctx.scope));
  }
  return memo.fileAccess.get(key);
}

async function convAccess(memo, ctx, conv) {
  const key = `${ctx.userId}:${conv.id}`;
  if (!memo.convAccess.has(key)) {
    memo.convAccess.set(key, require('../middleware/access_scope').canAccessConversation(ctx.userId, conv, ctx.scope));
  }
  return memo.convAccess.get(key);
}

// 볼 수 있나 — c 는 loadPending 이 붙인 _conv / _thread / _acct 를 가진 행
async function visibleIn(memo, ctx, c) {
  if (!ctx.member) return false;
  const src = sourceOf(c);
  if (src === 'mail') return !!ctx.mailRead && !!c._thread && ctx.acctIds.has(Number(c._thread.account_id));
  if (src === 'note') {
    const me = Number(ctx.userId);
    return Number(c.extracted_by_user_id) === me || Number(c.owner_user_id) === me;
  }
  if (src === 'chatfile') {
    return !!c._file && Number(c.extracted_by_user_id) === Number(ctx.userId) && !!(await fileAccess(memo, ctx, c._file));
  }
  if (src === 'chat') return !!c._conv && convAccess(memo, ctx, c._conv);
  const { canSeeProject } = require('../middleware/access_scope');
  return !!c.project_id && canSeeProject(ctx.scope, c.project_id);
}

// 메뉴·프로젝트 문턱(볼 수 있다는 전제 · R5) — 처리 권한 전체는 authorityOf
function canActIn(ctx, c) {
  if (!ctx.member) return false;
  const src = sourceOf(c);
  if (src === 'mail') return !!ctx.mailWrite;
  if (src === 'note' || src === 'chatfile') return !!ctx.taskWrite;
  const { canSeeProject } = require('../middleware/access_scope');
  const pid = c.project_id || c._conv?.project_id || null;
  // 프로젝트 문(loadProjectOrForbidden): 대표·관리자는 통과, 멤버는 canSeeProject
  if (pid && !canSeeProject(ctx.scope, pid)) return false;
  return true;
}

// ── 워크스페이스의 대기 후보 + 출처 행 ─────────────────────
//   filter: { conversation_id, email_thread_id, qnote_session_id, source_file_id, project_id, ids } · includeHidden
// 후보가 «살아 있는» 출처 — 목록 로더와 후보 제출 문(canSubmitFor)이 같은 조건을 쓴다(보관 대화·안내방·보관/스팸 스레드 제외)
const CONV_ATTRS = ['id', 'business_id', 'project_id', 'client_id', 'channel_type', 'title', 'display_name', 'auto_extract_enabled'];
function liveConvWhere(bid, id) {
  const { notPlatformConversation } = require('../middleware/access_scope');
  return { [Op.and]: [{ business_id: bid, archived_at: null }, notPlatformConversation(), ...(id ? [{ id: Number(id) }] : [])] };
}
function liveThreadWhere(bid, id) {
  return { business_id: bid, status: { [Op.notIn]: ['archived', 'spam'] }, ...(id ? { id: Number(id) } : {}) };
}

async function loadPending(businessId, { includeHidden = false, filter = {}, statusAll = false, anyMail = false } = {}) {
  const { TaskCandidate, Conversation, EmailThread, EmailAccount, Project, Message } = require('../models');
  const bid = Number(businessId);
  const convs = await Conversation.findAll({
    where: liveConvWhere(bid, filter.conversation_id),
    attributes: CONV_ATTRS, raw: true,
  });
  const threads = await EmailThread.findAll({
    // anyMail — 보관한 메일을 직접 열어 둔 패널·처리 문(모아 보는 목록에는 여전히 안 나온다)
    where: anyMail || filter.email_thread_id ? { business_id: bid, ...(filter.email_thread_id ? { id: Number(filter.email_thread_id) } : {}) } : liveThreadWhere(bid),
    attributes: ['id', 'business_id', 'account_id', 'subject', 'status'], raw: true,
  });
  const projs = await Project.findAll({ where: { business_id: bid }, attributes: ['id', 'name'], raw: true });
  const convMap = new Map(convs.map((c) => [c.id, c]));
  const threadMap = new Map(threads.map((t) => [t.id, t]));
  const projMap = new Map(projs.map((p) => [p.id, p]));

  const ors = [];
  const only = (k) => !Object.keys(filter).some((f) => ['conversation_id', 'email_thread_id', 'qnote_session_id', 'source_file_id', 'project_id'].includes(f) && f !== k && filter[f]);
  if (threads.length && only('email_thread_id')) ors.push({ email_thread_id: { [Op.in]: threads.map((t) => t.id) } });
  if (only('qnote_session_id')) ors.push({ business_id: bid, qnote_session_id: filter.qnote_session_id ? Number(filter.qnote_session_id) : { [Op.ne]: null }, email_thread_id: null });
  if (only('source_file_id')) ors.push({ business_id: bid, source_file_id: filter.source_file_id ? Number(filter.source_file_id) : { [Op.ne]: null }, email_thread_id: null, qnote_session_id: null });
  if (convs.length && only('conversation_id')) ors.push({ conversation_id: { [Op.in]: convs.map((c) => c.id) }, email_thread_id: null, qnote_session_id: null, source_file_id: null });
  if (projs.length && only('project_id')) {
    const pids = filter.project_id ? projs.filter((p) => p.id === Number(filter.project_id)).map((p) => p.id) : projs.map((p) => p.id);
    if (pids.length) ors.push({ project_id: { [Op.in]: pids }, conversation_id: null, email_thread_id: null, qnote_session_id: null, source_file_id: null });
  }
  if (!ors.length) return [];
  const where = { [Op.or]: ors };
  if (!statusAll) where.status = 'pending';
  if (!includeHidden) where.hidden_at = null;
  if (filter.ids) where.id = { [Op.in]: filter.ids };
  const rows = await TaskCandidate.findAll({ where, order: [['extracted_at', 'DESC'], ['id', 'DESC']], limit: SAFE_CAP + 1 });
  if (rows.length > SAFE_CAP) console.warn(`[candidateAccess] business ${bid} 대기 후보가 ${SAFE_CAP}건을 넘었다 — 목록이 잘린다`);
  const list = rows.slice(0, SAFE_CAP);

  // 대화 후보의 원문 메시지가 전부 삭제됐으면 뺀다(R2 · 지운 대화를 업무로 다시 끌어올리지 않는다)
  const msgIds = [...new Set(list.filter((c) => sourceOf(c) === 'chat').flatMap((c) => (Array.isArray(c.source_message_ids) ? c.source_message_ids : [])).map(Number).filter(Boolean))];
  let alive = null;
  if (msgIds.length) {
    alive = new Set((await Message.findAll({ where: { id: { [Op.in]: msgIds }, is_deleted: false }, attributes: ['id'], raw: true })).map((m) => m.id));
  }
  const acctIds = [...new Set(threads.map((t) => t.account_id))];
  const accts = acctIds.length ? await EmailAccount.findAll({ where: { id: { [Op.in]: acctIds } }, attributes: ['id', 'owner_user_id', 'responsible_user_id', 'email', 'display_name', 'auto_extract_scope'], raw: true }) : [];
  const acctMap = new Map(accts.map((a) => [a.id, a]));
  // 대화 파일 — 이 워크스페이스의 살아 있는 파일만(휴지통·삭제면 후보도 안 보인다 · Fable 차단 1)
  const fileIds = [...new Set(list.filter((c) => sourceOf(c) === 'chatfile').map((c) => Number(c.source_file_id)).filter(Boolean))];
  const fileMap = new Map();
  if (fileIds.length) {
    const { File } = require('../models');
    const fs = await File.findAll({ where: { id: { [Op.in]: fileIds }, business_id: bid, deleted_at: null } });
    for (const f of fs) fileMap.set(f.id, f);
  }

  const out = [];
  for (const c of list) {
    const src = sourceOf(c);
    if (src === 'chat') {
      c._conv = convMap.get(c.conversation_id) || null;
      if (!c._conv) continue;
      const ids = Array.isArray(c.source_message_ids) ? c.source_message_ids.map(Number).filter(Boolean) : [];
      if (ids.length && alive && !ids.some((id) => alive.has(id))) continue;
    } else if (src === 'chatfile') {
      c._file = fileMap.get(Number(c.source_file_id)) || null;
      if (!c._file) continue;
    } else if (src === 'mail') {
      c._thread = threadMap.get(c.email_thread_id) || null;
      if (!c._thread) continue;
      c._acct = acctMap.get(c._thread.account_id) || null;
    }
    c._project = c.project_id ? projMap.get(c.project_id) || null : (c._conv?.project_id ? projMap.get(c._conv.project_id) || null : null);
    c._source = src;
    out.push(c);
  }
  return out;
}

// ── 정리 책임자 (R3) ──────────────────────────────────────
async function wsStaff(memo, businessId) {
  const key = `staff:${businessId}`;
  if (memo.users.has(key)) return memo.users.get(key);
  const p = (async () => {
    const { BusinessMember, Business } = require('../models');
    const rows = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, user_id: { [Op.ne]: null }, role: { [Op.in]: ['owner', 'admin', 'member'] } }, attributes: ['user_id', 'role'], raw: true });
    const biz = await Business.findByPk(businessId, { attributes: ['owner_id'], raw: true });
    const all = [...new Set(rows.map((r) => Number(r.user_id)))];
    const admins = new Set(rows.filter((r) => r.role === 'owner' || r.role === 'admin').map((r) => Number(r.user_id)));
    if (biz?.owner_id && all.includes(Number(biz.owner_id))) admins.add(Number(biz.owner_id));
    return { all, admins: [...admins] };
  })();
  memo.users.set(key, p);
  return p;
}

async function eligible(memo, businessId, userId, c) {
  if (!userId) return false;
  const ctx = await userCtx(memo, Number(userId), businessId);
  if (!ctx.member || ctx.isAi) return false;
  return (await visibleIn(memo, ctx, c)) && canActIn(ctx, c);
}

async function firstEligible(memo, businessId, c, stages) {
  for (const stage of stages) {
    const ids = [...new Set((await (typeof stage === 'function' ? stage() : stage)).map(Number).filter(Boolean))];
    const ok = [];
    for (const id of ids) if (await eligible(memo, businessId, id, c)) ok.push(id);
    if (ok.length) return ok;
  }
  return [];
}

// 후보 하나의 정리 책임자 — { ids, basis }. basis = 왜 그 사람인가(화면 문구 candidate.basis.*).
//   2026-12-28 Irene «담당 없으면 PM·관리자에게만 · 확실할 때만 당사자» (docs/CANDIDATE_OWNER_DESIGN.md · Fable 설계 2절)
//   ★ «볼 수 있는 전원» 마지막 단계는 없앴다. 여럿에게 가는 것은 권한자가 구조상 없을 수 있는 두 곳뿐 —
//     관리자가 참여하지 않은 사적 방(참여자) · 책임자도 관리자도 못 보는 공용 메일함(그 메일함 사용자).
//   ★ 대표가 못 보는 사적 방의 후보를 대표에게 보내지 않는다(eligible 이 visibleIn 을 본다).
async function pmIdsOf(memo, projectId) {
  const key = `pm:${projectId}`;
  if (!memo.users.has(key)) {
    const { ProjectMember } = require('../models');
    memo.users.set(key, ProjectMember.findAll({ where: { project_id: projectId, is_pm: true }, attributes: ['user_id'], raw: true })
      .then((rows) => rows.map((r) => Number(r.user_id)).filter(Boolean)));
  }
  return memo.users.get(key);
}
const projectIdOf = (c) => c.project_id || c._conv?.project_id || null;

async function triageOf(memo, businessId, c) {
  const staff = await wsStaff(memo, businessId);
  const src = c._source || sourceOf(c);
  const stages = [];
  if (c.guessed_assignee_user_id) {
    // 자기가 뽑아 자기 앞으로 둔 것(Cue 에이전트 제출 포함)은 «지목» 이 아니라 «내가 뽑음» 이다
    const self = Number(c.guessed_assignee_user_id) === Number(c.extracted_by_user_id);
    stages.push([self ? 'extractor' : 'assignee', [c.guessed_assignee_user_id]]);
  }
  if (src === 'note' || src === 'chatfile') {
    stages.push(['extractor', [c.extracted_by_user_id || (src === 'note' ? c.owner_user_id : null)]]);
  } else if (src === 'mail') {
    const a = c._acct;
    if (a && a.owner_user_id) stages.push(['mailOwner', [a.owner_user_id]]);
    else {
      if (a && a.responsible_user_id) stages.push(['mailResponsible', [a.responsible_user_id]]);
      stages.push(['admin', staff.admins]);
      stages.push(['mailboxUsers', staff.all]);
    }
  } else {
    const conv = c._conv;
    const pid = projectIdOf(c);
    const { isPrivateConversation } = require('../middleware/access_scope');
    if (pid) {
      stages.push(['pm', () => pmIdsOf(memo, pid)]);
      stages.push(['admin', staff.admins]);
    } else if (conv && (await isPrivateConversation(conv))) {
      const parts = async () => {
        const { ConversationParticipant } = require('../models');
        return (await ConversationParticipant.findAll({ where: { conversation_id: conv.id }, attributes: ['user_id'], raw: true })).map((r) => Number(r.user_id));
      };
      stages.push(['extractor', async () => (await parts()).filter((id) => id === Number(c.extracted_by_user_id))]);
      stages.push(['admin', async () => (await parts()).filter((id) => staff.admins.includes(id))]);
      stages.push(['participants', parts]);
    } else {
      stages.push(['admin', staff.admins]);   // 고객방(프로젝트 없음)
    }
  }
  for (const [basis, people] of stages) {
    const ids = await firstEligible(memo, businessId, c, [people]);
    if (ids.length) return { ids, basis };
  }
  return { ids: [], basis: null };
}
async function triageOwnersOf(memo, businessId, c) { return (await triageOf(memo, businessId, c)).ids; }

// 이 사람이 이 후보를 처리할 권한이 있나 (2026-12-28 — 옛 «볼 수 있으면 누구나 처리» 를 바꿈)
//   = 볼 수 있고 메뉴 쓰기가 있고(canActIn) ∧ (정리 책임자 ∨ 직접 뽑은 사람 ∨ 윗단계 권한자).
//   윗단계 권한자 = 대표·관리자 · 그 프로젝트 PM · 메일함 주인·책임자 · 노트 주인.
//   → { owners, basis, role: 'owner' | 'oversee' | null }
async function authorityOf(memo, businessId, ctx, c) {
  const { ids: owners, basis } = await triageOf(memo, businessId, c);
  const me = Number(ctx.userId);
  if (!canActIn(ctx, c)) return { owners, basis, role: null };
  if (owners.includes(me)) return { owners, basis, role: 'owner' };
  const pid = projectIdOf(c);
  const over = require('../middleware/access_scope').isWorkspaceAdmin(ctx.scope)
    || Number(c.extracted_by_user_id) === me || Number(c.owner_user_id) === me
    || (c._acct && [c._acct.owner_user_id, c._acct.responsible_user_id].map(Number).includes(me))
    || (!!pid && (await pmIdsOf(memo, pid)).includes(me));
  return { owners, basis, role: over ? 'oversee' : null };
}

// ── 공개 함수 ─────────────────────────────────────────────
// 목록 — scope 'mine'(내가 정리할 것) | 'all'(내가 볼 수 있는 전부). 각 행에 can_act · triage_owner_ids · mine.
async function listFor(user, businessId, { scope = 'mine', filter = {}, includeHidden = false, memo = newMemo() } = {}) {
  const bid = Number(businessId);
  const me = await userCtx(memo, Number(user.id), bid);
  if (!me.member) return [];
  const rows = await loadPending(bid, { includeHidden, filter });
  const out = [];
  for (const c of rows) {
    if (!(await visibleIn(memo, me, c))) continue;
    const a = await authorityOf(memo, bid, me, c);
    const mine = !!a.role && a.owners.includes(Number(user.id));
    if (scope === 'mine' && !mine) continue;
    c._owners = a.owners;
    c._basis = a.basis;
    c._role = a.role;
    c._mine = mine;
    c._can_act = !!a.role;
    out.push(c);
  }
  return out;
}

// 이미 고른 행(출처 패널의 목록 — 상태 무관)에서 «내가 처리할 권한이 있는 것» 만 남겨 JSON 으로(표시 칸 포함).
//   남이 정리할 후보는 패널에 개수 한 줄로만 보인다(GET /api/task-candidates?scope=others · Fable 설계 3절).
async function authorizedJson(user, businessId, rows, memo = newMemo()) {
  const bid = Number(businessId);
  const ctx = await userCtx(memo, Number(user.id), bid);
  if (!ctx.member || !rows.length) return [];
  const loaded = new Map((await loadPending(bid, { includeHidden: true, statusAll: true, anyMail: true, filter: { ids: rows.map((r) => r.id) } })).map((c) => [c.id, c]));
  const out = [];
  for (const r of rows) {
    const c = loaded.get(r.id);
    if (!c || !(await visibleIn(memo, ctx, c))) continue;
    const a = await authorityOf(memo, bid, ctx, c);
    if (!a.role) continue;
    c._owners = a.owners; c._basis = a.basis; c._role = a.role;
    out.push([r, c]);
  }
  const names = await ownerNames(bid, out.map(([, c]) => c));
  return out.map(([r, c]) => ({ ...r.toJSON(), ...triageFields(c, names) }));
}

async function ownerNames(businessId, cands) {
  const ids = new Set();
  for (const c of cands) { if (c.guessed_assignee_user_id) ids.add(c.guessed_assignee_user_id); for (const o of c._owners || []) ids.add(o); }
  if (!ids.size) return new Map();
  const nm = await require('./displayName').getMemberNameMap(businessId, [...ids]);
  const out = new Map([...nm.entries()].map(([k, v]) => [Number(k), v.name || null]));
  // 워크스페이스 별명이 없는 사람은 계정 이름 — 비워 두면 «정리: OOO» 가 통째로 빠진다(2026-12-28 실측)
  const miss = [...ids].map(Number).filter((id) => !out.get(id));
  if (miss.length) for (const u of await require('../models').User.findAll({ where: { id: { [Op.in]: miss } }, attributes: ['id', 'name'], raw: true })) out.set(Number(u.id), u.name);
  return out;
}
// 카드 머리줄 «왜 내 것인가» 재료 — 문구는 화면(candidate.basis.*)이 고른다
function triageFields(c, nameMap = new Map()) {
  return {
    my_role: c._role || null,
    triage_basis: c._basis || null,
    triage_owner_ids: c._owners || [],
    triage_owner_names: (c._owners || []).map((id) => nameMap.get(Number(id))).filter(Boolean),
    triage_owners: (c._owners || []).map((id) => ({ id: Number(id), name: nameMap.get(Number(id)) || null })),
  };
}

async function mineFor(user, businessId, opts = {}) {
  return listFor(user, businessId, { ...opts, scope: 'mine' });
}

// 후보 하나의 워크스페이스 — 출처로 해석(행의 business_id 는 옛 대화 행에 비어 있다)
async function businessOf(c) {
  const { Conversation, EmailThread, Project } = require('../models');
  const src = sourceOf(c);
  if (src === 'mail') return (await EmailThread.findByPk(c.email_thread_id, { attributes: ['business_id'], raw: true }))?.business_id || null;
  if (src === 'note' || src === 'chatfile') return c.business_id || null;
  if (src === 'chat') return (await Conversation.findByPk(c.conversation_id, { attributes: ['business_id'], raw: true }))?.business_id || null;
  if (c.project_id) return (await Project.findByPk(c.project_id, { attributes: ['business_id'], raw: true }))?.business_id || null;
  return null;
}

// 처리 문턱 — 통과면 null, 막히면 { code, message }. 못 보는 후보는 없는 것과 같은 404, 볼 수 있지만 못 쓰면 403.
//   상태(pending 여부)는 서비스가 트랜잭션 안에서 본다(409).
async function actError(user, cand, memo = newMemo()) {
  if (!cand) return { code: 404, message: 'candidate_not_found' };
  const bid = await businessOf(cand);
  if (!bid) return { code: 400, message: 'candidate_unowned' };
  const rows = await loadPending(bid, { includeHidden: true, statusAll: true, anyMail: true, filter: { ids: [cand.id] } });
  const c = rows[0];
  if (!c) return { code: 404, message: 'candidate_not_found' };
  const ctx = await userCtx(memo, Number(user.id), bid);
  if (!ctx.member) return ctx.scope?.isClient ? { code: 403, message: 'forbidden' } : { code: 404, message: 'candidate_not_found' };
  if (!(await visibleIn(memo, ctx, c))) return { code: 404, message: 'candidate_not_found' };
  if (!canActIn(ctx, c)) return { code: 403, message: 'menu_forbidden' };
  if (!(await authorityOf(memo, bid, ctx, c)).role) return { code: 403, message: 'not_triage_owner' };
  return null;
}

// 목록 응답 한 행 — 제목·설명은 볼 수 있는 사람에게만 가므로 그대로. 내부 칸(_x)은 싣지 않는다.
function serialize(c, nameMap = new Map(), similar = null) {
  const j = typeof c.toJSON === 'function' ? c.toJSON() : { ...c };
  for (const k of Object.keys(j)) if (k.startsWith('_')) delete j[k];
  const src = c._source || sourceOf(c);
  const label = src === 'mail' ? (c._thread?.subject || null)
    : src === 'chat' ? (c._conv?.display_name || c._conv?.title || null)
      : src === 'chatfile' ? (c._file?.file_name || null) : null;
  return {
    ...j,
    source: src,
    source_label: label,
    project_name: c._project?.name || null,
    can_act: !!c._can_act,
    mine: !!c._mine,
    ...triageFields(c, nameMap),
    guessed_assignee: c.guessed_assignee_user_id ? { id: c.guessed_assignee_user_id, name: nameMap.get(Number(c.guessed_assignee_user_id)) || null } : null,
    similar_task: similar,
  };
}

// 제출 자격 — Cue 에이전트가 «이 출처로 후보를 내도 되나»(docs/cue-agent/STAGE3_DESIGN.md §2-1 · Fable B1).
//   새 판정을 만들지 않는다: 같은 로더 조건(살아 있는 출처) + visibleIn + canActIn 을 «제출자가 정리 책임자인 가상의 후보» 에 걸고,
//   정리 책임자 계산(triageOwnersOf)이 제출자 한 사람이어야 한다 — 아니면 그 후보는 조용히 남의 확인 필요로 떨어진다.
//   source: { kind:'mail', email_thread_id } | { kind:'chat', conversation_id } → { ok, conv?, thread?, acct?, project_id } | { ok:false }
async function canSubmitFor(user, businessId, source, memo = newMemo()) {
  const { Conversation, EmailThread, EmailAccount } = require('../models');
  const bid = Number(businessId);
  const me = await userCtx(memo, Number(user.id), bid);
  if (!me.member || me.isAi) return { ok: false };
  const c = { extracted_by_user_id: Number(user.id), guessed_assignee_user_id: Number(user.id) };
  if (source.kind === 'mail') {
    const t = await EmailThread.findOne({ where: liveThreadWhere(bid, source.email_thread_id), attributes: ['id', 'business_id', 'account_id', 'subject', 'status', 'project_id', 'client_id'], raw: true });
    if (!t) return { ok: false };
    c.email_thread_id = t.id; c.project_id = t.project_id || null; c._thread = t;
    c._acct = await EmailAccount.findByPk(t.account_id, { attributes: ['id', 'owner_user_id', 'responsible_user_id', 'email', 'display_name', 'auto_extract_scope'], raw: true });
  } else if (source.kind === 'chat') {
    const conv = await Conversation.findOne({ where: liveConvWhere(bid, source.conversation_id), attributes: CONV_ATTRS, raw: true });
    if (!conv) return { ok: false };
    c.conversation_id = conv.id; c.project_id = conv.project_id || null; c._conv = conv;
  } else return { ok: false };
  c._source = sourceOf(c);
  if (!(await visibleIn(memo, me, c)) || !canActIn(me, c)) return { ok: false };
  const owners = await triageOwnersOf(memo, bid, c);
  if (owners.length !== 1 || owners[0] !== Number(user.id)) return { ok: false };
  return { ok: true, conv: c._conv || null, thread: c._thread || null, acct: c._acct || null, project_id: c.project_id };
}

// 자동으로 뽑힌 후보의 «그 자동 설정» (2026-12-14 Irene «어디서 자동으로 가져온 건지 · 설정은 어디서 자동인지 · 자동→수동»)
//   자동 = extracted_by_user_id 가 비어 있음(대화 스케줄러·메일 자동 추출이 userId null 로 뽑는다). 노트·프로젝트는 사람이 뽑는다 → null.
//   설정을 바꾸는 문은 원래 화면의 문 그대로(대화 PATCH /api/projects/conversations/:id · 메일 PUT …/email-accounts/:id) — 여기는 읽기만.
//   can_change 는 화면 단추를 보일지 고르는 힌트일 뿐, 판정은 그 문이 다시 한다.
function autoSourceOf(c, user, { isAdmin = false } = {}) {
  if (c.extracted_by_user_id != null) return null;
  const src = c._source || sourceOf(c);
  if (src === 'chat' && c._conv) {
    return { kind: 'chat', id: c._conv.id, name: c._conv.display_name || c._conv.title || null,
      auto_on: !!c._conv.auto_extract_enabled, scope: null, can_change: true };
  }
  if (src === 'mail' && c._acct) {
    const personal = c._acct.owner_user_id != null;
    return { kind: 'mail', id: c._acct.id, name: c._acct.display_name || c._acct.email || null,
      auto_on: (c._acct.auto_extract_scope || 'off') !== 'off', scope: c._acct.auto_extract_scope || 'off', personal,
      can_change: personal ? Number(c._acct.owner_user_id) === Number(user.id) : !!isAdmin };
  }
  return null;
}

module.exports = { liveConvWhere, liveThreadWhere, canSubmitFor, autoSourceOf, sourceOf, newMemo, loadPending, listFor, mineFor, authorizedJson, ownerNames, authorityOf, userCtx, visibleIn, actError, businessOf, triageOwnersOf, serialize, SAFE_CAP };
