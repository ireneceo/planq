// canary-admin-discount — 플랫폼 관리자가 워크스페이스에 할인·추가 옵션을 넣는 화면 (2026-12-28 D122·D123)  run.js `--suite admindiscount`
//   Irene: «플랫폼관리자가 옵션들은 추가를 못해 … 할인적용 기능이 없어 … 면제처럼 적용해야지.»
//   폭마다(폰 390 · 태블릿 820 · 데스크탑 1440) 새 1회용 워크스페이스에서: 절 3개가 보인다 → 할인 20% 미리보기(31,200) → 저장 → DB·드로어 합계
//   → 멤버 +2 미리보기(39,040) → 저장 → DB. 91% 는 까닭이 보이고 저장이 막힌다(음성). 모달은 드로어 위(elementFromPoint)·가로 넘침 없음 · Esc 는 모달만 닫는다.
//   마지막 폭에서 고객 요금제 화면에 «할인 20%» 줄. 한 폭만: AD_VP=390 · 스크린샷 AD_SHOTS=<폴더>
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const { withTempBiz } = require('/opt/planq/dev-backend/scripts/lib/tempBiz');
const b = require('./lib/browser');

const WIDTHS = [
  { name: '폰 390', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '태블릿 820', width: 820, height: 1180, isMobile: true, hasTouch: true },
  { name: '데스크탑 1440', width: 1440, height: 900 },
].filter((w) => !process.env.AD_VP || Number(process.env.AD_VP) === w.width);
const id = (x) => `[data-testid="${x}"]`;
// 화면에 진짜 그려졌나 — 가운데 점을 누르면 그 요소인가
const seen = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return false;
  e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.width > 0 && r.height > 0 && !!hit && (e.contains(hit) || hit.contains(e));
}, sel);
const text = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => null);
const click = async (page, sel) => { await page.waitForSelector(sel, { timeout: 10000 }); await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); };
const until = (page, sel, re) => page.waitForFunction((s, r) => new RegExp(r).test(document.querySelector(s)?.textContent || ''), { timeout: 10000 }, sel, re).then(() => true, () => false);

