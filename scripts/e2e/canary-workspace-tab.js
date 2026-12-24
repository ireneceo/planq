// canary-workspace-tab — 다른 워크스페이스 링크(?ws=)를 브라우저 탭으로 열면 **그 탭만** 그 워크스페이스로 (2026-12-15)
//
//   Irene: "다른 워크스페이스 고객이 우리 문서 url이나 뭐든 받으면 웹으로 열리는 거 맞지? 링크로 접속하면 데스크탑에서는
//           이동 안하는게 맞지 않아?" → «권고대로» A · Fable 설계 DESIGN-READY (.claude/rules/workspace.md 3항 예외 ②)
//
// 재는 것 (health-check 계정 — 워크스페이스 A=5, B=73 두 곳 소속):
//   ① 탭 1(A) 이 떠 있는 채 탭 2 가 /tasks?ws=B 를 연다 → 탭 2 는 B(/me·스위처) · 주소에서 ws 빠짐 · 띠 보임(elementFromPoint)
//      · 정본(DB active_business_id) A 그대로 · 탭 1 재부팅 0 · 동기 줄 0
//   ② 탭 2 에서 앱 화면들을 돌며 409 workspace_stale 0건 · 범위 없는 요청이 B 로 답함(my-week 행 business_id)
//   ③ 탭 2 새로고침 → B 유지 · 새 탭 3 → A(띠 없음)
//   ④ «데스크탑 앱에서 열기» — 서버가 받을 앱이 있다고 할 때(/me 응답 desktop_open_links 덮기):
//      고정 탭은 띠 없음 · pref=app 이어도 planq:// 발사 0 / 같은 워크스페이스 링크 탭은 띠 있음(양성 대조군)
//   ⑤ [내 워크스페이스로 돌아가기] → 고정 풀림 · A
//   ⑥ [이 워크스페이스로 전환] → 정본 B · 탭 1 도 따라옴(진짜 전환) — 그 뒤 A 로 되돌림
//   ⑦ 3폭(390·820·1440) 띠가 화면 안에 보이고 가로 넘침 없음
//   ★ 끝나면 계정의 active_business_id 를 원래 값으로 되돌린다(다른 스위트가 이 계정을 쓴다)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const USER = 5;
const A = 5;
const B = 73;

