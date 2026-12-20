// Cue 에이전트 — 업무 후보 응답에 붙는 칸 (S10 · docs/cue-agent/STAGE3_DESIGN.md §3)
//   ★ 첫 줄 env 검사 — 꺼지면 DB 조회 0, 응답 불변. 켜져도 허용 목록 밖 워크스페이스는 그대로.
//   ★ 보는 사람 판정은 candidateAccess 가 이미 했다(볼 수 있는 후보에만 붙는다). 묶음 조회 — 후보 수만큼 쿼리하지 않는다.
//   author_kind:'client' = 원문 작성자가 고객일 때만(채팅: 방 참여 역할 client·게스트 / 메일: inbound ∧ 스레드에 고객 연결). 아니면 키 없음.
'use strict';
const { Op } = require('sequelize');
const flag = require('../cueAgentFlag');

const ids = (v) => (Array.isArray(v) ? v.map(Number).filter(Boolean) : []);

// [{id, conversation_id, email_thread_id, source_message_ids, source_email_message_ids}] → Map(id → 'client')
async function clientAuthored(cands) {
  const { Message, EmailMessage, EmailThread, ConversationParticipant, User } = require('../../models');
  const out = new Map();
  const chat = cands.filter((c) => c.conversation_id && !c.email_thread_id);
  const mail = cands.filter((c) => c.email_thread_id);
  if (chat.length) {
    const mids = [...new Set(chat.flatMap((c) => ids(c.source_message_ids)))];
    const msgs = mids.length ? await Message.findAll({ where: { id: { [Op.in]: mids } }, attributes: ['id', 'conversation_id', 'sender_id'], raw: true }) : [];
    const convIds = [...new Set(msgs.map((m) => m.conversation_id))];
    const parts = convIds.length ? await ConversationParticipant.findAll({ where: { conversation_id: { [Op.in]: convIds }, role: 'client' }, attributes: ['conversation_id', 'user_id'], raw: true }) : [];
    const clientSet = new Set(parts.map((r) => `${r.conversation_id}:${r.user_id}`));
    const senders = [...new Set(msgs.map((m) => m.sender_id).filter(Boolean))];
    const guests = new Set(senders.length ? (await User.findAll({ where: { id: { [Op.in]: senders }, is_guest: true }, attributes: ['id'], raw: true })).map((u) => u.id) : []);
    const byId = new Map(msgs.map((m) => [m.id, m]));
    for (const c of chat) {
      if (ids(c.source_message_ids).some((id) => { const m = byId.get(id); return m && (guests.has(m.sender_id) || clientSet.has(`${m.conversation_id}:${m.sender_id}`)); })) out.set(Number(c.id), 'client');
    }
  }
  if (mail.length) {
    const tids = [...new Set(mail.map((c) => Number(c.email_thread_id)))];
    const withClient = new Set((await EmailThread.findAll({ where: { id: { [Op.in]: tids }, client_id: { [Op.ne]: null } }, attributes: ['id'], raw: true })).map((t) => t.id));
    const mids = [...new Set(mail.flatMap((c) => ids(c.source_email_message_ids)))];
    const inbound = new Set(mids.length ? (await EmailMessage.findAll({ where: { id: { [Op.in]: mids }, direction: 'inbound' }, attributes: ['id'], raw: true })).map((m) => m.id) : []);
    for (const c of mail) {
      if (withClient.has(Number(c.email_thread_id)) && ids(c.source_email_message_ids).some((id) => inbound.has(id))) out.set(Number(c.id), 'client');
    }
  }
  return out;
}

async function decorate(items, businessId) {
  if (!flag.envOn()) return items;
  if (!flag.isOn(businessId) || !items.length) return items;
  const Mark = require('../../models/CueAgentCandidateMark');
  const cids = items.map((c) => Number(c.id));
  const marks = new Map((await Mark.findAll({ where: { business_id: Number(businessId), candidate_id: { [Op.in]: cids } }, attributes: ['candidate_id', 'user_id', 'opinion'], raw: true }))
    .map((m) => [Number(m.candidate_id), m]));
  const authors = await clientAuthored(items);
  // 누구의 Cue 가 냈는지(공용 메일함은 낸 사람이 정리 책임자 · 3단계 비차단 7) — 워크스페이스 표시명, 없으면 계정 이름
  const uids = [...new Set([...marks.values()].map((m) => Number(m.user_id)))];
  const shown = await require('../displayName').getMemberNameMap(Number(businessId), uids);
  const { User } = require('../../models');
  const plain = uids.length ? new Map((await User.findAll({ where: { id: uids }, attributes: ['id', 'name'], raw: true })).map((u) => [Number(u.id), u.name])) : new Map();
  for (const it of items) {
    if (authors.get(Number(it.id)) === 'client') it.author_kind = 'client';
    const m = marks.get(Number(it.id));
    if (m) {
      const uid = Number(m.user_id);
      it.cue_suggestion = { opinion: m.opinion || null, user_id: uid, user_name: shown.get(uid)?.name || plain.get(uid) || null };
    }
  }
  return items;
}

module.exports = { decorate, clientAuthored };
