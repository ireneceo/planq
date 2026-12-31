// 한국어 홈(장면형) 검사 — canary-home-story 가 부른다 (docs/HOME_SCENE_DESIGN.md §검사)
//   대조군: HS_CONTROL=1 — 상담 단추 주소를 바꾸고 · Google 심사 문장을 가리고 · «예시» 표시 하나를 지우면 빨강 3개가 나와야 한다.
const { BASE } = require('./browser');

const ORDER = ['home-hero', 'home-try', 'home-scenes', 'home-what', 'home-steps', 'home-profit', 'home-examples', 'home-own-case', 'home-faq', 'home-maker', 'home-final-cta', 'home-purpose'];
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
    ok(`${tag} 구역 12개 순서 · 글자·그림이 다 보임 · 넘침 0 · 글자 열쇠 0 · 안 쓰는 말 0`, !s.err && !s.missing.length && !s.unseen.length && s.order && s.over <= 0 && !s.raw && !s.banned.length && !s.broken.length && s.hero === (w < 768 ? 'team-tasks-m.webp' : 'team-tasks.webp'), s);
    ok(`${tag} 단추 8곳 도착 주소`, !s.err && !s.badLinks.length, s.badLinks || s.err);
    ok(`${tag} «예시» 카드 3장에 모두 표시 · 고객 이야기는 숨김 · 심사 문장 있음`, s.examples === 3 && s.unmarked === 0 && !s.hidden && s.purpose, s);
    if (process.env.HS_SHOT) { await page.evaluate(() => { document.querySelectorAll('[data-testid="home-faq"] details').forEach((d) => { d.open = false; }); scrollTo(0, 0); }); await sleep(300); await page.screenshot({ path: `${process.env.HS_SHOT}/after-home-${w}-top.png` }); /* fullPage 는 폭을 잠깐 바꿔 폰 그림이 찍힌다 — 창을 길게 늘려 찍는다 */ await page.setViewport({ width: w, height: await page.evaluate(() => document.documentElement.scrollHeight), isMobile: w < 900, hasTouch: w < 900 }); await sleep(1200); await page.screenshot({ path: `${process.env.HS_SHOT}/after-home-${w}-full.png` }); }
  } catch (e) { ok(`${tag} 오류`, false, e.message); } finally { await ctx.close(); }
}

/** 직접 눌러 보는 칸 — 실제 결과 · 한도/실패 때 «예시» · 나가는 요청 하나 · 브라우저에 안 남김 (docs/HOME_TRY_DESIGN.md)
 *   폭 하나(1440)만 진짜 서버를 부르고(예시 글이라 하루 한 번만 AI), 나머지는 답을 가로챈다 — 공개 주소라 분당 3번이 한도다. */
