// 채팅 «비밀값으로 보내기» 문 넷 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md · Fable DESIGN-FIX)
//   POST /api/conversations/:businessId/:id/secret-messages                 보내기(메시지 + 금고 한 트랜잭션)
//   POST /api/conversations/:businessId/:id/messages/:msgId/secret/reveal   열기(볼 때마다 감사 chat.secret_reveal)
//   GET  /api/conversations/:businessId/:id/messages/:msgId/secret/views    열람 기록(직원인 보낸 사람 · 대표·관리자)
//   POST /api/conversations/:businessId/:id/messages/:msgId/secret/erase    값 지우기(보낸 사람 · 대표·관리자)
// routes/conversations.js 가 맨 앞에 붙인다(같은 접두어 — 꼬리가 고유하다).
// ★ 값(req.body.value)은 응답·감사·오류·로그 어디에도 싣지 않는다. 전역 SQL 주입 검사도 이 칸은 건너뛴다(middleware/security.js).
'use strict';

const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { errorResponse, successResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const chatSecret = require('../services/chatSecret');

const revealLimiter = perUserLimiter('chat-secret-reveal', { windowMs: 60 * 1000, max: 30, message: 'too_many_reveals' });
const sendLimiter = perUserLimiter('chat-secret-send', { windowMs: 60 * 1000, max: 20, message: 'too_many_secrets' });

const id = (v) => (/^\d+$/.test(String(v || '')) ? Number(v) : null);

// 보내기 ─────────────────────────────────────────────
router.post('/:businessId/:id/secret-messages', authenticateToken, sendLimiter, async (req, res, next) => {
  try {
    const businessId = id(req.params.businessId); const convId = id(req.params.id);
    if (!businessId || !convId) return errorResponse(res, 'conversation_not_found', 404);
    if (req.user.impersonator) return errorResponse(res, 'impersonation_forbidden', 403);
    const input = chatSecret.validateInput({ label: req.body?.label, value: req.body?.value });
    if (!input.ok) return errorResponse(res, input.code, 400, input.code);

    const chat = require('../services/actions/chat_actions');
    const prep = await chat.prepareChatPost({ userId: req.user.id }, {
      conversationId: convId, businessId, isInternal: !!req.body?.is_internal,
    });
    if (!prep.ok) return errorResponse(res, prep.message || (prep.http === 404 ? 'Conversation not found' : prep.code), prep.http, prep.message ? prep.code : undefined);
    // 안내방(PlanQ 지원 대화)은 관리자 지원 경로로 읽히는 방 — 비밀값을 받지 않는다(Fable FIX 4)
    const { isPlatformConversation } = require('../middleware/access_scope');
    if (isPlatformConversation(prep.conv)) return errorResponse(res, 'secret_not_allowed_here', 403, 'secret_not_allowed_here');

    const { payload, msg } = await chat.postChatMessage(prep, {
      senderId: req.user.id,
      content: input.label,
      kind: 'text',
      replyToMessageId: id(req.body?.reply_to_message_id),
      secret: { value: input.value },
      io: req.app.get('io'),
      req,
      audit: false,
    });
    require('../services/auditService').logAudit(req, {
      action: 'chat.secret_create', targetType: 'Message', targetId: msg.id, businessId, userId: req.user.id,
      newValue: { conversation_id: convId, internal: !!prep.isInternal, label_length: input.label.length },
    });
    return successResponse(res, payload, 'Secret sent', 201);
  } catch (err) { next(err); }
});

// 열기 ───────────────────────────────────────────────
router.post('/:businessId/:id/messages/:msgId/secret/reveal', authenticateToken, revealLimiter, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const r = await chatSecret.loadForUser(req, { businessId: id(req.params.businessId), conversationId: id(req.params.id), messageId: id(req.params.msgId) });
    if (!r.ok) return errorResponse(res, r.code, r.http, r.code);
    if (r.msg.is_deleted || chatSecret.secretState(r.msg) === 'erased') return errorResponse(res, 'secret_erased', 410, 'secret_erased');
    const { MessageSecret } = require('../models');
    const row = await MessageSecret.findOne({ where: { message_id: r.msg.id, business_id: r.conv.business_id } });
    if (!row || !row.value_enc) return errorResponse(res, 'secret_erased', 410, 'secret_erased');
    let value;
    try { value = require('../services/keyring').open(row.value_enc, 'vault', chatSecret.aad(r.conv.business_id, r.conv.id, r.msg.id)); }
    catch (e) { console.warn('[chat secret] open failed msg=%d', r.msg.id); return errorResponse(res, 'secret_unreadable', 500); }
    // «볼 때마다 기록» — 기록이 남아야 값을 준다(못 남기면 값도 안 준다 · Fable 완료 검증 비차단 3)
    try {
      await require('../services/auditService').writeAudit({
        action: 'chat.secret_reveal', targetType: 'Message', targetId: r.msg.id, businessId: r.conv.business_id, userId: req.user.id,
        newValue: { conversation_id: r.conv.id },
        ipAddress: req.ip || null,
      });
    } catch (e) { console.warn('[chat secret] audit failed msg=%d', r.msg.id); return errorResponse(res, 'secret_audit_failed', 503, 'secret_audit_failed'); }
    return successResponse(res, { value });
  } catch (err) { next(err); }
});

