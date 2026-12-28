// Cue «○○ 열어 줘» — 진짜 답(AI 1회/경우)으로 창·메뉴가 열리나, 막히면 단추가 여나, 기록에서 다시 읽은 턴은 저절로 안 여나.
//   시험 계정 owner(ws 6).   node scripts/e2e/cue-open-screen-canary.js
require('./lib/mem-slot');
const b = require('./lib/browser'); const { devLogin } = require('./lib/dev-login');
const T = (s) => `[data-testid="${s}"]`; const SHOT = process.env.SHOT_DIR;
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, x); };
const waitFor = async (f, ms = 25000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await b.sleep(250); } };
(async () => {
  const L = await b.launch({ args: ['--disable-popup-blocking=false'] }); const br = L.browser; const page = L.page; const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  try {
    await page.setViewport({ width: 1440, height: 900 });
    if (!await devLogin(page, 'owner', '/dashboard')) throw new Error('로그인 실패');
    const pops = async (re) => (await br.pages()).filter((p) => re.test(p.url()));
    const drawer = async () => page.evaluate((s) => !!document.querySelector(s), T('qhelper-drawer'));
    const box = `${T('qhelper-drawer')} textarea`;
    const ask = async (pg, q, sel) => { const before = (await pg.$$(T('cue-open-btn'))).length; await pg.waitForSelector(sel, { timeout: 15000 }); await pg.click(sel); await pg.type(sel, q); await pg.keyboard.press('Enter');
      await waitFor(async () => (await pg.$$(T('cue-open-btn'))).length > before); const s = await pg.$$eval(T('cue-open-btn'), (e) => { const x = e[e.length - 1]; const r = x.getBoundingClientRect(); return { state: x.dataset.state, text: x.innerText, h: Math.round(r.height), seen: r.width > 40 }; }).catch(() => null); return { s, added: (await pg.$$(T('cue-open-btn'))).length > before }; };

    // ① 컴퓨터 — Cue 창(별도 창 폭 440)에서
    await page.click(T('nav-cue')).catch(() => page.click(T('topbar-cue')));
    const cueWin = await waitFor(async () => (await pops(/help-popout/))[0], 8000);
    const cue = cueWin || page; if (cueWin) { cueWin.on('pageerror', (e) => errs.push(e.message)); await cue.setViewport({ width: 440, height: 760 }); }
    ok('Cue 창이 떴다', !!cueWin || await drawer());
    let r = await ask(cue, '오늘의 업무리스트 팝아웃 열어줄래?', cueWin ? 'textarea' : box);
    let w = (await waitFor(async () => (await pops(/task-popout/))[0], 3000));
    console.log('   저절로:', w ? '열림' : '막힘 → 단추', r.s);
    if (!w) { await cue.bringToFront(); await cue.click(T('cue-open-btn')); w = await waitFor(async () => (await pops(/task-popout/))[0], 6000); }
    ok('업무 창이 떴다', !!w && r.added, r.s); ok('Cue 창은 그대로', !cueWin || /help-popout/.test(cue.url()), cue.url());
    if (SHOT) await cue.screenshot({ path: `${SHOT}/cue-open-pop.png` });
    if (w) await w.close();

    // ② 새로고침해 기록에서 읽은 턴 — 저절로 열리지 않고, 단추는 남는다
    await cue.reload({ waitUntil: 'networkidle2' }); await b.sleep(3000);
    ok('다시 읽은 대화는 저절로 안 연다', !(await pops(/task-popout/)).length);
    const btnBack = await cue.$(T('cue-open-btn'));
    console.log('   기록의 단추:', btnBack ? '보임' : '새 대화로 시작(단추 없음)');

    // ③ 메뉴 — 본 창이 움직인다
    r = await ask(cue, '캘린더 열어 줘', cueWin ? 'textarea' : box);
    ok('캘린더 메뉴로 갔다', !!(await waitFor(async () => /\/calendar/.test(page.url()) || (await pops(/\/calendar/)).length, 6000)), page.url());
    if (cueWin) await cueWin.close();

    // ④ 폰 — 앱 안에서
    await page.bringToFront(); await page.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true }); await b.goto(page, '/dashboard'); await b.sleep(1200);
    await page.click(T('topbar-cue'));
    await b.sleep(900); ok('폰 — Cue 가 열린다', await drawer());
    r = await ask(page, '오늘 업무 창 열어 줘', box);
    ok('폰 — 업무 화면으로 갔다', !!(await waitFor(() => /\/tasks/.test(page.url()), 6000)), page.url());
    if (SHOT) await page.screenshot({ path: `${SHOT}/cue-open-phone.png` });
    ok('화면 오류 없음', !errs.length, errs.slice(0, 3));
  } catch (e) { bad += 1; console.log('❌ 중단', e.message); if (SHOT) await page.screenshot({ path: `${SHOT}/cue-open-fail.png` }).catch(() => null); }
  await br.close(); console.log(bad ? `❌ ${bad}건` : '✅ 전부'); process.exit(bad ? 1 : 0);
})();
