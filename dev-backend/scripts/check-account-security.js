#!/usr/bin/env node
// 계정 보안 1단계 검사 — 실제 HTTP·소켓·음성 노트 서버로 본다 (docs/ACCOUNT_SECURITY_DESIGN.md 6절)
//   node scripts/check-account-security.js            별도 포트에 스위치를 켠 서버를 잠깐 띄우고 잰다(개발 서버·다른 방에 영향 0)
//   ★ 한 번에 한 벌만 — 여러 벌을 같이 띄우면 DB 연결 수를 넘어 헛빨강이 난다.
//   시험 계정은 워크스페이스 6 에 만들고 끝나면 지운다. 개발 DB 에서만 돈다. AI 호출 0 · 메일 발송 0(개발은 발송이 꺼져 있다).
'use strict';
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const PORT = Number(process.env.AS_PORT || 3098);
const B = `http://127.0.0.1:${PORT}`;
const QN = 'http://127.0.0.1:8000';
const WS = 6;
const PW = `Chk!${crypto.randomBytes(6).toString('hex')}`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
let pass = 0; const fails = [];
const ok = (name, cond, got) => { if (cond) { pass += 1; console.log('  ✅', name); } else { fails.push(name); console.log('  ❌', name, got === undefined ? '' : JSON.stringify(got).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

class Dev {   // 브라우저 하나 — 쿠키 통 + 접속 토큰
  constructor() { this.jar = {}; this.token = null; }
  async call(method, path, body, { auth = true, base = B } = {}) {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'User-Agent': UA,
      ...(base === B ? { Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      ...(auth && this.token ? { Authorization: `Bearer ${this.token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (base === B) for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i); const v = kv.slice(i + 1); if (!v || /Expires=Thu, 01 Jan 1970/.test(c)) delete this.jar[k]; else this.jar[k] = v; }
    let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ }
    return { s: r.status, j, raw: JSON.stringify(j || '') };
  }
  async login(email, pw = PW) { const r = await this.call('POST', '/api/auth/login', { email, password: pw }, { auth: false }); if (r.j && r.j.data) this.token = r.j.data.token; return r; }
  async refresh() { const r = await this.call('POST', '/api/auth/refresh', {}, { auth: false }); if (r.s === 200) this.token = r.j.data.token; return r; }
  async stepUp(pw = PW) { return this.call('POST', '/api/auth/step-up', { method: 'password', password: pw }); }
  did() { return jwt.decode(this.token).did; }
}

async function main() {
  const M = require('../models');
  const { sequelize } = require('../config/database');
  // server.js 는 PM2 밖 실행을 거절한다 — cue-staging.sh 와 같이 이름을 붙여 PM2 로 잠깐 띄우고 끝나면 지운다(pm2 save 안 함)
  const NAME = `planq-check-accsec-${PORT}`; const LOG = `${process.env.CLAUDE_JOB_DIR || require('os').tmpdir()}/check-accsec-${PORT}.log`;
  require('fs').rmSync(LOG, { force: true });
  const pm2 = (args) => execFileSync('pm2', args, { cwd: `${__dirname}/..`, stdio: 'pipe', env: { ...process.env, PORT: String(PORT), BIND_HOST: '127.0.0.1', PLANQ_CRON_DISABLED: '1', ACCOUNT_SECURITY_STAGE: process.env.AS_STAGE || '1', ACCOUNT_SECURITY_WORKSPACE_IDS: String(WS), JWT_EXPIRES_IN: '15m' } });
  pm2(['start', 'server.js', '--name', NAME, '--no-autorestart', '--output', LOG, '--error', LOG]);
  const readLog = () => { try { return require('fs').readFileSync(LOG, 'utf8'); } catch { return ''; } };
  const made = [];
  const mk = async (tag, { member = true, oauth = false } = {}) => {
    const email = `sec-check-${tag}-${Date.now()}@test.planq.kr`;
    const u = await M.User.create({ email, name: `[확인용] ${tag}`, password_hash: oauth ? '$2a$12$oauth_no_password_set' : await bcrypt.hash(PW, 8), language: 'ko', status: 'active', platform_role: 'user', email_verified_at: new Date() });
    made.push(u.id);
    if (member) await M.BusinessMember.create({ business_id: WS, user_id: u.id, role: 'member', joined_at: new Date() });
    return u;
  };
  try {
    for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${B}/api/health`)).ok) break; } catch { /* 아직 */ } await sleep(500); }

    console.log('① 기기·새 기기');
    const u = await mk('a'); const a = new Dev(); const b = new Dev();
    ok('로그인 200 · 토큰에 기기', (await a.login(u.email)).s === 200 && !!a.did());
    const didA = a.did(); const r1 = await a.refresh();
    ok('새로고침 뒤 같은 기기', r1.s === 200 && a.did() === didA, r1.j);
    await a.login(u.email); ok('같은 브라우저 재로그인 = 같은 기기', a.did() === didA);
    await b.login(u.email); await sleep(600);
    ok('다른 브라우저 = 다른 기기', b.did() !== didA);
    ok('기기 알림 = 기기당 1번(재로그인은 0)', (await M.LoginDevice.count({ where: { user_id: u.id, alerted_at: { [require('sequelize').Op.ne]: null } } })) === 2);
    ok('앱 알림 2건', (await M.Notification.count({ where: { user_id: u.id } })) === 2);
    let d = await a.call('GET', '/api/auth/security/devices');
    ok('기기 목록 2 · 지금 기기 1', d.s === 200 && d.j.data.devices.length === 2 && d.j.data.devices.filter((x) => x.current).length === 1, d.j);
    ok('응답에 브라우저 표식·주소 없음', !/browser_id|ip_address|user_agent/.test(d.raw));

    console.log('② 끊기 — 바로 듣는다');
    const { io } = require('../../dev-frontend/node_modules/socket.io-client');
    const sock = io(B, { auth: { token: b.token }, transports: ['websocket'], reconnection: false }); await new Promise((r) => { sock.on('connect', r); sock.on('connect_error', r); });
    const sockA = io(B, { auth: { token: a.token }, transports: ['websocket'], reconnection: false }); await new Promise((r) => { sockA.on('connect', r); sockA.on('connect_error', r); });
    ok('(대조) 끊기 전 b 읽기 200 · 소켓 · 음성 노트 200', (await b.call('GET', '/api/auth/me')).s === 200 && sock.connected && (await b.call('GET', `/api/sessions?business_id=${WS}`, undefined, { base: QN })).s === 200);
    const note = await b.call('POST', '/api/sessions', { business_id: WS, title: '[확인용] 끊기' }, { base: QN }); const noteId = note.j?.data?.id;
    const WebSocket = require('ws'); const live = new WebSocket(`ws://127.0.0.1:8000/ws/watch?session_id=${noteId}&token=${b.token}`); let liveClosed = 0; live.on('close', (c0) => { liveClosed = c0; }); live.on('error', () => {});
    await sleep(700); ok('(대조) 끊기 전 음성 노트 실시간 연결 열림', !!noteId && live.readyState === 1, { s: note.s, j: note.j, liveClosed });
    const cut = await a.call('POST', '/api/auth/security/devices/revoke', { id: b.did() }); await sleep(500);
    ok('끊기 200', cut.s === 200, cut.j);
    ok('b 읽기 401', (await b.call('GET', '/api/auth/me')).s === 401);
    ok('b 쓰기 401', (await b.call('PUT', `/api/users/${u.id}`, { name: 'x' })).s === 401);
    ok('b 소켓 끊김 · a 소켓 유지', !sock.connected && sockA.connected);
    ok('b 음성 노트 401', (await b.call('GET', `/api/sessions?business_id=${WS}`, undefined, { base: QN })).s === 401);
    ok('b 음성 노트 실시간 연결이 닫힘', liveClosed === 4001, liveClosed);
    if (noteId) { const dn = await a.call('DELETE', `/api/sessions/${noteId}`, undefined, { base: QN }); if (dn.s >= 300) console.log('노트 지우기', dn.s, dn.j); }
    const rb = await b.refresh(); ok('b 새로고침 401 device_revoked', rb.s === 401 && rb.j.code === 'device_revoked', rb.j);
    ok('재사용 경보가 헛찍히지 않음', (await M.AuditLog.count({ where: { user_id: u.id, action: 'auth.refresh_reuse' } })) === 0);
    ok('a 는 그대로 200', (await a.call('GET', '/api/auth/me')).s === 200);
    await b.login(u.email); await sleep(400);
    ok('끊긴 브라우저 재로그인 = 바로 통과 + 다시 알림', (await b.call('GET', '/api/auth/me')).s === 200 && (await M.Notification.count({ where: { user_id: u.id } })) === 3);
    const ot = await a.call('POST', '/api/auth/security/devices/revoke-others', {});
    const old = a.token; a.token = ot.j.data.token;
    ok('지금 기기만 남기기 — 새 토큰 200 · 옛 토큰 401 · b 401', ot.s === 200 && (await a.call('GET', '/api/auth/me')).s === 200 && (await b.call('GET', '/api/auth/me')).s === 401 && (await Object.assign(new Dev(), { token: old }).call('GET', '/api/auth/me')).s === 401);
    ok('a 새로고침 200', (await a.refresh()).s === 200);
    sock.close(); sockA.close();
    ok('남의 기기는 404', (await a.call('POST', '/api/auth/security/devices/revoke', { id: 999999999 })).s === 404);

    console.log('③ 본인 확인');
    const gates = [['POST', `/api/export/${WS}/me`, {}], ['POST', `/api/export/${WS}/me/export-job`, {}], ['POST', `/api/users/${u.id}/email-change-request`, { new_email: 'x@test.planq.kr' }],
      ['POST', `/api/users/${u.id}/secondary-email-change-request`, { new_email: 'y@test.planq.kr' }], ['DELETE', `/api/users/${u.id}/secondary-email`], ['POST', '/api/auth/oauth-connections/google/initiate', {}],
      ['POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' }], ['POST', '/api/auth/password/change', { password: 'Another!234' }], ['POST', '/api/users/me/deletion-request', { password: PW }]];
    for (const [m, p, body] of gates) { const r = await a.call(m, p, body); ok(`확인 없이 403 — ${m} ${p.replace(/\d+/g, 'N')}`, r.s === 403 && r.j.code === 'step_up_required', { s: r.s, j: r.j }); }
    ok('틀린 비밀번호 401', (await a.stepUp('nope')).s === 401);
    ok('수단을 바꿔치기 400', (await a.call('POST', '/api/auth/step-up', { method: 'email_code', code: '123456', challenge: 'x' })).s === 400);
    ok('맞으면 200', (await a.stepUp()).s === 200);
    const tk = await a.call('POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' }); ok('확인 뒤 통과', tk.s === 201, tk.j);
    const c = new Dev(); await c.login(u.email);
    ok('다른 기기에는 통하지 않음', (await c.call('POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' })).s === 403);
    await M.LoginDevice.update({ step_up_at: new Date(Date.now() - 11 * 60000) }, { where: { id: a.did() } });
    ok('11분 뒤 다시 묻는다', (await a.call('POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' })).s === 403);
    await sleep(1100);   // 끊은 시각과 같은 초에 만든 토큰은 닫힌다(의도) — 그 겹침을 피한다
    const noDid = Object.assign(new Dev(), { token: jwt.sign({ userId: u.id, id: u.id, email: u.email, impersonator: 1 }, process.env.JWT_SECRET, { expiresIn: '5m' }) });
    const imp = [await noDid.stepUp(), await noDid.call('POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' })];
    ok('대리 로그인 토큰은 본인 확인을 못 함', imp[0].s === 404 && imp[1].s === 403 && imp[1].j?.code === 'step_up_impersonating' && (await noDid.call('GET', '/api/auth/security/devices')).s === 404, imp.map((r) => [r.s, r.j?.code]));
    const many = await Promise.all(Array.from({ length: 12 }, () => c.stepUp('nope')));
    ok('동시 12번 틀려도 5번만 세고 막음', many.filter((r) => r.s === 401).length === 5 && many.filter((r) => r.s === 429).length === 7, many.map((r) => r.s));
    ok('막힌 기기는 맞는 비밀번호도 429 · 로그인은 됨', (await c.stepUp()).s === 429 && (await new Dev().login(u.email)).s === 200);

    console.log('④ 비밀번호 바꾸기');
    const c2 = new Dev(); await c2.login(u.email); await a.stepUp();
    ok('같은 비밀번호 400', (await a.call('POST', '/api/auth/password/change', { password: PW })).s === 400);
    const pc = await a.call('POST', '/api/auth/password/change', { password: 'NewPass!2345' }); a.token = pc.j?.data?.token || a.token;
    ok('바꾸기 200 · 지금 기기 유지 · 다른 기기 401', pc.s === 200 && (await a.call('GET', '/api/auth/me')).s === 200 && (await c2.call('GET', '/api/auth/me')).s === 401, pc.j);
    ok('옛 비밀번호 로그인 401 · 새 것 200', (await new Dev().login(u.email)).s === 401 && (await new Dev().login(u.email, 'NewPass!2345')).s === 200);

    console.log('⑤ 로그인 이메일 되돌리기 · «내가 아닙니다»');
    const v = await mk('b'); const e = new Dev(); await e.login(v.email); await e.stepUp();
    const oldMail = v.email; const newMail = `sec-check-new-${Date.now()}@test.planq.kr`;
    await e.call('POST', `/api/users/${v.id}/email-change-request`, { new_email: newMail });
    await M.User.update({ email_change_otp_hash: crypto.createHash('sha256').update('135790').digest('hex') }, { where: { id: v.id } });
    const ch = await e.call('POST', `/api/users/${v.id}/email-change-verify`, { code: '135790' }); e.token = ch.j?.data?.token || e.token; await sleep(700);
    ok('이메일 바꾸기 200 · 지금 기기 유지', ch.s === 200 && (await e.call('GET', '/api/auth/me')).s === 200, ch.j);
    const held = await M.AccountSecurityToken.findOne({ where: { user_id: v.id, kind: 'email_undo' } }); ok('되돌리기 링크 1개', !!held && held.held_email === oldMail);
    const reg = await new Dev().call('POST', '/api/auth/register', { email: oldMail, password: 'Zx!23456789', name: 'x', terms_accepted: true, privacy_accepted: true, age_confirmed: true }, { auth: false });
    ok('옛 주소로 새 가입 409', reg.s === 409, reg.j);
    const raw = crypto.randomBytes(32).toString('hex'); await held.update({ token_hash: crypto.createHash('sha256').update(raw).digest('hex') });
    const anon = new Dev();
    ok('여는 것만으로는 아무 일도 없음', (await anon.call('GET', `/api/auth/security-link/undo-email/${raw}`)).s === 200 && (await M.User.findByPk(v.id)).email === newMail);
    ok('다른 종류 주소로는 404', (await anon.call('POST', `/api/auth/security-link/not-me/${raw}`, {})).s === 404);
    const un = await Promise.all([1, 2, 3].map(() => anon.call('POST', `/api/auth/security-link/undo-email/${raw}`, {}))); await sleep(300);
    ok('동시에 세 번 눌러도 한 번', un.filter((r) => r.s === 200).length === 1, un.map((r) => r.s));
    ok('옛 주소로 돌아옴 · 전부 로그아웃 · 비밀번호 못 씀', (await M.User.findByPk(v.id)).email === oldMail && (await e.call('GET', '/api/auth/me')).s === 401 && (await e.refresh()).s === 401 && (await new Dev().login(oldMail)).s === 401);
    const w = await mk('c'); const f = new Dev(); await f.login(w.email); await sleep(500); await f.stepUp();
    await f.call('POST', '/api/api-tokens', { business_id: WS, name: '[확인용]' });
    const nm = await M.AccountSecurityToken.findOne({ where: { user_id: w.id, kind: 'not_me' } }); const raw2 = crypto.randomBytes(32).toString('hex');
    await nm.update({ token_hash: crypto.createHash('sha256').update(raw2).digest('hex') });
    const first = {}; for (const m of ['google', 'apple', 'email_code', 'password']) { await nm.update({ payload: { ...nm.payload, login_method: m } }); first[m] = (await anon.call('GET', `/api/auth/security-link/not-me/${raw2}`)).j?.data?.change_first; }
    ok('들어온 길이 구글·애플·메일함이면 그 비밀번호부터라고 말한다', !!nm.payload.since && first.google === 'google' && first.apple === 'apple' && first.email_code === 'mailbox' && first.password === null, first);
    const n2 = await anon.call('POST', `/api/auth/security-link/not-me/${raw2}`, {});
    ok('«내가 아닙니다» — 로그아웃 · 비밀번호 못 씀 · 새 AI 열쇠 닫힘 · 응답에 토큰 없음', n2.s === 200 && !/token/.test(n2.raw) && (await f.call('GET', '/api/auth/me')).s === 401 && (await new Dev().login(w.email)).s === 401
      && (await M.ApiToken.count({ where: { user_id: w.id, revoked_at: null } })) === 0, n2.j);

    console.log('⑥ 쉬었다 온 사람 · 옛 로그인');
    const x = await mk('d'); const g = new Dev(); await g.login(x.email); const didG = g.did();
    await sequelize.query('UPDATE refresh_tokens SET created_at = NOW() - INTERVAL 4 DAY WHERE user_id = ?', { replacements: [x.id] });
    ok('4일 뒤 새로고침 200', (await g.refresh()).s === 200 && g.did() === didG);
    await sequelize.query("INSERT INTO refresh_tokens (user_id, token_hash, client_kind, expires_at, login_device_id, created_at, updated_at) VALUES (?, ?, 'web', NOW() + INTERVAL 5 DAY, ?, NOW() - INTERVAL 4 DAY, NOW())", { replacements: [x.id, crypto.randomBytes(32).toString('hex'), didG] });
    await g.refresh(); ok('(대조) 안 쓰인 72시간 넘은 형제는 닫힌다', (await M.RefreshToken.count({ where: { user_id: x.id, revoked_reason: 'superseded_undelivered' } })) === 1);
    const o = new Dev(); await o.login(x.email); await sequelize.query('UPDATE refresh_tokens SET login_device_id = NULL WHERE user_id = ? AND login_device_id = ?', { replacements: [x.id, o.did()] }); delete o.jar.pq_dev;
    const alerts = await M.Notification.count({ where: { user_id: x.id } }); const ro = await o.refresh(); await sleep(300);
    ok('기기 표식 없던 옛 로그인 — 새로고침 200 · 기기 붙음 · 알림 없음', ro.s === 200 && !!o.did() && (await M.Notification.count({ where: { user_id: x.id } })) === alerts, ro.j);

    console.log('⑦ 스위치 꺼진 사람(워크스페이스 밖)');
    const y = await mk('off', { member: false }); const h = new Dev(); await h.login(y.email); await sleep(400);
    ok('보안 API 404 · 비밀번호 바꾸기 404', (await h.call('GET', '/api/auth/security')).s === 404 && (await h.call('POST', '/api/auth/password/change', { password: 'aaaaaaaaaa' })).s === 404);
    ok('알림 0 · 본인 확인을 묻지 않음(종전 동작)', (await M.Notification.count({ where: { user_id: y.id } })) === 0 && (await h.call('DELETE', `/api/users/${y.id}/secondary-email`)).s === 200);

    console.log('⑧ 구글·애플만 쓰는 사람 — 이메일 코드');
    const z = await mk('oauth', { oauth: true }); const k = new Dev(); const { signAccess } = require('../services/accessToken');
    const dv = await M.LoginDevice.create({ user_id: z.id, browser_id: crypto.randomUUID(), client_kind: 'web', first_seen_at: new Date(), last_seen_at: new Date() }); k.token = signAccess(z, dv.id);
    const cr = await k.call('POST', '/api/auth/step-up/code', {}); ok('코드 요청 200', cr.s === 200 && !!cr.j.data.challenge, cr.j);
    const lc = await M.LoginCode.findOne({ where: { user_id: z.id, purpose: 'step_up' } }); await lc.update({ code_hmac: require('../services/loginCode')._test.codeHmac(lc.challenge_hash, '246802') });
    ok('본인 확인 코드로 로그인은 안 됨', (await new Dev().call('POST', '/api/auth/login-code/verify', { challenge: cr.j.data.challenge, code: '246802' }, { auth: false })).s === 401);
    ok('같은 기기에서 확인 200', (await k.call('POST', '/api/auth/step-up', { method: 'email_code', challenge: cr.j.data.challenge, code: '246802' })).s === 200);

    console.log('⑨ 예비 이메일로는 못 들어온다');
    const { findOauthProspect } = require('../routes/oauth/finish'); const sm = `sec-check-second-${Date.now()}@test.planq.kr`;
    await M.User.update({ secondary_email: sm, secondary_email_verified_at: new Date() }, { where: { id: x.id } });
    const pr = await findOauthProspect(sm); ok('예비 이메일 = 막힘(연결도 새 계정도 없음)', pr.blocked === true && pr.user === null);
    ok('(대조) 로그인 이메일 = 그 사람', (await findOauthProspect(x.email)).user?.id === x.id);
    ok('예비 이메일 + 맞는 비밀번호 로그인 401', (await new Dev().login(sm)).s === 401);
    console.log('⑩ 끝난 기기 행 90일 정리');
    const { runLoginDevicePurge } = require('../services/loginDevicePurge'); const ago = (d0) => new Date(Date.now() - d0 * 86400e3);
    const mkd = (o0) => M.LoginDevice.create({ user_id: x.id, browser_id: crypto.randomUUID(), client_kind: 'web', first_seen_at: ago(200), last_seen_at: ago(100), ...o0 });
    const dead = await mkd({}); const cutOld = await mkd({ revoked_at: ago(91) }); const cutNew = await mkd({ revoked_at: ago(89) }); const alive = await mkd({ client_kind: 'ios' });
    await M.RefreshToken.create({ user_id: x.id, token_hash: crypto.randomBytes(32).toString('hex'), client_kind: 'ios', expires_at: ago(-200), login_device_id: alive.id });
    const rep = await runLoginDevicePurge({ onlyUserIds: [x.id], apply: false }); const del = await runLoginDevicePurge({ onlyUserIds: [x.id], apply: true });
    const left = new Set((await M.LoginDevice.findAll({ where: { user_id: x.id }, attributes: ['id'], raw: true })).map((r0) => r0.id));
    ok('안 쓴 지 90일·끊은 지 90일만 지움 · 살아 있는 앱 로그인·89일은 남음', rep.candidates === 2 && rep.deleted === 0 && del.deleted === 2 && !left.has(dead.id) && !left.has(cutOld.id) && left.has(cutNew.id) && left.has(alive.id), { rep, del });
    const s5 = readLog().split('\n').filter((l) => /Unhandled|ReferenceError|TypeError|SequelizeDatabaseError/.test(l)); ok('서버 오류 기록 0', s5.length === 0, s5.slice(0, 3));
  } finally {
    try { pm2(['delete', NAME]); } catch (e) { console.log('시험 서버 지우기', e.message); }
    for (const id of made) {
      for (const T of ['login_devices', 'account_security_tokens', 'step_up_attempts', 'login_codes', 'refresh_tokens', 'api_tokens', 'notifications', 'business_members', 'oauth_connections', 'audit_logs']) await sequelize.query(`DELETE FROM ${T} WHERE user_id = ?`, { replacements: [id] }).catch((e) => console.log('정리', T, e.message));
      await sequelize.query('DELETE FROM users WHERE id = ?', { replacements: [id] }).catch((e) => console.log('정리 users', id, e.message));
    }
  }
  console.log(`\n${fails.length ? 'FAIL' : 'PASS'} ${pass}/${pass + fails.length}${fails.length ? `\n - ${fails.join('\n - ')}` : ''}`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('중단', e); process.exit(2); });
