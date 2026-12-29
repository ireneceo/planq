// canary-mobile-open — 폰 브라우저의 «앱으로 보기» 띠 · 앱이 받는 planq://open (2026-12-28 · D125)
//   ① 아이폰 390 · 아이패드 820 — 아이폰 앱을 쓰는 계정: 띠 1개 · 눈에 보임 · 버튼 44px · 가로 넘침 0 · 알림 띠·설치 배너 0
//   ② 앱 없는 계정 → 띠 0 · «앱 받기» 배너 그대로(양성 대조) · ③ 아이폰인데 안드로이드 앱만 쓰는 계정 → 0 · 안드로이드 폰이면 intent://
//   ④ × → 새로고침에도 0 · 14일 뒤 다시 1 · 두 번째 × 뒤엔 14일이 지나도 0
//   ⑤ 앱 화면이 아닌 곳(/public·/invite·/sign) · ⑦ 데스크탑 1440 → 0
//   ⑥ 누르면 planq://open?url=<지금 화면>&u=<나> · 2초 뒤에도 보이면 «안 열리면» 안내
//   ⑧ 데스크탑 띠 [여기서 볼게요] 두 번 → 새 탭에 안 뜸
//   ⑨ 앱 흉내 — 같은 출처 앱 화면만 이동 · 남의 출처 · /public · 팝아웃 · 다른 계정은 이동 0(다른 계정은 까닭을 보인다) · 콜드 스타트
//   ★ 만든 사용자·워크스페이스·세션 행은 이 시험이 만든 id 로만 지운다. 외부 발송 없음. 실기기에서 앱이 정말 열리는지는 여기서 못 잰다.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');

const PASSWORD = 'MobileOpen2026!';
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};
const VP = {
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { width: 1440, height: 900 },
};
const BAND = '[data-testid="mobile-app-open"]';
const SHOT = `${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp`;
const DAY = 86400000;

