// canary-en-first — /en/… 는 한국어 브라우저에서도 처음부터 영어 (2026-12-25, 방 f19c5449)
//   전에는 한국어로 그린 뒤 바뀌어 /en/brochure 첫 내려받기가 한국어 파일이었다.
//   재는 것: 매 프레임 본문 h1(미리 만든 #seo-prerender 제외)에 한글 0 · 첫 내려받기 주소 /brochure/en · 한국어 번역 요청 0 · 번역 이름 노출 0
//            그대로인 것: 한국어 주소는 한국어 · KO/EN 단추 · 화면 안 이동(/→/en) · 로그인(계정 언어 ko) 은 /en 에서 영어, 나가면 한국어
//   ★ 시험 크롬은 영어다 — navigator 를 ko 로 덮지 않으면 거짓 초록. 양성 대조군: 고치기 전 빌드에서 빨강이었다.
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HANGUL = /[가-힣]/;
const EN = ['/en', '/en/brochure', '/en/pricing', '/en/enterprise', '/en/features', '/en/security', '/en/directory', '/en/guide', '/en/app', '/en/insights', '/en/compare/planq-vs-bonsai'];
const KO = ['/', '/brochure', '/enterprise', '/directory', '/guide', '/pricing'];
const RAW = /\b(dir|category|brochurePage|enterprisePage|pricingPage|comparePages|nav|footer)\.[a-zA-Z]+/;

async function open(browser, w, stored) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: w, height: w < 700 ? 844 : 900 });
  const koReq = []; page.on('request', (r) => { if (r.url().includes('/locales/ko/')) koReq.push(r.url()); });
  await page.evaluateOnNewDocument((s) => {
    Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });
    Object.defineProperty(navigator, 'languages', { get: () => ['ko-KR', 'ko'] });
    try { if (s && !sessionStorage.getItem('__seed')) { sessionStorage.setItem('__seed', '1'); localStorage.setItem('i18nextLng', s); } } catch { /* */ }
    window.__seen = []; window.__dl = [];
    const tick = () => {
      const h = [...document.querySelectorAll('h1')].find((e) => !e.closest('#seo-prerender'));
      const t = h && h.innerText.trim(); if (t && window.__seen.at(-1) !== t) window.__seen.push(t);
      const d = document.querySelector('[data-testid="brochure-download"]')?.getAttribute('href'); if (d && window.__dl.at(-1) !== d) window.__dl.push(d);
    };
    const loop = () => { tick(); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    // 여러 창을 같이 열면 프레임이 드물어질 수 있다 — 글자가 바뀌는 순간마다도 잰다
    new MutationObserver(tick).observe(document, { childList: true, subtree: true, characterData: true });
  }, stored);
  return { ctx, page, koReq };
}
const waitH1 = async (page) => { await page.waitForFunction(() => window.__seen.length > 0, { timeout: 25000 }).catch(() => {}); await sleep(2200); };
const seen = (page) => page.evaluate(() => ({ h: window.__seen, dl: window.__dl, lang: document.documentElement.lang, text: document.body.innerText }));
// 서로 상관없는 화면은 4개씩 같이 잰다(각자 새 저장 공간)
async function pool(jobs, n = 4) { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await q.shift()(); })); }
const lastKo = (s) => HANGUL.test(s.h.at(-1) || '');

