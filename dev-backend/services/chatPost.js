// 채팅에 카드(문서 공유·서명 요청·공유 링크)를 «쓰는» 한 문 — 2026-10-08 0-H.
//
// 왜 있는가 — 문서 share-to-chat · 서명 카드 · /api/share 카드가 `Message.create` 만 하고 끝났다.
//   `message:new` 방송도 `notify` 도 없어서 상대는 새로고침 전까지 카드를 못 봤고 OS 푸시는 0 이었다
//   (CLAUDE.md 운영 안정성 13·16번 위반). 일반 메시지 라우트(routes/projects.js POST …/messages)는 둘 다 한다.
//   카드를 쓰는 곳마다 그 두 단계를 베끼면 다시 한쪽이 빠진다 → 이 함수 하나를 부른다.
//
// 계약 (일반 메시지와 같다)
//   ① Message.create + conv.last_message_at
//   ② 방송 — conv 방 + business 방에 같은 payload(sender 포함). 받는 화면이 id 로 중복을 걸러
//      먼저 온 것을 쓰므로 두 방의 payload 가 다르면 카드 내용이 빠진 채 그려진다(QTalkPage message:new).
//   ③ 알림 — 보낸 사람 제외 참여자, 내부 채널이면 고객 제외. eventKind 'message', 메일은 즉시 보내지 않는다
//      (Irene ⑤ — 5분 안 읽으면 unreadEscalationCron 이 묶어 1통).
//   방송·알림 실패는 메시지 저장을 되돌리지 않는다(best-effort, 경고 로그).

const { Op } = require('sequelize');

async function postCardMessage({ conv, senderId, content, meta, io }) {
  const { Message, User } = require('../models');
  const msg = await Message.create({
    conversation_id: conv.id,
    sender_id: senderId,
    content,
    kind: 'card',
    meta,
    is_ai: false,
    is_internal: false,
  });
  await conv.update({ last_message_at: new Date() });
  // 열어 보기만 하던 사람이 카드를 올리면 참여자다(2026-10-15 Fable A).
  await require('./convParticipants').promoteSpeaker(conv.id, senderId, { io });

  try {
    if (io) {
      const full = await Message.findByPk(msg.id, {
        include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] }],
      });
      const fullJson = full.toJSON();
      try {
        const { applyMemberDisplayNameOne } = require('./displayName');
        await applyMemberDisplayNameOne(fullJson, conv.business_id, ['sender']);
      } catch { /* best-effort */ }
      broadcastNewMessage(io, conv, fullJson);
    }
  } catch (e) { console.warn('[chatPost broadcast]', e.message); }

  await notifyNewMessage({ conv, senderId, body: String(content || '').slice(0, 140) });
  return msg;
}

// 방송 — 카드와 전달(services/messageForward)이 같이 쓴다. payload 는 호출부가 다 만든 것(표시명·첨부 직렬화 포함).
//   conv 방은 고객에게 보이는 메시지만(내부 메모·미승인 초안은 :staff), 워크스페이스 전체는 convBroadcast 한 문(사적 방은 참여자에게만).
function broadcastNewMessage(io, conv, payload) {
  if (!io || !payload) return;
  try {
    const { isVisibleToClient } = require('../utils/messageVisibility');
    io.to(isVisibleToClient(payload) ? `conv:${conv.id}` : `conv:${conv.id}:staff`).emit('message:new', payload);
    // business 방 = 이 대화에 없는 멤버까지 듣는다 — 카드 meta 의 열쇠(공유 토큰·서명 링크)는 참여자 방에만.
    //   목록·토스터는 미리보기 본문만 쓴다(Fable 2026-10-08 관찰).
    //   덜어낸 사본엔 meta_partial 을 붙인다 — 화면은 이 사본을 대화 본문 캐시에 넣지 않고 다음에 열 때 서버에서 다시 읽는다.
    const SECRET_META = ['share_token', 'share_url', 'token', 'sign_url', 'url'];
    const meta0 = payload.meta && typeof payload.meta === 'object' ? payload.meta : null;
    const hasSecret = !!meta0 && Object.keys(meta0).some((k) => SECRET_META.includes(k));
    const bizJson = hasSecret
      ? { ...payload, meta: Object.fromEntries(Object.entries(meta0).filter(([k]) => !SECRET_META.includes(k))), meta_partial: true }
      : payload;
    require('./convBroadcast').emitConvWide(io, conv, 'message:new', bizJson).catch(() => {});   // 사적 방은 참여자에게만(D3)
  } catch (e) { console.warn('[chatPost broadcast]', e.message); }
}

// 알림 — 보낸 사람 제외 참여자, 내부 채널이면 고객 제외. 한 번 부르면 한 건(전달 20개도 1건).
//   entityType conversation → 방 알림 끄기가 notifications.js 에서 저절로 걸린다. 메일은 즉시 보내지 않는다.
async function notifyNewMessage({ conv, senderId, body }) {
  const { User, Business, ConversationParticipant } = require('../models');
  try {
    const participants = await ConversationParticipant.findAll({
      where: { conversation_id: conv.id, user_id: { [Op.ne]: senderId } },
      attributes: ['user_id', 'role'],
    });
    let recipientIds = participants.map((p) => p.user_id).filter(Boolean);
    // 안내방 — 주인 한 사람만(참여자 행 무관 · convBroadcast 와 같은 판정)
    const supportOwner = await require('./convBroadcast').supportRoomOwner(conv);
    if (supportOwner !== undefined) recipientIds = recipientIds.filter((id) => Number(id) === supportOwner);
    if (conv.channel_type !== 'customer') {
      const clientIds = new Set(participants.filter((p) => p.role === 'client').map((p) => p.user_id));
      recipientIds = recipientIds.filter((id) => !clientIds.has(id));
    }
    recipientIds = await require('./convReadAccess').openRecipients(conv, recipientIds);   // 프로젝트에서 뺀 고객은 참여자 행이 남아도 받지 않는다
    if (recipientIds.length) {
      const { notifyMany } = require('../routes/notifications');
      const { getMemberDisplayName } = require('./displayName');
      const biz = await Business.findByPk(conv.business_id, { attributes: ['name', 'brand_name'] }).catch(() => null);
      const sender = await User.findByPk(senderId, { attributes: ['name'] }).catch(() => null);
      const disp = await getMemberDisplayName(conv.business_id, senderId, sender?.name).catch(() => ({}));
      const convTitle = conv.title || conv.display_name || '';
      await notifyMany({
        userIds: recipientIds,
        businessId: conv.business_id,
        eventKind: 'message',
        titleSpec: { feature: 'chat', action: 'chat_message', subject: [disp?.name, convTitle].filter(Boolean).join(' · ') },
        body,
        link: `/talk?conv=${conv.id}`,
        workspaceName: biz?.brand_name || biz?.name || null,
        previewPolicy: 'excerpt',
        tag: `conv:${conv.id}`,
        entityType: 'conversation', entityId: conv.id,
        actorUserId: senderId,
        skipChannels: ['email'],
      });
    }
  } catch (e) { console.warn('[chatPost notify]', e.message); }
}

module.exports = { postCardMessage, broadcastNewMessage, notifyNewMessage };
