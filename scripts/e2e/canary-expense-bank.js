#!/usr/bin/env node
// canary-expense-bank.js — 비용 탭 · 고정비 · 매입 가져오기 창 · 통장 대조 창 «화면» 검사 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §9)
//   폰 390 · 태블릿 820 · 데스크탑 1440 에서 단추가 보이고 눌리는지, 창이 화면 안에 다 들어오는지, 가로 넘침 0.
//   데스크탑: 화면으로 비용 추가 → 목록에 보임 · 통장 붙여 넣기 → 대표가 고르고 확인 → 청구서 결제 완료(DB).
//   대조: 멤버에게는 비용 탭·통장 단추가 **없다**. 계산·권한 검산은 scripts/check-expense-bank.js.
//   시험 자료 이름은 [카나리] — 끝에 지운다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const b = require('./lib/browser');
const { visible, waitVisible } = require('./lib/measure');
const M = require('/opt/planq/dev-backend/models');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOT = process.env.SHOT_DIR || null;
const WS = 6;
const results = [];
const P = (name, ok, msg) => results.push({ name: `expensebank:${name}`, fail: ok ? 0 : 1, details: [msg], hasCanary: true });
const b64u = (x) => Buffer.from(x).toString('base64url');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const tid = (x) => `[data-testid="${x}"]`;
const MODAL = '[aria-modal="true"]';