function nativeStub() {
  window.__cb = {};
  const headers = [{ name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }] },
    { name: 'Browser', methods: [{ name: 'open', rtype: 'promise' }, { name: 'close', rtype: 'promise' }, { name: 'addListener', rtype: 'callback' }] }];
  window.Capacitor = {
    PluginHeaders: headers,
    nativePromise: () => Promise.resolve({}),
    nativeCallback: (pl, me, op, cb) => { if (me === 'addListener' && op) { (window.__cb[op.eventName] = window.__cb[op.eventName] || []).push(cb); if (op.eventName === 'appUrlOpen' && window.__coldUrl) { const u = window.__coldUrl; window.__coldUrl = null; setTimeout(() => cb({ url: u }), 0); } } return String(Math.random()); },
  };
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const made = { users: [], biz: null, members: [] };
  let browser = null;
  try {
    const [[ps]] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings ORDER BY id LIMIT 1');
    const stamp = Date.now();
    const hash = await bcrypt.hash(PASSWORD, 12);
    const mk = async (tag) => {
      const u = await M.User.create({ email: `mopen-${tag}-${stamp}@test.planq.kr`, username: `mopen${tag}${stamp}`, password_hash: hash, name: `[확인용] 앱보기 ${tag}`,
        platform_role: 'user', terms_accepted_at: new Date(), terms_version: ps.terms_version || '1.0', privacy_accepted_at: new Date(), privacy_version: ps.privacy_version || '1.0' });
      made.users.push(u.id); return u;
    };
    const U = {};
    for (const t of ['ios', 'android', 'none', 'desk']) U[t] = await mk(t);
    const biz = await M.Business.create({ name: `[확인용] 앱보기 ${stamp}`, slug: `mopen-${stamp}`, owner_id: U.ios.id });
    made.biz = biz.id;
    for (const t of Object.keys(U)) {
      const m = await M.BusinessMember.create({ business_id: biz.id, user_id: U[t].id, role: t === 'ios' ? 'owner' : 'member', joined_at: new Date() });
      made.members.push(m.id);
      await M.User.update({ active_business_id: biz.id }, { where: { id: U[t].id } });
    }
    for (const [t, kind] of [['ios', 'ios'], ['android', 'android'], ['desk', 'desktop']]) {
      await M.RefreshToken.create({ user_id: U[t].id, token_hash: `mopen-${t}-${stamp}`, client_kind: kind, open_links: kind === 'desktop', expires_at: new Date(Date.now() + 30 * DAY), last_used_at: new Date() });
    }
    browser = (await b.launch()).browser;

    const open = async (u, vp, ua, path = '/tasks', { native = false, before = null, cold = null } = {}) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(vp);
      if (ua) await page.setUserAgent(ua);
      await page.evaluateOnNewDocument(() => { try { localStorage.removeItem('planq.install.dismissed_at'); } catch { /* */ } });
      // 하니스(lib/quiet-banners)가 심은 «닫음» 만 걷는다 — 이 카나리가 직접 닫은 기록은 그대로
      await page.evaluateOnNewDocument(() => { try { if (JSON.parse(localStorage.getItem('pq_mobile_open_dismiss') || '{}').seed) localStorage.removeItem('pq_mobile_open_dismiss'); } catch { /* */ } });
      const nav = [];
      const cdp = await page.createCDPSession();
      await cdp.send('Page.enable');
      cdp.on('Page.frameRequestedNavigation', (e) => nav.push(e.url));
      if (u) await b.login(page, { email: u.email, password: PASSWORD });
      if (native) await page.evaluateOnNewDocument(nativeStub);
      if (cold) await page.evaluateOnNewDocument((c) => { if (!sessionStorage.getItem('__cold')) { sessionStorage.setItem('__cold', '1'); window.__coldUrl = c; } }, cold);
      if (before) await page.evaluate(before);
      await page.goto(b.BASE + path, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => null);
      return { ctx, page, nav };
    };
    const band = async (page, wait = 7000) => {
      const end = Date.now() + wait;
      for (;;) {
        const r = await page.evaluate((sel) => {
          const els = document.querySelectorAll(sel); const el = els[0];
          if (!el) return null;
          const q = el.getBoundingClientRect(); const btns = [...el.querySelectorAll('button')].map((x) => { const r2 = x.getBoundingClientRect(); const h = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2); return { w: Math.round(r2.width), h: Math.round(r2.height), hit: !!h && x.contains(h) }; });
          const next = document.elementFromPoint(q.left + q.width / 2, q.bottom + 30);
          return { n: els.length, h: Math.round(q.height), btns, belowIsBody: !!next && !el.contains(next), hscroll: document.documentElement.scrollWidth > innerWidth + 1,
            push: !!document.querySelector('[data-testid="push-prompt"]'), install: !!document.querySelector('[aria-label="PlanQ 를 앱처럼 사용하기"]'), text: el.innerText };
        }, BAND);
        if (r && r.h > 0) return r;
        if (Date.now() > end) return r;
        await b.sleep(300);
      }
    };
    const has = async (page, sel, wait) => !!(await page.waitForSelector(sel, { timeout: wait }).catch(() => null));

    const closing = async (page) => {
      await band(page);
      const over = await page.evaluate(() => { const x = document.querySelector('[data-testid="mobile-app-open-close"]'); const q = x.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return x.contains(h) ? null : `${h?.tagName} ${h?.closest('[data-testid]')?.dataset.testid || ''} ${(h?.innerText || '').slice(0, 60)}`; });
      await page.click('[data-testid="mobile-app-open-close"]');
      await b.sleep(300);
      const now = !!(await page.$(BAND));
      await page.reload({ waitUntil: 'networkidle2' });
      const re = await has(page, BAND, 4000);
      push('④ × → 바로 닫히고 새로고침에도 0', !now && !re && !over, { now, re, over });
      const age = () => page.evaluate((ms) => { const k = 'pq_mobile_open_dismiss'; const v = JSON.parse(localStorage.getItem(k)); v.at = Date.now() - ms; localStorage.setItem(k, JSON.stringify(v)); return v.n; }, 15 * DAY);
      await age(); await page.reload({ waitUntil: 'networkidle2' });
      const again = await has(page, BAND, 7000);
      if (again) await page.click('[data-testid="mobile-app-open-close"]');
      const n = await age(); await page.reload({ waitUntil: 'networkidle2' });
      const third = await has(page, BAND, 4000);
      push('④ 14일 뒤 한 번 더 · 두 번 닫으면 15일이 지나도 0', again && n === 2 && !third, { again, n, third });
    };

    // ① ⑥ ④
    for (const [tag, vp, ua] of [['아이폰 390', VP.phone, UA.iphone], ['아이패드 820', VP.tablet, UA.ipad]]) {
      const { ctx, page, nav } = await open(U.ios, vp, ua);
      const r = await band(page);
      await page.screenshot({ path: `${SHOT}/mopen-${vp.width}.png` }).catch(() => null);
      push(`① ${tag} — 띠 1개 · 보임 · 버튼 44px · 넘침 0 · 다른 띠 0`, !!r && r.n === 1 && r.btns.length === 2 && r.btns.every((x) => x.hit && x.h >= 44) && r.belowIsBody && !r.hscroll && !r.push && !r.install, r);
      if (vp.width === 390 && r) {
        await page.click('[data-testid="mobile-app-open-go"]');
        await b.sleep(3000);
        const url = nav.find((x) => x.startsWith('planq:'));
        const t = url ? new URL(url) : null;
        push('⑥ 누르면 planq://open — 지금 화면 · 내 번호 · 워크스페이스', !!t && new URL(t.searchParams.get('url')).pathname === '/tasks' && new URL(t.searchParams.get('url')).searchParams.get('ws') === String(biz.id) && t.searchParams.get('u') === String(U.ios.id), url || nav);
        const stuck = await page.evaluate((s) => document.querySelector(`${s} [role="status"]`)?.innerText || null, BAND);
        push('⑥ 2초 뒤에도 화면이 보이면 «안 열리면» 안내', !!stuck, stuck);
        await page.screenshot({ path: `${SHOT}/mopen-stuck.png` }).catch(() => null);
        // ★ planq:// 를 연 창은 헤드리스 크롬이 «외부 앱 열기» 를 붙들어 그 뒤 누름을 안 받는다 → 닫기는 새 창에서 잰다
        const c2 = await open(U.ios, vp, ua);
        await closing(c2.page); await c2.ctx.close();
      }
      await ctx.close();
    }
    // ② 앱 없는 계정
    {
      const { ctx, page } = await open(U.none, VP.phone, UA.iphone, '/tasks', { before: () => { try { sessionStorage.setItem('pq_push_prompt_dismiss_session', '1'); } catch { /* */ } } });
      const inst = await has(page, '[aria-label="PlanQ 를 앱처럼 사용하기"]', 14000);
      push('② 앱 없는 계정 — 띠 0 · «앱 받기» 배너는 그대로', !(await page.$(BAND)) && inst, { inst });
      await ctx.close();
    }
    // ③ 안드로이드 앱만 쓰는 계정
    {
      const { ctx, page } = await open(U.android, VP.phone, UA.iphone);
      push('③ 아이폰인데 안드로이드 앱만 쓰는 계정 → 0', !(await has(page, BAND, 5000)), '');
      await ctx.close();
      const a = await open(U.android, VP.phone, UA.android);
      const r = await band(a.page);
      let url = null;
      if (r) { await a.page.click('[data-testid="mobile-app-open-go"]'); await b.sleep(1500); url = a.nav.find((x) => /^intent:/.test(x)) || null; }
      push('③ 안드로이드 폰 → 띠 1 · intent:// 로 app.planq 를 연다', !!r && !!url && /^intent:\/\/open\?url=/.test(url) && /;package=app\.planq;/.test(url) && /#Intent;scheme=planq;/.test(url) && /;end$/.test(url), url || a.nav);
      await a.ctx.close();
    }
    // ⑤ 앱 화면이 아닌 곳 · ⑦ 데스크탑
    for (const p of ['/public/posts/zzz', '/invite/zzz', '/sign/zzz']) {
      const { ctx, page } = await open(U.ios, VP.phone, UA.iphone, p);
      push(`⑤ ${p.split('/')[1]} 미리보기 → 0`, !(await has(page, BAND, 3000)), '');
      await ctx.close();
    }
    {
      const { ctx, page } = await open(U.ios, VP.desktop, null);
      push('⑦ 데스크탑 1440 → 0', !(await has(page, BAND, 4000)), '');
      await ctx.close();
    }
    // ⑧ 데스크탑 띠
    {
      const OFFER = '[data-testid="desktop-handoff-offer"]';
      const { ctx, page } = await open(U.desk, VP.desktop, null, '/tasks', { before: () => localStorage.removeItem('pq_desktop_links') });
      const first = await has(page, OFFER, 8000);
      const stay = (pg) => pg.evaluate((s) => { const x = [...document.querySelectorAll(`${s} button`)].find((e) => /여기서 볼게요/.test(e.textContent)); if (x) x.click(); return !!x; }, OFFER);
      const st1 = first && await stay(page);
      const tab = async () => { const pg = await ctx.newPage(); await pg.setViewport(VP.desktop); await pg.goto(`${b.BASE}/tasks`, { waitUntil: 'networkidle2', timeout: 45000 }); return pg; };
      const t2 = await tab(); const second = await has(t2, OFFER, 4000);
      await t2.evaluate((ms) => { const k = 'pq_desktop_links_dismiss'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.at = Date.now() - ms; localStorage.setItem(k, JSON.stringify(v)); }, 15 * DAY);
      const t3 = await tab(); const third = await has(t3, OFFER, 8000); if (third) await stay(t3);
      await t3.evaluate((ms) => { const k = 'pq_desktop_links_dismiss'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.at = Date.now() - ms; localStorage.setItem(k, JSON.stringify(v)); }, 15 * DAY);
      const t4 = await tab(); const fourth = await has(t4, OFFER, 4000);
      push('⑧ 데스크탑 띠 — 뜸 → 닫으면 새 탭 0 → 14일 뒤 1 → 두 번 닫으면 끝', first && st1 && !second && third && !fourth, { first, st1, second, third, fourth });
      await ctx.close();
    }
    // ⑨ 앱이 받는 쪽
    {
      const { ctx, page } = await open(U.ios, VP.phone, UA.iphone, '/inbox', { native: true });
      await page.waitForFunction(() => (window.__cb?.appUrlOpen || []).length > 0, { timeout: 15000 }).catch(() => null);
      const send = async (target, u = U.ios.id, raw = null) => {
        const url = raw || `planq://open?url=${encodeURIComponent(target)}&u=${u}`;
        const sent = await page.evaluate((x) => { const c = window.__cb?.appUrlOpen || []; c.forEach((f) => f({ url: x })); return c.length; }, url);
        await b.sleep(1500);
        return { sent, at: await page.evaluate(() => location.pathname + location.search) };
      };
      const start = await page.evaluate(() => location.pathname);
      const bad = {
        남의출처: await send('https://evil.example/tasks'), 공유화면: await send(`${b.BASE}/public/posts/x`), 팝아웃: await send(`${b.BASE}/task-popout`),
        우회: await send(`${b.BASE}/tasks/%2e%2e/admin`), 계정정보: await send(b.BASE.replace('://', '://a:b@') + '/tasks'), 스크립트: await send('javascript:alert(1)'),
      };
      push('⑨ 받지 않는 주소 6종 → 이동 0', Object.values(bad).every((x) => x.sent > 0 && x.at.split('?')[0] === start), bad);
      const other = await send(`${b.BASE}/tasks`, 999999999);
      const why = await has(page, '[data-testid="desktop-handoff-other"]', 3000);
      push('⑨ 다른 계정 링크 → 이동 0 · 까닭을 보인다', other.at.split('?')[0] === start && why, { ...other, why });
      const good = await send(`${b.BASE}/calendar?ws=${biz.id}`);
      push('⑨ 같은 출처 앱 화면 → 이동(양성 대조)', good.at.startsWith('/calendar'), good);
      await ctx.close();
      const c = await open(U.ios, VP.phone, UA.iphone, '/', { native: true, cold: `planq://open?url=${encodeURIComponent(`${b.BASE}/calendar`)}&u=${U.ios.id}` });
      await c.page.waitForFunction(() => location.pathname === '/calendar', { timeout: 12000 }).catch(() => null);
      const at = await c.page.evaluate(() => location.pathname);
      push('⑨ 앱이 꺼져 있다 열릴 때(콜드 스타트)도 그 화면에 닿는다', at === '/calendar', at);
      push('⑨ 앱 안에는 «앱으로 보기» 띠 0', !(await c.page.$(BAND)), '');
      await c.ctx.close();
    }
  } catch (e) {
    push('실행 오류', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => null);
    const q = (s, r) => sequelize.query(s, { replacements: r }).catch((e) => console.warn('cleanup', e.message));
    if (made.users.length) {
      await q('DELETE FROM app_nudge_states WHERE user_id IN (?)', [made.users]);
      await q('DELETE FROM refresh_tokens WHERE user_id IN (?)', [made.users]);
      await q('UPDATE users SET active_business_id = NULL WHERE id IN (?)', [made.users]);
    }
    if (made.biz) {
      await M.BusinessMember.unscoped().destroy({ where: { id: made.members } }).catch(() => {});
      for (const t of ['messages', 'conversation_participants']) await q(`DELETE x FROM ${t} x JOIN conversations c ON c.id = x.conversation_id WHERE c.business_id = ?`, [made.biz]);
      await q('UPDATE businesses SET team_conversation_id = NULL WHERE id = ?', [made.biz]);
      await q('DELETE FROM conversations WHERE business_id = ?', [made.biz]);
      await q('DELETE FROM audit_logs WHERE business_id = ?', [made.biz]);
      await M.Business.destroy({ where: { id: made.biz } }).catch((e) => console.warn('cleanup biz', e.message));
    }
    if (made.users.length) await M.User.destroy({ where: { id: made.users }, force: true }).catch((e) => console.warn('cleanup users', e.message));
    const [[left]] = made.users.length ? await sequelize.query('SELECT COUNT(*) n FROM users WHERE id IN (?)', { replacements: [made.users] }) : [[{ n: 0 }]];
    results.push({ name: 'cleanup:mobileopen', fail: Number(left.n) ? 1 : 0, details: [`남은 계정 ${left.n}`] });
  }
  return results;
}

module.exports = { run };
