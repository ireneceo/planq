// AI 에이전트 도구 — 업무·메모·맥락 (#439 milestone 1, 설계 §6.2).
//
//   읽기는 기존 술어(taskListWhere·canAccessTask·메뉴 Layer), 쓰기는 **행동 계층**(task_actions)만 지난다.
//   이 파일은 모델에 create/update/destroy 를 직접 부르지 않는다(가드 agentsurface).
//   신원·범위는 principal(토큰)에서만 — 입력에 workspace/user id 칸이 없다.
const { Op } = require('sequelize');
const { sequelize } = require('../../../config/database');
const { z } = require('zod');
const { err, fromActionFailure, forbiddenFieldsError, bodyLockedError } = require('../errors');
const { taskItem, noteItem } = require('../serialize');

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
// 만든 경로 표시(provenance) — 앱 안 Cue 는 'cue', 외부 AI 앱은 'agent'(화면 배지가 이 값을 읽는다)
const viaOf = (p) => (p.provider === 'cue' ? 'cue' : 'agent');
const OPEN = ['not_started', 'waiting', 'in_progress', 'reviewing', 'revision_requested', 'done_feedback'];

function validDate(s) {
  if (!s) return true;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;   // 2월 31일 같은 값 거절
}

async function scopeOf(p) {
  const { getUserScope } = require('../../../middleware/access_scope');
  return getUserScope(p.userId, p.businessId, p.platformRole);
}

// 메뉴 Layer — 화면에서 안 보이는 메뉴를 AI 로 보면 안 된다(설계 §5.5). 판정은 services/agent/menu 한 벌.
const { assertMenu } = require('../menu');
const { parsePage, pageOf, clip } = require('../page');
const { plainToHtml } = require('../markdown');
const tmd = require('../taskMarkdown');
const cfg = require('../../agent_oauth/config');
// 보안등급 — 문서·Q info 도구(content.js)와 같은 판정·같은 안내
const { blocksExternalShare } = require('../../securityLevel');
const RESTRICTED_NOTE = 'This item has a security level (internal/confidential) that keeps its contents inside PlanQ. Open it in PlanQ to read it.';

const TASK_INCLUDE = () => {
  const { User, Project, Client } = require('../../../models');
  return [
    { model: User, as: 'assignee', attributes: ['id', 'name'], required: false },
    { model: User, as: 'requester', attributes: ['id', 'name'], required: false },
    { model: Project, attributes: ['id', 'name'], required: false },
    { model: Client, attributes: ['id', 'display_name', 'company_name'], required: false },
  ];
};

async function shapeTasks(rows, businessId) {
  const { applyMemberDisplayName } = require('../../displayName');
  const js = rows.map((r) => r.toJSON());
  await applyMemberDisplayName(js, businessId, ['assignee', 'requester']);
  return js.map(taskItem);
}

/** 범위 안의 업무 하나 — 없으면 NOT_FOUND(남의 워크스페이스 id 의 존재 여부를 흘리지 않는다), 못 보면 PERMISSION_DENIED. */
async function loadTask(p, taskId, scope) {
  const { Task } = require('../../../models');
  const { canAccessTask } = require('../../../middleware/access_scope');
  const t = await Task.findOne({ where: { id: taskId, business_id: p.businessId }, include: TASK_INCLUDE() });
  if (!t) throw err('NOT_FOUND', 'task_not_found');
  if (!(await canAccessTask(p.userId, t, scope))) throw err('PERMISSION_DENIED', 'forbidden');
  return t;
}

const escLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// ── get_context ─────────────────────────────────────────────
//   M3-a(설계 §4.1) — 날짜는 **사용자 시간대**(users.timezone, 없으면 워크스페이스)로 푼다. 사람이 «오늘» 이라고 말할 때의
//   기준은 그 사람이 사는 시간대다. 연결이 무엇을 볼 수 있는지(granted)도 같이 알려 준다 — 모델이 메일 권한 없이 메일을 찾다
//   헤매지 않게.
function validTz(tz) {
  if (!tz) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function localParts(tz, now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now).reduce((a, x) => ({ ...a, [x.type]: x.value }), {});
  const hh = parts.hour === '24' ? '00' : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday: String(parts.weekday || '').toLowerCase(), local: `${parts.year}-${parts.month}-${parts.day}T${hh}:${parts.minute}` };
}

async function getContext(p) {
  const { Business, User } = require('../../../models');
  const { getMemberNameMap } = require('../../displayName');
  const biz = await Business.findByPk(p.businessId, { attributes: ['id', 'name', 'brand_name', 'timezone'] });
  const u = await User.findByPk(p.userId, { attributes: ['id', 'name', 'timezone'] });
  const names = await getMemberNameMap(p.businessId, [p.userId]).catch(() => new Map());
  const wsTz = validTz(biz?.timezone) ? biz.timezone : 'Asia/Seoul';
  const userTz = validTz(u?.timezone) ? u.timezone : wsTz;
  const now = new Date();
  const lp = localParts(userTz, now);
  const scopes = p.scopes || [];
  let mailCount = null;
  if (scopes.includes('mail:read')) {
    const { accessibleAccountIds } = require('../../mailIdentity');
    mailCount = (await accessibleAccountIds(p.businessId, p.userId)).length;
  }
  return {
    user: { user_id: p.userId, name: names.get(p.userId)?.name || u?.name || null, timezone: userTz },
    workspace: { workspace_id: p.businessId, business_id: p.businessId, name: biz?.brand_name || biz?.name || null, timezone: wsTz },
    today: lp.date,
    weekday: lp.weekday,
    now_local: lp.local,
    now_iso: now.toISOString(),
    granted: {
      write: scopes.some((x) => cfg.WRITE_SCOPES.includes(x)),
      mail: scopes.includes('mail:read'),
      mail_drafts: scopes.includes('mail_drafts:write'),
    },
    mail_accounts_count: mailCount,
    // 일정 분류 이름(2026-11-27) — create_event/update_event 의 category 에 넣을 수 있는 값. 일정 권한이 있는 연결만
    ...(scopes.some((x) => x.startsWith('schedule:')) ? { event_categories: await (async () => {
      const CC = require('../../calendarCategories');
      return (await CC.list(p.businessId)).map((r) => CC.displayName(r));
    })() } : {}),
    // 낡은 연결(2026-10-21) — 연결한 뒤 PlanQ 에 새 기능이 생겼는데 이 연결엔 빠져 있으면 무엇이 생기는지·어떻게 다시 연결하는지.
    //   말하는 빈도(대화당 한 번)는 note 와 MCP instructions 가 정한다 — 서버는 상태만 준다. 앱 안 Cue 는 연결이 아니라 해당 없음.
    ...(p.provider !== 'cue' ? { connection: (() => {
      const adv = require('../../agent_oauth/grants').reconnectAdvice(p);
      if (!adv) return { up_to_date: true };
      return {
        up_to_date: false, ...adv,
        note_for_assistant: 'PlanQ gained abilities after this connection was approved. Once in this conversation, briefly and naturally (e.g. at the end of your first answer, or when the user asks for one of these), tell the user in their language what they would be able to do and how to reconnect. Recommend it; do not block or delay what they asked. Everything they could do before still works.',
      };
    })() } : {}),
    // 여러 워크스페이스(2026-10-15) — 외부 앱 연결만. 몇 곳이 허용됐고 생략하면 어디인지(목록은 list_workspaces)
    ...(p.provider !== 'cue' && p.grantId ? await (async () => {
      const { AgentGrant } = require('../../../models');
      const { workspaceIdsOf } = require('../../agent_oauth/grants');
      const g = await AgentGrant.findByPk(p.grantId, { attributes: ['id', 'business_id', 'extra_business_ids'] });
      return { workspaces: { count: g ? workspaceIdsOf(g).length : 1, default_workspace_id: p.defaultBusinessId || p.businessId } };
    })() : {}),
  };
}

