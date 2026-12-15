// canary-qbill-quick — 분할 청구서 결제 완료·발행번호를 목록·결제 추적·상세에서 실제로 누를 수 있는가 (2026-12-15)
//
//   Irene: «분할 청구에서 결제 마킹이 안돼» · «결제추적에서 눌렀는데 … 왜 전체로 탭이 이동해?» · «버튼들 다 어디 간거야? … 리스트에도 액션버튼».
//   원인: 상세 회차 ⋮ 메뉴가 뒤 막(z 1000)에 가려 항목을 눌러도 닫히기만 했다 · 결제 추적 줄은 청구서 탭으로 이동했다.
//   잰다(폭 3개): ① 결제 추적 줄 [결제 완료] → 확인 창 → DB 회차 paid ② 줄을 누르면 결제 추적 탭 그대로 같은 상세가 열린다
//     ③ 상세 회차 줄 [결제 완료] 이 손가락이 닿는 곳에 있다(elementFromPoint) → DB paid ④ 회차 [세금계산서 발행번호 입력] → 창 → DB 번호
//     ⑤ 청구서 목록 줄에 [N차 결제] 가 보인다.
//   시험 청구서: ws6 «[확인용] 분할 결제 마킹»(3회차 · 회차마다 · 결제 후 발행). 매 폭 처음에 되돌린다(dev DB 만).
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const { launch, login } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = process.env.E2E_API || 'http://localhost:3003';
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTHS = [[1440, 900], [820, 1180], [390, 844]];

async function fixtureId() {
  const [r] = await sequelize.query("SELECT id FROM invoices WHERE business_id=6 AND title='[확인용] 분할 결제 마킹' ORDER BY id DESC LIMIT 1");
  if (!r[0]) throw new Error('fixture invoice missing');
  return r[0].id;
}
async function reset(id, H) {
  const det = (await (await fetch(`${API}/api/invoices/6/${id}`, { headers: H })).json()).data;
  for (const i of det.installments) if (i.status === 'paid') await fetch(`${API}/api/invoices/6/${id}/installments/${i.id}/unmark-paid`, { method: 'POST', headers: H });
  await sequelize.query(`UPDATE invoice_installments SET status='sent', paid_at=NULL, tax_invoice_no=NULL, tax_invoice_at=NULL WHERE invoice_id=${id}`);
  await sequelize.query(`UPDATE invoices SET status='sent', paid_amount=0 WHERE id=${id}`);
}
const instRows = async (id) => (await sequelize.query(`SELECT installment_no no, status, tax_invoice_no tax FROM invoice_installments WHERE invoice_id=${id} ORDER BY installment_no`))[0];

