// scripts/e2e/canary-client-fit.js — **고객 화면에 직원용이 섞이지 않았나** (docs/CLIENT_SCREEN_FIT_DESIGN.md)
//
//   2026-12-28 Irene: «고객으로 로그인했는데 받은청구서에 왜 탭들이 관리자랑 같아?»
//
// 재는 것(고객 시험 계정, 3폭):
//   ① 고객에게 여는 주소(routes/clientAccess.ts CLIENT_OPEN_PATHS)를 모두 열어 — 다른 곳으로 튀지 않음 ·
//      서버가 거절한 조회(/api 403) 0 · «권한 없음/불러오지 못함» 문구 0 · 가로 넘침 0
//   ② 막는 주소는 고객이면 /home 으로 간다
//   ③ 받은 청구서 — «결제 추적»·열람·발행기한 0, 옛 주소(?tab=payments)는 청구서 탭으로
// 양성 대조군: 일부러 거절 하나를 내 «세어지는지» · 대표 화면에는 «결제 추적» 이 그대로 있는지.
require('./lib/mem-slot');
const fs = require('fs');
const { launch, sleep, BASE } = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');

const VIEWS = [{ w: 1440, h: 900 }, { w: 768, h: 1024 }, { w: 390, h: 844, mobile: true }]
  .filter((v) => !process.env.CFIT_W || String(v.w) === process.env.CFIT_W);   // 한 폭만 다시 잴 때
const src = fs.readFileSync('/opt/planq/dev-frontend/src/routes/clientAccess.ts', 'utf8');
const block = (src.match(/CLIENT_OPEN_PATHS = \[([\s\S]*?)\n\];/) || [])[1] || '';
// 번호·보기 이름이 드는 주소는 시험 자료로 연다. 값이 없는 것은 «안 잼» 으로 적는다.
const FILL = { '/tasks/:scope': '/tasks/workspace', '/projects/p/:id': '/projects/p/35', '/projects/:view': '/projects/list', '/talk/:conversationId': null, '/docs/brief/:id': null, '/share-receive': null };
const OPEN = [...block.replace(/\/\/[^\n]*/g, '').matchAll(/'(\/[^']*)'/g)].map((m) => m[1]);
const BLOCKED = ['/files', '/info', '/stats/overview', '/settings', '/notes', '/me/cards', '/me/work-settings', '/whats-new', '/personal-vault', '/access-requests', '/attendance'];
const BAD_TEXT = /No access|권한이 없|불러오지 못|Failed to load/i;
// 고객 화면에서 아직 나는 거절 — 이유와 함께만 적는다(지우면 바로 실패로 잡힌다)
const KNOWN_403 = [];

const CLIENT_INST = /(결제 대기|결제 완료|기한 지남|취소됨|Awaiting payment|Paid|Past due|Canceled)$/;
// 분할 청구서(26975) 상세의 회차 줄 글
async function instStatuses(page) {
  await page.goto(`${BASE}/bills?tab=invoices&invoice=26975`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="invoice-installment-1"]', { timeout: 15000 }).catch(() => null);
  return page.evaluate(() => [...document.querySelectorAll('[data-testid^="invoice-installment-"]')]
    .filter((e) => /^invoice-installment-\d+$/.test(e.dataset.testid))
    .map((e) => (e.children[2]?.innerText || '').trim().replace(/\s+/g, ' ')));
}

