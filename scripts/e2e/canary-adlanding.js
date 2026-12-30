// 광고 랜딩 — 버튼 두 개가 폰 첫 화면에 보이나 · 머묾/신청 사건 · gclid 값이 남지 않나 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md)
//   node scripts/e2e/run.js --suite adlanding · 시험 캠페인 zz_check_kw 를 대장에 넣고 지운다. 신청 폼은 제출하지 않는다(문의·메일 0).
const { launch, BASE } = require('./lib/browser');
const path = require('path');
const SHOT = process.env.CLAUDE_JOB_DIR ? `${process.env.CLAUDE_JOB_DIR}/tmp` : '/tmp';
const CAMP = 'zz_check_kw'; const GCLID = 'GCLIDSECRET123';

async function run() {
  const be = path.join(__dirname, '../../dev-backend');
  require(path.join(be, 'node_modules/dotenv')).config({ path: path.join(be, '.env'), quiet: true });
  const { sequelize } = require(path.join(be, 'config/database'));
  const q = async (s, r = []) => (await sequelize.query(s, { replacements: r }))[0];
  const out = []; const ok = (name, cond, got) => { out.push({ name, route: name, pass: cond ? 1 : 0, fail: cond ? 0 : 1, detail: cond ? '' : `— ${JSON.stringify(got).slice(0, 400)}` }); };
  const clean = async () => { for (const t of ['ad_campaigns', 'ad_keywords', 'landing_ad_events', 'landing_ad_visits', 'landing_ad_visitors']) await q(`DELETE FROM ${t} WHERE campaign = ?`, [CAMP]); };
  await clean();
  await q("INSERT INTO ad_campaigns (source,campaign,adgroup,creative,landing_path,created_at,updated_at) VALUES ('google',?,'a','a-1','/for/client-requests',NOW(),NOW())", [CAMP]);
  await q("INSERT INTO ad_keywords (source,campaign,adgroup,code,keyword,match_type,created_at,updated_at) VALUES ('google',?,'a','a01','시험','exact',NOW(),NOW())", [CAMP]);
  const { browser, page } = await launch({ args: ['--lang=ko-KR'] });
  await page.emulateTimezone('Asia/Seoul');
  try {
    const seen = () => page.evaluate(() => ['adlp-cta-top', 'adlp-start-top'].map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`); if (!el) return { id, top: null };
      const r = el.getBoundingClientRect();
      return { id, top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), hit: [0.03, 0.5, 0.97].every((f) => { const x = document.elementFromPoint(r.x + r.width * f, r.y + r.height / 2); return x === el || el.contains(x); }), over: document.documentElement.scrollWidth - window.innerWidth };
    }));
    for (const [w, h, lang] of [[360, 640, ''], [360, 640, '/en'], [820, 1180, ''], [1440, 900, '']]) {
      // 영어 주소는 영어 브라우저로 — 한국어 브라우저로 영어 화면을 재면 «한국어로 보기» 띠가 한 줄 더 얹힌다(광고로 오는 길이 아니다)
      await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'language', { configurable: true, get: () => l }); Object.defineProperty(navigator, 'languages', { configurable: true, get: () => [l] }); }, lang ? 'en-US' : 'ko-KR');
      for (const p of ['client-requests', 'quotes-invoices', 'project-management']) {
        await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
        await page.goto(`${BASE}${lang}/for/${p}/`, { waitUntil: 'networkidle2' });
        await page.waitForSelector('[data-testid="adlp-cta-top"]');
        const s = await seen();
        ok(`${lang ? '영어' : '한국어'} 방문자 ${w}×${h}${lang} ${p} — 상담·가입 둘 다 첫 화면에 보임 · 가로 넘침 0`, s.every((x) => x.hit && x.bottom <= h && x.h >= 40 && x.over <= 0), s);
        if (p === 'client-requests') await page.screenshot({ path: `${SHOT}/adlp-${w}${lang.replace('/', '-')}.png` });
      }
    }
    // 광고로 들어와 10초 → 신청 단추. 새 저장소(incognito)로 — 앞 방문의 첫 접점이 남지 않게
    const ctx = await browser.createBrowserContext(); const pg = await ctx.newPage(); await pg.setViewport({ width: 1280, height: 900 });
    await pg.setUserAgent((await browser.userAgent()).replace('HeadlessChrome', 'Chrome'));
    const sentBad = []; pg.on('request', (r) => { if (/collect|landing-visits|inquiries/.test(r.url()) && `${r.url()}${r.postData() || ''}`.includes(GCLID)) sentBad.push(r.url().slice(0, 90)); });
    await pg.goto(`${BASE}/for/client-requests/?utm_source=google&utm_medium=paid_search&utm_campaign=${CAMP}&utm_content=a__a-1&utm_term=a01&gclid=${GCLID}`, { waitUntil: 'networkidle2' });
    const rows = () => q('SELECT event, term, COUNT(*) n FROM landing_ad_events WHERE campaign = ? GROUP BY event, term ORDER BY event', [CAMP]);
    const a = await rows(); await new Promise((r) => { setTimeout(r, 12000); }); const b = await rows();
    ok('들어온 직후 visit 만 → 10초 뒤 머묾', a.map((x) => x.event).join() === 'visit' && b.map((x) => x.event).join() === 'visit,engaged', { a, b });
    await pg.click('[data-testid="adlp-cta-top"]'); await pg.waitForSelector('form'); await new Promise((r) => { setTimeout(r, 800); });
    const c = await rows();
    ok('신청 단추 → cta_diag 한 번 · 키워드 a01', c.map((x) => x.event).join() === 'visit,engaged,cta_diag' && c.every((x) => Number(x.n) === 1 && x.term === 'a01'), c);
    const st = await pg.evaluate(() => ({ url: window.location.href, h: document.querySelector('h1')?.textContent, store: JSON.stringify(localStorage) + JSON.stringify(sessionStorage), text: document.body.innerText }));
    ok('신청 화면 = 무료 시작 상담 30분(/start-call)', /\/start-call\//.test(st.url) && /가장 자주 놓치는 일/.test(st.h || '') && /무료 시작 상담 30분/.test(st.text) && /상담 신청하기|상담 시간 잡기/.test(st.text), { url: st.url, h: st.h });
    ok('gclid 값이 우리 저장소·측정 전송 어디에도 없다 · 키워드는 남아 있다', !st.store.replace(/"_gcl[^,]*,?/g, '').includes(GCLID) && !sentBad.length && st.store.includes('a01'), { sentBad });
    await pg.screenshot({ path: `${SHOT}/adlp-contact.png` });
    await ctx.close();
  } finally { await browser.close(); await clean(); }
  return out;
}
module.exports = { name: '광고 랜딩 — 상담·가입 버튼 첫 화면 · 머묾/신청 사건 · gclid 값 0', run };
