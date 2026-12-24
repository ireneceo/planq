// 대화방 실시간 방(`conv:<id>`·`conv:<id>:staff`) 입장 — 모아서 한 번에 판정한다 (2026-12-23).
//
// 왜: 화면은 열릴 때(그리고 다시 붙을 때마다) 목록의 대화방 전부에 `join:conversation` 을 하나씩 보낸다
//   (NotificationToaster). 옛 코드는 방마다 권한 범위를 처음부터 다시 읽어 — 대화방 약 200개면 조회 약 1,400번이
//   한꺼번에 나가 DB 연결 20개가 1초 가까이 꽉 찼고(대기 186~198), 그동안 그 뒤에 온 모든 화면 요청이 섰다.
//   «메일 답장 초안 링크가 늦게 뜬다» 가 두 번 고쳐도 되돌아온 까닭이 이것이었다.
//
// 지키는 것
//   · 판정은 **그대로** access_scope.canAccessConversation — 여기 따로 술어를 만들지 않는다. 같은 워크스페이스의
//     범위(getUserScope)를 한 묶음 안에서만 나눠 쓸 뿐이다(묶음을 넘겨 기억하지 않는다).
//   · 직원 방은 «현직 멤버십 행이 있는가» 로만 — scope 의 owner_id 폴백을 쓰면 청중이 달라진다.
//   · 동시 조회 수는 소켓마다가 아니라 **프로세스 전체**로 묶는다(재시작 직후엔 전원이 한꺼번에 다시 붙는다).
//   · 판정하는 사이 나감(leave)·끊김·권한 회수(socketRevoke 의 회수 번호)가 끼면 들이지 않거나 다시 판정한다.
//   ※ 회수 번호·동시 제한은 프로세스 메모리다 — 백엔드 1개(ecosystem instances 1) 전제.
// cronalive-exempt: 정기 작업이 아니라 소켓 입장 판정 — 지운 워크스페이스는 getUserScope 가 빈 권한으로 막는다(전과 같음)
// platformroom-exempt: 세거나 목록을 만드는 곳이 아니라 «이 사람이 이 방에 들어가도 되나» — 안내방은 canAccessConversation 이 주인만 통과시킨다
'use strict';

const WINDOW_MS = 15;        // 첫 요청부터 이만큼 모은다(올 때마다 미루지 않는다)
const MAX_PARALLEL = 4;      // 프로세스 전체 동시 조회
const MAX_WANTED = 5000;     // 소켓 하나가 들 수 있는 방
const IN_CHUNK = 500;
const MAX_ATTEMPTS = 4;      // 회수와 겹쳐 다시 판정하는 상한(처음 1 + 다시 3)

let active = 0;
const waiters = [];
async function limited(fn) {
  if (active >= MAX_PARALLEL) await new Promise((r) => waiters.push(r));   // 자리를 넘겨받는다(active 그대로)
  else active += 1;
  try { return await fn(); } finally {
    const next = waiters.shift();
    if (next) next(); else active -= 1;
  }
}

/** 이 사람이 들어갈 수 있는 방 — { join:Set, staff:Set }. 소켓을 모르는 순수 판정(시험이 옛 길과 견준다). */
async function decide(userId, conversationIds) {
  const join = new Set();
  const staff = new Set();
  const ids = [...new Set(conversationIds)];
  if (!userId || !ids.length) return { join, staff };
  const { Conversation, BusinessMember } = require('../models');
  const { getUserScope, canAccessConversation } = require('../middleware/access_scope');
  const convs = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    // 칸 5개 — 하나라도 빠지면 판정 함수가 방마다 다시 읽는다
    convs.push(...await limited(() => Conversation.findAll({
      where: { id: chunk }, attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'],
    })));
  }
  const byBiz = new Map();
  for (const c of convs) {
    if (!byBiz.has(c.business_id)) byBiz.set(c.business_id, []);
    byBiz.get(c.business_id).push(c);
  }
  await Promise.all([...byBiz].map(async ([bizId, list]) => {
    const scope = await limited(() => getUserScope(userId, bizId));
    const bm = bizId ? await limited(() => BusinessMember.findOne({
      where: { business_id: bizId, user_id: userId, removed_at: null }, attributes: ['id'],
    })) : null;
    await Promise.all(list.map(async (c) => {
      if (!(await limited(() => canAccessConversation(userId, c, scope)))) return;
      join.add(Number(c.id));
      if (bm) staff.add(Number(c.id));
    }));
  }));
  return { join, staff };
}

