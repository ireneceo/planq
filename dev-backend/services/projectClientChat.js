// 프로젝트 고객 × 고객 채팅방 — «방은 사람이 만들고, 섞는 것은 사람이 이름을 보고 고른다» (2026-12-14)
//   Irene: "고객을 추가한다고 채팅방이 각각 생기면 어떻게 해? 고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로 만들면되는데."
//   설계 docs/CUSTOMER_ROOM_CREATION_DESIGN.md §5·§6 (Fable DESIGN-READY).
//
//   (1) enrichClientChatRooms — 프로젝트 상세 projectClients[] 에 chat_rooms(실제 참여 중인 고객방) · chat_room_on_accept(수락하면 들어갈 방).
//       화면은 conv.client_id 로 스스로 맞추지 않는다(공용 방에서는 틀린다). **직원 응답만** — 고객 응답은 projectForClient 가 지운다.
//   (2) customerRoomsForPicker — 고르기 상자의 줄(고객방 + 그 방 고객 이름).
//   (3) setClientChatRoom — PUT /api/projects/:id/clients/:pcId/chat-room 의 본체.
// platformroom-exempt: project_id + channel_type 'customer' 로 묶인 프로젝트 고객방만 찾는다 — PlanQ 안내방은 프로젝트에 달리지 않는다
const { Op } = require('sequelize');
const { Conversation, ConversationParticipant, ProjectClient, Client, BusinessMember } = require('../models');
const pch = require('./project_channel');

async function liveCustomerRooms(projectId) {
  return Conversation.findAll({
    where: { project_id: projectId, channel_type: 'customer', archived_at: null },
    order: [['id', 'ASC']],
  });
}

/** 프로젝트 상세 JSON 의 projectClients 에 방 정보를 붙인다(제자리). */
async function enrichClientChatRooms(json) {
  const pcs = Array.isArray(json?.projectClients) ? json.projectClients : [];
  if (!pcs.length) return json;
  const rooms = await liveCustomerRooms(json.id);
  const byId = new Map(rooms.map((r) => [Number(r.id), r]));
  const uids = [...new Set(pcs.map((p) => Number(p.contact_user_id)).filter(Boolean))];
  const parts = rooms.length && uids.length ? await ConversationParticipant.findAll({
    where: { conversation_id: rooms.map((r) => r.id), user_id: uids }, attributes: ['conversation_id', 'user_id'],
  }) : [];
  const roomsOfUser = new Map();
  for (const p of parts) {
    const k = Number(p.user_id);
    if (!roomsOfUser.has(k)) roomsOfUser.set(k, []);
    roomsOfUser.get(k).push(Number(p.conversation_id));
  }
  const brief = (r) => (r ? { id: r.id, title: r.title } : null);
  for (const pc of pcs) {
    const uid = Number(pc.contact_user_id) || null;
    pc.chat_rooms = uid ? (roomsOfUser.get(uid) || []).map((id) => brief(byId.get(id))).filter(Boolean) : [];
    let onAccept = null;
    if (!uid) {
      // 골라 둔 방 → 이름표 방 → 넘겨받을 빈 방 (joinProjectCustomerChannels 와 같은 순서 · 읽기만)
      if (pc.join_conversation_id) onAccept = byId.get(Number(pc.join_conversation_id)) || null;
      if (!onAccept && pc.client_id) onAccept = rooms.find((r) => Number(r.client_id) === Number(pc.client_id)) || null;
      if (!onAccept && pc.client_id) {
        onAccept = await pch.findAdoptableRoom(json.id, { id: pc.client_id, user_id: null });
      }
    }
    pc.chat_room_on_accept = brief(onAccept);
  }
  return json;
}

/** 고르기 상자의 줄 — 살아 있는 고객방 + 그 방 고객(참여 + 골라 둔 수락 대기). 직원 전용. */
async function customerRoomsForPicker(projectId, { canAccessConv } = {}) {
  const rooms = await liveCustomerRooms(projectId);
  const out = [];
  for (const r of rooms) {
    if (canAccessConv && !(await canAccessConv(r))) continue;
    const customers = await pch.roomCustomers(r);
    out.push({ id: r.id, title: r.title, customers: customers.map((c) => ({ client_id: c.client_id, name: c.name, pending: c.pending })) });
  }
  return out;
}

class ChatRoomError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

/**
 * 이 프로젝트 고객이 들어갈 방을 정한다. conversationId=null 이면 골라 둔 값만 지운다(방에서 빼는 일은 Q talk 내보내기).
 * @returns {{ pc, conversation: object|null, joined: boolean }}
 */
async function setClientChatRoom({ project, pcId, conversationId, canAccessConv }) {
  const pc = await ProjectClient.findOne({ where: { id: pcId, project_id: project.id } });
  if (!pc) throw new ChatRoomError('not_found', 404);
  if (conversationId === null) {
    await pc.update({ join_conversation_id: null });
    return { pc, conversation: null, joined: false, previous: pc.previous('join_conversation_id') ?? null };
  }
  const cid = Number(conversationId);
  if (!Number.isInteger(cid) || cid <= 0) throw new ChatRoomError('invalid_conversation', 400);
  const conv = await Conversation.findOne({ where: { id: cid, business_id: project.business_id } });
  if (!conv || !(await canAccessConv(conv))) throw new ChatRoomError('invalid_conversation', 400);
  if (Number(conv.project_id) !== Number(project.id) || conv.channel_type !== 'customer' || conv.archived_at) {
    throw new ChatRoomError('invalid_conversation', 400);
  }
  // 계정이 있는 고객 — 지금 들인다. 표시용으로만 메운 계정(활성 고객 행의 user_id)도 같은 사람이다.
  let uid = pc.contact_user_id ? Number(pc.contact_user_id) : null;
  if (!uid && pc.client_id) {
    const cl = await Client.findOne({ where: { id: pc.client_id, business_id: project.business_id }, attributes: ['user_id', 'status'] });
    if (cl && cl.user_id && cl.status === 'active') uid = Number(cl.user_id);
  }
  if (uid) {
    const bm = await BusinessMember.findOne({ where: { business_id: project.business_id, user_id: uid, removed_at: null }, attributes: ['id'] });
    if (bm) throw new ChatRoomError('already_member', 409);
  }
  const previous = pc.join_conversation_id ?? null;
  await pc.update({ join_conversation_id: conv.id });
  let joined = false;
  if (uid) {
    const r = await require('./convParticipants').joinParticipant(conv.id, uid, 'client');
    joined = !!(r && (r.created || r.promoted));
  }
  return { pc, conversation: conv, joined, uid, previous };
}

module.exports = { enrichClientChatRooms, customerRoomsForPicker, setClientChatRoom, ChatRoomError };
