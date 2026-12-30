// 한국어 홈(장면형) 검사 — canary-home-story 가 부른다 (docs/HOME_SCENE_DESIGN.md §검사)
//   대조군: HS_CONTROL=1 — 상담 단추 주소를 바꾸고 · Google 심사 문장을 가리고 · «예시» 표시 하나를 지우면 빨강 3개가 나와야 한다.
const { BASE } = require('./browser');

const ORDER = ['home-hero', 'home-scenes', 'home-what', 'home-steps', 'home-profit', 'home-examples', 'home-own-case', 'home-faq', 'home-maker', 'home-final-cta', 'home-purpose'];
const LINKS = {
  'home-hero-start': '/register', 'home-hero-call': '/start-call', 'home-steps-start': '/register', 'home-final-start': '/register',
  'home-call-link': '/start-call', 'home-pricing-link': '/pricing', 'home-about-link': '/about', 'home-privacy-link': '/privacy',
};
const BANNED = 'AX|운영체계|워크플로우|수익성 엔진|컨텍스트 전환|최적화|혁신|통합 플랫폼|하나로 연결|진단';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function openKo(browser, w, h, path) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
  await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' }); Object.defineProperty(navigator, 'languages', { get: () => ['ko'] }); });
  await page.setRequestInterception(true);
  page.on('request', (r) => (/landing-visits/.test(r.url()) ? r.abort() : r.continue()));
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(확인|거부)$/.test(x.innerText.trim())); if (b) b.click(); });
  return { ctx, page };
}

async function checkHome(browser, ok, [w, h]) {
  const tag = `${w}px 한국어 홈`; const { ctx, page } = await openKo(browser, w, h, '/');
  try {
    await page.waitForSelector('[data-testid="home-purpose"]'); await sleep(900);
    const top = await page.evaluate(() => Object.fromEntries(['home-h1', 'home-hero-start', 'home-hero-call'].map((id) => { const e = document.querySelector(`[data-testid="${id}"]`); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [id, { top: Math.round(r.top), bottom: Math.round(r.bottom), seen: r.top >= 0 && r.bottom <= innerHeight && !!x && e.contains(x) }]; })));
    ok(`${tag} 첫 화면 — H1·단추 두 개가 스크롤 없이 보임`, Object.values(top).every((v) => v.seen), top);
    if (process.env.HS_CONTROL) await page.evaluate(() => { document.querySelector('[data-testid="home-call-link"]').setAttribute('href', '/contact/'); document.querySelector('[data-testid="home-purpose"]').style.opacity = '0'; document.querySelector('[data-testid="home-example"] span').remove(); });
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += Math.round(h * 0.7)) { await page.evaluate((v) => scrollTo(0, v), y); await sleep(50); }
    await sleep(900);
    // 늦게 받는 그림(loading=lazy)을 다 받은 뒤 잰다 — 최대 10초, 못 받으면 broken 에 걸린다
    await page.evaluate(() => Promise.race([Promise.all([...document.querySelectorAll('[data-testid^="home-"] img')].map((i) => i.decode().catch(() => null))), new Promise((r) => { setTimeout(r, 10000); })]));
    const s = await page.evaluate((order, links, banned) => {
      const el = (id) => document.querySelector(`[data-testid="${id}"]`);
      const seen = (e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); let o = 1; for (let p = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return r.width > 20 && r.height > 10 && o > 0.95 && !!x && (x === e || e.contains(x)); };
      document.querySelectorAll('[data-testid="home-faq"] details').forEach((d) => { d.open = true; });
      const here = order.map(el); const missing = order.filter((_, i) => !here[i]);
      const must = [...here.filter(Boolean).flatMap((e) => [...e.querySelectorAll('h1,h2,h3,dd,li,summary,img,p')]), ...Object.keys(links).map(el)];
      const txt = here.filter(Boolean).map((e) => e.innerText).join('\n');
      const ex = [...document.querySelectorAll('[data-testid="home-example"]')];
      return {
        missing, unseen: must.filter((e) => !e || !seen(e)).map((e) => (e ? (e.dataset.testid || e.innerText || e.alt).slice(0, 24) : 'null')), n: must.length,
        order: here.every((e, i, a) => !i || !e || !a[i - 1] || e.getBoundingClientRect().top >= a[i - 1].getBoundingClientRect().bottom - 1),
        badLinks: Object.entries(links).filter(([id, to]) => (el(id)?.getAttribute('href') || '').replace(/\/$/, '') !== to).map(([id]) => [id, el(id)?.getAttribute('href')]),
        examples: ex.length, unmarked: ex.filter((e) => !/^예시/.test(e.innerText.trim())).length,
        hidden: !!el('home-stories'), numbers: !!el('home-case-numbers'), numbersText: el('home-case-numbers')?.innerText || null,
        raw: /homeKo\.|\{\{/.test(txt), banned: (txt.match(new RegExp(banned, 'g')) || []), purpose: /Google Calendar를 연결하면/.test(el('home-purpose')?.innerText || ''),
        hero: document.querySelector('[data-testid="home-hero"] picture img')?.currentSrc.split('/').pop(),
        broken: [...document.querySelectorAll('[data-testid^="home-"] img')].filter((i) => !i.naturalWidth).map((i) => i.src), over: document.documentElement.scrollWidth - innerWidth,
      };
    }, ORDER, LINKS, BANNED).catch((e) => ({ err: e.message }));
    ok(`${tag} 구역 11개 순서 · 글자·그림이 다 보임 · 넘침 0 · 글자 열쇠 0 · 안 쓰는 말 0`, !s.err && !s.missing.length && !s.unseen.length && s.order && s.over <= 0 && !s.raw && !s.banned.length && !s.broken.length && s.hero === (w < 768 ? 'team-tasks-m.webp' : 'team-tasks.webp'), s);
    ok(`${tag} 단추 8곳 도착 주소`, !s.err && !s.badLinks.length, s.badLinks || s.err);
    ok(`${tag} «예시» 카드 3장에 모두 표시 · 고객 이야기는 숨김 · 심사 문장 있음`, s.examples === 3 && s.unmarked === 0 && !s.hidden && s.purpose, s);
    if (process.env.HS_SHOT) { await page.evaluate(() => { document.querySelectorAll('[data-testid="home-faq"] details').forEach((d) => { d.open = false; }); scrollTo(0, 0); }); await sleep(300); await page.screenshot({ path: `${process.env.HS_SHOT}/after-home-${w}-top.png` }); /* fullPage 는 폭을 잠깐 바꿔 폰 그림이 찍힌다 — 창을 길게 늘려 찍는다 */ await page.setViewport({ width: w, height: await page.evaluate(() => document.documentElement.scrollHeight), isMobile: w < 900, hasTouch: w < 900 }); await sleep(1200); await page.screenshot({ path: `${process.env.HS_SHOT}/after-home-${w}-full.png` }); }
  } catch (e) { ok(`${tag} 오류`, false, e.message); } finally { await ctx.close(); }
}

/** 검색 로봇이 받는 원본 HTML 과, 같은 파일을 껍데기로 쓰는 앱 화면의 제목 */
async function checkTitle(browser, ok) {
  let html = await (await fetch(`${BASE}/`)).text();
  // 개발서버는 빌드할 때마다 생성물이 원본으로 돌아간다(운영은 배포 스크립트가 만든다) — 없으면 만들고 잰다
  if (!html.includes('data-seo-generated')) {
    require('child_process').execFileSync('node', ['scripts/generate-seo.js'], { cwd: require('path').join(__dirname, '../../../dev-backend'), stdio: 'ignore', timeout: 60000 });
    html = await (await fetch(`${BASE}/`)).text();
  }
  const title = (html.match(/<title[^>]*>([^<]*)/) || [])[1]; const desc = (html.match(/name="description" content="([^"]*)/) || [])[1];
  ok('한국어 홈 원본 HTML — 제목·설명·본문·심사 문장', title === 'PlanQ | 고객 일을 맡아 하는 팀의 업무툴' && /^고객의 부탁이 카톡으로/.test(desc) && html.includes('지금 누가 하고 있나요?') && html.includes('Google Calendar를 연결하면') && !html.includes('homeKo.'), { title, desc });
  const { ctx, page } = await openKo(browser, 1280, 800, '/login');
  ok('앱 화면(/login)의 탭 제목은 그대로', (await page.title()) === 'PlanQ — 일을 일답게 하다', await page.title()); await ctx.close();
}

