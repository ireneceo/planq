// canary-public-scroll — 공개 페이지 이동은 맨 위에서 시작한다 (2026-12-25 · AI 테스트 방 de5977b7 가 찾음)
//
//   요금제 맨 아래 «소개자료 PDF 받기» 를 누르면 소개자료가 바닥글부터 열렸다(누른 뒤 scrollY 1671 / 폰 2802).
//   계약(components/Landing/PublicScrollManager 한 곳): 새로 연 화면 = 맨 위 · 뒤로/앞으로 = 보던 자리 ·
//     주소의 #항목 = 그 항목 · 같은 화면의 거르기(?q=·업종) = 그대로 · 로그인 뒤 앱 화면은 손대지 않는다.
//   대조군: PSCROLL_CONTROL=1 — window.scrollTo 를 못 쓰게 막는다. ①·③(글 맨 위)이 뒤집혀야 이 검사를 믿는다.
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.PSCROLL_CONTROL === '1';
// PSCROLL_ONLY=폰 처럼 한 폭만
const SIZES = [['데스크탑', 1440, 900, false], ['태블릿', 820, 1180, true], ['폰', 390, 844, true]].filter((x) => !process.env.PSCROLL_ONLY || x[0] === process.env.PSCROLL_ONLY);
// [출발, 도착] — 신고된 다섯 이동 + 영어 + 글 목록→글
const MOVES = [['/pricing', '/brochure'], ['/', '/brochure'], ['/features', '/brochure'], ['/pricing', '/features'], ['/brochure', '/pricing'],
  ['/pricing', '/about'], ['/about', '/insights'], ['/en/pricing', '/en/brochure']];
const y = (page) => page.evaluate(() => Math.round(window.scrollY));
const path = (page) => page.evaluate(() => location.pathname.replace(/\/+$/, '') || '/');

async function settle(page) { // 문서 높이가 0.6초 동안 그대로일 때까지
  let last = -1; let same = 0;
  for (let i = 0; i < 40 && same < 4; i++) { const h = await page.evaluate(() => document.documentElement.scrollHeight); same = h === last && h > 400 ? same + 1 : 0; last = h; await sleep(150); }
}
async function go(page, p) { await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('footer', { timeout: 30000 }); await settle(page); }
async function toBottom(page) { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(400); await settle(page); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(300); return y(page); }
// 화면 안 링크를 누른다(없으면 그 주소로 가는 링크가 없다는 뜻 — 미측정으로 남긴다)
async function clickLink(page, to) {
  return page.evaluate((t) => {
    const norm = (h) => (h || '').replace(/\/+$/, '') || '/';
    const as = [...document.querySelectorAll('a[href]')].filter((a) => norm(a.getAttribute('href')) === t && a.target !== '_blank');
    const a = as.reverse().find((x) => x.getClientRects().length); // 아래쪽(바닥글·하단 띠)부터
    if (!a) return false; a.click(); return true;
  }, to);
}
// 주소가 바뀌고 **새 화면이 그려질 때까지** — 새 화면 파일을 받는 동안은 주소만 먼저 바뀌고 옛 화면이 남아 있다(그때 재면 헛빨강)
const h1 = (page) => page.evaluate(() => { const e = document.querySelector('h1'); return e ? e.textContent : null; });
async function waitPath(page, to, oldH1) { for (let i = 0; i < 100; i++) { const n = await h1(page); if (await path(page) === to && n && n !== oldH1) return true; await sleep(100); } return false; }

