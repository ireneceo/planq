// 서버 연결 열쇠(service key) — 상황판 → PlanQ 받은편지함 1단계 (설계 docs/BOARD_SERVICE_KEY_DESIGN.md · Fable 설계 FIX 1~13).
//
//   워크스페이스마다 «서버 AI» 계정(is_ai, role ai, Cue 와 다른 계정) 하나 + 그 계정의 agent_grants 한 행(provider 'service').
//   사람 연결(OAuth 동의)과 섞지 않는다 — 사람 grant 의 provider 는 providerForRedirect 에서만 나와 'service' 가 될 수 없다.
//   이 열쇠로 되는 것: create_task(요청)·cancel_task(서버 AI 가 만든 상황판 업무만) 두 개. 읽기·삭제·청구·대화·메일 없음.
//   ★ 판정 상수·함수는 이 파일 한 곳. 다른 곳은 isServicePrincipal / isServiceChannel / isSystemAiMember 만 부른다.
const crypto = require('crypto');

const SERVICE_PROVIDER = 'service';
const SERVICE_CLIENT_ID = 'planq-service';
const SERVICE_SCOPES = Object.freeze(['tasks:write']);
const BOARD_VIA = 'board';
// 허용 도구와 각 도구가 받는 칸 — **허용목록**(열거 거절이 아니다, Fable FIX-3). workspace_id 는 runTool 이 앞에서 뗀다.
const SERVICE_TOOL_ARGS = Object.freeze({
  create_task: Object.freeze(['title', 'description', 'assignee_user_id', 'as_request', 'project_id', 'due_date', 'idempotency_key']),
  cancel_task: Object.freeze(['task_id', 'reason', 'confirmation_token', 'idempotency_key']),
});
const SERVICE_TOOLS = Object.freeze(Object.keys(SERVICE_TOOL_ARGS));

/** grant 가 서버 열쇠 모양인가 — 셋이 다 맞아야 한다(FIX-11 이중 잠금). 하나라도 어긋나면 호출부가 invalid 로 닫는다. */
function serviceShape(grant) {
  if (!grant) return 'none';
  const isSvc = grant.provider === SERVICE_PROVIDER;
  const isSvcClient = grant.client_id === SERVICE_CLIENT_ID;
  if (!isSvc && !isSvcClient) return 'human';
  const extra = Array.isArray(grant.extra_business_ids) ? grant.extra_business_ids : null;
  if (isSvc && isSvcClient && (extra === null || extra.length === 0)) return 'service';
  return 'broken';
}

const isServicePrincipal = (p) => !!(p && p.service === true && p.provider === SERVICE_PROVIDER);
/** 행동 계층 actor.channel — execute.runTool 만 세운다(사람 HTTP 경로는 channel 이 없다). */
const isServiceChannel = (actor) => !!(actor && actor.channel && actor.channel.kind === 'agent' && actor.channel.provider === SERVICE_PROVIDER);

function settingsOf(biz) {
  const perms = biz && biz.permissions && typeof biz.permissions === 'object' ? biz.permissions : {};
  const s = perms.service_agent && typeof perms.service_agent === 'object' ? perms.service_agent : {};
  return { userId: Number(s.user_id) || null, issuedBy: Number(s.issued_by) || null };
}

/**
 * «Cue 가 아닌 AI 멤버» = 시스템 연결 계정(FIX-4) — role ai ∧ user_id ≠ businesses.cue_user_id.
 *   멤버 목록·담당자 후보·assertAssignable 이 같은 술어로 뺀다.
 */
