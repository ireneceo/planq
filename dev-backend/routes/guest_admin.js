// routes/guest_admin.js — 게스트 링크 **관리** (멤버용, 인증 필수) — 운영 #259
//
// 공개 표면(routes/guest.js)과 **파일을 나눈다.** 한 파일에 인증·무인증이 섞이면
//   다음 사람이 어느 라우트가 공개인지 못 본다. 여기는 전부 authenticateToken 이다.
// platformroom-exempt: 대화방은 URL 의 id 하나로만 찾고 세지 않는다 — 발급·발송은 assertGuestLinkIssuable 이 고객 방(customer)만 통과시킨다
const express = require('express');
const router = express.Router();
const { GuestLink, Client, Conversation, User, PlatformSetting, Business } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { attachWorkspaceScope, assertMemberOrAbove, canAccessConversation } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../services/auditService');
const { issueOrReuseSharedLink, urlForSharedLink, serializeGuestLink, serializeGuestContact, assertGuestLinkIssuable } = require('../services/guest_link');
const { guestLinkRecipient, sendGuestLinkMail, guestLinkMailLimit } = require('../services/guestLinkMail');


/** 관리 화면용 직렬화 — **원문 토큰은 없다**(해시만 저장하므로 복원 불가). */
// 직렬화는 services/guest_link.js 한 곳에 있다 — 프로젝트 발급 라우트와 같은 모양이어야 한다.
const serialize = serializeGuestLink;

// 사람 직렬화는 services/guest_link.js 의 serializeGuestContact 하나다 —
//   프로젝트 경로(routes/projects.js)와 **같은 함수**를 부른다. 베껴 두면 갈라진다(실제로 갈라졌다).
const serializeContact = serializeGuestContact;

// POST — 고객 한 곳에게 보낼 대화 링크(할 일 화면). 방 고르기·발급은 services/guestClientLink 한 곳. 메일은 보내지 않는다(복사만).
router.post('/:businessId/client-link/:clientId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const clientId = Number(req.params.clientId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) return errorResponse(res, 'forbidden', 403);
    if (!Number.isInteger(clientId) || clientId <= 0) return errorResponse(res, 'client_not_found', 404);
    const r = await require('../services/guestClientLink').linkForClient({ businessId, clientId, userId: req.user.id, scope: req.scope });
    if (!r.ok) {
      if (r.quota) return res.status(r.status).json(require('../services/plan').buildQuotaError(r.quota, businessId));
      return errorResponse(res, r.code, r.status);
    }
    if (r.roomCreated) {
      createAuditLog({ userId: req.user.id, businessId, action: 'create', targetType: 'conversation', targetId: r.room.id, newValue: { client_id: clientId, channel_type: 'customer', reason: 'client_link' } });
    }
    if (!r.reused) {
      createAuditLog({ userId: req.user.id, businessId, action: 'guest_link.create', targetType: 'GuestLink', targetId: r.link.id, newValue: { conversation_id: r.room.id, client_id: clientId, can_write: true, from: 'task' } });
    }
    return successResponse(res, { url: r.url, client_name: r.clientName, room_title: r.room.title, room_created: r.roomCreated }, r.reused ? 'reused' : 'issued', r.reused ? 200 : 201);
  } catch (err) { next(err); }
});