async function checkTry(browser, ok, [w, h], real) {
  const tag = `${w}px 눌러 보는 칸`; const mark = '표식원문배너'; const { ctx, page } = await openKo(browser, w, h, '/');
  try {
    let reply = null; const out = [];
    page.removeAllListeners('request');
    page.on('request', (r) => {
      if (/landing-visits/.test(r.url())) return r.abort();
      if (r.method() !== 'GET') out.push([new URL(r.url()).pathname, r.postData() || '']);
      if (/\/api\/home-try/.test(r.url()) && !real) return reply === 'cut' ? r.abort() : r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: reply }) });
      return r.continue();
    });
    const go = async () => { await page.click('[data-testid="home-try-go"]'); await page.waitForSelector('[data-testid="home-try-count"]', { timeout: 20000 }); return page.evaluate(() => { const q = (i) => document.querySelector(`[data-testid="${i}"]`); const b = q('home-try-out'); b.scrollIntoView({ block: 'center', behavior: 'instant' }); const seen = [...b.querySelectorAll('p,a')].every((e) => { const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.width > 10 && !!x && (x === e || e.contains(x)); }); return { ex: !!q('home-try-example'), count: q('home-try-count').innerText, rows: [...document.querySelectorAll('[data-testid="home-try-task"]')].map((e) => e.innerText.split('\n').filter(Boolean)), after: b.innerText.includes('받은 사람만 알던 부탁이, 이제 팀 모두에게 보입니다.'), cta: q('home-try-start').getAttribute('href').replace(/\/$/, ''), seen, over: document.documentElement.scrollWidth - innerWidth }; }); };
    await page.waitForSelector('[data-testid="home-try-input"]'); await page.$eval('[data-testid="home-try"]', (e) => e.scrollIntoView()); await sleep(1000);
    const first = await page.evaluate(() => { const i = document.querySelector('[data-testid="home-try-input"]'); return { v: i.value, name: i.getAttribute('name'), form: !!i.closest('form'), fs: parseFloat(getComputedStyle(i).fontSize), said: document.querySelector('[data-testid="home-try"]').innerText }; });
    ok(`${tag} 예시 글·단추가 있고 폼·이름 없음 · 글자 16px 이상(폰 확대 방지)`, first.v === '배너 문구 이걸로 바꿔 주세요, 금요일까지요. 아 그리고 로고도 좀 키워 주세요!' && !first.name && !first.form && first.fs >= 16 && first.said.includes('최근에 받은 부탁, 여기에 붙여 넣어 보세요') && first.said.includes('할 일로 바꿔 보기'), first);
    ok(`${tag} «저장하지 않습니다» 와 OpenAI 보관 사실이 같이 보임 · 예시 버튼 3개`, ['가입하지 않아도 됩니다. 적은 글은 저장하지 않습니다.', 'AI 처리를 위해 OpenAI 로 보내며, OpenAI 는 악용 감시용으로 최대 30일 보관합니다. 학습에는 쓰지 않습니다.', '대행사 부탁', '디자인 수정 요청', '개발 오류 신고'].every((s) => first.said.includes(s)), first.said);
    if (real) {
      const r = await go(); ok(`${tag} 예시 글 — 진짜 서버의 결과(«예시» 표시 없음) 할 일 2개`, !r.ex && r.count === '할 일 2개' && r.rows.length === 2 && /금요일까지|오늘까지/.test(r.rows[0][1]) && r.rows[1][1] === '언제까지인지 고객에게 물어보기' && r.after && r.cta === '/register' && r.seen && r.over <= 0, r);
    } else {
      await page.click('[data-testid="home-try-input"]', { clickCount: 3 }); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.type('[data-testid="home-try-input"]', mark);
      reply = { tasks: [{ title: '메뉴판 고치기', due_date: '2027-03-15', due_in: 40 }] }; const a = await go();
      ok(`${tag} 고친 글 — 받은 결과 그대로 · 마감 글자`, !a.ex && a.count === '할 일 1개' && a.rows[0].join('|') === '메뉴판 고치기|3월 15일까지' && a.seen && a.over <= 0, a);
      const sample = '배너 문구 교체|금요일까지|로고 크게|언제까지인지 고객에게 물어보기';
      reply = { example: true, reason: 'limit' }; const b = await go(); ok(`${tag} 한도 — «예시» 표시와 준비된 결과`, b.ex && b.count === '할 일 2개' && b.rows.flat().join('|') === sample && b.seen && b.over <= 0, b);
      reply = 'cut'; const c = await go(); ok(`${tag} 연결 실패 — 같은 «예시»`, c.ex && c.rows.flat().join('|') === sample, c);
      reply = { tasks: [] }; const d = await go(); ok(`${tag} 부탁이 없는 글 — 할 일 0개(예시 아님)`, !d.ex && d.count === '할 일 0개' && !d.after, d);
      const kept = await page.evaluate((m) => ({ ls: JSON.stringify({ ...localStorage }).includes(m), ss: JSON.stringify({ ...sessionStorage }).includes(m), url: decodeURIComponent(location.href).includes(m), ck: document.cookie.includes(m) }), mark);
      const leak = out.filter(([p, body]) => p !== '/api/home-try' && decodeURIComponent(body.replace(/%(?![0-9a-f]{2})/gi, '%25')).includes(mark));
      ok(`${tag} 적은 글은 /api/home-try 한 곳으로만 · 브라우저에 안 남음`, out.filter(([p, body]) => p === '/api/home-try' && body.includes(mark)).length === 4 && !leak.length && !Object.values(kept).some(Boolean), { kept, leak, n: out.length });
    }
    if (process.env.HS_SHOT) { if (!real) { reply = { tasks: [{ title: '배너 문구 교체', due_date: '2027-01-01', due_in: 1 }, { title: '로고 크게', due_date: null, due_in: null }] }; await page.evaluate(() => document.querySelector('[data-testid="home-try-ex-agency"]').click()); await sleep(200); await go(); } await page.addStyleTag({ content: 'html{scroll-behavior:auto !important}' }); await page.$eval('[data-testid="home-try"]', (e) => e.scrollIntoView({ behavior: 'instant' })); await sleep(1200); if (w >= 1000) { await page.screenshot({ path: `${process.env.HS_SHOT}/home-try-${w}.png`, captureBeyondViewport: false }); } else { await (await page.$('[data-testid="home-try"]')).screenshot({ path: `${process.env.HS_SHOT}/home-try-${w}.png` }); } }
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
  ...[[375, 812], [820, 1180]].map((v) => checkTry(browser, ok, v, false)), checkTry(browser, ok, [1440, 900], true),
  checkTitle(browser, ok).catch((e) => ok('제목 검사 오류', false, e.message)),
  ...[[375, 812], [1440, 900]].map((v) => checkFeatures(browser, ok, v)),
]);
