// services/actions/client_actions.js — «문의 고객으로 저장» 의 행동 계층 (2026-11-27 · Fable 설계 D · docs/QSALE_CLIENT_TOUCHPOINT_DESIGN.md)
//
// 왜 생겼나: 외부 AI(Claude·ChatGPT)가 Q sale 에 고객·문의를 추가해야 한다(create_client_inquiry).
//   등록 규칙(중복 판정 → 문의 한도 → 행 만들기 → 단계 → 출처 연결 → 지난 메일 연결 → 첫 상담 기록 → 감사·신호)은
//   `routes/sale_save.js POST save-as-client` 안에만 있었다. AI 도구가 모델을 직접 쓰면 그중 하나가 조용히 빠진다
//   → 화면과 AI 가 **같은 함수**를 부른다. 값·순서·감사 action 이름은 옛 라우트 그대로(동작 무변경).
//   라우트에는 `from` 별 seed 만들기·이미 붙은 출처의 조기 반환만 남는다. /managed·/invite 는 옮기지 않았다.
const { Client } = require('../../models');

/**
 * @param {object} p
 *   businessId, userId(행위자 = 첫 담당), from('guest_link'|'email_thread'|'inquiry'|'manual'),
 *   seed { display_name, company_name, phone, email, sales_source, touchAt },
 *   link?, thread?, inquiry?(WorkspaceInquiry 행), interaction?({kind,title,body,occurred_at,direction,…}),
 *   verifiedSource?(createInteraction 에 넘길 서버 판정 출처), req?(없으면 전역 io), channel?, via?(감사 꼬리 — 'agent:<provider>')
 * @returns {Promise<{ok:true, client, linkedExisting:boolean, interactionError:string|null, interactionRow:object|null}
 *                 | {ok:false, code:'quota', quota:object, can:object}>}
 */
async function saveInquiryClient(p) {
  const { businessId, userId, from, seed, link = null, thread = null, inquiry = null, req = null } = p;
  const { findExistingByContact, touchClient, broadcast } = require('../saleCommon');
  const { setStage } = require('../salesStage');
  const planEngine = require('../plan');
  const { createInteraction } = require('../saleInteraction');
  const { createAuditLog } = require('../auditService');

  let client = await findExistingByContact(businessId, seed);
  let linkedExisting = !!client;
  if (!client) {
    const planCan = await planEngine.can(businessId, 'add_prospect');
    if (!planCan.ok) return { ok: false, code: 'quota', can: planCan, quota: planEngine.buildQuotaError(planCan, businessId) };
    client = await Client.create({
      business_id: businessId,
      display_name: seed.display_name,
      company_name: seed.company_name,
      phone: seed.phone,
      invite_email: seed.email,
      kind: 'customer',
      status: 'prospect',
      sales_source: seed.sales_source,
      // 저장한 사람이 첫 담당이다 — 누구의 것도 아닌 문의는 조용히 쌓인다
      assigned_member_id: userId,
      last_touch_at: seed.touchAt || null,
    });
    // ★ reason 은 **코드**로 남기고 화면이 번역한다(qsale `stageReason.<code>` — 2026-10-08 0-I).
    const FROM_REASON = { email_thread: 'mail_inquiry', guest_link: 'guest_inquiry', manual: 'manual_add', inquiry: 'web_inquiry' };
    await setStage(client, 'inquiry', { origin: 'manual', by: userId, reason: FROM_REASON[from] || 'client_added' });
    // 한도 숫자는 30초 캐시라 방금 만든 문의가 화면에 안 늘어 보인다 — 만든 쪽이 비운다
    planEngine.invalidateBusinessCache(businessId);
    linkedExisting = false;
  }

  // 부수효과 — 비어 있는 연결만 채운다(사람이 이미 건 연결을 덮지 않는다). 연결 코드는 services/clientLinkSource 한 벌.
  const resolvedSource = link ? { kind: 'guest_link', link }
    : thread ? { kind: 'email_thread', thread, senderEmail: null }
      : null;
  await require('../clientLinkSource').attachSourceToClient({
    businessId, actorUserId: userId, client, resolved: resolvedSource, req, email: seed.email,
  });
  // 그 주소의 지난 메일을 이 고객에 붙인다(Fable 설계 B) — 붙인 수는 응답에 싣지 않는다(감사에만)
  await require('../mailLink').afterClientAddressesChanged(businessId, client.id, { actorUserId: userId, req, reason: 'save_as_client' });
  if (seed.touchAt) await touchClient(client, seed.touchAt);

  // 첫 상담 기록 — ★ 실패를 삼키지 않는다(기록만 실패하고 고객은 생긴 상태 — 응답에 담아 화면/AI 가 말하게 한다).
  let interactionError = null;
  let interactionRow = null;
  if (inquiry) {
    if (!inquiry.client_id) {
      const made = await createInteraction({
        businessId, client, userId, req,
        body: { kind: 'memo', title: inquiry.service_name || null, body: inquiry.message, occurred_at: inquiry.created_at },
      });
      if (made.error) interactionError = made.error;
    }
    await inquiry.update({ client_id: client.id, status: 'handled', handled_by: userId, handled_at: new Date() });
    if (req && req.app) require('../workspaceInquiry').emitSignal(req.app, businessId, inquiry.id);
  }
  const it = p.interaction;
  if (it && (it.body || it.title)) {
    const made = await createInteraction({
      businessId, client, body: it, userId, req, channel: p.channel, verifiedSource: p.verifiedSource || null,
    });
    if (made.error) interactionError = made.error;
    else interactionRow = made.row || null;
  }

  createAuditLog({
    userId, businessId,
    action: linkedExisting ? 'client.link_from_sale' : 'client.save_from_guest',
    targetType: 'client', targetId: client.id,
    newValue: {
      from, guest_link_id: link?.id || null, email_thread_id: thread?.id || null, inquiry_id: inquiry?.id || null,
      linked_existing: linkedExisting, ...(p.via ? { via: p.via } : {}),
    },
  });
  broadcast(req, businessId, linkedExisting ? 'client:updated' : 'client:new', { id: client.id, business_id: businessId });
  return { ok: true, client, linkedExisting, interactionError, interactionRow };
}

