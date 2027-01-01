// 2단계 인증 화면 — 로그인 두 번째 확인 · 패스키(가상 인증기) · 보안 메뉴 · 계정 되찾기 · 대표 확인 · 3폭 × ko/en (docs/ACCOUNT_SECURITY_DESIGN.md 3절)
//   시험 서버 3096(스위치 2)·중계 3097 — account-security-canary 와 번호가 같으니 한 번에 하나만. 실행: node scripts/e2e/second-factor-canary.js   (SHOT_DIR=… 화면 저장)
require('./lib/mem-slot');
const path = require('path'); const http = require('http'); const fs = require('fs'); const crypto = require('crypto'); const net = require('net');
const API = 3096; const WEB = 3097; if (require.main === module) process.env.E2E_BASE = `http://localhost:${WEB}`;
const b = require('./lib/browser');
const ROOT = path.resolve(__dirname, '../..'); const B = `${ROOT}/dev-backend/`; const BUILD = `${ROOT}/dev-frontend-build`;
require(B + 'node_modules/dotenv').config({ path: B + '.env', quiet: true }); if (require.main === module) process.chdir(B);
if (process.env.NODE_ENV === 'production') process.exit(2);
const { execFileSync } = require('child_process');
const bcrypt = require(B + 'node_modules/bcryptjs'); const { sequelize } = require(B + 'config/database'); const M = require(B + 'models');
const WS = 6; const PW = `Cn!${crypto.randomBytes(6).toString('hex')}`; const SHOT = process.env.SHOT_DIR;
let bad = 0; let n = 0; const ok = (name, c, x = '') => { n += 1; if (!c) bad += 1; console.log(c ? '✅' : '❌', name, c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)); };
const q = (s, r = []) => sequelize.query(s, { replacements: r }); const T = (s) => `[data-testid="${s}"]`;
const VP = [['폰', 375, 740, true], ['태블릿', 820, 1180, true], ['컴퓨터', 1440, 900, false]];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const NAME = `planq-check-sf-ui-${API}`; const LOG = `${process.env.CLAUDE_JOB_DIR || require('os').tmpdir()}/sf-ui.log`;

