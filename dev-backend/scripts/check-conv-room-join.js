#!/usr/bin/env node
// 대화방 실시간 방 입장(services/conversationRoomJoin) 검사 — 개발 DB 전용(시험 대표 id 15) · 읽기만. 2026-12-23
//   ① 권한 동치: 옛 길(방마다 하나씩 판정)과 묶음 판정이 모든 사람 × 모든 대화방에서 같은가 · 대조군(남의 범위)은 달라야 한다
//   ② 경쟁: 판정하는 사이 나감·끊김·회수가 끼면 들어가지 않는가 · 대조군(회수 번호를 안 보면)은 들어가야 한다
//   node scripts/check-conv-room-join.js
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Op } = require('sequelize');
const { Conversation, BusinessMember, User, ConversationParticipant } = require('../models');
const { sequelize } = require('../config/database');
const scopeMod = require('../middleware/access_scope');
const J = require('../services/conversationRoomJoin');
const R = require('../services/socketRevoke');

let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`); };
const ATTRS = ['id', 'business_id', 'project_id', 'client_id', 'channel_type'];

// 2026-12-23 이전 server.js 의 판정 그대로(방 하나씩)
async function legacy(userId, id) {
  const conv = await Conversation.findByPk(id, { attributes: ATTRS });
  if (!conv || !(await scopeMod.canAccessConversation(userId, conv))) return { join: false, staff: false };
  const cv = await Conversation.findByPk(id, { attributes: ['business_id'] });
  const bm = cv?.business_id ? await BusinessMember.findOne({ where: { business_id: cv.business_id, user_id: userId, removed_at: null }, attributes: ['id'] }) : null;
  return { join: true, staff: !!bm };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function fakeSocket(userId) { return { userId, connected: true, rooms: new Set(), join(r) { this.rooms.add(r); }, leave(r) { this.rooms.delete(r); } }; }

(async () => {
  // 사람 — 역할마다(대표·관리자·멤버·AI·고객·해제된 멤버·플랫폼 관리자)
  const users = new Map();
  const add = (u, why) => { if (u && !users.has(u)) users.set(u, why); };
  for (const email of ['owner', 'member1', 'member2', 'client', 'admin'].map((x) => `${x}@test.planq.kr`)) add((await User.findOne({ where: { email }, attributes: ['id'] }))?.id, email.split('@')[0]);
  for (const role of ['owner', 'admin', 'member', 'ai']) for (const m of await BusinessMember.findAll({ where: { role, removed_at: null }, attributes: ['user_id'], limit: 2, order: [['id', 'DESC']] })) add(m.user_id, role);
  for (const m of await BusinessMember.findAll({ where: { removed_at: { [Op.ne]: null } }, attributes: ['user_id'], limit: 3 })) add(m.user_id, '해제됨');
  const memberIds = (await BusinessMember.findAll({ attributes: ['user_id'], raw: true })).map((m) => m.user_id).filter(Boolean);
  for (const p of await ConversationParticipant.findAll({ where: { user_id: { [Op.notIn]: memberIds } }, attributes: ['user_id'], group: ['user_id'], limit: 5, raw: true })) add(p.user_id, '고객 참여자');

  const seeded = [15];
  // 대화방 — 시험 워크스페이스(6·7·3) 전부 + 그 밖에서 섞어 + 안내방 + 없는 번호
  const pick = async (where, limit) => (await Conversation.findAll({ where, attributes: ['id'], order: [['id', 'DESC']], limit, raw: true })).map((c) => c.id);
  const ids = [...new Set([
    ...await pick({ business_id: { [Op.in]: [6, 7, 3] } }, 260), ...await pick({ channel_type: 'platform' }, 25),
    ...await pick({ business_id: { [Op.notIn]: [6, 7, 3] } }, 40), 999999999,
  ])];
  let diff = 0; let joined = 0; let staffN = 0; let ctrl = 0; let pairs = 0;
  const list = [...users];
  for (let i = 0; i < list.length; i += 1) {
    const [uid, why] = list[i];
    const got = await J.decide(uid, ids);
    const want = new Map();
    for (let k = 0; k < ids.length; k += 8) await Promise.all(ids.slice(k, k + 8).map(async (id) => want.set(id, await legacy(uid, id))));
    let d = 0;
    for (const id of ids) {
      pairs += 1; const w = want.get(id);
      if (w.join !== got.join.has(id) || w.staff !== got.staff.has(id)) d += 1;
      if (w.join) joined += 1; if (w.staff) staffN += 1;
    }
    if (d) console.log(`   불일치 user ${uid}(${why}) ${d}건`);
    diff += d;
    // 대조군 — 대표(15)의 판정을 이 사람 것이라 하면 달라져야 한다
    if (!seeded.includes(uid)) { const other = await J.decide(15, ids); for (const id of ids) if (other.join.has(id) !== want.get(id).join) ctrl += 1; }
  }
  ok('권한 동치(옛 길 = 묶음)', diff === 0 && joined > 0, `${list.length}명 × ${ids.length}방 = ${pairs}쌍 · 들어감 ${joined} · 직원 방 ${staffN} · 불일치 ${diff}`);
  ok('  대조군 — 남의 범위면 잡힌다', ctrl > 0, `불일치 ${ctrl}`);

  // ② 경쟁
  const slow = (ms, res) => async (u, l) => { await sleep(ms); return res || { join: new Set(l), staff: new Set(l) }; };
  { const s = fakeSocket(1); J.requestJoin(s, 5, { decide: slow(40) }); await sleep(30); J.cancelJoin(s, 5); await sleep(60); ok('판정 중 나감 → 안 들어감', s.rooms.size === 0); }
  { const s = fakeSocket(1); J.requestJoin(s, 5, { decide: slow(40) }); await sleep(30); J.cancelJoin(s, 5); J.requestJoin(s, 5, { decide: slow(5) }); await sleep(110); ok('나갔다 다시 들어옴 → 들어감', s.rooms.has('conv:5') && s.rooms.has('conv:5:staff')); }
  { const s = fakeSocket(1); J.requestJoin(s, 5, { decide: slow(40) }); await sleep(30); s.connected = false; await sleep(60); ok('판정 중 끊김 → 안 들어감', s.rooms.size === 0); }
  const race = async (deps) => {
    const s = fakeSocket(1); let allowed = true; let calls = 0;
    const decide = async (u, l) => { calls += 1; const a = allowed; await sleep(40); return { join: new Set(a ? l : []), staff: new Set(a ? l : []) }; };
    J.requestJoin(s, 5, { decide, ...deps }); await sleep(30);
    allowed = false; R.leaveConversationRooms({ in: () => ({ socketsLeave: () => { s.rooms.clear(); } }) }, 1, 5);   // 회수: 행 지움 → 번호 올림 → 방에서 뺌
    await sleep(120); return { s, calls };
  };
  { const { s, calls } = await race({}); ok('판정 중 회수 → 다시 판정해 안 들어감', s.rooms.size === 0 && calls === 2, `판정 ${calls}번`); }
  { const { s } = await race({ revokeSeq: () => 0 }); ok('  대조군 — 회수 번호를 안 보면 들어가 남는다', s.rooms.has('conv:5')); }
  { const s = fakeSocket(1); let n = 0; for (let i = 1; i <= 200; i += 1) J.requestJoin(s, i, { decide: async (u, l) => { n += 1; return { join: new Set(l), staff: new Set() }; } }); await sleep(60); ok('방 200개 → 판정 1번', n === 1 && s.rooms.size === 200, `판정 ${n}번 · 방 ${s.rooms.size}`); }

  console.log(bad ? `\n실패 ${bad}` : '\n전부 통과');
  await sequelize.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
