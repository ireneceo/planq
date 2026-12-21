// canary-desktop-wsswitch — 데스크탑 앱 Ctrl/Cmd+1~9 워크스페이스 바로 전환을 실제 앱을 띄워 잰다 (2026-12-21)
//   Irene «워크스페이스별로 따로 열어둘 수 있으면 … 왔다갔다 불편» → 전용 창 보류 · 단축키만(docs/DESKTOP_WORKSPACE_WINDOWS_DESIGN.md 끝).
//   W1 스위처 목록에 단축키 표시(Ctrl+1 …) — 데스크탑 앱에서만
//   W2 Ctrl+<다른 워크스페이스 번호> → 정본(/me)이 그 워크스페이스 · 화면이 다시 뜸
//   W3 입력칸에 커서가 있어도 Ctrl+<원래 번호> → 원래 워크스페이스로 돌아옴
//   W4 Ctrl+<없는 번호> → 아무 일 없음
//   대조군 W′ — 보통 크롬에서는 Ctrl+<다른 번호> 를 눌러도 정본 그대로 · 단축키 표시 없음(브라우저 탭 이동 키를 빼앗지 않는다)
//   끝에 시험 계정(owner)의 정본 워크스페이스를 원래대로 돌린다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
require('./lib/gate-header');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');

