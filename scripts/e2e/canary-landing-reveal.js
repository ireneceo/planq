// canary-landing-reveal — 공개 페이지에서 «스크롤하면 나타나는 구역»(hooks/useReveal)이 길이와 상관없이 보이는가 (2026-12-22)
//
//   운영 /insights 가 글 100개(구역 높이 8,191px · 폰 23,138px)일 때 통째로 빈 화면이었다 — «구역의 15% 가 보여야» 나타나게 해서
//   화면보다 훨씬 긴 구역은 영원히 조건을 못 채웠다. 글이 적은 개발서버에서는 멀쩡했다 → 여기서는 긴 목록을 만들어 잰다.
//   ① /insights · /en/insights — 글 120개(응답만 바꿔 끼움, DB 안 건드림): 첫 화면 → 3,200px 내림 → «가이드 영상» → 다시 «전체»
//   ② 공개 페이지 전부 — 0.4화면씩 끝까지 내리며, 화면(위 90%)에 걸친 구역이 나타났는지
//   대조군: LRV_CONTROL=1 — 옛 조건(15%)을 되살린다. ①이 뒤집혀야 믿는다.
//   사진: LRV_SHOTS=<폴더>
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.LRV_CONTROL === '1';
const SHOTS = process.env.LRV_SHOTS || '';
const SIZES = [['폰', 390, 844], ['데스크탑', 1280, 800], ['태블릿', 820, 1180]];
const PAGES = require('../../dev-frontend/public/seo-pages.json');
const pathsOf = () => { const s = new Set(); JSON.stringify(PAGES, (k, v) => { if (k === 'path' && typeof v === 'string') s.add(v); return v; }); return [...s]; };

function longPosts() {
  const cats = ['updates', 'updates', 'updates', 'insights', 'guide-video', 'updates', 'cases', 'updates'];
  const data = Array.from({ length: 120 }, (_, i) => ({
    slug: `reveal-check-${i}`, title_ko: `긴 목록 확인 ${i}`, title_en: `Long list check ${i}`,
    summary_ko: '목록이 길어도 카드가 보여야 합니다. 두 줄 정도 되는 요약을 넣어 높이를 맞춥니다.', summary_en: 'Cards must show however long the list is.',
    blog_category: cats[i % cats.length], published_at: '2026-12-01T00:00:00.000Z', est_minutes: 3,
  }));
  const orig = window.fetch;
  window.fetch = (u, o) => (String((u && u.url) || u).includes('/api/blog/posts')
    ? Promise.resolve(new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    : orig(u, o));
}
function oldThreshold() {
  const IO = window.IntersectionObserver;
  window.IntersectionObserver = class extends IO {
    constructor(cb, o) { super(cb, o && o.rootMargin === '0px 0px -10% 0px' ? { ...o, threshold: 0.15 } : o); }
  };
}
// 화면(위 90%)에 걸쳤는데 아직 숨은 구역 · 가장 긴 구역
const scan = () => {
  const all = [...document.querySelectorAll('.reveal')];
  const line = innerHeight * 0.9 - 26; // 26 = 나타나기 전 24px 내려가 있는 몫
  const hidden = all.filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > 2 && r.top < line && !el.classList.contains('in'); })
    .map((el) => `${Math.round(el.getBoundingClientRect().height)}px «${el.textContent.trim().slice(0, 20)}»`);
  return { n: all.length, hidden, max: Math.max(0, ...all.map((el) => Math.round(el.getBoundingClientRect().height))), end: scrollY + innerHeight >= document.documentElement.scrollHeight - 2 };
};
// 화면 안 글 카드 — 조상까지 곱한 진하기
const cards = () => {
  const vis = [...document.querySelectorAll('a[href*="/insights/reveal-check-"]')].filter((a) => { const r = a.getBoundingClientRect(); return r.top < innerHeight * 0.8 && r.bottom > 130; });
  const op = vis.map((a) => { let o = 1; for (let e = a; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; });
  const g = document.querySelector('a[href*="/insights/reveal-check-"]')?.closest('.reveal');
  return { total: document.querySelectorAll('a[href*="/insights/reveal-check-"]').length, inView: vis.length, minOpacity: op.length ? Math.min(...op) : null, y: Math.round(scrollY), h: g ? Math.round(g.getBoundingClientRect().height) : 0 };
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    // 폭마다 따로 된 브라우저 칸이라 둘씩 동시에 잰다(로그인·DB 안 씀). 셋을 한꺼번에 열면 메모리 자리표 상자(1,950MB)에 닿는다.
    const one = async ([tag, w, h]) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('planq:consent', 'denied'); } catch { /* 첫 문서 */ } });
      if (CONTROL) await page.evaluateOnNewDocument(oldThreshold);
      try {
        // ② 공개 페이지 전부
        let measured = 0; let longest = 0; const bad = [];
        for (const path of pathsOf()) {
          await page.goto(`${b.BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
          // 앱이 뜰 때까지(미리 만든 본문이 갈아끼워질 때까지) — 등장 구역이 없는 페이지도 있다
          await page.waitForFunction(() => !document.getElementById('seo-prerender') && document.body.innerText.length > 200, { timeout: 15000 });
          await sleep(500);
          for (let i = 0; i < 80; i += 1) {
            let s = await page.evaluate(scan);
            if (s.hidden.length) { await sleep(500); s = await page.evaluate(scan); }
            if (i === 0) measured += s.n;
            longest = Math.max(longest, s.max);
            if (s.hidden.length) { bad.push(`${path} ${s.hidden[0]}`); break; }
            if (s.end || !s.n) break;
            await page.evaluate(() => window.scrollBy({ top: innerHeight * 0.4, behavior: 'instant' })); await sleep(120);
          }
        }
        push(`${tag} · 공개 페이지 ${pathsOf().length}개 — 화면에 들어온 구역이 모두 나타난다`, measured > 0 && !bad.length, `구역 ${measured}개 · 가장 긴 것 ${longest}px${bad.length ? ` · 안 나타남: ${bad.join(' / ')}` : ''}`);

        // ① 긴 글 목록
        await page.evaluateOnNewDocument(longPosts);
        for (const path of ['/insights', '/en/insights']) {
          await page.goto(`${b.BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
          await page.waitForSelector('a[href*="/insights/reveal-check-"]', { timeout: 15000 });
          await sleep(1200);
          const steps = {};
          const shot = async (k) => { steps[k] = await page.evaluate(cards); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${CONTROL ? 'old' : 'new'}-${w}-${path.replace(/\//g, '')}-${k}.png` }); };
          const pickTab = (i) => page.evaluate((n) => document.querySelectorAll('[role="tablist"] [role="tab"]')[n].click(), i);
          const to = async (y) => { await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y); await sleep(1000); };
          await to(300); await shot('top');
          await to(3200); await shot('scrolled');
          await to(0); await pickTab(2); await to(300); await shot('guide');   // 2 = guide-video
          await pickTab(0); await to(3200); await shot('all');
          const ok = Object.values(steps).every((s) => s.inView > 0 && s.minOpacity > 0.99) && steps.all.total === 120 && steps.guide.total === 15;
          push(`${tag} · ${path} 글 120개 — 위·내림·가이드 영상·다시 전체에서 카드가 보인다`, ok, JSON.stringify(steps));
        }
      } catch (e) { push(`${tag} · 오류`, false, e.message.slice(0, 200)); }
      finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
    };
    const queue = [...SIZES];
    await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return results;
}

module.exports = { name: '공개 페이지 — 스크롤하면 나타나는 구역이 길이와 상관없이 보인다 (3폭)', run };