/** 홈에서 옮긴 비교표 — 한국어 기능 페이지에 표와 비교 글 링크가 있다 */
async function checkFeatures(browser, ok, [w, h]) {
  const { ctx, page } = await openKo(browser, w, h, '/features/');
  try {
    await page.waitForSelector('[data-testid="landing-compare"]');
    const f = await page.evaluate(async () => { const e = document.querySelector('[data-testid="landing-compare"]'); e.scrollIntoView(); await new Promise((r) => { setTimeout(r, 1200); }); return { rows: /왜 슬랙이나 노션이 아니라/.test(e.innerText), links: e.querySelectorAll('a[href^="/compare/"]').length, details: !!document.querySelector('[data-testid="features-details-link"][href="/details/"]'), over: document.documentElement.scrollWidth - innerWidth }; });
    ok(`${w}px 기능 페이지 — 홈에서 옮긴 비교표·비교 글 링크·디테일 링크 · 넘침 0`, f.rows && f.links >= 5 && f.details && f.over <= 0, f);
    if (process.env.HS_SHOT) await page.screenshot({ path: `${process.env.HS_SHOT}/after-features-compare-${w}.png` });
  } catch (e) { ok(`${w}px 기능 페이지 오류`, false, e.message); } finally { await ctx.close(); }
}

exports.checkKo = (browser, ok) => Promise.all([
  ...[[375, 812], [820, 1180], [1440, 900]].map((v) => checkHome(browser, ok, v)),
  checkTitle(browser, ok).catch((e) => ok('제목 검사 오류', false, e.message)),
  ...[[375, 812], [1440, 900]].map((v) => checkFeatures(browser, ok, v)),
]);
