// Cue «○○ 열어 줘» — 진짜 답(AI 1회/경우)으로 창·메뉴가 열리나, 막히면 단추가 여나, 기록에서 다시 읽은 턴은 저절로 안 여나.
//   시험 계정 owner(ws 6).   node scripts/e2e/cue-open-screen-canary.js   (PART=phone 이면 폰만)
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

    let r;
    if (process.env.PART !== 'phone') {   // PART=phone — 폰 줄만
    // ① 컴퓨터 — Cue 창(별도 창 폭 440)에서
    await page.click(T('nav-cue')).catch(() => page.click(T('topbar-cue')));
    const cueWin = await waitFor(async () => (await pops(/help-popout/))[0], 8000);
    const cue = cueWin || page; if (cueWin) { cueWin.on('pageerror', (e) => errs.push(e.message)); await cue.setViewport({ width: 440, height: 760 }); }
    ok('Cue 창이 떴다', !!cueWin || await drawer());
    r = await ask(cue, '오늘의 업무리스트 팝아웃 열어줄래?', cueWin ? 'textarea' : box);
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
    }

    // ④ 폰 — 새 창이 없어 같은 화면이 옮겨 간다. 주소만 보면 Cue 서랍이 덮고 있어도 초록이라, 서랍이 없고 화면이 실제로 보이는지 잰다
    await page.bringToFront(); await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    const openCue = async () => { await b.goto(page, '/dashboard'); await b.sleep(1200); await page.click(T('topbar-cue')); await b.sleep(900); };
    // 서랍 없음 + 화면 가운데가 서랍 것이 아님 + (sel 을 주면) 그 요소 가운데를 찍어 그 요소가 나옴
    const seen = (sel) => page.evaluate((dr, s) => {
      const d = document.querySelector(dr); const at = (x, y) => document.elementFromPoint(x, y);
      const mid = at(innerWidth / 2, innerHeight / 2); const covered = !!(d && mid && d.contains(mid));
      const e = s ? [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width > 0) : null; let top = !s;
      if (e) { const r = e.getBoundingClientRect(); const h = at(r.left + r.width / 2, r.top + r.height / 2); top = !!h && (e.contains(h) || h.contains(e)); }
      return { path: location.pathname, drawer: !!d, covered, top };
    }, T('qhelper-drawer'), sel);
    const good = (v, re) => !v.drawer && !v.covered && v.top && (!re || re.test(v.path));
    const settle = async (re, sel, ms = 8000) => { await waitFor(async () => good(await seen(sel), re), ms); await b.sleep(900); return seen(sel); };   // 0.9초 뒤 다시 — 열렸다 바로 닫히는 것도 잡는다
    const TASKS = T('qtask-tab-all');
    for (const [q, name, re, sel] of [
      ['오늘의 업무리스트 팝아웃 열어줄래?', '업무', /^\/tasks/, TASKS], ['채팅 팝아웃 창 열어 줘', '채팅', /^\/talk/, null],
      ['메일 팝아웃 창 열어 줘', '메일', /^\/mail/, null], ['노트 팝아웃 창 열어 줘', '노트', null, T('memo-open-voice-note')]]) {
      await openCue(); if (name === '업무') ok('폰 — Cue 가 열린다', await drawer());
      // 서랍이 닫히면 답의 단추도 같이 사라진다 — 단추 수를 세지 않고 화면만 기다린다
      await page.type(box, q); await page.keyboard.press('Enter'); const v = await settle(re, sel, 25000);
      if (SHOT) await page.screenshot({ path: `${SHOT}/cue-open-phone-${name}.png` });
      ok(`폰 — ${name} 화면이 보이고 Cue 서랍이 덮지 않는다`, good(v, re), v);
      if (name !== '업무') continue;
      // 단추로 열기 — Cue 를 다시 열어 남아 있는 단추를 누른다
      await openCue();
      const btns = await page.$$(T('cue-open-btn'));
      if (btns.length) { await btns[btns.length - 1].click(); const v2 = await settle(re, sel); ok('폰 — 단추로 열어도 같다', good(v2, re), v2); }
      else ok('폰 — 단추로 열기: 지난 대화에 단추가 남아 있다', false);
      await page.goBack().catch(() => null); await b.sleep(1500); const v3 = await seen(null);
      ok('폰 — 뒤로 가기: 앞 화면으로 가고 서랍이 되살아나지 않는다', !v3.drawer && /^\/dashboard/.test(v3.path), v3);
    }
    // ⑤ 폰 — 전체 검색창에서 Cue 에게 물어도 검색창이 닫히고 화면이 보인다
    await b.goto(page, '/dashboard'); await b.sleep(1200);
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await b.sleep(600);
    await page.keyboard.type('오늘의 업무리스트 팝아웃 열어줄래?'); const askBtn = await page.waitForSelector(T('search-ask-cue'), { timeout: 8000 }).catch(() => null);
    if (askBtn) await askBtn.click(); const vs = await settle(/^\/tasks/, TASKS, 25000);
    ok('폰 — 전체 검색창에서 물어도 업무 화면이 보인다', !!askBtn && good(vs, /^\/tasks/) && !(await page.$(T('search-cue-answer'))), vs);
    ok('화면 오류 없음', !errs.length, errs.slice(0, 3));
  } catch (e) { bad += 1; console.log('❌ 중단', e.message); if (SHOT) await page.screenshot({ path: `${SHOT}/cue-open-fail.png` }).catch(() => null); }
  await br.close(); console.log(bad ? `❌ ${bad}건` : '✅ 전부'); process.exit(bad ? 1 : 0);
})();