// 열람 기록 ──────────────────────────────────────────
router.get('/:businessId/:id/messages/:msgId/secret/views', authenticateToken, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const r = await chatSecret.loadForUser(req, { businessId: id(req.params.businessId), conversationId: id(req.params.id), messageId: id(req.params.msgId) });
    if (!r.ok) return errorResponse(res, r.code, r.http, r.code);
    // 직원만 — 고객이 보낸 값이어도 고객에게는 목록을 주지 않는다(직원 이름 노출, Fable ⑥)
    if (!r.staff) return errorResponse(res, 'forbidden', 403);
    const isSender = Number(r.msg.sender_id) === Number(req.user.id);
    const isAdmin = !!(r.scope && (r.scope.isOwner || r.scope.isAdmin || r.scope.isPlatformAdmin));
    if (!isSender && !isAdmin) return errorResponse(res, 'forbidden', 403);
    const { AuditLog, User } = require('../models');
    const rows = await AuditLog.findAll({
      where: { target_type: 'Message', target_id: r.msg.id, action: 'chat.secret_reveal', business_id: r.conv.business_id },
      attributes: ['user_id', 'created_at'], order: [['created_at', 'DESC']], limit: 200,
    });
    const users = await User.findAll({ where: { id: [...new Set(rows.map((x) => x.user_id).filter(Boolean))] }, attributes: ['id', 'name'] });
    const { getMemberDisplayName } = require('../services/displayName');
    const names = {};
    for (const u of users) names[u.id] = (await getMemberDisplayName(r.conv.business_id, u.id, u.name)).name || u.name;
    const views = rows.map((x) => ({ user_id: x.user_id, name: names[x.user_id] || null, viewed_at: x.created_at }));
    return successResponse(res, { views, erased: chatSecret.secretState(r.msg) === 'erased' });
  } catch (err) { next(err); }
});

// 값 지우기 ──────────────────────────────────────────
router.post('/:businessId/:id/messages/:msgId/secret/erase', authenticateToken, async (req, res, next) => {
  try {
    const r = await chatSecret.loadForUser(req, { businessId: id(req.params.businessId), conversationId: id(req.params.id), messageId: id(req.params.msgId) });
    if (!r.ok) return errorResponse(res, r.code, r.http, r.code);
    const isSender = Number(r.msg.sender_id) === Number(req.user.id);
    const isAdmin = !!(r.staff && r.scope && (r.scope.isOwner || r.scope.isAdmin || r.scope.isPlatformAdmin));
    if (!isSender && !isAdmin) return errorResponse(res, 'forbidden', 403);
    if (chatSecret.secretState(r.msg) !== 'erased') {
      await require('../config/database').sequelize.transaction(async (t) => {
        await chatSecret.eraseForMessage(r.msg, { userId: req.user.id, transaction: t });
      });
      require('../services/auditService').logAudit(req, {
        action: 'chat.secret_erase', targetType: 'Message', targetId: r.msg.id, businessId: r.conv.business_id, userId: req.user.id,
        newValue: { conversation_id: r.conv.id, via: 'erase' },
      });
      await emitUpdated(req, r.conv, r.msg.id);
    }
    return successResponse(res, { id: r.msg.id, secret: { v: 1, state: 'erased' } });
  } catch (err) { next(err); }
});

/** 표지 갱신 신호 — 번호·상태만(방송은 신호만 · 가드 broadcast). 방은 편집과 같은 규칙(내부 메모는 :staff). */
async function emitUpdated(req, conv, msgId) {
  const io = req.app.get('io');
  if (!io) return;
  try {
    const { Message } = require('../models');
    const { isVisibleToClient } = require('../utils/messageVisibility');
    const row = await Message.findByPk(msgId, { attributes: ['id', 'conversation_id', 'kind', 'meta', 'is_internal', 'is_ai', 'ai_mode_used', 'ai_draft_approved', 'is_deleted'] });
    if (!row) return;
    const room = isVisibleToClient(row.get({ plain: true })) ? `conv:${conv.id}` : `conv:${conv.id}:staff`;
    io.to(room).emit('message:secret', { id: row.id, conversation_id: conv.id, state: chatSecret.secretState(row) || 'erased' });
  } catch (e) { console.warn('[chat secret emit]', e.message); }
}

module.exports = router;
module.exports.emitUpdated = emitUpdated;
