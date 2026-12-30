#!/usr/bin/env node
// 회사 나라·국내/해외 고객 증빙 판정 검산 (2026-12-30 · docs/TAX_COUNTRY_DESIGN.md)
//   A. 순수 판정 표 — 우리 회사(미확인/KR/MY) × 고객 × 통화 × 증빙 의향 × 발행 여부. 한국 기준은 옛 식과 전부 같아야 한다.
//   B. 임시 워크스페이스 + 실제 HTTP(3003) — 저장·조회·수 확인 409·홈택스 409·멤버 403·공개 신청 400·경로마다 0건. 끝에 지운다(개발 DB 에서만).
//   사용: node scripts/check-receipt-country.js
const path = require('path');
const crypto = require('crypto');
const BE = path.join(__dirname, '../dev-backend');
require(path.join(BE, 'node_modules/dotenv')).config({ path: path.join(BE, '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만 돕니다'); process.exit(2); }
const warns = [];
const cw = console.warn; console.warn = (...a) => { if (String(a[0]).startsWith('[receipt] seller country')) warns.push(a.join(' ')); else cw(...a); };
const M = require(path.join(BE, 'models'));
const R = require(path.join(BE, 'services/receiptsDue'));
const C = require(path.join(BE, 'services/receiptCountry'));
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';

let pass = 0; let fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass += 1; else { fail += 1; console.log(`FAIL ${name}\n     나온 값 ${JSON.stringify(got)}\n     바른 값 ${JSON.stringify(want)}`); }
  return ok;
}

// 2026-12-30 전의 식 그대로(고치지 않는다 — 비교 기준)
function oldKind(inv, client) {
  if (inv.receipt_type === 'tax_invoice') return 'tax';
  if (inv.receipt_type === 'cash_receipt') return 'cash';
  if ((!inv.receipt_type || inv.receipt_type === 'none') && client && client.is_business && (client.country === 'KR' || !client.country)) return 'tax';
  return null;
}
function oldDefault(client, currency) {
  if ((currency || 'KRW') !== 'KRW') return 'none';
  if (!client || !client.is_business) return 'none';
  if (client.country && client.country !== 'KR') return 'none';
  return 'tax_invoice';
}

function part1() {
  const clients = { 없음: null, 국내사업자: { is_business: true, country: 'KR' }, 나라빈사업자: { is_business: true, country: null }, 국내개인: { is_business: false, country: 'KR' }, 해외사업자: { is_business: true, country: 'US' }, 해외개인: { is_business: false, country: 'JP' } };
  const issued = {
    안함: {}, 세금상태: { tax_invoice_status: 'issued' }, 세금번호: { tax_invoice_external_id: 'A1' }, 현금번호: { cash_receipt_no: 'C1' },
    회차세금: { installment_mode: 'split', installments: [{ id: 1, installment_no: 1, status: 'paid', tax_invoice_no: 'T1' }, { id: 2, installment_no: 2, status: 'paid' }] },
    회차현금: { installment_mode: 'split', installments: [{ id: 1, installment_no: 1, status: 'paid', cash_receipt_no: 'K1' }] },
  };
  let same = 0; let n = 0;
  for (const seller of [null, 'KR', 'MY']) for (const [cn, client] of Object.entries(clients)) for (const currency of ['KRW', 'USD']) for (const type of [undefined, 'none', 'tax_invoice', 'cash_receipt']) for (const [iname, extra] of Object.entries(issued)) {
    const inv = { status: 'paid', currency, receipt_type: type, installments: [], ...extra, sellerCountry: seller };
    const foreign = seller === 'MY' || (client && client.country && client.country !== 'KR');
    const tax = ['세금상태', '세금번호', '회차세금'].includes(iname); const cash = ['현금번호', '회차현금'].includes(iname);
    const want = foreign ? (tax ? 'tax' : cash ? 'cash' : null) : oldKind(inv, client);
    n += 1; if (check(`${seller}/${cn}/${currency}/${type}/${iname}`, R.receiptKindOf(inv, client), want)) same += 1;
    if (foreign && !tax) check(`단위 0 ${seller}/${cn}/${type}/${iname}`, R.taxIssueUnitsOf(inv, client).pending, 0);
    if (iname === '안함' && type === undefined) check(`기본 의향 ${seller}/${cn}/${currency}`, R.defaultReceiptTypeFor(client, currency, seller), foreign ? 'none' : oldDefault(client, currency));
  }
  console.log(`A 판정 표 ${same}/${n}`);
  check('소문자 kr 은 한국', C.blockOf('kr', { country: 'kr' }), null);
  check('나라 읽기', [C.parseCountry(' my '), C.parseCountry('XX'), C.parseCountry('')], ['MY', undefined, null].map((x) => x));
  check('회차를 안 실은 호출 — 발행 증거를 못 보면 null(옛 이력은 회차를 실어야 보인다)', R.receiptKindOf({ status: 'paid', sellerCountry: 'MY', installment_mode: 'split' }, null), null);
  // 1회차 발행 뒤 고객을 해외로 — 청구서는 세금계산서로 남고 남은 회차도 계속 발행 필요(설계 비차단 1)
  const split = { status: 'paid', currency: 'KRW', vat_rate: 0.1, subtotal: 200, receipt_type: 'tax_invoice', sellerCountry: null, installment_mode: 'split', installments: [{ id: 1, installment_no: 1, amount: 110, status: 'paid', paid_at: '2026-12-01', tax_invoice_no: 'T1' }, { id: 2, installment_no: 2, amount: 110, status: 'paid', paid_at: '2026-12-02' }], Client: { is_business: true, country: 'US' } };
  check('1회차 발행 뒤 해외 — 두 줄 남음', R.buildReceiptRows([split]).map((r) => r.status).sort(), ['issued', 'pending']);
  check('단계: 해외 + 발행 있음 = 셈', C.isStageTaxDeal(split), true);
  check('단계: 국내 개인 + 손 발행 = 옛 그대로 안 셈', C.isStageTaxDeal({ sellerCountry: null, tax_invoice_status: 'issued', Client: { is_business: false, country: 'KR' } }), false);
  warns.length = 0; C.sellerCountryOf({ id: 1 });
  check('안 붙이면 경고', warns.length, 1);
}

