// 업무 후보 실시간 신호 — 한 곳 (2-C R7 · docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md)
//
//   ★ 내용은 신호만 — {id, business_id, source, status, 출처 id}. 제목·설명은 싣지 않는다(받는 창이 다시 읽는다).
//     옛 수동 추출 방송은 후보 본문 전체를 프로젝트 방 전원(비참여 멤버 포함)에게 보냈다(R6).
//   ★ 받는 사람 = 그 출처를 볼 수 있는 사람만:
//     대화 → convBroadcast.emitConvWide(사적 방은 참여자, 그 밖은 관리자 ∪ 참여 직원)
//     메일 → 개인 메일함은 주인, 공용은 활성 직원(고객 제외) 각자의 user: 방
//     노트 → 뽑은 사람 · 세션 주인
//     프로젝트만 → 관리자 ∪ 프로젝트 멤버
//   같은 대상에게 inbox:refresh 도 보낸다 — 사이드바 «확인 필요» 숫자는 그것만 듣는다.
//   `business:` 방으로 후보 사건을 직접 보내지 않는다(가드 --category=broadcast).
'use strict';
const { Op } = require('sequelize');

const EVENTS = new Set(['candidate:new', 'candidate:updated']);

async function staffIds(businessId) {
  const { BusinessMember } = require('../models');
  return (await BusinessMember.findAll({
    where: { business_id: businessId, removed_at: null, user_id: { [Op.ne]: null }, role: { [Op.in]: ['owner', 'admin', 'member'] } },
    attributes: ['user_id', 'role'], raw: true,
  }));
}

async function audienceOf(c) {
  const ca = require('./candidateAccess');
  const src = ca.sourceOf(c);
  const { EmailThread, EmailAccount, ProjectMember, Conversation } = require('../models');
  if (src === 'chat') {
    const conv = await Conversation.findByPk(c.conversation_id, { attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'] });
    return { conv, businessId: conv?.business_id || null };
  }
  if (src === 'mail') {
    const th = await EmailThread.findByPk(c.email_thread_id, { attributes: ['business_id', 'account_id'], raw: true });
    if (!th) return { users: [], businessId: null };
    const acct = await EmailAccount.findByPk(th.account_id, { attributes: ['id', 'business_id', 'owner_user_id', 'viewer_mode'], raw: true });
    if (acct?.owner_user_id) return { users: [acct.owner_user_id], businessId: th.business_id };
    // 공용 — 그 메일함을 볼 수 있는 직원만(«고른 사람만» 이면 명단 · services/mailViewers)
    const viewers = new Set((await require('./mailViewers').viewerIdsOf(th.business_id, acct)).map((v) => Number(v.user_id)));
    return { users: (await staffIds(th.business_id)).map((r) => r.user_id).filter((u) => viewers.has(Number(u))), businessId: th.business_id };
  }
  if (src === 'note') return { users: [c.extracted_by_user_id, c.owner_user_id], businessId: c.business_id };
  if (src === 'chatfile') return { users: [c.extracted_by_user_id], businessId: c.business_id };   // 뽑은 사람만 본다
  const businessId = await ca.businessOf(c);
  if (!businessId) return { users: [], businessId: null };
  const admins = (await staffIds(businessId)).filter((r) => r.role !== 'member').map((r) => r.user_id);
  const pms = c.project_id ? (await ProjectMember.findAll({ where: { project_id: c.project_id }, attributes: ['user_id'], raw: true })).map((r) => r.user_id) : [];
  return { users: [...admins, ...pms], businessId };
}

// 후보 여러 개 — 같은 출처끼리 한 번만 보낸다(cron 숨김·추출 묶음)
async function emitCandidates(io, cands, event = 'candidate:updated') {
  try {
    io = io || global.__planqIo || null;
    if (!io || !EVENTS.has(event)) return;
    const ca = require('./candidateAccess');
    const seen = new Set();
    for (const c of (cands || []).filter(Boolean)) {
      const src = ca.sourceOf(c);
      const key = `${src}:${c.email_thread_id || c.qnote_session_id || c.source_file_id || c.conversation_id || c.project_id}:${src === 'note' || src === 'chatfile' ? c.extracted_by_user_id : ''}`;
      const payload = {
        id: c.id, source: src, status: c.status,
        conversation_id: c.conversation_id || null, email_thread_id: c.email_thread_id || null, qnote_session_id: c.qnote_session_id || null,
        source_file_id: c.source_file_id || null,
      };
      const aud = await audienceOf(c);
      payload.business_id = aud.businessId || null;
      if (aud.conv) {
        await require('./convBroadcast').emitConvWide(io, aud.conv, event, payload);
        if (!seen.has(key)) await require('./convBroadcast').emitConvWide(io, aud.conv, 'inbox:refresh', { business_id: aud.businessId });
      } else {
        const ids = [...new Set((aud.users || []).map(Number).filter(Boolean))];
        for (const id of ids) {
          io.to(`user:${id}`).emit(event, payload);
          if (!seen.has(key)) io.to(`user:${id}`).emit('inbox:refresh', { business_id: aud.businessId });
        }
      }
      seen.add(key);
    }
  } catch (e) {
    console.warn('[candidateSignal]', e.message);   // 신호 실패가 처리를 되돌리면 안 된다
  }
}

// 대화방을 지우기 **전에** 받을 방 목록을 잡아 둔다(지운 뒤엔 참여자 행이 없다) — 같은 판정(emitConvWide)을 기록기로 돌린다.
//   지운 뒤 flush() 가 그 방들에 candidate:updated + inbox:refresh 를 보낸다(R7 «대화방 삭제»).
async function prepareConvRemoval(conv) {
  const { TaskCandidate } = require('../models');
  const n = conv ? await TaskCandidate.count({ where: { conversation_id: conv.id, status: 'pending' } }) : 0;
  if (!n) return { flush() {} };
  const rooms = new Set();
  const rec = { to: (room) => ({ emit: () => rooms.add(room) }) };
  await require('./convBroadcast').emitConvWide(rec, conv, 'probe', {});
  return {
    flush(io) {
      io = io || global.__planqIo || null;
      if (!io) return;
      for (const r of rooms) {
        io.to(r).emit('candidate:updated', { conversation_id: conv.id, business_id: conv.business_id, source: 'chat', status: 'removed' });
        io.to(r).emit('inbox:refresh', { business_id: conv.business_id });
      }
    },
  };
}

function emitCandidate(io, cand, event = 'candidate:updated') { return emitCandidates(io, [cand], event); }

module.exports = { emitCandidate, emitCandidates, prepareConvRemoval };
