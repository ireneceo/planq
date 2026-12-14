// routes/invoice_chat.js — 청구서를 채팅방에 올리기 (2026-12-01 Irene «채팅방에 넣을 수가 없네» · Fable 설계 권고 · Irene «권고대로»)
//
//   GET  /api/businesses/:businessId/invoices/:id/chat-target      — 고객 방이 어디인가 · 이미 카드가 있나(«보내기» 메뉴 비활성 + 이유)
//   POST /api/businesses/:businessId/invoices/:id/chat-post         — 고객 방에 청구서 카드를 (다시) 올린다 {force?, conversation_id?, shared_confirmed?}
//   GET  /api/businesses/:businessId/invoice-team-rooms             — 팀 방(고객·게스트 없는 방) 고르기 목록
//   POST /api/businesses/:businessId/invoices/:id/team-share        — 팀 방에 참고 카드 {conversation_id}
//   GET  /api/businesses/:businessId/invoice-ref-cards/:id          — 팀 방 카드 본문(보는 사람 권한으로)
//
//   ★ 고객 방 올리기는 **추적되는 발송 한 문**(services/invoiceDelivery.queueDelivery) — 발송 칩·이력(delivered)·결제 시 카드 갱신이 같이 간다.
//     방은 chatTargetFor 한 함수(표시·배달이 같다). 결제자 본인 알림은 이 청구서 카드가 처음 나갈 때만(다시 올리면 알림 없음).
//   ★ 팀 방 카드는 **참조 카드** — 메시지에는 card_type·invoice_id 만(번호·금액을 남기지 않는다: 알림·미리보기·검색·Cue 로 먼저 나간다).
//     볼 때 보는 사람의 Q bill 읽기 권한으로 다시 읽는다 — 권한 없으면 금액도 번호도 없다.
//     방 판정은 services/profileCard.roomRejectReason 한 함수(고객·게스트·안내방 거절) · 고객에게는 자리도 없다(messageVisibility STAFF_ONLY_CARD_TYPES).
//   ★ 꼬리 경로만 — businesses.js 보다 앞에 마운트(server.js).
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { menuAllows } = require('../middleware/menu_permission');
const { sequelize } = require('../config/database');
const pc = require('../services/profileCard');
const { appUrl } = require('../utils/appUrl');

const intId = (v) => ((typeof v === 'number' && Number.isInteger(v) && v > 0) || (typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v)) ? Number(v) : 0);
const NOT_POSTABLE = ['draft', 'canceled'];
// platformroom-exempt: 방을 세지 않고 id 로 한 방만 읽거나 conversationListWhere 로 거른 목록을 profileCard.roomRejectReason 허용 목록(internal·group)으로 다시 거른다

function isStaffReq(req) {
  return ['owner', 'admin', 'member'].includes(req.businessRole) || req.user.platform_role === 'platform_admin';
}
async function canQbill(req, level) {
  return isStaffReq(req) && (await menuAllows(Number(req.params.businessId), req.user, 'qbill', level));
}
async function loadInvoice(req) {
  const { Invoice } = require('../models');
  const id = intId(req.params.id);
  if (!id) return null;
  return Invoice.findOne({ where: { id, business_id: Number(req.params.businessId) } });
}
async function scopeOf(req) {
  const { getUserScope } = require('../middleware/access_scope');
  return getUserScope(req.user.id, Number(req.params.businessId), req.user.platform_role);
}

/** 이 방에 이 청구서의 고객용 카드가 이미 있나(지운 메시지 제외) */
async function cardInRoom(invoiceId, convId) {
  const { Message } = require('../models');
  const where = {
    kind: 'card',
    is_deleted: { [Op.not]: true },
    [Op.and]: [
      sequelize.literal("JSON_UNQUOTE(JSON_EXTRACT(`meta`, '$.card_type')) = 'invoice'"),
      sequelize.literal(`JSON_EXTRACT(\`meta\`, '$.invoice_id') = ${Number(invoiceId)}`),
    ],
  };
  if (convId) where.conversation_id = convId;
  return Message.count({ where });
}

async function targetOf(invoice) {
  if (!(invoice.project_id || invoice.client_id)) return { conv: null, reason: 'no_client' };
  const { conversation: conv, reason } = await require('../services/invoiceDelivery').chatTargetWithReason(invoice);
  return conv ? { conv, reason: null } : { conv: null, reason: reason || 'no_conversation' };   // room_shared = 그 고객 방에 다른 고객이 있음
}

