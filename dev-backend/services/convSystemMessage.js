// services/convSystemMessage.js — 대화방 시스템 안내줄을 만드는 **유일한 문** (2026-12-14 · docs/CHAT_JOIN_NOTICE_DESIGN.md · Fable 설계).
//
// Irene: «채팅방에 초대되면 초대되었다고 안내멘트 들어가야 하는데 안들어가»
//
// - 이미 있는 방에 사람이 **나중에** 들어오면 가운데 회색 한 줄 «A님이 B님을 초대했어요» 를 남긴다.
// - 직원 전용 기록이다 — is_internal=1 이라 고객·게스트 술어(utils/messageVisibility)가 새 분기 없이 닫는다.
// - **세지 않는다** — 안읽음·배지·미리보기·last_message_at·정렬·notify·푸시·토스트 어디에도 넣지 않는다.
//   그래서 postChatMessage 를 거치지 않고, 방송도 message:new 가 아니라 `message:system` 을 `conv:<id>:staff` 에만 보낸다.
// - 호출부는 **커밋 뒤에** 부른다. 실패는 삼킨다(안내가 참여를 막지 않는다).
// - kind:'system' 을 만드는 곳은 여기뿐이다 — 가드 `--category=systemmsg`.
'use strict';

const MAX_NAMES = 3;

function joinText(lang, byName, names) {
  const en = lang === 'en';
  const shown = names.slice(0, MAX_NAMES);
  const more = names.length - shown.length;
  const list = en ? shown.join(', ') : shown.map((n) => `${n}님`).join(', ');
  const who = more > 0 ? (en ? `${list} and ${more} more` : `${list} 외 ${more}명`) : list;
  if (byName) return en ? `${byName} invited ${who}` : `${byName}님이 ${who}을 초대했어요`;
  return en ? `${who} joined` : `${who}이 들어왔어요`;
}

/**
 * @param {object} o
 * @param {object} o.conv          Conversation 인스턴스(또는 id·business_id·channel_type 가진 객체)
 * @param {number|null} o.actorUserId  초대한 사람(없으면 «들어왔어요»)
 * @param {number[]} o.joinedUserIds   이번에 **새로** 참여자가 된 사람들
 * @param {string} o.via           'invite' | 'project_member' | 'auto_join_on' | 'care_assign' …
 * @param {object} [o.io]
 * @returns {Promise<object|null>} 만든 메시지(직렬화) 또는 null
 */
async function postJoinNotice({ conv, actorUserId = null, joinedUserIds = [], via = 'invite', io = null }) {
  try {
    if (!conv || !conv.id || !conv.business_id) return null;
    const { isPlatformConversation } = require('../middleware/access_scope');
    if (isPlatformConversation(conv)) return null;                       // PlanQ 안내방 — 명단 = 멤버십
    if (await require('./team_channel').isTeamConversation(conv)) return null;   // «전체» 방 — 일괄 동기가 줄을 쏟아낸다
    const { Message, User, Business } = require('../models');
    const ids = [...new Set((joinedUserIds || []).map(Number).filter(Boolean))];
    if (!ids.length) return null;
    // AI·게스트(그림자) 사용자는 안내하지 않는다
    const users = await User.findAll({ where: { id: ids }, attributes: ['id', 'name', 'is_ai', 'is_guest'], raw: true });
    const real = users.filter((u) => !u.is_ai && !u.is_guest);
    if (!real.length) return null;
    const order = new Map(ids.map((id, i) => [id, i]));
    real.sort((a, b) => order.get(a.id) - order.get(b.id));

    const actorId = actorUserId ? Number(actorUserId) : null;
    // 이름 = 쓰는 순간의 워크스페이스 표시명(참여자 목록 GET 과 같은 해석: 멤버 표시명 → 계정 이름)
    const { getMemberNameMap } = require('./displayName');
    const nameIds = [...real.map((u) => u.id), ...(actorId ? [actorId] : [])];
    const nameMap = await getMemberNameMap(conv.business_id, nameIds);
    const actor = actorId ? await User.findByPk(actorId, { attributes: ['id', 'name'], raw: true }) : null;
    const nameOf = (u) => (nameMap.get(u.id)?.name) || u.name || `user ${u.id}`;
    const userList = real.map((u) => ({ id: u.id, name: nameOf(u) }));
    // 스스로 들어온 경우(초대한 사람 = 들어온 사람)는 «들어왔어요»
    const by = actor && !userList.some((u) => u.id === actor.id) ? { id: actor.id, name: nameOf(actor) } : null;

    const biz = await Business.findByPk(conv.business_id, { attributes: ['default_language'], raw: true });
    const lang = biz?.default_language === 'en' ? 'en' : 'ko';
    const content = joinText(lang, by?.name || null, userList.map((u) => u.name));

    const msg = await Message.create({
      conversation_id: conv.id,
      sender_id: by ? by.id : userList[0].id,   // sender_id NOT NULL — 행위자, 없으면 들어온 첫 사람
      content,
      kind: 'system',
      is_internal: true,
      is_ai: false,
      meta: { system: { type: 'join', via, by, users: userList } },
    });

    const { applyMemberDisplayNameOne } = require('./displayName');
    const full = await Message.findByPk(msg.id, {
      include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] }],
    });
    const json = full.toJSON();
    await applyMemberDisplayNameOne(json, conv.business_id, ['sender']);
    // 방송은 화면이 안내줄을 그리는 데 필요한 칸만(행 통째가 아니라 — 가드 broadcast 래칫). 받는 화면은 meta.system 으로 그린다.
    const payload = {
      id: json.id, conversation_id: json.conversation_id, business_id: conv.business_id, sender_id: json.sender_id,
      kind: 'system', content: json.content, is_internal: true, is_ai: false, created_at: json.created_at,
      meta: { system: json.meta?.system || null }, sender: json.sender || null,
    };
    if (io) io.to(`conv:${conv.id}:staff`).emit('message:system', payload);
    return payload;
  } catch (err) {
    console.warn('[convSystemMessage] join notice failed:', err.message);
    return null;
  }
}

module.exports = { postJoinNotice, joinText };
