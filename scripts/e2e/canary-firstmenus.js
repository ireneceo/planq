// canary-firstmenus — 쓸 기능 고르기 /first/menus (docs/FIRST_DAY_DESIGN.md §6-2 · 2026-12-31)
//   ① 화면에서 워크스페이스를 만들면 고르기 → [이대로 시작] → /first → «나중에» → 대시보드 → 말풍선 1회 → «다시 켜기» → 두 칸 편집 → 되돌리기 (폰·태블릿 영어·데스크탑)
//   ② 저장 값 = 보이는 메뉴 − 켠 것(하는 일마다 다른 조합) · 고객 요청·할 일은 끌 수 없다 · 줄의 N = 칸마다 «더보기 (n)» 의 합
//   ③ 전부 켜기 두 단추 = 기본 메뉴(null) · 저장이 안 될 때: 시작은 머물고 건너뛰기는 나간다
//   ④ 서버: 화면이 pick 을 보내도 안 남는다 · tip 은 남는다  ⑤ 대조군: 이미 쓰던 곳·이미 줄인 메뉴로 시작한 대표·직원에게는 고르기 0
//   만든 계정은 끝까지 지운다. 외부 발송·AI 호출 없음. 대조군 FM_CONTROL=1 — 만들자마자 pick 을 지운다 → ① 이 빨강이어야 한다.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { starterNavPrefs } = require('/opt/planq/dev-backend/services/navPrefs');
const { purgeFixture } = require('./lib/purge-fixture');

