// 고객 온보딩 — 워크스페이스 고객이 초대를 수락하면 첫 응대 준비를 자동 박제 (사이클 N+83).
//   (1) 담당자(assigned_member) 명의의 customer 대화방 자동 생성 (없을 때만 — 멱등)
//   (2) 담당자 명의의 환영 메시지 1건 자동 게시 → 고객이 첫 접속 시 빈 화면 대신 안내를 봄
//   외부 의존 0. 실패해도 초대 수락 자체는 성공해야 하므로 호출부에서 catch (best-effort).
const { Conversation, ConversationParticipant, Message, Business, User } = require('../models');

// 워크스페이스 default_language 기준 환영 메시지 (ko/en). 회사 표시명 + 고객명 보간.
function welcomeText(lang, { workspaceName, clientName }) {
  const ws = workspaceName || 'PlanQ';
  if (lang === 'en') {
    return `Hi ${clientName || 'there'}, welcome to ${ws}! 👋\n\n`
      + `This is your private space to talk with our team. Share files, ask questions, and track requests — all in one place. `
      + `Feel free to send your first message anytime, and we'll get back to you here.`;
  }
  return `${clientName || '고객'}님, ${ws}에 오신 것을 환영합니다! 👋\n\n`
    + `이곳은 저희 팀과 직접 소통하는 전용 공간이에요. 파일 공유·문의·요청을 한 곳에서 주고받을 수 있습니다. `
    + `편하게 첫 메시지를 남겨 주시면 여기서 바로 답변드리겠습니다.`;
}

// 고객용 customer 대화방이 이미 있으면 그걸 반환, 없으면 생성 + 참여자 구성. 멱등.
//   client: 활성화된 Client 인스턴스 (user_id 필수). assignedUserId: 담당 멤버 (없으면 invited_by).
async function ensureWelcomeConversation(client, { io, transaction } = {}) {
  if (!client || !client.user_id) return null;
  const businessId = client.business_id;

  // 멱등 — 이 고객용 customer 대화방(프로젝트 무관)이 이미 있으면 재생성 안 함
  const existing = await Conversation.findOne({
    where: { business_id: businessId, client_id: client.id, channel_type: 'customer', project_id: null },
    transaction,
  });
  if (existing) return existing;

  const biz = await Business.findByPk(businessId, {
    attributes: ['id', 'name', 'brand_name', 'default_language', 'cue_user_id'],
    transaction,
  });
  const lang = biz?.default_language === 'en' ? 'en' : 'ko';
  const workspaceName = biz?.brand_name || biz?.name || 'PlanQ';

  // 담당 멤버 — assigned_member_id 우선, 없으면 초대자(invited_by)
  const assignedUserId = client.assigned_member_id || client.invited_by || null;

  const conversation = await Conversation.create({
    business_id: businessId,
    project_id: null,
    title: client.display_name || workspaceName,
    client_id: client.id,
    channel_type: 'customer',
    cue_enabled: true,
    auto_extract_enabled: true,
  }, { transaction });

  // 참여자: 고객(client) + 담당 멤버(owner) + Cue(member). user 중복 방지 (한 user = 한 participant).
  const seen = new Set();
  await require('./convParticipants').joinParticipant(conversation.id, client.user_id, 'client', { transaction });
  seen.add(client.user_id);
  if (assignedUserId && !seen.has(assignedUserId)) {
    await require('./convParticipants').joinParticipant(conversation.id, assignedUserId, 'owner', { transaction });
    seen.add(assignedUserId);
  }
  if (biz?.cue_user_id && !seen.has(biz.cue_user_id)) {
    await require('./convParticipants').joinParticipant(conversation.id, biz.cue_user_id, 'member', { transaction });
  }

  // 환영 메시지 — 담당 멤버 명의 (없으면 Cue, 그것도 없으면 system)
  const senderId = assignedUserId || biz?.cue_user_id || null;
  const content = welcomeText(lang, { workspaceName, clientName: client.display_name });
  const welcome = await Message.create({
    conversation_id: conversation.id,
    business_id: businessId,
    sender_id: senderId,
    content,
    is_read: false,
  }, { transaction });

  // 대화방 last_message 갱신 (목록 미리보기)
  await conversation.update(
    { last_message_at: welcome.created_at || new Date() },
    { transaction }
  );

  // 온라인 참여자에게 신호 (best-effort — transaction 커밋 후 호출 권장)
  if (io) {
    try {
      require('./convBroadcast').emitConvWide(io, conversation, 'message:new', {
        id: welcome.id,
        conversation_id: conversation.id,
        sender_id: senderId,
        content,
        created_at: welcome.created_at,
      }).catch(() => {});
    } catch { /* ignore */ }
  }

  return conversation;
}

/**
 * 계정이 붙은 고객을 **이미 연결돼 있던 프로젝트**에 실제로 들인다 — 멱등.
 *   ①project_clients(client_id = 이 고객) 중 contact_user_id 가 빈 행에 이 계정을 넣는다
 *   ②그 프로젝트들의 고객 채널(channel_type customer)에 role 'client' 로 참여시킨다
 *     (이미 있는데 role 이 client 가 아니면 client 로 바로잡는다 — 워크스페이스 멤버면 건드리지 않는다)
 *
 * 왜(2026-10-06 운영 신고 «최정우 고객 화면에 채팅 리스트가 안 떠»):
 *   고객이 볼 프로젝트는 `contact_user_id = 나` 하나로 판정한다(프로젝트 목록·access_scope·참여자 추가 등 10곳).
 *   그런데 **워크스페이스 고객 초대 수락**은 clients.user_id 만 채우고 project_clients 는 두었다 — 프로젝트 초대
 *   수락(routes/invites.js project_client)만 채웠다. 그래서 연결된 프로젝트·그 채팅방이 고객 화면에서 통째로 사라졌다.
 *   프로젝트 상세는 표시용으로만 contact_user_id 를 메워 «참여 중» 으로 보여 줘서(routes/projects.js) 우리 쪽에선 안 보였다.
 */
