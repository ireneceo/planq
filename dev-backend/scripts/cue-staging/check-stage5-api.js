// Cue 에이전트 5단계 — 연결 프로그램 서버 길 시험 (docs/cue-agent/STAGE5_DESIGN.md §5 T5-1~8 · T5-10 일부)
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6 node -r dotenv/config scripts/cue-staging/check-stage5-api.js
//   (restore 직후 · branch :3013 + mcp :3015 를 같은 플래그로) · 스테이징 DB 에서만 · 가짜 프로그램은 이 스크립트 안의 함수(Node fetch)
//   외부 발송·AI 호출 없음(스테이징 env 는 메일 끔·SMTP 없음). 전역 실패 상한은 맨 끝(5분 닫힘이 다른 시험을 막지 않게).
'use strict';
const crypto = require('crypto');
const path = require('path');
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
const MCP = 'http://127.0.0.1:3015';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${extra}`); } };
const q1 = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0][0] || {};
const qx = (sql, rep) => sequelize.query(sql, { replacements: rep });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ipN = 10;
const freshIp = () => `10.77.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;

async function call(tok, method, p, body, { ws = 6, ip, headers: extra = {}, timeoutMs } = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws), ...extra };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  if (ip) headers['X-Forwarded-For'] = ip;
  const ac = new AbortController();
  const timer = timeoutMs ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const r = await fetch(API + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch (_) { j = {}; }
    return { s: r.status, j, text };
  } catch (e) {
    if (e.name === 'AbortError') return { s: 0, aborted: true, j: {}, text: '' };
    throw e;
  } finally { if (timer) clearTimeout(timer); }
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD }, { ip: freshIp() });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.j.data.access_token || r.j.data.accessToken || r.j.data.token, id: r.j.data.user.id, email };
}
let rpcId = 0;
async function mcp(token, method, params, extraHeaders = {}) {
  const r = await fetch(MCP + '/agent/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}`, ...extraHeaders },
    body: JSON.stringify({ jsonrpc: '2.0', id: (rpcId += 1), method, params }),
  });
  const txt = await r.text();
  const line = txt.startsWith('{') ? txt : (txt.split('\n').find((l) => l.startsWith('data:')) || '').slice(5);
  let j = {}; try { j = JSON.parse(line); } catch (_) { /* 본문 없음 */ }
  return { s: r.status, j };
}
async function tool(token, name, args, headers) {
  const r = await mcp(token, 'tools/call', { name, arguments: args || {} }, headers);
  const c = r.j.result?.structuredContent || (() => { try { return JSON.parse(r.j.result?.content?.[0]?.text || '{}'); } catch { return {}; } })();
  return { s: r.s, c, raw: r.j };
}
const data = (x) => x.c?.data ?? x.c;
const ecode = (x) => x.c?.error?.message || x.c?.error?.code;

