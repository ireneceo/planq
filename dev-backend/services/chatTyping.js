// Q talk «○○님이 입력 중…» (2026-12-07, Irene «채팅에 글을 쓰고 있다고 표시할 수 있어? 왓츠앱처럼»)
//
// 계약
//   - 받는 사람 = 그 대화방 소켓 방(`conv:<id>`)에 이미 든 사람 — 입장 술어(services/conversationRoomJoin)를 그대로 쓴다.
//     새 권한 판정이 없다. 보낸 소켓이 그 방에 없으면 무시한다(입장 못 한 방에 «입력 중» 을 띄울 수 없다).
//     내부 방(internal)·사적 방에 고객·비참여자는 입장 자체를 못 하므로 받지도 보내지도 못한다.
//   - 고객이 있는 방이면 고객도 직원의 «입력 중» 을 본다(왓츠앱처럼 양쪽 — 요청 그대로).
//   - 이름은 화면이 아니라 서버가 정한다(남의 이름 사칭 방지) — 워크스페이스 표시명 → 계정 이름(메시지 보낸 사람 표시와 같은 규칙).
//   - 같은 사람·같은 방 신호는 2초에 한 번만 내보낸다. 화면은 5초 동안 신호가 없으면 지운다.
//   - 본문은 싣지 않는다 — «누가 치고 있다» 만.
//   상태는 소켓 객체에만 둔다(메모리, 단일 프로세스 전제 — services/postPresence 와 같다).
'use strict';

const THROTTLE_MS = 2000;

async function displayName(socket, conversationId) {
  socket.data = socket.data || {};
  const cache = socket.data.typingName || (socket.data.typingName = new Map());
  if (cache.has(conversationId)) return cache.get(conversationId);
  const { Conversation, BusinessMember, User } = require('../models');
  const conv = await Conversation.findByPk(conversationId, { attributes: ['business_id'], raw: true });
  let name = null;
  if (conv?.business_id) {
    const bm = await BusinessMember.findOne({
      where: { business_id: conv.business_id, user_id: socket.userId, removed_at: null },
      attributes: ['name'], raw: true,
    });
    name = bm?.name || null;
  }
  if (!name) {
    const u = await User.findByPk(socket.userId, { attributes: ['name'], raw: true });
    name = u?.name || null;
  }
  cache.set(conversationId, name);
  return name;
}

function inRoom(socket, conversationId) {
  return !!(socket.rooms && socket.rooms.has(`conv:${conversationId}`));
}

async function typing(socket, conversationId) {
  if (!socket.userId || !conversationId || !inRoom(socket, conversationId)) return;
  socket.data = socket.data || {};
  const last = socket.data.typingAt || (socket.data.typingAt = new Map());
  const now = Date.now();
  if (now - (last.get(conversationId) || 0) < THROTTLE_MS) return;
  last.set(conversationId, now);
  const name = await displayName(socket, conversationId);
  socket.to(`conv:${conversationId}`).emit('conversation:typing', {
    conversation_id: conversationId, user_id: socket.userId, name, typing: true,
  });
}

function stop(socket, conversationId) {
  if (!socket.userId || !conversationId) return;
  const last = socket.data && socket.data.typingAt;
  if (!last || !last.has(conversationId)) return;   // 치고 있다고 알린 적 없는 방은 조용히
  last.delete(conversationId);
  if (!inRoom(socket, conversationId)) return;
  socket.to(`conv:${conversationId}`).emit('conversation:typing', {
    conversation_id: conversationId, user_id: socket.userId, typing: false,
  });
}

// 방을 나가거나 끊길 때 — 알린 방 전부에 «멈춤».
function stopAll(socket) {
  const last = socket.data && socket.data.typingAt;
  if (!last) return;
  for (const id of [...last.keys()]) stop(socket, id);
}

module.exports = { typing, stop, stopAll };
