// scripts/e2e/canary-stats-axis.js — 통계 그래프 세로축 금액이 잘리지 않는다 (2026-12-23 «,000,000원» 으로만 보이던 것)
//   개요·재무·수익성 × 데스크탑 1280·태블릿 820·폰 390 × 한국어(원화 큰 금액·음수) · 영어(달러).
//   숫자는 화면 응답만 바꿔치기한다(시험 데이터를 안 만든다) — 그래프는 실제 코드가 그린다.
//   눈금 글자의 왼쪽 끝 ≥ 그림 왼쪽 끝 이면 안 잘린 것. 대조: 눈금을 60px 밀면 빨강이 되는가.
const { launch, login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);

function patch(tab, d, cur) {
  d.home_currency = cur;
  const rev = (i) => [1250000000, 830000000, 25000, 0][i % 4];
  if (tab === 'overview') d.trend = months.map((month, i) => ({ month, revenue: rev(i), profit: i % 3 ? rev(i) / 2 : -420000000 }));
  if (tab === 'finance') {
    d.cost_trend = months.map((month, i) => ({ month, revenue: rev(i), cost: 310000000, profit: rev(i) - 310000000 }));
    d.expenses_by_category = [{ category: 'rent', category_label: 'A', amount: 16000000 }, { category: 'saas', category_label: 'B', amount: 4200000 }];
  }
  if (tab === 'profit') d.bubble = [1, 2, 3].map((i) => ({ project_id: i, name: `P${i}`, hours: i * 10, revenue: rev(i - 1), profit: 0, margin_pct: 0 }));
  return d;
}

const measure = (page) => page.evaluate(() => [...document.querySelectorAll('svg.recharts-surface')].filter((s) => s.querySelector('.recharts-yAxis')).map((s) => {
  const L = s.getBoundingClientRect().left;
  const t = [...s.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value')];
  const grid = s.querySelector('.recharts-cartesian-grid');
  const title = [...s.querySelectorAll('.recharts-label')].find((x) => /rotate\(-90/.test(x.getAttribute('transform') || ''));
  const lefts = t.map((x) => x.getBoundingClientRect().left);
  return { n: t.length, texts: t.map((x) => x.textContent), minGap: Math.round(Math.min(...lefts) - L), gridW: grid ? Math.round(grid.getBoundingClientRect().width) : 0, svgW: Math.round(s.getBoundingClientRect().width),
    titleHit: title ? title.getBoundingClientRect().right > Math.min(...lefts) + 1 : false };
}));
const good = (c) => c.n >= 3 && c.minGap >= 0 && !c.titleHit && c.gridW >= c.svgW * 0.6;

async function run() {
  const results = [];
  const push = (name, ok, detail) => results.push({ name: `statsaxis:${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(detail)] });
  const { browser, page } = await launch();
  let cur = 'KRW';
  try {
    await login(page, { email: 'owner@test.planq.kr', password: 'Test1234!' });
    await page.setRequestInterception(true);
    page.on('request', async (r) => {
      const m = r.url().match(/\/api\/stats\/\d+\/(overview|finance|profit)(\?|$)/);
      if (!m || r.method() !== 'GET') { r.continue().catch(() => null); return; }
      try {
        const res = await fetch(r.url(), { headers: r.headers() });
        const j = await res.json(); if (j.data) patch(m[1], j.data, cur);
        r.respond({ status: res.status, contentType: 'application/json', body: JSON.stringify(j) }).catch(() => null);
      } catch { r.continue().catch(() => null); }
    });
    for (const [lang, c] of [['ko', 'KRW'], ['en', 'USD']]) {
      cur = c;
      // 화면 언어는 계정 언어를 따른다 — 계정을 바꾸지 않고 응답에서 읽는 값만 바꾼다
      await page.evaluateOnNewDocument((l) => {
        const J = Response.prototype.json;
        Response.prototype.json = async function json() {
          const j = await J.call(this);
          if (/\/api\/auth\//.test(this.url) && j && j.data) for (const u of [j.data, j.data.user]) if (u && u.email) u.language = l;
          return j;
        };
      }, lang);
      for (const [w, h] of [[1280, 800], [820, 1180], [390, 844]]) {
        await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
        for (const tab of ['overview', 'finance', 'profit']) {
          await page.goto(`${BASE}/stats/${tab}`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value', { timeout: 25000 });
          await sleep(900);
          const shown = await page.evaluate(() => document.documentElement.lang.slice(0, 2));
          const m = await measure(page);
          push(`${tab} ${w} ${lang}/${c}`, shown === lang && m.length >= (tab === 'finance' ? 2 : 1) && m.every(good), { shown, m });
          if (process.env.VERBOSE) console.log(tab, w, lang, JSON.stringify(m));
          if (process.env.SHOTS && tab !== 'finance') { await page.evaluate(() => document.querySelector('.recharts-yAxis').scrollIntoView({ block: 'center' })); await sleep(300); await page.screenshot({ path: `${process.env.SHOTS}/axis-${tab}-${w}-${lang}.png` }); }
        }
      }
    }
    await page.evaluate(() => document.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value').forEach((x) => { x.style.transform = 'translateX(-60px)'; }));
    const bad = await measure(page);
    push('대조 — 눈금을 밀면 빨강', !bad.every(good), bad);
  } catch (e) {
    results.push({ name: 'statsaxis:error', fail: 1, fatal: 1, details: [String((e && e.stack) || e).slice(0, 400)] });
  } finally { await browser.close().catch(() => null); }
  return results;
}

module.exports = { name: 'statsaxis', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}${x.details.length ? '\n     ' + x.details.join('\n     ') : ''}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[statsaxis] ${r.length - f}/${r.length} 통과`); process.exit(f ? 1 : 0);
  });
}
