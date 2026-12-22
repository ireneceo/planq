// scripts/e2e/canary-drawer-resize.js — 우측 서랍 폭 조절 + 본문 여백 + Q info 항목 줄 (2026-12-22). run.js `--suite drawerresize`.
//   Irene: «큐인포 추가할 때 항목 추가할때 레이아웃을 우측이 나가 … 우측패널 사이즈 변경이 되는 기능이 안되네 … 좌우 여백이 좀 이상해»
//   ① Q info 만들기에서 항목 3개를 더해도 줄이 서랍 밖으로 안 나간다(× 가 본문 안 · 입력칸이 짜부라지지 않음)
//   ② 서랍 본문 좌우 여백 = 머리줄 여백(데스크탑·태블릿 18 · 폰 14) — 화면이 여백을 또 주면 갈라진다
//   ③ 데스크탑: 왼쪽 끝을 끌면 폭이 바뀌고, 놓아도 안 닫히고, 다른 서랍·새로고침 뒤에도 같은 폭. iframe 위로 끌어도 안 끊긴다
//   ④ 태블릿·폰: 저장된 폭이 있어도 손잡이 없음·폭 그대로
//   읽기 위주 — 만드는 것은 ws 6 의 «[확인용]» 정보 1건(있으면 다시 쓴다). 저장 버튼은 누르지 않는다.
const b = require('./lib/browser');
const crypto = require('crypto');

const { BASE } = b;
const SHOTS = process.env.DR_SHOTS || '';
const TITLE = '[확인용] 항목·폭 시험 정보';
const VPS = [
  { name: 'desktop', width: 1440, height: 900, inset: 18 },
  { name: 'tablet', width: 834, height: 1112, inset: 18, isMobile: true, hasTouch: true },
  { name: 'phone', width: 390, height: 844, inset: 14, isMobile: true, hasTouch: true },
];
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });

const API = 'http://127.0.0.1:3003';
const WS = 6;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const scope = as === 'admin' ? {} : { ws: WS };
  const p = b64u(JSON.stringify({ as, scope, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function api(tok, m, p, body) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return [r.status, await r.json().catch(() => null)];
}

async function ensureDoc() {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode('owner') });
  if (s !== 200) throw new Error(`dev-login ${s}`);
  const tok = j.data.access_token || j.data.token;
  const [, list] = await api(tok, 'GET', `/api/businesses/${WS}/kb/documents?limit=500`);
  const rows = Array.isArray(list?.data) ? list.data : (list?.data?.documents || []);
  const hit = rows.find((d) => d.title === TITLE);
  if (hit) return hit.id;
  const [cs, cj] = await api(tok, 'POST', `/api/businesses/${WS}/kb/documents`, {
    title: TITLE, category: 'manual', scope: 'workspace', body: '<p>우측 패널 폭·여백을 보는 시험 정보입니다.</p>',
    custom_columns: [{ id: 'chk_link', name: '접속 주소', type: 'url', show_in_list: true }, { id: 'chk_id', name: '아이디', type: 'text', show_in_list: true }],
    custom_values: { chk_link: 'https://example.com/check', chk_id: 'planq-check' },
  });
  if (cs >= 300) throw new Error(`doc create ${cs} ${JSON.stringify(cj)}`);
  return cj.data.id;
}

