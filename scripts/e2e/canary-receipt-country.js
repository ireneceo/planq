// canary-receipt-country — 회사가 사업자등록한 나라 · 국내/해외 고객 (docs/TAX_COUNTRY_DESIGN.md · D149 · 2026-12-30)
//   폰·태블릿·데스크탑: ① 설정 나라 칸 — 고르면 빠지는 건수를 묻고, 취소하면 그대로, 바꾸면 업태·종목이 사라짐
//     ② 고객 «국내 사업자·국내 개인·해외» — 해외는 나라를 골라야 저장 ③ 새 청구서 — 해외 고객이면 세금계산서 꺼짐 + 0% 제안
//     ④ 공개 청구서 — 해외 고객에게 증빙 신청 칸 없음 ⑤ Q bill — 해외 회사면 증빙 탭 없음
//   대조군은 같은 화면의 국내 고객·한국 회사(칸이 보여야 한다). 임시 계정·워크스페이스는 lib/purge-fixture 로 지운다. 외부 발송 없음.
const crypto = require('crypto');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { purgeFixture } = require('./lib/purge-fixture');

const PASSWORD = 'Country2026!';
const API = 'http://127.0.0.1:3003';
const SHOT = process.env.RC_SHOT || null;
const ONLY_VP = process.env.RC_VP || '';   // 한 폭만: RC_VP=390
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const seen = (page, sel) => page.evaluate(async (s) => {
  const el = document.querySelector(s); if (!el) return false;
  el.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 250));
  const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 14));
  return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && !!h && (el === h || el.contains(h));
}, sel).catch(() => false);
const clickText = (page, scope, re) => page.evaluate((sc, src) => {
  const x = new RegExp(src); const root = sc ? [...document.querySelectorAll(sc)].pop() : document;
  const el = root && [...root.querySelectorAll('button,[role=option],[role=tab]')].find((e) => x.test((e.textContent || '').trim()));
  if (el) el.click(); return !!el;
}, scope, re.source);
const pickCountry = async (page, scope, name) => {
  await page.focus(`${scope} input`); await page.type(`${scope} input`, name); await b.sleep(400); await page.keyboard.press('Enter');
};
const dialogText = (page) => page.waitForFunction(() => { const d = [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].find((e) => /나라를 바꿀까요/.test(e.textContent)); return d && d.textContent; }, { timeout: 8000 }).then((h) => h.jsonValue(), () => null);

