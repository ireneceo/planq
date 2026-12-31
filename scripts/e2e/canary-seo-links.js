// canary-seo-links — 비교 모음 · 이어서 보기 · 없는 페이지 (2026-12-31, 방 ef41cbe0 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 2단계)
//   ① /compare/·/en/compare/ 3폭: 카드 7장이 실제로 보임 · 넘침 0 · 눌러 낱장 → 모음으로 돌아오기
//   ② 글 → 기능·비교·시작 / 기능 묶음 → 글·쓰는 법 / 도움말 → 기능: 화면의 링크 = 검색용 규칙(services/contentLinks) · 누르면 그 자리(#)로
//   ③ 없는 주소 6개: 로그인 안 함 = «없는 페이지»+noindex·대표 주소 없음 / 있는 페이지로 가면 표시 걷힘 / 로그인 = 종전대로 홈 / 폰 앱 흉내 = 앱으로 / 연결 실패는 noindex 아님
//   ④ 인사이트 목록: 의도형 8개가 앞 · 업데이트가 뒤
//   양성 대조군: SEOLINKS_BASE=https://planq.kr(고치기 전 운영) — ①·②·③ 이 빨강이어야 한다.
const b = require('./lib/browser');
const L = require('../../dev-backend/services/contentLinks');
const cfg = require('../../dev-backend/config/contentLinks.json');
const seo = require('../../dev-frontend/public/seo-pages.json');
const T = { ko: require('../../dev-frontend/public/locales/ko/landing.json'), en: require('../../dev-frontend/public/locales/en/landing.json') };
const BASE = process.env.SEOLINKS_BASE || b.BASE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, { lang = 'ko-KR', w = 1440, native = false } = {}) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: w, height: w < 700 ? 844 : 900 });
  await page.evaluateOnNewDocument((l, nat) => {
    Object.defineProperty(navigator, 'language', { get: () => l }); Object.defineProperty(navigator, 'languages', { get: () => [l] });
    if (nat) { window.webkit = { messageHandlers: { bridge: { postMessage: () => {} } } }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', platform: 'ios', Plugins: {} }; }
  }, lang, native);
  return { ctx, page };
}
const go = async (page, p) => { await page.goto(BASE + p, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => [...document.querySelectorAll('h1')].some((e) => !e.closest('#seo-prerender') && e.innerText.trim()), { timeout: 30000 }).catch(() => {}); await sleep(600); };
const relOf = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} a`)].map((a) => ({ href: a.getAttribute('href'), label: a.innerText.replace(/\s*→\s*$/, '').trim() })), sel);
const same = (ui, want) => JSON.stringify(ui) === JSON.stringify(want);
const head = (page) => page.evaluate(() => ({ nf: !!document.querySelector('[data-testid="not-found"]'), robots: [...document.querySelectorAll('meta[name="robots"]')].map((m) => m.content).join(), canon: document.querySelector('link[rel=canonical]')?.getAttribute('href') || null, path: location.pathname, title: document.title, h1: [...document.querySelectorAll('h1')].find((e) => !e.closest('#seo-prerender'))?.innerText || '' }));

async function run() {
  const results = []; const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 700)] });
  const jobs = []; const step = (name, fn) => jobs.push(async () => { try { await fn(); } catch (e) { push(name, false, e.message); } });
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    for (const [pre, l] of [['', 'ko'], ['/en', 'en']]) for (const w of [390, 820, 1440]) step(`① ${pre}/compare/ ${w}`, async () => {
      const { ctx, page } = await open(browser, { w, lang: l === 'ko' ? 'ko-KR' : 'en-US' });
      await go(page, `${pre}/compare/`);
      const c = await page.evaluate(async () => { const out = []; for (const e of document.querySelectorAll('[data-testid="compare-hub-card"]')) { e.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 60)); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); out.push({ href: e.getAttribute('href'), vis: !!h && e.contains(h), clip: e.scrollWidth > e.clientWidth + 1, h: Math.round(r.height) }); } return { cards: out, over: document.documentElement.scrollWidth - innerWidth, foot: document.querySelector('[data-testid="landing-footer-compare"]')?.getAttribute('href') }; });
      if (process.env.SEOLINKS_SHOT) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${process.env.SEOLINKS_SHOT}/compare-${l}-${w}.png`, fullPage: true }); }
      const s = await head(page);
      push(`① ${pre}/compare/ ${w} 카드 7장 보임 · 넘침 0 · 바닥글 링크`, c.cards.length === 7 && c.cards.every((x) => x.vis && !x.clip && x.href.startsWith(`${pre}/compare/`)) && c.over <= 0 && c.foot === `${pre}/compare/` && !s.robots.includes('noindex') && s.canon === `https://planq.kr${pre}/compare/`, { ...c, canon: s.canon });
      if (w === 1440) {
        await page.evaluate(() => document.querySelector('[data-testid="compare-hub-card"]').click()); await page.waitForSelector('[data-testid="compare-back"]', { timeout: 15000 });
        await page.evaluate(() => document.querySelector('[data-testid="compare-back"]').click()); await page.waitForSelector('[data-testid="compare-hub-card"]', { timeout: 15000 }).catch(() => {});
        push(`① ${pre} 낱장 → 모음으로 돌아오기`, (await page.evaluate(() => location.pathname)) === `${pre}/compare/`, '');
      }
      await ctx.close();
    });
    for (const [pre, l] of [['', 'ko'], ['/en', 'en']]) {
      step(`② ${l} 글`, async () => {
        const { ctx, page } = await open(browser, { w: 390 });
        for (const slug of cfg.insightsFirst.slice(0, l === 'ko' ? 8 : 2)) {
          await go(page, `${pre}/insights/${slug}/`); await page.waitForSelector('[data-testid="related-links"]', { timeout: 15000 }).catch(() => {});
          const ui = await relOf(page, '[data-testid="related-links"]'); const want = L.forArticle(slug, T[l], seo.pages, pre);
          push(`② ${pre}/insights/${slug} 끝 링크 3개 = 검색용`, ui.length === 3 && same(ui, want), { ui, want });
        }
        if (process.env.SEOLINKS_SHOT && l === 'ko') { await page.evaluate(() => document.querySelector('[data-testid="related-links"]').scrollIntoView({ block: 'center' })); await sleep(300); await page.screenshot({ path: `${process.env.SEOLINKS_SHOT}/article-390.png` }); }
        const id = await page.evaluate(() => { const a = document.querySelector('[data-testid="related-links"] a'); a.click(); return a.getAttribute('href').split('#')[1]; });
        await page.waitForFunction((x) => { const e = document.getElementById(x); if (!e) return false; const t = e.getBoundingClientRect().top; return t > -5 && t < 200; }, { timeout: 15000 }, id).catch(() => {});
        push(`② ${l} 글의 기능 링크를 누르면 그 자리로`, await page.evaluate((x) => { const e = document.getElementById(x); const t = e && e.getBoundingClientRect().top; return !!e && t > -5 && t < 200; }, id), id);
        await ctx.close();
      });
      for (const w of l === 'ko' ? [390, 820, 1440] : [1440]) step(`② ${l} 기능 ${w}`, async () => {
        const { ctx, page } = await open(browser, { w }); await go(page, `${pre}/features/`);
        const ui = await relOf(page, '[data-testid^="feature-more-"]'); const want = L.forFeatures(T[l], seo.pages, pre);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (process.env.SEOLINKS_SHOT && l === 'ko') { await page.evaluate(() => document.querySelector('[data-testid="feature-more-q-talk"]').scrollIntoView({ block: 'center' })); await sleep(900); await page.screenshot({ path: `${process.env.SEOLINKS_SHOT}/features-${w}.png` }); }
        push(`② ${pre}/features/ ${w} 묶음 링크 = 검색용 · 넘침 0`, ui.length === 16 && same(ui, want) && over <= 0, { n: ui.length, over, diff: want.filter((x, i) => JSON.stringify(x) !== JSON.stringify(ui[i])).slice(0, 3) }); await ctx.close();
      });
      step(`② ${l} 도움말`, async () => {
        const { ctx, page } = await open(browser); await go(page, `${pre}/guide/a/invite-team/`); await page.waitForSelector('[data-testid="related-links"]', { timeout: 15000 }).catch(() => {});
        const ui = await relOf(page, '[data-testid="related-links"]'); push(`② ${pre}/guide/a/ 기능으로 가는 길 1개`, ui.length === 1 && ui[0].href.startsWith(`${pre}/features/`) && !!ui[0].label, ui); await ctx.close();
      });
    }
    step('② 서비스 lab', async () => { const { ctx, page } = await open(browser); await go(page, '/service/'); const h = await page.evaluate(() => [...document.querySelectorAll('[data-testid="service-lab"] a')].map((a) => a.href)); push('② /service/ lab 글 2개 · 표식', h.length === 2 && h.every((x) => /^https:\/\/lab\.planq\.kr\/[\w-]+\/\?utm_source=planq&utm_medium=referral&utm_campaign=service_page$/.test(x)), h); await ctx.close(); });
    step('③ 없는 주소', async () => {
      const { ctx, page } = await open(browser);
      for (const p of ['/no-such-page-x1', '/no/such/page', '/en/no-such-page', '/compare/no-such/']) { await go(page, p); const s = await head(page); push(`③ ${p} 없는 페이지 · noindex · 대표 주소 없음`, s.nf && s.robots.includes('noindex') && !s.canon && (p.startsWith('/en') ? /not found/i.test(s.h1) : /없는/.test(s.h1)), s); }
      if (process.env.SEOLINKS_SHOT) for (const w of [390, 1440]) { await page.setViewport({ width: w, height: 844 }); await sleep(300); await page.screenshot({ path: `${process.env.SEOLINKS_SHOT}/notfound-${w}.png` }); }
      await page.evaluate(() => [...document.querySelectorAll('[data-testid="not-found"] a')][1].click()); await page.waitForFunction(() => location.pathname === '/features/', { timeout: 15000 }); await sleep(1500); const f = await head(page);
      push('③ 있는 페이지로 옮기면 표시가 걷힌다', !f.robots.includes('noindex') && f.canon === 'https://planq.kr/features/' && /PlanQ/.test(f.title) && !/없는/.test(f.title), f);
      for (const p of ['/insights/no-such-post-x1/', '/guide/a/no-such-post-x1/']) { await go(page, p).catch(() => {}); await page.waitForFunction(() => [...document.querySelectorAll('meta[name="robots"]')].some((m) => /noindex/.test(m.content)), { timeout: 10000 }).catch(() => {}); const s = await head(page); push(`③ ${p} noindex`, s.robots.includes('noindex'), s); }
      await ctx.close();
    });
    step('③ 연결 실패', async () => {
      const { ctx, page } = await open(browser); await page.setRequestInterception(true); page.on('request', (r) => (/\/api\/blog\/posts\//.test(r.url()) ? r.respond({ status: 502, contentType: 'text/html', body: 'bad' }) : r.continue()));
      await page.goto(`${BASE}/insights/agency-workflow/`, { waitUntil: 'domcontentloaded' }); await sleep(4000); const s = await head(page); push('③ 서버가 잠깐 죽은 글은 noindex 아님', !s.robots.includes('noindex'), s); await ctx.close();
    });
    step('③ 폰 앱', async () => { const { ctx, page } = await open(browser, { w: 390, native: true }); await page.goto(`${BASE}/no-such-page-x1`, { waitUntil: 'domcontentloaded' }); await sleep(5000); const s = await head(page); push('③ 폰 앱 흉내 — 없는 페이지 화면이 아니라 앱으로', !s.nf && s.path !== '/no-such-page-x1', s); await ctx.close(); });
    if (BASE === b.BASE) step('③ 로그인', async () => { const { ctx, page } = await open(browser); await b.login(page); await page.goto(`${BASE}/no-such-page-x1`, { waitUntil: 'domcontentloaded' }); await sleep(6000); const s = await head(page); push('③ 로그인한 사람은 종전대로(탭 화면이 받는다 — 없는 페이지 화면·noindex 없음)', !s.nf && !s.robots.includes('noindex'), s);
      await page.goto(`${BASE}/inbox`, { waitUntil: 'domcontentloaded' }); await sleep(4000); const i = await head(page); push('③ 로그인한 앱 화면 그대로', i.path === '/inbox' && !i.nf && !i.robots.includes('noindex'), i);
      await page.goto(`${BASE}/guide/a/invite-team/`, { waitUntil: 'domcontentloaded' }); await sleep(4000); const g = await page.evaluate(() => ({ rel: !!document.querySelector('[data-testid="related-links"]'), t: document.body.innerText.length })); push('② 로그인한 사람의 도움말에는 소개 링크가 없다', !g.rel && g.t > 500, g); await ctx.close(); });
    step('④ 인사이트', async () => { const { ctx, page } = await open(browser); await go(page, '/insights/'); await page.waitForFunction(() => document.querySelectorAll('a[href^="/insights/"]').length > 20, { timeout: 15000 }).catch(() => {}); const h = await page.evaluate(() => [...document.querySelectorAll('a[href^="/insights/"]')].filter((a) => !a.closest('#seo-prerender,header,footer,nav') && /^\/insights\/[^/]+\/$/.test(a.getAttribute('href'))).map((a) => a.getAttribute('href')));
      const up = h.findIndex((x) => x.includes('/update-')); push('④ 의도형 8개 앞 · 업데이트 뒤', cfg.insightsFirst.every((s, i) => h[i] === `/insights/${s}/`) && (up === -1 || h.slice(up).filter((x) => !x.includes('/update-')).length <= 2), { first: h.slice(0, 9), up, n: h.length }); await ctx.close(); });
    await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
  } catch (e) { push('러너', false, e.message); } finally { if (browser) await browser.close().catch(() => {}); }
  return results;
}
module.exports = { run };
if (require.main === module) run().then((rs) => { rs.forEach((r) => console.log(r.fail ? '✗' : '✓', r.name, '—', r.details.join(' '))); const f = rs.filter((r) => r.fail).length; console.log(`검사 ${rs.length} · 실패 ${f}`); process.exit(f ? 1 : 0); });
