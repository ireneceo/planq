// 안 낸 충전 취소(설정) · 미입금으로 닫기(플랫폼 관리자) — 1회용 워크스페이스·계정, 폰·컴퓨터, ko/en.
// 실행: node scripts/e2e/topup-cancel-canary.js
require('./lib/mem-slot');
const path = require('path'); const b = require('./lib/browser');
const B = path.resolve(__dirname, '../../dev-backend') + '/';
require(B + 'node_modules/dotenv').config({ path: B + '.env', quiet: true }); process.chdir(B);
const { sequelize } = require(B + 'config/database'); const bcrypt = require(B + 'node_modules/bcryptjs');
const { withTempBiz } = require(B + 'scripts/lib/tempBiz'); const topup = require(B + 'services/usageTopup');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, x); };
const q = (s, r = []) => sequelize.query(s, { replacements: r });
const T = (s) => `[data-testid="${s}"]`; const SHOT = process.env.SHOT_DIR;
const uids = []; let br;
(async () => {
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const user = async (role, i) => {
    const cred = { email: `tc${i}-${Date.now()}@test.planq.kr`, password: `Tc!${Math.random().toString(36).slice(2)}9A` };
    const [id] = await q("INSERT INTO users (email,password_hash,name,username,platform_role,language,terms_version,terms_accepted_at,privacy_version,privacy_accepted_at,created_at,updated_at) VALUES (?,?,'TC Check',?,?,'ko',?,NOW(),?,NOW(),NOW(),NOW())", [cred.email, await bcrypt.hash(cred.password, 12), `tc${i}${Date.now()}`, role, ps.t, ps.p]);
    uids.push(id); return { id, cred };
  };
  await withTempBiz(async (make) => {
    const boss = await user('user', 1); const plat = await user('platform_admin', 2);
    const z = await make({ plan: 'basic' });
    await q('UPDATE business_members SET user_id=? WHERE business_id=?', [boss.id, z.id]); await q('UPDATE businesses SET owner_id=? WHERE id=?', [boss.id, z.id]);
    const order = () => topup.order({ businessId: z.id, kind: 'qnote', quantity: 1, userId: boss.id });
    const status = async (id) => (await q('SELECT status s FROM payments WHERE id=?', [id]))[0][0].s;
    const L = await b.launch(); br = L.browser; const page = L.page; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const vis = (pg, sel) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { on: r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && (e.contains(p) || !!p?.contains(e)), h: Math.round(r.height), t: e.innerText, over: document.documentElement.scrollWidth - innerWidth }; }, sel);
    const dialogClick = (pg, text) => pg.evaluate((x) => { const btn = [...document.querySelectorAll('button')].filter((e) => e.innerText.trim() === x && e.offsetParent).pop(); if (btn) btn.click(); return !!btn; }, text);
    await page.setViewport({ width: 1440, height: 900 }); await b.login(page, boss.cred); await b.setDeviceWorkspace(page, boss.id, z.id);
    for (const [lang, w, h, m, word, title] of [['ko', 375, 740, true, '충전 취소', '이 충전을 취소할까요'], ['en', 1440, 900, false, 'Cancel top-up', 'Cancel this top-up']]) {
      await q('UPDATE users SET language=? WHERE id=?', [lang, boss.id]); const pay = await order();
      await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang);
      await b.goto(page, '/business/settings/plan'); await page.waitForSelector(T(`topup-cancel-${pay.id}`), { timeout: 20000 });
      const btn = await vis(page, T(`topup-cancel-${pay.id}`)); ok(`${lang} ${w} 취소 단추`, btn.on && btn.h >= 44 && btn.over <= 0 && btn.t === word, JSON.stringify(btn));
      await page.click(T(`topup-cancel-${pay.id}`)); await b.sleep(400);
      const txt = await page.evaluate(() => document.body.innerText); ok(`${lang} 확인창에 상품·금액`, txt.includes(title) && /5,000/.test(txt) && !/addonDue\./.test(txt));
      if (SHOT) await page.screenshot({ path: `${SHOT}/tc-${lang}.png` });
      ok(`${lang} 확인 전에는 그대로`, await status(pay.id) === 'pending');
      await dialogClick(page, word); await page.waitForFunction((x) => !document.querySelector(x), { timeout: 10000 }, T(`topup-cancel-${pay.id}`));
      ok(`${lang} 취소 → 청구 닫히고 카드 사라짐`, await status(pay.id) === 'canceled');
    }
    // 쓰기 시작한 충전 — 거절 까닭이 보인다
    const p3 = await order(); await q("INSERT INTO qnote_usage (business_id,`year_month`,seconds_used,created_at,updated_at) VALUES (?,DATE_FORMAT(NOW(),'%Y-%m'),?,NOW(),NOW())", [z.id, 950 * 60]);
    await b.goto(page, '/business/settings/plan'); await page.waitForSelector(T(`topup-cancel-${p3.id}`), { timeout: 20000 }); await page.click(T(`topup-cancel-${p3.id}`)); await b.sleep(400); await dialogClick(page, 'Cancel top-up');
    await page.waitForFunction(() => /already started using/.test(document.body.innerText), { timeout: 8000 }).catch(() => null);
    ok('쓴 충전 → 까닭을 말하고 그대로', /already started using/.test(await page.evaluate(() => document.body.innerText)) && await status(p3.id) === 'pending');
    await br.close(); const L2 = await b.launch(); br = L2.browser; const p2 = L2.page; p2.on('pageerror', (e) => errs.push(e.message));
    await p2.setViewport({ width: 1440, height: 900 }); await b.login(p2, plat.cred); await b.goto(p2, `/admin/payments?payment=${p3.id}`);
    const sel = T(`admin-topup-close-${p3.id}`); await p2.waitForSelector(sel, { timeout: 20000 });
    const c = await vis(p2, sel); ok('관리자 «미입금으로 닫기»', c.on && c.t === '미입금으로 닫기'); await p2.click(sel); await b.sleep(400);
    if (SHOT) await p2.screenshot({ path: `${SHOT}/tc-admin.png` });
    await dialogClick(p2, '미입금으로 닫기'); await p2.waitForFunction((x) => !document.querySelector(x), { timeout: 10000 }, sel).catch(() => null);
    ok('관리자 닫기 → 취소', await status(p3.id) === 'canceled');
    ok('화면 오류 0', !errs.length, errs.join(' | '));
  });
})().catch((e) => { bad += 1; console.error(e); }).finally(async () => {
  if (br) await br.close().catch(() => {});
  for (const id of uids) await q('DELETE FROM users WHERE id=?', [id]).catch((e) => console.warn('정리 실패', id, e.message));
  console.log(bad ? `FAIL ${bad}` : 'PASS'); process.exit(bad ? 1 : 0);
});