// ─────────────────────────────────────────────
// 고객 보관 · 완전 삭제 — 화면(routes/clients.js)과 앱 안 Cue(services/cue_high_actions.js)가 같은 함수를 부른다
//   (2026-12-07 · docs/CUE_HIGH_ACTIONS_DESIGN.md v2 · Fable decision B + 설계 FIX 6건)
// ─────────────────────────────────────────────

// 고객을 가리키는 표 전수 분류 — 정본 한 곳. 가드 cuehigh 가 «client_id 칸을 가진 모델 전부가 여기 있다» 를 본다.
//   block     : 1건이라도 있으면 Cue 로 지우지 않는다(흔적 — 화면에서 사람이 판단)
//   allow     : 남아도 된다(사건 기록 · 생성 때 첫 단계 이력 1행)
//   unrelated : 이름만 같다(OAuth 앱 id 문자열)
const CLIENT_REF_TABLES = {
  calendar_event_attendees: 'block', calendar_events: 'block', client_contacts: 'block', client_interactions: 'block',
  client_subscriptions: 'block', conversations: 'block', documents: 'block', email_threads: 'block', files: 'block',
  guest_links: 'block', intake_cases: 'block', invoices: 'block', kb_documents: 'block', post_billing_terms: 'block',
  project_clients: 'block', project_notes: 'block', quotes: 'block', survey_recipients: 'block', tasks: 'block',
  workspace_inquiries: 'block', client_stage_history: 'block', survey_issues: 'block', client_notice_recipients: 'block',
  post_clients: 'block',
  work_events: 'allow', link_suggest_dismissals: 'allow',
  agent_clients: 'unrelated', agent_grants: 'unrelated',
};
// 화면 삭제도 막는 것 — FK 가 NO ACTION 이라 지우면 DB 가 거절한다(옛 500). 사람에게 이유를 말한다.
const HARD_BLOCK_TABLES = ['client_subscriptions', 'guest_links'];
// 고객 id 를 JSON 배열로 드는 칸 — 첫 고객만 client_id 에 들어가고 둘째부터는 여기에만 있다(Fable 2026-12-07 차단 B1 · kbFields 137).
//   가드 cuehigh 가 «모델의 *client_ids 칸 전부가 여기 있다» 를 본다(칸 기준).
const CLIENT_JSON_COLUMNS = { kb_documents: 'client_ids', calendar_events: 'target_client_ids' };

