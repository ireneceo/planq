// routes/link_suggest.js — «연결 제안» 과 문서↔고객 이름표 (2026-12-29 · D137 · docs/LINK_SUGGEST_DESIGN.md §2.3)
//   전부 직원만(고객 역할 403). 메일 연결 수락은 **새 문을 만들지 않는다** —
//     이 메일만 = PUT /api/businesses/:biz/email-threads/:id · 이 주소 전부 = POST /api/sale/:biz/clients/:cid/contacts.
//   라우터 둘: suggest = /api/link-suggest · posts = /api/clients(…/:clientId/posts — clients.js 앞에 마운트).
const express = require('express');
const { Op } = require('sequelize');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu, menuAllows } = require('../middleware/menu_permission');
const { getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../services/auditService');
const { blockClient, readChain, writeChain, broadcast, findClient } = require('../services/saleCommon');
const { accessibleAccountIds } = require('../services/mailIdentity');
const { menuReader } = require('../services/cueMenuGate');
const LS = require('../services/linkSuggest');
const PC = require('../services/postClients');

const suggest = express.Router();
const posts = express.Router();

const scopeOf = (req, businessId) => getUserScope(req.user.id, businessId, req.user.platform_role);

/** 볼 수 있는 메일함의 스레드만 — PUT email-threads 와 같은 문. */
async function readableThread(req, businessId, id) {
  const acct = await accessibleAccountIds(businessId, req.user.id);
  if (!acct.length || !Number(id)) return null;
  return require('../models').EmailThread.findOne({
    where: { id: Number(id), business_id: businessId, account_id: { [Op.in]: acct } },
    attributes: ['id', 'client_id', 'status', 'last_message_at'],
  });
}

suggest.get('/:businessId/email-thread/:id', authenticateToken, checkBusinessAccess, blockClient, requireMenu('qmail', 'read'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const thread = await readableThread(req, businessId, req.params.id);
    if (!thread) return errorResponse(res, 'thread_not_found', 404);
    // 고객 이름은 Q sales 를 볼 수 있는 사람에게만 — 고객 목록(GET /api/clients)과 같은 문
    if (!(await menuReader(await scopeOf(req, businessId), businessId))('qsale')) return successResponse(res, null);
    const s = await LS.forThread(businessId, thread);
    // «이 주소의 메일 모두» 는 담당자 추가라 Q sales 쓰기가 있어야 한다 — 눌러도 거절될 단추를 주지 않는다
    return successResponse(res, s && { ...s, can_add_contact: await menuAllows(businessId, req.user, 'qsale', 'write') });
  } catch (err) { next(err); }
});

suggest.get('/:businessId/client/:clientId', ...readChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const client = await findClient(businessId, req.params.clientId);
    if (!client) return errorResponse(res, 'Client not found', 404);
    const scope = await scopeOf(req, businessId);
    const can = await menuReader(scope, businessId);
    const idx = await LS.buildIndex(businessId);
    const [mails, docs] = await Promise.all([
      can('qmail') ? accessibleAccountIds(businessId, req.user.id).then((a) => LS.mailsForClient(businessId, client.id, a, idx)) : [],
      can('qdocs') ? LS.postsForClient(businessId, client.id, scope, idx) : [],
    ]);
    return successResponse(res, { mails, posts: docs, can_link: await menuAllows(businessId, req.user, 'qsale', 'write') });
  } catch (err) { next(err); }
});

/** [아니요]·되돌리기의 출처 확인 — 볼 수 없는 자료에는 판단도 남길 수 없다. 통과하면 저장할 칸, 아니면 응답을 끝내고 null. */
async function dismissTarget(req, res) {
  const businessId = Number(req.params.businessId);
  const { source_type: type, source_id: sid, client_id: cid } = req.body || {};
  if (!['email_thread', 'post'].includes(type)) { errorResponse(res, 'invalid_source', 400); return null; }
  const scope = await scopeOf(req, businessId);
  const can = await menuReader(scope, businessId);
  if (!can('qsale')) { errorResponse(res, 'forbidden', 403); return null; }
  const client = await findClient(businessId, cid);
  if (!client) { errorResponse(res, 'invalid_client', 400); return null; }
  if (type === 'post') {
    if (!can('qdocs')) { errorResponse(res, 'post_not_found', 404); return null; }
    try { await PC.readablePost(businessId, sid, scope); } catch (e) {
      if (!(e instanceof PC.PostClientError)) throw e;
      errorResponse(res, e.code, e.status); return null;
    }
  } else if (!(await readableThread(req, businessId, sid))) { errorResponse(res, 'thread_not_found', 404); return null; }
  return { business_id: businessId, source_type: type, source_id: Number(sid), client_id: client.id };
}

