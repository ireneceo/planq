#!/usr/bin/env node
// 대화방 실시간 방 입장(services/conversationRoomJoin) 검사 — 개발 DB 전용(시험 대표 id 15). 2026-12-23
//   ①②는 읽기만 · ③은 시험 워크스페이스(6)에 임시 프로젝트·대화방을 만들고 지운다(개발서버 3003 이 떠 있어야 한다)
//   ① 권한 동치: 옛 길(방마다 하나씩 판정)과 묶음 판정이 모든 사람 × 모든 대화방에서 같은가 · 대조군(남의 범위)은 달라야 한다
//   ② 경쟁: 판정하는 사이 나감·끊김·회수가 끼면 들어가지 않는가 · 대조군(회수 번호를 안 보면)은 들어가야 한다
//   ③ 진짜 소켓(2026-12-24): 내보냄·역할 강등 → 못 보는 방만 빠지는가 · 대조군(대표를 내보냄 → 남음) · 다시 초대·승격 → 되돌아오는가
//   ④ 진짜 소켓(2026-12-24): 고객 보관·삭제·프로젝트에서 빼기 · 프로젝트 연결 끊기 → 못 보는 방만 빠지는가 · 새 연결도 못 들어가는가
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
    // «들어갔다» 는 될 때까지(최대 5초 · joined/joinedProj) · «없다·남았다» 는 1초 둔 뒤 — 서버가 바빠 입장이 늦으면 350ms 로는 헛빨강이 났다(2026-12-24)
    const rooms = async (s, id, wait = 1000) => { await sleep(wait); const all = await new Promise((r) => s.emit('debug:rooms', r)); return [`conv:${id}`, `conv:${id}:staff`].filter((x) => all.includes(x)).length; };
    const joined = async (s, id) => { let c = 0; for (let i = 0; i < 50 && c !== 2; i += 1) c = await rooms(s, id, 100); return c; };
    const inProj = async (s, wait = 1000) => { await sleep(wait); return (await new Promise((r) => s.emit('debug:rooms', r))).includes(`project:${hidden.id}`); };
    const joinedProj = async (s) => { for (let i = 0; i < 50; i += 1) if (await inProj(s, 100)) return true; return false; };
    ok('③ 준비 — 멤버가 방 2개씩에 들어 있다', await joined(sm, room) === 2 && await joined(sm, stay) === 2 && await rooms(sm, alien) === 0);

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
    n = await joined(sm, room);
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
      ok(`${name}: 관리자가 되면 신청해 둔 방에 들어간다`, await joined(sm, alien) === 2 && await joinedProj(sm));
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

