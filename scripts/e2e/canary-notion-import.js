// canary-notion-import — 노션에서 옮기기 화면 (docs/NOTION_IMPORT_DESIGN.md)
//   ① 이사 화면: 연결 → 견적 → 옮기기 → 맞춰 보기 → 되돌리기를 손님처럼 누르며 폰·태블릿·데스크탑 세 폭에서 넘침·글자 열쇠·가림을 잰다
//   ② 공개 버튼: 열려 있으면 자리마다 보이고 주소가 맞다 · 닫혀 있으면 하나도 없다(대조군)
//   진짜 노션 대신 dev-backend/scripts/checks/notion-serve.js(가짜 노션 + 진짜 라우트·일꾼)를 띄우고 /api/notion-import 만 그리로 돌린다. 사진은 NI_SHOTS=<폴더>.
const { launch, BASE, sleep, dismissBlockers } = require('./lib/browser');
const { spawn } = require('child_process');
const crypto = require('crypto');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const LOCAL = 'http://127.0.0.1:3993';
const SIZES = [['phone', 375, 812], ['tablet', 820, 1180], ['desktop', 1440, 900]];
const b64u = (x) => Buffer.from(x).toString('base64url');
const devCode = (as, next) => { const p = b64u(JSON.stringify({ as, scope: as === 'admin' ? {} : { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next })); return `v1.${p}.${crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest('base64url')}`; };
const tid = (id) => `[data-testid="${id}"]`;

/** /api/notion-import 를 시험 서버로. 노션 허락 화면은 «허락함» 으로 바로 돌아온다. open=null 이면 진짜 서버 그대로 */
async function wire(page, open) {
  let jar = '';
  await page.setRequestInterception(true);
  page.on('request', async (r) => {
    try {
      const u = new URL(r.url());
      if (/landing-visits|onboarding-events/.test(u.pathname) && r.method() === 'POST') return r.respond({ status: 204 });
      if (u.pathname === '/api/notion-import/open') return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { open } }) });
      if (u.pathname === '/v1/oauth/authorize') return r.respond({ status: 302, headers: { Location: `${BASE}/api/notion-import/callback?code=good&state=${encodeURIComponent(u.searchParams.get('state'))}` } });
      if (!u.pathname.startsWith('/api/notion-import')) return r.continue();
      const h = { 'Content-Type': 'application/json' }; if (r.headers().authorization) h.Authorization = r.headers().authorization; if (jar) h.Cookie = jar;
      const x = await fetch(LOCAL + u.pathname + u.search, { method: r.method(), headers: h, body: r.postData(), redirect: 'manual' });
      const sc = x.headers.get('set-cookie'); if (sc) jar = sc.split(';')[0];
      const loc = x.headers.get('location');
      if (loc) return r.respond({ status: 302, headers: { Location: new URL(loc, BASE).href.replace(LOCAL, BASE) } });
      return r.respond({ status: x.status, contentType: 'application/json', body: await x.text() });
    } catch (e) { return r.abort().catch(() => null) || e; }
  });
}

/** 세 폭에서: 가로 넘침 0 · 글자 열쇠 0 · must 가 가려지지 않고 보임 */
async function look(page, name, must, ok) {
  for (const [s, w, h] of SIZES) {
    await page.setViewport({ width: w, height: h }); await sleep(350);
    const r = await page.evaluate((ids) => {
      const main = document.querySelector('main') || document.body;
      const seen = (id) => { const e = document.querySelector(`[data-testid="${id}"]`); if (!e) return false; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); const x = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return b.width > 20 && b.height > 14 && b.left >= 0 && b.right <= innerWidth + 1 && !!x && (e.contains(x) || x.contains(e)); };
      const box = document.querySelector('[data-testid^="import-"]')?.closest('div')?.parentElement || main;
      return { unseen: ids.filter((i) => !seen(i)), over: document.documentElement.scrollWidth - innerWidth, clip: [...box.querySelectorAll('button,p,li,td,th')].filter((e) => e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline').map((e) => e.innerText.slice(0, 30)), raw: (main.innerText.match(/\b(est|res|why|hold|who|ask|connect|scan|steps|notionMove)\.[a-z_A-Z]+|\{\{/g) || []) };
    }, must);
    ok(`${name} ${s} — 보임 · 넘침 0 · 글자 열쇠 0`, !r.unseen.length && r.over <= 0 && !r.clip.length && !r.raw.length, r);
    if (process.env.NI_SHOTS) { await page.evaluate(() => { document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); }); await page.screenshot({ path: `${process.env.NI_SHOTS}/${name}-${s}.png` }); }
  }
}