async function run() {
  const results = []; const made = []; let browser = null;
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const u = await M.User.create({
      email: `rc-owner-${Date.now()}@test.planq.kr`, username: `rc${Date.now()}`, password_hash: await bcrypt.hash(PASSWORD, 12), name: '나라 시험', language: 'ko', platform_role: 'user',
      email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
    });
    made.push(u.id);
    const l = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASSWORD }) })).json();
    const mk = await (await fetch(`${API}/api/businesses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l.data.token}` }, body: JSON.stringify({ brand_name: '[확인용] 나라', industry: 'design', default_language: 'ko', timezone: 'Asia/Seoul' }) })).json();
    const biz = mk.data.id;
    await M.Business.update({ first_request: 'skipped' }, { where: { id: biz } });   // 첫날 화면·세팅 초안이 가로채지 않게
    await M.BusinessMember.update({ nav_prefs: null }, { where: { business_id: biz } });   // 쓸 기능 고르기(/first/menus)도 끝낸 상태
    const cl = await M.Client.create({ business_id: biz, display_name: '바다상사', is_business: true, biz_name: '바다상사', biz_tax_id: '211-87-03118', biz_ceo: '이고객', biz_address: '부산', status: 'managed' });
    const inv = await M.Invoice.create({ business_id: biz, client_id: cl.id, invoice_number: `RC-${Date.now()}`, title: '나라 시험 청구', status: 'paid', receipt_type: 'none', currency: 'KRW', vat_rate: 0.1, subtotal: 1000, tax_amount: 100, grand_total: 1100, total_amount: 1000, created_by: u.id, issued_at: new Date(), paid_at: new Date(), share_token: crypto.randomBytes(16).toString('hex') });
    ({ browser } = await b.launch({}));
    for (const { key, vp } of VPS.filter((v) => v.key.includes(ONLY_VP))) {
      await M.Business.update({ tax_country: null }, { where: { id: biz } }); await cl.update({ country: 'KR', is_business: true });
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      const errs = []; page.on('pageerror', (e) => errs.push(e.message));
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ } });
      await b.login(page, { email: u.email, password: PASSWORD });
      const go = async (p, sel) => { await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded' }); if (sel) await page.waitForSelector(sel, { timeout: 25000 }).catch(() => null); await b.sleep(1200); await b.dismissBlockers(page).catch(() => null); };
      const shot = async (n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/${key.replace(/\D/g, '')}-${n}.png` }); };
      const bizC = async () => (await M.Business.findByPk(biz, { attributes: ['id', 'tax_country'] })).tax_country;
      const cliC = async () => { await cl.reload(); return `${cl.country}/${cl.is_business}`; };
      const body = () => page.evaluate(() => document.body.innerText);

      // 공개 화면은 로그인 없는 창으로 — 주인이 로그인한 채 열면 자기 청구서 상세로 넘어간다
      const pub = async (n) => {
        const c2 = await browser.createBrowserContext(); const p2 = await c2.newPage(); await p2.setViewport(vp);
        await p2.evaluateOnNewDocument(() => { try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ } });
        await p2.goto(`${b.BASE}/public/invoices/${inv.share_token}`, { waitUntil: 'domcontentloaded' });
        await p2.waitForFunction(() => /나라 시험 청구/.test(document.body.innerText), { timeout: 20000 }).catch(() => null); await b.sleep(500);
        if (SHOT) await p2.screenshot({ path: `${SHOT}/${key.replace(/\D/g, '')}-${n}.png`, fullPage: true });
        const tx = await p2.evaluate(() => (location.pathname.startsWith('/public/') ? document.body.innerText : `다른 화면 ${location.pathname}`)); await c2.close(); return tx;
      };

      // ② 고객
      await go(`/sale/${cl.id}`, '[data-testid=client-kind]');
      push(`② ${key} 세 갈래 보임`, await seen(page, '[data-testid=client-kind]') && await seen(page, '[data-testid=client-kind-overseas]'), ''); await shot('client-kr');
      await page.click('[data-testid=client-kind-overseas]').catch(() => null); await b.sleep(1200);
      push(`② ${key} 나라를 고르기 전엔 저장 안 됨`, await seen(page, '[data-testid=client-country-row]') && await cliC() === 'KR/true', await cliC());
      await pickCountry(page, '[data-testid=client-country-row]', '일본');
      let d = await dialogText(page); push(`② ${key} 빠지는 건수를 묻는다`, !!d && /1건이 빠집니다/.test(d), d); await shot('client-ask');
      await clickText(page, '[role=dialog],[aria-modal=true]', /^바꾸기$/); await b.sleep(2000);
      push(`② ${key} 해외로 저장`, await cliC() === 'JP/true', await cliC()); await seen(page, '[data-testid=client-kind]'); await shot('client-overseas');
      push(`② ${key} 해외 칸 — 업태·등록증 읽기 없음`, !/업태/.test(await page.$eval('[data-testid=client-billing-section]', (e) => e.innerText)) && !(await page.$('[data-testid=client-bizreg-read]')), '');

      // ③ 새 청구서(해외 고객)
      await go(`/bills?tab=invoices&new=1&client=${cl.id}`, '[data-testid=new-invoice-overseas-client]'); await b.sleep(1500);
      push(`③ ${key} 받는 쪽에 나라`, /일본/.test(await page.$eval('[data-testid=new-invoice-overseas-client]', (e) => e.innerText).catch(() => '')), '');
      push(`③ ${key} 세금계산서 꺼짐 + 까닭`, await page.$eval('[data-testid=new-invoice-tax]', (e) => e.querySelector('[role=switch]').disabled && /해외 고객은/.test(e.innerText)).catch(() => false), ''); 
      const zero = await seen(page, '[data-testid=new-invoice-zero-rate] button'); await shot('invoice-overseas');
      await page.$eval('[data-testid=new-invoice-zero-rate] button', (e) => e.click()).catch(() => null); await b.sleep(400);
      push(`③ ${key} 0% 제안 → 누르면 사라짐`, zero && !(await page.$('[data-testid=new-invoice-zero-rate]')), zero);

      // ④ 공개 화면 · 상세 — 해외 → 국내(대조군)
      const pf = await pub('public-overseas'); push(`④ ${key} 해외 고객 — 증빙 신청 없음`, /나라 시험 청구/.test(pf) && !/현금영수증/.test(pf), pf.slice(0, 80));
      await go(`/bills?tab=invoices&invoice=${inv.id}`); await page.waitForFunction(() => /발송 이메일/.test(document.body.innerText) && /일본/.test(document.body.innerText), { timeout: 20000 }).catch(() => null); await b.sleep(500); const df = await body(); await shot('detail-overseas');
      push(`④ ${key} 상세 — 나라가 보이고 증빙 칸 없음`, /일본/.test(df) && !/발행 대상 아님/.test(df), '');
      await cl.update({ country: 'KR' });
      
      const pk = await pub('public-kr'); push(`④ ${key} 대조군 국내 고객 — 신청 칸 보임`, /현금영수증 신청/.test(pk), pk.replace(/\s+/g, ' ').slice(-500));
      await go(`/bills?tab=invoices&new=1&client=${cl.id}`, '[data-testid=new-invoice-tax]'); await b.sleep(1500);
      push(`③ ${key} 대조군 국내 고객 — 세금계산서 켤 수 있음`, await page.$eval('[data-testid=new-invoice-tax] [role=switch]', (e) => !e.disabled).catch(() => false) && !(await page.$('[data-testid=new-invoice-zero-rate]')), '');

      // ① 설정
      await go('/business/settings/legal', '[data-testid=legal-tax-country]');
      push(`① ${key} 나라 칸 보임 + 업태 있음`, await seen(page, '[data-testid=legal-tax-country]') && /업태/.test(await body()) && /한국 기준/.test(await body()), ''); await shot('legal-empty');
      await pickCountry(page, '[data-testid=legal-tax-country]', '말레이시아');
      d = await dialogText(page); push(`① ${key} 빠지는 건수를 묻는다`, !!d && /1건이 빠집니다/.test(d), d); await shot('legal-ask');
      await clickText(page, '[role=dialog],[aria-modal=true]', /^취소$/); await b.sleep(1200);
      push(`① ${key} 취소 — 저장 안 됨·값 되돌아감`, await bizC() === null && /한국 기준/.test(await page.$eval('[data-testid=legal-tax-country]', (e) => e.innerText)), await bizC());
      await pickCountry(page, '[data-testid=legal-tax-country]', '말레이시아'); await dialogText(page);
      await clickText(page, '[role=dialog],[aria-modal=true]', /^바꾸기$/); await b.sleep(2500);
      const after = await body(); push(`① ${key} 바꾸기 — 저장 + 업태 숨김 + 세금 등록번호`, await bizC() === 'MY' && !/업태/.test(after) && /세금 등록번호/.test(after), await bizC());
      await seen(page, '[data-testid=legal-tax-country]'); await shot('legal-my');

      // ⑤ 증빙 탭
      const tabs = () => page.$$eval('[role=tab]', (a) => a.map((e) => e.innerText.trim().replace(/\s*\d+$/, '')));
      await go('/bills?tab=tax-invoices', '[role=tab]'); await b.sleep(1500); const tf = await tabs(); await shot('bills-my');
      push(`⑤ ${key} 해외 회사 — 증빙 탭 없음`, tf.length > 2 && !tf.includes('증빙'), tf.join());
      await go(`/bills?tab=invoices&new=1&client=${cl.id}`, '[data-testid=invoice-issue]'); await b.sleep(1500);
      push(`③ ${key} 해외 회사 — 세금계산서 칸 없음`, !(await page.$('[data-testid=new-invoice-tax]')) && !!(await page.$('[data-testid=invoice-issue]')), '');
      await go(`/sale/${cl.id}`, '[data-testid=client-billing-section]');
      push(`② ${key} 해외 회사 — 고객 갈래 없이 한 벌`, !!(await page.$('[data-testid=client-billing-section]')) && !(await page.$('[data-testid=client-kind]')), '');
      await M.Business.update({ tax_country: 'KR' }, { where: { id: biz } });
      await go('/bills?tab=tax-invoices', '[role=tab]'); await b.sleep(1500); const tk = await tabs();
      push(`⑤ ${key} 대조군 한국 회사 — 증빙 탭 보임`, tk.includes('증빙'), tk.join());
      push(`⑥ ${key} 화면 오류 0`, !errs.length, errs.slice(0, 2).join(' | '));
      await ctx.close();
    }
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { const r = await purgeFixture(made); push('뒷정리', r.users === made.length, JSON.stringify(r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}

module.exports = { name: '회사 나라 · 국내/해외 고객 — 설정·고객·새 청구서·공개 화면·증빙 탭', run };
