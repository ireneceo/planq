#!/usr/bin/env node
// 폰 아이콘 숫자 맞추기 검사 (docs/BADGE_SYNC_PUSH_DESIGN.md §8-1~9) — 개발 DB · 시험 계정 · ws 6·7.
//   이 저장소 코드로 시험 서버를 따로 띄우고(포트 3093) 발송기를 가짜로 바꾼다 — 밖으로 나가는 것 0. 만든 행은 끝에 지운다.
//   사용: cd dev-backend && node scripts/checks/badge-sync.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawn } = require('child_process');
const M = require('../../models'); const { sequelize } = require('../../config/database');
const appBadge = require('../../services/appBadge');
const { joinParticipant } = require('../../services/convParticipants');

if (process.env.NODE_ENV === 'production') { console.error('개발 전용'); process.exit(2); }
const PORT = 3093; const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR ? `${process.env.CLAUDE_JOB_DIR}/tmp` : os.tmpdir(), 'badge-')), 'out.jsonl');
let pass = 0; let fail = 0;
const check = (name, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && d !== undefined ? ` — ${JSON.stringify(d)}` : ''}`); if (ok) pass += 1; else fail += 1; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const recs = () => (fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const silents = () => recs().filter((r) => r.ch === 'apns' && r.silent);
const clear = () => fs.writeFileSync(OUT, '');

let child = null;
const ctl = (o) => fs.writeFileSync(`${OUT}.ctl`, JSON.stringify(o));
async function up() {
  clear();
  child = spawn(process.execPath, ['-r', path.join(__dirname, 'badge-sync-preload.js'), 'server.js'], {
    cwd: path.join(__dirname, '../..'), stdio: ['ignore', fs.openSync(`${OUT}.log`, 'a'), fs.openSync(`${OUT}.log`, 'a')],
    env: { ...process.env, pm_id: process.env.pm_id || 'check', PORT: String(PORT), PLANQ_CRON_DISABLED: '1', BADGE_CHECK_OUT: OUT, PUSH_BADGE_SYNC: '1' },
  });
  for (let i = 0; i < 120 && child.exitCode === null; i += 1) { if (await fetch(`${BASE}/api/push/vapid-public-key`).then(() => true, () => false)) return; await sleep(500); }
  throw new Error(`시험 서버가 안 뜸 — ${OUT}.log`);
}
async function down() { if (!child) return; const c = child; child = null; if (c.exitCode !== null) return; await new Promise((r) => { c.once('exit', r); c.kill('SIGINT'); setTimeout(() => c.kill('SIGKILL'), 8000).unref(); }); }

async function api(u, m, p, b, ws = 6) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws), 'X-Workspace-Pinned': '1', ...(u ? { Authorization: `Bearer ${u.tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json().catch(() => null);
  return { s: r.status, d: j && j.data, j };
}
async function login(as) {
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  const code = `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
  const r = await api(null, 'POST', '/api/auth/dev-login', { code });
  if (r.s !== 200) throw new Error(`dev-login ${as} ${r.s}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: Number(r.d.user.id) };
}