const norm = (s) => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ');
const nameHash = (s) => require('crypto').createHash('sha256').update(norm(s)).digest('hex');

async function loadClientForWrite(businessId, clientId, transaction = null) {
  const { User } = require('../../models');
  return Client.findOne({
    where: { id: clientId, business_id: businessId },
    include: [{ model: User, as: 'user', attributes: ['id', 'email', 'name'] }],
    ...(transaction ? { transaction, lock: transaction.LOCK.UPDATE } : {}),
  });
}

/** 대표·플랫폼 관리자 + 고객 메뉴 쓰기 — 화면 라우트(checkBusinessAccess·requireMenu·owner_only)와 같은 판정을 함수 안에서 한 번 더. */
async function assertClientOwner(actor, businessId) {
  if (actor.platformRole === 'platform_admin') return null;
  const { getMemberMenuLevels } = require('../../middleware/menu_permission');
  const levels = await getMemberMenuLevels(businessId, actor.userId);
  if (!levels || levels.role !== 'owner') return { code: 'owner_only', http: 403 };
  return null;
}

/** 고객의 흔적 — block 표별 건수(0 은 뺀다). 단계 이력은 2행부터. */
async function clientFootprint(businessId, client, transaction = null, { failClosed = true } = {}) {
  const { sequelize } = require('../../config/database');
  const out = {};
  // 표가 없는 DB(배포 전 운영 등) — Cue 길은 «모르면 흔적 있음»(지우지 않는다), 화면 길은 예전처럼 세지 않고 넘어간다(Fable 비차단 3)
  const q = async (key, sql, rep) => {
    try {
      const n = Number((await sequelize.query(sql, { replacements: rep, type: sequelize.QueryTypes.SELECT, transaction }))[0]?.n || 0);
      return n;
    } catch (e) {
      const code = e?.original?.code || e?.parent?.code;
      if (code !== 'ER_NO_SUCH_TABLE' && code !== 'ER_BAD_FIELD_ERROR') throw e;
      if (failClosed) { out[`${key}_unknown`] = 1; }
      return 0;
    }
  };
  const id = client.id;
  const simple = ['calendar_event_attendees', 'client_contacts', 'client_interactions', 'client_subscriptions', 'conversations', 'documents',
    'email_threads', 'files', 'guest_links', 'intake_cases', 'invoices', 'kb_documents', 'post_billing_terms', 'project_notes', 'quotes',
    'survey_recipients', 'client_notice_recipients', 'post_clients', 'tasks', 'workspace_inquiries'];
  for (const t of simple) {
    const n = await q(t, `SELECT COUNT(*) n FROM \`${t}\` WHERE client_id = ?`, [id]);
    if (n) out[t] = n;
  }
  // 프로젝트 연결 — 화면 삭제와 같은 술어(client_id · 계정 contact_user_id) + 이메일만 붙은 옛 행
  const email = client.user?.email || client.invite_email || null;
  const pc = await q('project_clients', `SELECT COUNT(*) n FROM project_clients pc JOIN projects p ON p.id = pc.project_id AND p.business_id = ?
    WHERE pc.client_id = ? ${client.user_id ? 'OR pc.contact_user_id = ?' : ''} ${email ? 'OR (pc.client_id IS NULL AND pc.contact_user_id IS NULL AND pc.contact_email = ?)' : ''}`,
  [businessId, id, ...(client.user_id ? [client.user_id] : []), ...(email ? [email] : [])]);
  if (pc) out.project_clients = pc;
  // JSON 배열 칸 — 단일 칸(client_id)에 안 잡힌 행만 더한다(같은 행 두 번 안 셈)
  for (const [t, col] of Object.entries(CLIENT_JSON_COLUMNS)) {
    const hasSingle = t === 'kb_documents';
    const n = await q(`${t}.${col}`, `SELECT COUNT(*) n FROM \`${t}\` WHERE business_id = ? AND JSON_CONTAINS(\`${col}\`, CAST(? AS JSON))${hasSingle ? ' AND (client_id IS NULL OR client_id <> ?)' : ''}`,
      [businessId, String(id), ...(hasSingle ? [id] : [])]);
    if (n) out[t] = (out[t] || 0) + n;
  }
  // 설문 발행 대상(다형 참조 subject_type='client')
  const si = await q('survey_issues', "SELECT COUNT(*) n FROM survey_issues WHERE subject_type = 'client' AND subject_id = ?", [id]);
  if (si) out.survey_issues = si;
  const st = await q('client_stage_history', 'SELECT COUNT(*) n FROM client_stage_history WHERE client_id = ?', [id]);
  if (st > 1) out.client_stage_history = st;
  return out;
}

