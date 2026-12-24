#!/usr/bin/env node
// 대화방 실시간 방 입장(services/conversationRoomJoin) 검사 — 개발 DB 전용(시험 대표 id 15). 2026-12-23
//   ①②는 읽기만 · ③은 시험 워크스페이스(6)에 임시 프로젝트·대화방을 만들고 지운다(개발서버 3003 이 떠 있어야 한다)
//   ① 권한 동치: 옛 길(방마다 하나씩 판정)과 묶음 판정이 모든 사람 × 모든 대화방에서 같은가 · 대조군(남의 범위)은 달라야 한다
//   ② 경쟁: 판정하는 사이 나감·끊김·회수가 끼면 들어가지 않는가 · 대조군(회수 번호를 안 보면)은 들어가야 한다
//   ③ 진짜 소켓(2026-12-24): 내보냄·역할 강등 → 못 보는 방만 빠지는가 · 대조군(대표를 내보냄 → 남음) · 다시 초대·승격 → 되돌아오는가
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

// ③ 실제 서버 — 화면처럼 소켓을 붙이고 실제 주소로 내보내기·역할 변경을 부른다
async function liveRevoke() {
  if (process.env.NODE_ENV !== 'development') { ok('③ 개발서버에서만', false); return; }
  const BASE = `http://127.0.0.1:${process.env.PORT || 3003}`; const BIZ = 6;
  const { Project, ProjectMember } = require('../models');
  const cp = require('../services/convParticipants');
  const { io: connect } = require('../../dev-frontend/node_modules/socket.io-client');
  const jwt = require('jsonwebtoken');
  const who = async (e) => { const u = await User.findOne({ where: { email: `${e}@test.planq.kr` } }); return { id: u.id, token: jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' }) }; };
  const [owner, mem] = [await who('owner'), await who('member2')];
  const bm = await BusinessMember.findOne({ where: { business_id: BIZ, user_id: mem.id } });
  if (bm?.role !== 'member') { ok('③ 준비 — member2 는 멤버여야 한다', false, String(bm?.role)); return; }
  const call = async (method, path, body) => {
    const r = await fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${owner.token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`);
    return r.json();
  };
  const convs = []; const socks = []; let proj; let hidden;   // hidden = 멤버가 끼지 않은 프로젝트(다시 초대하면 proj 에는 멤버로 들어간다)
  try {
    proj = await Project.create({ business_id: BIZ, name: '[시험] 실시간 회수', owner_user_id: owner.id, visibility: 'members', kind: 'internal' });
    hidden = await Project.create({ business_id: BIZ, name: '[시험] 실시간 회수 — 숨은', owner_user_id: owner.id, visibility: 'members', kind: 'internal' });
    const mk = async (title, extra, people) => {
      const c = await Conversation.create({ business_id: BIZ, title, display_name: title, channel_type: 'internal', status: 'active', ...extra });
      convs.push(c.id); for (const p of people) await cp.joinParticipant(c.id, p.id, 'member'); return c.id;
    };
    const room = await mk('[시험] 프로젝트 방', { project_id: proj.id }, [owner, mem]);
    const stay = await mk('[시험] 남는 방', { project_id: proj.id }, [owner, mem]);
    const priv = await mk('[시험] 사적 방', {}, [owner, mem]);
    const alien = await mk('[시험] 참여 안 한 방', { project_id: hidden.id }, [owner]);
    const open = (u) => new Promise((res, rej) => { const s = connect(BASE, { auth: { token: u.token }, transports: ['websocket'], forceNew: true }); socks.push(s); s.got = []; s.on('message:new', (m) => s.got.push(`${m.conversation_id}:${m.content}`)); s.on('connect', () => res(s)); s.on('connect_error', rej); });
    const [so, sm] = [await open(owner), await open(mem)];
    for (const s of [so, sm]) for (const id of [room, stay, priv, alien]) s.emit('join:conversation', id);
    const rooms = async (s, id) => { await sleep(350); const all = await new Promise((r) => s.emit('debug:rooms', r)); return [`conv:${id}`, `conv:${id}:staff`].filter((x) => all.includes(x)).length; };
    const inProj = async (s) => { await sleep(350); return (await new Promise((r) => s.emit('debug:rooms', r))).includes(`project:${hidden.id}`); };
    ok('③ 준비 — 멤버가 방 2개씩에 들어 있다', await rooms(sm, room) === 2 && await rooms(sm, stay) === 2 && await rooms(sm, alien) === 0);

    await call('DELETE', `/api/conversations/${BIZ}/${room}/participants/${mem.id}`);
    let n = await rooms(sm, room);
    ok('멤버를 프로젝트 방에서 내보냄 → 방 0', n === 0, `방 ${n}`);
    ok('  다른 방은 그대로', await rooms(sm, stay) === 2);
    await call('POST', `/api/conversations/${BIZ}/${room}/messages`, { content: '회수뒤메모', is_internal: true });
    await sleep(500);
    ok('  내부 메모가 내보낸 멤버에게 안 간다 · 대조군 대표는 받는다', !sm.got.some((x) => x.includes('회수뒤메모')) && so.got.some((x) => x.includes('회수뒤메모')), `멤버 ${sm.got.length}통 · 대표 ${so.got.length}통`);
    sm.emit('join:conversation', room);
    ok('  화면이 다시 신청해도 못 들어간다', await rooms(sm, room) === 0);
    await call('POST', `/api/conversations/${BIZ}/${room}/participants`, { user_id: mem.id });
    n = await rooms(sm, room);
    ok('다시 초대 → 새로고침 없이 돌아온다', n === 2, `방 ${n}`);

    await call('DELETE', `/api/conversations/${BIZ}/${room}/participants/${owner.id}`);
    n = await rooms(so, room);
    ok('대조군 — 대표를 프로젝트 방에서 내보냄 → 남음', n === 2, `방 ${n}`);
    await call('DELETE', `/api/conversations/${BIZ}/${priv}/participants/${owner.id}`);
    n = await rooms(so, priv);
    ok('대표도 사적 방에서 나가면 → 방 0', n === 0, `방 ${n}`);

    // 역할 — 두 문(PUT 관리자↔멤버 · PATCH → 멤버)
    const doors = [['PUT', () => call('PUT', `/api/businesses/${BIZ}/members/${mem.id}/role`, { role: 'member' })],
      ['PATCH', () => call('PATCH', `/api/businesses/${BIZ}/members/${bm.id}/role`, { role: 'member' })]];
    for (const [name, demote] of doors) {
      await call('PUT', `/api/businesses/${BIZ}/members/${mem.id}/role`, { role: 'admin' });
      sm.emit('join:project', hidden.id);
      ok(`${name}: 관리자가 되면 신청해 둔 방에 들어간다`, await rooms(sm, alien) === 2 && await inProj(sm));
      await demote();
      const [a, st, pj] = [await rooms(sm, alien), await rooms(sm, stay), await inProj(sm)];
      ok(`${name}: 멤버로 강등 → 참여 안 한 방 0 · 숨은 프로젝트 방 0 · 참여한 방은 남음`, a === 0 && !pj && st === 2, `안 한 방 ${a} · 프로젝트 ${pj} · 한 방 ${st}`);
    }
  } catch (e) { ok('③ 실행', false, e.message); } finally {
    for (const s of socks) s.close();
    await bm.reload(); if (bm.role !== 'member') await bm.update({ role: 'member' });
    await sleep(500);
    for (const id of convs) {
      await sequelize.query('DELETE FROM messages WHERE conversation_id = ?', { replacements: [id] });
      await cp.removeRows({ conversation_id: id }); await Conversation.destroy({ where: { id } });
    }
    for (const p of [proj, hidden]) if (p) { await ProjectMember.destroy({ where: { project_id: p.id } }); await p.destroy(); }
  }
}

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

  await liveRevoke();

  console.log(bad ? `\n실패 ${bad}` : '\n전부 통과');
  await sequelize.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