async function run() {
  const results = []; const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '').slice(0, 400)] });
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    const jobs = [];
    for (const [w, stored] of [[1440, null], [390, 'ko']]) for (const p of EN) jobs.push(async () => {
      const { ctx, page, koReq } = await open(browser, w, stored);
      await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded' }); await waitH1(page); const s = await seen(page);
      if (p === '/en/brochure' && !s.dl.length) { await page.waitForFunction(() => window.__dl.length > 0, { timeout: 20000 }).catch(() => {}); Object.assign(s, await seen(page)); }
      const dlOk = p !== '/en/brochure' || (s.dl.length > 0 && s.dl[0].includes('/brochure/en'));
      push(`${w}px 저장값 ${stored || '없음'} ${p} · 한국어 0프레임`, s.h.length > 0 && !s.h.some((x) => HANGUL.test(x)) && dlOk && koReq.length === 0 && s.lang === 'en' && !RAW.test(s.text), JSON.stringify({ h: s.h, dl: s.dl, ko요청: koReq.length, lang: s.lang, raw: RAW.exec(s.text)?.[0] }));
      await ctx.close();
    });
    for (const p of KO) jobs.push(async () => {
      const { ctx, page } = await open(browser, 1440, null);
      await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded' }); await waitH1(page); const s = await seen(page);
      push(`한국어 주소 ${p} 는 한국어`, s.h.length > 0 && s.h.every((x) => HANGUL.test(x)) && s.lang === 'ko' && !RAW.test(s.text), JSON.stringify({ h: s.h, lang: s.lang, raw: RAW.exec(s.text)?.[0] }));
      await ctx.close();
    });
    // 언어 단추를 누른 뒤 제목이 그 언어가 될 때까지(번역 37개를 받는 시간이 서버 형편에 따라 다르다)
    const waitLast = async (page, ko) => { await page.waitForFunction((k) => /[가-힣]/.test(window.__seen.at(-1) || '') === k, { timeout: 20000 }, ko).catch(() => {}); await sleep(500); };
    const clickLang = (page, l) => page.evaluate((x) => { const e = [...document.querySelectorAll('[data-testid^="landing-lang-"]')].find((n) => n.innerText.trim() === x && n.getClientRects().length); if (e) e.click(); return !!e; }, l);
    jobs.unshift(async () => {
      const { ctx, page } = await open(browser, 1440, null);
      await page.goto(b.BASE + '/en/pricing', { waitUntil: 'domcontentloaded' }); await waitH1(page);
      const c1 = await clickLang(page, 'KO'); await waitLast(page, true); const k = await seen(page);
      const c2 = await clickLang(page, 'EN'); await waitLast(page, false); const e = await seen(page);
      push('/en/pricing KO → 한국어 · EN → 영어', c1 && lastKo(k) && k.text.length > 500 && c2 && !lastKo(e), JSON.stringify({ c1, c2, k: k.h, kText: k.text.length, h: e.h })); await ctx.close();
    });
    jobs.unshift(async () => {
      const { ctx, page } = await open(browser, 1440, null);
      await page.goto(b.BASE + '/pricing', { waitUntil: 'domcontentloaded' }); await waitH1(page);
      const n = await page.evaluate(() => { window.__seen.length = 0; history.pushState({}, '', '/en/brochure'); dispatchEvent(new PopStateEvent('popstate', { state: {} })); return 1; });
      // 같이 여는 창이 많으면 번역 37개가 4~6초 걸린다 — 정한 시간이 아니라 단추가 뜰 때까지 기다린다
      await page.waitForFunction(() => window.__dl.length > 0, { timeout: 20000 }).catch(() => {}); await sleep(1000); const s = await seen(page);
      // 옮기기 직전 화면의 제목(한국어 요금제)이 한두 프레임 더 잡힐 수 있어, 소개자료 단추 주소로 가른다
      push('화면 안 이동 /pricing → /en/brochure · 첫 내려받기 영어', n && s.dl.length > 0 && s.dl.every((x) => x.includes('/brochure/en')) && !lastKo(s), JSON.stringify({ h: s.h, dl: s.dl })); await ctx.close();
    });
    jobs.unshift(async () => {
      const { ctx, page } = await open(browser, 1440, null);
      // 계정 언어를 ko 로 본다 — 시험 계정 값을 바꾸지 않고 /me 응답만 덮는다
      await page.evaluateOnNewDocument(() => { const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); const u = String(a[0]?.url || a[0]); if (!/\/api\/auth\/(me|refresh)/.test(u) || !r.ok) return r; const j = await r.clone().json().catch(() => null); if (!j?.data) return r; if (j.data.language !== undefined) j.data.language = 'ko'; if (j.data.user) j.data.user.language = 'ko'; window.__me = (window.__me || 0) + 1; return new Response(JSON.stringify(j), { status: r.status, headers: r.headers }); }; });
      await b.login(page);
      await page.goto(b.BASE + '/en/pricing', { waitUntil: 'domcontentloaded' }); await waitH1(page); await sleep(2500); const s = await seen(page); const me = await page.evaluate(() => window.__me || 0);
      push('로그인(계정 언어 ko) /en/pricing · 영어 유지', me > 0 && s.h.length > 0 && !s.h.some((x) => HANGUL.test(x)), JSON.stringify({ h: s.h, me }));
      const stored = await page.evaluate(() => localStorage.getItem('i18nextLng'));
      push('로그인 · 다음에 열 언어는 계정 언어', stored === 'ko', stored);
      await page.evaluate(() => { history.pushState({}, '', '/profile'); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }); const t0 = Date.now();
      await page.waitForFunction(() => document.documentElement.lang === 'ko', { timeout: 20000 }).catch(() => {}); const backMs = Date.now() - t0; await sleep(1500);
      const o = await page.evaluate(() => ({ lang: document.documentElement.lang, path: location.pathname, t: document.body.innerText.slice(0, 300) }));
      push('로그인 · /en 에서 앱 화면으로 나가면 한국어', o.lang === 'ko' && HANGUL.test(o.t), JSON.stringify({ backMs, ...o })); await ctx.close();
    });
    await pool(jobs, 5);
  } catch (e) { push('실행', false, e.stack || e.message); } finally { if (browser) await browser.close().catch(() => {}); }
  return results;
}
module.exports = { name: '/en 처음부터 영어', run };
