// canary-usage-devices — 관리자 사용 통계: «기기별 사용» 카드 · «많이 연 메뉴» (2026-12-30 · 스위트 usagedevices · 설계 «5차»)
//   ① 폰·PC 브라우저가 보내는 신호의 device 값(실제 화면 → 요청 본문) ② 3폭에서 카드 숫자가 서버 답과 같고 글자가 잘리거나 옆으로 넘치지 않는다 ③ 모바일·PC 고르기.
//   숫자가 다 차는 모습은 서버 답의 devices 만 고정 사례로 바꿔 잰다(dev 자료는 날마다 다르다) — 나머지는 실제 답 그대로. 쓰기 없음(접속 신호 제외).
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const VPS = [['PC', 1280, 900, false], ['태블릿', 834, 1112, true], ['폰', 390, 844, true]];
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const FIX = {
  split_from: '2026-12-01', from: '2026-12-01', days_counted: 30, rate_hidden: null, mobile_rate: 40, pc_rate: 70,
  people: { total: 10, mobile: 4, pc: 7, both: 2, mobile_only: 1, pc_only: 5, unknown: 2 }, today: { mobile: 1, pc: 3 },
  platforms: [['ios', 'mobile', 2, 5, 19.2], ['android', 'mobile', 1, 4, 15.4], ['mweb', 'mobile', 1, 1, 3.8], ['pcweb', 'pc', 6, 11, 42.3], ['pwa', 'pc', 1, 1, 3.8], ['desktop', 'pc', 1, 1, 3.8], ['web', 'unknown', 2, 3, 11.5], ['app', 'unknown', 0, 0, 0]]
    .map(([platform, group, people, visits, share]) => ({ platform, group, people, visits, share })),
};
// 카드 안 글자마다: 카드 밖으로 나감 · 말줄임으로 잘림
const read = (sel) => {
  const c = document.querySelector(sel); if (!c) return null;
  c.scrollIntoView({ block: 'center' });
  const R = c.getBoundingClientRect(); const bad = [];
  for (const e of c.querySelectorAll('*')) {
    if (!e.getClientRects().length || ![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())) continue;
    const r = e.getBoundingClientRect();
    if (r.right > R.right + 1 || r.left < R.left - 1) bad.push(`밖: ${e.textContent.trim().slice(0, 20)}`);
    if (getComputedStyle(e).overflowX === 'hidden' && e.scrollWidth > e.clientWidth + 1) bad.push(`잘림: ${e.textContent.trim().slice(0, 20)}`);
  }
  return { w: Math.round(R.width), h: Math.round(R.height), over: document.documentElement.scrollWidth > window.innerWidth + 1, bad, text: c.innerText.replace(/\s+/g, ' ') };
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 500)] });
  const { browser, page } = await b.launch();
  const shot = (p, f) => (process.env.UT_SHOTS ? p.screenshot({ path: `${process.env.UT_SHOTS}/${f}.png` }) : null);
  let menus = null;
  page.on('response', async (r) => { if (r.url().includes('/usage-stats/menus')) menus = await r.json().catch(() => null); });
  try {
    if (!(await devLogin(page, 'admin', '/admin/usage-stats'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    // 앱의 fetch 가 받은 trend 답에서 devices 만 고정 사례로
    await page.evaluateOnNewDocument((fix) => {
      const of = window.fetch;
      window.fetch = async (...a) => {
        const r = await of(...a); const u = typeof a[0] === 'string' ? a[0] : a[0].url;
        if (!u.includes('/usage-stats/trend') || !r.ok || sessionStorage.getItem('ud_real')) return r;
        const j = await r.json(); j.data.devices = fix;
        return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    }, FIX);
    for (const [nm, width, height, touch] of VPS) {
      await page.setViewport({ width, height, hasTouch: touch, isMobile: touch });
      await page.goto(`${b.BASE}/admin/usage-stats`, { waitUntil: 'domcontentloaded' }).catch(() => null);
      await page.waitForSelector('[data-testid="us-devices-mobile"]', { timeout: 25000 }).catch(() => null);
      await b.sleep(1200); await b.dismissBlockers(page).catch(() => null);
      const d = await page.evaluate(read, '[data-testid="us-devices"]');
      const seg = await page.$$eval('[data-testid="us-devices-bar"] > *', (es) => es.map((e) => Math.round((e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width) * 100))).catch(() => []);
      push(`${nm} 기기 카드 — 4명 40% · 7명 70% · 잘림 0`, !!d && /4명\s*40%/.test(d.text) && /7명\s*70%/.test(d.text) && !d.bad.length && !d.over, d || '미측정 — 카드 없음');
      push(`${nm} 네 칸 막대 10/20/50/20%`, JSON.stringify(seg) === '[10,20,50,20]', seg);
      await shot(page, `devices-${width}`);
      const chart = await page.evaluate(read, '[data-testid="us-chart-platform"]');
      push(`${nm} 날별 기기 그래프 — 모바일·PC·구분 안 됨`, !!chart && ['모바일', 'PC', '구분 안 됨'].every((x) => chart.text.includes(x)) && chart.h > 150, chart || '미측정');

      menus = null;
      await page.goto(`${b.BASE}/admin/usage-stats?tab=menus`, { waitUntil: 'domcontentloaded' }).catch(() => null);
      await page.waitForSelector('[data-testid^="us-top-row-"]', { timeout: 40000 }).catch(() => null);
      await b.sleep(800); await b.dismissBlockers(page).catch(() => null);
      const m = await page.evaluate(read, '[data-testid="us-top-menus"]');
      const order = await page.$$eval('[data-testid^="us-top-row-"]', (es) => es.map((e) => e.dataset.testid.slice(11))).catch(() => []);
      const want = menus?.data?.top_menus?.views?.all?.rows || [];
      push(`${nm} 많이 연 메뉴 — 서버 순위 그대로 · 잘림 0`, !!m && order.length > 0 && JSON.stringify(order) === JSON.stringify(want.map((r) => r.menu)) && m.text.includes(want[0].opens.toLocaleString()) && !m.bad.length && !m.over, m || '미측정 — 카드 없음');
      await shot(page, `topmenus-${width}`);
      await page.evaluate(() => document.querySelector('[data-testid="us-top-mobile"]')?.click()); await b.sleep(300);
      const mo = await page.$$eval('[data-testid^="us-top-row-"]', (es) => es.length).catch(() => -1);
      const split = await page.$('[data-testid="us-top-split"]');
      push(`${nm} «모바일» 고르기 — 서버의 모바일 순위 줄 수 · 구분 시작 안내`, mo === (menus?.data?.top_menus?.views?.mobile?.rows || []).length && !!split, { mo });
    }
    // 실제 답 그대로(고정 사례 끔) — 카드가 깨지지 않는다
    await page.evaluate(() => sessionStorage.setItem('ud_real', '1'));
    await page.goto(`${b.BASE}/admin/usage-stats`, { waitUntil: 'domcontentloaded' }).catch(() => null);
    await page.waitForSelector('[data-testid="us-devices"]', { timeout: 25000 }).catch(() => null); await b.sleep(800);
    const real = await page.evaluate(read, '[data-testid="us-devices"]');
    push('실제 답 — 카드가 뜨고 NaN·undefined 없음', !!real && !/NaN|undefined|usageStats\./.test(real.text) && !real.bad.length, real || '미측정');
    await shot(page, 'devices-real');

    // ① 신호의 device — 폰 UA·PC UA
    for (const [nm, ua, want] of [['폰 브라우저', PHONE_UA, 'phone'], ['PC 브라우저', null, 'pc']]) {
      const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
      if (ua) { await p.setUserAgent(ua); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); } else await p.setViewport({ width: 1280, height: 900 });
      const sent = [];
      p.on('request', (r) => { if (r.url().includes('/api/usage/ping') && r.method() === 'POST') sent.push(JSON.parse(r.postData() || '{}')); });
      const ok = await devLogin(p, 'member', '/dashboard');
      for (let i = 0; i < 24 && !sent.length; i += 1) await b.sleep(500);
      push(`${nm} 신호에 device=${want}`, ok && sent.length > 0 && sent.every((s) => s.device === want), sent.length ? sent[0] : '미측정 — 신호 없음');
      await ctx.close();
    }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '사용 통계 — 기기별 사용 · 많이 연 메뉴', run };