// ④ 고객 — 보관·삭제·프로젝트에서 빼기 · 프로젝트 연결 끊기(2026-12-24). 임시 계정·고객·프로젝트를 만들고 지운다(메일이 나가는 글은 안 보낸다 — «입력 중» 신호로 도착을 잰다)
async function liveClients() {
  if (process.env.NODE_ENV !== 'development') { ok('④ 개발서버에서만', false); return; }
  const BASE = `http://127.0.0.1:${process.env.PORT || 3003}`; const BIZ = 6;
  const { Client, Project, ProjectMember, ProjectClient } = require('../models');
  const cp = require('../services/convParticipants');
  const { io: connect } = require('../../dev-frontend/node_modules/socket.io-client');
  const jwt = require('jsonwebtoken');
  const sign = (u) => ({ id: u.id, token: jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' }) });
  const who = async (e) => sign(await User.findOne({ where: { email: `${e}@test.planq.kr` } }));
  const [owner, mem] = [await who('owner'), await who('member1')];
  const req = (u, method, path, body) => fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const call = async (method, path, body, u = owner) => { const r = await req(u, method, path, body); if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`); return r.json(); };
  const users = []; const clients = []; const convs = []; const socks = []; const tasks = []; let proj;
  try {
    proj = await Project.create({ business_id: BIZ, name: '[시험] 고객 회수', owner_user_id: owner.id, visibility: 'members', kind: 'client' });
    await ProjectMember.create({ project_id: proj.id, user_id: mem.id });
    const person = async (tag) => {
      const u = await User.create({ email: `zz-revoke-${tag}-${Date.now()}@test.planq.kr`, name: `[시험] ${tag}`, password_hash: 'x' }); users.push(u.id);
      const c = await Client.create({ business_id: BIZ, user_id: u.id, display_name: `[시험] ${tag}`, status: 'active' }); clients.push(c.id);
      return { ...sign(u), client: c.id };
    };
    const room = async (title, extra, people) => {
      const c = await Conversation.create({ business_id: BIZ, title, display_name: title, status: 'active', ...extra });
      convs.push(c.id); for (const p of people) await cp.joinParticipant(c.id, p.id, p.client ? 'client' : 'member'); return c.id;
    };
    const link = (p) => ProjectClient.create({ project_id: proj.id, client_id: p.client, contact_user_id: p.id, contact_name: '[시험]' });
    const open = (u) => new Promise((res, rej) => { const s = connect(BASE, { auth: { token: u.token }, transports: ['websocket'], forceNew: true }); socks.push(s); s.got = []; s.on('conversation:typing', (m) => { if (m.typing) s.got.push(m.conversation_id); }); s.on('connect', () => res(s)); s.on('connect_error', rej); });
    const all = (s) => new Promise((r) => s.emit('debug:rooms', r));
    // «있다» 는 될 때까지(최대 5초) · «없다» 는 1초 둔 뒤 — 서버가 바빠 입장이 늦은 것을 «못 들어간다» 로 읽지 않게
    const until = async (fn) => { for (let i = 0; i < 50; i += 1) { if (await fn()) return true; await sleep(100); } return false; };
    const inRoom = (s, name) => until(async () => (await all(s)).includes(name));
    const out = async (s, name) => { await sleep(1000); return !(await all(s)).some((x) => x === name || x === `${name}:staff`); };
    const has = (s, id) => inRoom(s, `conv:${id}`);
    const gone = (s, id) => out(s, `conv:${id}`);
    const pc = `project:${proj.id}:client`;
    const http = async (u, id) => (await req(u, 'GET', `/api/projects/conversations/${id}/messages`)).status;
    const heard = (from, s, id) => { s.got.length = 0; from.emit('conversation:typing:stop', id); from.emit('conversation:typing', id); };
    const hears = async (from, s, id) => { heard(from, s, id); return until(() => s.got.includes(id)); };
    const deaf = async (from, s, id, ctl) => { if (!(await hears(from, ctl, id))) return false; s.got.length = 0; heard(from, s, id); await sleep(1000); return !s.got.includes(id); };

    const [a, b, d, z] = [await person('보관'), await person('삭제'), await person('프로젝트에서 뺌'), await person('대조군')];
    await link(b); const dl = await link(d); await link(z);
    const ra = await room('[시험] 고객 방', { channel_type: 'customer', client_id: a.client }, [owner, a, z]);
    const rb = await room('[시험] 고객 프로젝트 방', { channel_type: 'customer', client_id: b.client, project_id: proj.id }, [owner, b, d, z]);
    const [so, sa, sb, sd, sz] = [await open(owner), await open(a), await open(b), await open(d), await open(z)];
    for (const s of [so, sa, sz]) s.emit('join:conversation', ra);
    for (const s of [so, sb, sd, sz]) { s.emit('join:conversation', rb); s.emit('join:project', proj.id); }
    ok('④ 준비 — 고객들이 자기 방에 들어 있다', await has(sa, ra) && await has(sb, rb) && await inRoom(sb, pc) && await inRoom(sd, pc) && await has(sz, ra) && await inRoom(sz, pc) && await hears(so, sa, ra));

    // 보관(프로젝트 연결 없는 고객)
    await call('POST', `/api/clients/${BIZ}/${a.client}/archive`, { status: 'archived' });
    ok('고객 보관 → 대화방에서 빠진다 · 신호도 안 간다', await gone(sa, ra) && await deaf(so, sa, ra, sz) && await http(a, ra) === 403, `HTTP ${await http(a, ra)}`);
    sa.emit('join:conversation', ra);
    ok('  화면이 다시 신청해도 못 들어간다', await gone(sa, ra));
    const sa2 = await open(a);
    ok('  새로 연결해도 못 들어간다', await gone(sa2, ra));
    ok('  대조군 — 같은 방의 다른 고객·대표는 그대로', await has(sz, ra) && await has(so, ra) && await hears(so, sz, ra));
    await call('POST', `/api/clients/${BIZ}/${a.client}/archive`, { status: 'active' });
    ok('보관 해제 → 새로고침 없이 돌아온다', await has(sa, ra));
    ok('  해제 뒤 새 연결은 저절로 들어간다', await has(await open(a), ra));

    // 프로젝트에서 뺌 — 고객 행은 살아 있어도 그 프로젝트 방은 목록·실시간·글 읽기가 함께 닫힌다(2026-12-24)
    const listed = async (u, id) => (await call('GET', `/api/conversations/${BIZ}`, undefined, u)).data.some((c) => Number(c.id) === id);
    const free = await room('[시험] 프로젝트 없는 고객 방', { channel_type: 'customer', client_id: d.client }, [owner, d]);
    sd.emit('join:conversation', free);
    ok('④ 준비 — 뺄 고객이 프로젝트 방을 보고 있다', await has(sd, rb) && await has(sd, free) && await listed(d, rb) && await http(d, rb) === 200);
    await call('DELETE', `/api/projects/${proj.id}/clients/${dl.id}`);
    ok('프로젝트에서 고객 뺌 → 대화방·프로젝트 고객 방 0 · 신호도 안 간다', await gone(sd, rb) && await out(sd, pc) && await deaf(so, sd, rb, sz));
    ok('  목록에도 없고 글도 403', !(await listed(d, rb)) && await http(d, rb) === 403, `HTTP ${await http(d, rb)}`);
    ok('  새로 연결해도 못 들어간다', await gone(await open(d), rb));
    ok('  대조군 — 프로젝트 없는 자기 방 · 같은 프로젝트의 다른 고객은 그대로', await has(sd, free) && await listed(d, free) && await http(d, free) === 200 && await has(sz, rb) && await listed(z, rb));
    // 새 글 알림(2026-12-24) — 뺀 고객의 참여자 행은 남아 있다. 글(일반·@멘션)·전달/카드 알림 둘 다 뺀 고객 0 · 대조군 같은 프로젝트의 다른 고객·멤버는 받는다
    const { Notification } = require('../models');
    const bells = async (u, mark) => Notification.count({ where: { user_id: u.id, [Op.or]: [{ body: { [Op.like]: `%${mark}%` } }, { title: { [Op.like]: `%${mark}%` } }] } });
    const rung = async (u, mark) => until(async () => (await bells(u, mark)) > 0);
    await cp.joinParticipant(rb, mem.id, 'member');
    const m1 = `알림시험${Date.now()}`;
    const dName = (await User.findByPk(d.id)).name.replace(/[^가-힣]/g, '');
    await call('POST', `/api/projects/conversations/${rb}/messages`, { content: `${m1} @${dName}` });
    ok('  새 글 알림 — 뺀 고객 0 · 대조군 다른 고객·멤버는 받는다', await rung(z, m1) && await rung(mem, m1) && await bells(d, m1) === 0, `뺀 고객 ${await bells(d, m1)} · 다른 고객 ${await bells(z, m1)}`);
    // 알림을 보내는 문 셋을 이 프로세스에서 직접 — 거름을 켜면 뺀 고객 0, 거름만 끄면(대조군) 1건이 가야 한다
    const CR = require('../services/convReadAccess'); const filter = CR.openRecipients;
    const chat = require('../services/actions/chat_actions');
    const doors = {
      글: async (m) => chat.postChatMessage(await chat.prepareChatPost({ userId: owner.id }, { conversationId: rb }), { senderId: owner.id, content: m }),
      '카드·전달': async (m) => require('../services/chatPost').notifyNewMessage({ conv: await Conversation.findByPk(rb), senderId: owner.id, body: m }),
      '청구서 카드': async (m) => require('../services/invoiceDelivery').deliverChat({ invoice: { id: 0, business_id: BIZ, project_id: proj.id, client_id: null, invoice_number: m, title: '[시험]', currency: 'KRW', grand_total: 1000, status: 'sent' }, actorUserId: owner.id, io: null, conversationId: rb }),
    };
    for (const [name, send] of Object.entries(doors)) {
      const [on, off] = [`켬${Date.now()}`, `끔${Date.now()}`];
      await send(on); const others = await rung(z, on) && await rung(mem, on); const cut = await bells(d, on);
      CR.openRecipients = async (c, l) => l;
      try { await send(off); await rung(d, off); } finally { CR.openRecipients = filter; }
      ok(`  ${name} 알림 — 뺀 고객 0 · 다른 고객·멤버는 받는다 · 거름을 끄면 뺀 고객에게 간다`, others && cut === 0 && await bells(d, off) === 1, `켬 ${cut} · 끔 ${await bells(d, off)}`);
    }
    ok('  참여자 행은 남아 있다(행이 없어서 안 간 게 아니다)', await ConversationParticipant.count({ where: { conversation_id: rb, user_id: d.id } }) === 1);
    await call('POST', `/api/projects/${proj.id}/clients`, { client_id: d.client });
    ok('  다시 넣음 → 새로고침 없이 돌아온다', await has(sd, rb) && await listed(d, rb) && await http(d, rb) === 200);

    const m3 = `복귀시험${Date.now()}`;
    await call('POST', `/api/projects/conversations/${rb}/messages`, { content: m3 });
    ok('  다시 넣은 뒤엔 알림도 간다', await rung(d, m3));

    // 고객 채널이 아닌 프로젝트 방(2026-12-24) — 프로젝트 고객이 참여자로 들어 있어도 글·목록·실시간이 함께 닫힌다
    const inner = await room('[시험] 내부 프로젝트 방', { channel_type: 'internal', project_id: proj.id }, [owner, mem, z]);
    const smi = await open(mem);
    for (const s of [so, sz, smi]) s.emit('join:conversation', inner);
    ok('내부 프로젝트 방 — 참여자로 든 프로젝트 고객에게 글 403 · 목록 0 · 실시간 0', await has(smi, inner) && await gone(sz, inner) && await deaf(so, sz, inner, smi) && !(await listed(z, inner)) && await http(z, inner) === 403, `HTTP ${await http(z, inner)}`);
    ok('  새로 연결해도 저절로 들어가지 않는다', await gone(await open(z), inner));
    ok('  대조군 — 멤버는 목록·글·실시간 그대로 · 그 고객의 고객 채널도 그대로', await listed(mem, inner) && await http(mem, inner) === 200 && await has(sz, rb) && await listed(z, rb) && await http(z, rb) === 200);

    // 삭제
    await call('DELETE', `/api/clients/${BIZ}/${b.client}`);
    ok('고객 삭제 → 대화방·프로젝트 고객 방 0 · 신호도 안 간다', await gone(sb, rb) && await out(sb, pc) && await deaf(so, sb, rb, sz) && await http(b, rb) === 403, `HTTP ${await http(b, rb)}`);
    ok('  새로 연결해도 못 들어간다', await gone(await open(b), rb));
    ok('  대조군 — 같은 프로젝트의 다른 고객은 그대로', await has(sz, rb) && await inRoom(sz, pc));

    // 연결 끊기
    const sm = await open(mem);
    const [priv, cust] = [await room('[시험] 끊으면 사적 방', { channel_type: 'internal', project_id: proj.id }, [mem]), await room('[시험] 끊어도 고객 방', { channel_type: 'customer', client_id: z.client, project_id: proj.id }, [mem, z])];
    for (const s of [so, sm]) for (const id of [priv, cust]) s.emit('join:conversation', id);
    sz.emit('join:conversation', cust);
    ok('④ 준비 — 참여 안 한 대표가 프로젝트 방 둘에 들어 있다', await has(so, priv) && await has(so, cust) && await has(sm, priv) && await hears(sm, so, priv));
    for (const id of [priv, cust]) await call('POST', `/api/projects/conversations/${id}/unlink`, undefined, mem);
    const left = (await all(so)).filter((r) => r.startsWith(`conv:${priv}`)); so.got.length = 0; heard(sm, so, priv);
    ok('연결 끊어 사적 방이 됨 → 참여 안 한 대표는 빠진다(직원 방까지) · 신호도 안 간다', left.length === 0 && await gone(so, priv) && !so.got.includes(priv) && await http(owner, priv) === 403, `방 ${left.length} · HTTP ${await http(owner, priv)}`);
    ok('  참여자는 그대로', await has(sm, priv));
    ok('  대조군 — 끊어도 고객 방이면 대표·고객 그대로', await has(so, cust) && await has(sz, cust) && await http(owner, cust) === 200, `HTTP ${await http(owner, cust)}`);
    // 프로젝트 연결이 남은 고객 보관(2026-12-24 D97) — 접근이 함께 끊기고, 연결 줄은 남아 되살리면 돌아온다
    const w = await person('같은 회사 담당자'); await Client.destroy({ where: { id: w.client } });   // 자기 고객 행 없이 z 회사 이름으로만 붙은 사람
    await ProjectClient.create({ project_id: proj.id, client_id: z.client, contact_user_id: w.id, contact_name: '[시험]' }); await cp.joinParticipant(rb, w.id, 'client');
    const x = await person('자기 고객 행이 살아 있는 담당자');   // Fable 차단 2 — 방은 닫히는데 그 방의 업무가 열려 있던 사람
    await ProjectClient.create({ project_id: proj.id, client_id: z.client, contact_user_id: x.id, contact_name: '[시험]' }); await cp.joinParticipant(rb, x.id, 'client');
    const { Task } = require('../models');
    const mkTask = async (extra) => { const t = await Task.create({ business_id: BIZ, title: '[시험] 보관 업무', created_by: owner.id, assignee_id: owner.id, status: 'not_started', vlevel: 'L2', security_level: 'general', ...extra }); tasks.push(t.id); return t.id; };
    const [tRoom, tName] = [await mkTask({ project_id: proj.id, conversation_id: rb }), await mkTask({ project_id: proj.id, request_by_user_id: w.id })];
    const keep = await person('남는 고객'); await link(keep); await cp.joinParticipant(rb, keep.id, 'client');
    const [sw, sk, sx] = [await open(w), await open(keep), await open(x)];
    const sees = async (u, id) => (await req(u, 'GET', `/api/tasks/${id}/detail`)).status === 200;
    const listsTask = async (u, id) => { const r = await req(u, 'GET', `/api/tasks/by-business/${BIZ}`); return r.ok && JSON.stringify(await r.json()).includes(`"id":${id},`); };
    // 업무 제목을 고쳐 누구에게 행이 가는지 — [방에 걸린 업무, 이름 박힌 업무]
    for (const s of [sz, sw, sk, sx]) { s.tasks = []; s.on('task:updated', (m) => { if (m.title) s.tasks.push(Number(m.id)); }); }
    const poke = async (ss) => { for (const s of ss) s.tasks.length = 0; for (const id of [tRoom, tName]) await call('PUT', `/api/tasks/by-business/${BIZ}/${id}`, { title: `[시험] 보관 업무 ${Date.now()}` }); await sleep(1500); return ss.map((s) => [tRoom, tName].filter((id) => s.tasks.includes(id)).length); };
    for (const s of [sw, sk, sx]) { s.emit('join:conversation', rb); s.emit('join:project', proj.id); }
    const proj200 = async (u) => (await req(u, 'GET', `/api/projects/${proj.id}`)).status;
    const nProj = async (u) => { const r = await req(u, 'GET', `/api/projects?business_id=${BIZ}`); return r.ok ? ((await r.json()).data || []).length : 0; };
    ok('④ 준비 — 보관할 고객·같은 회사 담당자·남는 고객이 보고 있다', await has(sz, rb) && await has(sw, rb) && await inRoom(sw, pc) && await has(sk, rb) && await proj200(z) === 200 && await proj200(w) === 200 && await nProj(z) === 1);
    await call('POST', `/api/clients/${BIZ}/${z.client}/archive`, { status: 'archived' });
    const [hz, rz, pz] = [await http(z, rb), await has(sz, rb), await inRoom(sz, pc)];
    ok('프로젝트 연결이 남은 고객 보관 → 대화·프로젝트 HTTP 403 · 목록 0 · 실시간 0', hz === 403 && !rz && !pz && await proj200(z) === 403 && await nProj(z) === 0 && await deaf(so, sz, rb, sk), `글 ${hz} · 대화방 ${rz} · 프로젝트 방 ${pz} · 프로젝트 ${await proj200(z)}`);
    ok('  같은 회사 담당자도 함께 닫힌다', await gone(sw, rb) && await out(sw, pc) && await proj200(w) === 403 && await http(w, rb) === 403);
    const after = await poke([sz, sw, sx, sk]);
    ok('  업무 실시간도 안 간다(보관 고객·담당자 둘) · 대조군 남는 고객은 받는다', after[0] + after[1] + after[2] === 0 && after[3] > 0, after.join('·'));
    ok('  닫힌 방·이름 박힌 업무도 못 연다(상세·목록) · 대조군', !(await sees(x, tRoom)) && !(await listsTask(x, tRoom)) && !(await sees(w, tName)) && !(await sees(z, tRoom)) && await sees(keep, tRoom) && await listsTask(keep, tRoom));
    const zn = await open(z); zn.emit('join:project', proj.id); zn.emit('join:conversation', rb);
    ok('  새로 연결해도 못 들어간다', await gone(zn, rb) && await out(zn, pc));
    ok('  대조군 — 같은 프로젝트의 다른 고객은 그대로 · 연결 줄은 남아 있다', await has(sk, rb) && await inRoom(sk, pc) && await proj200(keep) === 200 && await ProjectClient.count({ where: { project_id: proj.id, client_id: z.client } }) === 3);
    await call('POST', `/api/clients/${BIZ}/${z.client}/archive`, { status: 'active' });
    const back = await poke([sw, sx]);
    ok('  되살림 → 업무도 다시 열린다', back[0] > 0 && back[1] > 0 && await sees(x, tRoom) && await listsTask(x, tRoom) && await sees(w, tName), back.join('·'));
    ok('  되살림 → 둘 다 다시 보인다(대화는 새로고침 없이)', await has(sz, rb) && await has(sw, rb) && await proj200(z) === 200 && await proj200(w) === 200 && await nProj(z) === 1);
  } catch (e) { ok('④ 실행', false, e.message); } finally {
    for (const s of socks) s.close();
    await sleep(500);
    if (tasks.length) await require('../models').Task.destroy({ where: { id: tasks }, force: true });
    for (const id of convs) { await sequelize.query('DELETE FROM messages WHERE conversation_id = ?', { replacements: [id] }); await cp.removeRows({ conversation_id: id }); await Conversation.destroy({ where: { id } }); }
    if (proj) { await ProjectClient.destroy({ where: { project_id: proj.id } }); await ProjectMember.destroy({ where: { project_id: proj.id } }); await proj.destroy(); }
    if (convs.length) await require('../models').Notification.destroy({ where: { entity_type: 'conversation', entity_id: convs } });
    if (clients.length) await Client.destroy({ where: { id: clients } });
    for (const id of users) { try { await User.destroy({ where: { id } }); } catch (e) { ok(`④ 치우기 — 임시 계정 ${id}`, false, e.message); } }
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

  await Promise.all([liveRevoke(), liveClients()]);   // 서로 다른 멤버 계정·방을 쓴다

  console.log(bad ? `\n실패 ${bad}` : '\n전부 통과');
  await sequelize.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
