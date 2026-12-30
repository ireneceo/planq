#!/usr/bin/env node
// «답을 기다리는 문의» 회귀 검사 (2026-12-30 · services/convWaiting · docs/QTALK_CARE_DESIGN.md)
//   Irene: «답변도 했는데 … 안 없어져 · 왜 긴급이지?» — 답하면 확인 필요·«답할 문의» 에서 빠지고, 긴급도는 기다리기 시작한 때로 센다.
//   실제 HTTP(3003) + 소켓 + dev DB. ws 6 에 고객 방 하나를 만들고 끝에 지운다. Cue 는 이 방에서 끈다.
//   사용: node scripts/checks/care-waiting.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { io: connect } = require('../../../dev-frontend/node_modules/socket.io-client');
const M = require('../../models');
const { sequelize } = require('../../config/database');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
let pass = 0; let fail = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`);
  if (ok) pass += 1; else fail += 1;
}
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
function devCode(as) {
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest())}`;
}
async function api(u, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(u ? { Authorization: `Bearer ${u.tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return { tok: j.data.access_token || j.data.accessToken || j.data.token, id: Number(j.data.user.id) };
}

(async () => {
  const owner = await login('owner'); const mem = await login('member'); const cli = await login('client');
  const conv = await M.Conversation.create({ business_id: WS, title: '[카나리] 답 기다림', channel_type: 'customer', status: 'active', cue_enabled: false, auto_extract_enabled: false, last_message_at: new Date() });
  const cid = conv.id; const socks = []; let goneRow = null;
  const { joinParticipant } = require('../../services/convParticipants');
  await joinParticipant(cid, owner.id, 'member'); await joinParticipant(cid, mem.id, 'member'); await joinParticipant(cid, cli.id, 'client');

  const say = async (u, content, extra = {}) => {
    const [s, j] = await api(u, 'POST', `/api/conversations/${WS}/${cid}/messages`, { content, ...extra });
    if (s >= 300) throw new Error(`글쓰기 ${s} ${JSON.stringify(j)}`);
    return j.data.id;
  };
  // 담당자가 다 읽은 상태로 만들고(안읽음 항목과 섞이지 않게) 확인 필요의 그 방 줄을 본다
  const todo = async () => {
    await api(mem, 'PUT', `/api/conversations/${WS}/${cid}/read`);
    await sequelize.query('UPDATE conversation_participants SET last_read_at = NOW() + INTERVAL 5 SECOND WHERE conversation_id = ? AND user_id = ?', { replacements: [cid, mem.id] });
    const [, j] = await api(mem, 'GET', `/api/dashboard/todo?business_id=${WS}`);
    const hit = j.data.items.filter((x) => x.id === `chat-${cid}`);
    return { it: hit[0] || null, n: hit.length, talkCount: j.data.talkCount, total: j.data.total };
  };
  const care = async (u = mem) => { const [, j] = await api(u, 'GET', `/api/conversations/${WS}`); return j.data.find((c) => c.id === cid); };
  // 확인 필요와 왼쪽 «답할 문의» 가 같은 답을 내는지 늘 같이 본다
  const expect = async (name, want) => {
    const t = await todo(); const c = await care();
    const left = !!(c && c.care && c.care.state === 'open' && c.care.waiting_since);
    check(name, (t.it?.verb === 'chat_open_inquiry') === want && left === want && t.n <= 1, { 확인필요: t.it, 왼쪽: left });
    return t.it;
  };
  const wipe = async () => { await sequelize.query('DELETE FROM messages WHERE conversation_id = ?', { replacements: [cid] }); };
  const setState = async (state, by, at = 'NOW()') => {
    await sequelize.query('DELETE FROM conversation_care WHERE conversation_id = ?', { replacements: [cid] });
    await sequelize.query(`INSERT INTO conversation_care (conversation_id,business_id,state,state_changed_at,state_changed_by,assignee_user_id,created_at,updated_at) VALUES (?,?,?,${at},?,?,NOW(),NOW())`, { replacements: [cid, WS, state, by, mem.id] });
  };
  const put = (sender, extra = {}) => M.Message.create({ conversation_id: cid, sender_id: sender, content: '[카나리] 글', kind: 'text', is_ai: false, is_internal: false, ...extra });
  const age = (id, h) => sequelize.query('UPDATE messages SET created_at = NOW() - INTERVAL ? HOUR WHERE id = ?', { replacements: [h, id] });
  const ai = (await M.Business.findByPk(WS)).cue_user_id || 19;

  try {
    // 신고 그대로 — 문의는 오래전에 열렸고 고객 글이 있다 → 담당이 답한다
    await setState('open', null, 'NOW() - INTERVAL 35 DAY');
    const q1 = await say(cli, '[카나리] 문의');
    let it = await expect('P1 고객 글 → 읽었어도 뜬다', true);
    check('긴급 아님 — 35일 전에 열렸어도 방금 온 글', it && it.priority !== 'urgent', it);
    await age(q1, 2); await say(cli, '[카나리] 하나 더');
    it = await expect('P1b 이어 써도 뜬다', true);
    check('날짜 = 기다리기 시작한 첫 글(2시간 전)', it && Math.abs(Date.now() - new Date(it.createdAt) - 2 * 3600e3) < 120e3, it);
    await age(q1, 25); it = (await todo()).it;
    check('P2 25시간 기다리면 긴급', it && it.priority === 'urgent', it);
    await say(mem, '[카나리] 메모', { is_internal: true });
    await expect('P3 내부 메모만으로는 안 빠진다', true);
    const cueAuto = await put(ai, { is_ai: true, ai_mode_used: 'auto' });
    await expect('P3 Cue 자동 답만으로는 안 빠진다', true);
    const draft = await put(ai, { is_ai: true, ai_mode_used: 'draft' });
    await expect('P3 승인 전 초안으로는 안 빠진다', true);

    // 소켓 — 직원 창은 새로고침 없이 바뀌고 고객 창에는 아무것도 안 간다
    const got = { mem: [], cli: [] };
    for (const [k, u] of [['mem', mem], ['cli', cli]]) {
      const s = connect(BASE, { auth: { token: u.tok }, transports: ['websocket'] }); socks.push(s);
      await new Promise((r, j) => { s.on('connect', r); s.on('connect_error', j); setTimeout(() => j(new Error('소켓 연결 안 됨')), 5000); });
      s.emit('join:conversation', cid);
      s.on('conversation:care', (d) => { if (d.conversation_id === cid) got[k].push(d.care); });
    }
    const last = () => got.mem[got.mem.length - 1];
    let [s] = await api(owner, 'POST', `/api/projects/messages/${draft.id}/approve-draft`, {});
    await sleep(700);
    check('N3 초안 승인 → 소켓으로 «기다림 끝»', s === 200 && last() && last().waiting_since === null, { s, last: last() });
    await expect('N3 초안 승인 → 빠진다', false);

    await sleep(1100); await say(cli, '[카나리] 또 질문'); await sleep(700);
    check('고객 글 → 소켓으로 «기다림»', !!(last() && last().waiting_since), last());
    await expect('다시 물으면 다시 뜬다', true);
    const a1 = await say(owner, '[카나리] 담당 아닌 직원의 답'); await sleep(700);
    check('직원 답 → 소켓으로 «기다림 끝»', last() && last().waiting_since === null, last());
    await expect('N1·N2 직원이 답하면(담당이 아니어도) 빠진다', false);
    check('응대 상태는 그대로 «응대 중»', (await care()).care.state === 'open');
    await put(owner.id, { kind: 'system', is_internal: true });
    await expect('N5 안내줄은 문의가 아니다', false);
    [s] = await api(owner, 'DELETE', `/api/conversations/${WS}/${cid}/messages/${a1}`); await sleep(500);
    check('답을 지우면 소켓으로 «기다림»', s === 200 && !!(last() && last().waiting_since), { s, last: last() });
    await expect('P4 답을 지우면 다시 뜬다', true);
    check('N8 고객 창에는 응대 소식 0 · 목록에 care 없음(직원 창은 받음)', got.cli.length === 0 && got.mem.length > 0 && !('care' in ((await care(cli)) || {})) && !!(await care(cli)), got.cli);
    const t8 = (await api(cli, 'GET', `/api/dashboard/todo?business_id=${WS}`))[1].data.items.filter((x) => x.verb === 'chat_open_inquiry');
    check('N8 고객의 확인 필요에는 없다', t8.length === 0, t8);

    // 기다리던 고객 글을 지움
    await wipe(); await put(mem.id); const q4 = await say(cli, '[카나리] 잘못 보냄');
    await expect('N4 대조 — 고객 글이 있으면 뜬다', true);
    await api(cli, 'DELETE', `/api/conversations/${WS}/${cid}/messages/${q4}`);
    await expect('N4 그 글을 지우면 빠진다', false);

    // «감사합니다» → 해결 → 새 글
    await wipe(); await setState('open', null, 'NOW() - INTERVAL 5 DAY');
    const thx = await say(cli, '[카나리] 감사합니다'); await age(thx, 72);
    await expect('N6 대조 — 해결 전에는 뜬다', true);
    await api(mem, 'PUT', `/api/conversations/${WS}/${cid}/care`, { state: 'resolved' });
    await expect('N6 해결하면 빠진다', false);
    await say(cli, '[카나리] 새 질문');
    it = await expect('N6 새 글 → 다시 뜬다', true);
    check('N6 옛 «감사합니다» 가 아니라 새 글로 센다(긴급 아님)', it && it.priority !== 'urgent' && Date.now() - new Date(it.createdAt) < 120e3, it);

    // 손으로 연 방
    await api(mem, 'PUT', `/api/conversations/${WS}/${cid}/care`, { state: 'hold' });
    const [, r] = await api(mem, 'PUT', `/api/conversations/${WS}/${cid}/care`, { state: 'open' });
    check('P6 상태 저장 응답에 기다림 시각', !!(r.data && r.data.waiting_since), r);
    await expect('P6 답 안 한 채 손으로 열면 뜬다', true);
    await wipe(); await put(mem.id);
    await expect('마지막 글이 직원이면 손으로 열어도 안 뜬다', false);

    // 게스트 · 나간 멤버
    const guest = await M.User.findOne({ where: { is_guest: true }, attributes: ['id'] });
    await put(guest.id); await expect('P5 게스트 글 → 뜬다', true);
    //   계정이 남은 나간 멤버가 이 워크스페이스에 없을 수 있어, 무관한 시험 계정에 «나간» 멤버 행을 잠깐 붙인다(끝에 그 행만 지운다)
    const [[gone]] = await sequelize.query("SELECT u.id FROM users u WHERE u.email LIKE '%@test.planq.kr' AND u.is_guest = 0 AND NOT EXISTS (SELECT 1 FROM business_members b WHERE b.user_id = u.id AND b.business_id = ?) AND NOT EXISTS (SELECT 1 FROM clients c WHERE c.user_id = u.id) LIMIT 1", { replacements: [WS] });
    [goneRow] = await sequelize.query("INSERT INTO business_members (business_id, user_id, role, removed_at, created_at, updated_at) VALUES (?, ?, 'member', NOW(), NOW(), NOW())", { replacements: [WS, gone.id] });
    await put(gone.id); await expect('N7 나간 멤버의 옛 답도 답이다', false);

    // 미배정
    await say(cli, '[카나리] 미배정'); await sequelize.query('UPDATE conversation_care SET assignee_user_id = NULL WHERE conversation_id = ?', { replacements: [cid] });
    const t = await todo(); const c = await care();
    check('N8 미배정은 확인 필요에 없고 왼쪽엔 있다', !t.it && !!c.care.waiting_since && c.care.assignee_user_id === null, { t: t.it, c: c.care });
    void cueAuto;
  } catch (e) { check('실행', false, String(e.stack || e)); } finally {
    socks.forEach((x) => x.close());
    await sleep(500);
    await wipe();
    if (goneRow) await sequelize.query('DELETE FROM business_members WHERE id = ?', { replacements: [goneRow] });
    for (const tb of ['conversation_care', 'conversation_participants']) await sequelize.query(`DELETE FROM ${tb} WHERE conversation_id = ?`, { replacements: [cid] });
    await sequelize.query("DELETE FROM notifications WHERE entity_type = 'conversation' AND entity_id = ?", { replacements: [cid] }).catch(() => {});
    await sequelize.query('DELETE FROM conversations WHERE id = ?', { replacements: [cid] });
  }
  console.log(`\n${pass} PASS · ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
