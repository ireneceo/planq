// canary-ko-first — «주소가 언어를 정한다»: 한국어 주소는 구글봇(영어 브라우저)에게도 한국어다 (2026-12-28, 방 ef41cbe0 · D127)
//   전에는 브라우저 언어를 따라 구글봇이 한국어 주소를 전부 영어로 보았다(15일간 번역 요청 en 943 · ko 0).
//   재는 것: ① 봇 재현 — 한국어 주소 10곳 제목·본문·<html lang>·대표 주소 한국어, 영어 번역 요청 0
//            ② 링크 전수 — 한국어 화면에 /en/ 0 · 영어 화면에 짝 있는 한국어 주소 0 · 끝 «/» 없는 공개 링크 0 (KO·EN 과 띠는 뺀다 — 짝으로 가는 링크다)
//            ③ 사람 — 영어 브라우저: 한국어 화면 + 띠 → 가입은 영어 · 띠 → /en/ · 닫으면 안 뜸 / 한국어 브라우저: 띠 없음 · /en 띠 → 한국어
//            ④ KO·EN 이 진짜 링크 · 보던 자리 유지 · 뒤로 가기 ⑤ 로그인(영어 계정) → 공개 한국어 → 앱 영어 ⑥ 폰 앱 흉내는 앱 언어 그대로
//            ⑦ 띠가 3폭에서 보이고 넘침 0
//   양성 대조군: KOFIRST_BASE=https://planq.kr(고치기 전 운영) — ① 이 전부 빨강이어야 한다. KOFIRST_ONLY=bot 이면 ① 만.
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.KOFIRST_BASE || b.BASE;
const BOT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36';
const KO = ['/', '/features/', '/pricing/', '/service/', '/compare/planq-vs-naver-works/', '/compare/client-work-tools-for-agencies/', '/insights/agency-workflow/', '/insights/dev-agency-workflow/', '/guide/a/team-adoption-stages/', '/directory/'];
const EN = ['/en/', '/en/features/', '/en/pricing/', '/en/service/', '/en/compare/planq-vs-bonsai/', '/en/insights/', '/en/insights/agency-workflow/', '/en/about/', '/en/guide/', '/en/app/'];