// ── search_tasks ────────────────────────────────────────────
async function searchTasks(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const { Task } = require('../../../models');
  const { taskListWhere } = require('../../../middleware/access_scope');
  const scope = await scopeOf(p);
  const base = await taskListWhere(p.userId, p.businessId, scope);
  if (!base) throw err('PERMISSION_DENIED', 'no_task_access');
  if (!validDate(a.due_from) || !validDate(a.due_to)) throw err('VALIDATION_ERROR', 'invalid_date', { fields: { due_from: a.due_from, due_to: a.due_to } });
  const conds = [base];
  // role(2026-11-05) — «내 승인 기다리는 것»·«내가 맡긴 일» 은 담당자 축으로 답할 수 없었다(assignee 만 있었다).
  //   requester = 내가 요청한 업무 · reviewer = 내가 컨펌자이고 아직 내 확인을 기다리는 업무(확인 단계 + 내 상태 pending —
  //   화면 확인필요와 같은 술어: services/reviewStage). role 을 주면 assignee 기본값(me)을 걸지 않는다.
  const role = a.role || null;
  if (role === 'requester') conds.push({ request_by_user_id: p.userId });
  else if (role === 'reviewer') {
    const { TaskReviewer } = require('../../../models');
    const rv = await TaskReviewer.findAll({ where: { user_id: p.userId, state: 'pending' }, attributes: ['task_id'] });
    conds.push({ id: { [Op.in]: rv.length ? rv.map((x) => x.task_id) : [0] } }, require('../../reviewStage').stageWhere('reviewing'));
  }
  const assignee = a.assignee === undefined ? (role ? 'anyone' : 'me') : a.assignee;
  if (assignee === 'me') conds.push({ assignee_id: p.userId });
  else if (typeof assignee === 'number') conds.push({ assignee_id: assignee });
  const status = a.status || 'open';
  if (status === 'open') conds.push({ status: { [Op.in]: OPEN } });
  else if (status === 'done') conds.push({ status: 'completed' });
  else if (status === 'overdue') {
    const ctx = await getContext(p);
    conds.push({ status: { [Op.in]: OPEN } }, { due_date: { [Op.lt]: ctx.today } });
  }
  if (a.due_from) conds.push({ due_date: { [Op.gte]: a.due_from } });
  if (a.due_to) conds.push({ due_date: { [Op.lte]: a.due_to } });
  if (a.project_id) conds.push({ project_id: a.project_id });
  if (a.client_id) conds.push({ client_id: a.client_id });
  if (a.updated_since) {
    const { userTz, parseAgentTime } = require('../datetime');   // 오프셋 없는 값은 사용자 시간대(2026-11-05)
    const d = parseAgentTime(a.updated_since, 'updated_since', await userTz(p));
    conds.push({ updated_at: { [Op.gte]: d } });
  }
  const q = String(a.query || '').normalize('NFC').trim();
  if (q) {
    const like = `%${escLike(q)}%`;
    // 설명 검색은 일반 등급만 — 보안등급 업무 본문을 검색으로 캐묻는 통로를 닫는다(get_task 가 본문을 안 주는 것과 같은 선)
    conds.push({ [Op.or]: [{ title: { [Op.like]: like } }, { [Op.and]: [{ description: { [Op.like]: like } }, { security_level: 'general' }] }] });
  }
  // 이어지는 업무 칩 거르기(docs/TASK_BATON_DESIGN.md §7) — 계산 값이라 후보 id 로 좁힌다
  if (a.sequence_state) conds.push({ id: { [Op.in]: await require('./task_baton').idsWithState(p, a.sequence_state) } });
  const pg = parsePage(a);
  // 권한 조건은 Op.and 안에 — 최상위 키로 두면 뒤 필터가 덮어쓴다(memory feedback_scope_where_top_key_overwritten)
  const { rows, count } = await Task.findAndCountAll({
    where: { [Op.and]: conds }, include: TASK_INCLUDE(),
    // 마감 없는 업무를 뒤로(MySQL 은 오름차순에서 NULL 이 먼저 — 첫 페이지가 마감 없는 업무로 찼다)
    order: [[sequelize.literal('`Task`.`due_date` IS NULL'), 'ASC'], ['due_date', 'ASC'], ['updated_at', 'DESC'], ['id', 'DESC']], limit: pg.pageSize, offset: pg.offset, distinct: true,
  });
  return pageOf(await require('./task_baton').attachSequenceStates(p, await shapeTasks(rows, p.businessId)), count, pg);
}

// ── get_task ────────────────────────────────────────────────
//   M3-a(설계 §4.3) — 설명 전체(≤8,000 + truncated) · 첨부 메타 · 출처(메일·채팅) · 관련 업무 · 최근 메모 3 + 더 있나.
//   2026-10-27 Fable — 설명·결과물은 **Markdown** 으로 준다(쓰기와 같은 문법). 쓰기 한도(20000자)까지 자르지 않는다:
//   잘린 것을 고쳐 교체하면 뒷부분이 소리 없이 사라진다. 더 긴 칸은 잘라 주고 교체를 거절한다(too_long_to_replace_use_app).
const FIELD_MD_MAX = 20000;

/** 업무 칸(HTML·옛 평문) → AI 에게 줄 Markdown + 못 옮긴 서식(lossy). 조회·수정·덧붙이기 응답이 같은 함수. */
function fieldMd(html) {
  if (!html) return { markdown: '', lossy: [] };
  return tmd.fromHtml(plainToHtml(html));
}
/** 응답 칸 묶음 — { <key>, <key>_total_chars, <key>_lossy, <key>_lossy_reasons? } + description_format */
function fieldsOut(t, keys) {
  const out = { description_format: 'markdown' };
  const truncated = [];
  // 보안등급 업무 — 조회·수정·덧붙이기 응답 어디서도 본문을 싣지 않는다(이 함수 한 곳에서)
  if (blocksExternalShare(t)) {
    for (const k of keys) out[k] = null;
    out.restricted = true;
    out.note = RESTRICTED_NOTE;
    return { out, truncated };
  }
  for (const k of keys) {
    const { markdown, lossy } = fieldMd(t[k]);
    const c = clip(markdown, FIELD_MD_MAX);
    out[k] = markdown ? c.text : null;
    out[`${k}_total_chars`] = c.total;
    out[`${k}_lossy`] = lossy.length > 0;
    if (lossy.length) out[`${k}_lossy_reasons`] = lossy;
    if (c.cut) truncated.push(k);
  }
  return { out, truncated };
}

/** 쓰기 입력 공통 검사 — 원시 HTML 은 받지 않는다(update_task·append_to_task·create_task 한 함수). */
function assertMarkdownInput(a, keys) {
  for (const k of keys) {
    if (a[k] !== undefined && a[k] !== null && tmd.looksLikeHtml(a[k])) {
      throw err('VALIDATION_ERROR', 'html_not_accepted', { field: k, hint: `Send ${k} as Markdown (the format get_task returns), not HTML. Tags like <p> or <ul> would be saved as literal text. To write a literal "<", escape it as "\\<" or put it in \`code\`.` });
    }
  }
}