// GET — 이 대화방의 링크 목록
router.get('/:businessId/:id/guest-links', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 주소를 주는 것은 그 방을 읽게 하는 것이다 — 그 방을 볼 수 있는 사람만(security-detail 규칙 1 · 2026-12-31 Fable)
    const conv = await Conversation.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (conv && !(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);
    // ★ **shared 만 링크다.** 답글 알림을 신청한 사람마다 자식 행(kind='personal')이 생기는데,
    //   그것까지 여기 섞이면 등록자 수만큼 "링크" 가 늘고 각각 회수 버튼이 달린다 —
    //   등록자가 50명이면 정작 부모 링크가 목록에서 밀려난다.
    const rows = await GuestLink.findAll({
      where: { business_id: businessId, conversation_id: Number(req.params.id), kind: 'shared' },
      order: [['id', 'DESC']],
      limit: 50,
    });
    // 등록한 사람들 — 발급자는 **누가 이 링크를 쓰는지** 알아야 회수를 판단할 수 있다.
    const children = rows.length
      ? await GuestLink.findAll({
        where: { parent_link_id: rows.map((r) => r.id), kind: 'personal' },
        order: [['id', 'ASC']],
        limit: 500,
      })
      : [];
    const byParent = new Map();
    for (const c of children) {
      if (!byParent.has(c.parent_link_id)) byParent.set(c.parent_link_id, []);
      byParent.get(c.parent_link_id).push(serializeContact(c));
    }
    // 메일로 보낼 사람 — 화면이 누르기 전에 주소를 보여 주고 확인받는다. 발송 라우트와 **같은 함수**.
    const recipient = conv ? await guestLinkRecipient(conv, businessId) : null;
    return successResponse(res, rows.map((l) => ({
      ...serialize(l),
      // 주소를 **다시 볼 수 있다**(§B-2) — 파생 토큰의 살아 있는 링크만. 옛 난수 링크·회수된 것은 null.
      url: urlForSharedLink(l),
      contacts: byParent.get(l.id) || [],
      recipient,
    })));
  } catch (err) { next(err); }
});