async function run() {
  const results = [];
  const push = (n, ok, m) => results.push({ name: n, fail: ok ? 0 : 1, details: [String(m)] });
  let uid = null;
  const cred = { email: `admindc-${Date.now()}@test.planq.kr`, password: 'AdminDiscount2026!' };
  try {
    const [[ps]] = await sequelize.query('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
    [uid] = await sequelize.query(
      `INSERT INTO users (email, password_hash, name, username, platform_role, terms_version, terms_accepted_at, privacy_version, privacy_accepted_at, created_at, updated_at)
       VALUES (?, ?, 'AdminDiscount Canary', ?, 'platform_admin', ?, NOW(), ?, NOW(), NOW(), NOW())`,
      { replacements: [cred.email, await bcrypt.hash(cred.password, 12), `addc${Date.now()}`, ps?.t || '1.0', ps?.p || '1.0'] });
    await withTempBiz(async (make) => {
      const { browser, page } = await b.launch();
      const shot = async (n) => { if (process.env.AD_SHOTS) await page.screenshot({ path: `${process.env.AD_SHOTS}/${page.viewport().width}-${n}.png` }); };
      try {
        await page.setViewport({ width: 1440, height: 900 });
        await b.login(page, cred);
        for (const vp of WIDTHS) {
          const biz = await make({ plan: 'basic', subscription_status: 'active' });
          await page.setViewport(vp);
          await b.goto(page, `/admin/businesses?workspace=${biz.id}`);
          await page.waitForSelector(id('admin-biz-discount'), { timeout: 20000 }).catch(() => null);
          const secs = [];
          for (const s of ['admin-biz-discount', 'admin-biz-addons', 'admin-biz-next-bill']) secs.push(await seen(page, id(s)));
          push(`${vp.name} · 할인·추가 옵션·다음 청구 절이 보인다`, secs.every(Boolean), secs);
          const first = await text(page, id('admin-biz-next-total')); push(`${vp.name} · 처음 합계 39,000원`, /39,000/.test(first || ''), first);
          await shot('1-drawer');

          await click(page, id('admin-biz-set-discount')); await click(page, id('discount-on'));
          await page.waitForSelector(id('discount-value')); await page.type(id('discount-value'), '91');
          const errShown = await page.waitForSelector(`${id('admin-discount-modal')} [role="alert"]`, { timeout: 8000 }).then(() => true, () => false);
          push(`${vp.name} · 91% 는 까닭을 말하고 저장이 막힌다`, errShown && await page.$eval(id('discount-save'), (e) => e.disabled), await text(page, `${id('admin-discount-modal')} [role="alert"]`));
          await page.$eval(id('discount-value'), (e) => e.select()); await page.type(id('discount-value'), '20');
          push(`${vp.name} · 20% 미리보기 31,200원`, await until(page, id('billing-preview-amount'), '31,200'), await text(page, id('billing-preview-box')));
          push(`${vp.name} · 저장 버튼이 드로어 위에 보인다`, await seen(page, id('discount-save')), 'elementFromPoint');
          const hs = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); push(`${vp.name} · 가로 넘침 없음`, !hs, hs);
          await shot('2-discount');
          await click(page, id('discount-save'));
          push(`${vp.name} · 저장 뒤 합계 31,200원`, await until(page, id('admin-biz-next-total'), '31,200'), await text(page, id('admin-biz-next-total')));
          await biz.reload(); push(`${vp.name} · DB 20%`, biz.admin_discount_type === 'percent' && Number(biz.admin_discount_value) === 20, `${biz.admin_discount_type} ${biz.admin_discount_value}`);

          await click(page, id('admin-biz-set-addons')); await click(page, id('addon-plus-member')); await click(page, id('addon-plus-member'));
          push(`${vp.name} · 멤버 +2 미리보기 39,040원`, await until(page, id('billing-preview-amount'), '39,040'), await text(page, id('billing-preview-box')));
          await shot('3-addons');
          await click(page, id('addons-save'));
          push(`${vp.name} · 저장 뒤 합계 39,040원`, await until(page, id('admin-biz-next-total'), '39,040'), await text(page, id('admin-biz-next-total')));
          await biz.reload(); push(`${vp.name} · DB 멤버 2`, Number(biz.addon_members) === 2, biz.addon_members);
          const lim = await page.waitForFunction(() => /멤버\s*1\s*\/\s*7/.test(document.body.innerText), { timeout: 8000 }).then(() => true, () => false);
          push(`${vp.name} · 사용량 한도도 바로 7`, lim, lim);
          await click(page, id('admin-biz-set-discount')); await page.waitForSelector(id('admin-discount-modal')); await b.sleep(200);
          await page.keyboard.press('Escape'); await b.sleep(400);
          const left = [!!(await page.$(id('admin-discount-modal'))), !!(await page.$(id('admin-biz-discount')))];
          push(`${vp.name} · Esc 는 모달만 닫는다`, !left[0] && left[1], left);
          await page.$eval(id('admin-biz-discount'), (e) => e.scrollIntoView({ block: 'start' })); await shot('4-after');
        }
      } finally { await browser.close(); }

      // 고객(대표) 요금제 화면 — «할인 20%» 줄
      const vp = WIDTHS[WIDTHS.length - 1];
      const c = await b.launch();
      try {
        await c.page.setViewport(vp);
        await b.login(c.page);
        const own = await M.User.findOne({ where: { email: b.CREDS.email } });
        const biz = await make({ plan: 'basic', admin_discount_type: 'percent', admin_discount_value: 20, admin_discount_note: '비밀메모' });
        await M.BusinessMember.create({ business_id: biz.id, user_id: own.id, role: 'owner' });
        await b.setDeviceWorkspace(c.page, own.id, biz.id);
        await b.goto(c.page, '/business/settings/plan');
        const ok = await c.page.waitForFunction(() => /할인 20%|Discount 20%/.test(document.body.innerText), { timeout: 15000 }).then(() => true, () => false);
        const body = await c.page.evaluate(() => document.body.innerText);
        push(`${vp.name} · 고객 요금제 화면에 «할인 20%»`, ok, (body.match(/(할인|Discount) 20%\s*\S+/) || ['없음'])[0]);
        push(`${vp.name} · 관리자 메모는 안 보인다`, !body.includes('비밀메모'), 'ok');
        if (process.env.AD_SHOTS) await c.page.screenshot({ path: `${process.env.AD_SHOTS}/${vp.width}-5-customer.png` });
      } finally { await c.browser.close(); }
    });
  } catch (e) { push('실행', false, e.stack); } finally {
    if (uid) {
      for (const tb of ['refresh_tokens', 'user_sessions', 'audit_logs']) await sequelize.query(`DELETE FROM ${tb} WHERE user_id = ?`, { replacements: [uid] }).catch(() => null);
      await sequelize.query('DELETE FROM users WHERE id = ?', { replacements: [uid] }).catch((e) => push('정리', false, e.message));
    }
  }
  return results;
}
module.exports = { run };
if (require.main === module) {
  run().then((r) => { for (const x of r) console.log(x.fail ? '✗' : '✓', x.name, '—', x.details.join(' ')); const f = r.filter((x) => x.fail).length; console.log(`${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); });
}