(async () => {
  const TOK = crypto.randomBytes(32).toString('hex'); const EP = `apns:${TOK}`;
  const made = { convs: [], notifs: [], tasks: [] };
  const live = () => M.PushSubscription.findAll({ where: { endpoint: EP }, raw: true, order: [['id', 'ASC']] });
  const rowOf = async (uid) => (await live()).find((r) => r.user_id === uid);
  const setLast = (n) => M.PushSubscription.update({ last_badge: n }, { where: { endpoint: EP } });
  const bell = async (uid, ws = 6) => { const n = await M.Notification.create({ user_id: uid, business_id: ws, event_kind: 'task', title: '[카나리] 숫자', link: '/inbox', email_escalated_at: new Date(), messenger_escalated_at: new Date() }); made.notifs.push(n.id); return n.id; };
  const room = async (ws, uids) => { const c = await M.Conversation.create({ business_id: ws, title: '[카나리] 숫자', channel_type: 'internal', status: 'active', cue_enabled: false, auto_extract_enabled: false, last_message_at: new Date() }); made.convs.push(c.id); for (const u of uids) await joinParticipant(c.id, u, 'member'); return c.id; };
  const msg = (cid, uid) => M.Message.create({ conversation_id: cid, sender_id: uid, content: '[카나리]', kind: 'text' });
  let owner; let mem2;
  try {
    await up();
    owner = await login('owner'); mem2 = await login('member2');
    const screen = async (ws) => {   // 화면이 세는 그대로(MainLayout)
      const t = (await api(owner, 'GET', `/api/dashboard/todo?business_id=${ws}`, null, ws)).d; const u = (await api(owner, 'GET', '/api/conversations/me/unread-total-all', null, ws)).d;
      return t.total + Math.max(0, u.total - (u.by_business[ws] || 0));
    };
    const device = async () => (await appBadge.deviceBadge(EP, owner.id)).n;

    console.log('— 3. 기기가 보는 곳 알리기');
    const sub = await api(owner, 'POST', '/api/push/subscribe-native', { kind: 'apns', device_token: TOK, device_name: `check-${TOK.slice(0, 6)}`, view_business_id: 6 });
    check('첫 등록이 보는 곳을 같이 받는다', sub.s === 201 && (await rowOf(owner.id)).view_business_id === 6, sub.j);
    await M.PushSubscription.update({ device_token: null }, { where: { endpoint: EP } });   // 다른 서버(3003)가 이 행으로 애플에 말 걸지 못하게
    const scope = (u, ws, tok = TOK) => api(u, 'PUT', '/api/push/native-scope', { kind: 'apns', device_token: tok, view_business_id: ws });
    await setLast(5);
    let r = await scope(owner, 7);
    check('저장 → 다시 읽기 일치', r.d.updated === 1 && (await rowOf(owner.id)).view_business_id === 7, r.j);
    check('보는 곳이 바뀌면 아는 숫자는 «모름»', (await rowOf(owner.id)).last_badge === null);
    const [[foreign]] = await sequelize.query('SELECT id FROM businesses b WHERE deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM business_members m WHERE m.business_id=b.id AND m.user_id=?) AND NOT EXISTS (SELECT 1 FROM clients c WHERE c.business_id=b.id AND c.user_id=?) LIMIT 1', { replacements: [owner.id, owner.id] });
    r = await scope(owner, foreign.id);
    check('못 들어가는 곳은 NULL', r.d.updated === 1 && (await rowOf(owner.id)).view_business_id === null, r.j);
    await scope(owner, 6);
    r = await scope(mem2, 6);
    check('남의 행은 못 고친다(내 행이 없으면 0)', r.d.updated === 0 && (await rowOf(owner.id)).view_business_id === 6, r.j);
    check('깨진 토큰 400 · 로그인 없음 401', (await scope(owner, 6, 'zz')).s === 400 && (await scope(null, 6)).s === 401);
    await M.PushSubscription.create({ user_id: mem2.id, kind: 'apns', endpoint: EP, device_token: null });
    await scope(mem2, 6);
    check('같은 기기의 다른 계정 행은 비워진다', (await rowOf(owner.id)).view_business_id === null && (await rowOf(mem2.id)).view_business_id === 6);
    require('../../services/accountUnread').invalidate(owner.id);
    const one = (await appBadge.accountBadge(mem2.id, 6)).n; const bellN = await require('../../services/accountUnread').unreadFor(owner.id);
    check('두 계정 기기 = 켜진 계정 + 나머지 종', (await device()) === one + bellN, { device: await device(), one, bellN });
    await M.PushSubscription.destroy({ where: { endpoint: EP, user_id: mem2.id } });

    console.log('— 1·2. 공식 = 화면');
    for (const ws of [6, 7]) { await scope(owner, ws); const a = await device(); const b = await screen(ws); check(`ws ${ws} 를 보는 기기 = 화면 숫자 (${b})`, a === b, { a, b }); }
    const c7 = await room(7, [owner.id]);
    await scope(owner, 6); const b6 = await device(); await scope(owner, 7); const b7 = await device();
    const peer = (await sequelize.query('SELECT user_id FROM business_members WHERE business_id=7 AND removed_at IS NULL AND user_id<>? AND user_id IS NOT NULL LIMIT 1', { replacements: [owner.id] }))[0][0]?.user_id || mem2.id;
    await msg(c7, peer); await msg(c7, peer);
    await scope(owner, 6); const a6 = await device(); await scope(owner, 7); const a7 = await device();
    check('ws 7 에 글 2통 → ws 6 을 보면 +2(글 수) · ws 7 을 보면 +1(방 수)', a6 - b6 === 2 && a7 - b7 === 1, { b6, a6, b7, a7 });
    check('그래도 화면과 같다', a7 === await screen(7) && a6 === await screen(6));

    console.log('— 4. PC 에서 읽으면 한 번 나간다');
    await scope(owner, 6);
    const readBell = async (last) => { const id = await bell(owner.id); await setLast(last); clear(); const s = (await api(owner, 'PATCH', `/api/notifications/${id}/read`)).s; await sleep(2500); return s; };
    await readBell(999);
    const n = await device(); const sent = silents();
    check('종 알림 읽기 → 1번 · 숫자가 맞다', sent.length === 1 && sent[0].badge === n, { sent, n });
    check('본문이 정확히 숫자뿐', JSON.stringify(sent[0]?.req.body) === JSON.stringify({ aps: { badge: n } }), sent[0]?.req);
    const h = sent[0]?.req.headers || {};
    check('머리글 alert · 5 · badge-sync · 하루', h['apns-push-type'] === 'alert' && h['apns-priority'] === '5' && h['apns-collapse-id'] === 'badge-sync' && Math.abs(Number(h['apns-expiration']) - Date.now() / 1000 - 86400) < 30, h);
    const row = await rowOf(owner.id); const last = await M.PushLog.findOne({ where: { subscription_id: row.id }, order: [['id', 'DESC']], raw: true });
    check('기록 badge_sync/sent · 제목 없음 · last_badge', last?.category === 'badge_sync' && last.status === 'sent' && last.payload_title === null && row.last_badge === n, { last, lb: row.last_badge });
    const c6 = await room(6, [owner.id, mem2.id]); await msg(c6, mem2.id); await setLast((await device())); clear();
    await api(owner, 'PUT', `/api/conversations/6/${c6}/read`); await sleep(2500);
    const rd = silents();
    check('채팅 읽기 → 1번 · 1 줄어든 숫자', rd.length === 1 && rd[0].badge === await device(), { rd, now: await device() });

    console.log('— 5. 같거나 커지면 안 보낸다');
    await readBell(await device());
    check('같은 숫자 → 0번', silents().length === 0, silents());
    const now = await device(); await readBell(now - 1);
    check('커지는 경우 → 0번 · 위쪽 값만 기록', silents().length === 0 && (await rowOf(owner.id)).last_badge === now, { s: silents(), lb: (await rowOf(owner.id)).last_badge, now });
    await setLast(null); clear(); { const id = await bell(owner.id); await api(owner, 'PATCH', `/api/notifications/${id}/read`); } await sleep(2500);
    check('모름(NULL) → 1번', silents().length === 1, silents());

    console.log('— 6. 남이 처리해도(회사 방 신호)');
    await setLast(999); clear();
    const t = await api(mem2, 'POST', '/api/tasks', { business_id: 6, title: '[카나리] 숫자' }); if (t.d?.id) made.tasks.push(t.d.id);
    await sleep(3000);
    check('member2 가 업무를 만들면 owner 기기를 다시 센다', t.s < 300 && silents().length === 1, { s: t.s, r: silents() });

    console.log('— 7. 실패·하루 상한');
    fs.writeFileSync(`${OUT}.status`, '400'); await readBell(999);
    check('실패 → 재시도 없이 1번 · 옛 값으로 되돌림', silents().length === 1 && (await rowOf(owner.id)).last_badge === 999, { s: silents(), lb: (await rowOf(owner.id)).last_badge });
    fs.writeFileSync(`${OUT}.status`, '200');
    const sid = (await rowOf(owner.id)).id;
    await M.PushLog.bulkCreate(Array.from({ length: 60 }, () => ({ user_id: owner.id, subscription_id: sid, endpoint_host: 'apns', category: 'badge_sync', status: 'sent' })));
    const skipped = () => M.PushLog.count({ where: { subscription_id: sid, status: 'skipped', error_message: 'rate_limit' } });
    await readBell(999); await readBell(999);
    check('하루 60번 넘으면 0번 · 기록은 한 줄', silents().length === 0 && await skipped() === 1, { s: silents(), k: await skipped() });
    await M.PushLog.destroy({ where: { subscription_id: sid } });

    console.log('— 9. 보통 푸시');
    clear(); await setLast(0);
    const post = await api(mem2, 'POST', `/api/conversations/6/${c6}/messages`, { content: '[카나리] 보통' }); await sleep(4000);
    const norm = recs().filter((x) => x.ch === 'apns' && !x.silent); const want = await device();
    check('보통 푸시의 숫자 = 기기 숫자 · last_badge 기록', post.s < 300 && norm.length === 1 && norm[0].badge === want && norm[0].req.body.aps.alert && (await rowOf(owner.id)).last_badge === want, { s: post.s, norm, want, lb: (await rowOf(owner.id)).last_badge });
    check('보통 푸시 머리글은 그대로(10 · 소리)', norm[0]?.req.headers['apns-priority'] === '10' && norm[0]?.req.body.aps.sound === 'default' && !!norm[0]?.req.body.link, norm[0]?.req);
    const slow = appBadge.deviceBadge; const none = await appBadge.badgesForPush(owner.id, [{ kind: 'apns', endpoint: EP }], 0);
    check('시간 안에 못 세면 숫자를 싣지 않는다', none.size === 0 && !!slow, [...none]);

    console.log('— 7. 60초 상한(간격 10초로 줄여) · 끄는 스위치 · 8. 대조군');
    ctl({ gapMs: 1 }); await readBell(999); const first = silents().length; const k0 = await skipped();
    ctl({ gapMs: 10000 }); await readBell(999); const second = silents().length; const k1 = await skipped();
    for (let i = 0; i < 24 && !silents().length; i += 1) await sleep(500);
    check('첫 번 1 → 바로 또 0(건너뜀 한 줄) → 때가 되면 1', first === 1 && second === 0 && k1 - k0 === 1 && silents().length === 1, { first, second, k: k1 - k0, third: silents().length });
    for (const [name, c] of [['PUSH_BADGE_SYNC=0 → 0번', { PUSH_BADGE_SYNC: '0' }], ['PLANQ_OUTBOUND_DISABLED=1 → 0번', { PLANQ_OUTBOUND_DISABLED: '1' }], ['8. 대조군 — 신호를 안 듣는 서버면 0번(4번이 빨강이 된다)', { hook: 'off' }]]) {
      ctl(c); const s = await readBell(999);
      check(name, s === 200 && silents().length === 0 && (await rowOf(owner.id)).last_badge === 999, silents());
    }
    ctl({}); await readBell(999); check('다시 켜면 1번', silents().length === 1, silents());
  } catch (e) { check(`도중에 멈춤: ${e.message}`, false); } finally {
    await down();
    const ids = (await live()).map((x) => x.id);
    if (ids.length) await M.PushLog.destroy({ where: { subscription_id: ids } });
    await M.PushSubscription.destroy({ where: { endpoint: EP } });
    if (made.notifs.length) await M.Notification.destroy({ where: { id: made.notifs } });
    for (const c of made.convs) { await M.Notification.destroy({ where: { entity_type: 'conversation', entity_id: c } }); await sequelize.query('DELETE FROM messages WHERE conversation_id=?', { replacements: [c] }); await sequelize.query('DELETE FROM conversation_participants WHERE conversation_id=?', { replacements: [c] }); await sequelize.query('DELETE FROM conversations WHERE id=?', { replacements: [c] }); }
    for (const t of made.tasks) { await sequelize.query('DELETE FROM task_status_history WHERE task_id=?', { replacements: [t] }).catch(() => {}); await sequelize.query('DELETE FROM tasks WHERE id=?', { replacements: [t] }); }
    const [[left]] = await sequelize.query("SELECT (SELECT COUNT(*) FROM push_subscriptions WHERE endpoint LIKE ?) a, (SELECT COUNT(*) FROM conversations WHERE title='[카나리] 숫자') b, (SELECT COUNT(*) FROM tasks WHERE title='[카나리] 숫자') c", { replacements: [`%${TOK}%`] });
    check('만든 것 다 지움', left.a + left.b + left.c === 0, left);
    console.log(`\n통과 ${pass} · 실패 ${fail}`); process.exit(fail ? 1 : 0);
  }
})();
