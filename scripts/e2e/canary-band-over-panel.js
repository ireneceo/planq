// canary-band-over-panel — 모서리 카드(cornerBandShell)가 열린 창을 덮지 않는가 (2026-12-22)
//   «데스크탑 앱에서 열까요?» 카드가 [업무 추가] 창의 [템플릿으로 추가]·업무명 칸을 덮어 누를 수 없었다 → 창이 열린 동안 비킨다.
//   ★ dismissBlockers 를 부르지 않는다(카드를 치운다). /me 를 가로채 카드만 켠다 — 설정 DB 를 바꾸지 않는다.
//   ① 카드가 먼저 보인다(안 뜨면 잰 것이 아니다) ② 창을 열면 단추·업무명·× 가 자기 자리에서 눌린다 ③ 닫으면 카드가 제자리로
//   ④ 도움말 창도 ⑤ 숨은 탭에 남은 창은 세지 않는다 ⑥ 상세 링크(?task=)는 상세를 안 덮고 카드는 왼쪽 아래 ⑦ 대조군 — 규칙을 끄면 ② 가 덮인다
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOTS = process.env.SHOT_DIR || null;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(next) {
  const p = b64u(JSON.stringify({ as: 'owner', scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const CARD = '[data-testid=desktop-handoff-offer]';
// 카드 자리 · 열린 창의 단추·입력칸 가운데 덮인 것
const measure = (page) => page.evaluate((CARD) => {
  const card = document.querySelector(CARD); const q = card && card.getBoundingClientRect();
  const hit = (el) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === el || el.contains(h)); };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const dlg = [...document.querySelectorAll('[aria-modal="true"],[data-testid="cue-help-drawer"]')].filter(vis).pop();
  const els = dlg ? [...dlg.querySelectorAll('button,input,textarea')].filter(vis) : [];
  return {
    card: q && q.height ? { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), btns: [...card.querySelectorAll('button')].every(hit) } : null,
    dlg: dlg ? { l: Math.round(dlg.getBoundingClientRect().left), n: els.length } : null,
    byCard: els.filter((el) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && card && card.contains(h); }).map((el) => (el.textContent || el.placeholder || el.ariaLabel || '').trim().slice(0, 20)),
    overlay: document.body.dataset.overlayOpen || null, w: innerWidth, h: innerHeight,
  };
}, CARD);
async function run() {
  const out = []; let browser;
  const push = (name, ok, d) => out.push({ name, fail: ok ? 0 : 1, details: [(ok ? '' : 'FAIL ') + (typeof d === 'string' ? d : JSON.stringify(d))] });
  try {
    const [[task]] = await sequelize.query("SELECT id FROM tasks WHERE business_id = 6 AND status NOT IN ('completed','canceled') ORDER BY id DESC LIMIT 1");
    ({ browser } = await b.launch());
    const open = async (vp, path) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument(() => {
        const walk = (o) => { if (o && typeof o === 'object') { if ('platform' in o) o.desktop_open_links = true; if (o.user) walk(o.user); if (o.data) walk(o.data); } return o; };
        const orig = Response.prototype.json; Response.prototype.json = async function () { return walk(await orig.call(this)); };
      });
      await page.goto(`${BASE}/dev-login#code=${devCode('/dashboard')}`, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
      await b.sleep(1500);
      // 새 탭으로 처음 연 주소라야 카드가 뜬다 — 로그인된 채 새 탭에서 연다
      const tab = await ctx.newPage(); await tab.setViewport(vp);
      await tab.evaluateOnNewDocument(() => {
        const walk = (o) => { if (o && typeof o === 'object') { if ('platform' in o) o.desktop_open_links = true; if (o.user) walk(o.user); if (o.data) walk(o.data); } return o; };
        const orig = Response.prototype.json; Response.prototype.json = async function () { return walk(await orig.call(this)); };
      });
      await tab.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 40; i++) { if (await tab.$(CARD)) break; await b.sleep(500); }
      await b.sleep(2000);
      // 시험 계정이 그날 자동 출근되면 뜨는 알림 — b.goto 와 같은 처리(여기는 새 탭이라 직접). 2026-12-23 서울 0시 뒤 세 폭 모두 가렸다
      const attn = await tab.$('[data-testid="attn-auto-ok"]'); if (attn) { await attn.click().catch(() => null); await b.sleep(800); }
      return { ctx, page: tab };
    };
    const shot = (page, n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/band-${n}.png` }) : null);
    for (const [name, vp] of [['폰 폭 390', { width: 390, height: 844 }], ['태블릿 820', { width: 820, height: 1180 }], ['데스크탑 1280', { width: 1280, height: 800 }]]) {
      const { ctx, page } = await open(vp, '/tasks');
      const m0 = await measure(page);
      push(`${name} ① 카드가 보인다`, !!m0.card && m0.card.btns, m0);
      if (!m0.card) { await shot(page, `${vp.width}-nocard`); await ctx.close(); continue; }
      const opened = await page.evaluate(() => { const x = document.querySelector('[data-testid="task-add-open"]') || [...document.querySelectorAll('button')].find((e) => /업무 추가|Add task|New task/i.test(`${e.textContent} ${e.ariaLabel || ''} ${e.title || ''}`) && e.getBoundingClientRect().height); if (x) x.click(); return !!x; });
      for (let i = 0; i < 20 && !(await measure(page)).dlg; i++) await b.sleep(400);   // 창 코드는 눌러야 받아 온다 — 1.2초로 모자란 때가 있다(2026-12-22). 안 뜨면 종전대로 실패
      await b.sleep(1200); const m1 = await measure(page); await shot(page, `${vp.width}-add`);
      push(`${name} ② [업무 추가] 창이 안 가린다`, opened && !!m1.dlg && m1.dlg.n > 3 && !m1.card && !m1.byCard.length, m1);
      if (vp.width === 1280) {
        // ⑦ 대조군 — 숨김을 되돌리면 단추가 다시 덮여야 한다
        await page.evaluate((C) => { document.querySelector(C).style.setProperty('display', 'flex', 'important'); }, CARD);
        const c = await measure(page); push(`${name} ⑦ 대조군 — 규칙을 끄면 덮인다`, c.byCard.length > 0, c.byCard.join(' | '));
        await page.evaluate((C) => { document.querySelector(C).style.removeProperty('display'); }, CARD);
        const tpl = await page.evaluate(() => { const x = [...document.querySelectorAll('[aria-modal="true"] button')].find((e) => /템플릿|template/i.test(e.textContent)); if (!x) return null; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        const n0 = await page.evaluate(() => document.querySelectorAll('[aria-modal="true"]').length);
        if (tpl) await page.mouse.click(tpl[0], tpl[1]);
        await b.sleep(1200); const n1 = await page.evaluate(() => document.body.innerText.length);
        const after = await page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').slice(0, 60)));
        await shot(page, '1280-template');
        push(`${name} ② [템플릿으로 추가] 를 마우스로 누르면 열린다`, !!tpl && (after.length !== n0 || /템플릿|template/i.test(after.join())), `${n0}→${after.length} ${after.join(' / ')} (${n1})`);
      }
      for (let i = 0; i < 4 && (await measure(page)).dlg; i++) {   // 템플릿 창은 Esc 로 안 닫힌다 — 그 창의 [취소] 를 누른다
        const c = await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].filter((x) => x.getBoundingClientRect().height).pop(); const x = d && [...d.querySelectorAll('button')].find((e) => /^(취소|Cancel)$/.test(e.textContent.trim())); if (x) x.click(); return !!x; });
        if (!c) await page.keyboard.press('Escape');
        await b.sleep(700);
      }
      const m2 = await measure(page);
      push(`${name} ③ 닫으면 카드가 제자리로`, !m2.dlg && !!m2.card && m2.card.btns && m2.card.t === m0.card.t && m2.card.l === m0.card.l, m2);
      if (vp.width === 1280) {
        // ⑤ 숨은 탭에 남은 창은 세지 않는다 / 보이는 창은 센다
        const r = await page.evaluate((C) => {
          const h = document.createElement('div'); h.setAttribute('data-pane-tab', 'x'); h.setAttribute('aria-hidden', 'true'); h.style.display = 'none'; h.innerHTML = '<div><div aria-modal="true"></div></div>'; document.body.append(h);
          const hidden = getComputedStyle(document.querySelector(C)).display; h.setAttribute('aria-hidden', 'false'); const shown = getComputedStyle(document.querySelector(C)).display; h.remove(); return { hidden, shown };
        }, CARD);
        push('⑤ 숨은 탭의 창은 안 세고 보이는 탭의 창은 센다', r.hidden === 'flex' && r.shown === 'none', r);
        // ④ 도움말(aria-modal 없음 · 스크롤 잠금 표식)
        await page.evaluate(() => { document.body.dataset.overlayOpen = 'true'; }); const o = await measure(page);
        await page.evaluate(() => { delete document.body.dataset.overlayOpen; }); const o2 = await measure(page);
        push('④ 스크롤 잠금 표식(도움말·좁은 폭 패널)에도 비키고 돌아온다', !o.card && !!o2.card, { o: o.card, o2: o2.card });
      }
      await ctx.close();
    }
    if (!task) push('⑥ 상세 링크', false, 'ws 6 에 업무가 없다');
    else {
      const { ctx, page } = await open({ width: 1280, height: 800 }, `/tasks?task=${task.id}`);
      for (let i = 0; i < 20 && ((await measure(page)).dlg || { n: 0 }).n < 6; i++) await b.sleep(500);   // 상세 내용이 다 뜬 뒤 잰다
      const m = await measure(page); await shot(page, '1280-detail');
      push('⑥ 상세 링크 1280 — 상세를 안 덮고 카드는 왼쪽 아래', !!m.dlg && m.dlg.n > 5 && !!m.card && m.card.btns && m.card.r <= m.dlg.l && m.card.b === m.h - 16 && !m.byCard.length, m);
      await page.setViewport({ width: 1024, height: 768 }); await b.sleep(900); const n = await measure(page);
      push('⑥ 상세 링크 1024 — 자리가 없으면 숨는다', !!n.dlg && !n.card, n);
      await ctx.close();
    }
  } catch (e) { push('실행', false, String((e && e.stack) || e).slice(0, 400)); }
  finally { if (browser) await browser.close().catch(() => null); }
  return out;
}
module.exports = { run, name: 'canary-band-over-panel' };
if (require.main === module) run().then((rs) => {
  let f = 0; for (const r of rs) { f += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' · ')}`); }
  console.log(`\n${rs.length - f}/${rs.length} 통과`); process.exit(f ? 1 : 0);
});