const states = new WeakMap();   // socket → { want, pending, timer, running }
function stateOf(socket) {
  let st = states.get(socket);
  if (!st) { st = { want: new Set(), pending: new Set(), timer: null, running: false }; states.set(socket, st); }
  return st;
}

/** 입장 요청 — id 는 호출자가 정수로 못 박은 값(server.js roomId). */
function requestJoin(socket, conversationId, deps) {
  if (!socket.userId) return;
  const st = stateOf(socket);
  if (!st.want.has(conversationId) && st.want.size >= MAX_WANTED) {
    if (!st.warned) { st.warned = true; console.warn('[socket] join:conversation 상한', socket.userId, MAX_WANTED); }
    return;
  }
  st.want.add(conversationId);
  st.pending.add(conversationId);
  schedule(socket, st, deps);
}

/** 나감 — 판정 중이던 입장도 취소한다. 실제 방에서 빼는 것은 호출자. */
function cancelJoin(socket, conversationId) {
  const st = states.get(socket);
  if (!st) return;
  st.want.delete(conversationId);
  st.pending.delete(conversationId);
}

/**
 * 다시 초대됐거나 역할이 오른 사람 — 화면은 방 신청을 «처음 볼 때 한 번» 만 보내므로, 회수된 방은 새로고침 전까지 다시 신청하지 않는다.
 *   신청해 둔 방(want)만 다시 **판정**한다(권한을 주지 않는다 — 못 보면 그대로 못 들어간다). 부르는 쪽은 결과를 기다리지 않아도 된다.
 */
async function rejoinWanted(io, userId, conversationId = null) {
  if (!io || !userId) return;
  try {
    for (const s of await io.in(`user:${userId}`).fetchSockets()) {
      const st = states.get(s);
      if (!st) continue;
      const ids = conversationId ? [Number(conversationId)] : [...st.want];
      for (const id of ids) if (st.want.has(id) && !s.rooms.has(`conv:${id}`)) requestJoin(s, id);
    }
  } catch (e) { console.warn('[socket] rejoinWanted', e.message); }
}

function schedule(socket, st, deps) {
  if (st.timer || st.running) return;
  st.timer = setTimeout(() => { st.timer = null; void flush(socket, st, deps); }, WINDOW_MS);
}

async function flush(socket, st, deps = {}) {
  const judge = deps.decide || decide;
  const revokeSeq = deps.revokeSeq || require('./socketRevoke').revokeSeq;
  st.running = true;
  const batch = [...st.pending];
  st.pending.clear();
  try {
    for (let attempt = 1; ; attempt += 1) {
      if (!socket.connected) return;
      const ids = batch.filter((id) => st.want.has(id));
      if (!ids.length) return;
      const seq = revokeSeq();
      const { join, staff } = await judge(socket.userId, ids);
      // ↓ 여기부터 입장까지 기다림(await)이 없다 — 확인과 입장 사이에 회수·나감이 낄 수 없다
      if (seq !== revokeSeq()) {
        if (attempt >= MAX_ATTEMPTS) { console.warn('[socket] join:conversation 회수와 계속 겹쳐 입장 안 함', socket.userId, ids.length); return; }
        continue;
      }
      if (!socket.connected) return;
      for (const id of ids) {
        if (!join.has(id) || !st.want.has(id)) continue;
        socket.join(`conv:${id}`);
        if (staff.has(id)) socket.join(`conv:${id}:staff`);
      }
      return;
    }
  } catch (e) {
    console.warn('[socket] join:conversation check failed', e.message);
  } finally {
    st.running = false;
    if (st.pending.size) schedule(socket, st, deps);
  }
}

module.exports = { requestJoin, cancelJoin, rejoinWanted, decide };
