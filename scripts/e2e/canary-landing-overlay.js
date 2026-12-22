// canary-landing-overlay — 랜딩 폰·태블릿: 펼침 메뉴와 떠 있는 창(쿠키 동의 띠·설정 창·Q helper)의 순서 (2026-12-17)
//
//   Irene: «우리 공개페이지 열면 팝업이 메뉴 뒤에서 열려. 모바일에서. 메뉴도 닫혀야 하고 순서도 틀렸어.»
//   계약(utils/landingMenu): 열린 메뉴와 팝업은 동시에 서지 않는다 — 나중에 연 것이 이긴다.
//   재는 것(폭마다, 동의 안 한 새 브라우저):
//     ① 메뉴를 열면 동의 띠·Q helper 버튼이 비키고, 화면 안 시트 항목이 손가락에 닿는다 · 닫으면 띠가 돌아온다
//     ② 메뉴를 연 채 쿠키 설정 창을 열면 메뉴가 닫힌다
//     ③ 띠가 떠 있을 때 Q helper 버튼 자리를 누르면 버튼이 눌린다(띠의 [허용]이 아니라) · 동의 저장값 그대로
//     ④ Q helper 를 연 채 햄버거 한 번 → 메뉴 열림 + Q helper 닫힘
//     ⑤ 메뉴를 연 채 Q helper 를 열면 메뉴가 닫힌다
//   대조군: LOV_CONTROL=1 — 띠를 강제로 보이고 · 버튼을 바닥 16px 로 · 투명 막을 화면 전체로 되돌리는 CSS. ①③④ 가 뒤집혀야 믿는다.
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.LOV_CONTROL === '1';
const CONTROL_CSS = 'html[data-landing-menu="1"] [data-testid="consent-banner"]{display:flex!important}'
  + ' [data-testid="qhelper-fab"]{bottom:16px!important}'; // 막은 아래 스크립트가 inset 을 직접 되돌린다
const SIZES = [[375, 667], [390, 844], [430, 932], [820, 1180]];

function installVis() {
  window.__pqVis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    const h = document.elementFromPoint(Math.min(innerWidth - 1, r.left + r.width / 2), Math.min(innerHeight - 1, r.top + r.height / 2)); return !!h && el.contains(h); };
  window.__pqShown = (sel) => { const el = document.querySelector(sel); if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
}

async function open(browser, w, h) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
  await page.goto(`${b.BASE}/`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 30; i++) { await sleep(300); if (await page.$('[data-testid="consent-banner"]')) break; }
  await sleep(600);
  if (CONTROL) {
    await page.addStyleTag({ content: CONTROL_CSS });
    // 투명 막을 옛 모양(화면 전체)으로 — 막이 생길 때마다
    await page.evaluate(() => { new MutationObserver(() => {
      const d = document.querySelector('[data-testid="qhelper-drawer"]'); const bd = d && d.previousElementSibling;
      if (bd && getComputedStyle(bd).position === 'fixed') bd.style.inset = '0';
    }).observe(document.body, { childList: true, subtree: true }); });
  }
  await page.evaluate(installVis);
  return { ctx, page };
}