/** 청구 고객의 계정들(고객 행 계정 + 프로젝트 고객 연락 계정). */
async function invoiceClientUserIds(invoice) {
  const { Client, ProjectClient } = require('../models');
  const out = new Set();
  if (!invoice.client_id) return out;
  const cl = await Client.findOne({ where: { id: invoice.client_id, business_id: invoice.business_id }, attributes: ['user_id'] });
  if (cl?.user_id) out.add(Number(cl.user_id));
  const pcs = await ProjectClient.findAll({ where: { client_id: invoice.client_id, contact_user_id: { [Op.ne]: null } }, attributes: ['contact_user_id'] });
  for (const r of pcs) out.add(Number(r.contact_user_id));
  return out;
}

/**
 * 사람이 고른 방(공용 고객방 포함) — docs/CUSTOMER_ROOM_CREATION_DESIGN.md §3.
 *   청구 프로젝트의 살아 있는 고객방 ∧ 청구 고객 계정이 참여자. 다른 고객이 있으면 shared_confirmed(그 방 고객 client_id 목록)가
 *   서버 값과 같아야 한다 — 다르면 409 room_shared + 이름(cc_confirmed 와 같은 모양). 자동 발행·cron 은 이 길을 못 쓴다.
 * @returns {{ conv } | { error: { status, message, data? } }}
 */
async function pickedRoomOf(req, invoice, convId) {
  const { Conversation, ConversationParticipant } = require('../models');
  const conv = await Conversation.findOne({ where: { id: convId, business_id: invoice.business_id } });
  if (!conv || !invoice.project_id || Number(conv.project_id) !== Number(invoice.project_id) || conv.channel_type !== 'customer' || conv.archived_at) {
    return { error: { status: 400, message: 'invalid_conversation_id' } };
  }
  if (!(await require('../middleware/access_scope').canAccessConversation(req.user.id, conv, await scopeOf(req)))) return { error: { status: 403, message: 'forbidden' } };
  const own = await invoiceClientUserIds(invoice);
  const inRoom = own.size ? await ConversationParticipant.count({ where: { conversation_id: conv.id, user_id: [...own] } }) : 0;
  if (!inRoom) return { error: { status: 400, message: 'client_not_in_room' } };
  const others = (await require('../services/project_channel').roomCustomers(conv))
    .filter((c) => !c.pending && !(c.user_id && own.has(Number(c.user_id))) && Number(c.client_id) !== Number(invoice.client_id));
  if (others.length) {
    const want = [...new Set(others.map((c) => Number(c.client_id) || 0))].sort((a, b) => a - b).join(',');
    const raw = Array.isArray(req.body?.shared_confirmed) ? req.body.shared_confirmed : null;
    const got = raw ? [...new Set(raw.map((v) => Number(v) || 0))].sort((a, b) => a - b).join(',') : null;
    if (got !== want) {
      return { error: { status: 409, message: 'room_shared', data: { conversation: { id: conv.id, title: conv.title || null }, customers: others.map((c) => ({ client_id: c.client_id, name: c.name })) } } };
    }
  }
  return { conv };
}

/** 청구 고객이 참여한 이 청구 프로젝트의 살아 있는 고객방 + 그 방의 다른 고객 이름(직원 전용 · 보는 사람이 볼 수 있는 방만). */
async function sharedRoomsOf(req, invoice) {
  if (!invoice.project_id) return [];
  const { Conversation, ConversationParticipant } = require('../models');
  const own = await invoiceClientUserIds(invoice);
  if (!own.size) return [];
  const parts = await ConversationParticipant.findAll({ where: { user_id: [...own] }, attributes: ['conversation_id'] });
  if (!parts.length) return [];
  const convs = await Conversation.findAll({
    where: { id: [...new Set(parts.map((x) => x.conversation_id))], business_id: invoice.business_id, project_id: invoice.project_id, channel_type: 'customer', archived_at: null },
    order: [['id', 'ASC']],
  });
  const scope = await scopeOf(req);
  const out = [];
  for (const cv of convs) {
    if (!(await require('../middleware/access_scope').canAccessConversation(req.user.id, cv, scope))) continue;
    const others = (await require('../services/project_channel').roomCustomers(cv))
      .filter((c) => !c.pending && !(c.user_id && own.has(Number(c.user_id))) && Number(c.client_id) !== Number(invoice.client_id));
    out.push({ id: cv.id, title: cv.title || null, customers: others.map((c) => ({ client_id: c.client_id, name: c.name })) });
  }
  return out;
}