const web = http.createServer((req, res) => {
  if (/^\/(api|uploads|socket\.io)/.test(req.url)) {
    const headers = { ...req.headers, host: 'dev.planq.kr' }; if (headers.origin) headers.origin = 'https://dev.planq.kr'; if (headers.referer) headers.referer = 'https://dev.planq.kr/';
    const p = http.request({ port: API, host: '127.0.0.1', path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(p); return;
  }
  const u = decodeURIComponent(req.url.split('?')[0]); let f = path.join(BUILD, u);
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = `${BUILD}/index.html`;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
web.on('upgrade', (req, sock) => {
  const s = net.connect(API, '127.0.0.1', () => { s.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries({ ...req.headers, host: 'dev.planq.kr', origin: 'https://dev.planq.kr' }).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); s.pipe(sock); sock.pipe(s); });
  s.on('error', () => sock.destroy()); sock.on('error', () => s.destroy());
});

const totp = require(B + 'services/totp');
const made = []; const brs = []; const biz = [];
const now = (s) => totp.codeAt(s, totp.stepNow());
const main = async () => {
  fs.rmSync(LOG, { force: true });
  const pm2 = (a) => execFileSync('pm2', a, { cwd: B, stdio: 'pipe', env: { ...process.env, PORT: String(API), BIND_HOST: '127.0.0.1', PLANQ_CRON_DISABLED: '1', ACCOUNT_SECURITY_STAGE: '2', ACCOUNT_SECURITY_WORKSPACE_IDS: String(WS), WEBAUTHN_RP_ID: 'localhost', WEBAUTHN_ORIGINS: `http://localhost:${WEB}` } });
  pm2(['start', 'server.js', '--name', NAME, '--no-autorestart', '--output', LOG, '--error', LOG]);
  await new Promise((r) => { web.listen(WEB, '127.0.0.1', r); });
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const mk = async (tag, extra = {}) => {
    const u = await M.User.create({ email: `sfui-${tag}-${Date.now()}@test.planq.kr`, name: '[확인용] 2단계', password_hash: await bcrypt.hash(PW, 8), language: 'ko', status: 'active', platform_role: 'user', email_verified_at: new Date(), terms_version: ps.t, terms_accepted_at: new Date(), privacy_version: ps.p, privacy_accepted_at: new Date(), ...extra });
    made.push(u.id); return u;
  };
  const join = (u, w = WS, role = 'member') => M.BusinessMember.create({ business_id: w, user_id: u.id, role, joined_at: new Date(), name: '[확인용] 2단계' });
  const errs = [];
  const open = async (key = false) => { const L = await b.launch(); brs.push(L.browser); L.page.on('pageerror', (e) => errs.push(e.message)); const pg = L.page;
    if (key) { const c = await pg.createCDPSession(); await c.send('WebAuthn.enable'); await c.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }); pg.cdp = c; }
    return pg; };
  const see = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 30)); return { on: r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && !!p && (e.contains(p) || p.contains(e)), t: (e.innerText || '').replace(/\n+/g, ' | '), over: document.documentElement.scrollWidth - innerWidth, spill: [...e.querySelectorAll('button')].filter((y) => { const d = document.createRange(); d.selectNodeContents(y); const w = d.getBoundingClientRect(); const o = y.getBoundingClientRect(); return o.width > 0 && (w.left < o.left - 1 || w.right > o.right + 1 || w.bottom > o.bottom + 2); }).map((y) => y.innerText) }; }, s);
  const raw = (t) => /(security|stepUp|securityLink|second|recovery)\.[a-zA-Z]|\{\{|undefined|NaN|\[object/.test(t || '');
  const until = async (fn, ms = 9000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return v; await b.sleep(200); } };
  const wait = (pg, s, ms = 9000) => pg.waitForSelector(T(s), { visible: true, timeout: ms });
  const click = async (pg, s) => { await wait(pg, s); await until(() => pg.$eval(T(s), (e) => !e.disabled), 6000); await pg.$eval(T(s), (e) => e.scrollIntoView({ block: 'center' })); await b.sleep(120); await pg.click(T(s)); };
  const put = async (pg, s, v) => { await wait(pg, s); await b.sleep(150); await pg.click(T(s), { clickCount: 3 }); await pg.keyboard.press('Backspace'); await pg.type(T(s), v); };
  const dlgBtn = (pg, re) => until(() => pg.evaluate((s) => { const x = [...document.querySelectorAll('[role="dialog"] button')].filter((e) => new RegExp(s).test(e.innerText.trim())).pop(); if (x) x.click(); return !!x; }, re), 4000);
  const typeLogin = async (pg, u, pw = PW) => { await b.goto(pg, '/login'); await pg.waitForSelector('input[autocomplete="username"]'); await pg.type('input[autocomplete="username"]', u.email); await pg.type('input[autocomplete="current-password"]', pw); await pg.keyboard.press('Enter'); };
  const fresh = (id) => q('UPDATE user_totp SET last_step=NULL WHERE user_id=?', [id]);
  const codeFor = (tag, id) => until(async () => { const m = [...fs.readFileSync(LOG, 'utf8').matchAll(new RegExp(`\\[DEV-${tag}\\] user_id=${id} code=(\\d{6})`, 'g'))]; return m.length ? m[m.length - 1][1] : null; }, 5000);
  // 로그인 화면은 KO·EN 단추로(화면 상태가 산다), 단추가 없는 화면은 다시 연다
  const setLang = async (pg, l) => { const sw = await pg.evaluate((x) => { const e = document.querySelector(`[data-testid="lang-switch"] button[lang="${x}"]`); if (e) e.click(); localStorage.setItem('i18nextLng', x); return !!e; }, l); if (!sw && !/profile/.test(pg.url())) { await pg.reload({ waitUntil: 'domcontentloaded' }); await b.sleep(1200); } else await b.sleep(400); };
  /** 지금 화면을 3폭 × ko/en 으로 잰다(같은 화면에서 언어만 바꾼다) */
  const measure = async (pg, label, s, shot) => {
    for (const lang of ['ko', 'en']) {
      await setLang(pg, lang);
      for (const [nm, w, h] of VP) {   // 터치 흉내를 바꾸면 화면이 새로 열려 누르던 단계가 사라진다 — 폭만 바꾼다
        await pg.setViewport({ width: w, height: h }); await b.sleep(250);
        const x = await see(pg, s); ok(`${label} ${lang} ${nm} — 보임·넘침 없음·문구 온전`, x?.on && x.over <= 0 && !x.spill.length && !raw(x.t) && (lang === 'ko' || !/[가-힣]/.test(x.t.replace(/«[^»]*»/g, ''))), x);
        if (SHOT) await pg.screenshot({ path: `${SHOT}/${shot}-${lang}-${w}.png`, fullPage: true });
      }
    }
  };
  try {
    for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`http://127.0.0.1:${API}/api/health`)).ok) break; } catch { /* 아직 */ } await b.sleep(500); }
    const u = await mk('a'); await join(u);

    // ① 처음 로그인 — 한 번 권하기 → 보안 화면에서 켜기
    const p = await open(true); await typeLogin(p, u); await wait(p, 'two-factor-nudge').catch(() => {});
    const nd = await see(p, T('two-factor-nudge')); ok('로그인 뒤 한 번 권한다', nd?.on && !raw(nd.t), nd || p.url()); if (SHOT) await p.screenshot({ path: `${SHOT}/nudge.png` });
    await click(p, 'two-factor-nudge-go'); await wait(p, 'security-two-factor');
    ok('«켜러 가기» → 보안 화면 · 아직 수단이 없어 켜기 단추는 잠김', /profile\/security/.test(p.url()) && await p.$eval(T('two-factor-on'), (e) => e.disabled));
    await click(p, 'passkey-add'); await wait(p, 'step-up-input'); await put(p, 'step-up-input', PW); await click(p, 'step-up-submit');
    await wait(p, 'passkey-go'); await b.sleep(300); ok('패스키 창 — 지문·얼굴 정보는 받지 않는다고 말한다', /PlanQ 는 받지 않습니다/.test(await p.evaluate(() => document.body.innerText)));
    await click(p, 'passkey-go'); ok('패스키 추가됨', !!(await wait(p, 'passkey-row', 12000).catch(() => null)), (await see(p, '[role="dialog"]'))?.t);
    await click(p, 'totp-add'); await wait(p, 'totp-secret'); const secret = (await p.$eval(T('totp-secret'), (e) => e.textContent)).replace(/\s/g, '');
    ok('QR 이 그려진다 · 숫자칸에 초점', !!(await until(() => p.$('[data-testid="totp-modal"] img'))) && await p.evaluate(() => document.activeElement.id === 'totp-code')); if (SHOT) await p.screenshot({ path: `${SHOT}/totp.png` });
    await put(p, 'totp-code', '000000'); await click(p, 'totp-save'); ok('틀린 숫자 — 까닭', !!(await until(() => p.evaluate(() => /숫자가 맞지 않습니다/.test(document.body.innerText)))));
    await put(p, 'totp-code', now(secret)); await click(p, 'totp-save'); ok('인증 앱 연결됨', !!(await until(() => p.evaluate(() => /인증 앱을 연결했습니다/.test(document.body.innerText)))));
    await click(p, 'two-factor-on'); await until(async () => (await p.$$('[data-testid="codes-list"] code')).length === 10);
    const codes = await p.$$eval('[data-testid="codes-list"] code', (e) => e.map((x) => x.textContent));
    ok('복구 코드 10개 · 저장했다고 하기 전엔 켜기 잠김', codes.length === 10 && await p.$eval(T('codes-done'), (e) => e.disabled)); if (SHOT) await p.screenshot({ path: `${SHOT}/codes.png` });
    await click(p, 'codes-saved'); await click(p, 'codes-done'); ok('켜짐', !!(await until(() => p.$('[data-testid="security-two-factor"][data-on="1"]'))) && !!(await M.User.findByPk(u.id)).two_factor_on_at);
    await click(p, 'backup-email-add'); await put(p, 'backup-email-input', `sfui-back-${Date.now()}@test.planq.kr`); await click(p, 'backup-email-submit'); ok('켠 뒤에는 켜기 전 비밀번호 확인이 통하지 않는다 — 패스키로 다시 묻는다', /패스키|지문/.test((await wait(p, 'step-up-submit').then(() => see(p, T('step-up-dialog'))).catch(() => null))?.t || '')); await click(p, 'step-up-submit'); await until(() => p.$eval('#backup-email-input', (e) => e.maxLength === 6));
    await put(p, 'backup-email-input', await codeFor('BACKUP-EMAIL', u.id)); await click(p, 'backup-email-submit');
    ok('예비 이메일 추가 · 언제부터 쓸 수 있는지', /부터 계정을 되찾을 때/.test((await wait(p, 'backup-email-row', 8000).then(() => see(p, T('backup-email-row'))).catch(() => null))?.t || ''));
    for (const lang of ['ko', 'en']) {
      await q('UPDATE users SET language=? WHERE id=?', [lang, u.id]); await setLang(p, lang);
      for (const [nm, w, h, m] of VP) {
        await p.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await b.goto(p, '/profile/security'); await wait(p, 'totp-row').catch(() => {});
        const a = await see(p, T('security-page')); const c = await see(p, T('security-two-factor')); const e = await see(p, T('security-backup-email'));
        ok(`보안 화면 ${lang} ${nm} — 보임·넘침 없음·문구 온전`, c?.on && e?.on && a.over <= 0 && !a.spill.length && !raw(a.t) && (lang === 'ko' || !/[가-힣]/.test(a.t.replace(/«[^»]*»/g, ''))), { over: a?.over, spill: a?.spill, t: a?.t });
        if (SHOT) await p.screenshot({ path: `${SHOT}/two-${lang}-${w}.png`, fullPage: true });
      }
    }
    await q("UPDATE users SET language='ko' WHERE id=?", [u.id]); await setLang(p, 'ko'); await p.setViewport({ width: 1440, height: 900 });

    // ② 새 기기 — 비밀번호만으로는 안 열린다
    const n1 = await open(); await typeLogin(n1, u); await wait(n1, 'second-factor'); ok('패스키가 있으면 패스키를 먼저 권한다', await n1.$eval(T('second-factor'), (e) => e.dataset.method) === 'passkey'); await click(n1, 'second-factor-to-totp'); await wait(n1, 'second-factor-code');
    ok('새 기기 — 비밀번호 뒤 두 번째 확인 · 로그인 안 됨', /\/login/.test(n1.url()) && await n1.evaluate(async () => (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).status) === 401);
    await measure(n1, '두 번째 확인', T('second-factor'), 'second'); await n1.setViewport({ width: 1440, height: 900 }); await setLang(n1, 'ko');
    await n1.reload({ waitUntil: 'domcontentloaded' }); ok('새로고침해도 두 번째 확인이 이어진다', !!(await wait(n1, 'second-factor-to-totp', 15000).catch(() => null))); await click(n1, 'second-factor-to-totp');
    await put(n1, 'second-factor-code', '000000'); await click(n1, 'second-factor-submit'); ok('틀린 숫자 — 까닭 · 화면 유지', /맞지 않거나/.test((await wait(n1, 'second-factor-error').then(() => see(n1, T('second-factor-error'))))?.t || ''));
    await fresh(u.id); await put(n1, 'second-factor-code', now(secret)); await click(n1, 'second-factor-submit');
    ok('인증 앱 숫자로 들어감', await until(async () => !/\/login/.test(n1.url()), 12000), n1.url());
    const n2 = await open(); await typeLogin(n2, u); await click(n2, 'second-factor-to-recovery_code'); await click(n2, 'second-factor-trust'); await put(n2, 'second-factor-code', codes[0]); await n2.keyboard.press('Enter');
    ok('복구 코드로 들어감', await until(async () => !/\/login/.test(n2.url()), 12000), n2.url());
    await n2.evaluate(() => fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })); await typeLogin(n2, u);
    ok('«30일 동안 다시 묻지 않기» 기기 — 다음엔 바로', await until(async () => !/\/login/.test(n2.url()), 12000), n2.url());

    const ec = await open(); await b.goto(ec, '/login'); await click(ec, 'login-mode-code'); await ec.waitForSelector('input[type="email"]'); await ec.type('input[type="email"]', u.email); await ec.keyboard.press('Enter');
    const mailed = await until(async () => { const m = [...fs.readFileSync(LOG, 'utf8').matchAll(/\[DEV-LOGIN-CODE\][^\n]*code=(\d{6})/g)]; return m.length ? m[m.length - 1][1] : null; }, 6000);
    await ec.waitForSelector('input[autocomplete="one-time-code"]'); await ec.type('input[autocomplete="one-time-code"]', String(mailed)); await ec.keyboard.press('Enter');
    ok('이메일 코드로 들어와도 두 번째 확인', !!(await wait(ec, 'second-factor-to-totp').catch(() => null)), { mailed, t: await ec.evaluate(() => document.body.innerText.slice(0, 200)) });
    await click(ec, 'second-factor-to-totp'); await fresh(u.id); await put(ec, 'second-factor-code', now(secret)); await click(ec, 'second-factor-submit'); ok('이메일 코드 + 인증 앱으로 들어감', await until(async () => !/\/login/.test(ec.url()), 12000), ec.url());

    for (const x of [n1, n2, ec]) await x.browser().close().catch(() => {});   // 창을 쌓아 두지 않는다(메모리 몫)

    // ③ 패스키 — 처음부터 패스키로 · 본인 확인
    await p.evaluate(() => fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })); await b.goto(p, '/login'); await click(p, 'login-passkey');
    ok('패스키만으로 로그인', await until(async () => !/\/login/.test(p.url()), 12000), { url: p.url(), t: await p.evaluate(() => document.body.innerText.slice(0, 200)) });
    await q('UPDATE login_devices SET step_up_at = NULL WHERE user_id=?', [u.id]); await b.goto(p, '/profile/security'); await click(p, 'codes-new'); await wait(p, 'step-up-submit', 5000).catch(() => {});
    const su = await see(p, T('step-up-dialog')); ok('본인 확인 — 패스키가 먼저 · 비밀번호는 없다', su?.on && /패스키|지문/.test(su.t) && !(await p.$(T('step-up-to-password'))) && !!(await p.$(T('step-up-to-totp'))), su); if (SHOT) await p.screenshot({ path: `${SHOT}/stepup2.png` });
    await click(p, 'step-up-submit'); ok('패스키로 확인되고 새 코드가 보인다', !!(await until(async () => (await p.$$('[data-testid="codes-list"] code')).length === 10)));
    await dlgBtn(p, '^취소$'); await b.sleep(400);

    // ④ 휴대폰을 잃어버림 — 대표에게 요청 → 대표 확인 → 기다림 → 72시간 뒤 풀기
    const own = await mk('own'); const bz = await M.Business.create({ name: '[확인용] 되찾기', slug: `sfui-${Date.now()}`, owner_id: own.id }); biz.push(bz.id); await join(own, bz.id, 'owner'); await join(own);
    const v = await mk('lost'); await join(v, bz.id); await q('UPDATE users SET two_factor_on_at=NOW() WHERE id=?', [v.id]); await q('INSERT INTO user_totp (user_id, secret_enc, confirmed_at, created_at, updated_at) SELECT ?, secret_enc, confirmed_at, NOW(), NOW() FROM user_totp WHERE user_id=?', [v.id, u.id]);
    const r = await open(); await typeLogin(r, v); await click(r, 'second-factor-lost'); await wait(r, 'recovery-send-login'); await measure(r, '되찾기 안내', T('account-recovery'), 'recovery'); await r.setViewport({ width: 1440, height: 900 }); await setLang(r, 'ko');
    await click(r, 'recovery-send-login'); await wait(r, 'recovery-code'); await put(r, 'recovery-code', await codeFor('RECOVERY-LOGIN', v.id)); await click(r, 'recovery-check'); await wait(r, 'recovery-ask');
    ok('대표가 확인한다고 워크스페이스 이름까지 말한다', /«\[확인용\] 되찾기» 대표/.test((await see(r, T('account-recovery'))).t)); await click(r, 'recovery-ask');
    ok('요청 뒤 — 기다리는 중', !!(await until(() => r.$('[data-testid="account-recovery"][data-state="need_owner"]')))); if (SHOT) await r.screenshot({ path: `${SHOT}/recovery-wait.png` });
    const o = await open(); await b.login(o, { email: own.email, password: PW }); await o.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true }); await b.goto(o, '/profile/security'); await wait(o, 'recovery-ask');
    const as = await see(o, T('recovery-asks')); ok('대표 화면(폰) — 누구의 요청인지 · 넘침 없음', as?.on && as.over <= 0 && !as.spill.length && !raw(as.t) && /요청 \d{4}/.test(as.t), as); if (SHOT) await o.screenshot({ path: `${SHOT}/owner.png`, fullPage: true });
    await click(o, 'recovery-approve'); ok('확인창이 전화·얼굴로 확인했는지 묻는다', /전화나 얼굴로/.test(await until(() => o.evaluate(() => document.querySelector('[role="dialog"]')?.innerText || '')))); await dlgBtn(o, '^본인 확인했습니다$'); await put(o, 'step-up-input', PW); await click(o, 'step-up-submit');
    ok('대표 확인 → 72시간 기다림', !!(await until(async () => (await M.AccountRecoveryRequest.findOne({ where: { user_id: v.id } })).ready_at)) && !!(await until(() => o.evaluate(() => /부터 본인이 풀 수 있습니다/.test(document.body.innerText)))));
    await q('UPDATE account_recovery_requests SET ready_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE user_id=?', [v.id]);
    await r.evaluate(() => sessionStorage.clear());   // 사흘 뒤 새 창
    await typeLogin(r, v); await click(r, 'second-factor-lost');
    if (await until(() => r.$(T('recovery-send-login')), 3000)) { const [[c0]] = [[fs.readFileSync(LOG, 'utf8').split('[DEV-RECOVERY-LOGIN]').length]]; await click(r, 'recovery-send-login'); await wait(r, 'recovery-code'); await until(async () => fs.readFileSync(LOG, 'utf8').split('[DEV-RECOVERY-LOGIN]').length > c0); await put(r, 'recovery-code', await codeFor('RECOVERY-LOGIN', v.id)); await click(r, 'recovery-check'); }
    await wait(r, 'recovery-release'); if (SHOT) await r.screenshot({ path: `${SHOT}/recovery-ready.png` }); await click(r, 'recovery-release');
    ok('72시간 뒤 본인이 풀고 로그인', await until(async () => !/\/login/.test(r.url()), 12000) && !(await M.User.findByPk(v.id)).two_factor_on_at, r.url());

    for (const x of [p, o]) await x.browser().close().catch(() => {});

    // ⑤ 멈추기 링크 · 시간이 지난 표식
    await b.goto(r, `/security-stop-recovery/${'0'.repeat(64)}`); ok('없는 멈추기 링크 — 만료 안내', !!(await until(() => r.$('[data-testid="security-link"][data-state="expired"]'))));
    await M.AccountRecoveryRequest.destroy({ where: { user_id: v.id } }); const tok = crypto.randomBytes(32).toString('hex');
    await q('UPDATE users SET two_factor_on_at=NOW() WHERE id=?', [v.id]); const rq = await M.AccountRecoveryRequest.create({ user_id: v.id, status: 'waiting', path: 'owner', approvals: [], ready_at: new Date(Date.now() + 3600e3), expires_at: new Date(Date.now() + 7200e3) }).catch((e) => { console.log('되찾기 행', e.message); return null; });
    await M.AccountSecurityToken.create({ user_id: v.id, kind: 'recovery_cancel', payload: { request_id: rq?.id }, token_hash: crypto.createHash('sha256').update(tok).digest('hex'), expires_at: new Date(Date.now() + 3600e3) });
    await r.browser().close().catch(() => {}); const st = await open();   // 메일을 연 창 — 로그인하지 않은 채
    await b.goto(st, `/security-stop-recovery/${tok}`); await wait(st, 'security-link-run'); await measure(st, '멈추기 링크', T('security-link'), 'stop'); await setLang(st, 'ko'); await st.setViewport({ width: 1440, height: 900 }); await click(st, 'security-link-run');
    ok('누르면 멈춘다', !!(await until(() => st.$('[data-testid="security-link"][data-state="done"]'))) && (await M.AccountRecoveryRequest.findOne({ where: { user_id: v.id }, raw: true })).status === 'cancelled');
    const ex = await open(); await b.goto(ex, `/login#sf=${'a'.repeat(64)}`); ok('없는·지난 표식 — 처음부터 안내 · 주소에 안 남음', !!(await until(() => ex.evaluate(() => /확인 시간이 지났습니다|took too long/.test(document.body.innerText) && !location.hash))), ex.url());

    // ⑥ 꺼진 회사 사람 — 종전 그대로
    const y = await mk('off'); await join(y, 7); const f = await open(); await typeLogin(f, y); ok('꺼진 사람 — 권하지 않고 바로 들어감', await until(async () => !/\/login/.test(f.url()), 12000), f.url());
    const z = await mk('later'); await join(z); const g = await open(); await typeLogin(g, z); await click(g, 'two-factor-nudge-later'); ok('«나중에» → 그대로 들어감', await until(async () => !/\/login/.test(g.url()), 12000), g.url());
    await g.evaluate(() => fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })); await typeLogin(g, z); ok('다음 로그인에는 다시 묻지 않는다', await until(async () => !/\/login/.test(g.url()), 12000), g.url());
    ok('화면 오류 0', errs.length === 0, errs.slice(0, 3));
  } catch (e) { ok('중단', false, e.stack); if (SHOT) for (const [i, x] of brs.entries()) { const pg = (await x.pages().catch(() => [])).pop(); await pg?.screenshot({ path: `${SHOT}/stop-${i}.png` }).catch(() => {}); } } finally {
    for (const x of brs) await x.close().catch(() => {});
    try { pm2(['delete', NAME]); } catch (e) { console.log('시험 서버 지우기', e.message); }
    web.close();
    for (const id of made) {
      for (const t of ['conversation_participants', 'account_recovery_requests', 'second_factor_attempts', 'user_passkeys', 'user_totp', 'user_recovery_codes', 'user_backup_emails', 'login_devices', 'account_security_tokens', 'step_up_attempts', 'login_codes', 'refresh_tokens', 'api_tokens', 'notifications', 'business_members', 'oauth_connections', 'audit_logs']) await q(`DELETE FROM ${t} WHERE user_id = ?`, [id]).catch((e) => console.log('정리', t, e.message));
    }
    for (const id of biz) await q('DELETE FROM businesses WHERE id = ?', [id]).catch((e) => console.log('정리 businesses', e.message));
    for (const id of made) await q('DELETE FROM users WHERE id = ?', [id]).catch((e) => console.log('정리 users', id, e.message));
  }
  console.log(bad ? `FAIL ${n - bad}/${n}` : `PASS ${n}/${n}`); process.exit(bad ? 1 : 0);
};

// run.js 안에서는 따로 띄운다 — 여는 주소(E2E_BASE)가 달라 같은 프로세스의 하니스를 쓸 수 없다
if (require.main === module) main();
else {
  module.exports = { name: '계정 보안 화면·본인 확인·보안 메일 링크 (3폭 ko/en)', run: () => new Promise((done) => {
    require('child_process').execFile(process.execPath, [__filename], { cwd: ROOT, timeout: 300000, killSignal: 'SIGTERM' }, (e, out) => {
      const rows = String(out).split('\n').filter((l) => /^[✅❌]/u.test(l)).map((l) => ({ name: l.slice(2), fail: l.startsWith('❌') ? 1 : 0, details: [] }));
      done(rows.length && (!e || rows.some((r) => r.fail)) ? rows : [...rows, { name: '시험이 끝까지 돌았다', fail: 1, details: [String(e && e.message)] }]);
    });
  }) };
}
