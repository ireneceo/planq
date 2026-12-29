// scripts/e2e/canary-client-company.js — 고객이 보는 «회사 소개»(/home) (D141 · docs/CLIENT_COMPANY_PAGE_DESIGN.md §8)
//
//   빈 회사 자동 소개(A2) · 업종 가림 + 대조군(A3) · 링크 공유 네 경우(A5·A6) · 공개 기준 불변(A7) · 권한(A8) · 회사색 대비(A10) · 3폭
// ★ 시험 워크스페이스(브랜드 파트너스 ws7)의 회사 칸을 잠깐 바꾸고 finally 맨 앞에서 되돌린다. 임시 고객은 지운다.
const { launch, login, sleep, BASE } = require('./lib/browser');
const API = process.env.E2E_API || 'http://localhost:3003';
const BIZ = 7;
const COLS = ['brand_tagline', 'brand_logo_url', 'brand_color', 'industry', 'public_category', 'public_region', 'phone', 'email', 'website', 'address',
  'representative', 'biz_type', 'biz_item', 'work_hours', 'permissions', 'public_page_status', 'guest_links_enabled'];
const VPS = [[375, 740, true], [768, 1024, false], [1440, 900, false]];

const { sequelize } = (() => {
  require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
  return require('/opt/planq/dev-backend/config/database');
})();
const sql = async (q, r) => (await sequelize.query(q, { replacements: r }))[0];
const val = (v) => (v && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v);
const setBiz = (o) => sql(`UPDATE businesses SET ${Object.keys(o).map((k) => `${k}=?`).join(',')} WHERE id=${BIZ}`, Object.values(o).map(val));