async function moving(browser, ok) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.setDefaultTimeout(30000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.setViewport({ width: 1440, height: 900 }); await wire(page, true);
  await page.goto(`${BASE}/dev-login#code=${devCode('owner', '/import/notion')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(tid('import-start')); await dismissBlockers(page).catch(() => null);
  const click = async (id) => { await page.waitForSelector(tid(id)); await page.$eval(tid(id), (e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await sleep(150); await page.click(tid(id)); };
  const confirm = async () => { await sleep(400); const h = await page.$$('[role="dialog"] button, [role="alertdialog"] button'); await h[h.length - 1].click(); };
  const text = (id) => page.$eval(tid(id), (e) => e.innerText);
  await look(page, '1-connect', ['import-start', 'import-connect'], ok);
  await click('import-connect');
  await page.waitForSelector(tid('import-estimate'), { timeout: 60000 });
  ok('연결 → 주소에 꼬리 없음', !new URL(page.url()).search && /\/import\/notion$/.test(page.url()), page.url());
  ok('견적 숫자 = 문서 7 · 표 2 · 줄 230 · 파일 5', /문서 7개 · 표 2개\(줄 230개\) · 파일 5개/.test(await text('import-found')), await text('import-found'));
  await look(page, '2-estimate', ['import-tile-as_is', 'import-tile-changed', 'import-tile-cannot', 'import-holds', 'import-move'], ok);
  await click('import-tile-changed'); await page.waitForSelector(tid('import-list-changed')); await look(page, '2b-changed', ['import-list-changed'], ok); await click('import-tile-changed');
  const go = () => text('import-move').then((s) => Number(s.replace(/\D/g, '')));
  const n1 = await go(); await click('import-hold-old'); await page.waitForFunction((s, n) => Number(document.querySelector(s).innerText.replace(/\D/g, '')) > n, {}, tid('import-move'), n1); await click('import-hold-old'); await page.waitForFunction((s, n) => Number(document.querySelector(s).innerText.replace(/\D/g, '')) === n, {}, tid('import-move'), n1);
  ok('«모두 넣기/빼기» 가 옮길 개수에 바로 반영', true);
  await click('import-move');
  await page.waitForSelector(`${tid('import-moving')},${tid('import-result')}`); if (await page.$(tid('import-moving'))) await look(page, '3-moving', [], ok);
  await page.waitForSelector(tid('import-result'), { timeout: 90000 });
  const res = await page.$$eval('[data-testid^="import-res-"]', (l) => l.map((e) => [...e.querySelectorAll('td')].map((x) => x.innerText.trim())));
  ok('맞춰 보기 — 줄마다 고른 것 = 옮긴 것', res.length === 4 && res.every(([a, b]) => a === b), res);
  await look(page, '4-result', ['import-open-docs', 'import-share', 'import-undo'], ok);
  // 한 번 더 연결하면 앞 이사가 «지난 이사» 로 남고, 그만두면 앞 결과로 돌아온다
  await click('import-again'); await page.waitForSelector(tid('import-estimate'), { timeout: 60000 });
  ok('새 견적에 «지난 이사» 한 줄 · 되돌리는 법', /지난 이사[\s\S]*우리 회사 노션[\s\S]*8개 옮김[\s\S]*되돌릴 수 있어요/.test(await text('import-past')), await text('import-past'));
  await look(page, '4c-past', ['import-past'], ok); await click('import-cancel'); await confirm(); await page.waitForSelector(tid('import-result'));
  await click('import-undo'); await look(page, '4b-undo-ask', [], ok); await confirm();
  await page.waitForSelector(tid('import-undone'), { timeout: 60000 }); await look(page, '5-undone', ['import-undone', 'import-connect'], ok);
  ok('화면 오류 0', !errs.length, errs); await ctx.close();
}

const PLACES = [['/', 'home', 'home-ko'], ['/en/', 'home', 'home-en'], ['/pricing/', 'pricing', 'pricing'], ['/en/pricing/', 'pricing', 'pricing-en'], ['/compare/client-work-tools-for-agencies/', 'compare', 'compare'], ['/en/', 'compare', 'home-compare-en']];
async function buttons(browser, ok) {
  await Promise.all([true, false].map(async (open) => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await wire(page, open);
    for (const [path, place, name] of PLACES) {
      const en = path.startsWith('/en');
      await page.setViewport({ width: 1440, height: 900 }); await page.goto(BASE + path, { waitUntil: 'networkidle2' }); await sleep(500);
      await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(확인|OK|Got it|Accept)$/i.test(x.innerText.trim())); if (b) b.click(); });
      if (!open) { ok(`닫혀 있으면 버튼 없음 ${name}`, !(await page.$('[data-testid^="notion-move-"]'))); continue; }
      const r = await page.$eval(tid(`notion-move-${place}`), (e) => ({ href: e.querySelector('a').getAttribute('href'), t: e.innerText })).catch(() => null);
      ok(`${name} 버튼 — 가입 뒤 이사 화면으로 · 못 옮기는 것 · «지우지 않습니다» 같은 자리`, r && r.href === '/register?redirect=%2Fimport%2Fnotion' && (en ? /never deleted/.test(r.t) && /do not/.test(r.t) && !/[가-힣]/.test(r.t) : /지우지 않습니다/.test(r.t) && /옮길 수 없어요/.test(r.t)), r);
      for (const [s, w, h] of SIZES) {
        await page.setViewport({ width: w, height: h }); await sleep(500);
        const v = await page.evaluate((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const a = e.querySelector('a'); return new Promise((done) => { setTimeout(() => { const b = a.getBoundingClientRect(); const x = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); let o = 1; for (let p = a; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); done({ seen: !!x && a.contains(x), in: b.left >= 0 && b.right <= innerWidth, h: b.height, o, over: document.documentElement.scrollWidth - innerWidth }); }, 900); }); }, tid(`notion-move-${place}`));
        ok(`${name} ${s} 버튼 보임 · 넘침 0`, v.seen && v.in && v.o > 0.9 && v.over <= 0, v);
        if (process.env.NI_SHOTS) await page.screenshot({ path: `${process.env.NI_SHOTS}/btn-${name}-${s}.png` });
      }
    }
    await ctx.close();
  }));
}

async function inside(browser, ok) {
  for (const [as, path, sel, name] of [['owner', '/welcome', tid('notion-move-welcome'), 'welcome'], ['admin', '/admin/landing-visits?tab=funnel', tid('import-funnel'), 'admin']]) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport({ width: 1440, height: 900 }); await wire(page, true);
    await page.goto(`${BASE}/dev-login#code=${devCode(as, path)}`, { waitUntil: 'domcontentloaded' });
    const e = await page.waitForSelector(sel, { timeout: 25000 }).catch(() => null); await dismissBlockers(page).catch(() => null);
    ok(`${name} — 있음`, !!e, page.url());
    if (e) await look(page, `in-${name}`, [name === 'admin' ? 'import-funnel' : 'notion-move-welcome'], ok);
    await ctx.close();
  }
}