async function run() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] }); };
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    const one = async ([label, w, h, touch]) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch });
      // 진짜 스크롤(검사가 부르는 것)은 두고 앱이 부르는 «맨 위로» 만 막는 대조군
      if (CONTROL) await page.evaluateOnNewDocument(() => { const o = window.scrollTo.bind(window); window.scrollTo = (...a) => { const t = typeof a[0] === 'object' ? a[0].top : a[1]; if (t === 0) return; o(...a); }; });
      for (const [from, to] of MOVES) {
        await go(page, from);
        const before = await toBottom(page);
        let old = await h1(page);
        const clicked = await clickLink(page, to);
        const arrived = clicked && await waitPath(page, to, old);
        await sleep(300); await settle(page);
        const after = await y(page);
        push(`${label} ① ${from} → ${to} 맨 위`, arrived && before > 200 && after === 0, `누르기 전 ${before} → ${after}${clicked ? '' : ' · 링크 없음'}`);
        if (from !== '/pricing' && from !== '/about') continue;
        // ② 뒤로 = 보던 자리 · 앞으로 = 거기서 보던 자리
        await page.evaluate(() => window.scrollTo(0, 500)); await sleep(500);
        old = await h1(page); await page.evaluate(() => history.back()); await waitPath(page, from, old); await sleep(600); await settle(page);
        const back = await y(page);
        push(`${label} ② 뒤로 ${to} → ${from} 보던 자리`, Math.abs(back - before) <= 4, `떠날 때 ${before} · 돌아와서 ${back}`);
        old = await h1(page); await page.evaluate(() => history.forward()); await waitPath(page, to, old); await sleep(600); await settle(page);
        const fwd = await y(page);
        push(`${label} ② 앞으로 ${from} → ${to} 보던 자리`, Math.abs(fwd - 500) <= 4, `500 · ${fwd}`);
      }
      // ③ 글 목록 → 글(맨 위) → 뒤로(목록 자리) → 앞으로(글 자리). 글 본문은 늦게 온다.
      await go(page, '/insights');
      await page.evaluate(() => window.scrollTo(0, 900)); await sleep(500);
      const listY = await y(page); let old = await h1(page);
      const slug = await page.evaluate(() => { const a = [...document.querySelectorAll('a[href^="/insights/"]')].find((x) => { const r = x.getBoundingClientRect(); return r.height && r.top > 80; }); if (!a) return null; const p = a.getAttribute('href').replace(/\/+$/, ''); a.click(); return p; });
      if (!slug) push(`${label} ③ 글 목록 → 글`, false, '글 링크가 없음 — 미측정');
      else {
        await waitPath(page, slug, old); await sleep(300); await settle(page);
        const top = await y(page);
        push(`${label} ③ 글 목록 → 글 맨 위`, top === 0, `목록 ${listY} → 글 ${top}`);
        await page.evaluate(() => window.scrollTo(0, 400)); await sleep(500); const artY = await y(page);
        old = await h1(page); await page.evaluate(() => history.back()); await waitPath(page, '/insights', old); await sleep(600); await settle(page);
        const lb = await y(page);
        push(`${label} ③ 뒤로 → 목록 보던 자리`, listY > 100 && Math.abs(lb - listY) <= 4, `${listY} · ${lb}`);
        old = await h1(page); await page.evaluate(() => history.forward()); await waitPath(page, slug, old); await sleep(600); await settle(page);
        const af = await y(page);
        push(`${label} ③ 앞으로 → 글 보던 자리`, Math.abs(af - artY) <= 4, `${artY} · ${af}`);
      }
      // ③-2 목록이 5초 늦게 와도 뒤로 = 보던 자리 (2026-12-31 — 4초 한도를 넘기면 900 → 7265 로 밀렸다)
      //   대조군: PSCROLL_NOBUSY=1 — 화면의 «받는 중»(aria-busy) 표시를 지운다. ③-2 가 빨개져야 한다.
      await go(page, '/insights');
      await page.evaluate((nobusy) => {
        const f = window.fetch.bind(window); window.__late = 0;
        window.fetch = async (...a) => { const r = await f(...a); if (String(a[0] && a[0].url || a[0]).includes('/api/blog/posts') && !/posts\//.test(String(a[0]))) { window.__late++; await new Promise((z) => setTimeout(z, 5000)); } return r; };
        if (nobusy) setInterval(() => document.querySelectorAll('[aria-busy]').forEach((e) => e.removeAttribute('aria-busy')), 5);
        window.scrollTo(0, 900);
      }, process.env.PSCROLL_NOBUSY === '1');
      await sleep(500); old = await h1(page); const ly = await y(page);
      const s2 = await page.evaluate(() => { const a = [...document.querySelectorAll('a[href^="/insights/"]')].find((x) => x.getBoundingClientRect().top > 80); if (!a) return null; a.click(); return a.getAttribute('href').replace(/\/+$/, ''); });
      if (!s2) push(`${label} ③-2 늦게 온 목록`, false, '글 링크가 없음 — 미측정');
      else {
        await waitPath(page, s2, old); await sleep(500); old = await h1(page);
        await page.evaluate(() => history.back()); await waitPath(page, '/insights', old); await sleep(6500); await settle(page);
        const late = await page.evaluate(() => window.__late); const yy = await y(page);
        push(`${label} ③-2 목록이 늦게 와도 뒤로 = 보던 자리`, late > 0 && ly > 100 && Math.abs(yy - ly) <= 4, `${ly} · ${yy} · 늦춘 응답 ${late}`);
      }
      // ④ #항목 — 주소로 바로 열기 두 곳, 화면 안 #링크
      for (const [url, id] of [['/pricing#referral', 'referral'], ['/features#foundation', 'foundation']]) {
        await page.goto('about:blank'); await go(page, url); await sleep(800); await settle(page);
        const t = await page.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id);
        push(`${label} ④ ${url} 그 항목`, Math.abs(t) <= 140, `항목 위쪽 ${t}px`);
      }
      await go(page, '/features');
      await page.evaluate(() => document.querySelector('a[href="#ai"]').click()); await sleep(900);
      const inTop = await page.evaluate(() => Math.round(document.getElementById('ai').getBoundingClientRect().top));
      push(`${label} ④ 화면 안 #ai 링크`, Math.abs(inTop) <= 140, `항목 위쪽 ${inTop}px`);
      await page.evaluate(() => history.back()); await sleep(900);
      push(`${label} ④ #ai 에서 뒤로 = 누르기 전 자리`, await y(page) <= 4, await y(page));
      // ⑤ 회사 찾기 업종 고르기 = 같은 화면의 거르기 — 보던 자리
      await go(page, '/directory');
      await page.evaluate(() => window.scrollTo(0, 120)); await sleep(300);
      const dy = await y(page);
      const cat = await page.evaluate(() => { const c = document.querySelector('[data-testid^="directory-cat-"]:not([data-testid="directory-cat-all"])'); if (!c) return false; c.click(); return true; });
      await sleep(900);
      push(`${label} ⑤ 회사 찾기 업종 고르기 — 자리 그대로`, cat && dy > 0 && Math.abs(await y(page) - dy) <= 4, cat ? `${dy} · ${await y(page)} · ${await path(page)}` : '업종 단추 없음 — 미측정');
      await ctx.close();
    };
    // 두 폭씩 동시 — 셋을 한꺼번에 열면 메모리 자리표(1500MB)를 넘는다(실측 1589)
    const queue = [...SIZES];
    await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
  } catch (e) { push('검사 실행', false, e.stack || e.message); } finally { if (browser) await browser.close().catch(() => null); }
  return results;
}
module.exports = { name: '공개 페이지 이동 — 새 화면 맨 위·뒤로 보던 자리·#항목 (3폭)', run };
if (require.main === module) run().then((r) => { r.sort((x, z) => (x.name < z.name ? -1 : 1)).forEach((x) => console.log(x.fail ? '❌' : '✅', x.name, '—', x.details.join(' '))); const f = r.filter((x) => x.fail).length; console.log('실패', f, '/', r.length); process.exit(f ? 1 : 0); });
