// canary-openaipixel — OpenAI(ChatGPT 광고) 측정 픽셀이 «정해진 곳에서만» 실리고, 보내는 것이 정해진 것뿐인가 (2026-12-20)
//
//   판정 원천 dev-frontend/src/services/marketingTags.ts(OpenAI 절) · 켜짐 판정 dev-backend/services/openaiPixel.js.
//   설계 docs/marketing/AD_MEASUREMENT_DESIGN.md §4-2(Fable 조건) + 2026-12-20 결정(입력 화면 제외 — 자동 고급 매칭 방어).
//   재는 것:
//     ① 광고 랜딩 3개 + 홈 — SDK 요소 · SDK 요청 · 이벤트 요청(bzr.openai.com) · 이벤트 요청에 주소 쿼리(utm·비밀값)가 실리지 않음
//     ② 입력 화면(가입·문의·진단) — SDK 0 · 요청 0
//     ③ 실린 채 화면 안 이동으로 가입 화면에 가면 문서를 새로 읽어 SDK 가 없어짐
//     ④ 한국 아닌 방문자(동의 전) — 0
//     ⑤ 광고 동의 끄기 — __oppref·__obref 쿠키 지워짐 + 문서 새로 읽음 + 그 뒤 0
//     ⑥ 공지 7일 전(켜짐 대기) — 서버가 ID 를 안 줘서 0 (★ 대조군: 같은 페이지가 ① 에서는 실린다)
//   전제: dev DB platform_settings.openai_pixel_id 가 있다. notice_at 은 검사가 «7일 전» 으로 맞추고 끝나면 되돌린다.
//   ★ dev nginx CSP 는 bzrcdn 을 sudo 적용 전까지 막는다 — setBypassCSP 로 «우리 코드가 싣고 보내는가» 를 잰다.
//     CSP 를 지킨 채(⑦)는 요소가 생기는지만 보고, 실제 로딩 여부는 상태로만 적는다(nginx 적용 뒤엔 ⑦ 이 loaded 가 된다).
//     ⑧ 실제 OpenAI 설정 파일 — 자동 고급 매칭이 켜져 있으면 안 싣는다(나머지 판정은 «꺼짐» 으로 답해 흉내낸다).
//   OPX_CONTROL=1 — 양성 대조군: 입력 화면 제외 판정을 끈 빌드는 없으므로, ② 를 홈('/')으로 바꿔 «0 이어야 할 곳이 실림» 으로 FAIL 하는지 본다.
require('./lib/mem-slot');
const path = require('path');
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BE = path.join(__dirname, '../../dev-backend');

async function db() {
  require(path.join(BE, 'node_modules/dotenv')).config({ path: path.join(BE, '.env') });
  if (process.env.NODE_ENV === 'production') throw new Error('운영에서 돌리지 않는다');
  return require(path.join(BE, 'config/database')).sequelize;
}

