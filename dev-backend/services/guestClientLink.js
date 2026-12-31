// 고객 한 곳에게 보낼 대화 링크 — «할 일» 화면의 [고객에게 링크 보내기] (docs/FIRST_DAY_DESIGN.md · 2026-12-31)
//   새 링크 종류를 만들지 않는다: 그 고객의 대화방을 정하고, 발급은 대화방 링크와 같은 두 함수(assertGuestLinkIssuable · issueOrReuseSharedLink)를 지난다.
//   방 고르기 — 이 고객의 방(이름표 client_id)이고 **다른 고객이 한 명도 없는** 살아 있는 방만. 기계가 고객을 섞지 않는다(CUSTOMER_ROOM_CREATION_DESIGN §2).
//     이미 이 고객에게 나간 링크가 있는 방 → 프로젝트 없는 방 → 가장 최근 방 순. 읽기 전용 링크가 걸린 방은 건너뛴다(«남겨 주세요» 라고 말할 수 없다).
//   맞는 방이 없으면 하나 만든다 — 사람이 고객을 보고 누른 것이다(프로젝트 고객 링크와 같은 원칙). 만들었으면 화면이 말한다.
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { notPlatformConversation, canAccessConversation } = require('../middleware/access_scope');

async function pickRoom(businessId, client, { userId, scope, transaction }) {
  const { Conversation, Project } = require('../models');
  const { roomCustomers } = require('./project_channel');
  const { findLiveSharedLink } = require('./guest_link');
  const rooms = await Conversation.findAll({
    where: { business_id: businessId, client_id: client.id, channel_type: 'customer', archived_at: null, status: 'active', [Op.and]: [notPlatformConversation()] },   // 안내방은 고객 방이 아니다
    order: [['last_message_at', 'DESC'], ['id', 'DESC']], limit: 50, transaction,
  });
  const ok = [];
  for (const room of rooms) {
    // 누른 사람이 읽을 수 있는 방만 — 주소를 받는 것은 그 방을 읽는 것이다. 못 보는 방은 없는 방처럼 넘기고 새 방을 연다(2026-12-31 Fable)
    if (!(await canAccessConversation(userId, room, scope))) continue;
    if (room.project_id) {
      const p = await Project.findByPk(room.project_id, { attributes: ['id', 'status'], transaction });
      if (!p || p.status === 'closed') continue;
    }
    const people = await roomCustomers(room, { transaction });
    if (people.some((x) => Number(x.client_id) !== Number(client.id))) continue;
    const live = await findLiveSharedLink({ businessId, scope: 'conversation', conversationId: room.id, transaction });
    if (live && !live.can_write) continue;
    ok.push({ room, live: !!live });
  }
  return (ok.find((x) => x.live) || ok.find((x) => !x.room.project_id) || ok[0])?.room || null;
}

/** @returns {{ ok: true, link, url, reused, room, roomCreated, clientName } | { ok: false, status, code, quota? }} */
async function linkForClient({ businessId, clientId, userId, scope }) {
  const { Client, Conversation, Business } = require('../models');
  const { assertGuestLinkIssuable, issueOrReuseSharedLink } = require('./guest_link');
  const { joinParticipant } = require('./convParticipants');

  let room; let client; let roomCreated = false;
  const t = await sequelize.transaction();
  try {
    // 고객 행을 잡는다 — 두 번 눌러도 방이 둘이 되지 않게
    client = await Client.findOne({ where: { id: clientId, business_id: businessId }, transaction: t, lock: t.LOCK.UPDATE });
    if (!client || client.status === 'archived') { await t.rollback(); return { ok: false, status: 404, code: 'client_not_found' }; }
    room = await pickRoom(businessId, client, { userId, scope, transaction: t });
    if (!room) {
      // 링크를 못 내는 상태(기능 꺼짐)면 빈 방만 남기지 않는다
      const off = await assertGuestLinkIssuable({ channel_type: 'customer', status: 'active' }, businessId);
      if (off) { await t.rollback(); return { ok: false, status: off.status, code: off.code }; }
      const can = await require('./plan').can(businessId, 'create_conversation');
      if (!can.ok) { await t.rollback(); return { ok: false, status: 403, code: can.reason, quota: can }; }
      const biz = await Business.findByPk(businessId, { attributes: ['id', 'cue_user_id'], transaction: t });
      room = await Conversation.create({
        business_id: businessId, project_id: null, client_id: client.id, channel_type: 'customer',
        title: client.company_name || client.display_name || client.invite_email || '고객',
        cue_enabled: true, auto_extract_enabled: true,
      }, { transaction: t });
      await joinParticipant(room.id, userId, 'owner', { transaction: t });
      if (biz?.cue_user_id) await joinParticipant(room.id, biz.cue_user_id, 'member', { transaction: t });
      if (client.user_id && Number(client.user_id) !== Number(userId)) await joinParticipant(room.id, client.user_id, 'client', { transaction: t });
      roomCreated = true;
    }
    await t.commit();
  } catch (e) { if (!t.finished) await t.rollback(); throw e; }

  const blocked = await assertGuestLinkIssuable(room, businessId);
  if (blocked) return { ok: false, status: blocked.status, code: blocked.code };
  // upgradeLegacy — 주소를 다시 볼 수 없는 옛 링크면 그것은 그대로 두고 복사할 수 있는 새 주소를 받는다
  const r = await issueOrReuseSharedLink({
    businessId, scope: 'conversation', conversationId: room.id, projectId: room.project_id || null, client, createdBy: userId, canWrite: true, upgradeLegacy: true,
  });
  return { ok: true, link: r.link, url: r.url, reused: r.reused, room, roomCreated, clientName: client.display_name || client.company_name || '' };
}

module.exports = { linkForClient };