// POST — 발급. **원문 토큰은 이 응답에만 1회** 나간다.
router.post('/:businessId/:id/guest-links', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    // ★ 게스트 링크 발급은 **고객(client)이 할 수 없다.** 멤버 이상만.
    //   client 가 스스로 링크를 만들면 그 링크가 또 퍼진다.
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const conversationId = Number(req.params.id);
    const conv = await Conversation.findOne({ where: { id: conversationId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    // ── fail-closed 3종 (S0) ─────────────────────────────────────────────
    //   여태 이 라우트는 **화면이 숨기는 것에만 의존**했다. 서버는 아무것도 안 봤다.
    //   화면 조건과 서버 술어가 갈리면, 갈린 쪽이 곧 우회로다.
    //   ★ 판정은 services/guest_link.js 의 **한 함수**다 — 프로젝트 발급과 같은 것을 부른다.
    //     복사해 두었더니 한쪽(프로젝트)에서 보관 검사가 죽은 코드가 됐다(2026-09-05).
    const blocked = await assertGuestLinkIssuable(conv, businessId);
    if (blocked) return errorResponse(res, blocked.code, blocked.status);

    // 고객은 **선택**이다 (2026-09-02). 멤버가 링크를 만들 때 아무것도 입력하지 않는다 —
    //   Irene: "왜 고객정보를 넣어야 해? 고객이 그냥 가볍게 들어와서 확인 및 소통".
    //   대화방에 고객이 붙어 있으면 그것을 그대로 쓰고(타임라인 연속성), 없으면 NULL.
    //   요청 body 의 client_id 는 **신뢰하지 않는다** — 대화방의 것을 쓴다(테넌트 우회 차단).
    let client = null;
    if (conv.client_id) {
      client = await Client.findOne({ where: { id: conv.client_id, business_id: businessId } });
      // 대화방이 가리키는 고객이 다른 워크스페이스면 데이터가 어긋난 것이다 — 붙이지 않고 넘어간다.
    }

    // 발급은 **멱등**이다(docs/GUEST_PROJECT_VIEW_DECISIONS.md §B-3) — 이 대화방에 살아 있는
    //   대화 링크가 있으면 그것을 돌려준다. 새로 만드는 문은 `replace` 하나(옛것을 회수하고 만든다).
    //   본체는 프로젝트 발급과 **같은 함수**다.
    const replace = req.body?.replace === true;
    // 옛 난수 링크를 닫지 않고 복사할 수 있는 새 주소만 받는 문 — 서비스가 «옛 링크일 때만» 만든다.
    const upgradeLegacy = req.body?.upgrade_legacy === true;
    let r;
    try {
      r = await issueOrReuseSharedLink({
        businessId,
        scope: 'conversation',
        conversationId,
        projectId: conv.project_id || null,
        client,
        createdBy: req.user.id,
        canWrite: req.body?.can_write !== false,
        guestName: req.body?.guest_name || null,
        replace,
        upgradeLegacy,
      });
    } catch (e) {
      if (e.code === 'guest_link_secret_missing') return errorResponse(res, 'guest_link_secret_missing', 500);
      throw e;
    }
    const { link } = r;

    if (!r.reused) {
      createAuditLog({
        userId: req.user.id, businessId,
        action: r.replacedId ? 'guest_link.replace' : 'guest_link.create', targetType: 'GuestLink', targetId: link.id,
        oldValue: r.replacedId ? { link_id: r.replacedId } : (r.keptId ? { kept_legacy_link_id: r.keptId } : undefined),
        newValue: { conversation_id: conversationId, client_id: client ? client.id : null, can_write: link.can_write },
      });
    }

    return successResponse(res, { ...serialize(link), url: r.url },
      r.reused ? 'reused' : 'issued', r.reused ? 200 : 201);
  } catch (err) { next(err); }
});

// POST — 이 링크를 대화방 고객에게 **메일로** 보낸다(2026-11-19). 받는 주소는 서버가 정한다(services/guestLinkMail).
//   외부 발송이라 사람당 분 5회·하루 50회.
router.post('/:businessId/:id/guest-links/:linkId/email', authenticateToken, attachWorkspaceScope(), // audit-exempt: 감사는 sendGuestLinkMail 이 남긴다(guest_link.email)
  ...guestLinkMailLimit, async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
        return errorResponse(res, 'forbidden', 403);
      }
      const conv = await Conversation.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
      if (!conv) return errorResponse(res, 'conversation_not_found', 404);
      if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);
      const link = await GuestLink.findOne({
        where: { id: Number(req.params.linkId), business_id: businessId, conversation_id: conv.id, kind: 'shared' },
      });
      if (!link) return errorResponse(res, 'not_found', 404);
      const r = await sendGuestLinkMail({
        link, url: urlForSharedLink(link), conv, businessId, userId: req.user.id,
        expectEmail: typeof req.body?.expect_email === 'string' ? req.body.expect_email : null,
      });
      if (!r.ok) return errorResponse(res, r.code, r.status);
      return successResponse(res, { to: r.to, suppressed: r.suppressed }, r.suppressed ? 'suppressed' : 'sent');
    } catch (err) { next(err); }
  });

// DELETE — 회수 (단건). 즉시 404 가 된다.
router.delete('/:businessId/:id/guest-links/:linkId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 끊기도 그 방을 볼 수 있는 사람만(2027-01-01 — 네 문 중 여기만 비어 있었다). 지워진 방의 링크는 그대로 끊을 수 있다.
    const conv = await Conversation.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (conv && !(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);
    const link = await GuestLink.findOne({
      where: { id: Number(req.params.linkId), business_id: businessId, conversation_id: Number(req.params.id) },
    });
    if (!link) return errorResponse(res, 'not_found', 404);
    // 회수 본체는 services/guest_link.js 의 revokeGuestLink 하나다 —
    //   프로젝트 경로(routes/projects.js)와 **같은 함수**를 부른다. 베껴 두면 반드시 갈라진다.
    const { revokeGuestLink } = require('../services/guest_link');
    const r = await revokeGuestLink(link, { userId: req.user.id });
    if (r.already) return successResponse(res, serialize(link), 'already_revoked');
    createAuditLog({
      userId: req.user.id, businessId,
      action: 'guest_link.revoke', targetType: 'GuestLink', targetId: link.id,
      oldValue: { revoked_at: null }, newValue: { revoked_at: link.revoked_at },
    });
    return successResponse(res, serialize(link), 'revoked');
  } catch (err) { next(err); }
});

module.exports = router;