// matching: 'off' = OpenAI 픽셀 설정 파일을 «자동 고급 매칭 꺼짐» 으로 답한다(Ads Manager 에서 끈 상태 흉내) · 'real' = 실제 파일 그대로
async function open({ lang = 'ko-KR', tz = 'Asia/Seoul', bypass = true, matching = 'off' } = {}) {
  const { browser } = await b.launch();
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.setViewport({ width: 1280, height: 900 });
  await page.emulateTimezone(tz);
  await page.evaluateOnNewDocument(`(() => { try {
    Object.defineProperty(navigator, 'language', { get: () => '${lang}' });
    Object.defineProperty(navigator, 'languages', { get: () => ['${lang}'] });
    window.addEventListener('securitypolicyviolation', (e) => { if (/openai/.test(e.blockedURI)) window.__pqCspBlocked = (window.__pqCspBlocked || 0) + 1; });
  } catch (e) {} })();`);
  if (bypass) await page.setBypassCSP(true);
  page.__sdk = []; page.__ev = []; page.__cfg = 0;
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (/bzrcdn\.openai\.com\/pixel-config\//.test(u)) {
      page.__cfg += 1;
      if (matching === 'hang') return undefined;   // 답하지 않는다 — OpenAI 응답이 멈춘 경우
      if (matching === 'off') return r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"automatic_advanced_matching_enabled":false}' });
      return r.continue();
    }
    if (/bzrcdn\.openai\.com\/sdk\//.test(u)) page.__sdk.push(u);
    else if (/bzr\.openai\.com/.test(u)) page.__ev.push({ url: u, body: r.postData() || '' });
    return r.continue();
  });
  return { page, close: async () => { await ctx.close().catch(() => {}); await browser.close().catch(() => {}); } };
}
async function go(page, p, wait = 4000) { await page.goto(`${b.BASE}${p}`, { waitUntil: 'domcontentloaded' }); await sleep(wait); }
const el = (page) => page.evaluate(() => ({ script: !!document.querySelector('script[data-pq-marketing="openai"]'), csp: window.__pqCspBlocked || 0, path: location.pathname }));
const CONSENT_KEY = 'planq:consent';
const reset = (page) => { page.__sdk = []; page.__ev = []; };
// 고정 대기 대신 «될 때까지» — 부하 6~7 에서 4초 고정 대기가 흔들렸다(Fable 비차단 지적). 안 되면 limit 뒤 그대로 판정.
async function until(fn, limit = 20000) { const t0 = Date.now(); while (Date.now() - t0 < limit) { try { if (await fn()) return true; } catch { /* 문서가 바뀌는 중 */ } await sleep(300); } return false; }
// 앞 문서가 닫히며 늦게 보낸 묶음이 새 문서 집계에 섞인다(실측) — 그 문서 주소(source_url)의 것만 센다.
const evFor = (page, p) => page.__ev.filter((e) => e.body.includes(`"source_url":"${b.BASE}${p}"`));
const hasPV = (page, p) => evFor(page, p).some((e) => /"page_viewed"/.test(e.body));

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '').slice(0, 600)] });
  const seq = await db();
  const [[row]] = await seq.query('SELECT openai_pixel_id, openai_pixel_notice_at FROM platform_settings LIMIT 1');
  const saved = row ? row.openai_pixel_notice_at : null;
  if (!row || !row.openai_pixel_id) { push('전제', false, 'dev openai_pixel_id 없음 — node scripts/migrate-openai-pixel.js'); return results; }
  const CONTROL = process.env.OPX_CONTROL === '1';
  const setNotice = (sql) => seq.query(`UPDATE platform_settings SET openai_pixel_notice_at = ${sql}`);
  try {
    // ⑥ 켜짐 대기(공지 방금) — 서버가 ID 를 주지 않는다
    await setNotice('NOW()');
    {
      const info = await (await fetch(`${b.BASE}/api/platform/info`)).json();
      const o = await open();
      try {
        await go(o.page, '/for/client-requests');
        const s = await el(o.page);
        push('⑥ 공지 7일 전 — 안 실림', info.data.openai_pixel_id == null && !s.script && o.page.__sdk.length === 0,
          `info.id=${info.data.openai_pixel_id} effective=${info.data.openai_pixel_effective} script=${s.script} sdk=${o.page.__sdk.length}`);
      } finally { await o.close(); }
    }
    // 켜짐 — 공지가 8일 전
    await setNotice('NOW() - INTERVAL 8 DAY');
    const info = await (await fetch(`${b.BASE}/api/platform/info`)).json();
    push('전제 — 켜짐', info.data.openai_pixel_id === row.openai_pixel_id, `info.id=${info.data.openai_pixel_id}`);

    // ① 광고 랜딩 3개 + 홈
    const o = await open();
    try {
      for (const p of ['/for/client-requests', '/for/project-management', '/for/quotes-invoices', '/']) {
        reset(o.page);
        // SDK 는 이벤트를 묶어 늦게 보낸다(홈 실측 ~9초) — 넉넉히 기다린다.
        await go(o.page, `${p}?utm_source=chatgpt&utm_medium=paid_chat&utm_campaign=planq_campaign&utm_content=a__a-1&secretq=PQSECRET123&oppref=PQCLICK`, 0);
        await until(() => hasPV(o.page, p), 25000);
        const s = await el(o.page);
        // 경로는 SDK 가 source_url 로 보낸다(공개 페이지 경로 — 개인정보 아님, 2026-12-20 실측). 쿼리 값만 새면 안 된다(oppref 는 광고 클릭 표식이라 정상).
        const leak = o.page.__ev.filter((e) => /PQSECRET123|utm_|planq_campaign|a__a-1|paid_chat/.test(e.url + e.body));
        const pv = hasPV(o.page, p);
        push(`① ${p} — 실림·페이지 조회 보냄·쿼리 안 실림`, s.script && o.page.__sdk.length > 0 && pv && leak.length === 0,
          `script=${s.script} sdk=${o.page.__sdk.length} events=${o.page.__ev.length} page_viewed=${pv} leak=${leak.length} sample=${(o.page.__ev[0] && (o.page.__ev[0].url.slice(0, 120) + ' ' + o.page.__ev[0].body.slice(0, 300))) || ''}`);
      }
      // ③ 실린 채 화면 안 이동 → 가입 화면: 문서를 새로 읽어 SDK 없음
      await go(o.page, '/for/client-requests', 0);
      await until(() => o.page.evaluate(() => !!document.querySelector('script[data-pq-marketing="openai"]')));
      await until(() => o.page.evaluate(() => [...document.querySelectorAll('a[href]')].some((x) => /^\/register/.test(x.getAttribute('href') || ''))), 15000);
      await o.page.evaluate(() => { window.__pqMark = 1; });
      reset(o.page);
      const clicked = await o.page.evaluate(() => { const a = [...document.querySelectorAll('a[href]')].find((x) => /^\/register/.test(x.getAttribute('href') || '')); if (a) { a.click(); return a.getAttribute('href'); } return null; });
      await sleep(5000);
      const after = await el(o.page);
      const mark = await o.page.evaluate(() => window.__pqMark || 0);
      const regEv = o.page.__ev.filter((e) => /\/register/.test(e.body)).length;   // 앞 랜딩이 닫히며 보낸 것은 랜딩 주소라 세지 않는다
      push('③ 랜딩 → 가입(화면 안 이동) — 새로 읽어 SDK 없음 · 가입 주소로 보낸 것 0', !!clicked && after.path.startsWith('/register') && !after.script && mark === 0 && regEv === 0,
        `link=${clicked} path=${after.path} script=${after.script} mark=${mark} register_events=${regEv} (all=${o.page.__ev.length})`);
    } finally { await o.close(); }

    // ② 입력 화면 — 새 문서로 바로
    for (const p of CONTROL ? ['/'] : ['/register', '/contact', '/service/diagnosis']) {
      const o2 = await open();
      try {
        await go(o2.page, p);
        const s = await el(o2.page);
        push(`② ${p} — 안 실림`, !s.script && o2.page.__sdk.length === 0 && o2.page.__ev.length === 0, `script=${s.script} sdk=${o2.page.__sdk.length} events=${o2.page.__ev.length}`);
      } finally { await o2.close(); }
    }

    // ④ 한국 아닌 방문자 — 동의 전 0
    {
      const o3 = await open({ lang: 'en-US', tz: 'America/New_York' });
      try {
        await go(o3.page, '/en/for/client-requests');
        const s = await el(o3.page);
        push('④ 한국 아닌 방문자(동의 전) — 안 실림', !s.script && o3.page.__sdk.length === 0, `path=${s.path} script=${s.script} sdk=${o3.page.__sdk.length}`);
      } finally { await o3.close(); }
    }

    // ⑤ 광고 동의 끄기 — 쿠키 지움 + 새로 읽음 + 그 뒤 0
    {
      const o4 = await open();
      try {
        await go(o4.page, '/for/quotes-invoices', 0);
        await until(() => o4.page.evaluate(() => !!document.querySelector('script[data-pq-marketing="openai"]')));
        const before = await el(o4.page);
        await o4.page.evaluate(() => {
          document.cookie = '__oppref=test1; path=/; max-age=600';
          document.cookie = '__obref=test2; path=/; max-age=600';
          window.__pqMark = 1;
        });
        const findBtn = () => o4.page.evaluate(() => !![...document.querySelectorAll('button,a')].find((n) => /쿠키 설정|Cookie settings/.test(n.textContent || '')));
        await until(findBtn, 15000);
        await o4.page.evaluate(() => { const x = [...document.querySelectorAll('button,a')].find((n) => /쿠키 설정|Cookie settings/.test(n.textContent || '')); if (x) x.click(); });
        await until(() => o4.page.evaluate(() => document.querySelectorAll('[aria-modal="true"] [role="switch"]').length > 0), 10000);
        // 열린 설정 창의 두 번째 스위치 = 광고(ads). 켜져 있으면 끈다.
        const toggled = await o4.page.evaluate(() => {
          const sw = [...document.querySelectorAll('[aria-modal="true"] [role="switch"]')];
          const ads = sw[sw.length - 1];
          if (!ads) return 'no-switch';
          if (ads.getAttribute('aria-checked') === 'true') ads.click();
          return ads.getAttribute('aria-label');
        });
        await sleep(300);
        reset(o4.page);
        const tOff = Date.now();
        await o4.page.click('[data-testid="consent-save"]').catch(() => {});
        await sleep(5000);
        const s = await el(o4.page);
        const mark = await o4.page.evaluate(() => window.__pqMark || 0);
        const cookies = (await o4.page.cookies()).filter((c) => c.name === '__oppref' || c.name === '__obref').map((c) => c.name);
        // 끄는 순간 SDK 가 «동의 철회» 진단 한 건(consent:false · 식별자·주소 없음)을 보낸다(2026-12-20 실측) — 그것은 허용.
        //   식별자(obref·oppref)·주소(source_url)·페이지뷰가 실린 것이 0 이어야 한다.
        // 끄기 전에 찍혀 묶음에 남아 있던 것(앞 문서가 닫히며 보냄)은 동의 상태에서 기록된 것 — 끈 뒤에 찍힌 것만 센다.
        const stamped = (e) => { try { return JSON.parse(e.body).events.map((x) => x.timestamp_ms); } catch { return []; } };
        const leaked = o4.page.__ev.filter((e) => /"obref"|"oppref"|"source_url"|"page_viewed"/.test(e.body) && stamped(e).some((t) => t >= tOff));
        const before0 = o4.page.__ev.filter((e) => stamped(e).every((t) => t < tOff)).length;
        const onlyConsent = o4.page.__ev.filter((e) => stamped(e).some((t) => t >= tOff)).every((e) => /"consent":false/.test(e.body));
        push('⑤ 광고 동의 끄기 — 쿠키 지움·새로 읽음·그 뒤 식별자 실린 전송 0', before.script && mark === 0 && !s.script && cookies.length === 0 && leaked.length === 0 && onlyConsent,
          `before=${before.script} switch=${toggled} reloaded=${mark === 0} script=${s.script} cookies=${cookies.join(',') || '0'} events=${o4.page.__ev.length} queued_before_off=${before0} after_off_with_id=${leaked.length} after_off_consent_false_only=${onlyConsent} ${o4.page.__ev.map((e) => stamped(e).map((t) => t - tOff).join('/') + ':' + e.body.slice(0, 160)).join(' || ')}`);
        // ⑤b 다시 켬 — 예전에 끈 거부 표시(__oaiq_consent=false)가 남아 있어도 켠 뒤 페이지뷰가 나간다(Fable 2차 비차단 1)
        await o4.page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, analytics: true, ads: true, at: Date.now() })), CONSENT_KEY);
        await o4.page.setCookie({ name: '__oaiq_consent', value: 'false', domain: '.planq.kr', path: '/' });
        reset(o4.page);
        await go(o4.page, '/for/client-requests', 0);
        const back = await until(() => hasPV(o4.page, '/for/client-requests'), 25000);
        push('⑤b 다시 켬(옛 거부 표시 남음) — 페이지뷰 다시 나감', back, `page_viewed=${back} events=${o4.page.__ev.length}`);
      } finally { await o4.close(); }
    }

    // ⑨ GTM ID 비움 + OpenAI 만 켬 → 화면 안 이동으로 앱(/login)에 가면 문서를 새로 읽어 스크립트 0 (설계 §9 · «한 깃발»)
    {
      const [[g]] = await seq.query('SELECT gtm_container_id FROM platform_settings LIMIT 1');
      await seq.query("UPDATE platform_settings SET gtm_container_id = ''");
      const o7 = await open();
      try {
        await go(o7.page, '/for/project-management', 0);
        const loaded = await until(() => o7.page.evaluate(() => !!document.querySelector('script[data-pq-marketing="openai"]')));
        const gtm0 = await o7.page.evaluate(() => !!document.querySelector('script[data-pq-marketing="1"]'));
        await o7.page.evaluate(() => { window.__pqMark = 1; });
        // 광고 랜딩에는 /login 링크가 없다 — 라우터가 듣는 popstate 로 화면 안 이동을 만든다
        const link = await o7.page.evaluate(() => { history.pushState({}, '', '/login'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); return '/login(pushState)'; });
        await until(() => o7.page.evaluate(() => location.pathname.startsWith('/login')), 10000);
        await sleep(2500);
        const after = await el(o7.page);
        const mark = await o7.page.evaluate(() => window.__pqMark || 0);
        push('⑨ GTM 없이 OpenAI 만 — 앱(/login)으로 화면 안 이동 → 새로 읽어 0', loaded && !gtm0 && !!link && after.path.startsWith('/login') && !after.script && mark === 0,
          `loaded=${loaded} gtm=${gtm0} link=${link} path=${after.path} script=${after.script} reloaded=${mark === 0}`);
      } finally {
        await o7.close();
        await seq.query('UPDATE platform_settings SET gtm_container_id = ?', { replacements: [g.gtm_container_id] });
      }
    }

    // ⑩ OpenAI 설정 파일이 답하지 않아도 GA4 페이지뷰는 나간다(측정끼리 기다리지 않는다 · Fable 1차 FAIL 2) · OpenAI 는 안 실림
    {
      const o8 = await open({ matching: 'hang' });
      try {
        await go(o8.page, '/pricing', 0);
        const pv = await until(() => o8.page.evaluate(() => Array.isArray(window.dataLayer) && window.dataLayer.some((x) => x && x.event === 'pq_page_view')), 15000);
        await sleep(4000);   // 3초 제한이 지나도록
        const s = await el(o8.page);
        push('⑩ OpenAI 설정 응답 멈춤 — GA4 페이지뷰는 나감 · OpenAI 안 실림', pv && o8.page.__cfg > 0 && !s.script,
          `ga4_page_view=${pv} cfg_req=${o8.page.__cfg} openai_script=${s.script}`);
      } finally { await o8.close(); }
    }

    // ⑪ 관리자가 ID 를 비워 끈 픽셀을 다음 배포(마이그레이션 재실행)가 다시 켜지 않는다 (Fable 2차 FAIL B-1)
    {
      const [[r0]] = await seq.query('SELECT openai_pixel_id FROM platform_settings LIMIT 1');
      try {
        await seq.query('UPDATE platform_settings SET openai_pixel_id = NULL');
        const out = require('child_process').execFileSync('node', ['scripts/migrate-openai-pixel.js'], { cwd: path.join(__dirname, '../../dev-backend'), encoding: 'utf8', timeout: 60000 });
        const [[r1]] = await seq.query('SELECT openai_pixel_id FROM platform_settings LIMIT 1');
        push('⑪ ID 비움 → 마이그레이션 다시 돌아도 비어 있음', r1.openai_pixel_id === null, `after=${r1.openai_pixel_id} · ${out.trim().split('\n').pop()}`);
      } finally { await seq.query('UPDATE platform_settings SET openai_pixel_id = ?', { replacements: [r0.openai_pixel_id] }); }
    }

    // ⑧ 실제 설정 파일 그대로 — 자동 고급 매칭이 켜져 있으면(또는 못 읽으면) 안 싣는다. 꺼져 있으면 실림이 정답.
    {
      const real = await fetch('https://bzrcdn.openai.com/pixel-config/v1/' + row.openai_pixel_id + '.json').then((r) => r.json()).catch(() => null);
      const off = !!real && real.automatic_advanced_matching_enabled === false;
      const o6 = await open({ matching: 'real' });
      try {
        await go(o6.page, '/for/client-requests', 0);
        await until(() => o6.page.__cfg > 0);
        await sleep(3000);   // 설정 파일 답 뒤 싣는 데 걸리는 시간
        const s = await el(o6.page);
        push('⑧ 실제 설정 — 자동 고급 매칭이 꺼졌을 때만 실림', o6.page.__cfg > 0 && s.script === off && (off || o6.page.__sdk.length === 0),
          `config=${JSON.stringify(real)} cfg_req=${o6.page.__cfg} script=${s.script} sdk=${o6.page.__sdk.length} (꺼짐이면 실림·켜짐/못 읽음이면 0)`);
      } finally { await o6.close(); }
    }

    // ⑦ CSP 를 지킨 채 — 요소는 생기고, 실제 로딩은 nginx CSP 에 달림(상태만 적는다 · 판정 아님)
    {
      const o5 = await open({ bypass: false });
      try {
        await go(o5.page, '/for/client-requests', 0);
        await until(() => o5.page.evaluate(() => !!document.querySelector('script[data-pq-marketing="openai"]')));
        await sleep(1500);
        const s = await el(o5.page);
        const loaded = await o5.page.evaluate(() => typeof window.oaiq === 'function' && !Array.isArray(window.oaiq.q));
        push('⑦ CSP 그대로 — 요소 생김(실제 로딩은 상태)', s.script, `script=${s.script} csp_blocked=${s.csp} sdk_ran=${loaded} ${s.csp ? '— dev nginx CSP 에 bzrcdn 없음(sudo apply 필요)' : '— CSP 통과'}`);
      } finally { await o5.close(); }
    }
  } finally {
    await seq.query('UPDATE platform_settings SET openai_pixel_notice_at = ?', { replacements: [saved] }).catch(() => {});
  }
  return results;
}

module.exports = { name: 'OpenAI 광고 측정 픽셀 — 싣는 곳·보내는 것·입력 화면 제외·동의 끄기·공지 7일', run };