const timeOrigin = (p) => p.evaluate(() => performance.timeOrigin).catch(() => null);
async function waitFor(fn, ms = 10000, step = 250) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { if (await fn()) return true; } catch { /* 재부팅 중 */ }
    await b.sleep(step);
  }
  return false;
}
const canonical = async () => {
  const [[r]] = await sequelize.query('SELECT active_business_id AS a FROM users WHERE id=?', { replacements: [USER] });
  return Number(r.a);
};
// 이 창이 받은 /me 의 business_id (고정 탭이면 view_ws 응답) — 창의 AuthContext 사본을 직접 못 읽으므로 같은 요청을 다시 한다
const winBiz = (p) => p.evaluate(async () => {
  const pin = sessionStorage.getItem('pq_tab_ws');
  return { pin: pin ? Number(pin) : null, url: location.pathname + location.search };
}).catch(() => ({ pin: -1, url: '(navigating)' }));
// 띠가 실제로 보이는가 — 없음/크기/가림(무엇이 가렸는지)을 같이 남긴다
let lastBand = '';
const bandVisible = async (p) => {
  const r = await p.evaluate(() => {
    const el = document.querySelector('[data-testid="pinned-tab-band"]');
    if (!el) return { ok: false, why: 'none' };
    const rc = el.getBoundingClientRect();
    if (rc.width < 10 || rc.height < 10) return { ok: false, why: `size ${rc.width}x${rc.height}` };
    const hit = document.elementFromPoint(rc.left + rc.width / 2, rc.top + Math.min(12, rc.height / 2));
    const inView = rc.right <= window.innerWidth + 1 && rc.left >= -1 && rc.bottom <= window.innerHeight + 1;
    const covered = !hit || !el.contains(hit);
    return { ok: !covered && inView, why: covered ? `covered by ${hit ? (hit.getAttribute('data-testid') || hit.tagName + '.' + String(hit.className).slice(0, 40)) : 'null'}` : (inView ? '' : `out ${JSON.stringify(rc)}`) };
  }).catch((e) => ({ ok: false, why: 'eval ' + e.message }));
  lastBand = r.why;
  return r.ok;
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg] }); console.log(`${ok ? '✅' : '❌'} ${name} ${msg}`); };
  let browser = null;
  const orig = await canonical();
  try {
    await sequelize.query('UPDATE users SET active_business_id=? WHERE id=?', { replacements: [A, USER] });
    const launched = await b.launch();
    browser = launched.browser;
    const main = launched.page;
    await main.setViewport({ width: 1440, height: 900 });
    await b.login(main);
    await b.goto(main, '/tasks');
    await b.sleep(2000);
    const mainT0 = await timeOrigin(main);

    // ① 탭 2 가 다른 워크스페이스 링크를 연다
    const tab2 = await browser.newPage();
    await tab2.setViewport({ width: 1440, height: 900 });
    const stale = []; const myWeekBiz = []; const meLog = [];
    tab2.on('response', async (r) => { if (/\/api\/auth\/(me|refresh|switch)/.test(r.url())) { let j = null; try { j = await r.json(); } catch { /* */ } const d = j && j.data; const u = d && (d.user || d); meLog.push(`${r.status()} ${r.url().replace(/^.*\/api/, '')} biz=${u && u.business_id} pin=${u && u.view_pinned}`); } });
    tab2.on('framenavigated', (f) => { if (f === tab2.mainFrame()) meLog.push('nav ' + f.url().replace(/^https?:\/\/[^/]+/, '')); });
    tab2.on('response', async (r) => {
      try {
        if (r.status() === 409) { const j = await r.json().catch(() => null); if (j && j.code === 'workspace_stale') stale.push(r.url()); }
        if (/\/api\/tasks\/my-week/.test(r.url()) && r.status() === 200) {
          const j = await r.json().catch(() => null);
          const rows = Array.isArray(j && j.data) ? j.data : [];
          for (const x of rows) if (x && x.business_id) myWeekBiz.push(Number(x.business_id));
        }
      } catch { /* */ }
    });
    await b.goto(tab2, `/tasks?ws=${B}`);
    await waitFor(async () => (await winBiz(tab2)).pin === B, 10000);
    await b.sleep(2500);
    const w2 = await winBiz(tab2);
    push('① 탭 2 고정 = B · 주소에 ws 없음', w2.pin === B && !/[?&]ws=/.test(w2.url), JSON.stringify(w2));
    const switcherName = await tab2.evaluate(() => (document.querySelector('[data-testid="ws-switcher-trigger"]') || {}).textContent || '').catch(() => '');
    push('① 띠 보임(elementFromPoint)', await bandVisible(tab2), `switcher="${switcherName.trim().slice(0, 40)}"`);
    push('① 정본 A 그대로(DB)', (await canonical()) === A, `active=${await canonical()}`);
    const mainT1 = await timeOrigin(main);
    const syncBar = await main.$('[data-testid="workspace-sync-bar"]');
    push('① 탭 1 재부팅 0 · 동기 줄 0', mainT0 === mainT1 && !syncBar, `t0=${mainT0} t1=${mainT1} bar=${!!syncBar}`);

    // ② 앱 화면들 — 409 0
    for (const path of ['/talk', '/docs', '/files', '/calendar', '/dashboard', '/inbox', '/info', '/bills', '/tasks']) {
      await b.goto(tab2, path);
      await b.sleep(1800);
    }
    push('② 고정 탭 409 workspace_stale 0건', stale.length === 0, JSON.stringify(stale.slice(0, 5)));
    const bizSet = [...new Set(myWeekBiz)];
    push('② 범위 없는 my-week 가 B 로 답함', bizSet.every((x) => x === B), JSON.stringify(bizSet) + (bizSet.length ? '' : ' (행 0 — 범위만 확인)'));
    push('② 그래도 정본 A', (await canonical()) === A, `active=${await canonical()}`);

    // ③ 새로고침 유지 · 새 탭은 정본
    await tab2.reload({ waitUntil: 'domcontentloaded' });
    await b.sleep(3000);
    await waitFor(async () => bandVisible(tab2), 8000);
    push('③ 새로고침 → B 유지 · 띠', (await winBiz(tab2)).pin === B && await bandVisible(tab2), JSON.stringify(await winBiz(tab2)) + ' ' + lastBand);
    const tab3 = await browser.newPage();
    await tab3.setViewport({ width: 1440, height: 900 });
    await b.goto(tab3, '/tasks');
    await b.sleep(2500);
    const w3 = await winBiz(tab3);
    push('③ 새 탭 → 이 기기의 워크스페이스(고정 없음 · 띠 없음)', !w3.pin && !(await tab3.$('[data-testid="pinned-tab-band"]')), JSON.stringify(w3));
    await tab3.close();

    // ④ 데스크탑 앱에서 열기 — /me·refresh 응답의 desktop_open_links 를 true 로 덮는다(받을 앱이 있다고 가정)
    const fakeDesktop = async (p) => p.evaluateOnNewDocument(() => {
      try { localStorage.removeItem('pq_desktop_links'); } catch { /* */ }
      window.__pqFired = [];
      const of = window.fetch;
      window.fetch = async (...args) => {
        const res = await of(...args);
        const u = String((args[0] && args[0].url) || args[0] || '');
        if (/\/api\/auth\/(me|refresh)/.test(u)) {
          try {
            const j = await res.clone().json();
            if (j && j.data) {
              if (j.data.user) j.data.user.desktop_open_links = true;
              if ('email' in j.data) j.data.desktop_open_links = true;
              return new Response(JSON.stringify(j), { status: res.status, headers: res.headers });
            }
          } catch { /* */ }
        }
        return res;
      };
      // planq:// 발사 감시 — location.href 대입은 막을 수 없으니 링크 이동을 가로채 센다
      window.addEventListener('beforeunload', () => { /* noop */ });
    });
    const tabD = await browser.newPage();
    await tabD.setViewport({ width: 1440, height: 900 });
    await fakeDesktop(tabD);
    const firedD = [];
    tabD.on('request', (r) => { if (r.url().startsWith('planq:')) firedD.push(r.url()); });
    await b.goto(tabD, `/tasks?ws=${B}`);
    await b.sleep(3500);
    const offerForeign = !!(await tabD.$('[data-testid="desktop-handoff-offer"]'));
    push('④ 고정 탭 — «앱에서 열기» 띠 없음', !offerForeign && (await winBiz(tabD)).pin === B, `offer=${offerForeign}`);
    // pref=app 이어도 발사 0
    await tabD.evaluate(() => { localStorage.setItem('pq_desktop_links', 'app'); });
    await b.goto(tabD, `/tasks?ws=${B}`);
    await b.sleep(3000);
    const opening = !!(await tabD.$('[data-testid="desktop-handoff-opening"]'));
    push('④ 고정 탭 — pref=app 이어도 여는 중 0 · planq:// 0', !opening && firedD.length === 0, `opening=${opening} fired=${firedD.length}`);
    await tabD.evaluate(() => { localStorage.removeItem('pq_desktop_links'); sessionStorage.removeItem('pq_tab_ws'); });
    await tabD.close();
    const tabE = await browser.newPage();
    await tabE.setViewport({ width: 1440, height: 900 });
    await fakeDesktop(tabE);
    await b.goto(tabE, `/tasks?ws=${A}`);
    await b.sleep(3500);
    const offerSame = !!(await tabE.$('[data-testid="desktop-handoff-offer"]'));
    push('④ 양성 대조군 — 같은 워크스페이스 링크는 띠 있음', offerSame && !(await winBiz(tabE)).pin, `offer=${offerSame} pin=${(await winBiz(tabE)).pin}`);
    await tabE.close();

    // ⑦ 3폭 띠 — 앞 단계(다른 탭들)가 이 탭을 바꾸지 않았는지 먼저
    await tab2.bringToFront();
    const pre7 = await tab2.evaluate(() => ({ pin: sessionStorage.getItem('pq_tab_ws'), path: location.pathname, hide: sessionStorage.getItem('pq_tab_ws_band_hidden') })).catch(() => null);
    console.log('pre7', JSON.stringify(pre7), 'meLog', JSON.stringify(meLog.slice(-4)));
    for (const vp of [{ width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
      await tab2.setViewport(vp);   // isMobile 이 바뀌면 puppeteer 가 문서를 다시 연다 — 띠가 다시 뜰 때까지 기다린다
      await waitFor(async () => bandVisible(tab2), 10000);
      const ov = await tab2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      push(`⑦ ${vp.width} 띠 보임 · 가로 넘침 없음`, await bandVisible(tab2) && ov <= 1, `overflow=${ov} ${lastBand}`);
    }
    await tab2.setViewport({ width: 1440, height: 900 });
    await waitFor(async () => bandVisible(tab2), 10000);

    // ⑤ 돌아가기
    await tab2.bringToFront();
    await tab2.click('[data-testid="pinned-tab-back"]');
    await b.sleep(3500);
    push('⑤ [돌아가기] → 고정 풀림 · 띠 없음 · 정본 A', !(await winBiz(tab2)).pin && !(await tab2.$('[data-testid="pinned-tab-band"]')) && (await canonical()) === A, JSON.stringify(await winBiz(tab2)));

    // ⑥ 전환 — 진짜 전환(모든 창이 따라감)
    await b.goto(tab2, `/tasks?ws=${B}`);
    await waitFor(async () => bandVisible(tab2), 10000);
    const mainT2 = await timeOrigin(main);
    await tab2.bringToFront();
    await tab2.click('[data-testid="pinned-tab-switch"]');
    const switched = await waitFor(async () => (await canonical()) === B, 10000);
    await waitFor(async () => { const t = await timeOrigin(main); return t && t !== mainT2; }, 12000);
    await waitFor(async () => (await winBiz(tab2)).pin === null, 12000);
    await b.sleep(1500);
    const followed = (await timeOrigin(main)) !== mainT2;
    push('⑥ [전환] → 정본 B · 탭 1 따라옴 · 고정 풀림', switched && followed && !(await winBiz(tab2)).pin, `canon=${await canonical()} mainReboot=${followed}`);
  } catch (e) {
    push('FATAL', false, e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e));
  } finally {
    try { await sequelize.query('UPDATE users SET active_business_id=? WHERE id=?', { replacements: [orig, USER] }); } catch { /* */ }
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-workspace-tab' };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`\n${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); });