async function systemAiUserIds(businessId, opts = {}) {
  // ★ 저장된 서버 AI 한 명만(permissions.service_agent.user_id) — «role ai ∧ ≠ cue» 전부로 잡으면 cue_user_id 가 비거나 어긋난
  //   옛 Cue 멤버가 명단에서 빠지고 배정이 막힌다(Fable 완료 검증 비차단 1). 저장 값이 role ai ∧ ≠ Cue 일 때만 인정.
  const { BusinessMember, Business } = require('../../models');
  const bid = Number(businessId);
  if (!bid) return new Set();
  const biz = await Business.findByPk(bid, { attributes: ['id', 'cue_user_id', 'permissions'], transaction: opts.transaction });
  const uid = settingsOf(biz).userId;
  if (!uid || Number(biz.cue_user_id) === uid) return new Set();
  const bm = await BusinessMember.findOne({ where: { business_id: bid, user_id: uid, role: 'ai' }, attributes: ['id'], transaction: opts.transaction });
  return bm ? new Set([uid]) : new Set();
}
async function isSystemAiMember(userId, businessId) {
  if (!userId || !businessId) return false;
  return (await systemAiUserIds(businessId)).has(Number(userId));
}

/**
 * 메뉴 문(FIX-2) — 서버 열쇠로 들어온 서버 AI 의 «업무 쓰기» 만 연다. 두 문(agent/menu.assertMenu · _subject.assertMenuWrite)이 이 함수 하나를 쓴다.
 *   getMemberMenuLevels·requireMenu 는 건드리지 않는다 — role ai 의 HTTP 진입 차단은 그대로.
 */
async function serviceMenuOk({ businessId, userId, menu, viaService }) {
  if (!viaService || menu !== 'qtask') return false;
  return isSystemAiMember(userId, businessId);
}

/**
 * 이 서버 AI 가 이 워크스페이스에서 열쇠를 쓸 수 있는가 — 발급·매 호출·refresh 같은 판정.
 *   is_ai ∧ active ∧ ≠ Cue ∧ 워크스페이스 살아 있음 ∧ role ai 멤버(removed_at NULL) ∧ 저장된 서버 AI 와 같음
 *   ∧ 열쇠를 발급한 사람이 지금 대표(대표 이전 = 열쇠 닫힘, FIX-10).
 */
async function canConnectService(userId, businessId) {
  const { User, BusinessMember, Business } = require('../../models');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'deleted_at', 'cue_user_id', 'owner_id', 'permissions'] });
  if (!biz || biz.deleted_at) return { ok: false, code: 'workspace_not_found' };
  const s = settingsOf(biz);
  if (!s.userId || s.userId !== Number(userId) || Number(biz.cue_user_id) === Number(userId)) return { ok: false, code: 'user_not_allowed' };
  if (!s.issuedBy || s.issuedBy !== Number(biz.owner_id)) return { ok: false, code: 'owner_changed' };
  const u = await User.findByPk(userId, { attributes: ['id', 'is_ai', 'status'] });
  if (!u || !u.is_ai) return { ok: false, code: 'user_not_allowed' };
  if (u.status !== 'active') return { ok: false, code: 'user_not_active' };
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null }, attributes: ['role'] });
  if (!bm || bm.role !== 'ai') return { ok: false, code: 'members_only' };
  return { ok: true, role: 'ai', platformRole: null };
}

/**
 * 서버 AI 계정을 찾거나 만든다(발급 트랜잭션 안, 사업장 행 잠금 뒤에만 부른다).
 *   식별은 businesses.permissions.service_agent.user_id — 이메일 조회로 입양하지 않는다(FIX-5).
 *   저장된 계정이 조건에 어긋나면 고치지 않고 실패한다(누가 바꿔 놓았는지 사람이 봐야 한다).
 */
async function ensureServiceUser(biz, t, lang = 'ko') {
  const { User, BusinessMember } = require('../../models');
  const s = settingsOf(biz);
  if (s.userId) {
    const u = await User.findByPk(s.userId, { attributes: ['id', 'is_ai', 'status'], transaction: t });
    const bm = u && await BusinessMember.findOne({ where: { user_id: u.id, business_id: biz.id }, transaction: t });
    if (!u || !u.is_ai || Number(biz.cue_user_id) === u.id || !bm || bm.role !== 'ai') {
      const e = new Error('service_user_invalid'); e.code = 'service_user_invalid'; throw e;
    }
    if (u.status !== 'active') await u.update({ status: 'active' }, { transaction: t });
    if (bm.removed_at) await bm.update({ removed_at: null }, { transaction: t });
    return u;
  }
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), 12);
  // 주소는 식별에 쓰지 않는다(위). 겹치지 않게 무작위 꼬리 — system.planq.kr 은 가입·주소 변경에서 막힌다.
  const email = `server-ai+${biz.id}.${crypto.randomBytes(4).toString('hex')}@system.planq.kr`;
  const u = await User.create({
    // 이름은 발급한 대표의 언어로 — 업무 상세·알림에 «요청한 사람» 으로 보인다(Cue 처럼 한 이름)
    email, password_hash: hash, name: lang === 'en' ? 'Server AI' : '서버 AI', name_localized: { ko: '서버 AI', en: 'Server AI' },
    is_ai: true, platform_role: 'user', status: 'active', language: lang === 'en' ? 'en' : 'ko',
  }, { transaction: t });
  await BusinessMember.create({ business_id: biz.id, user_id: u.id, role: 'ai', joined_at: new Date() }, { transaction: t });
  return u;
}

