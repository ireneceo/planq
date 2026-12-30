// canary-notice-overlap — 본문 위 띠의 닫기(×)·링크를 떠 있는 모서리 카드가 덮지 않는가 (2026-12-22)
//   «데스크탑 앱에서 열까요?» 카드가 서비스 알림 띠의 ×·«자세히 보기» 위에 겹쳐 누를 수 없었다 → 카드가 띠 높이(--pq-notice-h)만큼 내려간다.
//   ★ 공용 정리 함수(browser.dismissBlockers)를 부르지 않는다 — 카드·띠를 치워 버려 잴 것이 없어진다.
//   /me 를 가로채 카드(desktop_open_links)와 공지 글을 켠다 — 설정 DB 를 바꾸지 않는다.
//   ① ×·링크 가운데의 elementFromPoint 가 자기 자신 ② 카드 단추도 눌리는 자리에 보임 ③ × 를 누르면 띠가 닫히고 카드는 띠 없는 자리(크롬 + 16)로
//   ④ 가운데 줄(SyncBar)이 쓰는 자리도 띠 아래(계산) ⑤ 대조군 — 토큰을 0 으로 두면 × 가 다시 덮인다(PC)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const b = require('./lib/browser');
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOTS = process.env.SHOT_DIR || null;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(next) {
  const p = b64u(JSON.stringify({ as: 'owner', scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const measure = (page) => page.evaluate(() => {
  const self = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); if (!q.height) return false; const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!h && (h === el || el.contains(h)); };
  const banner = document.querySelector('[data-testid=policy-notice-banner],[data-testid=service-notice-banner]');
  const card = document.querySelector('[data-testid=desktop-handoff-offer]');
  const px = (n) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;top:0;height:var(${n},0px)`; document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; };
  return {
    kind: banner && banner.dataset.testid, x: self(banner && banner.querySelector('button')), link: banner && banner.querySelector('a') ? self(banner.querySelector('a')) : 'none',
    bottom: banner ? Math.round(banner.getBoundingClientRect().bottom) : null,
    cardTop: card ? Math.round(card.getBoundingClientRect().top) : null, btns: card ? [...card.querySelectorAll('button')].every(self) : null,
    chrome: Math.round(px('--pq-chrome-bottom')), notice: Math.round(px('--pq-notice-h')),
  };
});
async function run() {
  const out = []; let browser;
  try {
    ({ browser } = await b.launch());
    const VPS = [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet', { width: 820, height: 1180 }], ['desktop', { width: 1280, height: 800 }]];
    // /mail 은 «답변 필요» 가 비면 스스로 다른 폴더로 옮겨 카드가 내려간다(처음 연 주소가 아니게 됨) — 카드를 재는 자리로는 /tasks (2026-12-31)
    const jobs = [];
    for (const [name, vp] of VPS) for (const kind of ['policy', 'service']) for (const path of name === 'desktop' && kind === 'policy' ? ['/dashboard', '/tasks', '/files', '/business/settings/storage'] : ['/dashboard']) jobs.push({ name, vp, kind, path });
    const one = async ({ name, vp, kind, path }) => {
      const fails = []; const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      await page.setViewport(vp);
      await page.evaluateOnNewDocument((kind) => {
        // 공용 하니스(lib/quiet-banners)가 심은 «닫음» 을 지운다 — 이 시험은 띠 자체를 잰다
        try { for (const k of Object.keys(localStorage)) if (k.startsWith('planq_announce_dismissed:')) localStorage.removeItem(k); } catch { /* about:blank */ }
        const patch = (u) => { if (!u || typeof u !== 'object' || !('platform' in u)) return u; u.desktop_open_links = true;
          if (kind === 'service') u.platform = { ...(u.platform || {}), announcement_text: '[확인용] 서비스 알림 — 오늘 밤 점검이 있습니다', announcement_text_en: null, announcement_severity: 'warn', announcement_dismissible: true };
          return u; };
        const walk = (o) => { if (o && typeof o === 'object') { patch(o); if (o.auto_notice) o.auto_notice = null; /* «출근으로 기록했어요» 창이 띠를 가림(2026-12-23) — modaltop 이 잰다 */ if (o.user) patch(o.user); if (o.data) walk(o.data); } return o; };
        const orig = Response.prototype.json; Response.prototype.json = async function () { return walk(await orig.call(this)); };
      }, kind);
      await page.goto(`${BASE}/dev-login#code=${devCode(path)}`, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
      let m = null;
      for (let i = 0; i < 40; i++) { m = await measure(page).catch(() => null); if (m && m.kind && (name === 'phone' || m.cardTop != null)) break; await b.sleep(500); }
      await b.sleep(1500); m = await measure(page);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/notice-${name}-${kind}-${path.replace(/\//g, '_')}.png` });
      if (!m.kind) fails.push('띠가 안 떴다 — 잴 것이 없다');
      if (m.x !== true) fails.push('① × 가 덮였다');
      if (m.link !== 'none' && m.link !== true) fails.push('① 링크가 덮였다');
      if (m.cardTop != null) {
        if (!m.btns) fails.push('② 카드 단추가 안 보인다');
        if (m.cardTop < m.bottom) fails.push(`② 카드 ${m.cardTop} < 띠 끝 ${m.bottom}`);
      } else if (name === 'desktop') fails.push('카드가 안 떴다 — 잴 것이 없다');
      if (m.chrome + m.notice + 8 < m.bottom) fails.push(`④ 가운데 줄 자리 ${m.chrome + m.notice + 8} < ${m.bottom}`);
      if (name === 'desktop') {
        await page.evaluate(() => document.documentElement.style.setProperty('--pq-notice-h', '0px'));
        const c = await measure(page); if (c.x !== false) fails.push('⑤ 대조군 — 토큰 0 인데도 × 가 안 덮임(재는 것이 아니다)');
        await page.evaluate((n) => document.documentElement.style.setProperty('--pq-notice-h', `${n}px`), m.notice);
      }
      const box = await page.evaluate(() => { const e = document.querySelector('[data-testid=policy-notice-banner] button,[data-testid=service-notice-banner] button'); if (!e) return null; const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
      if (box) await page.mouse.click(box[0], box[1]);
      await b.sleep(700); const a = await measure(page);
      if (a.kind === m.kind) fails.push('③ × 를 눌러도 안 닫힘');
      if (a.cardTop != null && a.cardTop !== a.chrome + a.notice + 16) fails.push(`③ 카드 자리 ${a.cardTop} ≠ ${a.chrome}+${a.notice}+16`);
      out.push({ name: `${name} ${kind} ${path}`, fail: fails.length ? 1 : 0, details: [`띠 끝 ${m.bottom} 카드 ${m.cardTop} → 닫은 뒤 ${a.cardTop} (띠 ${a.notice})`, ...fails.map((f) => 'FAIL ' + f)] });
      await ctx.close();
    };
    await Promise.all([0, 1, 2].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j); }));   // 한 번에 셋씩
  } catch (e) { out.push({ name: '실행', fail: 1, details: ['FAIL ' + String(e && e.stack || e).slice(0, 400)] }); }
  finally { if (browser) await browser.close().catch(() => null); }
  return out;
}
module.exports = { run, name: 'canary-notice-overlap' };
if (require.main === module) run().then((rs) => {
  let f = 0; for (const r of rs) { f += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' · ')}`); }
  console.log(`\n${rs.length - f}/${rs.length} 통과`); process.exit(f ? 1 : 0);
});