// 햄버거 — 머리줄의 aria-expanded 버튼 중 «보이는» 것(데스크탑 «리소스» 버튼도 aria-expanded 라 첫 번째를 집으면 안 된다).
//   좌표로 누른다 — 실제 손가락처럼 그 자리 맨 위 요소가 받는다(막이 덮으면 막이 받는다).
async function tapHamburger(page) {
  const p = await page.evaluate(() => { const el = [...document.querySelectorAll('header button[aria-expanded]')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(x).visibility !== 'hidden'; });
    if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!p) throw new Error('햄버거 없음');
  await page.mouse.click(p.x, p.y);
}
const SHEET = '[data-testid="landing-mobile-sheet"]';
const DRAWER = '[data-testid="qhelper-drawer"]';

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    for (const [w, h] of SIZES) {
      const tag = `${w}×${h}`;
      const { ctx, page } = await open(browser, w, h);
      try {
        const banner0 = await page.evaluate(() => window.__pqShown('[data-testid="consent-banner"]'));
        if (!banner0) { push(`${tag} · 준비 — 새 브라우저에 동의 띠가 뜬다`, false, 'consent-banner 없음(개발 GTM 설정 확인)'); continue; }
        const consent0 = await page.evaluate(() => localStorage.getItem('planq:consent'));

        // ③ 띠가 떠 있을 때 Q helper 버튼이 손가락에 닿는다
        await page.waitForSelector('[data-testid="qhelper-fab"]', { timeout: 8000 }).catch(() => null);   // 늦게 뜬다 — 없으면 종전대로 실패
        const fab = await page.evaluate(() => { const el = document.querySelector('[data-testid="qhelper-fab"]'); if (!el) return { has: false };
          const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { has: true, vis: window.__pqVis(el), hit: hit && (hit.getAttribute('data-testid') || hit.closest('[data-testid]')?.getAttribute('data-testid')) }; });
        if (fab.has) {
          const r = await page.$eval('[data-testid="qhelper-fab"]', (el) => { const q = el.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
          await page.mouse.click(r.x, r.y); await sleep(700);
        }
        const after3 = await page.evaluate((D) => ({ drawer: !!document.querySelector(D), consent: localStorage.getItem('planq:consent') }), DRAWER);
        push(`${tag} · ③ 띠가 떠 있을 때 Q helper 버튼이 눌린다 · 동의 저장값 그대로`,
          fab.has && fab.vis && after3.drawer && after3.consent === consent0, JSON.stringify({ fab, after3 }));

        // ④ Q helper 를 연 채 햄버거 한 번 → 메뉴 열림 + Q helper 닫힘
        if (after3.drawer) {
          await tapHamburger(page); await sleep(500);
        }
        const s4 = await page.evaluate((S, D) => ({ sheet: !!document.querySelector(S), drawer: !!document.querySelector(D) }), SHEET, DRAWER);
        push(`${tag} · ④ Q helper 연 채 햄버거 한 번 → 메뉴 열림 · Q helper 닫힘`, after3.drawer && s4.sheet && !s4.drawer, JSON.stringify(s4));
        if (!s4.sheet) { await page.keyboard.press('Escape'); await sleep(300); await tapHamburger(page); await sleep(500); }

        // ① 메뉴가 열린 동안 띠·버튼이 비키고 화면 안 시트 항목이 닿는다 · 닫으면 띠가 돌아온다
        const s1 = await page.evaluate((S) => {
          const sheet = document.querySelector(S);
          const items = sheet ? [...sheet.querySelectorAll('a, button')].filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }) : [];
          const blocked = items.filter((el) => !window.__pqVis(el)).map((el) => el.textContent.trim().slice(0, 12));
          return { sheet: !!sheet, items: items.length, blocked, banner: window.__pqShown('[data-testid="consent-banner"]'), fab: window.__pqShown('[data-testid="qhelper-fab"]') };
        }, SHEET);
        await tapHamburger(page); await sleep(400);
        const s1b = await page.evaluate(() => ({ banner: window.__pqShown('[data-testid="consent-banner"]'), fab: window.__pqShown('[data-testid="qhelper-fab"]') }));
        push(`${tag} · ① 메뉴 연 동안 동의 띠·Q helper 버튼 비킴 · 시트 항목 ${s1.items}개 모두 닿음 · 닫으면 띠 돌아옴`,
          s1.sheet && !s1.banner && !s1.fab && s1.items > 0 && s1.blocked.length === 0 && s1b.banner && s1b.fab, JSON.stringify({ s1, s1b }));

        // ② 메뉴를 연 채 쿠키 설정 창을 열면 메뉴가 닫힌다
        await tapHamburger(page); await sleep(400);
        await page.evaluate(() => window.dispatchEvent(new Event('planq:open-consent'))); await sleep(500);
        const s2 = await page.evaluate((S) => ({ modal: !!document.querySelector('[aria-modal="true"]'), sheet: !!document.querySelector(S) }), SHEET);
        push(`${tag} · ② 메뉴 연 채 쿠키 설정 창 → 창 뜸 · 메뉴 닫힘`, s2.modal && !s2.sheet, JSON.stringify(s2));
        await page.keyboard.press('Escape'); await sleep(400);

        // ⑤ 메뉴를 연 채 Q helper 를 열면 메뉴가 닫힌다
        await tapHamburger(page); await sleep(400);
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:open-tool', { detail: { tool: 'qhelper' } }))); await sleep(600);
        const s5 = await page.evaluate((S, D) => ({ sheet: !!document.querySelector(S), drawer: !!document.querySelector(D) }), SHEET, DRAWER);
        push(`${tag} · ⑤ 메뉴 연 채 Q helper 열기 → Q helper 뜸 · 메뉴 닫힘`, s5.drawer && !s5.sheet, JSON.stringify(s5));
      } catch (e) { push(`${tag} · 오류`, false, e.message.slice(0, 200)); }
      finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
    }
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return results;
}

module.exports = { name: '랜딩 폰·태블릿 — 펼침 메뉴와 동의 띠·설정 창·Q helper 순서 (4폭)', run };
