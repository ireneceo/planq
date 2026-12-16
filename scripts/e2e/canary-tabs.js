// scripts/e2e/canary-tabs.js — ⑥ 멀티탭 트리 스왑(keep-alive) 카나리.
//   Fable SPIKE 게이트를 영구화: 형제 MemoryRouter 무크래시 + 탭 렌더 + keep-alive + shell 무회귀를
//   매 게이트마다 실브라우저(puppeteer)로 증명. chrome zone 에 RR 잔재가 다시 들어오면(ErrorBoundary 가
//   삼켜 pageerror=0 으로 안 보이는 크래시) 이 카나리가 잡는다.
//   세션 = health-check 계정 login → refresh 쿠키 주입(세션 오염 0). spike 플래그 on 으로 tree-swap 진입.
require('./lib/mem-slot'); // 메모리 자리표(planq-chrome) 안에서 돈다 — 맨 처음에 둔다 (lib/mem-slot.js, 2026-11-03)
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');

const BACKEND = process.env.CANARY_BACKEND || 'http://localhost:3003';
const FRONT = process.env.CANARY_FRONT || 'https://dev.planq.kr';
const EMAIL = 'health-check@planq.kr';
const PASSWORD = 'HealthCheck2026!';

async function getRefreshCookie() {
  const res = await fetch(`${BACKEND}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const sc = res.headers.get('set-cookie') || '';
  const m = /refresh_token=([^;]+)/.exec(sc);
  if (!m) throw new Error('refresh 쿠키 없음 (login 실패?)');
  return m[1];
}

// body 텍스트에 ErrorBoundary/크래시 문구가 있으면 크래시(ErrorBoundary 가 삼킨 것)
const CRASH_RE = /Something went wrong|may be used only in the context of a|Minified React error/i;

async function run() {
  const results = [];
  let refresh;
  try { refresh = await getRefreshCookie(); }
  catch (e) { return [{ name: 'tabs:login', error: true, fatal: 1, detail: e.message }]; }

  // fake-device: 마이크 track-alive 검사(#6)용 — 실제 하드웨어 없이 getUserMedia 성립.
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });
    const pageerrors = [];
    page.on('pageerror', (e) => pageerrors.push(e.message.slice(0, 160)));
    await page.setCookie({ name: 'refresh_token', value: refresh, domain: new URL(FRONT).hostname, path: '/', httpOnly: true, secure: FRONT.startsWith('https') });

    // 1) opt-out/롤백 무회귀 — 플래그를 명시 off('0') 하면 기존 shell(BrowserRouter, 탭바 없음) 로 렌더.
    //    기본값이 전역 on 이 됐으므로, 이 검사는 opt-out·롤백 경로가 무회귀임을 보장한다.
    await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle2', timeout: 30000 });
    await page.evaluate(() => { localStorage.setItem('planq_tabs_spike', '0'); localStorage.setItem('planq_tabs_beta', '0'); });
    await page.goto(`${FRONT}/tasks`, { waitUntil: 'networkidle2', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1500));
    const shellBody = await page.evaluate(() => document.body.innerText.slice(0, 200));
    const shellRendered = await page.evaluate(() => { const el = document.querySelector('#root'); return !!el && el.children.length > 0 && document.body.innerText.length > 20; });
    const noStripOff = await page.evaluate(() => !document.querySelector('[data-testid="tabstrip"]'));
    const shellOk = shellRendered && noStripOff && !CRASH_RE.test(shellBody);
    results.push({ name: 'tabs:opt-out 무회귀(off=기존 shell·탭바 없음)', fail: shellOk ? 0 : 1, fatal: 0, details: shellOk ? [] : [`rendered=${shellRendered} noStrip=${noStripOff} ` + shellBody.slice(0, 70)] });

    // 2) tree-swap 부팅 (spike on) — 형제 MemoryRouter 무크래시 + 탭 스트립 렌더
    await page.goto(`${FRONT}/tasks`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.evaluate(() => localStorage.setItem('planq_tabs_spike', '1'));
    await page.reload({ waitUntil: 'networkidle2', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3000));
    const boot = await page.evaluate(() => { const el = document.querySelector('#root'); return !!el && el.children.length > 0 && document.body.innerText.length > 20; });
    const body = await page.evaluate(() => document.body.innerText.slice(0, 200));
    const strip = await page.evaluate(() => !!document.querySelector('[data-testid="tabstrip"]'));
    const crashed = CRASH_RE.test(body) || pageerrors.length > 0;
    results.push({ name: 'tabs:tree-swap 부팅(무크래시·탭렌더)', fail: (boot && strip && !crashed) ? 0 : 1, fatal: 0, details: (boot && strip && !crashed) ? [] : [`boot=${boot} strip=${strip} pageerr=${pageerrors.length}`, body.slice(0, 90)] });

    // 3) keep-alive — 탭 2개 동시 alive + 전환 무크래시 (window.__pqTab 훅)
    let ka = { ok: false, detail: '' };
    try {
      const hasHook = await page.evaluate(() => !!window.__pqTab);
      if (hasHook) {
        // ★ **개수를 못박지 않는다.** 옛 판정은 `alive === 2` 였는데, 그 "2" 는 "여기 오기까지
        //   탭이 딱 하나 생겼다" 는 전제였고 **이 하니스가 스스로 그 전제를 깼다**:
        //   쿠키를 이동 전에 심어 `/login` 이 곧바로 `/dashboard` 로 튕기면서 탭이 하나 더
        //   생긴다(2026-09-06 실측 — alive=3 = dashboard+task+talk, 셋 다 정상).
        //   쿠키를 나중에 심으면 2 가 나온다. 즉 앱이 아니라 **오는 길**이 값을 바꿨다.
        //   그래서 이 검사가 정말 뜻하는 것 — "새 탭이 기존 탭을 **죽이지 않고** 같이 산다" —
        //   을 잰다: 직전 alive 수에서 정확히 +1, 그리고 **직전 활성 탭이 여전히 alive**.
        const before = await page.evaluate(() => window.__pqTab.getSnapshot().tabs.filter((t) => t.alive).length);
        const prevActiveId = await page.evaluate(() => window.__pqTab.getSnapshot().activeId);
        await page.evaluate(() => window.__pqTab.newTab('/talk'));
        await new Promise((r) => setTimeout(r, 2000));
        const after = await page.evaluate(() => window.__pqTab.getSnapshot().tabs.filter((t) => t.alive).length);
        const prevStillAlive = await page.evaluate((id) => {
          const t = window.__pqTab.getSnapshot().tabs.find((x) => x.id === id);
          return !!(t && t.alive);
        }, prevActiveId);
        const firstId = await page.evaluate(() => window.__pqTab.getSnapshot().tabs[0].id);
        await page.evaluate((id) => window.__pqTab.setActive(id), firstId);
        await new Promise((r) => setTimeout(r, 1000));
        const noCrash = pageerrors.length === 0 && !CRASH_RE.test(await page.evaluate(() => document.body.innerText.slice(0, 200)));
        ka.ok = after === before + 1 && after >= 2 && prevStillAlive && noCrash;
        ka.detail = `alive ${before}→${after} (기대 ${before + 1}) · 직전탭 alive=${prevStillAlive} · 전환후크래시=${!noCrash}`;
      } else ka.detail = '__pqTab 훅 없음';
    } catch (e) { ka.detail = e.message; }
    results.push({ name: 'tabs:keep-alive(새 탭이 기존 탭을 죽이지 않는다·전환)', fail: ka.ok ? 0 : 1, fatal: 0, details: ka.ok ? [] : [ka.detail] });

    const hasHook = await page.evaluate(() => !!window.__pqTab);

    // 4) 뒤로가기 — 활성 탭 안에서 네비 후 브라우저 back → 무크래시 + 탭 유지 (PopstateBridge 히스토리 통합)
    let back = { ok: false, detail: '__pqTab 훅 없음' };
    if (hasHook) {
      try {
        await page.evaluate(() => window.__pqTab.navigateActive('/tasks/all'));
        await new Promise((r) => setTimeout(r, 800));
        await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => null);
        await new Promise((r) => setTimeout(r, 1000));
        const tabsAlive = await page.evaluate(() => window.__pqTab.getSnapshot().tabs.length);
        const noCrash = pageerrors.length === 0 && !CRASH_RE.test(await page.evaluate(() => document.body.innerText.slice(0, 200)));
        back.ok = tabsAlive >= 1 && noCrash;
        back.detail = `tabs=${tabsAlive} 크래시=${!noCrash}`;
      } catch (e) { back.detail = e.message; }
    }
    results.push({ name: 'tabs:뒤로가기(히스토리 통합·무크래시)', fail: back.ok ? 0 : 1, fatal: 0, details: back.ok ? [] : [back.detail] });

    // 5) F5 복원 — reload 후 sessionStorage 에서 탭셋 복원 + 무크래시
    let f5 = { ok: false, detail: '' };
    try {
      const before = hasHook ? await page.evaluate(() => window.__pqTab.getSnapshot().tabs.length) : 0;
      await page.reload({ waitUntil: 'networkidle2', timeout: 30000 });
      // 고정 2.5초가 아니라 «탭 막대가 뜰 때까지» (상한 10초) — 부팅 refresh 가 서버 부하에 수 초 걸리는 판을
      //   «굳음» 으로 잘못 세지 않는다(2026-12-16 실측: refresh 1.5~6초). 굳음이면 10초 뒤에도 없다.
      await page.waitForSelector('[data-testid="tabstrip"]', { timeout: 10000 }).catch(() => null);
      await new Promise((r) => setTimeout(r, 500));
      const after = await page.evaluate(() => (window.__pqTab ? window.__pqTab.getSnapshot().tabs.length : 0));
      const body5 = await page.evaluate(() => document.body.innerText.slice(0, 200));
      const strip5 = await page.evaluate(() => !!document.querySelector('[data-testid="tabstrip"]'));
      f5.ok = after >= 1 && after >= before - 1 && strip5 && !CRASH_RE.test(body5);
      f5.detail = `before=${before} after=${after} strip=${strip5}`;
    } catch (e) { f5.detail = e.message; }
    results.push({ name: 'tabs:F5 복원(sessionStorage 탭셋)', fail: f5.ok ? 0 : 1, fatal: 0, details: f5.ok ? [] : [f5.detail] });

    // 5b) F5 때 첫 refresh 가 일시 실패(503)해도 로그인 화면으로 튕기거나 shell 로 굳지 않는다 (2026-12-16)
    //   옛 checkSession 은 401 이 아닌 실패도 한 번에 게스트로 부팅 → /login → 뒤이은 refresh 200 에도 ModeGate 는 shell 로 굳었다.
    //   대조군 5c: refresh 가 401 이면 종전대로 로그인 화면(세션을 끝낼 수 있는 것은 401 뿐) — 이 둘이 갈려야 5b 를 믿는다.
    //   (고치기 전 빌드에서 5b 는 /login 으로 떨어졌다 — 503·429·끊김 셋 다 실측.)
    const injectRefresh = async (status, count) => {
      let n = 0;
      await page.setRequestInterception(true);
      const h = (r) => {
        if (/\/api\/auth\/refresh/.test(r.url()) && n < count) { n += 1; return r.respond({ status, contentType: 'application/json', body: '{"success":false}' }); }
        return r.continue();
      };
      page.on('request', h);
      return async () => { page.off('request', h); await page.setRequestInterception(false); };
    };
    const stateNow = () => page.evaluate(() => ({ path: location.pathname, strip: !!document.querySelector('[data-testid="tabstrip"]') }));
    let tr = { ok: false, detail: '' };
    try {
      const off = await injectRefresh(503, 1);
      await page.reload({ waitUntil: 'networkidle2', timeout: 30000 });
      await page.waitForSelector('[data-testid="tabstrip"]', { timeout: 15000 }).catch(() => null);
      const st = await stateNow();
      await off();
      tr.ok = st.strip && st.path !== '/login';
      tr.detail = `path=${st.path} strip=${st.strip}`;
    } catch (e) { tr.detail = e.message; }
    results.push({ name: 'tabs:F5 첫 refresh 일시 실패(503)에도 탭 모드 유지', fail: tr.ok ? 0 : 1, fatal: 0, details: tr.ok ? [] : [tr.detail] });
    let neg = { ok: false, detail: '' };
    try {
      const off = await injectRefresh(401, 99);
      await page.reload({ waitUntil: 'networkidle2', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 1500));
      const st = await stateNow();
      await off();
      neg.ok = st.path === '/login' && !st.strip;
      neg.detail = `path=${st.path} strip=${st.strip}`;
      // 뒤 검사를 위해 원상 복구 — 쿠키는 그대로 살아 있다
      await page.goto(`${FRONT}/dashboard`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.waitForSelector('[data-testid="tabstrip"]', { timeout: 15000 }).catch(() => null);
    } catch (e) { neg.detail = e.message; }
    results.push({ name: 'tabs:대조군 — refresh 401 이면 로그인 화면', fail: neg.ok ? 0 : 1, fatal: 0, details: neg.ok ? [] : [neg.detail] });

    // 6) 마이크 track-alive — 활성 탭에서 getUserMedia → 탭 전환(숨김 display:none+inert) → 스트림 track 유지
    //   Q Note 녹음이 탭 전환에도 안 끊기는지의 브라우저 레벨 프록시. fake-device 로 하드웨어 없이 검증.
    let mic = { ok: false, detail: '__pqTab 훅 없음' };
    if (await page.evaluate(() => !!window.__pqTab)) {
      try {
        const gum = await page.evaluate(async () => {
          try {
            const s = await navigator.mediaDevices.getUserMedia({ audio: true });
            window.__micTrack = s.getAudioTracks()[0];
            return window.__micTrack ? window.__micTrack.readyState : 'no-track';
          } catch (e) { return 'gum-fail:' + e.name; }
        });
        if (gum === 'live') {
          // 다른 탭 새로 열어 활성 전환 → 원 탭 숨김
          await page.evaluate(() => window.__pqTab.newTab('/dashboard'));
          await new Promise((r) => setTimeout(r, 1500));
          const stillLive = await page.evaluate(() => window.__micTrack && window.__micTrack.readyState === 'live');
          await page.evaluate(() => { try { window.__micTrack && window.__micTrack.stop(); } catch { /* noop */ } });
          mic.ok = !!stillLive && pageerrors.length === 0;
          mic.detail = `전환후 track=${stillLive ? 'live' : 'ended'}`;
        } else { mic.detail = 'getUserMedia=' + gum; }
      } catch (e) { mic.detail = e.message; }
    }
    results.push({ name: 'tabs:마이크 track-alive(숨은탭 스트림 유지)', fail: mic.ok ? 0 : 1, fatal: 0, details: mic.ok ? [] : [mic.detail] });

    // 7) 탭바가 렌더하는 오버레이(통합검색)가 진짜 최상위인가 — stacking context 함정.
    //   탭바(Strip)는 position:fixed + z-index:95 라 **자기 안에 stacking context 를 만든다**.
    //   그 자식으로 모달을 렌더하면 모달의 z-index 1100 은 그 안에서만 유효 → 앱 사이드바(z100)·
    //   패널 접기 화살표(z900) 가 검색창 위로 올라온다(Irene 신고 2026-08-23).
    //   z-index 숫자만 보는 정적 검사로는 절대 안 잡힌다 — 실브라우저 elementFromPoint 로만 드러난다.
    let zt = { ok: false, detail: '__pqTab 훅 없음' };
    if (await page.evaluate(() => !!window.__pqTab)) {
      try {
        await page.evaluate(() => window.__pqTab.navigateActive('/mail'));
        // 접기 화살표(z900)가 뜰 때까지 대기 — 목록 렌더 후 등장한다(늦으면 그 케이스만 판정 제외)
        const hasHandle = () => page.evaluate(() => Array.from(document.querySelectorAll('button'))
          .some((b) => getComputedStyle(b).zIndex === '900'));
        for (let i = 0; i < 10 && !(await hasHandle()); i++) await new Promise((r) => setTimeout(r, 2000));
        await page.click('[data-testid="tabstrip-new"]');
        await new Promise((r) => setTimeout(r, 1200));
        const probe = await page.evaluate(() => {
          const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
          if (!dlg) return { open: false };
          const backdrop = dlg.parentElement;
          const inStack = (el) => { let n = el; while (n) { if (n === backdrop) return true; n = n.parentElement; } return false; };
          const covered = (el) => {
            if (!el) return null;                      // 없으면 판정 제외(있을 때만 요구)
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) return null;
            const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
            return hit ? inStack(hit) : false;
          };
          const handle = Array.from(document.querySelectorAll('button')).find((b) => {
            const cs = getComputedStyle(b); const r = b.getBoundingClientRect();
            return cs.position === 'fixed' && cs.zIndex === '900' && r.width > 0 && r.width <= 30 && r.height > 40;
          });
          return {
            open: true,
            handle: covered(handle),                                            // 패널 접기 화살표(z900)
            sidebar: covered(document.querySelector('a[href="/inbox"], a[href="/dashboard"]')), // 앱 사이드바(z100)
          };
        });
        await page.keyboard.press('Escape').catch(() => null);
        // null = 그 요소가 화면에 없었다(판정 제외). false 가 하나라도 있으면 검색창이 아래 깔린 것.
        const bad = ['handle', 'sidebar'].filter((k) => probe[k] === false);
        zt.ok = probe.open === true && bad.length === 0;
        zt.detail = probe.open ? `가려지지 않은 요소: ${bad.join(',') || '없음'} (handle=${probe.handle} sidebar=${probe.sidebar})` : '검색 모달이 열리지 않음';
      } catch (e) { zt.detail = e.message; }
    }
    results.push({ name: 'tabs:탭+ 통합검색이 최상위(stacking context 함정)', fail: zt.ok ? 0 : 1, fatal: 0, details: zt.ok ? [] : [zt.detail] });
  } finally {
    await browser.close();
  }
  return results;
}

module.exports = { name: 'tabs', run };
