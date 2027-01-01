#!/usr/bin/env node
// 계정 보안 2단계 검사 — 패스키·인증 앱·복구 코드·예비 이메일·계정 되찾기를 실제 HTTP 로 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 · 원본 10절)
//   node scripts/check-second-factor.js       별도 포트에 스위치 2를 켠 서버를 잠깐 띄운다 → 끝에 스위치 0 서버로 다시 띄워 «이미 켠 사람» 을 본다
//   ★ 한 번에 한 벌만. 시험 계정은 워크스페이스 6·7 에 만들고 끝나면 지운다. 개발 DB 에서만. AI 0 · 메일 발송 0.
'use strict';
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const totp = require('../services/totp');
const { SoftPasskey } = require('./lib/soft-passkey');
const PORT = Number(process.env.SF_PORT || 3095); const B = `http://127.0.0.1:${PORT}`; const WS = 6; const WS2 = 7;
const ORIGIN = new URL(process.env.APP_URL || 'https://dev.planq.kr').origin; const RP = new URL(ORIGIN).hostname;
const PW = `Chk!${crypto.randomBytes(6).toString('hex')}`;
let pass = 0; const fails = [];
const ok = (name, cond, got) => { if (cond) { pass += 1; console.log('  ✅', name); } else { fails.push(name); console.log('  ❌', name, got === undefined ? '' : JSON.stringify(got).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const A = '/api/auth';

let ipN = 1;
class Dev {   // 브라우저 하나 — 쿠키 통 + 접속 토큰 + 자기 IP(한도가 시험끼리 섞이지 않게)
  constructor() { this.jar = {}; this.token = null; ipN += 1; this.ip = `10.77.${ipN >> 8}.${ipN & 255}`; }
  async call(method, path, body, { auth = true } = {}) {
    const r = await fetch(B + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': this.ip, 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
      Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(auth && this.token ? { Authorization: `Bearer ${this.token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    this.set = r.headers.getSetCookie();
    for (const c of this.set) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i); const v = kv.slice(i + 1); if (!v || /Expires=Thu, 01 Jan 1970/.test(c)) delete this.jar[k]; else this.jar[k] = v; }
    let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ }
    return { s: r.status, j, code: j && j.code, loc: r.headers.get('location') };
  }
  post(p, b = {}, o) { return this.call('POST', A + p, b, o); }
  async login(email, pw = PW) { const r = await this.post('/login', { email, password: pw }, { auth: false }); this.take(r); return r; }
  take(r) { if (r.j && r.j.data && r.j.data.token) this.token = r.j.data.token; this.sf = r.j && r.j.second_factor ? r.j.second_factor.token : this.sf; return r; }
  async verify(b) { return this.take(await this.post('/second-factor/verify', { token: this.sf, ...b }, { auth: false })); }
  up(b) { return this.post('/step-up', b); }
  get cookieNames() { return this.set.map((c) => c.split('=')[0]); }
}
const need = (r) => r.s === 200 && r.j.success === false && r.code === 'second_factor_required' && !!r.j.second_factor.token && !(r.j.data && r.j.data.token);

async function main() {
  const M = require('../models'); const { Op } = require('sequelize'); const { sequelize } = require('../config/database');
  const NAME = `planq-check-sf-${PORT}`; const LOG = `${process.env.CLAUDE_JOB_DIR || require('os').tmpdir()}/check-sf-${PORT}.log`; fs.rmSync(LOG, { force: true });
  const pm2 = (args, stage = '2') => execFileSync('pm2', args, { cwd: `${__dirname}/..`, stdio: 'pipe', env: { ...process.env, PORT: String(PORT), BIND_HOST: '127.0.0.1', PLANQ_CRON_DISABLED: '1', ACCOUNT_SECURITY_STAGE: stage, ACCOUNT_SECURITY_WORKSPACE_IDS: `${WS},${WS2}`, JWT_EXPIRES_IN: '15m' } });
  const up = async (stage) => { pm2(['start', 'server.js', '--name', NAME, '--no-autorestart', '--output', LOG, '--error', LOG], stage); for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${B}/api/health`)).ok) return; } catch { /* 아직 */ } await sleep(500); } };
  const log = () => { try { return fs.readFileSync(LOG, 'utf8'); } catch { return ''; } };
  const codeFor = async (tag, id) => { for (let i = 0; i < 20; i += 1) { const m = [...log().matchAll(new RegExp(`\\[DEV-${tag}\\] user_id=${id} code=(\\d{6})`, 'g'))]; if (m.length) return m[m.length - 1][1]; await sleep(150); } return 'none'; };
  const made = []; const biz = [];
  const mk = async (tag, { ws = [WS], role = 'member', platform = 'user' } = {}) => {
    const u = await M.User.create({ email: `sf-check-${tag}-${Date.now()}@test.planq.kr`, name: `[확인용] ${tag}`, password_hash: await bcrypt.hash(PW, 8), language: 'ko', status: 'active', platform_role: platform, email_verified_at: new Date() });
    made.push(u.id); for (const w of ws) await M.BusinessMember.create({ business_id: w, user_id: u.id, role, joined_at: new Date() });
    return u;
  };
  const mkBiz = async (owner) => { const b = await M.Business.create({ name: '[확인용] 2단계', slug: `sf-check-${Date.now()}-${biz.length}`, owner_id: owner.id }); biz.push(b.id); await M.BusinessMember.create({ business_id: b.id, user_id: owner.id, role: 'owner', joined_at: new Date() }); return b; };
  const audit = (id, action) => M.AuditLog.count({ where: { user_id: id, action } });
  // 숫자를 다시 쓸 수 있게 시계를 비운다(같은 30초 안에 여러 번 재려고) — 한 번 쓰기 자체는 아래에서 따로 잰다
  const fresh = async (id) => { await M.UserTotp.update({ last_step: null }, { where: { user_id: id } }); };
  const now = (s) => totp.codeAt(s, totp.stepNow());
  /** 2단계를 화면과 같은 순서로 켠다 */
  const enable = async (u, { app = true, key = false } = {}) => {
    const d = new Dev(); await d.login(u.email); await d.up({ method: 'password', password: PW }); const out = { d };
    if (app) { const s = await d.post('/security/totp/start'); out.secret = s.j.data.secret; await d.post('/security/totp/confirm', { code: now(out.secret) }); await fresh(u.id); }
    if (key) { out.key = new SoftPasskey(ORIGIN, RP); const o = await d.post('/security/passkeys/options'); out.reg = await d.post('/security/passkeys', { response: out.key.register(o.j.data.options), name: '내 휴대폰' }); }
    const c = await d.post('/security/recovery-codes'); out.codes = c.j.data.codes; out.on = await d.post('/security/two-factor/on', { batch: c.j.data.batch });
    return out;
  };
  try {
    await up('2');
    console.log('① 켜기');
    const u = await mk('a'); const d0 = new Dev(); await d0.login(u.email);
    ok('(대조) 켜기 전 — 비밀번호만으로 로그인', !!d0.token);
    ok('본인 확인 없이 패스키·인증 앱·복구 코드·켜기 403', (await Promise.all(['/security/passkeys/options', '/security/totp/start', '/security/recovery-codes', '/security/two-factor/on'].map((p) => d0.post(p)))).every((r) => r.code === 'step_up_required'));
    await d0.up({ method: 'password', password: PW });
    ok('수단 없이 켜기 409', (await d0.post('/security/two-factor/on', { batch: 'x' })).code === 'second_factor_missing');
    await M.User.update({ email_verified_at: null }, { where: { id: u.id } }); ok('이메일 인증 전 계정은 못 켬', (await d0.post('/security/totp/start')).code === 'email_not_verified'); await M.User.update({ email_verified_at: new Date() }, { where: { id: u.id } });
    const st = await d0.post('/security/totp/start'); const S = st.j.data.secret;
    ok('인증 앱 — 틀린 숫자 400 · 맞으면 200', (await d0.post('/security/totp/confirm', { code: '000000' })).s === 400 && (await d0.post('/security/totp/confirm', { code: now(S) })).s === 200);
    const row = await sequelize.query('SELECT secret_enc FROM user_totp WHERE user_id = ?', { replacements: [u.id], type: 'SELECT' }); ok('비밀값은 잠긴 채 저장', /^pq1/.test(row[0].secret_enc) && !row[0].secret_enc.includes(S));
    const rc = await d0.post('/security/recovery-codes');
    ok('복구 코드 10개 · 저장했다고 하기 전에는 안 켜짐', rc.j.data.codes.length === 10 && (await d0.post('/security/two-factor/on', { batch: 'wrong' })).code === 'recovery_codes_expired' && !(await M.User.findByPk(u.id)).two_factor_on_at);
    const on = await d0.post('/security/two-factor/on', { batch: rc.j.data.batch }); ok('켜기 200', on.s === 200, on.j);
    const hm = await M.UserRecoveryCode.findAll({ where: { user_id: u.id }, raw: true }); ok('복구 코드 원문은 DB 에 없음', hm.length === 10 && !rc.j.data.codes.some((c) => JSON.stringify(hm).includes(c.replace(/-/g, ''))));
    const me = JSON.stringify((await d0.call('GET', `${A}/me`)).j) + JSON.stringify((await d0.call('GET', `${A}/security`)).j);
    ok('응답에 비밀값 0', !me.includes(S) && !/secret_enc|code_hmac|public_key|credential_id|two_factor_on_at/.test(me));
    ok('켠 그 기기는 기억됨 — 다시 로그인해도 안 묻는다', !!(await d0.login(u.email)).j.data);

    console.log('② 비밀번호와 메일함을 모두 가진 사람 — 모든 길');
    const thief = new Dev(); const t1 = await thief.login(u.email);
    ok('비밀번호 로그인 — 로그인 대신 두 번째 확인', need(t1), t1.j);
    ok('로그인 열쇠(쿠키)가 하나도 안 나감', thief.cookieNames.every((c) => c === 'pq_dev') && (await thief.post('/refresh')).s === 401, thief.cookieNames);
    ok('표식을 접속 토큰으로 쓰면 401', (await Object.assign(new Dev(), { token: thief.sf }).call('GET', `${A}/me`)).s === 401);
    ok('last_login·기기 행이 생기지 않음', (await M.LoginDevice.count({ where: { user_id: u.id } })) === 1 && (await M.RefreshToken.count({ where: { user_id: u.id } })) === 2);
    const lc = await thief.post('/login-code/request', { email: u.email }); const c1 = await codeFor('LOGIN-CODE', u.id);
    ok('이메일 코드 로그인 — 두 번째 확인', need(thief.take(await thief.post('/login-code/verify', { challenge: lc.j.data.challenge, code: c1 }))));
    const raw = crypto.randomBytes(32).toString('hex'); await M.User.update({ password_reset_token: crypto.createHash('sha256').update(raw).digest('hex'), password_reset_expires: new Date(Date.now() + 6e5) }, { where: { id: u.id } });
    const rs = await thief.post('/reset-password', { token: raw, new_password: PW, password: PW }); const t2 = await thief.login(u.email);
    ok('비밀번호를 새로 정해도 2단계는 그대로', rs.s === 200 && need(t2) && !!(await M.User.findByPk(u.id)).two_factor_on_at, [rs.s, rs.j, t2.j]);
    const core = require('../routes/oauth/core'); const fresh2 = async () => M.User.findByPk(u.id);
    for (const provider of ['google', 'apple']) {
      const tk = await core.stashConfirm({ user_id: u.id, provider, subject: `sf-${provider}-${u.id}`, email: u.email });
      const r = thief.take(await thief.post(`/google/connect-confirm`, { token: tk, action: 'connect' }));
      ok(`${provider} 새로 붙이며 로그인 — 막히고 연결도 저장 안 됨`, need(r) && (await M.OauthConnection.count({ where: { user_id: u.id } })) === 0, r.j);
    }
    const conn = await M.OauthConnection.create({ user_id: u.id, provider: 'google', subject: `sf-g-${u.id}`, email: u.email, connected_at: new Date() });
    const { finishOauthLogin } = require('../routes/oauth/finish'); const got = {}; const cookies = [];
    await finishOauthLogin({ headers: {}, cookies: {}, body: {}, query: {}, ip: '10.1.1.1', get: () => '', protocol: 'https' }, { redirect: (s, l) => { got.s = s; got.l = l; }, cookie: (n) => cookies.push(n), clearCookie: () => {}, set: () => {}, status() { return this; }, send: () => {}, json: () => {} }, { provider: 'google', profile: { subject: `sf-g-${u.id}`, google_sub: `sf-g-${u.id}`, email: u.email, name: 'x' }, native: false, logTag: 't', logCtx: {} });
    ok('이미 연결된 구글로 들어와도 두 번째 확인 화면', /^\/login.*#sf=/.test(got.l || '') && cookies.every((c) => c === 'pq_dev') && !(await conn.reload()).last_used_at, [got, cookies]);
    for (const [p, body] of [['/google/native-exchange', (c) => ({ code: c, client_kind: 'ios' })]]) { const r = thief.take(await thief.post(p, body(core.issueNativeOAuthCode(await fresh2(), conn.id)))); ok('폰·PC 앱 복귀 — 막힘', need(r), r.j); }
    const wr = await thief.call('GET', `${A}/google/web-return?code=${encodeURIComponent(core.issueNativeOAuthCode(await fresh2()))}`); ok('웹 복귀 — 막힘', /#sf=/.test(wr.loc || ''), wr);
    ok('패스키 없이 패스키 로그인 401', (await thief.post('/passkey/login', { response: {} })).s === 401);
    ok('이 모든 시도 뒤에도 로그인 행 0 · 감사에 남음', (await M.RefreshToken.count({ where: { user_id: u.id, revoked_at: null } })) === 0 && (await audit(u.id, 'auth.second_factor_required')) >= 7, await audit(u.id, 'auth.second_factor_required'));
    ok('훔친 표식을 다른 브라우저에서 쓰면 401', (await new Dev().post('/second-factor/info', { token: thief.sf })).s === 401);
    ok('이메일 코드를 두 번째 확인으로 낼 수 없음', (await thief.verify({ method: 'email_code', code: c1 })).code === 'second_factor_method');

    console.log('③ 통과 · 다시 쓰기 · 무작위');
    await fresh(u.id); await thief.login(u.email); const code = now(S); const same = thief.sf;
    const two = await Promise.all([1, 2, 3, 4].map(() => thief.post('/second-factor/verify', { token: same, method: 'totp', code }, { auth: false })));
    ok('같은 숫자를 동시에 4번 — 하나만 통과', two.filter((r) => r.s === 200).length === 1, two.map((r) => [r.s, r.code]));
    const d1 = new Dev(); await d1.login(u.email); ok('쓴 숫자를 다른 로그인에 다시 — 401', (await d1.verify({ method: 'totp', code })).code === 'second_factor_invalid');
    ok('쓴 표식은 다시 못 씀', (await thief.post('/second-factor/info', { token: same })).s === 401);
    const r1 = await d1.verify({ method: 'recovery_code', code: rc.j.data.codes[0].toLowerCase().replace(/-/g, ' ') }); ok('복구 코드로 통과(소문자·띄어쓰기) · 접속됨', r1.s === 200 && (await d1.call('GET', `${A}/me`)).s === 200, r1.j);
    const d2 = new Dev(); await d2.login(u.email); ok('쓴 복구 코드는 다시 못 씀', (await d2.verify({ method: 'recovery_code', code: rc.j.data.codes[0] })).s === 401);
    ok('기억하지 않으면 다음에 또 묻는다', need(await d1.login(u.email)));
    await fresh(u.id); ok('«30일 동안 묻지 않기» → 다음 로그인은 바로', (await d1.verify({ method: 'totp', code: now(S), trust: true })).s === 200 && !!(await d1.login(u.email)).j.data);
    await M.SecondFactorAttempt.destroy({ where: { user_id: u.id } }); const d3 = new Dev(); await d3.login(u.email);
    const many = await Promise.all(Array.from({ length: 16 }, (_, i) => d3.post('/second-factor/verify', { token: d3.sf, method: i % 2 ? 'totp' : 'recovery_code', code: i % 2 ? '123456' : 'ABCD-EFGH-JKMN' }, { auth: false })));
    ok('무작위 16번 동시 — 10번만 세고 쉰다', many.filter((r) => r.s === 401).length === 10 && many.filter((r) => r.code === 'second_factor_resting').length === 6, many.map((r) => r.s));
    await fresh(u.id); ok('쉬는 동안 맞는 숫자도 안 됨 · 기억된 기기는 그대로 로그인', (await d3.verify({ method: 'totp', code: now(S) })).s === 429 && !!(await d1.login(u.email)).j.data);
    await sleep(300); ok('본인에게 «막은 로그인» 알림 1건', (await M.Notification.count({ where: { user_id: u.id, title: '2단계 인증에서 막은 로그인이 있습니다' } })) === 1);
    await M.SecondFactorAttempt.destroy({ where: { user_id: u.id } });
    await d2.login(u.email); await M.User.update({ password_hash: await bcrypt.hash(PW, 8) }, { where: { id: u.id } }); await fresh(u.id);
    ok('비밀번호가 바뀌면 그 전 표식은 못 씀', (await d2.verify({ method: 'totp', code: now(S) })).code === 'second_factor_expired');

    console.log('④ 본인 확인도 2단계로');
    const s1 = await d1.post('/security/two-factor/off'); ok('끄기 전에 묻는 방법에 비밀번호·메일 코드 없음', s1.code === 'step_up_required' && s1.j.step_up.methods.every((m) => ['passkey', 'totp', 'recovery_code'].includes(m)), s1.j);
    ok('비밀번호로는 본인 확인이 안 됨', (await d1.up({ method: 'password', password: PW })).code === 'step_up_wrong_method');
    await fresh(u.id); ok('인증 앱으로 확인 200', (await d1.up({ method: 'totp', code: now(S) })).s === 200);
    ok('켜진 채 마지막 수단은 못 지움', (await d1.call('DELETE', `${A}/security/totp`)).code === 'last_second_factor');
    const pc = await d1.post('/password/change', { password: `${PW}x` }); d1.token = pc.j.data.token; ok('비밀번호를 바꾸면 지금 기기도 기억이 풀린다', pc.s === 200 && need(await d1.login(u.email, `${PW}x`)));
    await fresh(u.id); await d1.verify({ method: 'totp', code: now(S) }); await fresh(u.id); await d1.up({ method: 'totp', code: now(S) });
    const off = await d1.post('/security/two-factor/off'); ok('끄기 200 · 인증 앱·복구 코드 지워짐 · 비밀번호만으로 로그인', off.s === 200 && (await M.UserTotp.count({ where: { user_id: u.id } })) === 0 && (await M.UserRecoveryCode.count({ where: { user_id: u.id } })) === 0 && !!(await new Dev().login(u.email, `${PW}x`)).j.data);

    console.log('⑤ 패스키');
    const k = await mk('key'); const K = await enable(k, { app: false, key: true });
    ok('패스키로 켜기', K.reg.s === 200 && K.on.s === 200, [K.reg.j, K.on.j]);
    const p1 = new Dev(); const lo = async (d) => (await d.post('/passkey/login/options')).j.data.options; const o1 = await lo(p1);
    ok('로그인 요청에 계정 정보 없음', !(o1.allowCredentials || []).length);
    const resp = K.key.sign(o1); const l1 = p1.take(await p1.post('/passkey/login', { response: resp })); ok('패스키 로그인 — 두 번 묻지 않고 열림', l1.s === 200 && !!p1.token, l1.j);
    ok('같은 응답을 다시 — 401', (await p1.post('/passkey/login', { response: resp })).s === 401);
    ok('가짜 사이트에서 받은 응답 — 401', (await p1.post('/passkey/login', { response: K.key.sign(await lo(p1), { origin: 'https://planq-login.example' }) })).s === 401);
    ok('지문·얼굴 확인이 빠진 응답 — 401', (await p1.post('/passkey/login', { response: K.key.sign(await lo(p1), { uv: false }) })).s === 401);
    ok('다른 브라우저에 낸 요청 번호 — 401', (await new Dev().post('/passkey/login', { response: K.key.sign(await lo(p1)) })).s === 401);
    const p2 = new Dev(); await p2.login(k.email); const so = await p2.post('/second-factor/passkey', { token: p2.sf });
    ok('로그인용 번호를 두 번째 확인에 못 씀', (await p2.verify({ method: 'passkey', response: K.key.sign(await lo(p2)) })).s === 401);
    ok('비밀번호 + 패스키로 통과', (await p2.verify({ method: 'passkey', response: K.key.sign(so.j.data.options) })).s === 200);
    const other = new SoftPasskey(ORIGIN, RP); await p2.login(k.email); ok('등록 안 한 패스키 401', (await p2.verify({ method: 'passkey', response: other.sign((await p2.post('/second-factor/passkey', { token: p2.sf })).j.data.options) })).s === 401);
    const c9 = (n) => lo(p1).then((o) => p1.post('/passkey/login', { response: K.key.sign(o, { count: n }) })); ok('세는 열쇠의 번호가 뒤로 가면 401', (await c9(5)).s === 200 && (await c9(5)).s === 401 && (await c9(6)).s === 200);
    const su = await p1.post('/step-up/passkey'); ok('패스키로 본인 확인 200', (await p1.up({ method: 'passkey', response: K.key.sign(su.j.data.options, { count: 7 }) })).s === 200);
    const pid = (await M.UserPasskey.findOne({ where: { user_id: k.id } })).id; ok('마지막 패스키는 못 지움 · 남의 패스키 404', (await p1.call('DELETE', `${A}/security/passkeys/${pid}`)).code === 'last_second_factor' && (await p1.call('DELETE', `${A}/security/passkeys/999999`)).s === 404);

    console.log('⑥ 예비 이메일');
    const w = await mk('back'); const W = await enable(w); await W.d.up({ method: 'totp', code: now(W.secret) }); const stamp = Date.now(); const b1 = `sf-b1-${stamp}@test.planq.kr`; const b2 = `sf-b2-${stamp}@test.planq.kr`;
    const add = async (e) => { await W.d.post('/security/backup-emails', { email: e }); return W.d.post('/security/backup-emails/confirm', { code: await codeFor('BACKUP-EMAIL', w.id) }); };
    ok('로그인 이메일·남의 로그인 이메일은 거절', (await W.d.post('/security/backup-emails', { email: w.email })).code === 'same_as_primary' && (await W.d.post('/security/backup-emails', { email: u.email })).code === 'email_already_used');
    await sleep(100); ok('두 개까지 넣기', (await add(b1)).s === 200);
    const again = await W.d.post('/security/backup-emails', { email: b2 }); if (again.s === 429) await sleep(60500); const c2 = await add(b2); ok('둘째도 200', c2.s === 200, c2.j);
    const un = await M.User.findByPk(w.id); ok('첫째는 옛 칸에도 적힘', un.secondary_email === b1 && !!un.secondary_email_verified_at);
    const { findOauthProspect } = require('../routes/oauth/finish'); const pr = [await findOauthProspect(b1), await findOauthProspect(b2)]; ok('예비 이메일로 구글·애플 로그인 안 됨', pr.every((x) => x.blocked && !x.user));
    ok('예비 이메일 + 맞는 비밀번호 401', (await new Dev().login(b2)).s === 401);

    console.log('⑦ 휴대폰을 잃음 (1) 예비 이메일');
    const q = new Dev(); await q.login(w.email); const R = (p, b) => q.post(`/second-factor/recovery${p}`, { token: q.sf, ...b }, { auth: false });
    ok('로그인 이메일을 증명하기 전에는 아무것도 못 함', (await R('/start')).code === 'recovery_email_first' && !(await R('')).j.data.state);
    await R('/code', { which: 'login' }); ok('틀린 코드 401', (await R('/check', { which: 'login', code: '000000' })).s === 401);
    ok('로그인 이메일 확인', (await R('/check', { which: 'login', code: await codeFor('RECOVERY-LOGIN', w.id) })).s === 200);
    ok('넣은 지 7일 안 된 예비 이메일은 못 씀', (await R('')).j.data.backup_emails.length === 0 && (await R('/start', { via: 'backup_email' })).code === 'recovery_backup_first');
    await M.UserBackupEmail.update({ usable_at: new Date(Date.now() - 1000) }, { where: { user_id: w.id } });
    const vw = (await R('')).j.data; ok('7일 지나면 보임(가린 채)', vw.backup_emails.length === 2 && !JSON.stringify(vw).includes(b1), vw);
    await R('/code', { which: 'backup', backup_id: vw.backup_emails[1].id }); await R('/check', { which: 'backup', code: await codeFor('RECOVERY-BACKUP', w.id) });
    const stt = await R('/start', { via: 'backup_email' }); ok('72시간 시작', stt.s === 200 && stt.j.data.state === 'waiting' && new Date(stt.j.data.ready_at) - Date.now() > 71.9 * 3600e3, stt.j);
    ok('기다리는 동안 풀 수 없음', (await R('/release')).code === 'recovery_not_ready' && !!(await M.User.findByPk(w.id)).two_factor_on_at);
    await sleep(300); ok('로그인된 기기에 알림 + 이 기기에서 멈출 수 있음', (await M.Notification.count({ where: { user_id: w.id, title: '계정 되찾기를 시작했습니다' } })) === 1 && (await W.d.post('/security/recovery/stop')).s === 200);
    ok('멈춘 뒤 24시간은 다시 시작 못 함', (await R('/start', { via: 'backup_email' })).code === 'recovery_stopped');
    await M.AccountRecoveryRequest.destroy({ where: { user_id: w.id } }); await R('/start', { via: 'backup_email' });
    await fresh(w.id); const g = new Dev(); await g.login(w.email); await g.verify({ method: 'totp', code: now(W.secret) }); ok('본인이 두 번째 확인으로 들어오면 저절로 멈춤', (await M.AccountRecoveryRequest.findOne({ where: { user_id: w.id } })).status === 'cancelled');
    await R('/start', { via: 'backup_email' }); await M.AccountRecoveryRequest.update({ ready_at: new Date(Date.now() - 1000) }, { where: { user_id: w.id, status: 'waiting' } });
    ok('72시간이 지나도 저절로 풀리지 않음', need(await new Dev().login(w.email)) && !!(await M.User.findByPk(w.id)).two_factor_on_at);
    const rel = await Promise.all([1, 2].map(() => R('/release'))); const good = rel.find((r) => r.s === 200); ok('본인이 다시 들어와 풀기 — 한 번만', rel.filter((r) => r.s === 200).length === 1 && !!good.j.data.token, rel.map((r) => [r.s, r.code]));
    ok('2단계·인증 앱·복구 코드 지워짐 · 옛 기기 로그아웃 · 새 로그인 살아 있음', !(await M.User.findByPk(w.id)).two_factor_on_at && (await M.UserTotp.count({ where: { user_id: w.id } })) === 0 && (await W.d.call('GET', `${A}/me`)).s === 401 && (q.take(good), (await q.call('GET', `${A}/me`)).s === 200));

    console.log('⑧ 휴대폰을 잃음 (2) 같은 워크스페이스 대표 · 다른 회사 대표');
    const o = await mk('owner', { ws: [] }); const o2 = await mk('owner2', { ws: [] }); const x = await mk('lost', { ws: [WS2] }); const BA = await mkBiz(o); const BB = await mkBiz(o2); const stranger = await mk('owner3', { ws: [] }); await mkBiz(stranger);
    for (const b of [BA, BB]) await M.BusinessMember.create({ business_id: b.id, user_id: x.id, role: 'member', joined_at: new Date() });
    await enable(x); const z = new Dev(); await z.login(x.email); const Z = (p, b) => z.post(`/second-factor/recovery${p}`, { token: z.sf, ...b }, { auth: false });
    await Z('/code', { which: 'login' }); await Z('/check', { which: 'login', code: await codeFor('RECOVERY-LOGIN', x.id) }); const zs = await Z('/start'); ok('대표에게 물어보는 상태', zs.j.data?.state === 'need_owner', zs.j);
    await sleep(400); ok('두 회사 대표 모두에게 알림', (await M.Notification.count({ where: { user_id: { [Op.in]: [o.id, o2.id] }, title: '멤버의 계정 되찾기를 확인해 주세요' } })) === 2);
    const od = new Dev(); await od.login(o.email); const od2 = new Dev(); await od2.login(o2.email); const od3 = new Dev(); await od3.login(stranger.email); const mem = new Dev(); await mem.login(k.email);
    const box = (await od.call('GET', `${A}/security`)); const ask = box.j?.data?.recovery_asks?.[0]; ok('스위치 밖 대표도 확인 화면이 열림', !!ask && ask.can_approve, box.j); ok('요청에 이름(글자)·요청 시각이 실린다', typeof ask?.name === 'string' && !!ask.name && !Number.isNaN(Date.parse(ask.asked_at)), ask);
    ok('관계없는 회사 대표는 못 봄·못 누름', (await od3.call('GET', `${A}/security`)).s === 404 && (await od3.post(`/security/recovery-asks/${ask?.id}/approve`)).s === 404);
    ok('본인 확인 없이 «본인 맞음» 403', (await od.post(`/security/recovery-asks/${ask?.id}/approve`)).code === 'step_up_required');
    await od.up({ method: 'password', password: PW }); const ap = await od.post(`/security/recovery-asks/${ask?.id}/approve`); ok('확인 → 그때부터 72시간(바로 열리지 않음)', ap.s === 200 && ap.j.data.status === 'waiting' && (await Z('/release')).code === 'recovery_not_ready', ap.j);
    ok('두 번 눌러도 한 번', (await od.post(`/security/recovery-asks/${ask?.id}/approve`)).s === 409);
    ok('대표가 대신 들어가지 못함 — 대표 계정으로 그 사람 것 0', (await od.call('GET', `${A}/me`)).j.data.id === o.id && need(await new Dev().login(x.email)));
    ok('다른 회사 대표가 멈출 수 있음', (await od2.post(`/security/recovery-asks/${ask?.id}/stop`)).s === 200 && (await M.AccountRecoveryRequest.findByPk(ask.id)).status === 'cancelled');

    console.log('⑨ 휴대폰을 잃음 (3) 본인이 대표 — 운영팀 두 사람 · 메일 링크로 멈추기');
    await M.User.update({ two_factor_on_at: new Date() }, { where: { id: stranger.id } }); const t = new Dev(); await t.login(stranger.email); const T = (p, b) => t.post(`/second-factor/recovery${p}`, { token: t.sf, ...b }, { auth: false });
    await T('/code', { which: 'login' }); await T('/check', { which: 'login', code: await codeFor('RECOVERY-LOGIN', stranger.id) }); const ts = await T('/start'); ok('대표 본인은 운영팀으로', ts.j.data?.state === 'need_staff' && ts.j.data.needed === 2, ts.j);
    const ad = []; for (const n of ['adm1', 'adm2']) { const a = await mk(n, { ws: [], platform: 'platform_admin' }); const q0 = new Dev(); await q0.login(a.email); await q0.up({ method: 'password', password: PW }); ad.push(q0); }
    const rid = (await M.AccountRecoveryRequest.findOne({ where: { user_id: stranger.id } })).id; ok('일반 대표는 운영팀 확인을 못 누름', (await od.post(`/security/recovery-asks/${rid}/approve`)).s === 404);
    const a1 = await ad[0].post(`/security/recovery-asks/${rid}/approve`); const a1b = await ad[0].post(`/security/recovery-asks/${rid}/approve`); ok('한 사람으로는 시작 안 됨 · 같은 사람 두 번 409', a1.j.data?.status === 'need_staff' && a1b.s === 409, [a1.j, a1b.j]);
    ok('두 번째 사람 → 72시간', (await ad[1].post(`/security/recovery-asks/${rid}/approve`)).j.data?.status === 'waiting');
    await sleep(400); const tkRow = await M.AccountSecurityToken.findOne({ where: { user_id: stranger.id, kind: 'recovery_cancel' }, order: [['id', 'DESC']] }); const raw3 = crypto.randomBytes(32).toString('hex'); await tkRow.update({ token_hash: crypto.createHash('sha256').update(raw3).digest('hex') });
    const an = new Dev(); ok('메일 링크 — 여는 것만으로는 그대로', (await an.call('GET', `${A}/security-link/stop-recovery/${raw3}`)).s === 200 && (await M.AccountRecoveryRequest.findByPk(rid)).status === 'waiting');
    ok('누르면 멈춤 · 한 번만', (await an.post(`/security-link/stop-recovery/${raw3}`)).s === 200 && (await an.post(`/security-link/stop-recovery/${raw3}`)).s === 404 && (await M.AccountRecoveryRequest.findByPk(rid)).status === 'cancelled');

    console.log('⑩ «내가 아닙니다» — 잠그기만 한다 · 메일함만 가진 사람은 끝까지 못 푼다');
    const v = await mk('hijack'); const V = await enable(v, { key: true }); await sleep(300); const nm = await M.AccountSecurityToken.findOne({ where: { user_id: v.id, kind: 'not_me' } }); const raw4 = crypto.randomBytes(32).toString('hex'); await nm.update({ token_hash: crypto.createHash('sha256').update(raw4).digest('hex') });
    ok('누르면 모든 기기 로그아웃 · 그 뒤 만든 패스키 지워짐 · 2단계는 그대로', (await an.post(`/security-link/not-me/${raw4}`)).s === 200 && !!(await M.User.findByPk(v.id)).two_factor_on_at && (await M.UserPasskey.count({ where: { user_id: v.id } })) === 0 && (await V.d.call('GET', `${A}/me`)).s === 401);
    ok('되찾기(72시간)가 저절로 시작되지 않는다', (await M.AccountRecoveryRequest.count({ where: { user_id: v.id } })) === 0);
    // 메일함을 가진 사람이 할 수 있는 것을 끝까지 — 재설정 → 로그인 → 로그인 이메일 코드 → 시작 → 풀기(시계를 72시간 넘겨도)
    await M.User.update({ password_hash: await bcrypt.hash(PW, 8) }, { where: { id: v.id } }); const mb = new Dev(); await mb.login(v.email); const MB = (p, b) => mb.post(`/second-factor/recovery${p}`, { token: mb.sf, ...b }, { auth: false });
    await MB('/code', { which: 'login' }); ok('(대조) 로그인 이메일 코드는 통과', (await MB('/check', { which: 'login', code: await codeFor('RECOVERY-LOGIN', v.id) })).s === 200);
    await MB('/start'); await M.AccountRecoveryRequest.update({ ready_at: new Date(Date.now() - 1000) }, { where: { user_id: v.id } }); const mr = await MB('/release');
    ok('메일함만으로는 72시간이 지나도 못 푼다', mr.s === 409 && !(mr.j.data && mr.j.data.token) && !!(await M.User.findByPk(v.id)).two_factor_on_at, mr.j);

    console.log('⑩-2 켜기 전에 비밀번호로 받아 둔 본인 확인');
    const y = await mk('early'); const thief2 = new Dev(); await thief2.login(y.email); ok('(대조) 먼저 들어온 사람이 비밀번호로 본인 확인 200', (await thief2.up({ method: 'password', password: PW })).s === 200);
    const Y = await enable(y); const yo = await thief2.post('/security/two-factor/off'); ok('본인이 켠 뒤에는 그 확인으로 끄지 못한다', Y.on.s === 200 && yo.code === 'step_up_required' && !!(await M.User.findByPk(y.id)).two_factor_on_at, yo.j);
    ok('켠 기기도 끄려면 2단계로 다시 확인', (await Y.d.post('/security/two-factor/off')).code === 'step_up_required');
    await Y.d.up({ method: 'totp', code: now(Y.secret) }); ok('인증 앱으로 확인하면 끌 수 있다', (await Y.d.post('/security/two-factor/off')).s === 200);

    const errs = log().split('\n').filter((l) => /Unhandled|ReferenceError|TypeError|SequelizeDatabaseError|unhandled error/.test(l)); ok('서버 오류 기록 0', errs.length === 0, errs.slice(0, 3));
    ok('서버 기록에 비밀값·표식 없음', ![S, W.secret, thief.sf, ...rc.j.data.codes].some((s) => log().includes(s)));

    console.log('⑪ 되돌리기 — 스위치를 내린 서버');
    pm2(['delete', NAME]); await up('0'); const e = new Dev();
    ok('이미 켠 사람은 계속 지켜짐', need(await e.login(k.email)));
    const e2 = new Dev(); const el = e2.take(await e2.post('/passkey/login', { response: K.key.sign(await lo(e2), { count: 9 }) })); ok('패스키 로그인·보안 화면도 계속 됨', el.s === 200 && (await e2.call('GET', `${A}/security`)).s === 200);
    const e3 = new Dev(); await e3.login(q && w.email); ok('안 켠 사람은 종전대로 · 새로 켜는 문은 404', !!e3.token && (await e3.post('/security/totp/start')).s === 404);
    const su2 = await e2.post('/step-up/passkey'); await e2.up({ method: 'passkey', response: K.key.sign(su2.j.data.options, { count: 10 }) }); ok('스위치가 꺼져도 끌 수 있음', (await e2.post('/security/two-factor/off')).s === 200 && !!(await new Dev().login(k.email)).j.data);
  } finally {
    try { pm2(['delete', NAME]); } catch (e) { console.log('시험 서버 지우기', e.message); }
    for (const id of biz) for (const q of ['DELETE FROM business_members WHERE business_id = ?', 'DELETE FROM businesses WHERE id = ?']) await sequelize.query(q, { replacements: [id] }).catch((e) => console.log('정리 biz', e.message));
    const T = ['user_passkeys', 'user_totp', 'user_recovery_codes', 'user_backup_emails', 'account_recovery_requests', 'second_factor_attempts', 'login_devices', 'account_security_tokens', 'step_up_attempts', 'login_codes', 'refresh_tokens', 'api_tokens', 'notifications', 'business_members', 'oauth_connections', 'audit_logs'];
    if (made.length) { for (const t of T) await sequelize.query(`DELETE FROM ${t} WHERE user_id IN (?)`, { replacements: [made] }).catch((e) => console.log('정리', t, e.message)); await sequelize.query('DELETE FROM users WHERE id IN (?)', { replacements: [made] }).catch((e) => console.log('정리 users', e.message)); }
  }
  console.log(`\n${fails.length ? 'FAIL' : 'PASS'} ${pass}/${pass + fails.length}${fails.length ? `\n - ${fails.join('\n - ')}` : ''}`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('중단', e); process.exit(2); });