router.get('/:businessId/invoices/:id/chat-target', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!(await canQbill(req, 'read'))) return errorResponse(res, 'forbidden', 403);
    const invoice = await loadInvoice(req);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    const { conv, reason } = await targetOf(invoice);
    const statusReason = NOT_POSTABLE.includes(invoice.status) ? `status_${invoice.status}` : null;
    // room_shared — 청구 고객이 들어가 있는 이 프로젝트 고객방(다른 고객과 같이 쓰는 방) 후보. 사람이 이름을 보고 고를 때만 올린다.
    const sharedRooms = reason === 'room_shared' ? await sharedRoomsOf(req, invoice) : [];
    const canWrite = await canQbill(req, 'write');
    return successResponse(res, {
      conversation: conv ? { id: conv.id, title: conv.title || null } : null,
      already_posted: conv ? (await cardInRoom(invoice.id, conv.id)) > 0 : false,
      can_post: !reason && !statusReason && canWrite,
      reason: statusReason || reason,
      shared_rooms: sharedRooms,
      can_post_shared: !statusReason && canWrite && sharedRooms.length > 0,
    });
  } catch (e) { return next(e); }
});

const chatPostLimiter = require('../middleware/costGuard').perUserDaily('invoice-chat-post', { perMin: 6, perDay: 60, message: 'too_many_requests' });
router.post('/:businessId/invoices/:id/chat-post', authenticateToken, ...chatPostLimiter, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!(await canQbill(req, 'write'))) return errorResponse(res, 'forbidden', 403);
    const invoice = await loadInvoice(req);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    if (NOT_POSTABLE.includes(invoice.status)) return errorResponse(res, 'not_postable', 400);
    const pickedId = intId(req.body?.conversation_id);
    let conv;
    if (pickedId) {
      const p = await pickedRoomOf(req, invoice, pickedId);
      if (p.error) return res.status(p.error.status).json({ success: false, message: p.error.message, ...(p.error.data ? { data: p.error.data } : {}) });
      conv = p.conv;
    } else {
      const t0 = await targetOf(invoice);
      if (!t0.conv) return errorResponse(res, t0.reason, 400);
      conv = t0.conv;
    }
    const force = req.body && req.body.force === true;
    // ★ 판정과 «보내는 중» 표시를 **한 잠금 안에서** 한다 — 카드는 발송이 백그라운드로 만들므로, 잠금 없이 «카드가 있나» 만 보면
    //   동시에 두 번 누를 때(두 탭·두 사람·재시도) 둘 다 «처음» 으로 보여 카드 두 장·결제자 알림 두 건이 됐다(Fable 완료 검증 2026-12-01 실측).
    //   청구서 행을 FOR UPDATE 로 잡고 chat_delivery=queued 를 커밋한 뒤에야 발송을 건다 → 두 번째 요청은 queued 를 보고 409(또는 force 면 알림 없이).
    const { Invoice } = require('../models');
    const t = await sequelize.transaction();
    let firstChat = false;
    try {
      const locked = await Invoice.findOne({ where: { id: invoice.id }, transaction: t, lock: t.LOCK.UPDATE });
      const cur = locked.meta?.chat_delivery || null;
      const inFlight = !!cur && ['queued', 'sending'].includes(cur.status);
      const inRoom = (await cardInRoom(invoice.id, conv.id)) > 0;
      if (!force && (inRoom || inFlight)) {
        await t.rollback();
        return res.status(409).json({ success: false, message: 'already_posted', data: { conversation: { id: conv.id, title: conv.title || null } } });
      }
      // 결제자 알림은 이 청구서 카드가 처음 나갈 때만 — 그리고 아직 돈을 받을 청구서일 때만(결제 끝난 건에 «청구서 도착» 을 보내지 않는다).
      //   «처음» = 살아 있는 카드 0장 ∧ 지금 나가는 중 아님. 옛 발송이 failed·skipped 로 끝난 기록은 «처음» 을 막지 않는다
      //   (발송 때 방이 없어 실패 → 나중에 올리기가 이 메뉴의 대표 경우 — 그때 고객 본인에게 아무 알림도 안 갔다, Fable 재판정 2026-12-02).
      //   동시 요청은 위 잠금 안에서 queued 를 보고 409·force 로 갈리므로 알림이 두 번 가지 않는다.
      firstChat = !inFlight && (await cardInRoom(invoice.id, null)) === 0 && !['paid'].includes(locked.status);
      await locked.update({ meta: { ...(locked.meta || {}), chat_delivery: { status: 'queued', queued_at: new Date().toISOString() } } }, { transaction: t });
      await t.commit();
    } catch (err) { try { await t.rollback(); } catch (_) { /* 이미 끝남 */ } throw err; }
    let token = invoice.share_token;
    if (!token) { token = require('crypto').randomBytes(32).toString('hex'); await invoice.update({ share_token: token }); }
    const shareUrl = `${appUrl()}/public/invoices/${token}`;
    require('../services/invoiceDelivery').queueDelivery({
      invoiceId: invoice.id,
      actorUserId: req.user.id,
      sendChat: true,
      sendEmail: false,
      message: req.body?.message ? String(req.body.message).slice(0, 1000) : '',
      shareUrl,
      io: req.app.get('io'),
      audience: 'customer',
      notifyPayer: firstChat,
      chatConversationId: pickedId ? conv.id : null,
    });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.chat_post', targetType: 'invoice', targetId: invoice.id, businessId: invoice.business_id,
      newValue: { invoice_number: invoice.invoice_number, conversation_id: conv.id, repost: !firstChat, force, picked: !!pickedId },
    });
    return successResponse(res, { queued: true, conversation: { id: conv.id, title: conv.title || null }, payer_notified: firstChat }, 'chat_post_queued');
  } catch (e) { return next(e); }
});