/** 교체 전 판정 — 실행·미리보기 같은 함수. 못 본 서식(lossy)·잘려서 다 못 본 칸은 교체하지 않는다. */
function assertReplaceable(t, a) {
  // 본문을 못 본 채 통째로 바꾸면 안 된다 — 보안등급 업무는 AI 가 본문을 받지 않는다
  if (blocksExternalShare(t) && (a.description !== undefined || a.body !== undefined)) {
    throw err('CONFLICT', 'restricted_use_app', { hint: RESTRICTED_NOTE + ' Its description/result cannot be replaced through this connection. Use append_to_task to add, or ask the user to edit it in PlanQ.' });
  }
  for (const k of ['description', 'body']) {
    if (a[k] === undefined || !t[k]) continue;
    const { markdown, lossy } = fieldMd(t[k]);
    if (markdown.length > FIELD_MD_MAX) {
      throw err('CONFLICT', 'too_long_to_replace_use_app', { field: k, hint: `This ${k} is longer than ${FIELD_MD_MAX} characters, so you could not have seen all of it. Nothing was changed. Use append_to_task to add, or ask the user to edit it in PlanQ.` });
    }
    if (lossy.length) {
      throw err('CONFLICT', 'lossy_use_append_or_app', { field: k, lossy_reasons: lossy, hint: `This ${k} has formatting that Markdown cannot carry (${lossy.join(', ')}), so replacing it would erase that. Nothing was changed. Use append_to_task to add, or ask the user to edit it in PlanQ.` });
    }
  }
}

async function taskExtras(p, t, scope) {
  const { TaskAttachment, TaskLink, Task } = require('../../../models');
  // 첨부 — 업무 자체에 붙은 것만(댓글 첨부는 그 댓글의 공개 범위를 따라야 하므로 여기 싣지 않는다). 바이트·경로는 내보내지 않는다.
  const atts = await TaskAttachment.findAll({
    where: { task_id: t.id, business_id: p.businessId, comment_id: null },
    attributes: ['id', 'context', 'original_name', 'file_size', 'mime_type', 'post_id', 'created_at'],
    order: [['id', 'ASC']], limit: 50,
  });
  // 문서 첨부는 지금 그 문서를 볼 수 있을 때만 — 첨부 목록 화면(routes/task_attachments)과 같은 선(D102)
  const postIds = [...new Set(atts.map((x) => x.post_id).filter(Boolean))];
  const readable = new Set();
  if (postIds.length) {
    const { Post } = require('../../../models');
    const { canReadPost } = require('../../postAccess');
    const me = { id: p.userId, platform_role: p.platformRole };
    for (const post of await Post.findAll({ where: { id: postIds, business_id: p.businessId } })) if (await canReadPost(me, post)) readable.add(post.id);
  }
  const shown = atts.filter((x) => !x.post_id || readable.has(x.post_id));
  const links = await TaskLink.findAll({ where: { [Op.or]: [{ task_a_id: t.id }, { task_b_id: t.id }] }, attributes: ['task_a_id', 'task_b_id', 'link_type'], limit: 50 });
  const otherIds = links.map((l) => (l.task_a_id === t.id ? l.task_b_id : l.task_a_id));
  let related = [];
  if (otherIds.length) {
    const { taskListWhere } = require('../../../middleware/access_scope');
    const base = await taskListWhere(p.userId, p.businessId, scope);
    if (base) {
      const rows = await Task.findAll({ where: { [Op.and]: [base, { business_id: p.businessId }, { id: { [Op.in]: otherIds } }] }, attributes: ['id', 'title', 'status'] });
      related = rows.map((r) => ({ task_id: r.id, title: r.title, status: r.status, url: `${cfg.APP_URL}/tasks?task=${r.id}` }));
    }
  }
  let source = null;
  if (t.email_thread_id) source = { kind: 'mail', thread_id: t.email_thread_id, message_id: t.source_email_message_id || null, url: `${cfg.APP_URL}/mail?thread=${t.email_thread_id}` };
  else if (t.conversation_id) source = { kind: 'chat', conversation_id: t.conversation_id, url: `${cfg.APP_URL}/talk?conv=${t.conversation_id}` };
  return {
    attachments: shown.map((x) => ({ attachment_id: x.id, context: x.context, name: x.original_name || null, size_bytes: x.file_size ?? null, mime_type: x.mime_type || null, post_id: x.post_id || null })),
    related_tasks: related,
    source,
  };
}

async function getTask(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const scope = await scopeOf(p);
  const t = await loadTask(p, a.task_id, scope);
  const [item] = await shapeTasks([t], p.businessId);
  // 보안등급(내부·기밀) 업무는 본문(설명·결과물·메모)을 외부 AI 로 내보내지 않는다 — 문서·Q info 와 같은 선(2026-12-01).
  //   제목·상태·날짜·사람은 그대로(무엇이 있는지는 알아야 일정·배정을 도울 수 있다).
  const restricted = blocksExternalShare(t);
  const notes = restricted ? { items: [], truncated: false } : await listNotes(p, t, 3);
  const f = fieldsOut(t, ['description', 'body']);   // 보안등급이면 이 함수가 본문을 비운다
  const extras = await taskExtras(p, t, scope);
  return {
    task: {
      ...item,
      ...f.out,
      ...(restricted ? { security_level: t.security_level } : {}),
      truncated_fields: f.truncated,
      ...extras,
      watchers: await require('./task_watchers').watchersOf(p, t.id),   // 참조자(알아야 하는 사람 · 승인 의무 없음)
      outputs: await outputNamesOf(p, t.id),   // 만들 산출물(docs/TASK_DELIVERABLES_DESIGN.md §5.1)
      sequence: await require('./task_baton').sequenceOf(p, t.id),   // 이어지는 업무 — 앞·다음·칩(docs/TASK_BATON_DESIGN.md §7)
    },
    recent_notes: notes.items,
    notes_has_more: notes.truncated,
  };
}

// ── create_task ─────────────────────────────────────────────
// 컨펌자(reviewer_user_ids, 2026-10-12 Fable 설계 D1) — 만들면서 컨펌자까지 한 번에. 실행이 거절할 것을 **만들기 전에** 먼저 거절한다
//   (만든 뒤에 막히면 업무만 남는다). 요청자 본인은 «남에게 요청하는 업무» 면 행동 계층이 자동 컨펌자로 넣으므로 조용히 뺀다.
//   담당자를 비워 프로젝트 기본 담당자가 고르는 경우의 충돌은 미리 알 수 없다 → 실행 뒤 reviewers_failed 로 말한다.
async function checkNewTaskReviewers(p, a) {
  const want = [...new Set((a.reviewer_user_ids || []).map(Number))];
  if (!want.length) return { reviewers: [], skipped: [] };
  if (a.completed) throw err('VALIDATION_ERROR', 'completed_with_reviewers', { hint: 'A task with reviewers cannot be added as already completed. Drop completed or the reviewers.' });
  const { assertAssignable } = require('../../../middleware/access_scope');
  const assignee = a.assignee_user_id ? Number(a.assignee_user_id) : p.userId;
  const reviewers = []; const skipped = [];
  for (const uid of want) {
    // 요청(as_request)이면 행동 계층이 사용자를 자동 컨펌자로 넣는다 — 그때만 뺀다(2026-11-18 — 배정 업무에선 직접 넣은 그대로).
    if (uid === p.userId && assignee !== p.userId && a.as_request === true) { skipped.push({ user_id: uid, reason: 'requester_auto_reviewer' }); continue; }
    if (uid === assignee) throw err('VALIDATION_ERROR', 'assignee_cannot_be_reviewer', { user_id: uid });
    const chk = await assertAssignable(uid, p.businessId, a.project_id || null);
    if (!chk.ok) throw err('PERMISSION_DENIED', `cannot_assign:${chk.reason}`, { user_id: uid });
    reviewers.push({ user_id: uid, name: await memberName(p, uid), is_client: chk.kind === 'client' });
  }
  return { reviewers, skipped };
}

