// routes/conversation_attachments.js — 채팅 메시지에서 첨부를 하나씩·한꺼번에 빼기 (2026-12-14)
//   Irene: «파일을 한번에 올려도 하나씩 삭제되어야 하고 한번에 삭제도 되어야 하는데 그냥 한번에 삭제만 자동으로 되고»
//   여태 여러 파일을 한 번에 올리면 한 메시지에 묶여, 지우는 길은 «메시지 삭제»(전부) 하나뿐이었다.
//
//   DELETE /api/conversations/:businessId/:id/messages/:msgId/attachments
//     본문 { attachment_ids: number[1..50] } → { removed_ids, remaining }
//   권한·판정은 메시지 삭제(routes/conversations.js DELETE …/messages/:msgId)와 **같은 선** —
//     방 접근(canAccessConversation) + 보낸 사람 본인 또는 워크스페이스 관리자. 지운 메시지·시스템 줄은 409.
//   쓰기는 services/chatAttachmentTrash.removeFromMessage 한 곳(숨김 칸·고객 흔적 깃발·실시간 신호가 원본 휴지통과 같다).
//   Q file 원본은 그대로 — 채팅 자리에서만 빠진다.
// platformroom-exempt: 방을 세지 않는다 — 주소의 방 하나를 id 로 읽고 canAccessConversation 으로 판정한다
const express = require('express');
const router = express.Router();
const { Conversation, Message, MessageAttachment } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { attachWorkspaceScope, canAccessConversation, isWorkspaceAdminReq } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isSystemMessage } = require('../utils/messageVisibility');
const { createAuditLog } = require('../middleware/audit');

router.delete('/:businessId/:id/messages/:msgId/attachments', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId, msgId } = req.params;
    const raw = req.body?.attachment_ids;
    if (!Array.isArray(raw) || !raw.length || raw.length > 50) return errorResponse(res, 'attachment_ids_required', 400);
    const ids = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) return errorResponse(res, 'attachment_ids_required', 400);

    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    const msg = await Message.findOne({ where: { id: msgId, conversation_id: conv.id } });
    if (!msg) return errorResponse(res, 'message_not_found', 404);
    if (msg.is_deleted) return errorResponse(res, 'message_deleted', 409);
    if (isSystemMessage(msg)) return errorResponse(res, 'system_message', 409);

    const isSender = Number(msg.sender_id) === Number(req.user.id);
    if (!isSender && !isWorkspaceAdminReq(req)) return errorResponse(res, 'forbidden_delete', 403);

    const removed = await require('../services/chatAttachmentTrash').removeFromMessage(msg.id, ids, req.user.id);
    if (!removed.length) return errorResponse(res, 'attachment_not_found', 404);
    const remaining = await MessageAttachment.count({ where: { message_id: msg.id } });

    await createAuditLog({
      userId: req.user.id, businessId, action: 'message.attachment_remove', targetType: 'Message', targetId: msg.id,
      newValue: { attachment_ids: removed, conversation_id: conv.id, remaining },
    });
    return successResponse(res, { removed_ids: removed, remaining });
  } catch (err) { next(err); }
});

module.exports = router;
