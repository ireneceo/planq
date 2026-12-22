// scripts/e2e/canary-editor-mount.js — 편집기를 처음 그릴 때 «없앤 편집기» 를 만져 화면이 죽지 않는가 (2026-12-22)
//
//   밤 순찰 12-21: Q note «새 메모» → «Cannot read properties of null (reading 'commands')» 오류 화면(데스크탑·아이패드).
//   ① React 는 «불러오는 중» 이 뜬 지 300ms 안에 조각이 오면 화면 반영을 미룬다 ② 그 사이 TipTap useEditor 가 «1ms 안에 안 붙었다» 며
//   편집기를 없앤다 ③ 미뤄 둔 반영이 그대로 나가면 옛 편집기를 붙든 PostEditor 의 값 맞추기 효과가 null 인 commands 를 불러 죽는다
//   (TipTap 3.35 부터 · 8e3daf181). 보통은 ②③ 사이에 다른 갱신이 끼어 살아나서, 자연 재현은 8번 중 1번이었다.
//   → ② 직후 미뤄 둔 반영을 바로 내보내 그 순간을 매번 만든다.
//   ① 지금 빌드: 메모 편집기가 뜨고 글이 쳐진다 · 오류 화면 0
//   ② 대조군: 빌드 조각에서 isDestroyed 거름만 빼면 죽는다 — 안 죽으면 이 검사가 아무것도 안 잰 것
//   저장은 막는다(DB 쓰기 0).
const fs = require('fs');
const path = require('path');
const { launch, login, goto, sleep } = require('./lib/browser');

const ASSETS = '/opt/planq/dev-frontend-build/assets';

async function openMemo(browser, { strip }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errs = [];
  let stripped = 0;
  try {
    await page.setViewport({ width: 1440, height: 900 });
    await login(page);
    page.on('console', (m) => { if (/\[ErrorBoundary\]/.test(m.text())) errs.push(m.text().replace(/\s+/g, ' ').slice(0, 140)); });
    await page.evaluateOnNewDocument(() => {
      const st = window.setTimeout.bind(window); const ct = window.clearTimeout.bind(window);
      let seq = 0; let held = null;   // React 가 미뤄 둔 반영(bind 된 함수 · 10~300ms)
      window.setTimeout = (f, d, ...a) => {
        if (d === 1 && typeof f === 'function') {
          const my = ++seq;   // 이 편집기를 그린 «뒤» 에 미뤄진 반영만 — 앞의 것은 다른 화면의 반영이다
          return st(() => { f(...a); if (held && held.seq >= my && document.querySelector('[data-pq-editor-wrap]') === null) { const h = held; held = null; ct(h.id); window.__pqKilled = (window.__pqKilled || 0) + 1; h.f(); } }, 1);
        }
        const id = st(f, d, ...a);
        if (d > 10 && d < 300 && typeof f === 'function' && /\[native code\]/.test(Function.prototype.toString.call(f))) held = { f: () => f(...a), id, seq };
        return id;
      };
      window.clearTimeout = (id) => { if (held && held.id === id) held = null; return ct(id); };
    });
    await page.setBypassServiceWorker(true);   // 안 하면 서비스 워커 보관본이 실행돼 대조군이 «고친 코드» 로 돈다(실측)
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (/\/assets\/PostEditor-[^/]+\.js$/.test(u.pathname)) {
        const src = fs.readFileSync(path.join(ASSETS, path.basename(u.pathname)), 'utf8');
        // 두 판 모두 디스크에서 바로 준다(300ms 안에 와야 반영이 미뤄진다). 대조군만 거름을 뺀다
        const out = !strip ? src : src.replace(/if\(!([\w$]+)\|\|\1\.isDestroyed\)/g, (_m, v) => { stripped++; return `if(!${v})`; });
        return r.respond({ status: 200, contentType: 'application/javascript', body: out });
      }
      if (r.method() !== 'GET' && /\/(api|qnote)\//.test(u.pathname) && !/\/auth\//.test(u.pathname)) {
        return r.respond({ status: 503, contentType: 'application/json', body: '{"success":false}' });
      }
      return r.continue();
    });
    await goto(page, '/notes');
    await page.waitForSelector('[data-testid="qnote-new"]', { timeout: 20000 });
    await page.click('[data-testid="qnote-new"]');
    await page.waitForSelector('[data-testid="qnote-new-memo"]', { timeout: 10000 });
    await page.click('[data-testid="qnote-new-memo"]');
    const end = Date.now() + 15000;
    let shown = false;
    while (Date.now() < end && !errs.length && !shown) { shown = !!(await page.$('.ProseMirror')); await sleep(200); }
    await sleep(1000);
    let typed = '';
    if (!errs.length && shown) {
      await page.click('.ProseMirror'); await page.keyboard.type('abc123');
      typed = await page.$eval('.ProseMirror', (e) => e.innerText.trim());
    }
    const killed = await page.evaluate(() => window.__pqKilled || 0);
    return { errs, shown, typed, stripped, killed };
  } finally { await ctx.close().catch(() => {}); }
}

// 그 순간이 안 만들어진 판(killed 0 — 조각이 늦게 온 판)은 재지 않은 것이라 다시 연다. 6번 모두 안 되면 실패(미측정)로 둔다
async function untilHit(browser, opt) {
  let r = null;
  for (let i = 0; i < 6; i++) { r = await openMemo(browser, opt); if (r.killed > 0 || r.errs.length) break; }
  return r;
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const { browser } = await launch();
  try {
    const now = await untilHit(browser, { strip: false });
    push('① 새 메모 편집기가 뜨고 글이 쳐짐 · 오류 화면 0', now.killed > 0 && now.shown && !now.errs.length && now.typed.includes('abc123'), JSON.stringify(now));
    const ctl = await untilHit(browser, { strip: true });
    push('② 대조군 — 거름을 빼면 죽는다', ctl.killed > 0 && ctl.stripped > 0 && ctl.errs.length > 0, JSON.stringify(ctl));
  } catch (e) { push('실행', false, e.message); } finally { await browser.close(); }
  return results;
}
module.exports = { name: 'canary-editor-mount', run };