/** create_task 미리보기 — 컨펌자가 있을 때만 MEDIUM(riskOf). 없는 태그는 카드 전에 거절한다(실행에서야 막히면 카드가 거짓말이 된다). */
async function previewCreateTask(p, a) {
  if (p && p.service) return null;   // 서버 열쇠 — 허용 칸에 컨펌자·참조·파일이 없어 늘 LOW(execute 허용목록)
  assertMarkdownInput(a, ['description']);
  if ((a.tag_names || []).length) await resolveTagNames(p, a.tag_names);
  if ((a.output_names || []).length) await assertOutputNames(p, a.output_names);
  const hasRv = (a.reviewer_user_ids || []).length; const hasW = (a.watcher_user_ids || []).length;
  const hasF = (a.file_ids || []).length;
  if (!hasRv && !hasW && !hasF) return null;
  await assertMenu(p, 'qtask', 'write');
  // 파일(2026-11-19 Fable) — 실행과 같은 사전 판정(거절될 요청에 확인 토큰을 내주지 않는다)
  const fa = require('./files_attach');
  let pf = null;
  if (hasF) {
    // 실행과 같은 값 — 출처(메일 스레드의 프로젝트 승계 · 채팅 대화방)를 같은 함수로 풀어 본다(Fable 검증 FAIL 차단 1·비차단 1·2)
    const src = await require('./sources').resolveSource(p, a.source, ['mail', 'chat']);
    const projectId = a.project_id || (src && src.kind === 'mail' ? src.thread.project_id : null) || null;
    pf = await fa.precheckNewTaskFiles(p, a, { projectId, assigneeId: a.assignee_user_id || p.userId, conversationId: src && src.kind === 'chat' ? src.conversation.id : null });
  }
  const { reviewers, skipped } = await checkNewTaskReviewers(p, a);
  // 참조(2026-11-18 Fable) — 같은 판정 한 벌(task_actions.checkWatcherCandidate). 같은 호출의 컨펌자는 skip.
  const w = await require('./task_watchers').checkNewTaskWatchers(p, a, a.assignee_user_id ? Number(a.assignee_user_id) : p.userId, (a.reviewer_user_ids || []).map(Number));
  const notes = [];
  if (hasRv) notes.push('Each reviewer is notified and the task waits for their sign-off before it can be completed.');
  if (hasW) notes.push(require('./task_watchers').ADD_NOTE);
  if (hasF) notes.push(pf.clients.length ? 'These clients will be able to see the task and download the attached files.' : 'Everyone who can see the task will be able to download the attached files.');
  return {
    task: { title: a.title },
    ...(hasF ? { attach_files: pf.files.map(fa.fileRow), clients_who_may_see_files: pf.clients } : {}),
    ...(hasRv ? { add_reviewers: reviewers } : {}),
    ...(skipped.length ? { reviewers_skipped: skipped } : {}),
    ...(hasW ? { add_watchers: w.add } : {}),
    ...(w.skipped.length ? { watchers_skipped: w.skipped } : {}),
    note: notes.join(' '),
  };
}

async function createTask(p, a, actor) {
  if (p && p.service) return require('./board').createTask(p, a, actor);   // 서버 열쇠(상황판) — 좁은 길(docs/BOARD_SERVICE_KEY_DESIGN.md)
  assertMarkdownInput(a, ['description']);
  if (!validDate(a.due_date) || !validDate(a.start_date)) throw err('VALIDATION_ERROR', 'invalid_date', { fields: { due_date: a.due_date, start_date: a.start_date } });
  if (a.start_date && a.due_date && a.start_date > a.due_date) throw err('VALIDATION_ERROR', 'start_after_due');
  // M3-c 출처(설계 §6) — 읽을 수 있는 메일·채팅만 붙인다(services/agent/tools/sources). 메일이면 그 스레드에 PlanQ 가 건
  //   고객·프로젝트 연결을 승계한다(모델이 안 줬을 때만 — 추측이 아니라 mailLink 완전일치·사람이 건 값이다).
  const { resolveSource } = require('./sources');
  const src = await resolveSource(p, a.source, ['mail', 'chat']);
  const projectId = a.project_id || (src && src.kind === 'mail' ? src.thread.project_id : null) || null;
  const clientId = a.client_id || (src && src.kind === 'mail' ? src.thread.client_id : null) || null;
  // 담당자 생략 = 사용자 본인(2026-10-24 Fable 판정 A). 프로젝트 기본 담당자 체인은 AI 경로에 쓰지 않는다 —
  //   화면은 저장 전에 «누구에게 갈지» 를 사람이 보지만 AI 경로엔 그 미리보기가 없어, 체인이 남을 고르면
  //   사용자 모르게 알림·내부 요청이 생겼다(운영 #812). 체인 함수·화면 경로는 그대로. Cue 도 이 핸들러를 쓴다.
  const { assertAssignable } = require('../../../middleware/access_scope');
  const assigneeId = a.assignee_user_id || p.userId;
  const chk = await assertAssignable(assigneeId, p.businessId, projectId);
  if (!chk.ok) {
    if (a.assignee_user_id) throw err('PERMISSION_DENIED', `cannot_assign:${chk.reason}`);
    // 본인을 이 프로젝트에 배정할 수 없으면 다른 사람에게 조용히 넘기지 않는다
    throw err('PERMISSION_DENIED', `cannot_assign_self:${chk.reason}`, { hint: 'The user cannot be the assignee here. Ask the user who should take this task, then pass assignee_user_id (from search_members).' });
  }
  // 예상 시간 — 담당자 본인만 정한다(PERMISSION_MATRIX §5.7). 남을 담당자로 지정하면서 넣으면 거절한다.
  if (a.estimated_hours !== undefined && a.assignee_user_id && a.assignee_user_id !== p.userId) {
    throw err('VALIDATION_ERROR', 'estimated_hours_only_for_own_task', { hint: 'Only the assignee sets the estimate. Omit estimated_hours when assigning the task to someone else.' });
  }
  // 태그 — 워크스페이스에 **이미 있는** 태그 이름만. 없는 이름은 만들지 않고 있는 목록을 알려 준다(Fable B 판정 3 ③).
  const tagIds = await resolveTagNames(p, a.tag_names);
  const outputKindIds = await resolveOutputNames(p, a.output_names);   // 산출물 — 기본 라벨·있는 이름만(만들지 않는다)
  const rv = await checkNewTaskReviewers(p, a);   // 만들기 전에 — 실행이 거절할 컨펌자면 업무도 만들지 않는다
  const tw = require('./task_watchers');
  const wv = await tw.checkNewTaskWatchers(p, a, assigneeId, (a.reviewer_user_ids || []).map(Number));   // 참조도 만들기 전에(자격 미달 = 업무 안 만듦)
  // 파일도 만들기 전에 전부 판정(2026-11-19 Fable) — 못 보는·없는·보안등급(고객 업무) 파일이 하나라도 있으면 업무를 만들지 않는다
  const fa = require('./files_attach');
  const pf = await fa.precheckNewTaskFiles(p, a, { projectId, assigneeId, conversationId: src && src.kind === 'chat' ? src.conversation.id : null });
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.createTask(actor, {
    businessId: p.businessId,
    title: a.title,
    estimatedHours: a.estimated_hours !== undefined ? a.estimated_hours : null,
    tagIds,
    outputKindIds,
    description: a.description ? (tmd.toHtml(a.description) || null) : null,   // 업무 칸은 HTML — get_task 와 같은 Markdown 문법(원시 HTML 은 위에서 거절)
    dueDate: a.due_date || null,
    startDate: a.start_date || null,
    assigneeId,
    projectId,
    clientId,
    priorityLevel: a.priority || null,
    workstreamId: a.workstream_id != null ? a.workstream_id : null,   // 추진과제 — 행동 계층이 «그 프로젝트 것» 인지 본다
    createdVia: viaOf(p),
    // «요청하기» 뜻 — 사용자가 요청을 말했을 때만(기본 배정 업무, Fable §4-6). 본인 담당이면 행동 계층이 무시한다.
    asRequest: a.as_request === true,
    ...(src && src.kind === 'mail' ? { emailThreadId: src.thread.id, sourceEmailMessageId: src.messageId } : {}),
    ...(src && src.kind === 'chat' ? { conversationId: src.conversation.id } : {}),
  }, { autoAiEstimate: false });
  if (!r.ok) throw fromActionFailure(r);
  const scope = await scopeOf(p);
  const t = await loadTask(p, r.data.task.id, scope);
  const [item] = await shapeTasks([t], p.businessId);
  const extras = await taskExtras(p, t, scope);
  const out = { task: { ...item, source: extras.source, tags: a.tag_names && a.tag_names.length ? await tagNamesOf(p, t.id) : undefined,
    outputs: outputKindIds.length ? await outputNamesOf(p, t.id) : undefined }, created: true };
  if (!a.assignee_user_id) out.assigned_to = 'user (default)';
  out.is_request = !!t.request_by_user_id;
  // 컨펌자 — 업무가 생긴 뒤 화면·add_task_reviewers 와 같은 addReviewer 로 한 명씩(자기 트랜잭션·알림·broadcast 를 가진다 —
  //   묶어 롤백해도 알림은 이미 나가므로 묶지 않는다). 실패는 업무를 되돌리지 않고 reviewers_failed 로 말한다.
  if (rv.reviewers.length || rv.skipped.length) {
    const added = []; const failed = [];
    const skipped = rv.skipped.map((x) => ({ user_id: x.user_id, reason: x.reason }));
    for (const { user_id: uid } of rv.reviewers) {
      const fresh = await loadTask(p, t.id, scope);
      const ar = await taskActions.addReviewer(fresh, actor, { userId: uid });
      if (ar.ok) added.push({ user_id: uid, name: await memberName(p, uid) });
      else if (ar.code === 'already_reviewer') skipped.push({ user_id: uid, reason: 'already_reviewer' });
      else failed.push({ user_id: uid, reason: ar.code || 'add_failed' });
    }
    out.reviewers_added = added;
    if (skipped.length) out.reviewers_skipped = skipped;
    if (failed.length) out.reviewers_failed = failed;
  }
  // 참조 — 컨펌자 뒤에 한 명씩(addWatcher). 실패는 업무를 되돌리지 않고 watchers_failed.
  if ((a.watcher_user_ids || []).length) Object.assign(out, await tw.addAfterCreate(p, t.id, actor, wv));
  // 파일 — 화면 «기존 파일 연결» 과 같은 함수. 만든 뒤 경합 실패만 files_failed(업무는 남긴다).
  if (pf.files.length) Object.assign(out, await fa.attachAfterCreate('task', p, actor, t, pf.files));
  // 이어지는 업무(docs/TASK_BATON_DESIGN.md §7) — 못 건 것은 업무를 되돌리지 않고 sequence_skipped
  if ((a.after_task_ids || []).length) Object.assign(out, await require('./task_baton').linkAfterCreate(p, t.id, a.after_task_ids, actor));
  out.upload_url = fa.uploadUrl('task', t.id);
  out.files_hint = fa.FILES_HINT;
  // «완료로 추가»(#237) — 이미 끝난 일의 기록. 행동 계층 complete() 로 닫는다(status 직접 쓰기 금지).
  //   실패는 생성을 되돌리지 않는다 — 업무는 남기고 사유를 돌려준다(담당자가 남 · 컨펌자가 있음).
  if (a.completed) {
    const taskActions2 = require('../../actions/task_actions');
    const cr = await taskActions2.complete(t, actor);
    if (!cr.ok) out.completed_skipped = cr.code || 'complete_failed';
    else out.task.status = 'completed';
  }
  if (a.estimated_hours !== undefined) {
    out.task.estimated_hours = t.estimated_hours != null ? Number(t.estimated_hours) : null;
    if (t.estimated_hours == null) out.note = 'estimated_hours was not saved: the task is assigned to someone else, and only the assignee sets the estimate.';
  }
  return out;
}

