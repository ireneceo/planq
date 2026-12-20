// canary-app-nudge — 앱 설치 권유 카드 (기본은 /talk 에서 연다 — 새 사람 대시보드엔 시작 체크리스트가 떠서 카드가 양보한다)(데스크탑 앱 · 폰 앱) (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md · Fable 설계 DESIGN-READY)
//   실브라우저 · 새 워크스페이스 픽스처(직원 + 고객):
//     ① 직원 1440 · 방문 1일째 → 카드 없음(첫 방문일 안 띄움)
//     ② 직원 1440 · 2일째 · 데스크탑 앱 주소 없음 · 설치 불가 브라우저 → 폰 카드(QR) · 실제로 보임(elementFromPoint) · 도크 FAB 위
//     ③ 직원 1366 · Windows · windows_url 있음 → 데스크탑 카드 «Windows 앱 받기» · PWA 문구 0
//     ④ 고객 1440 · 2일째 → 없음 · 3일째 → 폰 카드(고객 문구) · windows_url 있어도 데스크탑 카드 0
//     ⑤ 태블릿 820(아이패드) → 폰 카드(스토어 버튼 — 주소가 TestFlight 면 «베타»)
//     ⑥ × → DB snooze ≈14일 · 다시 열어도 안 뜸(다른 기기 = 새 브라우저도)
//     ⑦ 양보 — 시작 체크리스트·입력 포커스가 있으면 안 보임 · 양성 대조군(규칙을 덮으면 보임)
//     ⑧ 데스크탑 앱(다리 흉내) 직원 → 폰 카드(QR) · 사용자 메뉴 «폰 앱 받기» · 설정 폰 칸
//     ⑨ 폰 390(iPhone) → 데스크탑 카드 없음 · 폰 배너 링크 = /api/app-download ios_url · mobile_web «보임» 기록
//   ★ 만든 사용자·워크스페이스·행은 이 시험이 만든 id 로만 지운다. platform_settings.app_windows_url 은 원래 값으로 되돌린다. 외부 발송 없음.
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
  const [psRow] = await sequelize.query('SELECT id, app_windows_url, terms_version, privacy_version FROM platform_settings ORDER BY id LIMIT 1');
  const ps = psRow[0];
  const setWin = (v) => sequelize.query('UPDATE platform_settings SET app_windows_url = ? WHERE id = ?', { replacements: [v, ps.id] });
  try {
    const stamp = Date.now();
    const hash = await bcrypt.hash(PASSWORD, 12);
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `apn-${tag}-${stamp}@test.planq.kr`, username: `apn${tag}${stamp}`, password_hash: hash, name: `[확인용] 앱권유 ${tag}`,
        platform_role: 'user', terms_accepted_at: new Date(), terms_version: ps.terms_version || '1.0', privacy_accepted_at: new Date(), privacy_version: ps.privacy_version || '1.0',
      });
      made.users.push(u.id);
      return u;
    };
    const owner = await mkUser('owner');
    const biz = await M.Business.create({ name: `[확인용] 앱권유 ${stamp}`, slug: `apn-${stamp}`, owner_id: owner.id });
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
    const cl = await M.Client.create({ business_id: biz.id, user_id: clientU.id, display_name: '[확인용] 앱권유 고객', status: 'active' });
    made.clients.push(cl.id);
    await M.User.update({ active_business_id: biz.id }, { where: { id: clientU.id } });

    const stateRow = async (uid, card) => (await sequelize.query('SELECT * FROM app_nudge_states WHERE user_id = ? AND card = ?', { replacements: [uid, card], type: sequelize.QueryTypes.SELECT }))[0];

    browser = (await b.launch()).browser;
    /** 방문 날 수를 미리 심고(어제까지 n-1일) 연다. desktopBridge=true 면 데스크탑 앱 다리를 흉내 낸다. */
    const open = async (u, vp, { ua = null, days = 2, desktopBridge = false, path = '/talk', noPushDismiss = false } = {}) => {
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

    // ① 첫 방문일 → 없음
    {
      const { ctx, page } = await open(U.s1, DESKTOP, { ua: UA_MAC_SAFARI, days: 1 });
      const c = await cardOf(page, 13000);
      push('① 직원 1440 · 방문 1일째 → 카드 없음', !c, c);
      await ctx.close();
    }
    // ② 2일째 · 주소 없음 · Safari(설치 불가) → 폰 QR
    {
      await setWin(null);
      const { ctx, page } = await open(U.s2, DESKTOP, { ua: UA_MAC_SAFARI, days: 2 });
      const c = await cardOf(page);
      push('② 직원 1440 · 2일째 · Mac Safari · 앱 주소 없음 → 폰 카드(QR) · 보임 · 도크 FAB 위(아래 여백 ≥80)',
        !!c && c.visible && c.card === 'phone' && c.variant === 'qr' && c.qr && c.bottomGap >= 80 && c.text.includes('폰에서도 PlanQ'), c);
      fs.mkdirSync(SHOT, { recursive: true });
      await page.screenshot({ path: `${SHOT}/apn-desktop-phone.png` }).catch(() => null);
      await sleep(1500);
      const r = await stateRow(U.s2.id, 'phone');
      push('② «보임» 기록 — phone/qr/web/staff · shown_days 1', !!r && r.variant === 'qr' && r.surface === 'web' && r.role_group === 'staff' && r.shown_days === 1, r);
      await ctx.close();
    }
    // ③ Windows · windows_url 있음 → 데스크탑 카드
    {
      await setWin(FAKE_WIN);
      const { ctx, page } = await open(U.s3, LAPTOP, { ua: UA_WIN, days: 2 });
      const c = await cardOf(page);
      push('③ 직원 1366 · Windows · 앱 주소 있음 → 데스크탑 카드 «Windows 앱 받기» · 홈 화면/PWA 문구 0',
        !!c && c.visible && c.card === 'desktop' && c.variant === 'app' && c.cta === 'Windows 앱 받기' && !/홈 화면|설치$/.test(c.text), c);
      await page.screenshot({ path: `${SHOT}/apn-desktop-app.png` }).catch(() => null);
      await page.click('[data-testid="app-nudge-cta"]');
      await sleep(1200);
      const opened = await page.evaluate(() => window.__opened);
      const r = await stateRow(U.s3.id, 'desktop');
      const d = r && r.snooze_until ? (new Date(r.snooze_until) - Date.now()) / 86400000 : null;
      push('③ [Windows 앱 받기] → Store 주소 열림 · click 기록 · 7일 쉼', opened.includes(FAKE_WIN) && r && r.click_count === 1 && d > 6.9 && d < 7.1, { opened, click: r && r.click_count, d });
      await ctx.close();
    }
    // ④ 고객 — 2일째 없음 · 3일째 폰 카드(고객 문구) · Windows+주소여도 데스크탑 0
    {
      const a = await open(clientU, DESKTOP, { ua: UA_WIN, days: 2 });
      const c2 = await cardOf(a.page, 13000);
      push('④ 고객 · 2일째 → 없음', !c2, c2);
      await a.ctx.close();
      const bb = await open(clientU, DESKTOP, { ua: UA_WIN, days: 3 });
      const c3 = await cardOf(bb.page);
      push('④ 고객 · 3일째 · Windows + 앱 주소 있음 → 폰 카드(고객 문구) · 데스크탑 카드 0',
        !!c3 && c3.visible && c3.card === 'phone' && c3.text.includes('담당자의 답장'), c3);
      await bb.ctx.close();
    }
    // ⑤ 태블릿 820 아이패드 → 폰 스토어 카드
    {
      const [dl] = await sequelize.query('SELECT app_ios_url FROM platform_settings WHERE id = ?', { replacements: [ps.id] });
      const iosUrl = dl[0].app_ios_url;
      const beta = /testflight\.apple\.com/.test(iosUrl || '');
      const { ctx, page } = await open(U.s4, TABLET, { ua: UA_IPAD, days: 2 });
      const c = await cardOf(page);
      push(`⑤ 태블릿 820 아이패드 → 폰 카드(스토어 버튼 ${beta ? '«TestFlight로 받기(베타)»' : '«App Store에서 받기»'})`,
        !!c && c.visible && c.card === 'phone' && c.variant === 'store' && c.cta === (beta ? 'TestFlight로 받기(베타)' : 'App Store에서 받기'), c);
      await page.screenshot({ path: `${SHOT}/apn-tablet.png` }).catch(() => null);
      await ctx.close();
    }
    // ⑥ × → 14일 · 새 브라우저에서도 안 뜸
    {
      await setWin(null);
      const a = await open(U.s5, DESKTOP, { ua: UA_MAC_SAFARI, days: 2 });
      const c = await cardOf(a.page);
      if (c && c.visible) await a.page.click('[data-testid="app-nudge-later"]');
      await sleep(1200);
      const gone = await a.page.$('[data-testid="app-nudge"]');
      const r = await stateRow(U.s5.id, 'phone');
      const d = r && r.snooze_until ? (new Date(r.snooze_until) - Date.now()) / 86400000 : null;
      push('⑥ × → 바로 사라짐 · later 1 · 14일 쉼', !!c && !gone && r && r.later_count === 1 && d > 13.9 && d < 14.1, { d, later: r && r.later_count });
      await a.ctx.close();
      const bb = await open(U.s5, DESKTOP, { ua: UA_MAC_SAFARI, days: 5 });
      const c2 = await cardOf(bb.page, 13000);
      push('⑥ 다른 브라우저(새 기기)에서도 안 뜸', !c2, c2);
      await bb.ctx.close();
    }
    // ⑦ 양보 — 체크리스트·입력 포커스 · 양성 대조군
    {
      const { ctx, page } = await open(U.s6, DESKTOP, { ua: UA_MAC_SAFARI, days: 2 });
      const c = await cardOf(page);
      await page.evaluate(() => { const d = document.createElement('div'); d.dataset.testid = 'onboarding-checklist'; d.id = 'apn-fake-onb'; document.body.appendChild(d); });
      await sleep(300);
      const hidOnb = await page.evaluate(() => ((el) => (el ? getComputedStyle(el).display : 'absent'))(document.querySelector('[data-testid="app-nudge"]')));
      await page.evaluate(() => {
        const st = document.createElement('style'); st.id = 'apn-ctl';
        st.textContent = '[data-testid="app-nudge"]{display:grid!important}';
        document.head.appendChild(st);
      });
      await sleep(300);
      const ctl = await page.evaluate(() => ((el) => (el ? getComputedStyle(el).display : 'absent'))(document.querySelector('[data-testid="app-nudge"]')));
      await page.evaluate(() => { document.getElementById('apn-ctl').remove(); document.getElementById('apn-fake-onb').remove(); });
      await page.evaluate(() => { document.body.dataset.pushPromptVisible = '1'; });
      await sleep(300);
      const hidPush = await page.evaluate(() => ((el) => (el ? getComputedStyle(el).display : 'absent'))(document.querySelector('[data-testid="app-nudge"]')));
      await page.evaluate(() => { delete document.body.dataset.pushPromptVisible; });
      await page.evaluate(() => { const i = document.createElement('input'); i.id = 'apn-inp'; i.style.cssText = 'position:fixed;top:0;left:0'; document.body.appendChild(i); i.focus(); });
      await sleep(300);
      const hidInp = await page.evaluate(() => ((el) => (el ? getComputedStyle(el).display : 'absent'))(document.querySelector('[data-testid="app-nudge"]')));
      await page.evaluate(() => { document.getElementById('apn-inp').blur(); });
      await sleep(300);
      const back = await page.evaluate(() => ((el) => (el ? getComputedStyle(el).display : 'absent'))(document.querySelector('[data-testid="app-nudge"]')));
      // ★ 알림 켜기 띠가 보이면 카드는 CSS 로 숨는 게 아니라 아예 빠진다(2026-12-17 알림 피로 1단계 — usePushPromptVisible) → 'absent' 도 비킴
      const gone = (v) => v === 'none' || v === 'absent';
      push('⑦ 알림 켜기 띠·시작 체크리스트가 보이면 비킴 · 입력 중 비킴 · 끝나면 돌아옴', !!c && c.visible && gone(hidPush) && gone(hidOnb) && gone(hidInp) && !gone(back), { hidPush, hidOnb, hidInp, back });
      push('⑦ 양성 대조군 — 숨김 규칙을 덮으면 보임(판정이 뒤집힘)', ctl !== 'none' && ctl !== 'absent', { ctl });
      // 진짜 시작 체크리스트(새 사람은 대시보드에 뜬다) — 심은 요소가 아니라 실물로도 비키는가
      await b.goto(page, '/dashboard');
      let real = null;
      for (let i = 0; i < 24; i++) {
        real = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="app-nudge"]');
          return { onb: !!document.querySelector('[data-testid="onboarding-checklist"]'), card: el ? getComputedStyle(el).display : 'absent' };
        });
        if (real.onb && real.card !== 'absent') break;
        await sleep(500);
      }
      push('⑦ 대시보드 실제 시작 체크리스트가 보이면 카드는 안 보임', real.onb && (real.card === 'none' || real.card === 'absent'), real);
      await ctx.close();
    }
    // ⑧ 데스크탑 앱 안 직원 → 폰 QR · 메뉴 «폰 앱 받기» · 설정 폰 칸
    {
      const { ctx, page } = await open(U.s7, DESKTOP, { days: 2, desktopBridge: true });
      const isApp = await page.evaluate(() => !!window.planqDesktop);
      const c = await cardOf(page);
      push('⑧ 데스크탑 앱(다리 흉내) 직원 → 폰 카드(QR)', isApp && !!c && c.visible && c.card === 'phone' && c.variant === 'qr', c);
      // «보임» 은 화면이 보내고 잊는 신호 — 최대 8초 DB 를 본다(1.2초 한 번이면 서버가 바쁠 때 흔들린다)
      let r = null;
      for (let i = 0; i < 16; i++) { r = await stateRow(U.s7.id, 'phone'); if (r && r.surface) break; await sleep(500); }
      push('⑧ «보임» 기록 surface=desktop', !!r && r.surface === 'desktop', r && r.surface);
      await b.goto(page, '/business/settings/notifications#settings-phone-app');
      await sleep(1500);
      const s = await page.evaluate(() => {
        const sec = document.querySelector('[data-testid="settings-phone-app"]');
        return { sec: !!sec, qr: !!document.querySelector('[data-testid="settings-app-qr"]') };
      });
      push('⑧ 설정 > 알림 — 데스크탑 앱 안에서도 폰 QR 칸(PWA 칸 없이)', s.sec && s.qr, s);
      await ctx.close();
    }
    // ⑨ 폰 390 → 데스크탑 카드 없음 · 폰 배너가 /api/app-download 주소
    {
      const [dl] = await sequelize.query('SELECT app_ios_url FROM platform_settings WHERE id = ?', { replacements: [ps.id] });
      const iosUrl = dl[0].app_ios_url;
      const { ctx, page } = await open(owner, PHONE, { ua: UA_IPHONE, days: 3 });
      await sleep(11000);
      const nudge = await page.evaluate(() => { const el = document.querySelector('[data-testid="app-nudge"]'); return el ? getComputedStyle(el).display : 'absent'; });
      const banner = await page.evaluate(() => {
        const el = document.querySelector('[aria-label="PlanQ 를 앱처럼 사용하기"]');
        return el ? { text: el.innerText } : null;
      });
      let opened = [];
      if (banner) {
        await page.evaluate(() => { const btn = [...document.querySelectorAll('[aria-label="PlanQ 를 앱처럼 사용하기"] button')].find((x) => /앱 받기/.test(x.textContent)); btn && btn.click(); });
        await sleep(800);
        opened = await page.evaluate(() => window.__opened);
      }
      push('⑨ 폰 390 → 데스크탑·QR 카드 안 보임', nudge === 'absent' || nudge === 'none', nudge);
      push('⑨ 폰 배너 [앱 받기] = 관리자 주소(/api/app-download ios_url)', !!banner && opened.includes(iosUrl), { banner, opened, iosUrl });
      await sleep(800);
      const r = await stateRow(owner.id, 'mobile_web');
      push('⑨ mobile_web «보임»·«누름» 기록', !!r && r.shown_days >= 1 && r.click_count === 1, r && { shown: r.shown_days, click: r.click_count, variant: r.variant });
      await ctx.close();
    }
    // ⑩ 폰 390 — 알림 띠가 보이는 동안 설치 배너는 양보 · 띠를 닫으면 같은 화면에서 바로 나온다(Fable 완료 검증 지적 1·4)
    {
      const { ctx, page } = await open(U.s1, PHONE, { ua: UA_IPHONE, days: 3, noPushDismiss: true });
      const INSTALL = '[aria-label="PlanQ 를 앱처럼 사용하기"]';
      const snap = () => page.evaluate((sel) => ({
        push: !!document.querySelector('[data-testid="push-prompt"]'),
        mark: document.body.dataset.pushPromptVisible || null,
        install: !!document.querySelector(sel),
      }), INSTALL);
      let before = null;
      for (let i = 0; i < 16; i++) { before = await snap(); if (before.push) break; await sleep(500); }
      await sleep(1500);
      before = await snap();
      push('⑩ 폰 390 · 알림 띠 보임 → 표식 1 · 설치 배너 없음(동시에 안 뜸)', before.push && before.mark === '1' && !before.install, before);
      if (before.push) await page.click('[data-testid="push-prompt-close"]');
      let after = null;
      const t0 = Date.now();
      for (let i = 0; i < 8; i++) { await sleep(250); after = await snap(); if (after.install) break; }
      push('⑩ 띠 × → 표식 내려감 · 설치 배너가 같은 화면에서 2초 안에 나옴', !!after && !after.push && !after.mark && after.install, { ...after, ms: Date.now() - t0 });
      await ctx.close();
    }
  } catch (e) {
    push('실행 오류', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => null);
    await setWin(ps.app_windows_url).catch(() => null);
    if (made.users.length) {
      await sequelize.query('DELETE FROM app_nudge_states WHERE user_id IN (?)', { replacements: [made.users] }).catch((e) => console.warn('cleanup nudge', e.message));
      await M.RefreshToken.destroy({ where: { user_id: made.users } }).catch(() => {});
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