const PASSWORD = 'FirstDay2026!';
const API = 'http://127.0.0.1:3003';
const CONTROL = process.env.FM_CONTROL === '1';
const SHOT = process.env.FD_SHOT || null;
// hide = 이 조합에서 가려져야 하는 것 — 화면 표(config/firstMenuPick)와 따로 손으로 적은 기대값이다
const REST = ['attendance', 'info', 'mail', 'note', 'personal-vault'];
const VPS = [
  { key: '폰 360', lang: 'ko', works: ['a'], hide: [...REST, 'bill', 'calendar', 'docs', 'received-signatures'], vp: { width: 360, height: 740, isMobile: true, hasTouch: true } },
  { key: '태블릿 820(영어)', lang: 'en', works: ['a', 'c'], hide: [...REST, 'calendar'], vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', lang: 'ko', works: ['b'], hide: [...REST, 'bill', 'docs', 'received-signatures', 'sale'], vp: { width: 1440, height: 900 } },
];
const T = (id) => `[data-testid="${id}"]`;
const wait = (page, sel, ms = 20000) => page.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
const click = (page, sel) => page.$eval(sel, (e) => e.click());
const pathOf = (page) => page.evaluate(() => location.pathname).catch(() => '?');
const waitPath = (page, p, ms = 25000) => page.waitForFunction((x) => location.pathname === x, { timeout: ms }, p).then(() => true, () => false);
const seen = (page, sel, scroll = true) => page.evaluate((s, sc) => [...document.querySelectorAll(s)].some((el) => {
  if (sc) el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1 && !!h && (el === h || el.contains(h));
}), sel, scroll);
const allHidden = (p) => Object.values(p?.sections || {}).flatMap((s) => s.hidden).sort();
const same = (a, c) => JSON.stringify([...a].sort()) === JSON.stringify([...c].sort());

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = [];
  let browser = null;
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const hash = await bcrypt.hash(PASSWORD, 10);
    const stamp = Date.now();
    const mkUser = async (tag, language = 'ko') => {
      const u = await M.User.create({
        email: `fm-${tag}-${stamp}@test.planq.kr`, username: `fm${tag}${stamp}`, password_hash: hash, name: language === 'en' ? 'Dana Tester' : '고르기 시험', language, platform_role: 'user',
        email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
      });
      made.push(u.id); return u;
    };
    const tokenOf = async (u) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASSWORD }) })).json()).data.token;
    const call = async (tok, method, path, body) => { const r = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    const mkBiz = async (tok, n) => (await call(tok, 'POST', '/api/businesses', { brand_name: `[확인용] FM ${n}`, industry: 'design', default_language: 'ko', timezone: 'Asia/Seoul' })).body.data.id;
    const prefsOf = async (biz, uid) => { const r = await M.BusinessMember.findOne({ where: { business_id: biz, user_id: uid }, raw: true }); return typeof r.nav_prefs === 'string' ? JSON.parse(r.nav_prefs) : r.nav_prefs; };
    const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > end) return false; await b.sleep(250); } };
    ({ browser } = await b.launch({}));
    const open = async (vp, user, lang = 'ko', prep) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('i18nextLng', l); } catch { /* */ } }, lang);
      if (prep) await prep(page);
      await page.goto(`${b.BASE}/login`, { waitUntil: 'domcontentloaded' }); await b.login(page, { email: user.email, password: PASSWORD });
      return page;
    };
    const go = async (page, p) => { await page.goto(`${b.BASE}${p}`, { waitUntil: 'domcontentloaded' }); await b.sleep(2000); };
    const shot = async (page, n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/fm-${n}.png` }); };
    const over = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const drawer = async (page, vp) => {
      if (vp.width > 1024) return;
      await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && /펼치기|expand sidebar/i.test(x.getAttribute('aria-label') || ''))?.click()); await b.sleep(900);
    };

    // ① · ②
    const flow = async ({ key, vp, lang, works, hide }, i) => {
      const u = await mkUser(`o${'abc'[i]}`, lang); let biz;
      const page = await open(vp, u, lang);
      const puts = []; page.on('request', (r) => { if (r.method() === 'PUT' && /nav-prefs$/.test(r.url())) puts.push(r.postData()); });
      if (i === 2) {   // 데스크탑은 «시작하기» 화면에서 진짜로 만든다
        await go(page, '/welcome'); await wait(page, T('welcome-create-name'));
        await page.type(T('welcome-create-name'), '[확인용] FM 화면');
        await page.focus(`${T('welcome-create-industry')} input`); await page.keyboard.press('ArrowDown'); await b.sleep(300); await page.keyboard.press('Enter'); await b.sleep(300);
        await click(page, T('welcome-create-submit'));
        await until(async () => { const r = await M.Business.findOne({ where: { owner_id: u.id } }); biz = r?.id; return !!biz; }, 15000);
      } else { biz = await mkBiz(await tokenOf(u), `${stamp}-${i}`); }
      if (CONTROL) await M.BusinessMember.update({ nav_prefs: starterNavPrefs() }, { where: { business_id: biz, user_id: u.id } });
      if (i !== 2 || CONTROL) await go(page, '/dashboard');
      const at = await waitPath(page, '/first/menus', 15000) && await wait(page, T('pick-s1'));
      push(`${key} · ① 새로 만든 대표 → 고르기`, at, await pathOf(page));
      if (!at) return;
      const dis = await page.$eval(T('pick-next'), (e) => e.disabled);
      const s1 = [await seen(page, T('pick-work-a')), await seen(page, T('pick-work-c')), await seen(page, T('pick-all')), await seen(page, T('pick-next'))];
      await shot(page, `${vp.width}-1`);
      for (const w of works) await click(page, T(`pick-work-${w}`));
      const o1 = await over(page);
      await click(page, T('pick-next')); await wait(page, T('pick-s2'));
      const locked = await page.evaluate(() => ['talk', 'task'].every((k) => { const e = document.querySelector(`[data-testid="pick-menu-${k}"]`); e.click(); return e.disabled && e.checked; }));
      const off = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="pick-hidden-"]')].map((e) => e.dataset.testid.slice(12)));
      const s2 = [await seen(page, T('pick-row-talk')), await seen(page, T('pick-row-my-feedback')), await seen(page, T('pick-skip')), await seen(page, T('pick-start'))];
      const ko = lang === 'en' ? await page.$eval(T('pick-page'), (e) => (e.innerText.match(/[가-힣]+/g) || []).join()) : '';
      push(`${key} · ① 두 장이 다 보이고 가로 넘침 없음${lang === 'en' ? ' · 한글 0' : ''}`, dis && s1.every(Boolean) && s2.every(Boolean) && o1 <= 0 && (await over(page)) <= 0 && !ko, `${s1} / ${s2} ${ko}`);
      push(`${key} · ② ${works.join('+')} 미리 체크 · 끌 수 없는 둘`, locked && same(off, hide), `가림 ${off.sort()}`);
      if (SHOT) await page.screenshot({ path: `${SHOT}/fm-${vp.width}-2.png`, fullPage: true });
      // 하나 끄고(files) 하나 켠다(note)
      await click(page, T('pick-menu-files')); await click(page, T('pick-menu-note'));
      const want = [...hide.filter((k) => k !== 'note'), 'files'];
      await click(page, T('pick-start'));
      const f = await waitPath(page, '/first'); const saved = await prefsOf(biz, u.id);
      push(`${key} · ② 저장 = 보이는 것 − 켠 것 → 첫날 3단계로`, f && same(allHidden(saved), want) && saved.tip === true && !saved.pick && !saved.starter, `${await pathOf(page)} ${JSON.stringify(saved)}`);
      await wait(page, T('first-later')); await click(page, T('first-later')); await waitPath(page, '/dashboard');
      await wait(page, T('nav-hidden-row')); await b.sleep(2500);
      const before = await page.$(T('nav-hidden-tip')); await drawer(page, vp);
      const tip = await wait(page, T('nav-hidden-tip'), 8000) && await seen(page, T('nav-hidden-tip'), false); const row = await seen(page, T('nav-hidden-row'), false);
      const n = Number((await page.$eval(T('nav-hidden-row'), (e) => e.innerText)).match(/\d+/)?.[0]);
      const more = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="nav-more-"]')].reduce((s, e) => s + Number(e.innerText.match(/\((\d+)\)/)?.[1] || 0), 0));
      await shot(page, `${vp.width}-tip`);
      push(`${key} · ① «가린 메뉴 N개» 줄 · 말풍선${vp.width <= 1024 ? '(서랍을 연 때)' : ''} · N = 더보기 합`, tip && row && n === want.length && more === n && (vp.width > 1024 || !before), `N ${n} · 더보기 ${more} · 기대 ${want.length} · 말풍선 ${tip}`);
      const gone = await until(async () => !(await prefsOf(biz, u.id)).tip); const tipPuts = puts.filter((p) => /hidden/.test(p) && !/"tip"/.test(p)).length;
      await go(page, '/dashboard'); await wait(page, T('nav-hidden-row')); await drawer(page, vp); await b.sleep(2000);
      push(`${key} · ① 말풍선은 한 번만 — 새로 고침 뒤 0`, gone && tipPuts === 1 && !(await page.$(T('nav-hidden-tip'))) && same(allHidden(await prefsOf(biz, u.id)), want), `저장 ${tipPuts}번`);
      // 다시 켜기 → 두 칸 편집 → 한꺼번에 하나씩 켠다(서로 덮지 않나) → 되돌리기
      await click(page, T('nav-hidden-row'));
      const both = await wait(page, T('nav-edit-list-features'), 5000) && !!(await page.$(T('nav-edit-list-personal'))); await b.sleep(400);
      const done = await seen(page, T('nav-edit-done-features'), false);
      const vis = await seen(page, T('nav-edit-eye-mail'), false) || await seen(page, T('nav-edit-eye-mail'));
      await shot(page, `${vp.width}-edit`);
      await page.evaluate(() => { document.querySelector('[data-testid="nav-edit-eye-mail"]').click(); document.querySelector('[data-testid="nav-edit-eye-personal-vault"]').click(); });
      const w2 = want.filter((k) => !['mail', 'personal-vault'].includes(k));
      const ok2 = await until(async () => same(allHidden(await prefsOf(biz, u.id)), w2));
      push(`${key} · ① 누르면 두 칸이 같이 열리고 · 같이 바꿔도 둘 다 남는다`, both && done && vis && ok2, `완료 단추 ${done} · ` + JSON.stringify(allHidden(await prefsOf(biz, u.id))));
      await click(page, T('nav-edit-reset-features')); await click(page, T('nav-edit-reset-personal'));
      const nul = await until(async () => (await prefsOf(biz, u.id)) === null); await b.sleep(500);
      push(`${key} · ① 되돌리면 줄이 사라진다`, nul && !(await page.$(T('nav-hidden-row'))), JSON.stringify(await prefsOf(biz, u.id)));
      await page.close();
    };

    // ③
    const escapes = async () => {
      const u = await mkUser('esc'); const tok = await tokenOf(u); const biz = await mkBiz(tok, `${stamp}-esc`);
      const pending = () => M.BusinessMember.update({ nav_prefs: { ...starterNavPrefs(), pick: 'pending' } }, { where: { business_id: biz, user_id: u.id } });
      let fail = false;
      const page = await open(VPS[0].vp, u, 'ko', async (p) => {
        await p.setRequestInterception(true);
        p.on('request', (r) => (fail && r.method() === 'PUT' && /nav-prefs$/.test(r.url()) ? r.respond({ status: 500, contentType: 'application/json', body: '{"success":false}' }) : r.continue()));
      });
      if (CONTROL) return;
      await go(page, '/first'); const redirected = await waitPath(page, '/first/menus'); await wait(page, T('pick-all'));
      push('③ /first 를 바로 열어도 고르기가 먼저', redirected, await pathOf(page));
      await click(page, T('pick-all')); const a = await waitPath(page, '/first');
      push('③ «잘 모르겠어요» = 전부 보임 → 첫날 3단계', a && (await prefsOf(biz, u.id)) === null, JSON.stringify(await prefsOf(biz, u.id)));
      await pending(); await M.Business.update({ first_request: 'skipped' }, { where: { id: biz } });
      await go(page, '/dashboard'); await waitPath(page, '/first/menus'); await wait(page, T('pick-work-b')); await click(page, T('pick-work-b')); await click(page, T('pick-next')); await wait(page, T('pick-start'));
      fail = true; await click(page, T('pick-start')); const stay = await wait(page, T('pick-error'), 8000) && await seen(page, T('pick-error'));
      push('③ 저장이 안 되면 «이대로 시작» 은 머물고 알린다', stay && (await pathOf(page)) === '/first/menus', await pathOf(page));
      await click(page, T('pick-skip')); const out = await waitPath(page, '/dashboard'); await b.sleep(3000);
      push('③ 저장이 안 돼도 «건너뛰기» 는 갇히지 않는다', out && (await pathOf(page)) === '/dashboard', await pathOf(page));
      fail = false; await page.evaluate(() => sessionStorage.clear()); await go(page, '/dashboard'); await waitPath(page, '/first/menus'); await wait(page, T('pick-work-a')); await click(page, T('pick-work-a')); await click(page, T('pick-next')); await wait(page, T('pick-skip'));
      await click(page, T('pick-skip')); const d = await waitPath(page, '/dashboard'); await b.sleep(2500);
      push('③ «건너뛰기» = 전부 보임 · 첫 부탁을 미룬 곳은 대시보드로 · 줄 없음', d && (await pathOf(page)) === '/dashboard' && (await prefsOf(biz, u.id)) === null && !(await page.$(T('nav-hidden-row'))), await pathOf(page));
      // ④
      const r = await call(tok, 'PUT', `/api/businesses/${biz}/me/nav-prefs`, { nav_prefs: { pick: 'pending', tip: true, evil: 1, sections: { features: { order: [], hidden: ['mail'] } } } });
      const p = await prefsOf(biz, u.id);
      push('④ 서버 — pick·모르는 칸은 버리고 tip 만 남긴다', r.status === 200 && p.tip === true && !('pick' in p) && !('evil' in p), JSON.stringify(p));
      await go(page, '/bills'); push('④ 가린 메뉴도 주소로는 열린다', (await pathOf(page)) === '/bills', await pathOf(page));
      await page.close();
    };

    // ⑤
    const controls = async () => {
      const old = await mkUser('old'); const ob = await mkBiz(await tokenOf(old), `${stamp}-old`);
      await M.Business.update({ first_request: null, setup_prompt: null }, { where: { id: ob } });
      await M.BusinessMember.update({ nav_prefs: { v: 1, tip: true, sections: { features: { order: [], hidden: ['mail'] } } } }, { where: { business_id: ob, user_id: old.id } });
      const early = await mkUser('early'); const eb = await mkBiz(await tokenOf(early), `${stamp}-early`);
      await M.BusinessMember.update({ nav_prefs: starterNavPrefs() }, { where: { business_id: eb, user_id: early.id } });
      const mem = await mkUser('mem'); await M.BusinessMember.create({ business_id: eb, user_id: mem.id, role: 'member', joined_at: new Date(), nav_prefs: starterNavPrefs() });
      const look = async (who, u, want, row) => {
        const page = await open(VPS[2].vp, u); await go(page, '/dashboard'); await b.sleep(4000);
        const p = await pathOf(page); const has = !!(await page.$(T('nav-hidden-row'))); const tip = !!(await page.$(T('nav-hidden-tip')));
        push(`⑤ 대조군 — ${who}`, p === want && has === row && !tip, `${p} · 줄 ${has} · 말풍선 ${tip}`); await page.close();
      };
      await look('이미 쓰던 곳(메뉴를 가려 뒀어도 줄 없음)', old, '/dashboard', false);
      await look('이미 가입한 새 대표 — 고르기 없이 첫날 3단계', early, '/first', false);
      await look('합류한 직원 — 고르기 없음 · 줄은 있음', mem, '/dashboard', true);
    };
    // 한 갈래가 넘어져도 나머지는 잰다
    const safe = (n, p) => p.catch((e) => push(`${n} 오류`, false, (e.stack || e.message).slice(0, 300)));
    await Promise.all([...VPS.map((v, i) => safe(v.key, flow(v, i))), safe('③④', escapes()), safe('⑤', controls())]);
  } catch (e) {
    push('오류', false, (e.stack || e.message).slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { const r = await purgeFixture(made); push('뒷정리', r.users === made.length, JSON.stringify(r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}

module.exports = { name: '쓸 기능 고르기 /first/menus — 미리 체크·저장·말풍선 1회·다시 켜기·대조군', run };
