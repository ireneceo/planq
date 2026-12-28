// canary-plan-compare — 요금제 «플랜 비교» 가 어느 폭에서도 4개 나란히 · 이름과 값이 같은 줄 (2026-12-28 · 스위트 plancompare)
//   Irene «플랜 비교 4개가 찌그러지게 표시» — 읽기만 한다. PC_VPS=390,1440 로 나눠 돌리기 · PC_LANG=ko|en · PC_SHOTS=<폴더>
//   대조군: 표 모양을 끄면(카드 2칸) 빨강이 되는지 한 번 확인한다.
require('./lib/mem-slot');
const fs = require('fs');
const { devLogin } = require('./lib/dev-login');
const { crushedText } = require('./lib/crushed-text');
const b = require('./lib/browser');
const LOC = '/opt/planq/dev-frontend-build/locales';
const WIDTHS = (process.env.PC_VPS || '360,390,640,834,1024,1200,1440,1920').split(',').map(Number);

function probe() {
  const g = document.querySelector('[data-testid="plan-compare-grid"]');
  if (!g) return null;
  const box = (e) => e.getBoundingClientRect();
  const cols = [...g.querySelectorAll('[data-plan]')];
  const bad = [];
  const tops = cols.map((c) => Math.round(box(c).top));
  if (cols.length !== 4 || Math.max(...tops) - Math.min(...tops) > 1) bad.push(`4개 나란히 아님 ${tops}`);
  const labels = [...g.querySelectorAll('[data-row-label]')].filter((e) => e.getClientRects().length);
  const mode = !labels.length ? 'card' : (box(labels[0]).width > box(g).width * 0.9 ? 'phone' : 'table');
  const nRows = cols.length ? cols[0].querySelectorAll('[data-row]').length : 0;
  if (nRows < 15) bad.push(`항목 ${nRows}`);
  for (const l of labels) {
    const cells = cols.map((c) => c.querySelector(`[data-row="${l.dataset.rowLabel}"]`));
    const t = cells.map((c) => box(c).top); const want = mode === 'phone' ? box(l).bottom : box(l).top;
    if (t.some((x) => Math.abs(x - want) > 1.5)) bad.push(`줄 어긋남 ${l.dataset.rowLabel}`);
  }
  // 글자가 제 칸(또는 단추) 밖으로 나가는가 · 한 줄이어야 하는 값
  for (const c of cols) {
    const cb = box(c); const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode; if (!n.data.trim()) continue;
      const cs = getComputedStyle(n.parentElement); if (cs.position === 'absolute' && cs.width === '1px') continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const q of r.getClientRects()) if (q.width > 1 && (q.left < cb.left - 1 || q.right > cb.right + 1)) { bad.push(`${c.dataset.plan} 넘침 «${n.data.trim()}» ${Math.round(q.width)}/${Math.round(cb.width)}`); break; }
      if (/[₩$원]\s?|\d원/.test(n.data) && new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) bad.push(`${c.dataset.plan} 금액 두 줄 «${n.data.trim()}»`);
    }
    for (const x of c.querySelectorAll('button')) if (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2) bad.push(`${c.dataset.plan} 단추 글자 잘림 «${x.textContent}»`);
  }
  return { mode, w: Math.round(box(g).width), h: Math.round(box(g).height), col: cols[0] && Math.round(box(cols[0]).width), over: document.documentElement.scrollWidth - innerWidth, bad };
}

async function run() {
  const results = []; const push = (n, ok, m) => results.push({ name: `plancompare:${n}`, fail: ok ? 0 : 1, details: [typeof m === 'string' ? m : JSON.stringify(m)] });
  const { browser, page } = await b.launch();
  let want = 'ko';
  try {
    await page.setViewport({ width: 1440, height: 1000 });
    if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    await page.setRequestInterception(true);
    page.on('request', (r) => { const x = r.url().match(/\/locales\/(ko|en)\/([\w-]+)\.json/); if (!x || x[1] === want) return r.continue(); return r.respond({ status: 200, contentType: 'application/json', body: fs.readFileSync(`${LOC}/${want}/${x[2]}.json`, 'utf8') }); });
    for (const lng of (process.env.PC_LANG || 'ko,en').split(',')) {
      want = lng;
      await page.goto(`${b.BASE}/business/settings/plan`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-plan] button', { timeout: 25000 }).catch(() => null);
      await b.sleep(1200); await b.dismissBlockers(page).catch(() => null);
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 1000 }); await b.sleep(700);
        for (const cyc of [0, 1]) {   // 월간 · 연간
          await page.evaluate((i) => document.querySelectorAll('[role="group"][aria-label="cycle"] button')[i]?.click(), cyc); await b.sleep(250);
          for (const scale of cyc ? [1] : [1, 1.15]) {
            await page.evaluate((s) => document.documentElement.style.setProperty('--planq-font-scale', String(s)), scale); await b.sleep(150);
            const m = await page.evaluate(probe);
            const cr = m ? (await crushedText(page, '[data-testid="plan-compare-grid"]')) : [];
            const mode = m && m.w >= 1000 ? 'card' : m && m.w >= 560 ? 'table' : 'phone';
            push(`${lng} ${w} ${cyc ? '연간' : '월간'}${scale > 1 ? ' 큰 글씨' : ''}`, !!m && !m.bad.length && m.over <= 1 && !cr.length && m.mode === mode, m ? { ...m, crushed: cr } : '미측정');
          }
          await page.evaluate(() => document.documentElement.style.setProperty('--planq-font-scale', '1'));
          if (process.env.PC_SHOTS && !cyc) { const g = await page.$('[data-testid="plan-compare-grid"]'); if (g) await g.screenshot({ path: `${process.env.PC_SHOTS}/${lng}-${w}.png` }); }
        }
      }
    }
    // 대조군 — 옛 모양(화면 1024 에서 카드 2칸)으로 되돌리면 빨강이어야 한다
    await page.setViewport({ width: 1024, height: 1000 }); await b.sleep(500);
    await page.addStyleTag({ content: '[data-testid="plan-compare-grid"]{grid-template-columns:1fr 1fr !important;grid-template-rows:none !important} [data-plan]{grid-column:auto !important;grid-row:auto !important;display:flex !important}' });
    await b.sleep(200); const neg = await page.evaluate(probe);
    push('대조군 — 2칸이면 빨강', !!neg && neg.bad.length > 0, neg ? neg.bad.slice(0, 2) : '미측정');
  } catch (e) { push('실행', false, e.message); } finally { await browser.close(); }
  return results;
}
module.exports = { name: '플랜 비교표 — 4개 나란히 · 이름·값 줄 일치', run };