const ORIGIN = 'https://dev.planq.kr';
const API = 'http://localhost:3003';
const DESKTOP = '/opt/planq/desktop';
const PORT = 9333 + Math.floor(Math.random() * 500);
const BIZ = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as) {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 60000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function waitFor(fn, ms = 15000, step = 300) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > until) return null;
    await sleep(step);
  }
}
async function ownerToken() {
  const j = await (await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode('owner') }) })).json();
  return j.data.token;
}
async function me(tok) {
  const j = await (await fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${tok}` } })).json();
  const u = j.data || {};
  const list = u.workspaces || [];
  return { list: list.map((w) => w.business_id), active: (list.find((w) => w.is_active) || {}).business_id || null };
}
async function switchTo(tok, id) {
  await fetch(`${API}/api/auth/switch-workspace`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ business_id: id }) });
}
const press = async (page, digit) => {
  await page.keyboard.down('Control');
  await page.keyboard.press(`Digit${digit}`);
  await page.keyboard.up('Control');
};
const hintTexts = (page) => page.evaluate(async () => {
  const trig = document.querySelector('[data-testid="ws-switcher-trigger"]');
  if (!trig) return null;
  trig.click();
  await new Promise((r) => setTimeout(r, 400));
  const out = [...document.querySelectorAll('[data-testid^="ws-switcher-item-"]')].map((b) => (b.textContent || '').match(/(Ctrl\+\d|⌘\d)/)?.[0] || '');
  trig.click();
  return out;
});

async function run() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg || ''] }); console.log(`${ok ? '✅' : '❌'} ${name} ${msg || ''}`); };
  const tok = await ownerToken();
  const start = await me(tok);
  if (start.list.length < 2) { push('시험 계정 워크스페이스 2개 이상', false, JSON.stringify(start)); return results; }
  const homeId = start.active || start.list[0];
  const homeIdx = start.list.indexOf(homeId);
  const otherIdx = homeIdx === 0 ? 1 : 0;
  const otherId = start.list[otherIdx];

  const electronBin = path.join(DESKTOP, 'node_modules', 'electron', 'dist', 'electron');
  const child = spawn('xvfb-run', ['-a', '-s', '-screen 0 1920x1080x24', electronBin, DESKTOP, `--remote-debugging-port=${PORT}`, '--no-sandbox'], {
    env: { ...process.env, PLANQ_DESKTOP_TEST: '1', PLANQ_DESKTOP_ORIGIN: ORIGIN, ELECTRON_ENABLE_LOGGING: '0' },
    stdio: ['ignore', 'ignore', 'pipe'], detached: true,
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-8000); });
  let browser = null;
  try {
    browser = await waitFor(() => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }), 40000, 1000);
    if (!browser) { push('앱 실행·CDP 연결', false, stderr.slice(-400)); return results; }
    const page = await waitFor(async () => (await browser.pages()).find((p) => p.url().startsWith(ORIGIN)), 20000);
    if (!page) { push('메인 창이 출처를 띄움', false, ''); return results; }
    await sleep(2500);
    const login = await page.evaluate(async (code) => (await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Client-Kind': 'desktop' }, body: JSON.stringify({ code }) })).status, devCode('owner'));
    await switchTo(tok, homeId);
    await page.goto(`${ORIGIN}/talk`, { waitUntil: 'domcontentloaded' });
    await waitFor(() => page.evaluate(() => !!document.querySelector('[data-testid="ws-switcher-trigger"]')), 20000, 500);
    await sleep(2000);
    push('로그인(dev-login owner)', login === 200, `status ${login}`);

    // W1 단축키 표시
    const hints = await hintTexts(page);
    push('W1 스위처 목록에 단축키 표시(Ctrl+1…)', Array.isArray(hints) && hints[0] === 'Ctrl+1' && hints[1] === 'Ctrl+2', JSON.stringify(hints));

    // W2 다른 워크스페이스로
    await page.bringToFront();
    await page.mouse.click(5, 300).catch(() => {});
    await press(page, otherIdx + 1);
    const moved = await waitFor(async () => ((await me(tok)).active === otherId ? true : null), 15000, 500);
    await sleep(4000);
    push(`W2 Ctrl+${otherIdx + 1} → 정본 ${otherId}`, !!moved, JSON.stringify({ from: homeId, now: (await me(tok)).active, url: page.url() }));

    // W3 입력칸에 커서가 있어도 원래로
    await waitFor(() => page.evaluate(() => !!document.querySelector('[data-testid="ws-switcher-trigger"]')), 20000, 500);
    await page.evaluate(() => { const i = document.createElement('input'); i.id = '__pq_w3'; document.body.appendChild(i); i.focus(); });
    await press(page, homeIdx + 1);
    const back = await waitFor(async () => ((await me(tok)).active === homeId ? true : null), 15000, 500);
    await sleep(4000);
    push(`W3 입력칸 포커스 중 Ctrl+${homeIdx + 1} → 원래 ${homeId}`, !!back, JSON.stringify({ now: (await me(tok)).active }));

    // W4 없는 번호
    await waitFor(() => page.evaluate(() => !!document.querySelector('[data-testid="ws-switcher-trigger"]')), 20000, 500);
    const urlBefore = page.url();
    if (start.list.length < 9) {
      await press(page, start.list.length + 1);
      await sleep(2500);
      push(`W4 Ctrl+${start.list.length + 1}(없는 번호) → 그대로`, (await me(tok)).active === homeId && page.url() === urlBefore, page.url());
    }
  } catch (e) {
    push('desktopws 카나리 실행', false, `${e && e.message} · ${stderr.slice(-300)}`);
  } finally {
    try { if (browser) await browser.disconnect(); } catch { /* */ }
    try { child.kill('SIGTERM'); } catch { /* */ }
    await sleep(500);
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* */ }
    await switchTo(tok, homeId).catch(() => {});
  }
  return results;
}

/** 대조군 W′ — 보통 크롬에서는 단축키가 꺼져 있다(표시 없음 · 정본 그대로) */
async function runControl() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg || ''] }); console.log(`${ok ? '✅' : '❌'} ${name} ${msg || ''}`); };
  const tok = await ownerToken();
  const start = await me(tok);
  const homeId = start.active || start.list[0];
  const otherIdx = start.list.indexOf(homeId) === 0 ? 1 : 0;
  const { launch } = require('./lib/browser');
  const { browser, page } = await launch();
  try {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${ORIGIN}/login`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(async (code) => { await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }); }, devCode('owner'));
    await page.goto(`${ORIGIN}/talk`, { waitUntil: 'domcontentloaded' });
    await waitFor(() => page.evaluate(() => !!document.querySelector('[data-testid="ws-switcher-trigger"]')), 20000, 500);
    await sleep(2000);
    const hints = await hintTexts(page);
    await press(page, otherIdx + 1);
    await sleep(4000);
    const now = (await me(tok)).active;
    push('W′ 대조군 — 보통 크롬: 표시 없음 · Ctrl+숫자로 정본 안 바뀜', Array.isArray(hints) && hints.every((h) => !h) && now === homeId, JSON.stringify({ hints, now, homeId }));
  } catch (e) {
    push('W′ 대조군 실행', false, e && e.message);
  } finally { await browser.close(); await switchTo(tok, homeId).catch(() => {}); }
  return results;
}

module.exports = { run: async () => [...(await run()), ...(await runControl())], name: 'desktopws' };

if (require.main === module) {
  module.exports.run().then((r) => {
    const fail = r.filter((x) => x.fail).length;
    console.log(fail ? `FAIL ${fail}` : 'PASS');
    process.exit(fail ? 1 : 0);
  });
}
