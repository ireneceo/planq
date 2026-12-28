#!/usr/bin/env node
// 홈택스 일괄발급 엑셀 · 회계용 엑셀 검산 (2026-12-28 · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md §6 사례 15건 + 실호출)
//   A. 임시 워크스페이스를 만들어 사례 값을 넣고 서비스로 계산 → 끝에 전부 지운다(개발 DB 에서만 돈다).
//   B. 시험 워크스페이스(ws 6)에 실제 HTTP(3003) — 권한·묶음 만들기·번호 적기·풀기.
//   사용: node scripts/check-hometax-bulk.js            (--keep = 파일을 $OUT 폴더에 남긴다)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const BE = path.join(__dirname, '../dev-backend');
require(path.join(BE, 'node_modules/dotenv')).config({ path: path.join(BE, '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만 돕니다'); process.exit(2); }
const M = require(path.join(BE, 'models'));
const H = require(path.join(BE, 'services/hometaxBulk'));
const { buildAccountingFile } = require(path.join(BE, 'services/accountingExport'));
const { splitTax } = require(path.join(BE, 'services/taxCalc'));
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const OUT = process.env.OUT || null;

let pass = 0; let fail = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, got, want) {
  const ok = same(got, want);
  if (ok) pass += 1; else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `\n     나온 값 ${JSON.stringify(got)}\n     바른 값 ${JSON.stringify(want)}`}`);
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

async function part1() {
  const owner = await M.User.findOne({ where: { email: 'owner@test.planq.kr' } });
  const tag = crypto.randomBytes(3).toString('hex');
  const biz = await M.Business.create({ name: `[확인용] 홈택스 검산 ${tag}`, slug: `hometax-check-${tag}`, owner_id: owner.id, legal_name: '검산 주식회사', tax_id: '123-45-67890', representative: '김검산', address: '서울 성동구', biz_type: '서비스', biz_item: '디자인', email: 'tax@check.example' });
  const other = await M.Business.create({ name: `[확인용] 홈택스 검산 다른 곳 ${tag}`, slug: `hometax-check2-${tag}`, owner_id: owner.id });
  const invIds = [];
  try {
    const client = (over = {}) => M.Client.create({ business_id: biz.id, display_name: '검산고객', is_business: true, country: 'KR', biz_name: '검산상사', biz_ceo: '이고객', biz_tax_id: '211-87-03118', biz_type: '도매', biz_item: '문구', biz_address: '부산', tax_invoice_email: 'buyer@check.example', ...over });
    const cl = await client();
    let seq = 0;
    const invoice = async (o, items = [['작업', o.subtotal]], insts = []) => {
      const inv = await M.Invoice.create({ business_id: biz.id, client_id: cl.id, invoice_number: `CHK-${tag}-${++seq}`, title: '검산 청구', status: 'paid', receipt_type: 'tax_invoice', currency: 'KRW', vat_rate: 0.1, total_amount: o.subtotal, created_by: owner.id, issued_at: '2026-12-01T01:00:00Z', paid_at: '2026-12-15T01:00:00Z', installment_mode: insts.length ? 'split' : 'single', ...o });
      invIds.push(inv.id);
      let i = 0;
      for (const [description, amount] of items) await M.InvoiceItem.create({ invoice_id: inv.id, description, quantity: 1, unit_price: amount, amount, sort_order: i++ });
      let n = 0;
      for (const [label, amount] of insts) await M.InvoiceInstallment.create({ invoice_id: inv.id, installment_no: ++n, label, percent: 33.33, amount, status: 'paid', paid_at: '2026-12-15T01:00:00Z' });
      return inv;
    };
    const unitsOf = async (inv) => (await H.loadUnits(biz.id, { onlyInvoiceIds: [inv.id] })).units;
    const cellsOf = async (inv, i = 0) => {
      const { supplier, units } = await H.loadUnits(biz.id, { onlyInvoiceIds: [inv.id] });
      const u = units[i];
      return H.cellsOf({ row: u.row, inv: u.inv, supplier, buyer: u.buyer, writtenDate: u.default_date });
    };
    const make = (list, over = {}) => H.createBatch(biz.id, owner.id, {
      units: list.map((u) => ({ invoice_id: u.row.invoice_id, installment_id: u.row.installment_id })),
      confirmed: { count: list.length, supply_total: list.reduce((a, u) => a + Number(u.row.supply), 0), vat_total: list.reduce((a, u) => a + Number(u.row.vat), 0) }, ...over,
    });
    const pick = (c, ...ix) => ix.map((i) => c[i]);

    // 1
    const i1 = await invoice({ subtotal: 1000000, tax_amount: 100000, grand_total: 1100000 });
    let c = await cellsOf(i1);
    check('1 단건 세금 별도', pick(c, 0, 1, 2, 10, 19, 20, 22, 27, 28, 58), ['01', '20261215', '1234567890', '2118703118', '1000000', '100000', '15', '1000000', '100000', '01']);
    check('1 필수 칸이 모두 찼다', [0, 1, 2, 4, 5, 10, 12, 13, 19, 20, 22, 27, 28, 58].filter((k) => !c[k]), []);
    // 2
    const i2 = await invoice({ subtotal: 909091, tax_amount: 90909, grand_total: 1000000, tax_mode: 'inclusive' }, [['가', 500000], ['나', 300000], ['다', 200000]]);
    c = await cellsOf(i2);
    check('2 세금 포함 3줄', pick(c, 19, 20, 27, 28, 35, 36, 43, 44, 47), ['909091', '90909', '454546', '45454', '272727', '27273', '181818', '18182', '']);
    // 3
    const i3 = await invoice({ subtotal: 1000000, tax_amount: 100000, grand_total: 1100000 }, undefined, [['선금', 366667], ['중도금', 366667], ['잔금', 366666]]);
    const u3 = (await unitsOf(i3)).sort((a, b) => a.row.installment_no - b.row.installment_no);
    const want3 = [[333334, 33333], [333334, 33333], [333332, 33334]];
    check('3 분할 3회 — 마지막 회차가 차이 흡수', u3.map((u) => [u.row.supply, u.row.vat]), want3);
    const naive = [366667, 366667, 366666].map((a) => { const s = splitTax({ amount: a, rate: 0.1, mode: 'inclusive' }); return [s.subtotal, s.tax]; });
    check('3 (양성 대조) 흡수를 끈 값은 이 검사가 틀리다고 한다', same(naive, want3), false);
    c = await cellsOf(i3, 0);
    check('3 회차 비고·품목 이름', [/CHK-.* [123]회차 (선금|중도금|잔금)$/.test(c[21]), /^검산 청구 \((선금|중도금|잔금)\)$/.test(c[23])], [true, true]);
    // 4
    const i4 = await invoice({ subtotal: 1000, tax_amount: 100, grand_total: 1100, paid_at: '2026-12-31T15:30:00Z' });
    await M.InvoicePayment.create({ invoice_id: i4.id, amount: 1100, method: 'bank_transfer', paid_at: '2026-12-31T15:30:00Z' });
    check('4 한국 날짜로 넘어간 입금', (await cellsOf(i4))[1], '20270101');
    // 5
    const i5 = await invoice({ subtotal: 5000, tax_amount: 500, grand_total: 5500 }, ['로고', '명함', '봉투', '배너', '간판'].map((n) => [n, 1000]));
    c = await cellsOf(i5);
    check('5 품목 5개 → 한 줄', pick(c, 23, 27, 28, 31, 39, 47), ['로고 외 4건', '5000', '500', '', '', '']);
    // 6·7·8
    const reason = async (inv) => (await unitsOf(inv)).map((u) => u.reason);
    check('6 세율 0', await reason(await invoice({ subtotal: 1000, tax_amount: 0, grand_total: 1000, vat_rate: 0 })), ['zero_rate']);
    const i7 = await invoice({ subtotal: 100, tax_amount: 10, grand_total: 110, currency: 'USD' });
    check('7 외화', await reason(i7), ['foreign_currency']);
    const noId = await client({ biz_tax_id: null }); const id9 = await client({ biz_tax_id: '123-45-6789' }); const id10 = await client({ biz_tax_id: '123-45-67890' });
    const amt = { subtotal: 1000, tax_amount: 100, grand_total: 1100 };
    check('8 번호 없음/9자리', [await reason(await invoice({ ...amt, client_id: noId.id })), await reason(await invoice({ ...amt, client_id: id9.id }))], [['no_tax_id'], ['no_tax_id']]);
    check('8 하이픈 번호 → 숫자 10자리', (await cellsOf(await invoice({ ...amt, client_id: id10.id })))[10], '1234567890');
    check('8 대표자 없음', await reason(await invoice({ ...amt, client_id: (await client({ biz_ceo: null })).id })), ['no_ceo']);
    check('8 합이 안 맞음', await reason(await invoice({ subtotal: 1000, tax_amount: 100, grand_total: 1200 })), ['amount_mismatch']);
    // 9
    const u1 = await unitsOf(i1);
    const two = await Promise.all([code(make(u1)), code(make(u1))]);
    check('9 동시에 두 번 — 한쪽만', two.sort(), ['already_exported', 'ok']);
    // 9-b 발행 방식을 바꿔 같은 돈이 다른 열쇠로 또 담기지 않나 (Fable 차단 B1 — 양쪽 방향)
    const setMode = (inv, mode) => M.Invoice.update({ meta: { receipt_issue: { mode, by: 'issuer', at: new Date().toISOString() } } }, { where: { id: inv.id } });
    const amt2 = { subtotal: 1000000, tax_amount: 100000, grand_total: 1100000 };
    const two2 = [['선금', 550000], ['잔금', 550000]];
    const ia = await invoice(amt2, undefined, two2); await setMode(ia, 'per_installment');
    const ua = await unitsOf(ia);
    check('9b 회차 하나 담기', await code(make([ua[0]])), 'ok');
    check('9b 다른 회차는 담을 수 있다', (await unitsOf(ia)).map((u) => u.reason), ['already_exported', null]);
    await setMode(ia, 'once');
    const ua1 = await unitsOf(ia);
    check('9b 회차가 담긴 뒤 총액은 못 담는다', [ua1.map((u) => u.reason), await code(make(ua1))], [['already_exported'], 'already_exported']);
    const ib = await invoice(amt2, undefined, two2); await setMode(ib, 'once');
    const ub = await unitsOf(ib);
    check('9b 총액 담기', [ub.length, await code(make(ub))], [1, 'ok']);
    await setMode(ib, 'per_installment');
    const ub1 = await unitsOf(ib);
    check('9b 총액이 담긴 뒤 회차는 못 담는다', [ub1.map((u) => u.reason), await code(make([ub1[0]]))], [['already_exported', 'already_exported'], 'already_exported']);
    check('9b 작성일자 하한', await code(make(ub1, { written_date: '1900-01-01' })), 'old_date');
    check('운영은 우리 회사만 — 시험 회사 닫힘 · 개발은 열림', [await H.isOpenFor(biz.id, true), await H.isOpenFor(biz.id, false)], [false, true]);
    const adminBiz = await M.Business.findOne({ include: [{ model: M.User, as: 'owner', required: true, where: { platform_role: 'platform_admin' }, attributes: ['id'] }] });
    if (adminBiz) check('운영은 우리 회사만 — 플랫폼 관리자 회사 열림', await H.isOpenFor(adminBiz.id, true), true);
    check('9 나중에 또', await code(make(u1)), 'already_exported');
    check('9 열린 줄 1개', await M.TaxInvoiceExport.count({ where: { business_id: biz.id, invoice_id: i1.id, open_key: `${i1.id}:0` } }), 1);
    check('9 섞이면 전부 안 담는다', [await code(make([...(await unitsOf(i2)), ...u1])), await reason(i2)], ['already_exported', [null]]);
    // 10
    const i10 = await invoice({ ...amt, status: 'sent', paid_at: null, sent_at: '2026-12-20T01:00:00Z', meta: { receipt_timing: { mode: 'before_payment', by: 'issuer' } } });
    c = await cellsOf(i10);
    check('10 결제 전 발행', pick(c, 1, 58), [today.replace(/-/g, ''), '02']);
    // 11
    const long = await client({ biz_name: '가'.repeat(40) });
    c = await cellsOf(await invoice({ ...amt, client_id: long.id }));
    check('11 상호 70바이트', c[12], '가'.repeat(35));
    check('11 홀수 경계에서 글자가 안 깨진다', H.cutBytes('a' + '가'.repeat(3), 6), 'a가가');
    // 12
    const b2 = await make(await unitsOf(i2));
    const before = (await H.listBatches(biz.id)).find((b) => b.batch_key === b2.batch_key).lines[0];
    await i2.update({ status: 'canceled' });
    const after = (await H.listBatches(biz.id)).find((b) => b.batch_key === b2.batch_key).lines[0];
    check('12 취소하면 «달라짐» · 후보에서 빠짐', [before.state, after.state, (await unitsOf(i2)).length], ['waiting', 'changed', 0]);
    check('12 달라진 줄은 다시 받은 파일에 안 들어간다', await code(H.batchFile(biz.id, b2.batch_key)), 'nothing_waiting');
    await i2.destroy().catch(() => null);
    // 금액이 바뀌었으면·확인 값이 다르면·날짜
    const u5 = await unitsOf(i5);
    check('확인한 합과 다르면', await code(make(u5, { confirmed: { count: 1, supply_total: 1, vat_total: 1 } })), 'changed');
    check('미래·없는 날짜', [await code(make(u5, { written_date: '2099-01-01' })), await code(make(u5, { written_date: '2026-02-30' }))], ['future_date', 'invalid_date']);
    check('0건·101건', [await code(make([])), await code(H.createBatch(biz.id, owner.id, { units: Array.from({ length: 101 }, (_, i) => ({ invoice_id: i + 1 })) }))], ['unit_count', 'unit_count']);
    // 품목 이름·상호가 수식 글자로 시작
    c = await cellsOf(await invoice({ ...amt }, [['=1+1 디자인', 1000]]));
    check('수식 글자 지움', c[23], '1+1 디자인');
    // 다른 워크스페이스
    check('다른 워크스페이스 묶음은 없음', [await code(H.batchFile(other.id, b2.batch_key)), await code(H.releaseLines(other.id, b2.batch_key, owner.id)), (await H.listBatches(other.id)).length], ['not_found', 'not_found', 0]);
    check('공급자 정보 빠짐', (await H.listCandidates(other.id)).supplier_missing, ['tax_id', 'legal_name', 'representative']);
    // 풀기 → 다시 담기
    const b5 = await make(u5);
    await H.releaseLines(biz.id, b5.batch_key, owner.id);
    check('풀면 다시 담을 수 있다', [await reason(i5), await code(make(await unitsOf(i5), { written_date: '2026-12-10' }))], [[null], 'ok']);
    const redo = (await H.listBatches(biz.id)).find((b) => b.lines[0].invoice_id === i5.id && b.open);
    check('모두 이 날짜로', redo.lines[0].written_date, '2026-12-10');

    // 13·15·4 — 회계용 엑셀
    const i13 = await invoice({ subtotal: 1000000, tax_amount: 100000, grand_total: 1100000, paid_amount: 1100000, due_date: '2026-12-31', title: '=HYPERLINK("x")', tax_invoice_status: 'issued', tax_invoice_external_id: 'NO-13', tax_invoice_issued_at: '2026-12-11T01:00:00Z' });
    await M.InvoicePayment.create({ invoice_id: i13.id, amount: 1100000, method: 'bank_transfer', paid_at: '2026-12-10T01:00:00Z', refunded_amount: 300000, refunded_at: '2027-01-05T01:00:00Z' });
    await M.ReceiptCorrection.create({ business_id: biz.id, invoice_id: i13.id, kind: 'tax', reason: 'cancel', corrected_no: 'NO-13C', written_at: '2027-01-03', amount_delta: -1100000 });
    const acc = async (from, to) => { const f = await buildAccountingFile(biz.id, { from, to }); return Object.fromEntries(f.sheets.map((s) => [s.name, s.rows.slice(1)]).concat([['buffer', f.buffer]])); };
    const dec = await acc('2026-12-01', '2026-12-31'); const jan = await acc('2027-01-01', '2027-01-31'); const all = await acc('2026-12-01', '2027-01-31');
    const payOf = (s, inv) => s['입금'].filter((r) => r[2] === inv.invoice_number).map((r) => [r[1], r[6]]);
    const net = (s, cur = 'KRW') => s['요약'].find((r) => r[1] === cur)[5];
    check('13 12월 입금', payOf(dec, i13), [['입금', 1100000]]);
    check('13 1월 환불', payOf(jan, i13), [['환불', -300000]]);
    check('13 두 달 합(사례 4의 1,100 포함)', [net(dec), net(jan), net(all)], [1100000, 1100 - 300000, 801100]);
    check('4 회계 엑셀 — 12월엔 없고 1월에', [payOf(dec, i4).length, payOf(jan, i4)], [0, [['입금', 1100]]]);
    check('15 정정 줄', jan['증빙'].map((r) => [r[0], r[2], r[8], r[9], r[10], r[11]]), [['2027-01-03', '정정', null, null, -1100000, 'NO-13C']]);
    check('지급기한 글자', dec['청구'].find((r) => r[1] === i13.invoice_number)[14], '2026-12-31');
    check('15 발행 줄(12월)', dec['증빙'].map((r) => [r[0], r[2], r[8], r[9], r[10], r[11]]), [['2026-12-11', '발행', 1000000, 100000, 1100000, 'NO-13']]);
    check('7 외화는 통화 줄 따로', dec['요약'].filter((r) => r[1] === 'USD').map((r) => r.slice(2, 5)), [[100, 10, 110]]);
    const expected = (await M.Invoice.findAll({ where: { business_id: biz.id, currency: 'KRW' } })).filter((i) => i.status !== 'canceled').reduce((a, i) => a + Number(i.grand_total), 0);
    check('요약 청구 합계 = DB 합', dec['요약'].find((r) => r[1] === 'KRW')[4], expected);
    check('제목이 수식으로 안 읽힌다', dec['청구'].find((r) => r[1] === i13.invoice_number)[5], '\'=HYPERLINK("x")');
    check('기간 거절', [await code(acc('2026-01-02', '2026-01-01')), await code(acc('2025-01-01', '2026-12-31')), await code(acc('x', '2026-12-31')), await code(acc('2026-01-01', '2027-01-01'))], ['invalid_range', 'range_too_long', 'invalid_range', 'ok']);

    // 14
    const lines = await M.TaxInvoiceExport.findAll({ where: { business_id: biz.id } });
    const bad = lines.flatMap((l) => l.cells.map((v, k) => [k, v])).filter(([k, v]) => typeof v !== 'string' || ([1, 2, 10, 19, 20, 27, 28, 35, 36, 43, 44].includes(k) && v !== '' && !/^\d+$/.test(v)));
    check('14 칸 59개 · 전부 글자 · 숫자 칸에 쉼표·점·하이픈 없음', [lines.length > 0, lines.every((l) => l.cells.length === 59), bad], [true, true, []]);
    if (OUT) {
      const file = await H.batchFile(biz.id, redo.batch_key);
      fs.writeFileSync(path.join(OUT, 'hometax.xlsx'), file.buffer); fs.writeFileSync(path.join(OUT, 'accounting.xlsx'), all.buffer);
      fs.writeFileSync(path.join(OUT, 'expect.json'), JSON.stringify({ cells: lines.filter((l) => l.batch_key === redo.batch_key).map((l) => l.cells), all: { ...all, buffer: undefined } }));
    }
  } finally {
    await M.TaxInvoiceExport.destroy({ where: { business_id: biz.id } });
    await M.ReceiptCorrection.destroy({ where: { business_id: biz.id } });
    for (const K of ['InvoicePayment', 'InvoiceInstallment', 'InvoiceItem']) await M[K].destroy({ where: { invoice_id: invIds } });
    await M.Invoice.destroy({ where: { id: invIds } });
    await M.Client.destroy({ where: { business_id: biz.id } });
    await M.Business.destroy({ where: { id: [biz.id, other.id] } });
  }
}

const b64u = (x) => Buffer.from(x).toString('base64url');
async function login(as, ws) {
  const p = b64u(JSON.stringify({ as, scope: { ws }, exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  const r = await fetch(`${BASE}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}` }) });
  const j = await r.json();
  const tok = j.data && (j.data.accessToken || j.data.access_token || j.data.token);
  if (!tok) throw new Error(`dev-login ${as}: ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return async (m, url, body) => {
    const x = await fetch(BASE + url, { method: m, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const ct = x.headers.get('content-type') || '';
    return { status: x.status, type: ct, cd: x.headers.get('content-disposition'), body: ct.includes('json') ? await x.json() : Buffer.from(await x.arrayBuffer()) };
  };
}
async function part2() {
  const WS = 6;
  const biz = await M.Business.findByPk(WS);
  const oldTax = biz.tax_id;
  if (!oldTax) await biz.update({ tax_id: '123-45-67890' });
  const own = await login('owner', WS); const mem = await login('member', WS); const cli = await login('client', WS);
  const u = `/api/invoices/${WS}`;
  const tag = crypto.randomBytes(3).toString('hex');
  const cl = await M.Client.create({ business_id: WS, display_name: `hometax-http-${tag}`, is_business: true, country: 'KR', biz_name: '실호출상사', biz_ceo: '박실호', biz_tax_id: '211-87-03118' });
  const inv = await M.Invoice.create({ business_id: WS, client_id: cl.id, invoice_number: `HTX-${tag}`, title: '실호출', status: 'paid', receipt_type: 'tax_invoice', currency: 'KRW', vat_rate: 0.1, total_amount: 10000, subtotal: 10000, tax_amount: 1000, grand_total: 11000, paid_amount: 11000, issued_at: new Date(), paid_at: new Date(), created_by: biz.owner_id });
  await M.InvoiceItem.create({ invoice_id: inv.id, description: '실호출 품목', quantity: 1, unit_price: 10000, amount: 10000 });
  try {
    const cand = await own('GET', `${u}/exports/hometax/candidates`);
    const mine = cand.body.data.units.find((x) => x.invoice_id === inv.id);
    check('실호출 후보', [cand.status, mine && mine.supply, mine && mine.reason], [200, 10000, null]);
    const body = { units: [{ invoice_id: inv.id, installment_id: null }], confirmed: { count: 1, supply_total: 10000, vat_total: 1000 } };
    const made = await own('POST', `${u}/exports/hometax`, body);
    const key = made.body.data.batch_key;
    const again = await own('POST', `${u}/exports/hometax`, body);
    check('실호출 만들기·또 만들기', [made.status, again.status, again.body.code], [200, 409, 'already_exported']);
    const file = await own('GET', `${u}/exports/hometax/${key}/file`);
    check('실호출 파일', [file.status, file.body.slice(0, 2).toString(), file.cd], [200, 'PK', `attachment; filename="hometax-bulk-${key}.xlsx"`]);
    const acc = await own('GET', `${u}/exports/accounting.xlsx?from=${today}&to=${today}`);
    const accBad = await own('GET', `${u}/exports/accounting.xlsx?from=${today}&to=2020-01-01`);
    check('실호출 회계용', [acc.status, acc.body.slice(0, 2).toString(), accBad.status, accBad.body.code], [200, 'PK', 400, 'invalid_range']);
    const doors = [['GET', `${u}/exports/accounting.xlsx?from=${today}&to=${today}`], ['GET', `${u}/exports/hometax/candidates`], ['GET', `${u}/exports/hometax`], ['POST', `${u}/exports/hometax`, body], ['GET', `${u}/exports/hometax/${key}/file`], ['POST', `${u}/exports/hometax/${key}/release`, {}]];
    const st = async (who, list) => { const o = []; for (const d of list) o.push((await who(...d)).status); return o; };
    check('멤버 6문 403', await st(mem, doors), [403, 403, 403, 403, 403, 403]);
    check('고객 6문 403', await st(cli, doors), [403, 403, 403, 403, 403, 403]);
    check('로그인 없이 401', (await fetch(`${BASE}${u}/exports/hometax`)).status, 401);
    const own7 = await login('owner', 7);
    check('다른 워크스페이스로 묶음 부르기 404', [(await own7('GET', `/api/invoices/7/exports/hometax/${key}/file`)).status, (await own7('POST', `/api/invoices/7/exports/hometax/${key}/release`, {})).status], [404, 404]);
    const mark = await own('POST', `${u}/${inv.id}/mark-tax-invoice`, { tax_invoice_no: 'HTX-NO-1', notify_customer: false });
    const lst = (await own('GET', `${u}/exports/hometax`)).body.data.find((b) => b.batch_key === key);
    check('번호 적으면 «발행됨»', [mark.status, lst.lines[0].state, lst.lines[0].issued_no, lst.open], [200, 'issued', 'HTX-NO-1', false]);
    const again2 = await own('GET', `${u}/exports/hometax/${key}/file`);
    const rel = await own('POST', `${u}/exports/hometax/${key}/release`, {});
    check('발행된 줄은 다시 받기·풀기 안 됨', [again2.status, again2.body.code, rel.status], [409, 'nothing_waiting', 409]);
    const bd = await own('GET', `${u}/${inv.id}/tax-breakdown`);
    check('발행 내역 창(함수 옮김) 그대로', [bd.body.data.items.map((i) => [i.supply, i.vat]), bd.body.data.amounts], [[[10000, 1000]], { supply: 10000, vat: 1000, vat_rate: 0.1, total: 11000 }]);
    await new Promise((r) => setTimeout(r, 500));
    // 파일에 담긴 청구서는 발행 방식을 못 바꾼다 → 풀면 다시 바꿀 수 있다 (분할로 바꿔 놓고 확인)
    await M.Invoice.update({ tax_invoice_status: 'none', tax_invoice_external_id: null, tax_invoice_issued_at: null, installment_mode: 'split', meta: { receipt_issue: { mode: 'once', by: 'issuer', at: new Date().toISOString() } } }, { where: { id: inv.id } });
    const pm = () => own('PATCH', `${u}/${inv.id}/receipt-issue-mode`, { mode: 'per_installment' });
    const lockd = await pm();
    await M.TaxInvoiceExport.update({ open_key: null, released_at: new Date() }, { where: { invoice_id: inv.id } });
    const free = await pm();
    check('파일에 담긴 동안 발행 방식 잠금 · 풀면 열림', [lockd.status, lockd.body.locked_reason, free.status], [409, 'in_hometax_file', 200]);
    const aud = await M.AuditLog.findAll({ where: { business_id: WS, action: ['invoice.hometax_export', 'invoice.accounting_export', 'invoice.hometax_export_download'] }, order: [['id', 'DESC']], limit: 5, attributes: ['action'] });
    check('감사 기록 3종', [...new Set(aud.map((a) => a.action))].sort(), ['invoice.accounting_export', 'invoice.hometax_export', 'invoice.hometax_export_download']);
  } finally {
    const { sequelize } = M.Invoice;
    await M.TaxInvoiceExport.destroy({ where: { invoice_id: inv.id } });
    await M.InvoiceItem.destroy({ where: { invoice_id: inv.id } });
    await sequelize.query('DELETE FROM bill_events WHERE entity_type = ? AND entity_id = ?', { replacements: ['invoice', inv.id] }).catch(() => null);
    await inv.destroy(); await cl.destroy();
    if (!oldTax) await biz.update({ tax_id: oldTax });
  }
}

(async () => {
  try { await part1(); await part2(); } catch (e) { fail += 1; console.error('FAIL 중단', e); }
  console.log(`\n${fail ? 'FAIL' : 'PASS'} 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