async function linkClientToProjects(client, { transaction } = {}) {
  if (!client || !client.id || !client.user_id) return { linked: 0, projects: 0, joined: 0, fixedRole: 0 };
  const { ProjectClient } = require('../models');
  const userId = client.user_id;
  const [linked] = await ProjectClient.update(
    { contact_user_id: userId },
    { where: { client_id: client.id, contact_user_id: null }, transaction },
  );
  const rows = await ProjectClient.findAll({
    where: { client_id: client.id, contact_user_id: userId }, attributes: ['project_id'], transaction,
  });
  const projectIds = [...new Set(rows.map((r) => r.project_id))];
  const r = await joinProjectCustomerChannels({ businessId: client.business_id, projectIds, userId, clientId: client.id, transaction });
  return { linked, projects: projectIds.length, ...r };
}

/**
 * 고객 계정을 그 프로젝트들의 **그 고객의** 채널에 role 'client' 로 들인다 — 멱등.
 *   이미 있는데 role 이 client 가 아니면 client 로 바로잡는다(워크스페이스 멤버면 건드리지 않는다).
 *
 * ★ 2026-10-07 — 고객을 프로젝트에 붙이는 문이 셋인데(초대 수락 · 워크스페이스 초대 수락 · **이미 계정 있는 고객을
 *   프로젝트에 추가**) 마지막 문만 참여를 빠뜨렸다. 들이는 일은 이 함수 하나로 한다.
 * ★ 2026-10-07 (Fable B 판정 7) — 프로젝트의 고객 채널 «전부» 에 들이면 고객사가 둘인 프로젝트에서 서로의 방(청구서·첨부)을 본다.
 * ★ 2026-12-14 (docs/CUSTOMER_ROOM_CREATION_DESIGN.md) — **방을 새로 만들지 않는다.** 이름표 방 ∪ 골라 둔 방, 없으면 빈 방 넘겨받기.
 * @returns {{ joined: number, fixedRole: number }}
 */
async function joinProjectCustomerChannels({ businessId, projectIds, userId, clientId, actorUserId, transaction } = {}) {
  if (!businessId || !userId || !projectIds || !projectIds.length) return { joined: 0, fixedRole: 0 };
  const { BusinessMember, Project, Client } = require('../models');
  const { ensureClientChannel } = require('./project_channel');
  let joined = 0, fixedRole = 0;
  const isMember = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId, removed_at: null }, attributes: ['id'], transaction,
  });
  // 어느 고객으로 들이는가 — 부르는 쪽이 모르면 이 워크스페이스에서 그 계정이 붙은 고객 행
  let cid = clientId || null;
  if (!cid) {
    const cl = await Client.findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['id'], order: [['id', 'ASC']], transaction });
    cid = cl ? cl.id : null;
  }
  if (!cid) return { joined: 0, fixedRole: 0 };
  const pc = require('./project_channel');
  for (const pid of projectIds) {
    const project = await Project.findOne({ where: { id: pid, business_id: businessId }, transaction });
    if (!project) continue;
    // 들어갈 방 = ① 이름표 방 ∪ ② 사람이 골라 둔 방 — 둘 다 없으면 ③ 빈 방 넘겨받기 — 그래도 없으면 ④ 아무 방에도 안 든다.
    //   **새 방을 만들지 않는다**(2026-12-14 Irene «고객을 추가한다고 채팅방이 각각 생기면 어떻게 해?» ·
    //   docs/CUSTOMER_ROOM_CREATION_DESIGN.md §2). 1:1 은 사람이 Q talk «새 대화방» 으로 만든다.
    const targets = [];
    const named = await pc.findClientChannel(project.id, cid, { transaction });
    if (named) targets.push(named);
    const chosen = await pc.chosenRoomFor(project.id, { clientId: cid, userId, transaction });
    if (chosen && !targets.some((t) => Number(t.id) === Number(chosen.id))) targets.push(chosen);
    if (!targets.length) {
      const { conversation: cv } = await pc.ensureClientChannel(project, cid, actorUserId || null, { transaction, createIfMissing: false });
      if (cv) targets.push(cv);
    }
    for (const cv of targets) {
      const ex = await ConversationParticipant.findOne({ where: { conversation_id: cv.id, user_id: userId }, transaction });
      if (!ex) {
        await require('./convParticipants').joinParticipant(cv.id, userId, isMember ? 'member' : 'client', { transaction });   // «보는 중» 행이면 올린다
        joined += 1;
      } else if (!isMember && ex.role !== 'client') {
        await ex.update({ role: 'client' }, { transaction });
        fixedRole += 1;
      }
    }
  }
  return { joined, fixedRole };
}

module.exports = { ensureWelcomeConversation, welcomeText, linkClientToProjects, joinProjectCustomerChannels };