router.get('/:businessId/invoice-team-rooms', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!(await canQbill(req, 'read'))) return errorResponse(res, 'forbidden', 403);
    const { Conversation } = require('../models');
    const bizId = Number(req.params.businessId);
    const listWhere = await require('../middleware/access_scope').conversationListWhere(req.user.id, bizId, await scopeOf(req));
    if (!listWhere) return successResponse(res, []);
    const convs = await Conversation.findAll({
      where: { [Op.and]: [listWhere, { business_id: bizId, archived_at: null }] },
      attributes: ['id', 'title', 'channel_type', 'client_id', 'archived_at', 'last_message_at'],
      order: [['last_message_at', 'DESC']],
      limit: 100,
    });
    const out = [];
    for (const c of convs) {
      if (!(await pc.roomRejectReason(c))) out.push({ id: c.id, title: c.title || `#${c.id}`, channel_type: c.channel_type || 'internal', last_message_at: c.last_message_at });
    }
    return successResponse(res, out);
  } catch (e) { return next(e); }
});

router.post('/:businessId/invoices/:id/team-share', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!(await canQbill(req, 'read'))) return errorResponse(res, 'forbidden', 403);
    const invoice = await loadInvoice(req);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    const { Conversation } = require('../models');
    const bizId = Number(req.params.businessId);
    const convId = intId(req.body?.conversation_id);
    const conv = convId ? await Conversation.findOne({ where: { id: convId, business_id: bizId } }) : null;
    if (!conv) return errorResponse(res, 'invalid_conversation_id', 400);
    if (!(await require('../middleware/access_scope').canAccessConversation(req.user.id, conv, await scopeOf(req)))) return errorResponse(res, 'forbidden', 403);
    const roomWhy = await pc.roomRejectReason(conv);
    if (roomWhy) return errorResponse(res, roomWhy, 400);
    const msg = await require('../services/chatPost').postCardMessage({
      conv, senderId: req.user.id, io: req.app.get('io'),
      content: '[청구서]',
      meta: { card_type: 'invoice_ref', invoice_id: invoice.id },
    });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.team_share', targetType: 'invoice', targetId: invoice.id, businessId: bizId,
      newValue: { conversation_id: conv.id, message_id: msg.id },
    });
    return successResponse(res, { message_id: msg.id, conversation: { id: conv.id, title: conv.title || null } }, 'shared', 201);
  } catch (e) { return next(e); }
});

router.get('/:businessId/invoice-ref-cards/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!/^\d+$/.test(String(req.params.id))) return errorResponse(res, 'not_found', 404);
    // 권한 먼저 → 존재(권한 없는 사람에게 «삭제됨» 과 «권한 없음» 을 가르지 않는다)
    if (!(await canQbill(req, 'read'))) return successResponse(res, { state: 'no_permission', view: null });
    const inv = await loadInvoice(req);
    if (!inv) return successResponse(res, { state: 'not_available', view: null });
    return successResponse(res, {
      state: 'ok',
      view: {
        id: inv.id, invoice_number: inv.invoice_number, title: inv.title,
        grand_total: Number(inv.grand_total || 0), currency: inv.currency, status: inv.status, due_date: inv.due_date,
      },
    });
  } catch (e) { return next(e); }
});

module.exports = router;