const b64u = (x) => Buffer.from(x).toString('base64url');
async function login(as, ws) {
  const p = b64u(JSON.stringify({ as, scope: { ws }, exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  const r = await fetch(`${BASE}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}` }) });
  const j = await r.json();
  const tok = j.data && (j.data.accessToken || j.data.access_token || j.data.token);
  if (!tok) throw new Error(`dev-login ${as}: ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return tok;
}

async function part2() {
  const owner = await M.User.findOne({ where: { email: 'owner@test.planq.kr' } });
  const member = await M.User.findOne({ where: { email: 'member1@test.planq.kr' } });
  const tag = crypto.randomBytes(3).toString('hex');
  const biz = await M.Business.create({ name: `[확인용] 나라 검산 ${tag}`, slug: `country-check-${tag}`, owner_id: owner.id });
  const ids = [];
  let project = null;
  try {
    await M.BusinessMember.create({ business_id: biz.id, user_id: owner.id, role: 'owner' });
    await M.BusinessMember.create({ business_id: biz.id, user_id: member.id, role: 'member' });
    const cl = await M.Client.create({ business_id: biz.id, display_name: '검산고객', is_business: true, biz_name: '검산상사', status: 'managed' });
    project = await M.Project.create({ business_id: biz.id, name: `[확인용] 나라 ${tag}`, owner_user_id: owner.id });
    let seq = 0;
    const mk = async (o) => {
      const i = await M.Invoice.create({ business_id: biz.id, client_id: cl.id, project_id: project.id, invoice_number: `CTRY-${tag}-${++seq}`, title: '검산 청구', status: 'paid', currency: 'KRW', vat_rate: 0.1, subtotal: 1000, tax_amount: 100, grand_total: 1100, total_amount: 1000, created_by: owner.id, issued_at: new Date(), paid_at: new Date(), share_token: crypto.randomBytes(16).toString('hex'), ...o });
      ids.push(i.id); return i;
    };
    const a = await mk({ receipt_type: 'none' });
    const b = await mk({ receipt_type: 'tax_invoice', tax_invoice_status: 'pending' });
    const done = await mk({ receipt_type: 'tax_invoice', tax_invoice_status: 'issued', tax_invoice_external_id: 'NTS-1', tax_invoice_issued_at: new Date() });
    const stage = await M.ProjectStage.create({ project_id: project.id, order_index: 0, kind: 'tax_invoice', label: '세금계산서', status: 'completed', completed_at: new Date() }).catch((e) => { console.log('단계 만들기 실패', e.message); return null; });

    const tok = await login('owner', 6); const mtok = await login('member', 6);
    const call = async (method, url, body, t = tok) => {
      const r = await fetch(`${BASE}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { s: r.status, j: await r.json().catch(() => ({})) };
    };
    const rows = async () => { const r = await call('GET', `/api/invoices/${biz.id}/receipts-due`); return (r.j.data || []).map((x) => `${x.status}`).sort(); };
    const legal = (body, t) => call('PUT', `/api/businesses/${biz.id}/legal`, body, t);
    const cput = (body, t) => call('PUT', `/api/clients/${biz.id}/${cl.id}`, body, t);

    const scope = async () => (await call('GET', `/api/invoices/${biz.id}/receipt-scope`)).j.data;
    check('증빙 탭 — 처음은 보임', await scope(), { applicable: true, visible: true, ask_country: false });
    await biz.update({ default_currency: 'USD' });
    check('달러 회사 — 나라를 묻는다', (await scope()).ask_country, true);
    await biz.update({ default_currency: 'KRW' });
    check('처음(나라 모름) — 발행 필요 2 · 발행 1', await rows(), ['issued', 'pending', 'pending']);
    check('멤버는 회사 나라 403', (await legal({ tax_country: 'MY' }, mtok)).s, 403);
    check('없는 나라 400', [(await legal({ tax_country: 'XX' })).s, (await cput({ country: 'ZZ' })).s, (await cput({ country: '' })).s], [400, 400, 400]);
    check('한국 고르기 — 묻지 않고 저장', [(await legal({ tax_country: 'kr' })).s, (await M.Business.findByPk(biz.id)).tax_country, await rows()], [200, 'KR', ['issued', 'pending', 'pending']]);

    // 고객 → 해외
    let r = await cput({ country: 'US' });
    check('고객 해외 — 수를 묻는다', [r.s, r.j.code, r.j.impact], [409, 'receipt_impact', { removed: 2, added: 0 }]);
    check('409 뒤 저장 안 됨', (await M.Client.findByPk(cl.id)).country, 'KR');
    check('다른 수로는 저장 안 됨', (await cput({ country: 'US', receipt_impact_confirmed: { removed: 1, added: 0 } })).s, 409);
    r = await cput({ country: 'us', receipt_impact_confirmed: { removed: 2, added: 0 } });
    check('확인하고 저장', [r.s, r.j.data && r.j.data.country], [200, 'US']);
    const sale = await call('GET', `/api/sale/${biz.id}/clients/${cl.id}`);
    check('고객 상세에 나라', [sale.s, sale.j.data?.billing?.country], [200, 'US']);
    check('해외 고객 — 발행된 것만', await rows(), ['issued']);
    const detail = async (i) => (await call('GET', `/api/invoices/${biz.id}/${i.id}`)).j.data?.receipt_kind;
    check('상세 판정', [await detail(a), await detail(b), await detail(done)], [null, null, 'tax']);
    const list = (await call('GET', `/api/invoices/${biz.id}`)).j.data || [];
    check('목록 판정', [a, b, done].map((x) => list.find((i) => i.id === x.id)?.receipt_kind), [null, null, 'tax']);
    const pub = await call('GET', `/api/invoices/public/${b.share_token}`, null, null);
    check('공개 — 신청 칸 없음', [pub.j.data?.receipt?.applicable, pub.j.data?.receipt?.receipt_kind], [false, null]);
    const req = await call('POST', `/api/invoices/public/${b.share_token}/receipt-request`, { biz_type: 'individual', cr_identifier: '01012345678' }, null);
    check('공개 신청 400', [req.s, req.j.message, (await M.Invoice.findByPk(b.id)).receipt_type], [400, 'receipt_not_applicable', 'tax_invoice']);
    const made = await call('POST', `/api/invoices/${biz.id}`, { title: '해외 새 청구', client_id: cl.id, currency: 'KRW', receipt_type: 'tax_invoice', items: [{ description: 'x', quantity: 1, unit_price: 100 }] });
    if (made.j.data?.id) ids.push(made.j.data.id);
    check('해외 고객 새 청구서 — 의향 none 으로 저장', [made.s < 300, made.j.data?.receipt_type], [true, 'none']);
    const copied = await call('POST', `/api/invoices/${biz.id}/${b.id}/duplicate`, {});
    const cp = copied.j.data?.id || copied.j.data?.invoice?.id; if (cp) ids.push(cp);
    check('복사도 none', cp ? (await M.Invoice.findByPk(cp)).receipt_type : `복사 실패 ${copied.s} ${copied.j.message}`, 'none');
    if (stage) { await new Promise((ok) => setTimeout(ok, 800)); check('완료였던 단계는 그대로 완료', (await M.ProjectStage.findByPk(stage.id)).status, 'completed'); }
    await M.InvoiceItem.destroy({ where: { invoice_id: [made.j.data?.id, cp].filter(Boolean) } });
    await M.Invoice.destroy({ where: { id: [made.j.data?.id, cp].filter(Boolean) }, force: true });

    r = await cput({ country: 'KR' });
    check('다시 국내 — 새로 오르는 수', [r.s, r.j.impact], [409, { removed: 0, added: 2 }]);
    check('국내로 저장', (await cput({ country: 'KR', receipt_impact_confirmed: r.j.impact })).s, 200);
    check('국내 고객 공개 신청은 됨', (await call('POST', `/api/invoices/public/${a.share_token}/receipt-request`, { biz_type: 'individual', cr_identifier: '01012345678' }, null)).s, 200);
    await a.update({ receipt_type: 'none', cash_receipt_status: 'none', receipt_profile: null });

    // 회사 → 해외
    r = await legal({ tax_country: 'MY' });
    check('회사 해외 — 수를 묻는다', [r.s, r.j.code, r.j.impact], [409, 'receipt_impact', { removed: 2, added: 0 }]);
    // 홈택스 파일에 담긴 줄
    const line = await M.TaxInvoiceExport.create({ business_id: biz.id, invoice_id: b.id, installment_id: null, open_key: `${b.id}:0`, batch_key: `chk-${tag}`, written_date: '2026-12-30', supply: 1000, vat: 100, receipt_code: '01', cells: [], created_by: owner.id });
    check('홈택스 파일에 담김 — 회사 409', [(r = await legal({ tax_country: 'MY', receipt_impact_confirmed: { removed: 2, added: 0 } })).s, r.j.code], [409, 'in_hometax_file']);
    check('홈택스 파일에 담김 — 고객 409', [(r = await cput({ country: 'US' })).s, r.j.code], [409, 'in_hometax_file']);
    check('홈택스 파일에 담김 — 개인으로 409', [(r = await cput({ is_business: false })).s, r.j.code], [409, 'in_hometax_file']);
    await line.destroy({ force: true });
    r = await legal({ tax_country: 'MY', receipt_impact_confirmed: { removed: 2, added: 0 } });
    check('회사 해외 저장', [r.s, r.j.data?.tax_country], [200, 'MY']);
    check('해외 회사 — 발행된 것만', await rows(), ['issued']);
    check('증빙 탭 — 발행 이력이 있어 보임', await scope(), { applicable: false, visible: true, ask_country: false });
    await done.update({ tax_invoice_status: 'none', tax_invoice_external_id: null });
    check('증빙 탭 — 이력 없으면 숨김', (await scope()).visible, false);
    await done.update({ tax_invoice_status: 'issued', tax_invoice_external_id: 'NTS-1' });
    check('고객 상세 — 우리 회사가 해외', (await call('GET', `/api/sale/${biz.id}/clients/${cl.id}`)).j.data?.billing?.seller_foreign, true);
    check('상세 — 막힌 까닭', (await call('GET', `/api/invoices/${biz.id}/${b.id}`)).j.data?.receipt_country_block, 'seller_foreign');
    check('남(로그인 없음) 은 못 읽음', (await call('GET', `/api/invoices/${biz.id}/receipt-scope`, null, null)).s, 401);
    const todo = await call('GET', `/api/dashboard/todo?business_id=${biz.id}`);
    check('확인 필요에 세금계산서 0', [todo.s, JSON.stringify(todo.j).includes('"tax_invoice"')], [200, false]);
    const tx = await call('GET', `/api/projects/${project.id}/transactions`);
    check('프로젝트 거래 열림', tx.s, 200);
    const tb = await call('PATCH', `/api/invoices/${biz.id}/${b.id}/receipt-timing`, { mode: 'before_payment' });
    check('발행 시점 문 400', tb.s, 400);
    warns.length = 0;
    await require(path.join(BE, 'services/accountingExport')).buildAccountingFile(biz.id, { from: '2026-12-01', to: '2027-02-28', lang: 'ko' }).catch((e) => console.log('엑셀', e.message));
    const E = require(path.join(BE, 'services/projectStageEngine'));
    await E.computeNextAction(project.id); await E.onInvoiceChanged(b.id);
    await R.fetchReceiptRows(M, { business_id: biz.id });
    check('서비스 경로 — 안 붙인 곳 0', warns, []);
    check('나라 저장 안 함(다른 칸만)', [(await legal({ representative: '김검산' })).s, (await M.Business.findByPk(biz.id)).tax_country], [200, 'MY']);
    r = await legal({ tax_country: '' });
    check('비우기 — 오르는 수를 묻는다', [r.s, r.j.impact], [409, { removed: 0, added: 2 }]);
  } finally {
    await M.TaxInvoiceExport.destroy({ where: { business_id: biz.id }, force: true }).catch(() => {});
    await M.InvoiceItem.destroy({ where: { invoice_id: ids } });
    await M.Invoice.destroy({ where: { business_id: biz.id }, force: true });
    if (project) { await M.ProjectStage.destroy({ where: { project_id: project.id } }); await M.Project.destroy({ where: { id: project.id }, force: true }).catch((e) => console.log('정리', e.message)); }
    await M.Client.destroy({ where: { business_id: biz.id }, force: true }).catch((e) => console.log('정리', e.message));
    await M.BusinessMember.destroy({ where: { business_id: biz.id }, force: true });
    await M.Business.destroy({ where: { id: biz.id }, force: true }).catch((e) => console.log('정리', e.message));
  }
}

(async () => {
  part1();
  await part2();
  console.log(`통과 ${pass} · 실패 ${fail}`);
  await require(path.join(BE, 'config/database')).sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
