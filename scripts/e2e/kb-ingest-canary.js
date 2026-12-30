// Q info «Cue 추가» 창 — 컴퓨터: «등록» 한 번으로 끝나나 · 태블릿·폰: 등록 전 확인 화면에 값 칸이 보이고 옆으로 안 넘치나.
//   시험 계정 owner(ws 6) · 실제 AI 2회 · 등록된 1건은 이름 앞에 [확인용] 을 붙여 남긴다.   node scripts/e2e/kb-ingest-canary.js
require('./lib/mem-slot');
const b = require('./lib/browser'); const { devLogin } = require('./lib/dev-login');
const TEXT = '아래 인증코드 저장해야 해.\n이 사이트야.\nhttps://example-solution.com/\n\n아래 코드는 제너레이션코드 뭐 그런거고\n\n1: 0700000000000011\n2: 2811111111111122\n3: 5322222222222233';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, x); };
const waitFor = async (f, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await b.sleep(250); } };
(async () => {
  const L = await b.launch(); const page = L.page; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  let batch = null; page.on('response', async (r) => { if (/kb\/documents\/batch/.test(r.url())) batch = await r.json().catch(() => null); });
  try {
    await page.setViewport({ width: 1440, height: 900 });
    if (!await devLogin(page, 'owner', '/info')) throw new Error('로그인 실패');
    const open = async () => { await b.goto(page, '/info'); await waitFor(() => page.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /^Cue 추가$/.test((e.getAttribute('aria-label') || e.innerText || '').trim()) && e.getBoundingClientRect().width > 0); if (x) x.click(); return !!x; })); return waitFor(() => page.$('[role=dialog] textarea'), 8000); };
    const main = () => page.evaluate(() => { const e = [...document.querySelectorAll('[role=dialog] button')].pop(); if (!e) return null; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: e.innerText.trim(), seen: !!h && e.contains(h) }; });
    const press = () => page.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].pop().click());

    ok('창이 열림', await open()); let m = await main();
    ok('컴퓨터: 단추가 «등록»', m?.text === '등록' && m.seen, JSON.stringify(m));
    await page.type('[role=dialog] textarea', TEXT); if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/kb-1440.png` });
    await press(); await waitFor(async () => batch && !(await page.$('[role=dialog] textarea')));
    const made = batch?.data?.created || [];
    ok('한 번에 1건 등록되고 창이 닫힘', made.length === 1 && !(await page.$('[role=dialog] textarea')), JSON.stringify(made));
    if (made.length === 1) {
      const { KbDocument } = require('../../dev-backend/models'); await KbDocument.update({ title: `[확인용] ${made[0].title}` }, { where: { id: made[0].id }, hooks: false });
      await b.goto(page, `/info?doc=${made[0].id}`); await b.sleep(2500); console.log('   주소', page.url());
      ok('다시 열면 보임', await page.evaluate(() => document.body.innerText.includes('[확인용] ')));
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/kb-saved.png` });
    }
    for (const w of [768, 390]) {
      await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true }); ok(`${w}: 창이 열림`, await open());
      if (w === 390) {
        await page.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=switch]')].pop().click()); await b.sleep(300); m = await main(); ok(`${w}: 확인을 켜면 «정리하기»`, m?.text === '정리하기' && m.seen, JSON.stringify(m));
        await page.type('[role=dialog] textarea', TEXT); await press();
        const f = await waitFor(() => page.evaluate(() => { const i = [...document.querySelectorAll('[role=dialog] input[aria-label]')].filter((e) => e.value); return i.length && i.map((e) => [e.getAttribute('aria-label'), e.value, Math.round(e.getBoundingClientRect().width)]); }));
        ok(`${w}: 확인 화면에 값 칸 4개`, f && f.length === 4 && f.every((x) => x[2] > 120), JSON.stringify(f)); m = await main(); ok(`${w}: 단추 «등록»`, m?.text === '등록' && m.seen, JSON.stringify(m));
      }
      m = await main(); ok(`${w}: 단추 보임 · 옆 넘침 없음`, m?.seen && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('[role=dialog]').scrollWidth <= document.querySelector('[role=dialog]').clientWidth + 1), m?.text);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/kb-${w}.png` });
    }
    ok('화면 오류 0', !errs.length, errs.join(' | '));
  } catch (e) { bad += 1; console.error('❌', e.message); }
  await L.browser.close(); console.log(bad ? `실패 ${bad}` : '전부 통과'); process.exit(bad ? 1 : 0);
})();