// ── 태그 — 이름 → id (있는 것만) ───────────────────────────
async function resolveTagNames(p, names) {
  const want = [...new Set((names || []).map((n) => String(n).normalize('NFC').trim()).filter(Boolean))];
  if (!want.length) return [];
  const { TaskTag } = require('../../../models');
  const all = await TaskTag.findAll({ where: { business_id: p.businessId }, attributes: ['id', 'name'], order: [['sort_order', 'ASC'], ['name', 'ASC']] });
  // 사전 UNIQUE 가 대소문자 무시(ai_ci)라 비교도 대소문자 무시
  const byName = new Map(all.map((x) => [x.name.normalize('NFC').toLowerCase(), x.id]));
  const unknown = want.filter((n) => !byName.has(n.toLowerCase()));
  if (unknown.length) {
    throw err('VALIDATION_ERROR', 'unknown_tags', {
      unknown_tags: unknown, available_tags: all.map((x) => x.name).slice(0, 100),
      hint: 'PlanQ only attaches tags that already exist in this workspace. Use one of available_tags, or leave tags out.',
    });
  }
  return want.map((n) => byName.get(n.toLowerCase()));
}

// ── 산출물 — 이름 → id (기본 라벨·이미 있는 이름만, docs/TASK_DELIVERABLES_DESIGN.md §5.1) ──
//   AI 는 사전을 늘리지 않는다(태그와 같은 선). 기본 라벨이면 행이 그때 생긴다(새로 «만드는» 것이 아니다).
async function assertOutputNames(p, names) {
  const ko = require('../../taskOutputKinds');
  const unknown = await ko.unknownNames(p.businessId, names);
  if (unknown.length) {
    throw err('VALIDATION_ERROR', 'unknown_outputs', {
      unknown_outputs: unknown, available_outputs: await ko.availableNames(p.businessId),
      hint: 'PlanQ only attaches preset outputs or outputs that already exist in this workspace. Use one of available_outputs, or leave outputs out.',
    });
  }
}
async function resolveOutputNames(p, names) {
  if (!(names || []).length) return [];
  await assertOutputNames(p, names);
  const r = await require('../../taskOutputKinds').resolveNamesToIds(p.businessId, names, { userId: p.userId, allowCreate: false });
  return r.ids;
}
async function outputNamesOf(p, taskId) {
  const [row] = await require('../../taskOutputKinds').attachOutputKindsTo([{ id: taskId }], p.businessId);
  return (row.output_kinds || []).map((x) => x.name);
}

async function tagNamesOf(p, taskId) {
  const { attachTagsTo } = require('../../../routes/task_tags');
  const [row] = await attachTagsTo([{ id: taskId }], p.businessId);
  return (row.tags || []).map((x) => x.name);
}

// ── get_task_notes / add_task_note ──────────────────────────
async function listNotes(p, task, limit, beforeId) {
  const { TaskComment, User } = require('../../../models');
  const { applyMemberDisplayName } = require('../../displayName');
  // 개인 메모(personal)는 **쓴 사람만** — 화면보다 좁게 둔다(외부로 나가는 표면이다).
  const where = { task_id: task.id, [Op.or]: [{ visibility: { [Op.ne]: 'personal' } }, { user_id: p.userId }] };
  if (beforeId) where.id = { [Op.lt]: beforeId };
  const rows = await TaskComment.findAll({
    where, include: [{ model: User, as: 'author', attributes: ['id', 'name'] }],
    order: [['id', 'DESC']], limit: limit + 1,
  });
  const js = rows.slice(0, limit).map((r) => r.toJSON());
  await applyMemberDisplayName(js, task.business_id, ['author']);
  const hasMore = rows.length > limit;
  // 키셋(id DESC) — 새 댓글이 끼어도 중복 없이 이어진다(설계 §4.0). next_before_note_id 로 다음 묶음을 부른다.
  return { items: js.map(noteItem), has_more: hasMore, truncated: hasMore, next_before_note_id: hasMore && js.length ? js[js.length - 1].id : null };
}