async function run() {
  const out = [];
  const push = (id, pass, detail) => { out.push({ name: `cfit:${id}`, fail: pass ? 0 : 1, details: pass ? [] : [detail || ''], hasCanary: true }); console.log(pass ? '  ✓' : '  ✗', id, pass ? '' : detail || ''); };
  const skipped = OPEN.filter((p) => p in FILL && !FILL[p]);
  if (skipped.length) console.log('  · 안 잼(열 번호가 없는 주소):', skipped.join(', '));
  // 목록만 열면 안 불리는 것 — 상세·탭은 시험 자료로 따로 연다
  const DEEP = ['/projects/p/35?tab=tasks', '/projects/p/35?tab=docs', '/tasks?task=17956', '/bills?invoice=26975'];
  const paths = OPEN.filter((p) => !(p in FILL) || FILL[p]).map((p) => FILL[p] || p).concat(DEEP);

  for (const v of VIEWS) {
    const { browser, page } = await launch({ mobile: !!v.mobile });
    try {
      if (!v.mobile) await page.setViewport({ width: v.w, height: v.h });
      if (!await devLogin(page, 'client', '/home')) { push(`${v.w}:login`, false, '고객 로그인 실패'); continue; }
      // 앞 주소의 앱 탭이 살아 남아 다시 불리면 거절이 엉뚱한 주소에 찍히고 요청 한도에 걸린다 — 주소마다 탭 없이 시작한다
      await page.evaluateOnNewDocument(() => { try { for (const st of [localStorage, sessionStorage]) for (const k of Object.keys(st)) if (k.startsWith('planq_tabs_v1')) st.removeItem(k); } catch { /* */ } });
      let denied = []; const refused = []; let limited = [];
      page.on('response', (r) => {
        const u = r.url().replace(/^https?:\/\/[^/]+/, '');
        if (!u.startsWith('/api/')) return;
        if (r.status() === 429) limited.push(u.split('?')[0]);
        if (r.status() === 401 || r.status() === 403) refused.push(u.split('?')[0]);
        if (r.status() === 403 || (r.status() === 404 && u.includes('/work-flow/'))) denied.push(u.split('?')[0]);
      });
      // 양성 대조군 — 듣는 귀가 거절을 정말 세는가(토큰 없이 직원용 조회 하나)
      await page.evaluate(() => fetch('/api/businesses/6/members').catch(() => null));
      await sleep(500);
      push(`${v.w}:control`, refused.includes('/api/businesses/6/members'), '일부러 낸 거절을 세지 못했다 — 아래 초록을 믿지 말 것');
      denied = [];

      const bad = [];
      for (const p of paths) {
        await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 5000 }).catch(() => null);
        await sleep(700);
        const s = await page.evaluate(() => ({ url: location.pathname, text: document.body.innerText, over: document.documentElement.scrollWidth - window.innerWidth }));
        const d = [...new Set(denied)].filter((u) => !KNOWN_403.some((k) => k.test(u))); denied = [];
        if (d.length) bad.push(`${p} 거절 ${d.join(' ')}`);
        if (BAD_TEXT.test(s.text)) bad.push(`${p} 문구 «${s.text.match(BAD_TEXT)[0]}»`);
        if (s.over > 1) bad.push(`${p} 가로 넘침 ${s.over}`);
        if (s.text.trim().length < 20) bad.push(`${p} 빈 화면`);
        if (p !== '/dashboard' && s.url === '/home' && p !== '/home') bad.push(`${p} → /home 으로 튐`);
      }
      push(`${v.w}:open-paths(${paths.length})`, !bad.length, bad.join(' | '));

      const leaks = [];
      for (const p of BLOCKED) {
        await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
        let at = '';
        for (let i = 0; i < 16; i++) { at = await page.evaluate(() => location.pathname); if (at === '/home') break; await sleep(300); }
        if (at !== '/home') leaks.push(`${p} → ${at}`);
      }
      push(`${v.w}:blocked-paths(${BLOCKED.length})`, !leaks.length, leaks.join(' | '));

      await page.goto(`${BASE}/bills?tab=payments`, { waitUntil: 'domcontentloaded' });
      await page.waitForNetworkIdle({ idleTime: 500, timeout: 5000 }).catch(() => null);
      await sleep(800);
      const bill = await page.evaluate(() => ({ text: document.body.innerText, q: location.search }));
      push(`${v.w}:bills`, !/결제 추적|Payment tracking|열람|발행기한|발송됨/.test(bill.text) && !/payments/.test(bill.q), bill.q + ' ' + bill.text.slice(0, 200));

      // 분할 회차 상태도 고객 말(2027-01-02) — 안 낸 회차가 «발송됨» 으로 남아 있었다
      const inst = await instStatuses(page);
      push(`${v.w}:installments`, inst.length >= 2 && inst.every((x) => CLIENT_INST.test(x)) && inst.some((x) => /결제 대기|Awaiting payment/.test(x)), `고객 말이 아니거나 회차가 안 보임: ${JSON.stringify(inst)}`);
      if (limited.length) push(`${v.w}:no-429`, false, `요청 한도에 ${limited.length}번 걸렸다 — 결과를 믿지 말 것: ${[...new Set(limited)].slice(0, 5).join(' ')}`);
    } finally { await browser.close(); }
  }

  const { browser, page } = await launch({});
  try {
    await page.setViewport({ width: 1440, height: 900 });
    const ok = await devLogin(page, 'owner', '/bills');
    await sleep(1500);
    const text = ok ? await page.evaluate(() => document.body.innerText) : '';
    push('control:owner-tabs', /결제 추적|Payment tracking/.test(text), '대표 화면에서 결제 추적 탭이 사라졌다');
    const inst = ok ? await instStatuses(page) : [];
    push('control:owner-installments', inst.some((x) => /발송됨|Sent$/.test(x)), `대표 화면 회차 말이 바뀌었다: ${JSON.stringify(inst)}`);
  } finally { await browser.close(); }
  return out;
}

module.exports = { run };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); }).catch((e) => { console.error(e); process.exit(1); });