async function run() {
  const seq = String(9000 + Math.floor(Math.random() * 999));
  const amount = 1230000 + Math.floor(Math.random() * 9999);
  const vendor = `[카나리] 비용 ${seq}`;
  const owner = await M.User.findOne({ where: { email: 'owner@test.planq.kr' } });
  const cl = await M.Client.create({ business_id: WS, display_name: `카나리상사${seq}`, status: 'active' });
  const inv = await M.Invoice.create({ business_id: WS, client_id: cl.id, invoice_number: `CNR-${seq}`, title: `[카나리] 입금 대조 ${seq}`, status: 'sent', currency: 'KRW', vat_rate: 0.1, total_amount: amount, subtotal: amount, tax_amount: 0, grand_total: amount, paid_amount: 0, created_by: owner.id, sent_at: new Date(Date.now() - 5 * 86400000), installment_mode: 'single' });
  const bank = ['거래일시\t적요\t출금액\t입금액\t잔액', `${today}\t${seq}카나리상사${seq}\t0\t${amount}\t5000000`, `${today}\t월세\t300000\t0\t4700000`].join('\n');
  const buy = ['작성일자\t승인번호\t공급자등록번호\t공급자상호\t공급가액\t세액', `${today}\tcanary${seq}00000000000000\t2118703118\t카나리 매입처 이름이 꽤 긴 주식회사\t100000\t10000`].join('\n');
  const VPS = [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet', { width: 820, height: 1180 }], ['desktop', { width: 1440, height: 900 }]];
  try {
    for (const [label, vp] of VPS) {
      const { browser, page } = await b.launch({});
      const see = async (name, sel) => { await waitVisible(page, sel); const v = await visible(page, sel); P(`${label} ${name}`, v.found && v.painted, JSON.stringify(v).slice(0, 200)); return v.found; };
      const over = async (name) => { const n = await page.evaluate(() => Math.max(0, document.scrollingElement.scrollWidth - innerWidth)); P(`${label} ${name} 가로 넘침 0`, n <= 1, `${n}px`); };
      const click = async (sel) => { await waitVisible(page, sel); await page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().height > 1); if (!e) throw new Error(`없음 ${s}`); e.scrollIntoView({ block: 'center' }); e.click(); }, sel); };
      const paste = (text) => page.evaluate((s, v) => { const e = document.querySelector(s); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }, tid('table-paste'), text);
      const box = async (name) => { const m = await page.evaluate((s) => { const d = [...document.querySelectorAll(s)].pop(); if (!d) return { modal: false }; const r = d.getBoundingClientRect(); const wide = [...d.querySelectorAll('*')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 1 && q.right > r.right + 1 && !e.closest('table'); }).length; return { modal: true, fits: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, spill: wide }; }, MODAL); P(`${label} ${name} 화면 안·삐져나옴 0`, m.modal && m.fits && m.spill === 0, JSON.stringify(m)); };
      const shot = async (n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/${label}-${n}.png` }); };
      try {
        await page.setViewport(vp);
        await page.goto(`${BASE}/dev-login#code=${devCode('owner', '/bills?tab=expenses')}`, { waitUntil: 'domcontentloaded' });
        await waitVisible(page, tid('expenses-tab'), 20000);
        await b.dismissBlockers(page).catch(() => {});
        await see('비용 추가 단추', tid('expense-add')); await see('매입 가져오기 단추', tid('purchase-import-open'));
        await see('합계', tid('expense-summary')); await over('비용 탭'); await shot('tab');
        await click(tid('expense-add')); await waitVisible(page, tid('expense-save')); await b.sleep(700); await see('추가 서랍 저장 단추', tid('expense-save')); { const s = await page.$eval(tid('expense-save'), (e) => e.innerText.trim()); P(`${label} 저장 단추 글자`, s === '저장', s); } await box('추가 서랍'); await shot('add');
        if (label === 'desktop') {
          await page.type(tid('expense-total'), '11000'); await page.type(tid('expense-vendor'), vendor);
          await click(tid('expense-save')); await b.sleep(1500);
          const has = await page.evaluate((v) => [...document.querySelectorAll('[data-testid="expense-row"]')].some((e) => e.innerText.includes(v) && e.innerText.includes('11,000') && e.innerText.includes('1,000')), vendor);
          P('desktop 화면에서 추가 → 목록에 보임', has, String(has));
        } else { await page.keyboard.press('Escape'); await b.sleep(400); }
        await click(tid('expense-view-overheads')); await b.sleep(900); await over('고정비'); await shot('overhead');
        await click(tid('expense-view-expenses')); await click(tid('purchase-import-open'));
        await waitVisible(page, tid('table-paste')); await box('매입 창 ①');
        await paste(buy); await click(tid('table-read'));
        await see('매입 줄', tid('purchase-line')); await see('매입 저장 단추', tid('purchase-save')); await box('매입 창 ②'); await shot('purchase');
        await page.goto(`${BASE}/bills?tab=payments`, { waitUntil: 'domcontentloaded' });
        await see('통장 단추', tid('bank-match-open')); await over('결제 추적');
        await b.dismissBlockers(page).catch(() => {});
        await click(tid('bank-match-open')); await waitVisible(page, tid('table-paste'));
        if (label === 'phone') {   // 칸을 못 알아보는 표 → 사람이 맞추는 화면
          await paste('when\twho\tplus\n2026-12-20\t홍길동\t5000'); await click(tid('table-read'));
          await see('칸 맞추기', tid('table-mapping')); await box('칸 맞추기'); await shot('mapping');
          await page.goto(`${BASE}/bills?tab=payments`, { waitUntil: 'domcontentloaded' }); await click(tid('bank-match-open')); await waitVisible(page, tid('table-paste'));
        }
        await paste(bank); await click(tid('table-read'));
        await see('확실 묶음', tid('bank-group-sure')); await see('입금 확인 단추', tid('bank-apply')); await box('통장 창 ②'); await shot('bank');
        if (label === 'desktop') {
          await click(tid('bank-apply')); await b.sleep(600); await shot('confirm');
          const asked = await page.evaluate((s) => { const d = [...document.querySelectorAll(s)].pop(); return { text: d.innerText, n: document.querySelectorAll(s).length }; }, MODAL);
          P('desktop 확인 창이 금액을 묻는다', asked.text.includes(amount.toLocaleString('ko-KR')), asked.text.slice(0, 160));
          await inv.reload(); P('desktop (대조) 확인 전에는 안 바뀐다', inv.status === 'sent', inv.status);
          await page.evaluate((s) => { const d = [...document.querySelectorAll(s)].pop(); [...d.querySelectorAll('button')].find((x) => x.innerText.trim() === '입금 확인').click(); }, MODAL);
          await see('결과', tid('bank-result')); await inv.reload();
          P('desktop 확인 → 결제 완료', inv.status === 'paid', inv.status); await shot('result');
        }
      } catch (e) { P(`${label} 실행`, false, e.message); await shot('error').catch(() => {}); } finally { await browser.close().catch(() => {}); }
    }
    const { browser, page } = await b.launch({});
    try {
      await page.goto(`${BASE}/dev-login#code=${devCode('member', '/bills?tab=payments')}`, { waitUntil: 'domcontentloaded' });
      const ready = await waitVisible(page, '[role="tab"]', 20000); await b.sleep(1500);
      const m = await page.evaluate(() => ({ tabs: [...document.querySelectorAll('[role="tab"]')].map((e) => e.innerText.trim()), bank: !!document.querySelector('[data-testid="bank-match-open"]') }));
      P('멤버 — 비용 탭·통장 단추 없음', ready && m.tabs.length > 3 && !m.tabs.includes('비용') && !m.bank, JSON.stringify(m));
    } finally { await browser.close().catch(() => {}); }
  } finally {
    await M.Expense.destroy({ where: { business_id: WS, vendor_name: vendor } });
    for (const K of ['InvoicePayment', 'InvoiceItem', 'InvoiceStatusHistory']) await M[K].destroy({ where: { invoice_id: inv.id } });
    await M.Invoice.sequelize.query('DELETE FROM bill_events WHERE entity_type = ? AND entity_id = ?', { replacements: ['invoice', inv.id] }).catch(() => null);
    await inv.destroy({ force: true }); await cl.destroy({ force: true });
  }
  return results;
}
module.exports = { run };
if (require.main === module) run().then((r) => { for (const x of r) console.log(`${x.fail ? 'FAIL' : 'PASS'} ${x.name}${x.fail ? ` — ${x.details[0]}` : ''}`); process.exit(r.some((x) => x.fail) ? 1 : 0); }).catch((e) => { console.error(e); process.exit(2); });