async function getTaskNotes(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const scope = await scopeOf(p);
  const t = await loadTask(p, a.task_id, scope);
  if (blocksExternalShare(t)) {
    return { task: { task_id: t.id, title: t.title, restricted: true }, items: [], has_more: false, truncated: false, next_before_note_id: null, note: RESTRICTED_NOTE };
  }
  const r = await listNotes(p, t, Math.min(50, a.limit || 20), a.before_note_id);
  return { task: { task_id: t.id, title: t.title }, ...r };
}

async function addTaskNote(p, a, actor) {
  await assertMenu(p, 'qtask', 'read');
  const scope = await scopeOf(p);
  const t = await loadTask(p, a.task_id, scope);
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.createComment(actor, t, { content: a.content, visibility: a.visibility || 'internal' });
  if (!r.ok) throw fromActionFailure(r);
  return { note: noteItem(r.data), task: { task_id: t.id, title: t.title }, created: true };
}

// ── reschedule_task / complete_task — MEDIUM(설계 §7): execute 가 먼저 preview 로 «무엇이 바뀌는지» 를 돌려주고,
//    사용자가 동의한 뒤 confirmation_token 과 함께 다시 부를 때만 실행한다. 실행은 행동 계층(이력·알림·broadcast).
const dateOf = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);

async function previewReschedule(p, a) {
  if (a.due_date === undefined && a.start_date === undefined) throw err('VALIDATION_ERROR', 'no_fields');
  if (!validDate(a.due_date) || !validDate(a.start_date)) throw err('VALIDATION_ERROR', 'invalid_date', { fields: { due_date: a.due_date, start_date: a.start_date } });
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  // 실행(updateSchedule)과 같은 판정을 미리보기에서 먼저 — 거절될 요청에 확인 토큰을 내주지 않는다(Fable M2-a 관찰)
  const taskActions = require('../../actions/task_actions');
  if (!(await taskActions.canChangeStatus(t, previewActor(p)))) throw err('PERMISSION_DENIED', 'forbidden_fields:schedule');
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed');
  const before = { start_date: dateOf(t.start_date), due_date: dateOf(t.due_date) };
  const after = { start_date: a.start_date !== undefined ? a.start_date : before.start_date, due_date: a.due_date !== undefined ? a.due_date : before.due_date };
  if (after.start_date && after.due_date && after.due_date < after.start_date) throw err('VALIDATION_ERROR', 'due_before_start');
  return { task: { task_id: t.id, title: t.title }, before, after };
}

async function rescheduleTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.updateSchedule(t, actor, { start_date: a.start_date, due_date: a.due_date });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item, changed: r.data?.changed !== false };
}

async function previewComplete(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  // complete() 와 같은 판정을 먼저 — 담당자만 · 닫힌 업무 아님 · 컨펌 대기 아님(승인완료 제외)
  if (t.assignee_id !== p.userId) throw err('PERMISSION_DENIED', 'only_assignee');
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed');
  if (t.status === 'on_hold') throw err('CONFLICT', 'task_on_hold');
  const { TaskReviewer } = require('../../../models');
  if (t.status !== 'done_feedback' && (await TaskReviewer.count({ where: { task_id: t.id } })) > 0) throw err('CONFLICT', 'not_ready_for_complete');
  return { task: { task_id: t.id, title: t.title }, before: { status: t.status }, after: { status: 'completed' } };
}

async function completeTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.complete(t, actor);
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item };
}

// ── cancel_task (MEDIUM — #463, Fable 설계 2026-10-29) — 삭제가 아니라 «취소» 상태 전이. 화면 드롭다운·되돌리기와 같은 권한(canChangeStatus).
async function previewCancel(p, a) {
  if (p && p.service) return require('./board').previewCancel(p, a);
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  // 실행(cancel)과 같은 판정을 먼저 — 거절될 요청에 확인 토큰을 내주지 않는다
  if (!(await taskActions.canChangeStatus(t, previewActor(p)))) throw err('PERMISSION_DENIED', 'forbidden_fields:status');
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed', { status: t.status });
  const { TaskReviewer } = require('../../../models');
  const inRound = ['reviewing', 'revision_requested'].includes(t.status);
  const reviewerIds = inRound ? (await TaskReviewer.findAll({ where: { task_id: t.id }, attributes: ['user_id'] })).map((r) => r.user_id) : [];
  // 알림 받을 사람 — 행동 계층 notifyCanceled 와 같은 명단(담당자·의뢰자·라운드 중 컨펌자, 나 제외, 중복 1번)
  const audience = [];
  const seen = new Set();
  const push = (userId, role) => { if (!userId || seen.has(userId)) return; seen.add(userId); if (userId !== p.userId) audience.push({ userId, role }); };
  push(t.assignee_id, 'assignee');
  push(t.request_by_user_id || t.created_by, 'requester');
  for (const id of reviewerIds) push(id, 'reviewer');
  const named = async (ids) => Promise.all(ids.map(async (x) => ({ user_id: x.userId, name: await memberName(p, x.userId), ...(x.role ? { role: x.role } : {}) })));
  const isOrigin = !!t.recurrence_rule && (!t.recurrence_parent_id || t.recurrence_parent_id === t.id);
  return {
    task: { task_id: t.id, title: t.title },
    before: { status: t.status }, after: { status: 'canceled' },
    reason: a.reason || null,
    will_notify: await named(audience),
    reviewers_pending: await named(reviewerIds.map((userId) => ({ userId }))),
    recurring: isOrigin ? { is_series_origin: true, next_occurrence_at: t.next_occurrence_at || null } : null,
    reversible: true,
    restore_hint: 'Restore in PlanQ: open the task → Revert (or change its status).',
  };
}

async function cancelTask(p, a, actor) {
  if (p && p.service) return require('./board').cancelTask(p, a, actor);
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.cancel(t, actor, { reason: a.reason || null });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item, canceled: true, reversible: true };
}

// 미리보기는 실행 주체와 같은 모양의 actor 로 판정한다(채널은 감사용이라 미리보기엔 필요 없다)
const previewActor = (p) => ({ kind: 'user', userId: p.userId, platformRole: p.platformRole, req: null });

// ── assign_task (MEDIUM) / update_task (LOW) — #439 M2-b. 규칙은 PUT /tasks/:id 와 같은 행동 계층 함수 ──
async function memberName(p, userId) {
  if (!userId) return null;
  const { getMemberNameMap } = require('../../displayName');
  const m = await getMemberNameMap(p.businessId, [userId]).catch(() => new Map());
  if (m.get(userId)?.name) return m.get(userId).name;
  const { User } = require('../../../models');
  return (await User.findByPk(userId, { attributes: ['name'] }))?.name || null;
}

async function previewAssign(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const ctx = await taskActions.fieldContext(t, p.userId, p.platformRole);
  if (taskActions.deniedFields(['assignee_id'], ctx).length) throw err('PERMISSION_DENIED', 'forbidden_fields:assignee_id');
  const { assertAssignable } = require('../../../middleware/access_scope');
  const chk = await assertAssignable(a.assignee_user_id, p.businessId, t.project_id);
  if (!chk.ok) throw err('PERMISSION_DENIED', `cannot_assign:${chk.reason}`);
  return {
    task: { task_id: t.id, title: t.title },
    before: { assignee: t.assignee_id ? { user_id: t.assignee_id, name: await memberName(p, t.assignee_id) } : null },
    after: { assignee: { user_id: a.assignee_user_id, name: await memberName(p, a.assignee_user_id) } },
    note: 'The new assignee will be notified.',
  };
}

async function assignTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.reassign(t, actor, { assigneeId: a.assignee_user_id });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item, changed: r.data.changed };
}