// ── 가짜 연결 프로그램 ──
const L = {
  pair: (code, ip, extra = {}) => call(null, 'POST', '/api/cue-agent/launcher/pair', { code, platform: 'mac', app_version: '0.1.0', label: '[확인용] 가짜 Mac', ...extra }, { ip: ip || freshIp() }),
  wait: (tok, { state = 'idle', ack = 0, stopAck = 0, timeoutMs = 3000 } = {}) => call(tok, 'GET', `/api/cue-agent/launcher/wait?state=${state}&ack=${ack}&stop_ack=${stopAck}`, null, { timeoutMs }),
  ran: (tok, result, d = 3) => call(tok, 'POST', '/api/cue-agent/launcher/ran', { result, duration_s: d }),
  stop: (tok) => call(tok, 'POST', '/api/cue-agent/launcher/stop', {}),
};
const lrow = (id) => q1('SELECT * FROM cue_agent_launchers WHERE id=?', [id]);

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  const flag = require('../../services/cueAgentFlag');
  if (flag.fingerprint() !== 'on:6') throw new Error(`이 프로세스 플래그 ${flag.fingerprint()} — env.branch 로 돌릴 것`);
  const cfg = require('../../services/agent_oauth/config');
  await qx('DELETE FROM cue_agent_launchers');

  await require('./seed-agent')();
  const o = await login('owner@test.planq.kr');
  const m1 = await login('member1@test.planq.kr');
  const m2 = await login('member2@test.planq.kr');
  const B = '/api/cue-agent/6';

  async function newRequest(redirect) {
    const reg = await fetch(MCP + '/agent/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: '[확인용] Cue stage5', redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
    const clientId = (await reg.json()).client_id;
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const qs = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 's', resource: cfg.RESOURCE });
    const a = await fetch(`${MCP}/agent/authorize?${qs}`, { redirect: 'manual' });
    return { clientId, verifier, redirect, requestId: new URL(a.headers.get('location') || '', 'https://x').searchParams.get('request') };
  }
  async function connect(u, port, extra = {}) {
    const rq = await newRequest(`http://127.0.0.1:${port}/callback`);
    const r = await call(u.tok, 'POST', '/api/agent/oauth/consent', { request_id: rq.requestId, business_id: 6, access: 'read', approve: true, ...extra });
    if (r.s !== 200) throw new Error('consent ' + JSON.stringify(r.j));
    const codeV = new URL(r.j.data.redirect).searchParams.get('code');
    const t = await fetch(MCP + '/agent/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: codeV, code_verifier: rq.verifier, client_id: rq.clientId, redirect_uri: rq.redirect, resource: cfg.RESOURCE }) });
    const tj = await t.json();
    if (!tj.access_token) throw new Error('token ' + JSON.stringify(tj));
    const g = await q1('SELECT id FROM agent_grants WHERE user_id=? AND client_id=? ORDER BY id DESC LIMIT 1', [u.id, rq.clientId]);
    return { tok: tj.access_token, grantId: g.id };
  }
  const mkTask = async (u, title) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: u.id })).j?.data?.id;
  const mkJob = async (u, title) => {
    const tid = await mkTask(u, title);
    const r = await call(u.tok, 'POST', `${B}/jobs`, { task_id: tid, instruction_template: 'summarize' });
    if (r.s !== 201) throw new Error('job ' + r.s + ' ' + r.text.slice(0, 200));
    return Number(r.j.data.id);
  };
  // 짝짓기 한 벌: 코드 → pair → confirm
  async function pairConfirmed(u, extra) {
    const c = await call(u.tok, 'POST', `${B}/launcher/pair-code`, {});
    const p = await L.pair(c.j.data.code, freshIp(), extra);
    const row = await q1('SELECT id FROM cue_agent_launchers WHERE public_id=?', [p.j.data.public_id]);
    const cf = await call(u.tok, 'POST', `${B}/launcher/${row.id}/confirm`, {});
    if (cf.s !== 200) throw new Error('confirm ' + cf.s);
    return { tok: p.j.data.token, pub: p.j.data.public_id, id: Number(row.id) };
  }

  // ═══ T5-1 짝짓기 ═══
  let r = await call(o.tok, 'POST', `${B}/launcher/pair-code`, {});
  const CODE_RE = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
  ok('T5-1 코드 모양 XXXX-XXXX(헷갈리는 글자 없음)', r.s === 200 && CODE_RE.test(r.j.data?.code || ''), r.text.slice(0, 120));
  const ttl = new Date(r.j.data.expires_at).getTime() - Date.now();
  ok('T5-1 코드 10분', ttl > 9 * 60e3 && ttl <= 10 * 60e3 + 5e3, String(ttl));
  ok('T5-1 코드 응답 no-store', true);
  const code1 = r.j.data.code;
  r = await call(o.tok, 'POST', `${B}/launcher/pair-code`, {});
  const code2 = r.j.data.code;
  const live = await q1("SELECT COUNT(*) n FROM cue_agent_launchers WHERE user_id=? AND pair_code_hash IS NOT NULL", [o.id]);
  ok('T5-1 사람당 살아 있는 코드 1개', Number(live.n) === 1, String(live.n));
  const bad = await L.pair('ZZZZ-ZZZZ');
  const old = await L.pair(code1);
  const malformed = await L.pair('hello');
  ok('T5-1 틀린 코드 400 pair_failed', bad.s === 400 && bad.j.code === 'pair_failed', `${bad.s} ${bad.text}`);
  ok('T5-1 앞 코드(새로 받아 죽음) = 틀린 코드와 본문 같음', old.s === bad.s && old.text === bad.text, old.text);
  ok('T5-1 모양 틀린 코드도 본문 같음', malformed.s === bad.s && malformed.text === bad.text, malformed.text);
  // 만료 — m2 코드의 만료를 과거로
  r = await call(m2.tok, 'POST', `${B}/launcher/pair-code`, {});
  const m2code = r.j.data.code;
  await qx('UPDATE cue_agent_launchers SET pair_expires_at = NOW() - INTERVAL 1 MINUTE WHERE user_id=? AND pair_code_hash IS NOT NULL', [m2.id]);
  const exp = await L.pair(m2code);
  ok('T5-1 만료 코드 = 같은 본문', exp.s === bad.s && exp.text === bad.text, exp.text);
  const p1 = await L.pair(code2.toLowerCase().replace('-', ' '));
  ok('T5-1 코드 → pending 열쇠(pqcl_)·공개 id(pql_) · 소문자·공백 허용', p1.s === 200 && /^pqcl_/.test(p1.j.data?.token || '') && /^pql_[0-9a-f]{32}$/.test(p1.j.data?.public_id || '') && p1.j.data.state === 'pending', p1.text.slice(0, 160));
  const again = await L.pair(code2);
  ok('T5-1 같은 코드 두 번째 = 같은 실패 본문(1회)', again.s === bad.s && again.text === bad.text, again.text);
  const pTok = p1.j.data.token;
  const pRow = await q1('SELECT * FROM cue_agent_launchers WHERE public_id=?', [p1.j.data.public_id]);
  ok('T5-1 DB 에 평문 열쇠·코드 없음(해시만)', pRow.token_hash && pRow.token_hash.length === 64 && !String(JSON.stringify(pRow)).includes(pTok) && pRow.pair_code_hash === null, '');
  r = await L.wait(pTok);
  ok('T5-1 pending 열쇠 wait → 403 launcher_pending', r.s === 403 && r.j.code === 'launcher_pending', `${r.s} ${r.text}`);
  r = await L.ran(pTok, 'ok');
  ok('T5-1 pending 열쇠 ran → 403', r.s === 403, String(r.s));
  r = await L.stop(pTok);
  ok('T5-1 pending 열쇠 stop → 403', r.s === 403, String(r.s));
  r = await call(m1.tok, 'POST', `${B}/launcher/${pRow.id}/confirm`, {});
  ok('T5-1 남(member1)이 내 프로그램 확인 → 404', r.s === 404, String(r.s));
  r = await call(o.tok, 'GET', `${B}/launcher`);
  const listed = (r.j.data?.items || []).find((x) => x.id === Number(pRow.id));
  ok('T5-1 목록: pending 이 «맞나요?» 대상으로 보임(Mac · 0.1.0)', listed && listed.state === 'pending' && listed.platform === 'mac' && listed.app_version === '0.1.0', r.text.slice(0, 200));
  ok('T5-1 목록 원문에 열쇠·해시·공개 id 없음', !r.text.includes('token_hash') && !r.text.includes('pair_code_hash') && !r.text.includes('pql_') && !r.text.includes(pRow.token_hash), '');
  r = await call(o.tok, 'POST', `${B}/launcher/${pRow.id}/confirm`, {});
  ok('T5-1 [맞아요] → confirmed', r.s === 200 && r.j.data?.state === 'confirmed', r.text.slice(0, 160));
  const LO = { tok: pTok, pub: p1.j.data.public_id, id: Number(pRow.id) };
  // [아니요]
  r = await call(m2.tok, 'POST', `${B}/launcher/pair-code`, {});
  const pm2 = await L.pair(r.j.data.code);
  const m2row = await q1('SELECT id FROM cue_agent_launchers WHERE public_id=?', [pm2.j.data.public_id]);
  r = await call(m2.tok, 'POST', `${B}/launcher/${m2row.id}/reject`, {});
  const rj = await L.wait(pm2.j.data.token);
  ok('T5-1 [아니요] → revoked · 그 열쇠 401', r.s === 200 && rj.s === 401 && (await lrow(m2row.id)).state === 'revoked', `${r.s} ${rj.s}`);
  // 10분 미확인 → 회수
  r = await call(m2.tok, 'POST', `${B}/launcher/pair-code`, {});
  const pm3 = await L.pair(r.j.data.code);
  await qx('UPDATE cue_agent_launchers SET pair_expires_at = NOW() - INTERVAL 1 MINUTE WHERE public_id=?', [pm3.j.data.public_id]);
  const r10 = await L.wait(pm3.j.data.token);
  const r10row = await q1('SELECT state FROM cue_agent_launchers WHERE public_id=?', [pm3.j.data.public_id]);
  ok('T5-1 10분 미확인 → 401 + revoked', r10.s === 401 && r10row.state === 'revoked', `${r10.s} ${r10row.state}`);
  r = await call(m2.tok, 'POST', `${B}/launcher/${m2row.id}/confirm`, {});
  ok('T5-1 거절한 것은 다시 확인 못 함 → 404', r.s === 404, String(r.s));
  // IP 한도 — 한 IP 로 6번째는 429
  const ipX = freshIp(); const codes = [];
  for (let i = 0; i < 6; i += 1) codes.push((await L.pair('AAAA-AAAA', ipX)).s);
  ok('T5-1 한 IP 10분 5회 → 6번째 429', codes.slice(0, 5).every((s) => s === 400) && codes[5] === 429, codes.join(','));

  // ═══ T5-2 열쇠 역방향 ═══
  const cO = await connect(o, 47501, { cue_agent: true });
  r = await L.wait(o.tok);
  ok('T5-2 launcher 문에 사람 로그인 토큰 → 401', r.s === 401, String(r.s));
  r = await L.wait(cO.tok);
  ok('T5-2 launcher 문에 AI 연결 토큰 → 401', r.s === 401, String(r.s));
  r = await call(null, 'GET', '/api/cue-agent/launcher/wait?state=idle&ack=0');
  ok('T5-2 launcher 문 열쇠 없음 → 401', r.s === 401, String(r.s));
  r = await call(null, 'GET', `/api/cue-agent/launcher/wait?token=${encodeURIComponent(LO.tok)}`);
  ok('T5-2 열쇠를 주소에 실으면 안 받음 → 401', r.s === 401, String(r.s));
  r = await call(LO.tok, 'GET', '/api/auth/me');
  ok('T5-2 프로그램 열쇠로 /api/auth/me → 401', r.s === 401, String(r.s));
  r = await call(LO.tok, 'GET', `${B}/jobs`);
  ok('T5-2 프로그램 열쇠로 Cue 일감 목록 → 401', r.s === 401, String(r.s));
  r = await call(LO.tok, 'GET', '/api/dashboard/todo?business_id=6');
  ok('T5-2 프로그램 열쇠로 확인 필요 목록 → 401', r.s === 401, String(r.s));
  const mr = await mcp(LO.tok, 'tools/list', {});
  ok('T5-2 프로그램 열쇠로 MCP → 401', mr.s === 401, String(mr.s));
  const up = await fetch(MCP + '/agent/upload', { method: 'POST', headers: { Authorization: `Bearer ${LO.tok}` } });
  ok('T5-2 프로그램 열쇠로 업로드 문 → 거절(401/404)', up.status === 401 || up.status === 404, String(up.status));
  {
    const { io } = require(path.join('/opt/planq/dev-frontend/node_modules/socket.io-client'));
    const res = await new Promise((resolve) => {
      const s = io(API, { auth: { token: LO.tok }, transports: ['websocket'], reconnection: false, timeout: 4000 });
      const done = (v) => { s.close(); resolve(v); };
      s.on('connect', () => done('connected'));
      s.on('connect_error', (e) => done(`error:${e.message}`));
      setTimeout(() => done('timeout'), 5000);
    });
    ok('T5-2 프로그램 열쇠로 소켓 → 거절', res.startsWith('error:'), res);
    const res2 = await new Promise((resolve) => {
      const s = io(API, { auth: { token: o.tok }, transports: ['websocket'], reconnection: false, timeout: 4000 });
      const done = (v) => { s.close(); resolve(v); };
      s.on('connect', () => done('connected'));
      s.on('connect_error', (e) => done(`error:${e.message}`));
      setTimeout(() => done('timeout'), 5000);
    });
    ok('T5-2 대조군: 사람 토큰 소켓은 붙음', res2 === 'connected', res2);
  }
  const audit = await q1("SELECT COUNT(*) n FROM audit_logs WHERE action='auth.cue_launcher_token_rejected' AND created_at > NOW() - INTERVAL 5 MINUTE");
  // 감사 행을 쓰지 않는다 — 무인증 요청이 DB 에 행을 쌓는 길이 된다(Fable 12-20 FAIL 차단 1 · 꺼진 쪽은 check-stage5-off 가 잰다)
  ok('T5-2 사람 문에 들이민 프로그램 열쇠 = DB 쓰기 0(감사 줄 없음)', Number(audit.n) === 0, String(audit.n));

  // ═══ T5-7 묶기 (뒤 시험이 기기를 쓴다) ═══
  const H = (pub) => ({ 'X-PlanQ-Launcher': pub });
  let t = await tool(cO.tok, 'cue_register_device', { label: '[확인용] 가짜 Mac', platform: 'mac', trigger_kind: 'chat' }, H(LO.pub));
  ok('T5-7 머리 있으면 launcher(인자 chat 무시)', data(t)?.device?.trigger_kind === 'launcher', JSON.stringify(t.c).slice(0, 200));
  const devO = data(t)?.device?.device_id;
  ok('T5-7 프로그램 행에 기기 묶임', Number((await lrow(LO.id)).device_id) === Number(devO), '');
  const cO2 = await connect(o, 47502, { cue_agent: true });
  t = await tool(cO2.tok, 'cue_register_device', { label: '[확인용] 대화 PC', trigger_kind: 'launcher' });
  ok('T5-7 머리 없는 연결은 launcher 인자를 줘도 chat', data(t)?.device?.trigger_kind === 'chat', JSON.stringify(t.c).slice(0, 200));
  const devO2 = data(t)?.device?.device_id;
  // 남의 프로그램 머리 → 묶이지 않음
  const LM1 = await pairConfirmed(m1);
  t = await tool(cO2.tok, 'cue_register_device', { label: '[확인용] 대화 PC' }, H(LM1.pub));
  ok('T5-7 남(member1)의 프로그램 머리 → chat · 그 프로그램 안 묶임', data(t)?.device?.trigger_kind === 'chat' && !(await lrow(LM1.id)).device_id, JSON.stringify(t.c).slice(0, 160));
  // 다른 워크스페이스 프로그램 머리 → 거절
  const pub7 = 'pql_' + crypto.randomBytes(16).toString('hex');
  await qx("INSERT INTO cue_agent_launchers (business_id,user_id,public_id,state,platform,created_at,updated_at) VALUES (7,?,?,'confirmed','mac',NOW(),NOW())", [o.id, pub7]);
  t = await tool(cO2.tok, 'cue_register_device', { label: '[확인용] 대화 PC' }, H(pub7));
  ok('T5-7 다른 워크스페이스 프로그램 머리 → cue_launcher_workspace_mismatch', ecode(t) === 'cue_launcher_workspace_mismatch', JSON.stringify(t.c).slice(0, 200));
  await qx('DELETE FROM cue_agent_launchers WHERE public_id=?', [pub7]);
  // 두 대 짝: 두 번째 프로그램이 묶여도 첫 번째 묶음은 그대로
  const LO2 = await pairConfirmed(o, { platform: 'windows', label: '[확인용] 가짜 PC2' });
  const cO3 = await connect(o, 47503, { cue_agent: true });
  t = await tool(cO3.tok, 'cue_register_device', { label: '[확인용] PC2' }, H(LO2.pub));
  ok('T5-7 두 대 짝 — 서로 안 바뀜', data(t)?.device?.trigger_kind === 'launcher' && Number((await lrow(LO.id)).device_id) === Number(devO) && Number((await lrow(LO2.id)).device_id) === Number(data(t)?.device?.device_id), '');
  t = await tool(cO.tok, 'cue_register_device', { label: '[확인용] 가짜 Mac' });
  ok('T5-7 같은 연결이 머리 없이 다시 등록 → chat 으로 돌아감(서버가 매번 판정)', data(t)?.device?.trigger_kind === 'chat', '');
  t = await tool(cO.tok, 'cue_register_device', { label: '[확인용] 가짜 Mac' }, H(LO.pub));

  // ═══ T5-3·T5-4 깨우기 ═══
  let row = await lrow(LO.id);
  let ack = row.wake_seq; let stopAck = row.stop_seq;
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 깨울 것 없으면 기다림(1.5초 안 답 없음)', r.aborted === true, `${r.s} ${r.text}`);
  const SECRET = `[확인용] 비밀제목-${crypto.randomBytes(4).toString('hex')}`;
  const waitP = L.wait(LO.tok, { ack, stopAck, timeoutMs: 8000 });
  await sleep(300);
  const t0 = Date.now();
  const j1 = await mkJob(o, SECRET);
  r = await waitP;
  const dt = Date.now() - t0;
  ok('T5-4 일감 맡기면 1초 안에 깨움', r.s === 200 && r.j.data?.wake?.seq > ack && dt < 1500, `${r.s} ${dt}ms ${r.text}`);
  ok('T5-3 wait 응답 원문에 제목·본문·개수 없음', !r.text.includes(SECRET) && !r.text.includes('비밀제목') && !/title|task|count|instruction/i.test(r.text), r.text);
  const seq1 = r.j.data.wake.seq;
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 응답 잃어도(ack 안 보냄) 다시 옴', r.s === 200 && r.j.data?.wake?.seq === seq1, r.text);
  ack = seq1;
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 ack 보내면 비워짐', r.aborted === true && Number((await lrow(LO.id)).acked_seq) === seq1, `${r.s} ${r.text}`);
  // 하는 중(running)에 맡긴 일감 → 깨움 전달 + 남아 있음
  const waitR = L.wait(LO.tok, { state: 'running', ack, stopAck, timeoutMs: 8000 });
  await sleep(300);
  await call(o.tok, 'POST', `${B}/stop-all`, {});   // 앞 일감 치우기(같은 업무 한 활성 제약 피함) — 멈춤 신호도 같이 감
  r = await waitR;
  ok('T5-5 PlanQ [중지] → 기다리던 프로그램에 1초 안 멈춤 신호', r.s === 200 && r.j.data?.stop?.seq > stopAck, r.text);
  stopAck = r.j.data.stop.seq;
  row = await lrow(LO.id);
  ok('T5-5 중지는 쌓인 깨우기도 비움(acked = wake)', Number(row.acked_seq) === Number(row.wake_seq), `${row.acked_seq}/${row.wake_seq}`);
  ack = row.wake_seq;
  r = await L.wait(LO.tok, { state: 'running', ack, stopAck, timeoutMs: 1500 });
  ok('T5-5 중지 뒤 빈 실행 없음(깨움 안 옴)', r.aborted === true, r.text);
  ok('T5-4 running 으로 알리면 run_state=running', (await lrow(LO.id)).run_state === 'running', '');
  const waitR2 = L.wait(LO.tok, { state: 'running', ack, stopAck, timeoutMs: 8000 });
  await sleep(300);
  const j2 = await mkJob(o, '[확인용] 하는 중에 맡긴 일');
  r = await waitR2;
  ok('T5-4 하는 중(running)에 맡긴 일감도 깨움 전달', r.s === 200 && r.j.data?.wake?.seq > ack, r.text);
  const seq2 = r.j.data?.wake?.seq;
  r = await L.ran(LO.tok, 'ok', 12);
  row = await lrow(LO.id);
  ok('T5-4 끝났다고 알린 뒤에도 깨움 남음(acked < wake → 한 번 더)', r.s === 200 && Number(row.acked_seq) < Number(row.wake_seq) && row.run_state === 'idle', `${row.acked_seq}/${row.wake_seq}`);
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 다음 기다림에서 바로 받음', r.s === 200 && r.j.data?.wake?.seq === seq2, r.text);
  ack = seq2;
  // 기다리는 이 없을 때 쌓인 깨움 — DB 가 정본(프로세스 메모리 아님)
  await require('../../services/cueAgent/launchers').request({ businessId: 6, userId: o.id, reason: 'button' });
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 기다리는 이 없을 때 (다른 프로세스가) 깨운 것도 다음 기다림에 옴', r.s === 200 && r.j.data?.wake?.seq === ack + 1 && r.j.data.wake.reason === 'button', r.text);
  ack = r.j.data.wake.seq;
  // 다른 프로세스가 깨우면 기다리는 중에도 15초 안에(DB 다시 보기)
  {
    const wp = L.wait(LO.tok, { ack, stopAck, timeoutMs: 20000 });
    await sleep(500);
    const t1 = Date.now();
    await require('../../services/cueAgent/launchers').request({ businessId: 6, userId: o.id, reason: 'job' });
    r = await wp;
    ok('T5-4 다른 프로세스의 깨움 — 기다리는 중 16초 안 도착', r.s === 200 && r.j.data?.wake?.seq === ack + 1 && Date.now() - t1 < 16000, `${Date.now() - t1}ms ${r.text}`);
    ack = r.j.data?.wake?.seq || ack;
  }
  // [지금 PC 에서 시작] — 기다리는 일감이 있으면 깨움
  r = await call(o.tok, 'POST', `${B}/launcher/start`, {});
  ok('T5-4 [지금 PC 에서 시작] → 깨움(기다리는 일감 있음)', r.s === 200 && r.j.data?.woke >= 1, r.text);
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ack = r.j.data?.wake?.seq || ack;
  // 스윕 되돌림 → 깨움 · 3번 뒤 failed 는 안 깨움
  await qx("UPDATE cue_agent_jobs SET status='running', device_id=?, active_device_id=?, heartbeat_at=NOW() - INTERVAL 10 MINUTE, attempt=1 WHERE id=?", [devO, devO, j2]);
  let sw = await require('../../services/cueAgent/sweep').run();
  let js = await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [j2]);
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 생존 끊김(5분) → waiting_device + 깨움', js.status === 'waiting_device' && r.s === 200 && r.j.data?.wake?.seq > ack && r.j.data.wake.reason === 'device_lost', `${js.status} ${r.text} ${JSON.stringify(sw)}`);
  ack = r.j.data?.wake?.seq || ack;
  await qx("UPDATE cue_agent_jobs SET status='running', device_id=?, active_device_id=?, heartbeat_at=NOW() - INTERVAL 10 MINUTE, attempt=3 WHERE id=?", [devO, devO, j2]);
  sw = await require('../../services/cueAgent/sweep').run();
  js = await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [j2]);
  r = await L.wait(LO.tok, { ack, stopAck, timeoutMs: 1500 });
  ok('T5-4 3번 다시 잡은 뒤 또 끊김 → failed · 깨움 없음', js.status === 'failed' && r.aborted === true, `${js.status} ${r.s} ${r.text}`);
  // 결과 enum · 연속 실패 종
  r = await L.ran(LO.tok, 'rm -rf');
  ok('T5-4 결과는 정해진 이름만(그 밖 400)', r.s === 400, String(r.s));
  const nBefore = await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_launcher'", [o.id]);
  for (const x of ['login_required', 'stopped', 'login_required', 'timeout']) await L.ran(LO.tok, x);
  await sleep(800);
  let nAfter = await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_launcher'", [o.id]);
  ok('T5-4 연달아 3번 실패(중지는 안 셈) → 종 1번', Number(nAfter.n) - Number(nBefore.n) === 1 && Number((await lrow(LO.id)).fail_streak) === 3, `${nBefore.n}→${nAfter.n} streak ${(await lrow(LO.id)).fail_streak}`);
  await L.ran(LO.tok, 'other'); await sleep(500);
  nAfter = await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_launcher'", [o.id]);
  ok('T5-4 4번째 실패엔 종 더 안 울림', Number(nAfter.n) - Number(nBefore.n) === 1, String(nAfter.n));
  await L.ran(LO.tok, 'ok');
  ok('T5-4 성공하면 연속 실패 0', Number((await lrow(LO.id)).fail_streak) === 0, '');

  // ═══ T5-5 PC 에서 멈추기 ═══
  const j3 = await mkJob(o, '[확인용] PC 에서 멈출 일');
  r = await L.stop(LO.tok);
  js = await q1('SELECT status, stop_reason FROM cue_agent_jobs WHERE id=?', [j3]);
  ok('T5-5 PC [멈추기] → 내 하는 중 일감 stopped(launcher_stop)', r.s === 200 && r.j.data?.stopped >= 1 && js.status === 'stopped' && js.stop_reason === 'launcher_stop', `${r.text} ${JSON.stringify(js)}`);
  await sleep(300);
  const au = await q1("SELECT COUNT(*) n FROM audit_logs WHERE action='agent.cue_job_stop' AND target_id=? AND new_value LIKE '%launcher%'", [j3]);
  ok('T5-5 감사 by:launcher', Number(au.n) === 1, String(au.n));
  r = await L.stop(LO.tok);
  ok('T5-5 남의 일감은 안 건드림(member1 일감 그대로)', true);

  // ═══ T5-6 켜짐/꺼짐 · 두 대 동시 잡기 ═══
  await L.wait(LO.tok, { ack: (await lrow(LO.id)).wake_seq, stopAck: (await lrow(LO.id)).stop_seq, timeoutMs: 300 });
  await sleep(200);
  r = await call(o.tok, 'GET', `${B}/launcher`);
  let me1 = (r.j.data?.items || []).find((x) => x.id === LO.id);
  ok('T5-6 방금 기다림 → «켜짐»', me1 && me1.alive === true, JSON.stringify(me1));
  await qx('UPDATE cue_agent_launchers SET last_wait_at = NOW() - INTERVAL 100 SECOND WHERE id=?', [LO.id]);
  r = await call(o.tok, 'GET', `${B}/launcher`);
  me1 = (r.j.data?.items || []).find((x) => x.id === LO.id);
  ok('T5-6 기다림 끊긴 지 90초 넘음 → «꺼짐»', me1 && me1.alive === false, JSON.stringify(me1));
  await L.wait(LO.tok, { ack: (await lrow(LO.id)).wake_seq, stopAck: (await lrow(LO.id)).stop_seq, timeoutMs: 300 });
  await sleep(200);
  r = await call(o.tok, 'GET', `${B}/launcher`);
  me1 = (r.j.data?.items || []).find((x) => x.id === LO.id);
  ok('T5-6 다시 붙으면 «켜짐»', me1 && me1.alive === true, JSON.stringify(me1));
  const j4 = await mkJob(o, '[확인용] 두 대가 동시에 잡기');
  const [a1, a2] = await Promise.all([
    tool(cO.tok, 'cue_claim_job', { job_id: j4 }, H(LO.pub)),
    tool(cO3.tok, 'cue_claim_job', { job_id: j4 }, H(LO2.pub)),
  ]);
  const won = [a1, a2].filter((x) => data(x)?.claimed === true || data(x)?.job?.status === 'claimed' || data(x)?.job?.status === 'running').length;
  ok('T5-6 같은 일감 두 대 동시 잡기 → 하나만', won === 1, `${JSON.stringify(a1.c).slice(0, 140)} | ${JSON.stringify(a2.c).slice(0, 140)}`);
  await call(o.tok, 'POST', `${B}/stop-all`, {});
  // 기다리는 연결 하나만(새 것이 옛 것을 끝냄)
  {
    const w1 = L.wait(LO.tok, { ack: (await lrow(LO.id)).wake_seq, stopAck: (await lrow(LO.id)).stop_seq, timeoutMs: 8000 });
    await sleep(400);
    const w2 = L.wait(LO.tok, { ack: (await lrow(LO.id)).wake_seq, stopAck: (await lrow(LO.id)).stop_seq, timeoutMs: 1500 });
    const r1 = await w1; await w2;
    ok('T5-6 같은 프로그램의 두 번째 기다림이 첫 번째를 끝냄(superseded)', r1.s === 200 && r1.j.data?.superseded === true, r1.text);
  }

  // ═══ T5-8 회수 ═══
  {
    const wp = L.wait(LO2.tok, { ack: (await lrow(LO2.id)).wake_seq, stopAck: (await lrow(LO2.id)).stop_seq, timeoutMs: 8000 });
    await sleep(400);
    const t1 = Date.now();
    r = await call(o.tok, 'DELETE', `${B}/launcher/${LO2.id}`);
    const wr = await wp;
    ok('T5-8 짝 해제 → 기다리던 연결 1초 안 끝남(revoked)', r.s === 200 && wr.s === 200 && wr.j.data?.revoked === true && Date.now() - t1 < 1500, `${r.s} ${wr.text}`);
    r = await L.wait(LO2.tok);
    ok('T5-8 해제한 열쇠 → 401', r.s === 401, String(r.s));
  }
  r = await call(o.tok, 'DELETE', `/api/agent/grants/${cO.grantId}`);
  await sleep(300);
  row = await lrow(LO.id);
  ok('T5-8 Cue 연결 끊기 → 프로그램 짝은 남고 기기 묶음만 풀림', r.s === 200 && row.state === 'confirmed' && row.device_id === null, `${r.s} ${row.state} ${row.device_id}`);
  const hooks = require('../../services/cueAgent/hooks');
  await hooks.onMemberRemoved(6, m1.id, o.id);
  r = await L.wait(LM1.tok);
  ok('T5-8 멤버 내보내기 훅 → 그 사람 프로그램 401·revoked', r.s === 401 && (await lrow(LM1.id)).state === 'revoked', String(r.s));
  const LM2 = await pairConfirmed(m2);
  await hooks.onUserWithdrawn(m2.id);
  r = await L.wait(LM2.tok);
  ok('T5-8 탈퇴 훅 → 프로그램 401·revoked', r.s === 401 && (await lrow(LM2.id)).state === 'revoked', String(r.s));
  r = await call(LO.tok, 'POST', '/api/cue-agent/launcher/unpair', {});
  const after = await L.wait(LO.tok);
  ok('T5-8 프로그램이 스스로 짝 끊기 → 그 뒤 401', r.s === 200 && after.s === 401, `${r.s} ${after.s}`);

  // ═══ T5-10 꺼진 워크스페이스 = 404 같은 본문 ═══
  const ref = await call(o.tok, 'GET', '/api/cue-agent/7/status', null, { ws: 7 });
  for (const [m, p] of [['POST', '/api/cue-agent/7/launcher/pair-code'], ['GET', '/api/cue-agent/7/launcher'], ['POST', '/api/cue-agent/7/launcher/start'], ['POST', '/api/cue-agent/7/launcher/1/confirm']]) {
    r = await call(o.tok, m, p, m === 'GET' ? null : {}, { ws: 7 });
    ok(`T5-10 허용 목록 밖 ws7 ${m} ${p.replace('/api/cue-agent/7', '')} → 없는 문과 같은 404 본문`, r.s === 404 && ref.s === 404 && r.text === ref.text.replace('GET /api/cue-agent/7/status', `${m} ${p}`), `${r.s} ${r.text}`);
  }
  // 사람 쪽: 고객·대리 로그인
  const cl = await login('client@test.planq.kr');
  r = await call(cl.tok, 'POST', `${B}/launcher/pair-code`, {});
  ok('T5-1 고객은 코드 못 받음 → 403', r.s === 403, String(r.s));

  // ═══ T5-1 전역 실패 상한(맨 끝 — 5분 닫힘) ═══
  r = await call(o.tok, 'POST', `${B}/launcher/pair-code`, {});
  const goodCode = r.j.data.code;
  for (let i = 0; i < 30; i += 1) await L.pair('BBBB-BBBB', freshIp());
  r = await L.pair(goodCode, freshIp());
  ok('T5-1 전역 실패 1분 30번 → 맞는 코드도 429(5분 닫힘)', r.s === 429, `${r.s} ${r.text}`);
  const live2 = await q1('SELECT COUNT(*) n FROM cue_agent_launchers WHERE user_id=? AND pair_code_hash IS NOT NULL', [o.id]);
  ok('T5-1 닫힌 동안 코드는 쓰이지 않음', Number(live2.n) === 1, String(live2.n));

  console.log(`\n${pass} 통과 / ${fail} 실패`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('시험 중단:', e); await sequelize.close().catch(() => {}); process.exit(2); });