async function ensureServiceClient(t) {
  const { AgentClient } = require('../../models');
  // redirect_uris 빈 배열 — /agent/authorize 는 목록에 없는 주소로 코드를 못 낸다(동의 흐름에 못 씀). refresh 에만 쓰인다.
  await AgentClient.findOrCreate({
    where: { client_id: SERVICE_CLIENT_ID },
    defaults: { client_id: SERVICE_CLIENT_ID, client_name: 'PlanQ server key', redirect_uris: [], provider_hint: SERVICE_PROVIDER, token_endpoint_auth_method: 'none', metadata: {} },
    transaction: t,
  });
}

/** 살아 있는 서버 열쇠(이 워크스페이스) — 0 또는 1개. */
async function liveKeys(businessId, t) {
  const { AgentGrant } = require('../../models');
  return AgentGrant.findAll({ where: { business_id: businessId, provider: SERVICE_PROVIDER, client_id: SERVICE_CLIENT_ID, revoked_at: null }, transaction: t, ...(t ? { lock: t.LOCK.UPDATE } : {}) });
}

function auditKey(req, bid, actorUserId, action, grant, extra = {}) {
  // 누른 사람(대표)이 actor — grant.user_id(서버 AI)로 남기면 «서버 AI 가 한 일» 로 읽힌다(FIX-7). 토큰은 싣지 않는다.
  require('../auditService').logAudit(req, {
    userId: actorUserId, businessId: bid, action, targetType: 'agent_grant', targetId: grant.id,
    newValue: { provider: SERVICE_PROVIDER, client_id: SERVICE_CLIENT_ID, service_user_id: grant.user_id, scopes: grant.scopes, issued_by: actorUserId, ...extra },
  });
}

/**
 * 발급(다시 발급 포함) — 사업장 행 잠금 안에서 «살아 있는 열쇠 닫기 → 새로 만들기»(FIX-8). 토큰은 이 응답 한 번만.
 * @returns {{ access_token, refresh_token, token_url, client_id, expires_at, mcp_url, workspace_id, service_user_id }}
 */
