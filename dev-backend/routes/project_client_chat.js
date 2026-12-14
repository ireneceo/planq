// routes/project_client_chat.js — 프로젝트 고객이 들어갈 고객 채팅방을 **사람이 고른다** (2026-12-14).
//
// Irene: "고객을 추가한다고 채팅방이 각각 생기면 어떻게 해? 고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로 만들면되는데."
//   설계 docs/CUSTOMER_ROOM_CREATION_DESIGN.md §5·§6 (Fable DESIGN-READY). 고객 추가·초대 수락은 방을 새로 만들지 않는다 —
//   다른 고객이 있는 방에 들이는 것은 여기서 그 방의 고객 이름을 보고 고를 때뿐이다.
//   projects.js 가 god-file 한도라 따로 둔다 — 꼬리 /:id/customer-rooms · /:id/clients/:pcId/chat-room 은 projects.js 에 없다.
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { loadProjectOrForbidden } = require('../services/projectAccess');
const { canAccessConversation } = require('../middleware/access_scope');
const { customerRoomsForPicker, setClientChatRoom, ChatRoomError } = require('../services/projectClientChat');

// 고르기 상자의 줄 — 살아 있는 고객방 + 그 방 고객 이름(수락 대기 포함). 직원 전용(고객 이름이 실린다).
router.get('/:id/customer-rooms', authenticateToken, async (req, res, next) => {
  try {
    const { project, role, error } = await loadProjectOrForbidden(Number(req.params.id), req.user.id);
    if (error) return errorResponse(res, error.message, error.code);
    if (role === 'client') return errorResponse(res, 'forbidden', 403);
    const rows = await customerRoomsForPicker(project.id, { canAccessConv: (conv) => canAccessConversation(req.user.id, conv) });
    return successResponse(res, rows);
  } catch (err) { next(err); }
});

// 이 고객이 들어갈 방 정하기 — 계정이 있으면 지금 들이고, 수락 대기면 기억해 두었다가 수락할 때 들인다. null = 골라 둔 값 지우기.
router.put('/:id/clients/:pcId/chat-room', authenticateToken, async (req, res, next) => {
  try {
    const { project, role, error } = await loadProjectOrForbidden(Number(req.params.id), req.user.id);
    if (error) return errorResponse(res, error.message, error.code);
    if (role === 'client') return errorResponse(res, 'forbidden', 403);   // 고객 추가와 같은 술어
    const raw = req.body?.conversation_id;
    const conversationId = raw === null || raw === undefined || raw === '' ? null : raw;
    let r;
    try {
      r = await setClientChatRoom({
        project, pcId: Number(req.params.pcId), conversationId,
        canAccessConv: (conv) => canAccessConversation(req.user.id, conv),
      });
    } catch (e) {
      if (e instanceof ChatRoomError) return errorResponse(res, e.code, e.status);
      throw e;
    }
    require('../services/auditService').logAudit(req, {
      action: 'project.client_chat_room', targetType: 'project_client', targetId: r.pc.id, businessId: project.business_id,
      oldValue: { join_conversation_id: r.previous }, newValue: { join_conversation_id: r.conversation ? r.conversation.id : null, joined_user_id: r.joined ? r.uid : null },
    });
    const io = req.app.get('io');
    if (io) {
      if (r.joined && r.conversation) {
        io.to(`conv:${r.conversation.id}`).to(`conv:${r.conversation.id}:staff`).to(`user:${r.uid}`)
          .emit('conversation:participants', { conversation_id: r.conversation.id });
      }
      io.to(`business:${project.business_id}`).emit('project_client:updated', { project_id: project.id, id: r.pc.id });
    }
    return successResponse(res, {
      id: r.pc.id, join_conversation_id: r.conversation ? r.conversation.id : null,
      joined: r.joined, conversation: r.conversation ? { id: r.conversation.id, title: r.conversation.title } : null,
    });
  } catch (err) { next(err); }
});

module.exports = router;