suggest.post('/:businessId/dismiss', authenticateToken, checkBusinessAccess, blockClient, async (req, res, next) => {
  try {
    const row = await dismissTarget(req, res); if (!row) return;
    const { LinkSuggestDismissal } = require('../models');
    const [, created] = await LinkSuggestDismissal.findOrCreate({
      where: { source_type: row.source_type, source_id: row.source_id, client_id: row.client_id },
      defaults: { business_id: row.business_id, dismissed_by: req.user.id },
    });
    if (created) createAuditLog({ userId: req.user.id, businessId: row.business_id, action: 'link_suggest.dismiss', targetType: 'client', targetId: row.client_id, newValue: { source_type: row.source_type, source_id: row.source_id } });
    return successResponse(res, { dismissed: true });
  } catch (err) { next(err); }
});

suggest.delete('/:businessId/dismiss', authenticateToken, checkBusinessAccess, blockClient, async (req, res, next) => {
  try {
    const row = await dismissTarget(req, res); if (!row) return;
    const n = await require('../models').LinkSuggestDismissal.destroy({ where: row });
    if (n) createAuditLog({ userId: req.user.id, businessId: row.business_id, action: 'link_suggest.undismiss', targetType: 'client', targetId: row.client_id, oldValue: { source_type: row.source_type, source_id: row.source_id } });
    return successResponse(res, { dismissed: false });
  } catch (err) { next(err); }
});

// ─── 문서 ↔ 고객 이름표 ─────────────────────────────────────────
async function postCtx(req, res) {
  const businessId = Number(req.params.businessId);
  const client = await findClient(businessId, req.params.clientId);
  if (!client) { errorResponse(res, 'invalid_client', 400); return null; }
  return { businessId, clientId: client.id, scope: await scopeOf(req, businessId) };
}
const done = (req, c) => broadcast(req, c.businessId, 'client:updated', { id: c.clientId, business_id: c.businessId });
const fail = (res, next, e) => (e instanceof PC.PostClientError ? errorResponse(res, e.code, e.status) : next(e));

posts.get('/:businessId/:clientId/posts', ...readChain, requireMenu('qdocs', 'read'), async (req, res, next) => {
  try {
    const c = await postCtx(req, res); if (!c) return;
    return successResponse(res, await PC.listForClient(c.businessId, c.clientId, c.scope));
  } catch (e) { return fail(res, next, e); }
});

posts.post('/:businessId/:clientId/posts', ...writeChain, requireMenu('qdocs', 'read'), async (req, res, next) => {
  try {
    const c = await postCtx(req, res); if (!c) return;
    const via = (req.body || {}).via === 'suggest' ? 'suggest' : 'manual';
    const { post, created } = await PC.link({ ...c, postId: (req.body || {}).post_id, via });
    if (created) {
      createAuditLog({ userId: req.user.id, businessId: c.businessId, action: 'client.post_link', targetType: 'client', targetId: c.clientId, newValue: { post_id: post.id, via } });
      done(req, c);
    }
    return successResponse(res, { id: post.id, title: post.title, already: !created }, created ? 'created' : undefined, created ? 201 : 200);
  } catch (e) { return fail(res, next, e); }
});

posts.delete('/:businessId/:clientId/posts/:postId', ...writeChain, requireMenu('qdocs', 'read'), async (req, res, next) => {
  try {
    const c = await postCtx(req, res); if (!c) return;
    const { post, removed } = await PC.unlink({ ...c, postId: req.params.postId });
    if (removed) {
      createAuditLog({ userId: req.user.id, businessId: c.businessId, action: 'client.post_unlink', targetType: 'client', targetId: c.clientId, oldValue: { post_id: post.id } });
      done(req, c);
    }
    return successResponse(res, { id: post.id, removed: !!removed });
  } catch (e) { return fail(res, next, e); }
});

module.exports = { suggest, posts };
