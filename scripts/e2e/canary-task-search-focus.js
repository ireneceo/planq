// canary-task-search-focus — Q task 검색칸에 친 글자가 목록을 다시 받는 동안 사라지지 않는가 (2027-01-01)
//   왜: 첫 글자가 «끝난 업무까지 전부 받기» 를 부르고, 캐시가 없으면 화면 전체가 뼈대로 바뀌어 검색칸이 지워졌다 — «[» 한 글자만 남고 포커스가 빠졌다.
//   ① 나머지 쪽을 받는 중에 치기(업무 200건 넘는 워크스페이스라야 잰다 — 늦춘 요청 0이면 빨강) ② 연 지 6분 뒤(캐시 5분 만료) 치기 ③ 다 받은 뒤(대조) — 3폭
//   ④ 최근 30일분을 다시 받는 중에 완료 가리기를 끄면 — 늦게 끝난 옛 호출이 전부 받은 목록을 덮지 않는다
//   읽기만 한다(만들기·지우기 없음). ★ 양성 대조군: E2E_CONTROL_DIR=<옛 빌드> 면 ①② 가 빨개야 한다(④ 는 옛 코드에서도 초록 — 겹친 호출 보호가 생긴 뒤의 회귀용).
const fs = require('fs');
const path = require('path');
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');

const FIND = 'input[placeholder="업무 검색..."],input[placeholder="Search tasks..."]';
const CONTROL = process.env.E2E_CONTROL_DIR || null;
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
const TEXT = '[확인용] 추가 담당자';
const VPS = [
  { width: 1440, height: 1000 },
  { width: 834, height: 1112, isMobile: true, hasTouch: true },
  { width: 390, height: 844, isMobile: true, hasTouch: true },
];

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [JSON.stringify(msg)] });
  for (const vp of VPS) {
    const { browser, page } = await b.launch();
    try {
      await page.setViewport(vp);
      if (!(await devLogin(page, 'owner', '/tasks'))) { push(`로그인 ${vp.width}px`, false, page.url()); continue; }
      await page.evaluateOnNewDocument((f) => {
        window.__log = []; let cur = null;
        const seen = () => [...document.querySelectorAll(f)].find((e) => e.getClientRects().length) || null;
        new MutationObserver(() => { const e = seen(); if (e !== cur) { window.__log.push(e ? '생김' : '사라짐'); cur = e; } }).observe(document, { childList: true, subtree: true });
      }, FIND);
      let slow = null; let held = 0;
      await page.setRequestInterception(true);
      page.on('request', async (r) => {
        if (slow && slow.test(r.url())) { held++; await b.sleep(4000); }
        const u = new URL(r.url());
        if (CONTROL && u.origin === b.BASE && !/^\/(api|qnote|socket\.io)\//.test(u.pathname)) {
          const f = path.join(CONTROL, r.resourceType() === 'document' ? 'index.html' : u.pathname);
          const type = MIME[path.extname(f)];
          if (type && fs.existsSync(f)) { await r.respond({ status: 200, contentType: type, body: fs.readFileSync(f) }).catch(() => null); return; }
        }
        await r.continue().catch(() => null);
      });
      const one = async (name, { hold = null, age = 0, settle = 0 }) => {
        slow = hold; held = 0;
        await page.goto(`${b.BASE}/tasks?tab=all`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(FIND, { timeout: 45000, visible: true });
        if (settle) await b.sleep(settle);
        if (age) await page.evaluate((ms) => { const n = Date.now.bind(Date); Date.now = () => n() + ms; }, age);
        for (const i of await page.$$(FIND)) if (await i.boundingBox()) { await i.click(); break; }
        await page.keyboard.type(TEXT, { delay: 60 });
        await b.sleep((hold ? 5000 : 0) + 4000);
        const r = await page.evaluate((f) => {
          const e = [...document.querySelectorAll(f)].find((x) => x.getClientRects().length);
          return { v: e && e.value, focus: !!e && document.activeElement === e, log: window.__log };
        }, FIND);
        r.held = held;
        push(`${name} ${vp.width}px`, r.v === TEXT && r.focus && r.log.lastIndexOf('사라짐') < r.log.indexOf('생김') && (!hold || held > 0), r);
      };
      await one('① 나머지 쪽 받는 중에 치기', { hold: /all-tasks\?offset=[1-9]/ });
      await one('② 연 지 6분 뒤에 치기', { settle: 7000, age: 6 * 60000 });
      await one('③ 다 받은 뒤(대조)', { settle: 7000 });
      if (vp.width === 1440) {
        slow = null;
        const got = {};
        page.on('response', async (r) => {
          const m = /all-tasks\?offset=\d+&limit=\d+(&done=recent)?$/.exec(r.url());
          if (m) { const j = await r.json().catch(() => null); const k = m[1] ? 'recent' : 'all'; if (j && j.data) got[k] = [...(got[k] || []), ...j.data]; }
        });
        await page.goto(`${b.BASE}/tasks?tab=all`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(FIND, { timeout: 45000, visible: true });
        await b.sleep(7000);
        // 화면을 떠났다 돌아오면 다시 받는다 → 최근 30일분이 늦는 사이 완료 가리기를 끈다
        slow = /all-tasks\?offset=[1-9].*done=recent/; held = 0;
        const vis = (v) => page.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => x !== 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }, v);
        await vis('hidden'); await b.sleep(800); await vis('visible');
        for (let n = 0; n < 20 && !held; n++) await b.sleep(200);
        await page.evaluate(() => { const c = [...document.querySelectorAll('label')].find((l) => /완료 가리기|Hide completed/.test(l.innerText) && l.getClientRects().length); c && c.querySelector('input').click(); });
        await b.sleep(9000);
        const ids = new Set((got.recent || []).map((x) => x.id));
        const old = (got.all || []).find((x) => !ids.has(x.id));
        if (old) { await page.click(FIND); await page.keyboard.type(old.title.slice(0, 40), { delay: 30 }); await b.sleep(1500); }
        const shown = old && await page.evaluate((t) => document.body.innerText.includes(t), old.title);
        push('④ 늦게 끝난 옛 호출이 오래된 완료 업무를 지우지 않음', held > 0 && !!shown, { held, recent: ids.size, all: (got.all || []).length, old: old && old.id, shown });
      }
    } catch (e) { push(`실행 오류 ${vp.width}px`, false, e.stack || e.message); } finally { await browser.close().catch(() => null); }
  }
  return results;
}
module.exports = { run };