async function open(page, as, path) {
  // 헤드리스 기본 언어가 영어라 화면 말이 오락가락한다 — 버튼을 한국어로 찾으므로 고정
  await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'language', { configurable: true, get: () => 'ko-KR' }); Object.defineProperty(navigator, 'languages', { configurable: true, get: () => ['ko-KR', 'ko'] }); });
  await page.goto(`${BASE}/dev-login#code=${devCode(as, path)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  await b.sleep(3000);
  await b.dismissBlockers(page).catch(() => null);
}
const waitPanel = async (page) => { for (let i = 0; i < 50; i++) { if (await page.$('[data-pq-drawer-panel]')) { await b.sleep(900); return true; } await b.sleep(400); } return false; };
const clickText = async (page, re) => { for (let i = 0; i < 40; i++) { if (await clickOnce(page, re)) return true; await b.sleep(500); } return false; };
const clickOnce = (page, re) => page.evaluate((src) => {
  const r = new RegExp(src); const el = [...document.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().width > 0).find((x) => r.test(x.innerText || '') || r.test(x.getAttribute('aria-label') || ''));
  if (el) { el.scrollIntoView({ block: 'center' }); el.click(); } return !!el;
}, re.source);

/** 서랍 본문의 실제 글자·테두리·입력칸이 서랍 왼쪽/오른쪽에서 얼마나 떨어졌나 + 머리줄 여백 + 넘침 */
const measure = (page) => page.evaluate(() => {
  const p = [...document.querySelectorAll('[data-pq-drawer-panel]')].pop(); if (!p) return null;
  const kids = [...p.children].filter((c) => !c.matches('[data-testid="drawer-resize"]'));
  const pr = p.getBoundingClientRect(); const head = kids[0]; const body = kids[1];
  const inL = pr.left + p.clientLeft; const inR = inL + p.clientWidth;
  let L = Infinity; let R = -Infinity; let who = '';
  for (const el of body.querySelectorAll('*')) {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === 'hidden') continue;
    const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    const boxed = cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none';
    const inHidden = el.closest('table,pre,iframe');
    if (!(text || boxed) || inHidden) continue;
    // 테두리 없는 글자는 안쪽 여백 다음에 그려진다(값 칸의 hover 배경은 -4px 밖으로 나와도 글자는 맞는다)
    const l = r.left + (boxed ? 0 : parseFloat(cs.paddingLeft)); const rr = r.right - (boxed ? 0 : parseFloat(cs.paddingRight));
    if (l < L) { L = l; who = (el.innerText || el.tagName).slice(0, 24); }
    R = Math.max(R, rr);
  }
  return { w: Math.round(pr.width), headPad: parseFloat(getComputedStyle(head).paddingLeft), left: Math.round(L - inL), right: Math.round(inR - R), who, over: body.scrollWidth - body.clientWidth };
});
const colRows = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-pq-drawer-panel]'); const body = [...p.children].filter((c) => !c.matches('[data-testid="drawer-resize"]'))[1];
  const br = body.getBoundingClientRect();
  const xs = [...body.querySelectorAll('button')].filter((x) => x.innerText.trim() === '×').map((x) => { const r = x.getBoundingClientRect(); const row = x.parentElement; return { out: Math.round(r.right - br.right), names: [...row.querySelectorAll('input')].filter((i) => i.placeholder).map((i) => Math.round(i.getBoundingClientRect().width)), rowH: Math.round(row.getBoundingClientRect().height) }; });
  return { rows: xs, over: body.scrollWidth - body.clientWidth };
});
const width = (page) => page.evaluate(() => { const p = [...document.querySelectorAll('[data-pq-drawer-panel]')].pop(); return p ? Math.round(p.getBoundingClientRect().width) : 0; });
async function drag(page, dx) {
  const h = await page.$('[data-testid="drawer-resize"]'); const r = h && await h.boundingBox(); if (!r) return false;
  const x = r.x + r.width / 2; const y = r.y + r.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + 20, { steps: 8 }); await page.mouse.move(x + dx, y + 30, { steps: 8 }); await page.mouse.up(); await b.sleep(400);
  return true;
}

async function infoCase(browser, vp, docId, results) {
  const fails = []; const notes = [];
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));
  try {
    await open(page, 'owner', `/info?doc=${docId}`);
    if (!await waitPanel(page)) throw new Error('상세 서랍이 안 열렸다');
    await page.waitForFunction(() => /example\.com/.test(document.querySelector('[data-pq-drawer-panel]')?.innerText || ''), { timeout: 40000 }); await b.sleep(500);
    const m = await measure(page); notes.push(`상세 ${JSON.stringify(m)}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/info-detail-${vp.name}.png` });
    if (m.left !== vp.inset || m.headPad !== vp.inset) fails.push(`② 왼쪽 여백 본문 ${m.left} / 머리 ${m.headPad} (기준 ${vp.inset})`);
    if (m.right < vp.inset - 1 || m.right > vp.inset + 1) fails.push(`② 오른쪽 여백 ${m.right} (기준 ${vp.inset})`);
    if (m.over > 0) fails.push(`상세 본문이 ${m.over}px 넘침`);

    if (vp.name === 'desktop') {
      const w0 = await width(page);
      if (!await drag(page, -220)) fails.push('③ 손잡이 없음');
      else {
        const w1 = await width(page); notes.push(`끌기 ${w0}→${w1}`);
        if (Math.abs(w1 - (w0 + 220)) > 4) fails.push(`③ 폭 ${w0}→${w1} (기대 ${w0 + 220})`);
        // 안쪽(패널 위)으로 — iframe 을 덮어 두고 끌어도 끊기지 않는다
        await page.evaluate(() => { const f = document.createElement('iframe'); f.id = 'dr-ifr'; f.style.cssText = 'position:absolute;left:10px;top:80px;right:0;bottom:0;width:95%;height:80%;z-index:4;border:0;background:#eef'; document.querySelector('[data-pq-drawer-panel]').append(f); });
        await drag(page, 100); const w2 = await width(page); notes.push(`iframe 위 ${w1}→${w2}`);
        if (Math.abs(w2 - (w1 - 100)) > 4) fails.push(`③ iframe 위에서 끊김 ${w1}→${w2}`);
        await page.evaluate(() => document.getElementById('dr-ifr').remove());
        await drag(page, 2000); const wMin = await width(page); await drag(page, -3000); const wMax = await width(page); notes.push(`한계 ${wMin}~${wMax}`);
        if (wMin !== 360 || wMax !== 1000) fails.push(`③ 한계 ${wMin}~${wMax} (기대 360~1000)`);
        await drag(page, 300); const w3 = await width(page);
        await page.reload({ waitUntil: 'domcontentloaded' }); await b.sleep(3500); await waitPanel(page);
        const w4 = await width(page); if (w4 !== w3) fails.push(`③ 새로고침 뒤 ${w3}→${w4}`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/info-detail-wide.png` });
        // 좁은 창에서는 남는 자리를 넘지 않는다 · 태블릿 폭으로 줄이면 원래 폭
        await page.setViewport({ width: 1030, height: 800 }); await b.sleep(500); const w5 = await width(page);
        if (w5 > 1030 - 56) fails.push(`③ 1030 창에서 ${w5}`);
        await page.setViewport({ width: 900, height: 800 }); await b.sleep(500); const w6 = await width(page);
        if (w6 !== 480) fails.push(`④ 900 창에서 저장 폭이 적용됨 ${w6}`);
        await page.setViewport(vp); await b.sleep(500);
        notes.push(`새로고침 ${w4} · 1030창 ${w5} · 900창 ${w6}`);
      }
      await page.keyboard.press('Escape'); await b.sleep(800);
    } else {
      await page.evaluate(() => localStorage.setItem('pq_drawer_width', '700'));
      await page.reload({ waitUntil: 'domcontentloaded' }); await b.sleep(3500); await waitPanel(page);
      const w = await width(page); const want = vp.name === 'phone' ? 390 : 480;
      const hv = await page.evaluate(() => { const h = document.querySelector('[data-testid="drawer-resize"]'); return !!h && h.getBoundingClientRect().width > 0; });
      if (w !== want || hv) fails.push(`④ 폭 ${w}(기대 ${want}) · 손잡이 ${hv}`);
    }
    // 만들기
    await open(page, 'owner', '/info');
    if (!await clickText(page, /^(새 정보|\+ ?새 정보|정보 등록|새 정보 등록|\+ 정보 등록)/)) throw new Error('새 정보 버튼 없음');
    if (!await waitPanel(page)) throw new Error('만들기 서랍이 안 열렸다');
    for (let i = 0; i < 3; i++) { if (!await clickText(page, /^\+ 항목 추가/)) fails.push('항목 추가 버튼 없음'); await b.sleep(300); }
    const c = await colRows(page); notes.push(`만들기 ${JSON.stringify(c)}`);
    if (c.rows.length !== 3) fails.push(`① 항목 줄 ${c.rows.length}`);
    if (c.over > 0 || c.rows.some((r) => r.out > -vp.inset + 1)) fails.push(`① 줄이 밖으로 나감 over ${c.over} · × ${c.rows.map((r) => r.out)}`);
    if (c.rows.some((r) => r.names.length !== 2 || r.names.some((w) => w < 100))) fails.push(`① 입력칸이 좁다 ${JSON.stringify(c.rows.map((r) => r.names))}`);
    if (SHOTS) { await page.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /항목 추가/.test(x.innerText)); el && el.scrollIntoView({ block: 'center' }); }); await page.screenshot({ path: `${SHOTS}/info-create-${vp.name}.png` }); }
    if (vp.name === 'desktop') { const w = await width(page); if (w !== 700) fails.push(`③ 만들기 서랍 폭 ${w} ≠ 상세에서 정한 700`); }
    if (errs.length) fails.push(`화면 오류 ${errs[0]}`);
  } catch (e) { fails.push(`죽음 ${e.message}`); }
  await ctx.close();
  results.push({ name: `Q info — ${vp.name}`, fail: fails.length > 0, details: [...fails, ...notes] });
}