// 보이고 손가락이 닿는가 — rect 만 재면 덮인 버튼도 통과한다
async function reachable(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return 'missing';
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return 'zero';
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit && (hit === el || el.contains(hit)) ? 'ok' : `covered by ${hit ? hit.tagName + '.' + hit.className : 'null'}`;
  }, sel);
}
async function confirmDialog(page, text) {
  await page.waitForFunction((tx) => [...document.querySelectorAll('[aria-modal="true"] button')].some((b) => b.textContent.includes(tx)), { timeout: 5000 }, text);
  await page.evaluate((tx) => [...document.querySelectorAll('[aria-modal="true"] button')].find((b) => b.textContent.includes(tx)).click(), text);
}
async function waitDb(id, pred, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const r = await instRows(id); if (pred(r)) return r; await sleep(300); }
  return instRows(id);
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ label: name, ok, fail: ok ? 0 : 1, detail: String(msg) }); console.log(`${ok ? '✓' : '✗'} ${name} — ${msg}`); };
  const id = await fixtureId();
  const lg = await (await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(OWNER) })).json();
  const H = { Authorization: 'Bearer ' + lg.data.token, 'Content-Type': 'application/json', 'X-Workspace-Id': '6' };
  const { browser } = await launch();
  try {
    for (const [w, h] of WIDTHS) {
      await reset(id, H);
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: h });
      await login(page, OWNER);
      await page.goto(`${BASE}/bills?tab=payments`, { waitUntil: 'networkidle2' });
      await page.waitForSelector(`[data-testid="payments-row-${id}-1"]`, { timeout: 15000 });
      // ① 결제 추적 줄 버튼
      const sel1 = `[data-testid="payments-row-${id}-1"] [data-testid="bill-quick-pay-${id}"]`;
      const r1 = await reachable(page, sel1);
      push(`${w} ① 결제 추적 줄 [결제 완료] 닿음`, r1 === 'ok', r1);
      if (r1 === 'ok') {
        await page.click(sel1);
        await confirmDialog(page, '결제 완료로 표시');
        const rows = await waitDb(id, (r) => r[0].status === 'paid');
        push(`${w} ① 1차 DB paid`, rows[0].status === 'paid' && rows[1].status !== 'paid', JSON.stringify(rows.map((x) => x.status)));
      }
      // ② 줄 클릭 → 결제 추적 탭 그대로 상세
      await page.evaluate((s) => document.querySelector(s).click(), `[data-testid="payments-row-${id}-2"] > div`);
      await page.waitForSelector('[data-pq-drawer-panel]', { timeout: 8000 }).catch(() => null);
      await sleep(900);   // 패널이 밀려 들어오는 중에는 화면 밖이다(elementFromPoint null)
      const url = page.url();
      const drawerOpen = await page.$('[data-pq-drawer-panel]');
      push(`${w} ② 결제 추적에서 같은 상세`, !!drawerOpen && url.includes('tab=payments') && url.includes(`invoice=${id}`), url);
      // ③ 상세 회차 2 [결제 완료]
      await page.waitForSelector('[data-testid="invoice-installment-2-pay"]', { timeout: 8000 }).catch(() => null);
      const r3 = await reachable(page, '[data-testid="invoice-installment-2-pay"]');
      push(`${w} ③ 상세 2차 [결제 완료] 닿음`, r3 === 'ok', r3);
      if (r3 === 'ok') {
        await page.click('[data-testid="invoice-installment-2-pay"]');
        await confirmDialog(page, '결제 완료로 표시');
        const rows = await waitDb(id, (r) => r[1].status === 'paid');
        await sleep(1200);   // 결제 뒤 상세를 다시 읽어 줄이 바뀐다 — 자리가 멈춘 뒤 다음 단계
        push(`${w} ③ 2차 DB paid`, rows[1].status === 'paid', JSON.stringify(rows.map((x) => x.status)));
      }
      // 머리줄 주 버튼은 다음 회차
      await page.waitForFunction(() => /3/.test(document.querySelector('[data-testid="invoice-mark-paid"]')?.textContent || ''), { timeout: 6000 }).catch(() => null);
      const head = await page.$eval('[data-testid="invoice-mark-paid"]', (e) => e.textContent).catch(() => '');
      push(`${w} ③ 머리줄 «3차 결제 완료»`, /3/.test(head), head);
      // ④ 회차 1 발행번호
      await page.waitForSelector('[data-testid="invoice-installment-1-tax"]', { timeout: 6000 }).catch(() => null);
      const r4 = await reachable(page, '[data-testid="invoice-installment-1-tax"]');
      push(`${w} ④ 1차 [발행번호 입력] 닿음`, r4 === 'ok', r4);
      if (r4 === 'ok') {
        await page.$eval('[data-testid="invoice-installment-1-tax"]', (e) => e.click());
        await page.waitForSelector('[data-testid="receipt-no-input"]', { timeout: 5000 });
        await page.type('[data-testid="receipt-no-input"]', `[확인용]-${w}-0001`);
        // 고객 알림 칸 — 받는 곳이 보이고 기본 켜짐인지 잰 뒤 **끈다**(시험에서 메일을 내보내지 않는다)
        const nf = await page.$eval('[data-testid="receipt-notify-input"]', (e) => ({ checked: e.checked, hint: e.closest('div').nextElementSibling?.textContent || '' }));
        push(`${w} ④ 고객 알림 칸(주소 표시·기본 켬)`, nf.checked && /@/.test(nf.hint), nf.hint);
        if (nf.checked) await page.click('[data-testid="receipt-notify-input"]');
        await page.click('[data-testid="receipt-no-submit"]');
        const rows = await waitDb(id, (r) => !!r[0].tax);
        push(`${w} ④ 1차 발행번호 DB`, rows[0].tax === `[확인용]-${w}-0001`, String(rows[0].tax));
      }
      // ⑤ 청구서 목록 줄 버튼
      await page.goto(`${BASE}/bills?tab=invoices`, { waitUntil: 'networkidle2' });
      await page.waitForSelector(`[data-testid="bill-quick-pay-${id}"]`, { timeout: 10000 }).catch(() => null);
      const t5 = await page.$eval(`[data-testid="bill-quick-pay-${id}"]`, (e) => e.textContent).catch(() => '');
      const r5 = await reachable(page, `[data-testid="bill-quick-pay-${id}"]`);
      push(`${w} ⑤ 목록 줄 [3차 결제] 보임`, r5 === 'ok' && /3/.test(t5), `${r5} «${t5}»`);
      await page.close();
    }
  } finally { await browser.close(); }
  return results;
}

module.exports = { name: 'Q bill 분할 결제·빠른 버튼(결제 추적 줄·상세 회차·발행번호 창·목록)', run };

if (require.main === module) {
  run().then((rows) => {
    const fails = rows.filter((r) => !r.ok).length;
    console.log(`\n${rows.length - fails}/${rows.length} 통과`);
    process.exit(fails ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(2); });
}