async function run() {
  const out = []; const ok = (n, pass, d) => out.push({ name: n, fail: pass ? 0 : 1, details: [d === undefined ? '' : JSON.stringify(d).slice(0, 700)] });
  const kid = spawn('node', ['/opt/planq/dev-backend/scripts/checks/notion-serve.js'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const gone = new Promise((r) => { kid.on('exit', r); });
  let browser;
  try {
    await Promise.race([new Promise((r) => { kid.stdout.on('data', (c) => { if (String(c).includes('ready')) r(); }); }), sleep(30000).then(() => { throw new Error('시험 서버가 안 뜸'); })]);
    ({ browser } = await launch());
    await Promise.all([['이사 화면', moving], ['공개 버튼', buttons], ['안쪽 화면', inside]].map(([n, f]) => f(browser, ok).catch((e) => ok(`${n} 끝까지`, false, e.message))));
  } catch (e) { ok('준비', false, e.message); } finally { if (browser) await browser.close(); kid.stdin.end(); await Promise.race([gone, sleep(20000)]); }
  return out;
}
module.exports = { name: '노션에서 옮기기 — 이사 화면 · 공개 버튼', run };
if (require.main === module) run().then((o) => { const bad = o.filter((x) => x.fail); bad.forEach((x) => console.log('FAIL', x.name, x.details[0])); console.log(`${o.length - bad.length} PASS / ${bad.length} FAIL`); process.exit(bad.length ? 1 : 0); });