const ADMIN = [
  { name: '신규 고객', path: '/admin/followup?business=6', open: null },
  { name: '워크스페이스', path: '/admin/businesses?workspace=6', open: null },
  { name: '피드백', path: '/admin/feedback', open: '[data-testid="admin-feedback-row"]' },
  { name: '안내방', path: '/admin/support?business=6', open: null },
];
async function adminCase(browser, vp, a, results) {
  const fails = []; const notes = [];
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
  try {
    await open(page, 'admin', a.path);
    if (/\?/.test(a.path)) await waitPanel(page); // 주소로 여는 화면은 기다린다
    else await page.waitForSelector('[data-testid="admin-feedback-row"]', { timeout: 40000 }).catch(() => null);
    const opened = await page.$('[data-pq-drawer-panel]') ? true : await page.evaluate((sel) => {
      const vis = (e) => e.getBoundingClientRect().height > 0;
      const el = (sel && [...document.querySelectorAll(sel)].find(vis)) || [...document.querySelectorAll('[data-testid*="row"], tbody tr, [role="button"], main button')].filter(vis).filter((e) => e.getBoundingClientRect().height > 44 && e.getBoundingClientRect().width > 250)[0];
      if (el) el.click(); return !!el;
    }, a.open);
    if (!opened || !await waitPanel(page)) { results.push({ name: `관리자 ${a.name} — ${vp.name}`, fail: false, unmeasured: true, optional: true, details: ['서랍을 못 열었다 — 못 쟀다'] }); await ctx.close(); return; }
    await b.sleep(1500);
    const m = await measure(page); notes.push(JSON.stringify(m));
    if (m.left !== vp.inset) fails.push(`② 왼쪽 여백 본문 ${m.left} / 머리 ${m.headPad}`);
    if (m.over > 0) fails.push(`본문이 ${m.over}px 넘침`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-${a.path.split('/').pop().split('?')[0]}-${vp.name}.png` });
  } catch (e) { fails.push(`죽음 ${e.message}`); }
  await ctx.close();
  results.push({ name: `관리자 ${a.name} — ${vp.name}`, fail: fails.length > 0, details: [...fails, ...notes] });
}

async function run() {
  const results = []; let browser;
  try {
    const docId = await ensureDoc();
    ({ browser } = await b.launch());
    // 서로 다른 컨텍스트라 나란히 — 한 번에 넷(크롬 상자 1500MB 안)
    const jobs = [...VPS.map((vp) => () => infoCase(browser, vp, docId, results)), ...[VPS[0], VPS[2]].flatMap((vp) => ADMIN.map((a) => () => adminCase(browser, vp, a, results)))];
    await Promise.all([0, 1].map(async () => { while (jobs.length) await jobs.shift()(); }));
    results.sort((x, y) => x.name.localeCompare(y.name));
  } catch (e) { results.push({ name: '준비', fail: true, details: [e.message] }); } finally { if (browser) await browser.close(); }
  return results;
}
module.exports = { run };
if (require.main === module) run().then((r) => { r.forEach((x) => { console.log(`${x.fail ? '❌' : x.unmeasured ? '⚪' : '✅'} ${x.name}`); x.details.forEach((d) => console.log('   ', d)); }); process.exit(r.some((x) => x.fail) ? 1 : 0); });
