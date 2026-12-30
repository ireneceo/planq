// «보안» 화면·본인 확인 창·보안 메일 링크 — 3폭 × ko/en (docs/ACCOUNT_SECURITY_DESIGN.md 2-6)
//   스위치를 켠 서버를 따로(3096) 잠깐 띄우고, 빌드 폴더 + 그 서버를 잇는 중계(3097)로 연다 — 개발 서버·다른 시험에 영향 0.
//   시험 계정은 워크스페이스 6 에 만들고 끝나면 지운다. 실행: node scripts/e2e/account-security-canary.js   (SHOT_DIR=… 화면 저장)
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
const NAME = `planq-check-accsec-ui-${API}`; const LOG = `${process.env.CLAUDE_JOB_DIR || require('os').tmpdir()}/accsec-ui.log`;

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

const made = []; const brs = [];
const main = async () => {
  fs.rmSync(LOG, { force: true });
  const pm2 = (a) => execFileSync('pm2', a, { cwd: B, stdio: 'pipe', env: { ...process.env, PORT: String(API), BIND_HOST: '127.0.0.1', PLANQ_CRON_DISABLED: '1', ACCOUNT_SECURITY_STAGE: '1', ACCOUNT_SECURITY_WORKSPACE_IDS: String(WS) } });
  pm2(['start', 'server.js', '--name', NAME, '--no-autorestart', '--output', LOG, '--error', LOG]);
  await new Promise((r) => { web.listen(WEB, '127.0.0.1', r); });
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const mk = async (tag, member = true, extra = {}) => {
    const u = await M.User.create({ email: `accsec-${tag}-${Date.now()}@test.planq.kr`, name: '[확인용] 보안', password_hash: await bcrypt.hash(PW, 8), language: 'ko', status: 'active', platform_role: 'user', email_verified_at: new Date(), terms_version: ps.t, terms_accepted_at: new Date(), privacy_version: ps.p, privacy_accepted_at: new Date(), ...extra });
    made.push(u.id); if (member) await M.BusinessMember.create({ business_id: WS, user_id: u.id, role: 'member', joined_at: new Date(), name: '[확인용] 보안' });
    return u;
  };
  const errs = [];
  const open = async (u, mobile) => { const L = await b.launch(); brs.push(L.browser); L.page.on('pageerror', (e) => errs.push(e.message)); if (mobile) await L.page.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true }); if (u) await b.login(L.page, { email: u.email, password: PW }); return L.page; };
  const see = (page, s) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 30)); return { on: r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && !!p && (e.contains(p) || p.contains(e)), t: (e.innerText || '').replace(/\n+/g, ' | '), over: document.documentElement.scrollWidth - innerWidth, spill: [...e.querySelectorAll('button')].filter((x) => { const q0 = document.createRange(); q0.selectNodeContents(x); const w = q0.getBoundingClientRect(); const o = x.getBoundingClientRect(); return o.width > 0 && (w.left < o.left - 1 || w.right > o.right + 1); }).map((x) => x.innerText) }; }, s);
  const raw = (t) => /(security|stepUp|securityLink|nav)\.[a-zA-Z]|\{\{|undefined|NaN|\[object/.test(t || '');
  const until = async (fn, ms = 9000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return v; await b.sleep(250); } };
  try {
    for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`http://127.0.0.1:${API}/api/health`)).ok) break; } catch { /* 아직 */ } await b.sleep(500); }
    const u = await mk('a'); const page = await open(u);

    // ① 3폭 × 두 언어
    for (const lang of ['ko', 'en']) {
      await q('UPDATE users SET language=? WHERE id=?', [lang, u.id]); await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang);
      for (const [nm, w, h, m] of VP) {
        await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await b.goto(page, '/profile/security');
        await page.waitForSelector(T('security-device'), { timeout: 15000 }).catch(() => {});
        const parts = {}; for (const s of ['security-login', 'security-backup-email', 'security-devices', 'security-log', 'security-email', 'security-password']) parts[s] = await see(page, T(s));
        const all = await see(page, T('security-page'));
        ok(`${lang} ${nm} — 네 칸·단추 보임 · 넘침 없음 · 문구 온전`, Object.values(parts).every((p) => p?.on) && all?.over <= 0 && !all.spill.length && !raw(all?.t) && (lang === 'ko' || !/[가-힣]/.test((all?.t || '').replace(/«[^»]*»/g, ''))), { parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v?.on])), over: all?.over, t: all?.t });
        if (SHOT) await page.screenshot({ path: `${SHOT}/sec-${lang}-${w}.png`, fullPage: true });
      }
    }
    await q("UPDATE users SET language='ko' WHERE id=?", [u.id]); await page.evaluate(() => localStorage.setItem('i18nextLng', 'ko'));
    await b.goto(page, '/profile/security');
    ok('메뉴 «보안»', await page.evaluate(() => [...document.querySelectorAll('a[href="/profile/security"]')].some((a) => a.getBoundingClientRect().width > 0 && /보안/.test(a.innerText))));

    // ② 다른 기기 끊기 — 끊긴 창이 새로고침 없이 로그인 화면으로
    const p2 = await open(u); await b.goto(p2, '/profile');
    ok('(대조) 두 번째 창은 로그인된 채', /\/profile/.test(p2.url()), p2.url());
    await b.goto(page, '/profile/security'); await page.waitForSelector(T('security-revoke'));
    ok('기기 2개 · 지금 기기 표시 1개', (await page.$$(T('security-device'))).length === 2 && (await page.$$(`${T('security-device')}[data-current]`)).length === 1);
    const clickText = (pg, re) => pg.evaluate((s) => { const x = [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].filter((e) => new RegExp(s).test(e.innerText.trim())).pop(); if (x) x.click(); return !!x; }, re);
    await page.click(T('security-revoke')); await b.sleep(400);
    ok('확인창이 어느 기기인지 말한다', /Chrome/.test(await page.evaluate(() => document.querySelector('[role="dialog"],[role="alertdialog"]')?.innerText || '')));
    ok('확인창에서 로그아웃', await clickText(page, '^로그아웃$'));
    ok('끊긴 창 — 10초 안에 로그인 화면 + 까닭', await until(() => p2.evaluate(() => /\/login/.test(location.pathname + location.search) && /다른 기기에서 이 기기를 로그아웃/.test(document.body.innerText)), 12000), p2.url());
    ok('내 창은 그대로 · 기기 1개', await until(async () => (await page.$$(T('security-device'))).length === 1) && /security/.test(page.url()));

    // ③ 본인 확인 창 — 취소 · 틀림 · 맞음 · 10분 안 다시 안 물음
    const calls = []; const at = []; page.on('response', (r) => { if (/step-up|password\/change/.test(r.url())) calls.push(`${r.url().split('/').pop()}:${r.status()}`); });
    const openPw = async () => { await page.click(T('security-password')); await page.waitForSelector('#pw-new'); await b.sleep(200); at.push(await page.evaluate(() => document.activeElement.id)); await page.type('#pw-new', 'NewPass!2345'); await page.type('#pw-again', 'NewPass!2345'); await page.click(T('pw-change-submit')); };
    await openPw(); await page.waitForSelector(T('step-up-input'), { timeout: 8000 }).catch(() => {});
    const dlg = await see(page, T('step-up-dialog')); ok('본인 확인 창이 비밀번호 창 위에 뜬다', dlg?.on && /비밀번호를 바꾸기 전에/.test(dlg.t) && !raw(dlg.t), dlg);
    if (SHOT) await page.screenshot({ path: `${SHOT}/stepup.png` });
    await b.sleep(200); at.push(await page.evaluate(() => document.activeElement.id)); ok('창이 열리면 입력칸에 초점(×가 아니라)', at.join() === 'pw-new,step-up-input', at);
    await page.type(T('step-up-input'), 'wrong-one'); await page.click(T('step-up-submit'));
    ok('틀리면 까닭 · 창 유지', await until(async () => /맞지 않습니다/.test((await see(page, T('step-up-error')))?.t || '')));
    await clickText(page, '^취소$'); await b.sleep(500);
    ok('취소하면 진행 안 함 · 까닭 표시', /본인 확인을 하지 않아/.test(await page.evaluate(() => document.body.innerText)) && await bcrypt.compare(PW, (await M.User.findByPk(u.id)).password_hash));
    await page.click(T('pw-change-submit')); await page.waitForSelector(T('step-up-input')); await page.type(T('step-up-input'), PW); await page.keyboard.press('Enter');
    const changed = await until(async () => bcrypt.compare('NewPass!2345', (await M.User.findByPk(u.id)).password_hash));
    ok('맞으면 원래 요청이 이어져 비밀번호가 바뀐다', changed, changed ? '' : { dialog: (await see(page, T('step-up-dialog')))?.t, typed: await page.$eval(T('step-up-input'), (e) => e.value.length).catch(() => null), want: PW.length, calls });
    ok('바꾼 뒤에도 로그인 유지 · 알림 문구', await until(() => page.evaluate(() => /비밀번호를 바꿨습니다/.test(document.body.innerText))) && /security/.test(page.url()));
    await page.reload({ waitUntil: 'domcontentloaded' }); ok('새로고침해도 유지', !!(await until(() => page.$(T('security-device')))));

    // ④ 폰 폭 확인 창 · 옛 자리 안내 · 메일 링크
    const v = await mk('b'); const m = await open(v, true); await b.goto(m, '/profile/security'); await m.waitForSelector(T('security-password'));
    await m.click(T('security-password')); await m.waitForSelector('#pw-new'); await m.type('#pw-new', 'NewPass!2345'); await m.type('#pw-again', 'NewPass!2345'); await m.click(T('pw-change-submit')); await m.waitForSelector(T('step-up-submit'), { timeout: 8000 }).catch(() => {});
    await b.sleep(500); const mb = await see(m, T('step-up-submit')); ok('폰 — 확인 단추가 화면 안', mb?.on && mb.over <= 0, mb); if (SHOT) await m.screenshot({ path: `${SHOT}/stepup-phone.png` });
    await b.goto(m, '/profile'); ok('내 프로필 예비 이메일 자리 = 보안에서 바꾸기', !!(await see(m, T('profile-to-security')))?.t);
    const tok = crypto.randomBytes(32).toString('hex');
    await M.AccountSecurityToken.create({ user_id: v.id, kind: 'not_me', payload: { login_method: 'google' }, token_hash: crypto.createHash('sha256').update(tok).digest('hex'), expires_at: new Date(Date.now() + 3600e3) });
    const anon = await open(null, true); await b.goto(anon, `/security-not-me/${tok}`); await anon.waitForSelector(T('security-link-run'), { timeout: 8000 }).catch(() => {});
    await b.sleep(300); const card = await see(anon, T('security-link')); ok('메일 링크 — 여는 것만으로는 그대로 · 단추 글자 안 넘침', card?.on && !card.spill.length && !raw(card.t) && card.over <= 0 && !(await M.AccountSecurityToken.findOne({ where: { user_id: v.id, kind: 'not_me' }, order: [['id', 'DESC']] })).used_at, card);
    ok('구글로 들어왔으면 구글 비밀번호부터라고 말한다', /Google/.test((await see(anon, T('security-link-first')))?.t || ''));
    if (SHOT) await anon.screenshot({ path: `${SHOT}/notme.png` });
    await anon.click(T('security-link-run')); ok('누르면 잠기고 폰 창도 로그인 화면으로', await until(async () => (await anon.$eval(T('security-link'), (e) => e.dataset.state)) === 'done') && await until(() => m.evaluate(() => /\/login/.test(location.pathname)), 12000), m.url());
    await b.goto(anon, `/security-undo-email/${'0'.repeat(64)}`); ok('없는 링크 — 만료 안내', await until(async () => (await anon.$eval(T('security-link'), (e) => e.dataset.state)) === 'expired'));

    // ⑤ 꺼진 사람 — 종전 그대로
    const y = await mk('off', false); await M.BusinessMember.create({ business_id: 7, user_id: y.id, role: 'member', joined_at: new Date(), name: '[확인용]' }); const o = await open(y); await b.goto(o, '/profile');
    ok('꺼진 사람 — 메뉴 없음 · 옛 자리 그대로', await o.evaluate(() => !document.querySelector('a[href="/profile/security"]')) && !(await o.$(T('profile-to-security'))));
    await b.goto(o, '/profile/security'); ok('꺼진 사람이 주소로 와도 프로필로', await until(() => o.evaluate(() => location.pathname === '/profile')), o.url());
    ok('화면 오류 0', errs.length === 0, errs.slice(0, 3));
  } catch (e) { ok('중단', false, e.stack); } finally {
    for (const x of brs) await x.close().catch(() => {});
    try { pm2(['delete', NAME]); } catch (e) { console.log('시험 서버 지우기', e.message); }
    web.close();
    for (const id of made) {
      for (const t of ['login_devices', 'account_security_tokens', 'step_up_attempts', 'login_codes', 'refresh_tokens', 'api_tokens', 'notifications', 'business_members', 'oauth_connections', 'audit_logs']) await q(`DELETE FROM ${t} WHERE user_id = ?`, [id]).catch((e) => console.log('정리', t, e.message));
      await q('DELETE FROM users WHERE id = ?', [id]).catch((e) => console.log('정리 users', id, e.message));
    }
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
