// canary-usage-tags — 관리자 사용 통계: 이름이 길어도 꼬리표(플랫폼 관리자·대표·멤버·요금 면제)는 온전히 보인다 (2026-12-29 · 스위트 usagetags)
//   꼬리표가 이름과 같은 말줄임 상자에 있어 날짜별 접속 55개 중 PC 2·폰 0개만 보였다. 꼬리표마다 «모든 조상 잘림 상자 안» 인지 잰다. 읽기만 한다.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const VPS = [['PC', 1280, 900], ['태블릿', 834, 1112], ['폰', 390, 844]];
const ROW = '[data-testid^="us-daily-row-"],[data-testid^="us-today-row-"],[data-testid^="us-ws-row-"],[data-testid^="us-member-row-"],[data-testid^="us-online-ws-"]';

// 꼬리표 = 둥근 8px 모서리 + 글자 10px 인 span(styled 이름은 빌드마다 바뀐다)
const read = (rowSel) => {
  const tags = [...document.querySelectorAll(rowSel)].flatMap((r) => [...r.querySelectorAll('span')]).filter((e) => {
    const s = getComputedStyle(e); return s.borderTopLeftRadius === '8px' && s.fontWeight === '600' && e.childElementCount === 0 && e.textContent.trim() && e.getClientRects().length;
  });
  const bad = [];
  for (const e of tags) {
    // 줄을 올린다 — 꼬리표를 직접 올리면 잘림 상자 안쪽까지 스크롤돼 잘린 것이 «보임» 으로 잡힌다(대조군이 잡아냄)
    e.closest(rowSel).scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(); let why = r.width < 8 ? '폭 없음' : '';
    for (let p = e.parentElement; p && !why; p = p.parentElement) {
      if (getComputedStyle(p).overflowX === 'visible') continue;
      const c = p.getBoundingClientRect();
      if (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1) why = '잘림';
    }
    if (!why) { const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (at !== e) why = `가림(${at && at.tagName})`; }
    if (why) bad.push(`${e.textContent.trim()}: ${why}`);
  }
  return { n: tags.length, bad: bad.length, ex: bad.slice(0, 3), kinds: [...new Set(tags.map((e) => e.textContent.trim()))].slice(0, 8) };
};
// 대조군 — 꼬리표를 이름 상자 안으로 되돌리면 잘려야 한다
const breakIt = (rowSel) => {
  document.querySelectorAll(rowSel).forEach((r) => {
    [...r.querySelectorAll('span')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.nextElementSibling && getComputedStyle(e.parentElement).flexWrap === 'wrap')
      .forEach((name) => { name.append(...name.nextElementSibling.children); name.style.maxWidth = '100%'; });
  });
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const { browser, page } = await b.launch();
  const judge = (nm, x) => push(nm, x.n > 0 && x.bad === 0, x.n ? x : '미측정 — 꼬리표 0개');
  const shot = (f) => (process.env.UT_SHOTS ? page.screenshot({ path: `${process.env.UT_SHOTS}/${f}.png` }) : null);
  try {
    await page.setViewport({ width: 1280, height: 900 });
    if (!(await devLogin(page, 'admin', '/admin/usage-stats'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    for (const [nm, width, height] of VPS) {
      await page.setViewport({ width, height });
      for (const scope of ['excluded', 'all']) {
        await page.goto(`${b.BASE}/admin/usage-stats?tab=daily&scope=${scope}`, { waitUntil: 'domcontentloaded' }).catch(() => null);
        await page.waitForSelector('[data-testid^="us-daily-row-"]', { timeout: 25000 }).catch(() => null);
        await b.sleep(1200); await b.dismissBlockers(page).catch(() => null);
        judge(`${nm} 날짜별 접속(${scope})`, await page.evaluate(read, ROW));
        await page.evaluate(() => document.querySelector('[data-testid="us-daily-grid"]')?.scrollIntoView({ block: 'start' }));
        await shot(`daily-${scope}-${width}`);
        if (scope === 'excluded') {
          await page.evaluate(breakIt, ROW);
          const y = await page.evaluate(read, ROW);
          push(`${nm} 대조군: 이름 상자 안에 넣으면 잘린다`, y.bad > 0, y);
        }
      }
      await page.goto(`${b.BASE}/admin/usage-stats?scope=all`, { waitUntil: 'domcontentloaded' }).catch(() => null);
      await page.waitForSelector('[data-testid^="us-ws-row-"]', { timeout: 25000 }).catch(() => null);
      await b.sleep(1500); await b.dismissBlockers(page).catch(() => null);
      judge(`${nm} 워크스페이스 표·오늘·지금 접속`, await page.evaluate(read, ROW));
      const row = await page.$('[data-testid="us-ws-row-3"]') || await page.$('[data-testid^="us-ws-row-"]');
      if (row) { await row.evaluate((e) => e.click()); await page.waitForSelector('[data-testid^="us-member-row-"]', { timeout: 15000 }).catch(() => null); await b.sleep(800); }
      judge(`${nm} 멤버 표`, await page.evaluate(read, '[data-testid^="us-member-row-"]'));
      await page.evaluate(() => document.querySelector('[data-testid="us-members"]')?.scrollIntoView({ block: 'start' }));
      await shot(`members-${width}`);
    }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '사용 통계 — 꼬리표가 잘리지 않는다', run };
