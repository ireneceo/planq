// canary-mac-switch — 맥 PWA·브라우저 → 맥 데스크탑 앱 갈아타기 (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md H · Fable 설계 DESIGN-READY)
//   실브라우저 · 새 워크스페이스 픽스처(직원 7 + 고객 1) · platform_settings.app_mac_url 을 잠깐 넣고 원래 값으로 되돌린다.
//   A 맥 브라우저 desktop 카드(맥 문구·1일째 switch·× = 중단) + 윈도우 대조 · B mac_remove(조건·대조 4·고객·알림 끄기 + 재구독 양성 대조)
//   C 맥 앱 안 mac_cleanup(한 번 · 윈도우 대조) · D 설정·/app 맥 앱 대체(주소 비움 대조) · E 도움말 그림 ko·en
//   ★ 만든 사용자·워크스페이스·토큰·행은 이 시험이 만든 id 로만 지운다. 웹 푸시 구독은 흉내(구독 요청은 가로채 응답 — 서버에 행 안 생김). 외부 발송 없음.
const fs = require('fs');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASSWORD = 'AppNudge2026!';
const UA_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP = { width: 1440, height: 900 };
const LAPTOP = { width: 1366, height: 768 };
const TABLET = { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const FAKE_WIN = 'https://apps.microsoft.com/detail/9PLANQTEST00';
const SHOT = `${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp`;

const seoulDay = (offset = 0) => new Date(Date.now() + 9 * 3600 * 1000 - offset * 86400000).toISOString().slice(0, 10);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const made = { users: [], biz: null, members: [], clients: [] };
  let browser = null;
  const [psRow] = await sequelize.query('SELECT id, app_windows_url, app_mac_url, terms_version, privacy_version FROM platform_settings ORDER BY id LIMIT 1');
  const ps = psRow[0];
  const setWin = (v) => sequelize.query('UPDATE platform_settings SET app_windows_url = ? WHERE id = ?', { replacements: [v, ps.id] });
  const setMac = (v) => sequelize.query('UPDATE platform_settings SET app_mac_url = ? WHERE id = ?', { replacements: [v, ps.id] });
  try {
    const stamp = Date.now();
    const hash = await bcrypt.hash(PASSWORD, 12);
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `macsw-${tag}-${stamp}@test.planq.kr`, username: `apn${tag}${stamp}`, password_hash: hash, name: `[확인용] 맥갈아타기 ${tag}`,
        platform_role: 'user', terms_accepted_at: new Date(), terms_version: ps.terms_version || '1.0', privacy_accepted_at: new Date(), privacy_version: ps.privacy_version || '1.0',
      });
      made.users.push(u.id);
      return u;
    };
    const owner = await mkUser('owner');
    const biz = await M.Business.create({ name: `[확인용] 맥갈아타기 ${stamp}`, slug: `macsw-${stamp}`, owner_id: owner.id });
    made.biz = biz.id;
    const addMember = async (u, role = 'member') => {
      const m = await M.BusinessMember.create({ business_id: biz.id, user_id: u.id, role, joined_at: new Date() });
      made.members.push(m.id);
      await M.User.update({ active_business_id: biz.id }, { where: { id: u.id } });
    };
    await addMember(owner, 'owner');
    const U = {};
    for (const tag of ['s1', 's2', 's3', 's4', 's5', 's6', 's7']) { U[tag] = await mkUser(tag); await addMember(U[tag]); }
    const clientU = await mkUser('client');
    const cl = await M.Client.create({ business_id: biz.id, user_id: clientU.id, display_name: '[확인용] 맥갈아타기 고객', status: 'active' });
    made.clients.push(cl.id);
    await M.User.update({ active_business_id: biz.id }, { where: { id: clientU.id } });

    const stateRow = async (uid, card) => (await sequelize.query('SELECT * FROM app_nudge_states WHERE user_id = ? AND card = ?', { replacements: [uid, card], type: sequelize.QueryTypes.SELECT }))[0];

    browser = (await b.launch()).browser;
    /** 방문 날 수를 미리 심고(어제까지 n-1일) 연다. desktopBridge=true 면 데스크탑 앱 다리를 흉내 낸다. */
    const open = async (u, vp, { ua = null, days = 2, desktopBridge = false, path = '/talk', noPushDismiss = false, pwa = false, ipad = false, fakePush = false } = {}) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(vp);
      if (ua) await page.setUserAgent(ua);
      page.setDefaultTimeout(20000);
      const seed = JSON.stringify({ last: seoulDay(1), n: days - 1 });
      await page.evaluateOnNewDocument((uid, v, bridge, noPushDismiss) => {
        try {
          localStorage.setItem(`planq.appnudge.days.${uid}`, v);
          localStorage.setItem(`u${uid}::planq.appnudge.days.${uid}`, v);
        } catch { /* */ }
        // 이 카나리는 폰 설치 카드 자체를 잰다 — 하니스 공용 «닫아 둠»(lib/quiet-banners.js)을 이 페이지에서 되돌린다(그 심기보다 뒤에 돈다)
        try { localStorage.removeItem('planq.install.dismissed_at'); } catch { /* */ }
        // 알림 켜기 띠가 떠 있으면 설치 카드가 양보한다(⑦에서 따로 잰다) — 사람이 이번 탭에서 띠를 닫은 상태로 연다
        if (!noPushDismiss) { try { sessionStorage.setItem('pq_push_prompt_dismiss_session', '1'); } catch { /* */ } }
        else { try { localStorage.setItem('pq_push_prompt_first_seen', String(Date.now() - 3 * 86400000)); } catch { /* */ } }
        window.__opened = [];
        const o = window.open; window.open = (url, ...rest) => { window.__opened.push(String(url)); return url && String(url).startsWith('http') && !String(url).includes('planq.kr') ? null : o.call(window, url, ...rest); };
        if (bridge) {
          const noop = () => Promise.resolve(null);
          window.planqDesktop = new Proxy({ setAlwaysOnTop: noop, capabilities: {}, version: '9.9.9' }, {
            get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('on') ? () => () => {} : noop)),
          });
        }
      }, u.id, seed, desktopBridge, noPushDismiss);
      await page.evaluateOnNewDocument((pwa, ipad, fakePush) => {
        // 이 맥에 PWA 가 있다 = 독립 창(navigator.standalone — PwaInstallContext 가 보는 값)
        if (pwa) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
        // 아이패드(데스크탑 모드 사파리) — UA 는 Macintosh, platform MacIntel + 터치
        if (ipad) {
          Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel', configurable: true });
          Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5, configurable: true });
        }
        // 이 브라우저가 웹 푸시 구독 중인 척 — 서비스워커·구독을 흉내 낸다(실제 발송 없음 · 구독 POST 는 가로채 응답)
        if (fakePush) {
          window.__subCalls = 0; window.__unsubCalls = 0;
          // 방금 신선하게 구독한 상태(24시간 재구독 대상 아님) — 그래야 «자동 재구독 0» 이 신선도 재구독과 섞이지 않는다
          try { localStorage.setItem('planq:push:lastResub', String(Date.now())); } catch { /* */ }
          let sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/macsw-fake', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }; }, unsubscribe() { window.__unsubCalls++; sub = null; return Promise.resolve(true); } };
          const mkSub = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/macsw-fake2', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }; }, unsubscribe() { window.__unsubCalls++; sub = null; return Promise.resolve(true); } });
          const pm = { getSubscription: () => Promise.resolve(sub), subscribe: () => { window.__subCalls++; sub = mkSub(); return Promise.resolve(sub); } };
          const reg = { pushManager: pm, update: () => Promise.resolve(), active: {}, scope: '/' };
          const sw = { register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(reg), ready: Promise.resolve(reg), addEventListener() {}, removeEventListener() {}, controller: null };
          Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => sw, configurable: true });
          if (!window.PushManager) window.PushManager = function PushManager() {};
          window.Notification = Object.assign(function N() {}, { permission: 'granted', requestPermission: () => Promise.resolve('granted') });
        }
      }, pwa, ipad, fakePush);
      if (fakePush) {
        await page.setRequestInterception(true);
        page.on('request', (req) => {
          const u = req.url();
          if (u.includes('/api/push/subscribe')) { page.__pushReq = (page.__pushReq || []).concat(req.method()); return req.respond({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{}}' }); }
          if (u.includes('/api/push/me')) return req.respond({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{"endpoints":["https://fcm.googleapis.com/fcm/send/macsw-fake","https://fcm.googleapis.com/fcm/send/macsw-fake2"]}}' });
          return req.continue();
        });
      }
      await b.login(page, { email: u.email, password: PASSWORD });
      await b.goto(page, path);
      return { ctx, page };
    };
    /** 카드가 «실제로» 보이나 — display·elementFromPoint·도크 FAB 위. wait 안에 나오면 그 값. */
    const cardOf = async (page, wait = 14000) => {
      const end = Date.now() + wait;
      let last = null;
      let settled = false;
      while (Date.now() < end) {
        last = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="app-nudge"]');
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const disp = getComputedStyle(el).display;
          const hit = disp !== 'none' ? document.elementFromPoint(r.left + 20, r.top + 20) : null;
          return {
            card: el.dataset.card, variant: el.dataset.variant, display: disp,
            visible: disp !== 'none' && !!hit && el.contains(hit),
            text: el.innerText, cta: document.querySelector('[data-testid="app-nudge-cta"]')?.textContent || null,
            qr: !!document.querySelector('[data-testid="app-nudge-qr"]'),
            bottomGap: Math.round(window.innerHeight - r.bottom), right: Math.round(window.innerWidth - r.right),
            why: disp === 'none' ? {
              onb: !!document.querySelector('[data-testid="onboarding-checklist"]'),
              wh: !!document.querySelector('[data-testid="work-hours-nudge"]'),
              modal: [...document.querySelectorAll('[aria-modal="true"]')].map((m) => m.getAttribute('aria-label') || m.className).slice(0, 3),
              focus: document.activeElement && document.activeElement !== document.body ? document.activeElement.tagName + '#' + (document.activeElement.getAttribute('data-testid') || document.activeElement.className || '') : null,
              body: { ...document.body.dataset },
              taskAdd: !!document.querySelector('[data-task-add-form]'),
            } : undefined,
          };
        });
        // 처음 보인 순간은 올라오는 움직임(0.18초) 중이다 — 한 번 더 쉬고 잰 값을 쓴다
        if (last && last.visible) { if (settled) return last; settled = true; await sleep(400); continue; }
        await sleep(500);
      }
      return last;
    };


    const MAC_URL = 'https://planq.kr/desktop/PlanQ-test.dmg';
    const UA_MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const UA_MAC_APP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) PlanQ/1.2.1 Chrome/131.0.0.0 Electron/44.9.0 Safari/537.36';
    const UA_WIN_APP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) PlanQ/1.2.1 Chrome/131.0.0.0 Electron/44.9.0 Safari/537.36';
    await setMac(MAC_URL);
    /** 이 사람이 맥(또는 윈도우) 데스크탑 앱에 로그인해 있다 — desktop 토큰 행(UA) 하나. */
    const desktopTok = async (u, ua) => sequelize.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, user_agent, client_kind, expires_at, last_used_at, created_at, updated_at)
       VALUES (?, ?, ?, 'desktop', NOW() + INTERVAL 300 DAY, NOW(), NOW(), NOW())`, { replacements: [u.id, `macsw-${u.id}-${Math.random()}`, ua] });
    /** 사건 기록은 화면이 «보내고 잊는다» — 그 칸이 채워질 때까지 최대 8초 DB 를 본다. */
    const waitRow = async (uid, card, key) => {
      let r = null;
      for (let i = 0; i < 16; i++) { r = await stateRow(uid, card); if (r && r[key]) return r; await sleep(500); }
      return r;
    };
    const shot = (page, n) => page.screenshot({ path: `${SHOT}/macsw-${n}.png` }).catch(() => null);

    // A ① 맥 크롬 · PWA 없음 · 1일째 → 없음
    { const { ctx, page } = await open(U.s1, DESKTOP, { ua: UA_MAC_CHROME, days: 1 });
      const c = await cardOf(page, 13000); push('A① 맥 브라우저 · PWA 없음 · 1일째 → 카드 없음', !c, c); await ctx.close(); }
    // A ② 2일째 → 맥 문구 · × = stop
    { const { ctx, page } = await open(U.s1, DESKTOP, { ua: UA_MAC_CHROME, days: 2 });
      const c = await cardOf(page);
      push('A② 2일째 → desktop/app «맥 전용 앱이 나왔어요» · [받기] · 보임', !!c && c.visible && c.card === 'desktop' && c.variant === 'app' && /맥 전용 앱이 나왔어요/.test(c.text) && /받기/.test(c.cta || ''), c);
      await shot(page, 'A2');
      if (c) await page.click('[data-testid="app-nudge-later"]');
      const r = await waitRow(U.s1.id, 'desktop', 'stopped_at');
      push('A② × → stopped_at(다시 안 봄) · 쉼 아님', !!r && !!r.stopped_at && !r.snooze_until, r && { stopped_at: r.stopped_at, snooze_until: r.snooze_until });
      await ctx.close(); }
    // A ③ 맥 · PWA 창(standalone) · 1일째 → switch
    { const { ctx, page } = await open(U.s2, DESKTOP, { ua: UA_MAC_CHROME, days: 1, pwa: true });
      const c = await cardOf(page);
      push('A③ 맥 PWA 창 · 1일째 → desktop/switch «이 웹앱을 지워 주세요»', !!c && c.visible && c.variant === 'switch' && /이 웹앱을 지워/.test(c.text), c);
      await ctx.close(); }
    // A ④ 대조 — 윈도우 × 는 14일 쉼(중단 아님) · 윈도우 문구 그대로
    await setWin('https://apps.microsoft.com/detail/9PLANQTEST00');
    { const { ctx, page } = await open(U.s3, LAPTOP, { ua: UA_WIN, days: 2 });
      const c = await cardOf(page);
      push('A④ 대조: 윈도우 → 기존 문구(«Windows 앱») · 맥 문구 0', !!c && c.visible && /Windows/.test(c.cta || '') && !/맥 전용/.test(c.text), c);
      if (c) await page.click('[data-testid="app-nudge-later"]');
      const r = await waitRow(U.s3.id, 'desktop', 'snooze_until');
      push('A④ 대조: 윈도우 × → snooze ≈14일 · stopped_at 없음', !!r && !r.stopped_at && !!r.snooze_until, r && { stopped_at: r.stopped_at, snooze_until: r.snooze_until });
      await ctx.close(); }
    await setWin(ps.app_windows_url);

    // B mac_remove — 맥 앱 쓰는 계정(s4) × 맥 PWA 창
    await desktopTok(U.s4, UA_MAC_APP);
    { const { ctx, page } = await open(U.s4, DESKTOP, { ua: UA_MAC_CHROME, days: 1, pwa: true });
      const c = await cardOf(page);
      push('B① 맥 앱 계정 × 맥 PWA 창 → mac_remove «맥 앱을 쓰고 계세요» · [지우는 법]', !!c && c.visible && c.card === 'mac_remove' && /맥 앱을 쓰고 계세요/.test(c.text) && /지우는 법/.test(c.cta || ''), c);
      await shot(page, 'B1');
      if (c) { await page.click('[data-testid="app-nudge-cta"]'); await sleep(800); }
      const opened = await page.evaluate(() => window.__opened || []);
      push('B① [지우는 법] → /guide/a/mac-app-switch 새 탭', opened.some((x) => x.includes('/guide/a/mac-app-switch')), opened);
      await ctx.close(); }
    // B ② 대조 — 같은 계정 · PWA 없고 구독 없는 맥 탭 → 0
    await sequelize.query("DELETE FROM app_nudge_states WHERE user_id = ? AND card = 'mac_remove'", { replacements: [U.s4.id] });
    { const { ctx, page } = await open(U.s4, DESKTOP, { ua: UA_MAC_CHROME, days: 1 });
      const c = await cardOf(page, 13000);
      push('B② 대조: 맥 앱 계정 · PWA·구독 없는 탭 → mac_remove 0', !c || c.card !== 'mac_remove', c); await ctx.close(); }
    // B ③ 대조 — 아이패드(UA Macintosh + 터치) · PWA → 0
    { const { ctx, page } = await open(U.s4, DESKTOP, { ua: UA_MAC_SAFARI, days: 1, pwa: true, ipad: true });
      const c = await cardOf(page, 13000);
      push('B③ 대조: 아이패드(Macintosh UA + 터치) → mac_remove 0', !c || c.card !== 'mac_remove', c); await ctx.close(); }
    // B ④ 대조 — 윈도우 앱만 쓰는 계정(s5) × 맥 PWA 창 → 0
    await desktopTok(U.s5, UA_WIN_APP);
    { const { ctx, page } = await open(U.s5, DESKTOP, { ua: UA_MAC_CHROME, days: 1, pwa: true });
      const c = await cardOf(page, 13000);
      push('B④ 대조: 윈도우 앱만 쓰는 계정 → mac_remove 0', !c || c.card !== 'mac_remove', c); await ctx.close(); }
    // B ⑤ 고객도 뜬다 — 고객 계정에 맥 앱 토큰
    await desktopTok(clientU, UA_MAC_APP);
    { const { ctx, page } = await open(clientU, DESKTOP, { ua: UA_MAC_CHROME, days: 1, pwa: true, path: '/home' });
      const c = await cardOf(page);
      push('B⑤ 고객 · 맥 앱 계정 × 맥 PWA → mac_remove 뜸(권유 아님 — 중복 막기)', !!c && c.visible && c.card === 'mac_remove', c); await ctx.close(); }
    // B ⑥ [이 웹앱 알림 끄기] — 구독 중인 맥 탭(PWA 아님) → 끔 · 포커스 3번에도 재구독 0
    await sequelize.query("DELETE FROM app_nudge_states WHERE user_id = ? AND card = 'mac_remove'", { replacements: [U.s4.id] });
    { const { ctx, page } = await open(U.s4, DESKTOP, { ua: UA_MAC_CHROME, days: 1, fakePush: true });
      const c = await cardOf(page);
      const mute = await page.$('[data-testid="app-nudge-mute"]');
      push('B⑥ 구독 중 맥 탭 → mac_remove + [이 웹앱 알림 끄기]', !!c && c.card === 'mac_remove' && !!mute, c);
      if (mute) { await mute.click(); await sleep(1500); }
      const after = await page.evaluate(() => ({ flag: localStorage.getItem('planq_push_muted_here'), unsub: window.__unsubCalls, text: document.querySelector('[data-testid="app-nudge"]')?.innerText || '' }));
      push('B⑥ 끔 → 표시 1 · 구독 해제 1 · 서버 DELETE · 카드 «껐어요»', after.flag === '1' && after.unsub >= 1 && (page.__pushReq || []).includes('DELETE') && /껐어요/.test(after.text), { ...after, req: page.__pushReq });
      const subBefore = await page.evaluate(() => window.__subCalls);
      for (let i = 0; i < 3; i++) { await page.evaluate(() => { window.dispatchEvent(new Event('focus')); }); await sleep(1500); }
      const subAfter = await page.evaluate(() => window.__subCalls);
      push('B⑥ 포커스 3번 → 재구독 0(자동 경로가 표시를 지킴)', subAfter === subBefore, { subBefore, subAfter, req: page.__pushReq });
      // 양성 대조 — 표시를 지우면 같은 자동 경로가 다시 구독한다(검사가 진짜 재는지)
      await page.evaluate(() => { localStorage.removeItem('planq_push_muted_here'); localStorage.removeItem('planq:push:lastResub'); });
      for (let i = 0; i < 3; i++) { await page.evaluate(() => { window.dispatchEvent(new Event('focus')); }); await sleep(1500); }
      const subCtl = await page.evaluate(() => window.__subCalls);
      push('B⑥ 양성 대조: 표시 지우면 자동 재구독 일어남', subCtl > subAfter, { subAfter, subCtl, req: page.__pushReq });
      await ctx.close(); }

    // C 맥 앱 안 첫 실행 — mac_cleanup
    { const { ctx, page } = await open(U.s6, DESKTOP, { ua: UA_MAC_APP, days: 1, desktopBridge: true });
      const c = await cardOf(page);
      push('C① 맥 앱 안 → mac_cleanup «예전에 설치한 PlanQ 웹앱이 있나요?»', !!c && c.visible && c.card === 'mac_cleanup' && /예전에 설치한/.test(c.text), c);
      await shot(page, 'C1');
      if (c) await page.click('[data-testid="app-nudge-later"]');
      const r = await waitRow(U.s6.id, 'mac_cleanup', 'stopped_at');
      push('C① × → stopped_at', !!r && !!r.stopped_at, r && { stopped_at: r.stopped_at });
      await ctx.close(); }
    { const { ctx, page } = await open(U.s6, DESKTOP, { ua: UA_MAC_APP, days: 1, desktopBridge: true });
      const c = await cardOf(page, 13000);
      push('C② 다시 열어도 mac_cleanup 0(계정당 한 번)', !c || c.card !== 'mac_cleanup', c); await ctx.close(); }
    { const { ctx, page } = await open(U.s7, DESKTOP, { ua: UA_WIN_APP, days: 1, desktopBridge: true });
      const c = await cardOf(page, 13000);
      push('C③ 대조: 윈도우 앱 안 → mac_cleanup 0', !c || c.card !== 'mac_cleanup', c); await ctx.close(); }

    // D 설정·/app — 맥 브라우저 + 맥 앱 주소 → PWA 설치 0 · 맥 앱 1
    { const { ctx, page } = await open(U.s2, DESKTOP, { ua: UA_MAC_CHROME, days: 1, pwa: true, path: '/business/settings/notifications' });
      await sleep(2500);
      const s = await page.evaluate(() => ({ mac: !!document.querySelector('[data-testid="settings-mac-app"]'), get: !!document.querySelector('[data-testid="settings-mac-app-get"]'), remove: !!document.querySelector('[data-testid="settings-mac-app-remove"]'), pwaBtn: [...document.querySelectorAll('button')].some((x) => /지금 설치/.test(x.textContent || '')) }));
      push('D① 설정(맥 PWA) → 맥 앱 칸 · [맥 앱 받기] · 지우는 법 줄 · PWA [지금 설치] 0', s.mac && s.get && s.remove && !s.pwaBtn, s);
      await shot(page, 'D1');
      await b.goto(page, '/app'); await sleep(2500);
      const a = await page.evaluate(() => ({ nativeBtn: !!document.querySelector('[data-testid="app-desktop-native"]'), pwa: !!document.querySelector('[data-testid="app-desktop-pwa-install"]') || !!document.querySelector('[data-testid="app-desktop-pwa-hint"]') || !!document.querySelector('[data-testid="app-desktop-pwa-installed"]'), guide: !!document.querySelector('[data-testid="app-mac-remove-guide"]') }));
      push('D② /app(맥) → 맥 앱 버튼 1 · PWA 블록 0 · 지우는 법 1', a.nativeBtn && !a.pwa && a.guide, a);
      await ctx.close(); }
    await setMac(null);
    { const { ctx, page } = await open(U.s2, DESKTOP, { ua: UA_MAC_CHROME, days: 1, path: '/business/settings/notifications' });
      await sleep(2500);
      const s = await page.evaluate(() => ({ mac: !!document.querySelector('[data-testid="settings-mac-app"]') }));
      await b.goto(page, '/app'); await sleep(2500);
      const a = await page.evaluate(() => ({ nativeBtn: !!document.querySelector('[data-testid="app-desktop-native"]'), guide: !!document.querySelector('[data-testid="app-mac-remove-guide"]') }));
      push('D③ 대조: 맥 앱 주소 비움 → 설정 맥 칸 0 · /app 맥 버튼 0(종전 그대로)', !s.mac && !a.nativeBtn && !a.guide, { s, a });
      await ctx.close(); }
    await setMac(MAC_URL);

    // E 도움말 글 — 그림 두 장이 실제로 그려진다(ko·en)
    for (const [lang, path] of [['ko', '/guide/a/mac-app-switch'], ['en', '/en/guide/a/mac-app-switch']]) {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(DESKTOP);
      await page.setExtraHTTPHeaders({ 'Accept-Language': lang === 'ko' ? 'ko-KR,ko' : 'en-US,en' });
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('i18nextLng', l); } catch { /* */ } }, lang);
      await page.goto(`${process.env.E2E_BASE || 'https://dev.planq.kr'}${path}`, { waitUntil: 'networkidle2' }).catch(() => null);
      await sleep(1500);
      const imgs = await page.evaluate(() => [...document.querySelectorAll('figure img')].map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight })));
      push(`E 도움말(${lang}) 그림 2장 그려짐(naturalWidth>0) · ${lang} 그림`, imgs.length === 2 && imgs.every((x) => x.w > 0 && x.src.endsWith(`-${lang}.svg`)), imgs);
      await page.screenshot({ path: `${SHOT}/macsw-E-${lang}.png`, fullPage: true }).catch(() => null);
      await ctx.close();
    }
  } catch (e) {
    push('실행 오류', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => null);
    await setWin(ps.app_windows_url).catch(() => null);
    await setMac(ps.app_mac_url).catch(() => null);
    if (made.users.length) {
      await sequelize.query('DELETE FROM app_nudge_states WHERE user_id IN (?)', { replacements: [made.users] }).catch((e) => console.warn('cleanup nudge', e.message));
      await M.RefreshToken.destroy({ where: { user_id: made.users } }).catch(() => {});
      await sequelize.query('DELETE FROM push_subscriptions WHERE user_id IN (?)', { replacements: [made.users] }).catch(() => {});
    }
    if (made.clients.length) await M.Client.destroy({ where: { id: made.clients }, force: true }).catch((e) => console.warn('cleanup client', e.message));
    if (made.biz) {
      await sequelize.query('UPDATE users SET active_business_id = NULL WHERE id IN (?)', { replacements: [made.users] }).catch(() => {});
      await M.BusinessMember.unscoped().destroy({ where: { id: made.members } }).catch((e) => console.warn('cleanup bm', e.message));
      // 첫 로그인이 만든 안내방·전체 방 — 이 워크스페이스 것만
      for (const t of ['messages', 'conversation_participants']) {
        await sequelize.query(`DELETE x FROM ${t} x JOIN conversations c ON c.id = x.conversation_id WHERE c.business_id = ?`, { replacements: [made.biz] }).catch((e) => console.warn('cleanup ' + t, e.message));
      }
      await sequelize.query('UPDATE businesses SET team_conversation_id = NULL WHERE id = ?', { replacements: [made.biz] }).catch(() => {});
      await sequelize.query('DELETE FROM conversations WHERE business_id = ?', { replacements: [made.biz] }).catch((e) => console.warn('cleanup conv', e.message));
      // 전체 방 생성 등이 남긴 감사 행 — 워크스페이스를 지우면 FK(SET NULL)가 business_id 를 비워 고아 행이 된다
      //   (health-check [retention] «워크스페이스 없이 기록» 이 걸림 · 2026-12-15 배포 실패). 워크스페이스보다 먼저 지운다.
      await sequelize.query('DELETE FROM audit_logs WHERE business_id = ?', { replacements: [made.biz] }).catch((e) => console.warn('cleanup audit', e.message));
      await M.Business.destroy({ where: { id: made.biz } }).catch((e) => console.warn('cleanup biz', e.message));
    }
    if (made.users.length) await M.User.destroy({ where: { id: made.users }, force: true }).catch((e) => console.warn('cleanup users', e.message));
  }
  return results;
}

module.exports = { run };
if (require.main === module) {
  require('./lib/mem-slot');
  run().then((rs) => {
    let f = 0;
    for (const r of rs) { console.log(`${r.fail ? '❌' : '✅'} ${r.name}${r.fail ? '\n     ' + r.details.join(' ') : ''}`); f += r.fail; }
    console.log(f ? `FAIL ${f}/${rs.length}` : `PASS ${rs.length}/${rs.length}`);
    process.exit(f ? 1 : 0);
  });
}