// 2026-10-27 Fable 설계 — update_task 의 설명·결과물은 **항상 교체**(MEDIUM 확인 2단계), 덧붙이기는 append_to_task.
//   옛 호출의 mode:'append' 는 조용히 교체로 바꾸지 않고 거절한다(무시하면 덧붙이려던 호출이 내용을 지운다).
function assertNoAppendMode(a) {
  if (a.mode === 'append') {
    throw err('VALIDATION_ERROR', 'use_append_to_task', { hint: 'update_task now always replaces description/body with what you send. To add to the end without replacing, call append_to_task. Nothing was changed.' });
  }
}
// 빈 문자열(공백뿐) = 칸 비우기 → null. 그 밖은 Markdown → HTML
const mdToField = (v) => (v === undefined ? undefined : (String(v).trim() ? (tmd.toHtml(v) || null) : null));

async function updateTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  assertNoAppendMode(a);
  assertMarkdownInput(a, ['description', 'body']);
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  assertReplaceable(t, a);
  const taskActions = require('../../actions/task_actions');
  const fields = {
    title: a.title,
    description: mdToField(a.description),
    body: mdToField(a.body),
    priority_level: a.priority, category: a.category, estimated_hours: a.estimated_hours,
    workstream_id: a.workstream_id,
  };
  const hasFields = Object.entries(fields).some(([k, v]) => v !== undefined || (['description', 'body'].includes(k) && a[k] !== undefined));
  if (!hasFields && a.tag_names === undefined && a.output_names === undefined) throw err('VALIDATION_ERROR', 'no_fields');
  // 태그 — 있는 것만(만들지 않는다). 칸 수정과 태그 수정은 각자의 행동 계층 함수(화면도 두 요청이다).
  const tagIds = a.tag_names !== undefined ? await resolveTagNames(p, a.tag_names) : undefined;
  const outputKindIds = a.output_names !== undefined ? await resolveOutputNames(p, a.output_names) : undefined;   // 전체 새 목록(교체)
  if (hasFields) {
    const r = await taskActions.updateFields(t, actor, { ...fields, mode: 'replace' });
    if (!r.ok) throw fromActionFailure(r);
  }
  if (tagIds !== undefined) {
    const r2 = await taskActions.setTags(t, actor, { tagIds });
    if (!r2.ok) throw fromActionFailure(r2);
  }
  if (outputKindIds !== undefined) {
    const r3 = await require('../../actions/task_output_actions').setOutputKinds(t, actor, { kindIds: outputKindIds });
    if (!r3.ok) throw fromActionFailure(r3);
  }
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  const f = fieldsOut(fresh, ['description', 'body']);
  return { task: { ...item, ...f.out, truncated_fields: f.truncated, category: fresh.category || null,
    estimated_hours: fresh.estimated_hours != null ? Number(fresh.estimated_hours) : null, workstream_id: fresh.workstream_id ?? null, tags: await tagNamesOf(p, t.id), outputs: await outputNamesOf(p, t.id) } };
}

// ── set_task_workstream (LOW, 2026-11-20) — 업무 그룹 배정 전용. update_task 의 workstream_id 와 같은 길(0 = 빼기).
async function setTaskWorkstream(p, a, actor) {
  const ws = Number(a.workstream_id) === 0 ? null : a.workstream_id;
  const r = await updateTask(p, { task_id: a.task_id, workstream_id: ws }, actor);
  return { task: r.task, workstream_id: r.task.workstream_id ?? null, removed_from_group: ws === null };
}

/** update_task 미리보기 — 실행과 같은 권한 판정(FIELD_RULES)·형식·교체 가능 판정을 먼저 본다. 거절될 칸이면 카드 대신 이유. */
async function previewUpdateTask(p, a) {
  await assertMenu(p, 'qtask', 'read');
  assertNoAppendMode(a);
  assertMarkdownInput(a, ['description', 'body']);
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const keys = [['title', a.title], ['description', a.description], ['body', a.body], ['priority_level', a.priority], ['category', a.category], ['estimated_hours', a.estimated_hours], ['workstream_id', a.workstream_id]]
    .filter(([, v]) => v !== undefined).map(([k]) => k);
  const ctx = await taskActions.fieldContext(t, p.userId, p.platformRole);
  const denied = taskActions.deniedFields(keys, ctx);
  if (denied.length) throw forbiddenFieldsError(`forbidden_fields:${denied.join(',')}`);
  // 결과물 잠금도 실행과 같은 판정 — 실패할 요청에 확인 토큰을 내주지 않는다
  if (a.body !== undefined && !require('../../taskTransition').canEditBodyInStatus(t.status)) throw bodyLockedError(`body_locked:${t.status}`);
  assertReplaceable(t, a);
  if (a.tag_names !== undefined) {
    if (!(ctx.isCreator || ctx.isAssignee || ctx.isOwnerOrAdmin)) throw err('PERMISSION_DENIED', 'forbidden_field_tags');
    await resolveTagNames(p, a.tag_names);
  }
  if (a.output_names !== undefined) {
    if (!(ctx.isCreator || ctx.isAssignee || ctx.isOwnerOrAdmin)) throw err('PERMISSION_DENIED', 'forbidden_field_output_kinds');
    await assertOutputNames(p, a.output_names);
  }
  const PREVIEW_MAX = 2000;
  const cut = (v) => { const c = clip(v || '', PREVIEW_MAX); return v ? c.text : null; };
  const md = { description: fieldMd(t.description).markdown, body: fieldMd(t.body).markdown };
  const before = { title: t.title, description: cut(md.description), body: cut(md.body), priority: t.priority_level || null, category: t.category || null,
    estimated_hours: t.estimated_hours != null ? Number(t.estimated_hours) : null, tag_names: await tagNamesOf(p, t.id), output_names: await outputNamesOf(p, t.id), workstream_id: t.workstream_id ?? null };
  const asked = ['title', 'description', 'body', 'priority', 'category', 'estimated_hours', 'tag_names', 'output_names', 'workstream_id'].filter((k) => a[k] !== undefined);
  // 교체로 잃는 것 — 전·후 글자 수와 «사라지는 줄»(Fable: 미리보기에 잃는 내용이 보여야 한다)
  const changes = {};
  for (const k of ['description', 'body']) {
    if (a[k] === undefined) continue;
    const after = mdToField(a[k]) ? fieldMd(mdToField(a[k])).markdown : '';
    const keep = new Set(after.split('\n').map((l) => l.trim()).filter(Boolean));
    const removed = md[k].split('\n').map((l) => l.trim()).filter((l) => l && !keep.has(l));
    changes[k] = { before_total_chars: md[k].length, after_total_chars: after.length, clears_field: !after && !!md[k],
      lines_removed: removed.slice(0, 30).map((l) => clip(l, 200).text), lines_removed_count: removed.length };
  }
  return { task: { task_id: t.id, title: t.title }, mode: 'replace', description_format: 'markdown',
    before: Object.fromEntries(asked.map((k) => [k, before[k]])), after: Object.fromEntries(asked.map((k) => [k, a[k]])),
    ...(Object.keys(changes).length ? { replaces: changes } : {}) };
}

// ── append_to_task (LOW, 2026-10-27 Fable) — 설명·결과물 끝에 덧붙이기. 지우는 것이 없다.
//   권한·잠금은 행동 계층 updateFields 한 곳(설명=작성자 · 결과물=담당자+편집 상태). 끝이 이미 같은 내용이면 건너뛴다.
async function appendToTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  if (a.description === undefined && a.body === undefined) throw err('VALIDATION_ERROR', 'no_fields');
  assertMarkdownInput(a, ['description', 'body']);
  const fields = {};
  for (const k of ['description', 'body']) {
    if (a[k] === undefined) continue;
    const html = String(a[k]).trim() ? tmd.toHtml(a[k]) : '';
    if (!html) throw err('VALIDATION_ERROR', 'empty_content', { field: k, hint: 'append_to_task needs some content. To clear a field, call update_task with an empty string.' });
    fields[k] = html;
  }
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.updateFields(t, actor, { ...fields, mode: 'append' });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  const f = fieldsOut(fresh, Object.keys(fields));
  const skipped = r.data.skipped_duplicate || [];
  return { task: { ...item, ...f.out, truncated_fields: f.truncated }, appended: Object.keys(fields).filter((k) => !skipped.includes(k)),
    ...(skipped.length ? { skipped_duplicate: true, skipped_fields: skipped, note: 'The end of the field already had this exact content, so it was not added again.' } : {}) };
}