async function issueKey(req, businessId, ownerId) {
  const { sequelize } = require('../../config/database');
  const { Business, AgentGrant } = require('../../models');
  const cfg = require('./config');
  const grants = require('./grants');
  if (!cfg.enabled() || !cfg.tokenSecret()) { const e = new Error('agent_disabled'); e.code = 'agent_disabled'; throw e; }
  const t = await sequelize.transaction();
  let grant; let user; const revoked = [];
  try {
    const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, transaction: t, lock: t.LOCK.UPDATE });
    if (!biz) { const e = new Error('workspace_not_found'); e.code = 'workspace_not_found'; throw e; }
    if (Number(biz.owner_id) !== Number(ownerId)) { const e = new Error('owner_only'); e.code = 'owner_only'; throw e; }
    const owner = await require('../../models').User.findByPk(ownerId, { attributes: ['language'], transaction: t });
    user = await ensureServiceUser(biz, t, owner && owner.language === 'en' ? 'en' : 'ko');
    await ensureServiceClient(t);
    for (const g of await liveKeys(biz.id, t)) {
      await g.update({ revoked_at: new Date(), revoked_reason: 'user', refresh_token_hash: null }, { transaction: t });
      revoked.push(g);
    }
    const perms = biz.permissions && typeof biz.permissions === 'object' ? { ...biz.permissions } : {};
    perms.service_agent = { user_id: user.id, issued_by: Number(ownerId), issued_at: new Date().toISOString() };
    biz.permissions = perms;
    biz.changed('permissions', true);
    await biz.save({ transaction: t });
    grant = await AgentGrant.create({
      user_id: user.id, business_id: biz.id, client_id: SERVICE_CLIENT_ID, provider: SERVICE_PROVIDER,
      scopes: [...SERVICE_SCOPES], extra_business_ids: null, activated_at: new Date(),
    }, { transaction: t });
    await t.commit();
  } catch (e) { await t.rollback().catch(() => {}); throw e; }
  for (const g of revoked) auditKey(req, businessId, ownerId, 'agent_grant.revoke', g, { reason: 'reissued' });
  const tokens = await grants.issueTokens(grant);
  auditKey(req, businessId, ownerId, 'agent_grant.create', grant);
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_url: `${cfg.ISSUER}/token`,
    client_id: SERVICE_CLIENT_ID,
    expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    mcp_url: cfg.RESOURCE,
    workspace_id: Number(businessId),
    service_user_id: user.id,
  };
}

async function revokeKey(req, businessId, ownerId) {
  const { sequelize } = require('../../config/database');
  const t = await sequelize.transaction();
  let rows = [];
  try {
    rows = await liveKeys(businessId, t);
    for (const g of rows) await g.update({ revoked_at: new Date(), revoked_reason: 'user', refresh_token_hash: null }, { transaction: t });
    await t.commit();
  } catch (e) { await t.rollback().catch(() => {}); throw e; }
  for (const g of rows) auditKey(req, businessId, ownerId, 'agent_grant.revoke', g, { reason: 'owner' });
  return rows.length;
}

/**
 * 워크스페이스 삭제(대표 삭제·계정 탈퇴 동반) — 서버 AI 를 Cue 와 같은 자리로 내리고 열쇠를 닫는다(FIX-10).
 *   복구는 계정만 되살리지 않는다 — 대표가 열쇠를 다시 발급하면 ensureServiceUser 가 되살린다.
 */
async function closeOnWorkspaceDelete(businessId, t) {
  const { User, AgentGrant } = require('../../models');
  const ids = [...(await systemAiUserIds(businessId, { transaction: t }))];
  if (ids.length) await User.update({ status: 'deleted' }, { where: { id: ids, is_ai: true }, transaction: t });
  await AgentGrant.update({ revoked_at: new Date(), revoked_reason: 'membership_lost', refresh_token_hash: null }, {
    where: { business_id: businessId, provider: SERVICE_PROVIDER, client_id: SERVICE_CLIENT_ID, revoked_at: null }, transaction: t,
  });
}

/** 화면 상태 — 토큰·해시 없음. */
async function keyStatus(businessId) {
  const { AgentGrant, User } = require('../../models');
  const g = await AgentGrant.findOne({
    where: { business_id: businessId, provider: SERVICE_PROVIDER, client_id: SERVICE_CLIENT_ID, revoked_at: null },
    order: [['id', 'DESC']], attributes: ['id', 'user_id', 'createdAt', 'last_used_at'],
  });
  if (!g) return { active: false };
  const u = await User.findByPk(g.user_id, { attributes: ['id', 'name'] });
  const can = await canConnectService(g.user_id, businessId);
  return {
    active: true, usable: !!can.ok, unusable_reason: can.ok ? null : can.code,
    issued_at: g.createdAt, last_used_at: g.last_used_at,
    service_user: u ? { user_id: u.id, name: u.name } : null,
  };
}

module.exports = {
  SERVICE_PROVIDER, SERVICE_CLIENT_ID, SERVICE_SCOPES, SERVICE_TOOLS, SERVICE_TOOL_ARGS, BOARD_VIA,
  serviceShape, isServicePrincipal, isServiceChannel, systemAiUserIds, isSystemAiMember, serviceMenuOk,
  canConnectService, issueKey, revokeKey, keyStatus, closeOnWorkspaceDelete,
};