/**
 * 보관 / 되살리기 — 옛 `POST /api/clients/:biz/:id/archive` 본문 그대로.
 * @returns {{ok:true, client, changed:boolean, target}|{ok:false, code, http, quota?}}
 */
async function archiveClient(actor, businessId, clientId, want, opts = {}) {
  const denied = await assertClientOwner(actor, businessId);
  if (denied) return { ok: false, ...denied };
  const client = opts.client || await Client.findOne({ where: { id: clientId, business_id: businessId } });
  if (!client) return { ok: false, code: 'Client not found', http: 404 };
  const w = want || (client.status === 'archived' ? 'active' : 'archived');
  if (!['active', 'archived'].includes(w)) return { ok: false, code: 'invalid status', http: 400 };
  // 문의 고객을 보관하면 한도 계수(≠prospect)에 들어가 조용히 정식 고객이 된다 — 종결은 Q sale «무산» 단계로
  if (client.status === 'prospect') return { ok: false, code: 'prospect_use_stage', http: 409 };
  const { reactivatedStatusOf } = require('../clientAccess');
  const target = w === 'archived' ? 'archived' : reactivatedStatusOf(client);
  if (target === client.status) return { ok: true, client, changed: false, target };
  const planEngine = require('../plan');
  if (target === 'active' && client.user_id && client.status !== 'active') {
    const planCan = await planEngine.can(businessId, 'add_client');
    if (!planCan.ok) return { ok: false, code: 'quota', http: 422, quota: planEngine.buildQuotaError(planCan, businessId) };
  }
  const before = { status: client.status };
  await client.update({ status: target });
  try { planEngine.invalidateBusinessCache(businessId); } catch { /* 캐시일 뿐이다 */ }
  if (target === 'archived') await require('../inviteNotify').dismissInviteNotice('client', client.id);
  const { createAuditLog } = require('../auditService');
  await createAuditLog({
    userId: actor.userId, businessId,
    action: target === 'archived' ? 'client.archived' : 'client.activated',
    targetType: 'client', targetId: client.id,
    oldValue: before, newValue: { status: target, ...(opts.via ? { via: opts.via } : {}) },
  });
  const links = await require('../../models').ProjectClient.findAll({ where: { client_id: client.id }, attributes: ['contact_user_id'], raw: true });
  await syncClientSockets(actor, businessId, client.user_id, links.map((l) => l.contact_user_id));
  emitClient(actor, businessId, client.id, 'client:updated');
  return { ok: true, client, changed: true, target };
}

/**
 * 완전 삭제 — 옛 `DELETE /api/clients/:biz/:id` 본문 + 트랜잭션·행 잠금.
 *   opts.requireNoHistory(Cue 길): 계정 없는 고객(user_id NULL)·prospect 아님·흔적 0 일 때만.
 *   opts.expectNameHash: 사람이 본 이름(제안 때) 해시 — 실행 때 이름이 바뀌었으면 거절.
 * @returns {{ok:true, id, removed_project_links, snapshot}|{ok:false, code, http, footprint?}}
 */