// ── submit_review (MEDIUM — Cue 의 «검토 요청 보내줘», 2026-10-12) — 행동 계층 submitReview(담당자만·컨펌자 필요) ──
async function previewSubmitReview(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  if (t.assignee_id !== p.userId) throw err('PERMISSION_DENIED', 'only_assignee');
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed');
  // 이미 컨펌 중이면 다시 올리지 않는다 — 다시 올리면 회차 +1·받은 승인 초기화·컨펌자 알림이 또 나간다.
  //   submit_review 는 dedupe:'state'(같은 인자 두 번째 = 변경 없음 또는 정직한 오류, 2026-11-24 Fable 설계)
  if (require('../../reviewStage').inStage(t, 'reviewing')) throw err('CONFLICT', 'already_in_review');
  const { TaskReviewer } = require('../../../models');
  if (!(await TaskReviewer.count({ where: { task_id: t.id } }))) throw err('CONFLICT', 'no_reviewers_add_first');
  return { task: { task_id: t.id, title: t.title }, before: { status: t.status }, after: { status: 'reviewing' } };
}
async function submitReviewTool(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  if (require('../../reviewStage').inStage(t, 'reviewing')) throw err('CONFLICT', 'already_in_review');
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.submitReview(t, actor, { note: a.note || null });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item };
}

// ── move_task_to_project (MEDIUM — #463, Fable 설계 2026-10-08) ──
//   판정·실행은 행동 계층 task_actions.prepareMove/moveToProject(화면 PUT /tasks/:id 의 프로젝트 변경과 같은 함수).
//   ★ 옮기면 그 프로젝트의 고객이 업무를 보게 된다 — 미리보기가 누가 새로 보고 누가 못 보게 되는지 이름으로 말한다.
async function moveProjectName(p, id) {
  if (!id) return null;
  const { Project } = require('../../../models');
  const pr = await Project.findOne({ where: { id, business_id: p.businessId }, attributes: ['id', 'name'] });
  return pr ? { project_id: pr.id, name: pr.name } : null;
}
async function previewMoveTask(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.previewMove(t, { kind: 'user', userId: p.userId, platformRole: p.platformRole }, { projectId: a.project_id ?? null });
  if (!r.ok) throw fromActionFailure(r);
  const d = r.data;
  if (!Object.keys(d.patch).length) throw err('VALIDATION_ERROR', 'already_in_project');
  return {
    task: { task_id: t.id, title: t.title, url: `${cfg.APP_URL}/tasks?task=${t.id}` },
    before: { project: await moveProjectName(p, t.project_id) },
    after: { project: d.target ? { project_id: d.target.id, name: d.target.name } : null },
    clients_who_will_see_it: d.delta.gain,
    clients_who_will_lose_access: d.delta.lose,
    workspace_members: 'No change — every workspace member can still see this task.',
    workstream_cleared: d.workstreamCleared,
    upcoming_occurrences_moved_too: d.occurrences,
    note: d.delta.gain.length
      ? 'Clients of the destination project will be able to see this task. Show this list to the user before confirming.'
      : 'No client gains access to this task.',
  };
}
async function moveTask(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.moveToProject(t, actor, { projectId: a.project_id ?? null });
  if (!r.ok) throw fromActionFailure(r);
  const fresh = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([fresh], p.businessId);
  return { task: item, moved: r.data.changed, upcoming_occurrences_moved: r.data.moved_occurrences };
}

// ── add_task_reviewers (MEDIUM) — 컨펌자 지정. 지정된 사람에게 알림이 가고 확인필요에 뜬다(Fable B 판정 3) ──
//   실행은 행동 계층 task_actions.addReviewer(화면 «컨펌자 추가» 와 같은 함수 — 권한·배정 게이트·이력·알림·감사).
//   미리보기가 같은 판정을 먼저 본다(거절될 요청에 확인 토큰을 내주지 않는다).
async function checkReviewers(p, t, ids) {
  const taskActions = require('../../actions/task_actions');
  if (!(await taskActions.canManageReviewers(t, p.userId))) throw err('PERMISSION_DENIED', 'forbidden_reviewers', { hint: 'Only the assignee, the requester or a workspace owner can set reviewers.' });
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed');
  const { TaskReviewer } = require('../../../models');
  const { assertAssignable } = require('../../../middleware/access_scope');
  const existing = new Set((await TaskReviewer.findAll({ where: { task_id: t.id }, attributes: ['user_id'] })).map((r) => r.user_id));
  const want = [...new Set(ids.map(Number))];
  const out = [];
  for (const uid of want) {
    if (uid === t.assignee_id) throw err('VALIDATION_ERROR', 'assignee_cannot_be_reviewer', { user_id: uid });
    if (existing.has(uid)) throw err('CONFLICT', 'already_reviewer', { user_id: uid });
    const chk = await assertAssignable(uid, p.businessId, t.project_id);
    if (!chk.ok) throw err('PERMISSION_DENIED', `cannot_assign:${chk.reason}`, { user_id: uid });
    out.push({ user_id: uid, name: await memberName(p, uid), is_client: chk.kind === 'client' });
  }
  return out;
}

async function previewAddReviewers(p, a) {
  await assertMenu(p, 'qtask', 'read');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  const reviewers = await checkReviewers(p, t, a.reviewer_user_ids);
  return {
    task: { task_id: t.id, title: t.title },
    add_reviewers: reviewers,
    note: 'Each reviewer is notified and the task waits for their sign-off before it can be completed.',
  };
}

async function addReviewers(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await loadTask(p, a.task_id, await scopeOf(p));
  await checkReviewers(p, t, a.reviewer_user_ids);
  const taskActions = require('../../actions/task_actions');
  const added = [];
  for (const uid of [...new Set(a.reviewer_user_ids.map(Number))]) {
    const fresh = await loadTask(p, t.id, await scopeOf(p));   // 라운드 리셋으로 status 가 바뀔 수 있다 — 매번 새로 읽는다
    const r = await taskActions.addReviewer(fresh, actor, { userId: uid });
    if (!r.ok) throw fromActionFailure(r);
    added.push({ user_id: uid, name: await memberName(p, uid) });
  }
  const after = await loadTask(p, t.id, await scopeOf(p));
  const [item] = await shapeTasks([after], p.businessId);
  return { task: item, reviewers_added: added };
}

/** 출처로 쓸 업무(create_event source) — get_task 와 같은 문(워크스페이스 묶음 + canAccessTask). */
async function loadTaskForSource(p, taskId) {
  return loadTask(p, taskId, await scopeOf(p));
}

module.exports = {
  _board: { assertMarkdownInput, validDate },   // tools/board.js 가 같은 입력 검사를 쓴다
  loadTaskForSource,
  dateOnly, getContext, searchTasks, getTask, createTask, getTaskNotes, addTaskNote, validDate,
  previewReschedule, rescheduleTask, previewComplete, completeTask, previewCancel, cancelTask,
  previewAssign, assignTask, updateTask, setTaskWorkstream, previewUpdateTask, appendToTask, previewSubmitReview, submitReviewTool, memberName, previewMoveTask, moveTask,
  previewAddReviewers, addReviewers, previewCreateTask,
};