async function open(browser, { lang = 'en-US', ua = null, w = 1440, native = false, init = null } = {}) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  if (ua) await page.setUserAgent(ua);
  await page.setViewport({ width: w, height: w < 700 ? 844 : 900 });
  const loc = { ko: 0, en: 0 };
  page.on('request', (r) => { const m = /\/locales\/(ko|en)\//.exec(r.url()); if (m) loc[m[1]] += 1; });
  await page.evaluateOnNewDocument((l, nat) => {
    Object.defineProperty(navigator, 'language', { get: () => l });
    Object.defineProperty(navigator, 'languages', { get: () => [l, l.split('-')[0]] });
    // 폰 앱 껍데기 흉내 — @capacitor/core 는 이 다리가 있어야 앱으로 판정한다(없으면 덮어써서 웹이 된다)
    if (nat) window.webkit = { messageHandlers: { bridge: { postMessage: () => {} } } };
    if (nat) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', platform: 'ios', Plugins: {} };
  }, lang, native);
  if (init) await page.evaluateOnNewDocument(init);
  return { ctx, page, loc };
}
// 앱이 그린 화면(미리 만든 본문 #seo-prerender 제외)이 다 올 때까지
async function ready(page) {
  await page.waitForFunction(() => [...document.querySelectorAll('h1')].some((e) => !e.closest('#seo-prerender') && e.innerText.trim()), { timeout: 30000 }).catch(() => {});
  let last = -1; let same = 0;
  for (let i = 0; i < 40 && same < 5; i++) { const n = await page.evaluate(() => document.body.innerText.length); same = n === last ? same + 1 : 0; last = n; await sleep(200); }
}
const read = (page) => page.evaluate(() => {
  const h = [...document.querySelectorAll('h1')].find((e) => !e.closest('#seo-prerender'));
  const main = document.querySelector('main:not(#seo-prerender)') || document.body;
  const t = main.innerText;
  // 한글 비율 — 글줄 단위: 한글이 하나라도 있는 줄의 글자 / 전체 글자. 상표·주소(PlanQ, honeybook.com)가 섞인 한국어 문장을 영어로 세지 않는다
  const lines = t.split('\n').map((x) => x.trim()).filter((x) => /[a-zA-Z가-힣]/.test(x) && !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/.test(x));   // 출처 주소만 있는 줄은 글이 아니다
  const len = (a) => a.reduce((n, x) => n + x.length, 0);
  return { h1: h ? h.innerText.trim() : null, title: document.title, lang: document.documentElement.lang, gen: document.documentElement.dataset.seoGenerated === '1', canon: document.querySelector('link[rel=canonical]')?.href || null, path: location.pathname,
    ko: (t.match(/[가-힣]/g) || []).length, en: (t.match(/[a-zA-Z]/g) || []).length, koRatio: Math.round((len(lines.filter((x) => /[가-힣]/.test(x))) / Math.max(1, len(lines))) * 100),
    enLines: lines.filter((x) => !/[가-힣]/.test(x)).slice(0, 12), band: !!document.querySelector('[data-testid="lang-band"]') };
});
const links = (page) => page.evaluate(() => [...document.querySelectorAll('a[href]')]
  .filter((a) => !a.closest('#seo-prerender') && !a.matches('[data-testid^="landing-lang-"],[data-testid="lang-band-go"]'))
  .map((a) => a.getAttribute('href')).filter((h) => /^\/(?!\/)/.test(h)));
const UNPAIRED = /^\/(register|login|privacy|terms|inbox|dashboard|api|public|invite|r)(\/|\?|#|$)/;
const HANGUL = /[가-힣]/;
const STATIC = /^\/((features|pricing|service)\/|compare\/[^/]+\/)?$/;   // 화면(useSeoHead)이 대표 주소를 직접 다는 페이지

async function run() {
  const results = []; const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 700)] });
  let browser = null;
  const jobs = [];   // 서로 다른 저장 공간이라 4개씩 같이 잰다
  const step = (name, fn) => { jobs.push(async () => { try { await fn(); } catch (e) { push(name, false, e.message); } }); };
  const flush = () => Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
  try {
    browser = (await b.launch()).browser;
    for (const p of KO) step(`① ${p}`, async () => {
      const { ctx, page, loc } = await open(browser, { ua: BOT });
      await page.goto(BASE + p, { waitUntil: 'domcontentloaded' }); await ready(page);
      // 제목·대표 주소는 seo-pages.json 을 받은 뒤 붙는다 — 시간이 아니라 붙을 때까지 기다린다(끝내 안 붙으면 아래서 빨강)
      if (STATIC.test(p)) await page.waitForFunction((x) => new URL(document.querySelector('link[rel=canonical]')?.href || location.origin).pathname === x, { timeout: 15000 }, p).catch(() => {});
      await sleep(2000); const s = await read(page);
      const cp = new URL(s.canon).pathname; const canonOk = STATIC.test(p) ? cp === p : !s.gen || (!/^\/en(\/|$)/.test(cp) && cp.endsWith(p.split('/').filter(Boolean).pop() + '/'));   // 도움말 글의 대표 주소는 /insights/<글>/ 일 수 있다
      push(`① 구글봇 ${p} 한국어`, s.koRatio >= 90 && HANGUL.test(s.h1 || '') && HANGUL.test(s.title) && s.lang === 'ko' && loc.en === 0 && loc.ko > 0 && canonOk, { ...s, loc, canon검사: s.gen || STATIC.test(p) ? '함' : '미측정(개발서버는 글의 검색용 HTML 을 만들지 않는다 — 운영에서만)' });
      if (process.env.KOFIRST_ONLY !== 'bot') { const bad = (await links(page)).filter((h) => /^\/en(\/|$)/.test(h) || (!UNPAIRED.test(h) && !/^[^?#]*\/([?#]|$)/.test(h))); push(`② ${p} 링크에 /en · 끝 «/» 빠짐 0`, bad.length === 0, bad); }
      await ctx.close();
    });
    if (process.env.KOFIRST_ONLY === 'bot') { await flush(); return results; }
    for (const p of EN) step(`② ${p}`, async () => {
      const { ctx, page, loc } = await open(browser, { lang: 'ko-KR' });
      await page.goto(BASE + p, { waitUntil: 'domcontentloaded' }); await ready(page); const s = await read(page);
      const bad = (await links(page)).filter((h) => !UNPAIRED.test(h) && !/^\/en\/([^?#]*\/)?([?#]|$)/.test(h));
      push(`② 영어 ${p} (한국어 브라우저) 영어 · 한국어 주소 링크 0`, !HANGUL.test(s.h1 || 'x') === !!s.h1 && s.lang === 'en' && loc.ko === 0 && bad.length === 0, { h1: s.h1, lang: s.lang, loc, bad });
      await ctx.close();
    });
    step('③ 영어 브라우저', async () => {
      const { ctx, page } = await open(browser);
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }); await ready(page); const s = await read(page);
      push('③ 영어 브라우저 / = 한국어 + 띠', HANGUL.test(s.h1 || '') && s.band, s);
      await page.evaluate(() => [...document.querySelectorAll('header a[href^="/register"]')][0].click());
      await page.waitForFunction(() => location.pathname === '/register' && document.documentElement.lang === 'en', { timeout: 20000 }).catch(() => {}); await sleep(1500);
      const r = await page.evaluate(() => ({ path: location.pathname, lang: document.documentElement.lang, ko: ([...document.querySelectorAll('main,form')].map((e) => e.innerText).join('').match(/[가-힣]/g) || []).length, stored: localStorage.getItem('i18nextLng') }));
      push('③ → 가입 화면은 영어 · 저장값 안 생김', r.path === '/register' && r.lang === 'en' && r.ko === 0 && r.stored === null, r);
      await page.goto(`${BASE}/pricing/`, { waitUntil: 'domcontentloaded' }); await ready(page);
      await page.click('[data-testid="lang-band-go"]'); await page.waitForFunction(() => location.pathname === '/en/pricing/', { timeout: 20000 }).catch(() => {}); await ready(page); const e = await read(page);
      push('③ 띠를 누르면 /en/pricing/ 영어 · 띠 사라짐', e.path === '/en/pricing/' && e.lang === 'en' && !HANGUL.test(e.h1 || '가') && !e.band, e);
      await page.goto(`${BASE}/pricing/`, { waitUntil: 'domcontentloaded' }); await ready(page); await page.click('[data-testid="lang-band-close"]'); await sleep(200);
      await page.goto(`${BASE}/features/`, { waitUntil: 'domcontentloaded' }); await ready(page); const c = await read(page);
      push('③ 띠를 닫으면 다시 안 뜸', !c.band && c.lang === 'ko', { band: c.band, lang: c.lang });
      await ctx.close();
    });
    step('③ 한국어 브라우저', async () => {
      const { ctx, page } = await open(browser, { lang: 'ko-KR' });
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }); await ready(page); const a = await read(page);
      await page.goto(`${BASE}/en/pricing/`, { waitUntil: 'domcontentloaded' }); await ready(page); const s = await read(page);
      push('③ 한국어 브라우저 — 한국어 주소 띠 없음 · /en 띠 있음', !a.band && a.lang === 'ko' && s.band && s.lang === 'en', { a: a.band, s: s.band });
      await page.evaluate(() => [...document.querySelectorAll('header a[href^="/login"]')][0].click());
      await page.waitForFunction(() => document.documentElement.lang === 'ko', { timeout: 20000 }).catch(() => {});
      const l = await page.evaluate(() => ({ p: location.pathname, lang: document.documentElement.lang })); push('③ /en 을 보고 로그인으로 가면 한국어', l.p === '/login' && l.lang === 'ko', l);
      await ctx.close();
    });
    step('④ KO·EN', async () => {
      const { ctx, page } = await open(browser, { lang: 'ko-KR' });
      await page.goto(`${BASE}/pricing/`, { waitUntil: 'domcontentloaded' }); await ready(page);
      const href = await page.evaluate(() => { const a = document.querySelector('[data-testid="landing-lang-en"]'); return { tag: a?.tagName, href: a?.getAttribute('href') }; });
      await page.evaluate(() => window.scrollTo(0, 900)); await sleep(500);
      await page.click('[data-testid="landing-lang-en"]'); await page.waitForFunction(() => location.pathname === '/en/pricing/', { timeout: 20000 }).catch(() => {}); await sleep(1500);
      const s = await read(page); const y = await page.evaluate(() => window.scrollY); const st = await page.evaluate(() => localStorage.getItem('i18nextLng'));
      push('④ EN = <a href="/en/pricing/"> · 영어 · 보던 자리 · 고른 언어 기억', href.tag === 'A' && href.href === '/en/pricing/' && s.lang === 'en' && Math.abs(y - 900) <= 4 && st === 'en', { href, lang: s.lang, y, st });
      await page.goBack(); await page.waitForFunction(() => document.documentElement.lang === 'ko', { timeout: 20000 }).catch(() => {}); const k = await read(page);
      push('④ 뒤로 = 한국어 주소·한국어', k.path === '/pricing/' && k.lang === 'ko' && HANGUL.test(k.title), k);
      await ctx.close();
    });
    step('⑤ 로그인', async () => {
      const { ctx, page } = await open(browser, { init: () => { const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); const u = String(a[0]?.url || a[0]); if (!/\/api\/auth\/(me|refresh)/.test(u) || !r.ok) return r; const j = await r.clone().json().catch(() => null); if (!j?.data) return r; if (j.data.language !== undefined) j.data.language = 'en'; if (j.data.user) j.data.user.language = 'en'; window.__me = (window.__me || 0) + 1; return new Response(JSON.stringify(j), { status: r.status, headers: r.headers }); }; } });
      await b.login(page);
      await page.goto(`${BASE}/pricing/`, { waitUntil: 'domcontentloaded' }); await ready(page); await sleep(2500); const s = await read(page); const me = await page.evaluate(() => window.__me || 0);
      push('⑤ 영어 계정 /pricing/ = 한국어 + 띠', me > 0 && s.lang === 'ko' && HANGUL.test(s.h1 || '') && s.band, { me, ...s });
      await page.evaluate(() => { history.pushState({}, '', '/profile'); dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
      await page.waitForFunction(() => document.documentElement.lang === 'en', { timeout: 20000 }).catch(() => {}); await sleep(1500); const o = await page.evaluate(() => ({ lang: document.documentElement.lang, p: location.pathname }));
      push('⑤ → 앱 화면은 계정 언어(영어)', o.lang === 'en', o); await ctx.close();
    });
    step('⑥ 폰 앱', async () => {
      const { ctx, page } = await open(browser, { w: 390, native: true });
      await page.goto(`${BASE}/guide/`, { waitUntil: 'domcontentloaded' }); await ready(page); const s = await read(page);
      push('⑥ 폰 앱 흉내 /guide/ — 앱 언어(영어) 그대로 · 띠 없음', s.lang === 'en' && !s.band && s.ko < s.en, s); await ctx.close();
    });
    for (const w of [390, 820, 1440]) step(`⑦ ${w}`, async () => {
      const { ctx, page } = await open(browser, { w });
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }); await ready(page);
      const g = await page.evaluate(() => { const V = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && !!h && e.contains(h); };
        const band = document.querySelector('[data-testid="lang-band"]'); const nav = document.querySelector('[data-testid="landing-gnb"]');
        return { go: V(document.querySelector('[data-testid="lang-band-go"]')), close: V(document.querySelector('[data-testid="lang-band-close"]')), gap: Math.round(nav.getBoundingClientRect().top - band.getBoundingClientRect().bottom), over: document.documentElement.scrollWidth - innerWidth }; });
      if (process.env.KOFIRST_SHOT) await page.screenshot({ path: `${process.env.KOFIRST_SHOT}/band-${w}.png` });
      push(`⑦ ${w}px 띠 보임·닫기 눌림·머리줄과 안 겹침·넘침 0`, g.go && g.close && g.gap === 0 && g.over <= 0, g); await ctx.close();
    });
    await flush();
  } catch (e) { push('실행', false, e.stack || e.message); } finally { if (browser) await browser.close().catch(() => {}); }
  return results;
}
module.exports = { name: '한국어 주소는 구글봇에게도 한국어', run };