async function token(email, password) {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({})); return j.data && (j.data.token || j.data.accessToken);
}
const get = async (tok, path) => {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${tok}` } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
/** 그려졌고 가려지지 않았나 + 글자 */
const see = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return { ok: false, text: '' };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1));
  return { ok: r.width > 1 && r.height > 1 && !!hit && (el === hit || el.contains(hit)), text: el.innerText, w: Math.round(r.width) };
}, sel);

async function run() {
  const results = [];
  const push = (name, ok, msg = '') => results.push({ name, fail: ok ? 0 : 1, hasCanary: true, details: [String(msg)] });
  const cred = { email: `clientcompany-canary-${Date.now()}@example.com`, password: 'ClientHome2026!x' };
  const [before] = await sql(`SELECT ${COLS.join(',')} FROM businesses WHERE id=${BIZ}`);
  let uid = null; let cid = null; let made = null; let browser = null;
  const M = require('/opt/planq/dev-backend/models');
  const wp = require('/opt/planq/dev-backend/services/workspacePage');
  const gl = require('/opt/planq/dev-backend/services/guest_link');
  try {
    const [ps] = await sql('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
    const hash = await require('/opt/planq/dev-backend/node_modules/bcryptjs').hash(cred.password, 12);
    [uid] = await sequelize.query(`INSERT INTO users (email, password_hash, name, username, platform_role, email_verified_at, active_business_id,
      terms_accepted_at, terms_version, privacy_accepted_at, privacy_version, created_at, updated_at)
      VALUES (?, ?, 'ClientCompany Canary', ?, 'user', NOW(), ?, NOW(), ?, NOW(), ?, NOW(), NOW())`,
    { replacements: [cred.email, hash, `ccc${Date.now()}`, BIZ, ps?.t || '1.0', ps?.p || '1.0'] });
    [cid] = await sequelize.query(`INSERT INTO clients (business_id, user_id, display_name, invite_email, kind, status, created_at, updated_at)
      VALUES (?, ?, '회사소개검사 고객', ?, 'customer', 'active', NOW(), NOW())`, { replacements: [BIZ, uid, cred.email] });

    // 아무것도 안 넣은 회사 — 업종만
    const bare = { brand_tagline: null, brand_logo_url: null, brand_color: '#FFEB3B', industry: 'design', public_category: null, public_region: null, phone: null,
      email: null, website: null, address: null, representative: null, biz_type: null, biz_item: null, work_hours: null, public_page_status: 'off', guest_links_enabled: 1 };
    const permsWith = (ce) => ({ ...(before.permissions || {}), customer_entry: { intro: '', services: [], hidden: [], ...ce } });
    await setBiz({ ...bare, permissions: permsWith({}) });
    const tok = await token(cred.email, cred.password);
    const home = async () => get(tok, `/api/client-home/${BIZ}`);

    let h = await home();
    const e = h.body?.data?.entry;
    push('A2 서버: 빈 회사 — 소개글은 null(서버가 문장을 만들지 않는다) · 업종 코드', h.status === 200 && e?.intro === null && e?.sector?.code === 'design', JSON.stringify({ s: h.status, intro: e?.intro, sector: e?.sector }));
    push('A9 응답 키', Object.keys(h.body?.data || {}).sort().join(',') === 'client,conversation,entry,info_count,projects_count,share,workspace'
      && Object.keys(h.body?.data?.workspace || {}).sort().join(',') === 'color,logo_url,name', Object.keys(h.body?.data || {}).join(','));
    const biz = await M.Business.findByPk(BIZ);
    const crit = Object.fromEntries(wp.criteriaOf(biz).map((c) => [c.key, c.ok]));
    push('A7 공개 기준: 빈 회사의 소개·서비스 기준은 여전히 미달', crit.intro === false && crit.services === false, JSON.stringify(crit));

    // 링크 공유 — 없음 / 창구 / 끔 / 옛 난수 / 공개
    const before0 = await gl.findLiveSharedLink({ businessId: BIZ, scope: 'workspace' });
    if (before0) push('픽스처: ws7 에 창구 링크가 없어야 «없음» 을 잰다', false, `link=${before0.id}`);
    else {
      push('A6 링크 없음 → share null', h.body?.data?.share === null, JSON.stringify(h.body?.data?.share));
      const issued = await gl.issueOrReuseSharedLink({ businessId: BIZ, scope: 'workspace', createdBy: biz.owner_id });
      made = issued.link;
      h = await home();
      push('A6 창구 링크 → kind entry · 설정 화면의 주소와 같다', h.body?.data?.share?.kind === 'entry' && h.body.data.share.url === issued.url, JSON.stringify({ kind: h.body?.data?.share?.kind, same: h.body?.data?.share?.url === issued.url }));
      const [{ token_hash: realHash }] = await sql('SELECT token_hash FROM guest_links WHERE id=?', [made.id]);
      await sql('UPDATE guest_links SET token_hash=? WHERE id=?', [require('crypto').randomBytes(32).toString('hex'), made.id]);
      h = await home();
      push('A6 주소를 되살릴 수 없는 옛 링크 → null', h.body?.data?.share === null, JSON.stringify(h.body?.data?.share));
      await sql('UPDATE guest_links SET token_hash=? WHERE id=?', [realHash, made.id]);
      // 플랫폼 스위치 — 공용 값을 실제로 끄지 않고 이 프로세스 안에서만 «꺼짐» 으로 읽힌다(대조: 켜짐이면 주소가 나온다)
      const bizNow = await M.Business.findByPk(BIZ); const real = M.PlatformSetting.findOne;
      const onUrl = (await wp.shareTargetOf(bizNow))?.url;
      M.PlatformSetting.findOne = async () => ({ guest_links_enabled: false });
      const offShare = await wp.shareTargetOf(bizNow).finally(() => { M.PlatformSetting.findOne = real; });
      push('A6 플랫폼이 게스트 링크를 끄면 → null', !!onUrl && offShare === null, `on=${!!onUrl} off=${JSON.stringify(offShare)}`);
      await setBiz({ guest_links_enabled: 0 });
      h = await home();
      push('A6 게스트 링크를 끈 회사 → null', h.body?.data?.share === null, JSON.stringify(h.body?.data?.share));
      await setBiz({ guest_links_enabled: 1, public_page_status: 'public' });
      const listed = await wp.isPubliclyListed(await M.Business.findByPk(BIZ));
      h = await home();
      push(`A5 공개 주소가 열린 회사(자격 ${listed}) → kind public`, listed ? (h.body?.data?.share?.kind === 'public' && /\/w\/[a-z0-9-]+$/.test(h.body.data.share.url)) : h.body?.data?.share?.kind === 'entry',
        JSON.stringify(listed ? h.body?.data?.share : h.body?.data?.share?.kind));
      if (!listed) push('A5 픽스처: ws7 이 공개 자격이 있어야 잰다', false, 'not eligible');
      await setBiz({ public_page_status: 'off' });
    }

    // 권한
    const owner = await token('owner@test.planq.kr', 'Test1234!');
    const member = await get(owner, `/api/client-home/${BIZ}`);
    const other = await get(tok, '/api/client-home/6');
    const anon = await fetch(`${API}/api/client-home/${BIZ}`);
    push('A8 대표 403 · 다른 회사 403 · 로그인 없음 401', member.status === 403 && other.status === 403 && anon.status === 401, `${member.status}/${other.status}/${anon.status}`);

    // 화면 3폭
    ({ browser } = await launch());
    for (const [w, hgt, mobile] of VPS) {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      try {
        await page.setViewport({ width: w, height: hgt, isMobile: mobile, hasTouch: mobile });
        await login(page, cred);
        await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="client-home-hero"]', { timeout: 20000 }).catch(() => null);
        await sleep(1200);
        const auto = await see(page, '[data-testid="entry-sec-intro-auto"]');
        push(`A2 @${w}: 자동 소개 문장(업종 + 할 수 있는 일)이 보인다`, auto.ok && /디자인·브랜딩 스튜디오 분야의 회사입니다/.test(auto.text) && /청구서를 확인할 수 있습니다/.test(auto.text), auto.text.replace(/\n/g, ' '));
        const chips = await see(page, '[data-testid="workspace-hero-chips"]');
        const ini = await page.$eval('[data-testid="workspace-hero-initial"]', (el) => { const c = getComputedStyle(el); return `${c.backgroundColor}/${c.color}`; }).catch(() => '');
        const ask = await page.$eval('[data-testid="home-ask"]', (el) => getComputedStyle(el).backgroundColor).catch(() => '');
        push(`A10 @${w}: 밝은 회사색 → 첫 글자 진한 글씨 · 문의하기 버튼은 회사색이 아니다`, chips.ok && ini === 'rgb(255, 235, 59)/rgb(15, 23, 42)' && ask === 'rgb(20, 184, 166)', `${ini} ask=${ask}`);
        const one = await page.$$eval('[data-testid="home-ask"], [data-testid="entry-go-chat"]', (x) => x.length);
        const inTabs = await page.$$eval('[role="tablist"] [data-testid^="home-go-"]', (x) => x.length);
        const order = await page.evaluate(() => ['client-home-hero', 'home-go-projects', 'home-tab-info', 'home-body-info'].map((k) => document.querySelector(`[data-testid="${k}"]`)?.getBoundingClientRect().top ?? -1));
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        push(`A1 @${w}: 문의하기 1개 · 탭 줄에 프로젝트/청구 없음 · 순서 · 가로 넘침 0`, one === 1 && inTabs === 0 && order.every((v, i) => i === 0 || v > order[i - 1]) && over <= 0, JSON.stringify({ one, inTabs, order: order.map(Math.round), over }));
        // 링크 공유 — 지금은 창구 링크가 있다
        const sh = await see(page, '[data-testid="home-share"]');
        await page.click('[data-testid="home-share"]').catch(() => null);
        await page.waitForSelector('[data-testid="wspage-link-url"]', { timeout: 6000 }).catch(() => null);
        await sleep(400);
        const url = await see(page, '[data-testid="wspage-link-url"]');
        push(`A6 @${w}: [링크 공유] → 창에 주소가 보인다`, sh.ok && url.ok && /\/g\//.test(url.text), `btn=${sh.w} ${url.ok}`);
        if (w === 1440) {
          const opened = await fetch(url.text.trim().replace(/^https?:\/\/[^/]+\/g\//, `${API}/api/guest/`)).then((r) => r.json()).catch(() => null);
          push('A6 공유 주소로 열면 소개만 — 대화·프로젝트 없음', opened?.success && !opened.data.conversation && !opened.data.project && opened.data.scope === 'workspace', JSON.stringify({ c: opened?.data?.conversation, p: opened?.data?.project, s: opened?.data?.scope }));
          // 로그인한 고객이 공개 주소를 열어도 그 회사 페이지가 나온다 — 앱 셸이 가로채면 빈 화면(2026-12-29 실제로 그랬다)
          await setBiz({ public_page_status: 'public' });
          const pubUrl = (await home()).body?.data?.share?.url;
          await page.goto(`${BASE}${new URL(pubUrl).pathname}`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-testid="wspage-public-head"]', { timeout: 15000 }).catch(() => null);
          const ph = await see(page, '[data-testid="wspage-public-head"]');
          push('로그인한 고객이 공유 주소(/w/)를 열면 회사 페이지가 보인다 · 앱 메뉴 없음', ph.ok && !(await page.$('[data-testid="nav-home"]')), ph.text.slice(0, 60));
          await setBiz({ public_page_status: 'off' });
          // 업종을 가리면 칩·문장·응답에서 빠진다(위가 대조군)
          await setBiz({ permissions: permsWith({ hidden: ['industry'] }) });
          const hid = await home();
          await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-testid="entry-sec-intro-auto"]', { timeout: 15000 }).catch(() => null);
          const t2 = await page.$eval('[data-testid="client-home"]', (x) => x.innerText).catch(() => '');
          push('A3 업종 가림 → 응답 null · 칩·문장에 없음', hid.body?.data?.entry?.sector === null && t2.length > 0 && !/디자인·브랜딩/.test(t2) && !(await page.$('[data-testid="workspace-hero-chips"]')), JSON.stringify(hid.body?.data?.entry?.sector));
          // 영어 — 언어는 계정 값이 정한다
          await sql("UPDATE users SET language='en' WHERE id=?", [uid]);
          await setBiz({ permissions: permsWith({}) });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => /contact/.test(document.querySelector('[data-testid="entry-sec-intro-auto"]')?.innerText || ''), { timeout: 15000 }).catch(() => null);
          const en = await page.evaluate(() => `${document.querySelector('[data-testid="nav-home"]')?.innerText} | ${document.querySelector('[data-testid="client-home"]')?.innerText}`);
          push('영어: 메뉴 «Company» · 본문에 한글·번역 키 없음', /^Company/.test(en) && /Industry: [A-Z]/.test(en) && !/[가-힣]/.test(en.replace(/브랜드 파트너스/g, '').replace(/브(?=\s)/, '')) && !/\b(home|entry|auto|wspage)\.[a-z]/.test(en), en.replace(/\s+/g, ' ').slice(0, 260));
          await sql("UPDATE users SET language='ko' WHERE id=?", [uid]);
          await setBiz({ guest_links_enabled: 0 });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-testid="home-ask"]', { timeout: 15000 }).catch(() => null);
          push('A6 주소가 없으면 [링크 공유] 버튼이 없다', !!(await page.$('[data-testid="home-ask"]')) && !(await page.$('[data-testid="home-share"]')));
          await setBiz({ guest_links_enabled: 1, permissions: permsWith({}) });
        }
      } catch (err) { push(`@${w} 하니스`, false, err.message); } finally { await ctx.close().catch(() => null); }
    }
  } catch (err) { push('하니스', false, err.stack); } finally {
    // 되돌리기가 먼저 — 시험 회사가 바뀐 채 남으면 다음 검사가 다른 회사를 잰다
    try { await setBiz(before); } catch (err) { push('cleanup: 회사 칸', false, err.message); }
    try {
      if (made) { await sql('DELETE FROM guest_links WHERE id=?', [made.id]); await sql('DELETE FROM users WHERE id=?', [made.guest_user_id]).catch(() => null); }
      if (cid) await sql('DELETE FROM clients WHERE id=?', [cid]);
      if (uid) { await sql('DELETE FROM refresh_tokens WHERE user_id=?', [uid]).catch(() => null); await sql('UPDATE users SET status="deleted", email=CONCAT("gone-",id,"@example.com") WHERE id=?', [uid]).catch(() => null); await sql('DELETE FROM users WHERE id=?', [uid]).catch(() => null); }
      const [left] = await sql('SELECT COUNT(*) n FROM users WHERE email=?', [cred.email]);
      const [now] = await sql(`SELECT ${COLS.join(',')} FROM businesses WHERE id=${BIZ}`);
      push('cleanup: 임시 고객 0 · 회사 칸 원래대로', Number(left.n) === 0 && JSON.stringify(now) === JSON.stringify(before), `left=${left.n}`);
    } catch (err) { push('cleanup', false, err.message); }
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}
module.exports = { run };