async function eraseClient(actor, businessId, clientId, opts = {}) {
  const denied = await assertClientOwner(actor, businessId);
  if (denied) return { ok: false, ...denied };
  const { sequelize } = require('../../config/database');
  const { ProjectClient, Project } = require('../../models');
  const { Op } = require('sequelize');
  const { projectLinkWhere } = require('../clientAccess');
  const { stripClientSecrets } = require('../clientResponse');
  let result;
  let dismissIds = null;
  try {
    result = await sequelize.transaction(async (transaction) => {
      const client = await loadClientForWrite(businessId, clientId, transaction);
      if (!client) return { ok: false, code: 'Client not found', http: 404 };
      if (opts.expectNameHash && nameHash(client.display_name) !== opts.expectNameHash) return { ok: false, code: 'target_changed', http: 409 };
      if (opts.requireNoHistory) {
        if (client.user_id) return { ok: false, code: 'client_has_account', http: 409 };
        if (client.status === 'prospect') return { ok: false, code: 'prospect_use_stage', http: 409 };
        const fp = await clientFootprint(businessId, client, transaction);
        if (Object.keys(fp).length) return { ok: false, code: 'client_has_history', http: 409, footprint: fp };
      } else {
        const fp = await clientFootprint(businessId, client, transaction, { failClosed: false });
        const hard = HARD_BLOCK_TABLES.filter((t) => fp[t]);
        if (hard.length) return { ok: false, code: 'client_has_billing_or_links', http: 409, footprint: Object.fromEntries(hard.map((t) => [t, fp[t]])) };
      }
      const email = client.user?.email || client.invite_email || null;
      const pcRows = await ProjectClient.findAll({
        include: [{ model: Project, attributes: ['id', 'business_id'], where: { business_id: businessId } }],
        where: { [Op.or]: [projectLinkWhere(client), ...(email ? [{ client_id: null, contact_user_id: null, contact_email: email }] : [])] },
        transaction,
      });
      dismissIds = pcRows.map((pc) => pc.id);
      for (const pc of pcRows) await pc.destroy({ transaction });
      const snapshot = stripClientSecrets(client.toJSON());
      delete snapshot.user;
      await client.destroy({ transaction });
      return { ok: true, id: client.id, removed_project_links: pcRows.length, contact_user_ids: pcRows.map((pc) => pc.contact_user_id), snapshot, email, display_name: client.display_name };
    });
  } catch (e) {
    if (e && /foreign key constraint/i.test(String(e.message))) return { ok: false, code: 'client_has_billing_or_links', http: 409 };
    throw e;
  }
  if (!result.ok) return result;
  { const dn = require('../inviteNotify').dismissInviteNotice; await dn('client', result.id); if (dismissIds?.length) await dn('project_client', dismissIds); }
  try { require('../plan').invalidateBusinessCache(businessId); } catch { /* 캐시일 뿐이다 */ }
  const { createAuditLog } = require('../auditService');
  await createAuditLog({
    userId: actor.userId, businessId,
    action: 'client.deleted', targetType: 'client', targetId: result.id,
    // 지운 고객 행 전체(비밀값 제외) — 되돌릴 길이 없으므로 이것이 유일한 복구 근거다(Fable FIX-6)
    oldValue: { display_name: result.display_name, email: result.email, removed_project_links: result.removed_project_links, snapshot: result.snapshot },
    newValue: opts.via ? { via: opts.via } : null,
  });
  await syncClientSockets(actor, businessId, result.snapshot.user_id, result.contact_user_ids);
  emitClient(actor, businessId, result.id, 'client:deleted');
  return result;
}

const ioOf = (actor) => actor?.req?.app?.get?.('io') || global.__planqIo || null;

/** 보관·해제·삭제 뒤 — 그 고객의 열린 화면을 지금 볼 수 있는 방에만 남긴다(해제면 신청해 둔 방에 다시 들인다). 계정 없는 고객은 할 일 없음. */
//   contactIds — 이 고객 이름으로 프로젝트에 붙은 다른 담당자 계정(같이 닫히고 같이 열린다 · clientAccess.liveProjectLinks ①)
async function syncClientSockets(actor, businessId, userId, contactIds = []) {
  for (const uid of new Set([userId, ...contactIds].map(Number).filter(Boolean))) await require('../socketRevoke').syncRoomsToRole(ioOf(actor), uid, businessId);
}

/** 신호만(id·business_id) — 받는 화면은 다시 읽는다. req 가 있으면 그 io, 없으면 전역. */
function emitClient(actor, businessId, id, event) {
  try {
    const io = ioOf(actor);
    if (io) io.to(`business:${businessId}`).emit(event, { id, business_id: Number(businessId) });
  } catch { /* 신호일 뿐이다 */ }
}

module.exports = { CLIENT_JSON_COLUMNS, saveInquiryClient, archiveClient, eraseClient, clientFootprint, CLIENT_REF_TABLES, HARD_BLOCK_TABLES, nameHash, normName: norm, assertClientOwner };
