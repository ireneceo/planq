// canary-home-story — 홈 두 벌: 한국어 = 장면형(docs/HOME_SCENE_DESIGN.md · lib/home-scene) · 영어 = 종전 «겪는 말·시작 절차·자주 묻는 것»(docs/HOME_STORY_DESIGN.md)
//   대조군: HS_CONTROL=1 — 상담 링크 하나를 /register 로 바꾸고 폰 자랑 숨김을 풀면 빨강이 나와야 한다.
const { launch, BASE } = require('./lib/browser');
const { checkKo } = require('./lib/home-scene');
async function run() {
  const out = []; const ok = (n, pass, d) => out.push({ name: n, fail: pass ? 0 : 1, details: [d === undefined ? '' : JSON.stringify(d).slice(0, 700)] });
  const { browser } = await launch();
  try {
    await checkKo(browser, ok);
    await Promise.all([[375, 812, 'en', 0], [820, 1180, 'en', 0], [1440, 900, 'en', 0]].map(async ([w, h, lang, max]) => {
      const tag = `${w}px ${lang}`; const pre = lang === 'en' ? '/en' : '';
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      try {
        await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
        await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'language', { get: () => l }); Object.defineProperty(navigator, 'languages', { get: () => [l] }); }, lang === 'en' ? 'en-US' : 'ko-KR');
        let writes = 0; await page.setRequestInterception(true);
        page.on('request', (r) => { if (/landing-visits/.test(r.url())) { return r.abort(); } if (r.method() !== 'GET') writes += 1; return r.continue(); });
        await page.goto(`${BASE}${pre}/`, { waitUntil: 'networkidle2' }); await page.waitForSelector('[data-testid="home-faq"]');
        // 쿠키 안내를 먼저 닫는다 — 아래쪽 단추를 덮는다
        await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(확인|OK|Got it|Accept)$/i.test(x.innerText.trim())); if (b) b.click(); });
        const hero = await page.evaluate(() => { const r = (id) => { const x = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect(); return { t: x.top, b: x.bottom, l: x.left, r: x.right }; }; const a = r('home-hero-start'); const c = r('home-hero-call'); return { a, c, apart: a.r <= c.l || a.b <= c.t, vh: innerHeight }; });
        ok(`${tag} 첫 화면 — 가입 단추가 화면 안 · 상담 단추와 안 겹침`, hero.apart && hero.a.b <= hero.vh, hero);
        if (process.env.HS_CONTROL) await page.evaluate(() => { document.querySelector('[data-testid="home-steps-call"]').setAttribute('href', '/register/'); document.querySelectorAll('[data-testid^="landing-detail-"]').forEach((e) => { if (/^(?!landing-details)/.test(e.dataset.testid)) e.style.display = 'flex'; }); });
        const H = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < H; y += Math.round(h * 0.7)) { await page.evaluate((v) => scrollTo(0, v), y); await new Promise((r) => { setTimeout(r, 60); }); }
        await new Promise((r) => { setTimeout(r, 900); });
        const s = await page.evaluate(() => {
          const el = (id) => document.querySelector(`[data-testid="${id}"]`);
          const seen = (e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); let o = 1; for (let p = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return r.width > 40 && r.height > 20 && o > 0.95 && !!x && (x === e || e.contains(x)); };
          const must = [...document.querySelectorAll('[data-testid^="home-scene-"]'), ...['home-hero-promise', 'home-scenes-call', 'home-steps-call', 'home-call-link'].map(el), ...document.querySelectorAll('[data-testid="home-steps"] h3, [data-testid="home-faq"] summary')];
          const main = document.querySelector('main') || document.body;
          return {
            unseen: must.filter((e) => !seen(e)).map((e) => e.dataset.testid || e.innerText.slice(0, 20)), n: must.length,
            order: ['home-scenes', 'home-q-section', 'home-brag-section', 'home-steps', 'home-faq', 'home-final-cta'].map((i) => el(i).getBoundingClientRect().top).every((v, i, a) => !i || v > a[i - 1]),
            calls: [...document.querySelectorAll('[data-testid^="home-"][href*="start-call"]')].map((a) => a.getAttribute('href')), old: document.querySelectorAll('a[href*="/contact?type="],a[href*="/contact/?type="]').length,
            brag: [...document.querySelectorAll('[data-testid="home-brag-section"] h3')].filter((e) => e.getBoundingClientRect().height > 0).length,
            open: document.querySelectorAll('[data-testid="home-faq"] details[open]').length, over: document.documentElement.scrollWidth - innerWidth,
            raw: /home(Scenes|Steps|Faq)\.|\{\{/.test(main.innerText), bad: ['home-scenes', 'home-steps', 'home-faq'].filter((i) => /진단|후기|₩|\d원/.test(el(i).innerText)), H: document.documentElement.scrollHeight,
          };
        });
        ok(`${tag} 새 구역이 다 보임 · 순서 · 글자 열쇠 노출 0 · 넘침 0 · 쓰면 안 되는 말 0`, !s.unseen.length && s.n === 18 && s.order && !s.raw && s.over <= 0 && !s.bad.length, s);
        ok(`${tag} 상담 링크 4개가 모두 ${pre}/start-call/ · 옛 주소 0`, s.calls.length === 4 && s.calls.every((u) => u.replace(/\/$/, '') === `${pre}/start-call`) && s.old === 0, s.calls);
        ok(`${tag} 자랑 카드 ${w <= 640 ? 4 : 12}장${max ? ` · 길이 ≤ ${max}` : ''}`, s.brag === (w <= 640 ? 4 : 12) && (!max || s.H <= max), { brag: s.brag, H: s.H });
        writes = 0;
        const act = await page.evaluate(async () => {
          const wait = () => new Promise((r) => { setTimeout(r, 80); }); const txt = () => document.querySelector('[data-testid="home-scenes-result"]').innerText;
          const c = (i) => document.querySelector(`[data-testid="home-scene-${i}"]`); const r = [txt()];
          c(0).click(); await wait(); r.push(txt(), c(0).getAttribute('aria-pressed')); c(1).click(); c(2).click(); await wait(); r.push(txt()); c(0).click(); c(1).click(); c(2).click(); await wait(); r.push(txt());
          const d = document.querySelector('[data-testid="home-faq"] details'); d.querySelector('summary').click(); await wait(); return { r, faq: d.open && d.querySelector('summary + *').getBoundingClientRect().height > 10 };
        });
        const [z, one, on, many, back] = act.r;
        ok(`${tag} 누르면 세어짐(0→1→3→0) · 아무것도 안 보냄 · 질문은 닫힌 채 시작해 열림`, /1/.test(one) && on === 'true' && /3/.test(many) && z === back && z !== one && writes === 0 && s.open === 0 && act.faq, { act, writes });
        if (process.env.HS_SHOT) for (const id of ['home-scenes', 'home-steps', 'home-faq']) await (await page.$(`[data-testid="${id}"]`)).screenshot({ path: `${process.env.HS_SHOT}/${id}-${w}-${lang}.png` });
        if (process.env.HS_SHOT) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${process.env.HS_SHOT}/top-${w}-${lang}.png` }); }
      } finally { await ctx.close(); }
    }));
  } finally { await browser.close(); }
  return out;
}
module.exports = { name: '홈 — 한국어 장면형 · 영어 종전 화면 · 상담 길', run };
