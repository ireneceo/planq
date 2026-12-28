#!/usr/bin/env node
// 비용 · 매입 가져오기 · 입금 대조 검산 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §11 사례 59건 + 양성 대조)
//   임시 워크스페이스를 만들어 서비스와 실제 HTTP(3003)로 돌리고 끝에 전부 지운다. 개발 DB 에서만 돈다.
//   사용: node scripts/check-expense-bank.js
const path = require('path');
const crypto = require('crypto');
const BE = path.join(__dirname, '../dev-backend');
require(path.join(BE, 'node_modules/dotenv')).config({ path: path.join(BE, '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만 돕니다'); process.exit(2); }
const jwt = require(path.join(BE, 'node_modules/jsonwebtoken'));
const M = require(path.join(BE, 'models'));
const L = require(path.join(BE, 'services/expenseLedger'));
const T = require(path.join(BE, 'services/tableImport'));
const B = require(path.join(BE, 'services/bankMatch'));
const stats = require(path.join(BE, 'services/stats'));
const { buildXlsx } = require(path.join(BE, 'services/xlsxWriter'));
const { todayInTz, addDaysStr } = require(path.join(BE, 'utils/datetime'));
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';

let pass = 0; let fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass += 1; else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `\n     나온 값 ${JSON.stringify(got)}\n     바른 값 ${JSON.stringify(want)}`}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TODAY = todayInTz('Asia/Seoul');
const D = (n) => addDaysStr(TODAY, n);
const digits = (s) => s.replace(/-/g, '');

function amounts() {
  const s = (total, o = {}) => { const r = L.splitTotal({ total, ...o }); return r && [r.supply, r.vat]; };
  check('1 11,000 포함', s(11000, { vatIncluded: true }), [10000, 1000]);
  check('2 10,000 포함', s(10000, { vatIncluded: true }), [9091, 909]);
  check('3 1 포함', s(1, { vatIncluded: true }), [1, 0]);
  check('4 −11,000 포함', s(-11000, { vatIncluded: true }), [-10000, -1000]);
  check('5 10,000 부가세 없음', s(10000), [10000, 0]);
  check('6·7·8·9 거절', [s(0), s(10000, { vat: 12000 }), s(10000, { vat: -100 }), s(100.5)], [null, null, null, null]);
  const m3 = { amount: 3000000, cycle: 'monthly' };
  const a = (o, f, t) => Math.round(L.overheadAlloc([o], f, t));
  const dec = ['2026-12-01', '2026-12-31'];
  check('10 12월 한 달', a(m3, ...dec), 3000000);
  check('11 2월 한 달', a(m3, '2027-02-01', '2027-02-28'), 3000000);
  check('12 반 달', a(m3, '2026-12-01', '2026-12-15'), 1451613);
  const old = (f, t) => Math.round((3000000 / 30) * ((new Date(`${t} 23:59:59`) - new Date(`${f} 00:00:00`)) / 86400000));
  check('10~12 (양성 대조) 옛 식이면 틀린다고 나온다', [old(...dec) === 3000000, old('2027-02-01', '2027-02-28') === 3000000, old('2026-12-01', '2026-12-15') === 1451613], [false, false, false]);
  check('13 12-16 시작', a({ ...m3, starts_at: '2026-12-16' }, ...dec), 1548387);
  check('14 다음 달 시작', a({ ...m3, starts_at: '2027-01-01' }, ...dec), 0);
  check('15 지난달 끝', a({ ...m3, ends_at: '2026-11-30' }, ...dec), 0);
  check('16 12-10 끝', a({ ...m3, ends_at: '2026-12-10' }, ...dec), 967742);
  check('17 년', a({ amount: 12000000, cycle: 'yearly' }, ...dec), 1000000);
  check('18 분기·두 달 걸침', a({ amount: 900000, cycle: 'quarterly' }, '2026-11-16', '2026-12-15'), 295161);
}

function reading() {
  const bank = '예금주\t검산\n계좌\t123-456\n기간\t12월\n거래일시\t적요\t출금액\t입금액\t잔액\n2026.12.20 14:03:11\t0042링크\t0\t1,100,000\t5,000,000\n2026.12.21\t월세\t500,000\t0\t4,500,000\n';
  const r = B.parseDeposits(1, { text: bank });
  check('25 머리줄 4번째·입금 줄만', r.lines.map((l) => [l.date, l.time, l.amount, l.text]), [['2026-12-20', '14:03:11', 1100000, '0042링크']]);
  check('54 출금 줄은 응답에 없다', [r.skipped.withdrawal, JSON.stringify(r).includes('월세'), JSON.stringify(r).includes('5000000')], [1, false, false]);
  const odd = 'when\twho\tplus\n2026-12-20\t홍길동\t5000\n';
  const nm = B.parseDeposits(1, { text: odd });
  const mapped = B.parseDeposits(1, { text: odd, header_row: 0, mapping: { date: 0, text: [1], deposit: 2 } });
  check('26 모르는 칸 → 맞추면 읽힘', [nm.needs_mapping, mapped.lines.map((l) => [l.date, l.amount, l.text])], [true, [['2026-12-20', 5000, '홍길동']]]);
  check('27 금액 글', ['1,100,000원', '(5,000)', 'abc'].map((x) => T.parseAmount(x) ?? 'unreadable'), [1100000, -5000, 'unreadable']);
  check('28 날짜 글', ['2026.12.20 14:03:11', '20261220', '26.12.20', '2026년 12월 20일', '20261220140311', '2026-02-31'].map((x) => (T.parseDate(x) || {}).date || null), ['2026-12-20', '2026-12-20', null, '2026-12-20', '2026-12-20', null]);
  let e29 = null; try { B.parseDeposits(1, { file: Buffer.from('\xD0\xCF\x11\xE0 old xls', 'latin1') }); } catch (e) { e29 = e.code; }
  check('29 zip 아닌 파일', e29, 'unreadable_file');
  const two = B.parseDeposits(1, { text: '거래일자\t내용\t입금액\n2026-12-20\t홍길동\t5000\n2026-12-20\t홍길동\t5000\n' });
  check('55 똑같은 두 줄은 지문이 다르다', [two.lines.length, two.lines[0].bank_ref !== two.lines[1].bank_ref], [2, true]);
  const signed = B.parseDeposits(1, { text: '거래일자\t거래구분\t거래금액\t거래내용\n2026-12-20\t입금\t5000\tA사\n2026-12-20\t출금\t7000\tB사\n2026-12-20\t입금\t-3000\tC사\n' });
  check('거래금액 한 칸 + 구분', signed.lines.map((l) => l.amount), [5000]);
  const payer = B.parseDeposits(1, { text: '거래일자,입금자명,입금액\n2026-12-20,"에이,사","1,000"\n' });
  check('쉼표 표 · «입금자명» 을 금액 칸으로 안 읽음', payer.lines && payer.lines.map((l) => [l.amount, l.text]), [[1000, '에이,사']]);
}

function matching() {
  const day = '2026-12-20';
  const U = (seq, amount, o = {}) => ({ key: `${seq}${o.no ? `-${o.no}` : ''}`, client_key: o.client || `c${seq}`, seq, installment_no: o.no || null, names: o.names || ['링크솔루션'], amount, sent_on: o.sent || '2026-12-01', due_date: o.due || '2026-12-31' });
  const Ln = (text, amount, o = {}) => ({ bank_ref: o.ref || crypto.randomBytes(20).toString('hex'), date: o.date || day, time: '', amount, text });
  const go = (lines, units, paid = [], used = new Set()) => B.matchDeposits([].concat(lines), units, paid, used, '2026-12-28').map((l) => [l.result, ...l.units]);
  const u42 = [U('0042', 1100000)];
  check('35 번호+이름', go(Ln('0042링크솔루션', 1100000), u42), [['sure', '0042']]);
  check('36 이름만', go(Ln('링크솔루션', 1100000), u42), [['sure', '0042']]);
  check('37 번호 + 잘린 이름', go(Ln('0042링크솔', 1100000), u42), [['sure', '0042']]);
  check('38 잘린 이름만', go(Ln('링크솔', 1100000), u42), [['candidate', '0042']]);
  check('39 금액만', go(Ln('홍길동', 1100000), u42), [['candidate', '0042']]);
  const d40 = B.matchDeposits([Ln('0042링크솔루션', 1000000)], u42, [], new Set(), '2026-12-28')[0];
  check('40 금액 다름', [d40.result, d40.diff], ['amount_differs', -100000]);
  const twin = [U('0051', 550000, { client: 'k', names: ['김민수'], due: '2026-12-20' }), U('0049', 550000, { client: 'k', names: ['김민수'], due: '2026-12-10' })];
  check('41 같은 고객 같은 금액 2개 — 기한 빠른 순', go(Ln('김민수', 550000), twin), [['candidate', '0049', '0051']]);
  const A = { client: 'a', names: ['에이사'] };
  const split = [U('0044', 1100000, { ...A, no: 1 }), U('0044', 2200000, { ...A, no: 2 })];
  check('42 회차 번호', [go(Ln('0044-2에이사', 2200000), split), go(Ln('00442에이사', 2200000), split)], [[['sure', '0044-2']], [['sure', '0044-2']]]);
  check('43 묶음', go(Ln('0044에이사', 3300000), split), [['bundle', '0044-1', '0044-2']]);
  const S = (...n) => n.map((x) => U(`9${x}`, x, A));
  check('44 단건이 묶음보다 먼저', go(Ln('에이사', 300), S(100, 200, 300)), [['sure', '9300']]);
  const d45 = B.matchDeposits([Ln('에이사', 500)], S(100, 200, 300, 400), [], new Set(), '2026-12-28')[0];
  check('45 두 길이면 안 묶는다', [d45.result, d45.diff], ['amount_differs', null]);
  check('46 142 ≠ 0042', go(Ln('142홍길동', 1000), u42), [['none']]);
  check('48 발송 전 입금', go(Ln('0042링크솔루션', 1100000, { date: '2026-12-05' }), [U('0042', 1100000, { sent: '2026-12-10' })]), [['candidate', '0042']]);
  const dup = B.matchDeposits([Ln('0042링크솔루션', 1100000), Ln('링크솔루션', 1100000)], u42, [], new Set(), '2026-12-28');
  check('49 한 청구에 입금 2건', dup.map((l) => [l.result, l.duplicate]), [['candidate', true], ['candidate', true]]);
  const paid = [{ id: 1, date: day, amount: 550000, seq: '0048', installment_no: null, names: ['김민수'] }];
  check('51 손으로 이미 확인', go(Ln('김민수', 550000, { date: '2026-12-21' }), [], paid), [['paid']]);
  check('52 이미 결제된 입금은 다른 청구에 안 붙는다', go(Ln('김민수', 550000, { date: '2026-12-21' }), [twin[0]], paid), [['paid']]);
  check('50 이미 반영 (양성 대조: 지문을 모르면 다시 확실)', [go(Ln('0042링크솔루션', 1100000, { ref: 'x' }), u42, [], new Set(['x'])), go(Ln('0042링크솔루션', 1100000, { ref: 'x' }), u42)], [[['used']], [['sure', '0042']]]);
}

const tokenOf = (user) => jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '10m' });
function client(user) {
  const auth = { Authorization: `Bearer ${tokenOf(user)}` };
  const send = async (method, url, init) => { const r = await fetch(BASE + url, { method, ...init }); return { status: r.status, body: await r.json().catch(() => null) }; };
  return {
    json: (method, url, body) => send(method, url, { headers: { ...auth, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }),
    table: (url, fields, file) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); if (file) f.append('file', new Blob([file]), 'a.xlsx'); return send('POST', url, { headers: auth, body: f }); },
  };
}

async function live() {
  const user = (email) => M.User.findOne({ where: { email } });
  const [owner, member, cust] = await Promise.all(['owner@test.planq.kr', 'member1@test.planq.kr', 'client@test.planq.kr'].map(user));
  const tag = crypto.randomBytes(3).toString('hex');
  const biz = await M.Business.create({ name: `[확인용] 비용 검산 ${tag}`, slug: `expense-check-${tag}`, owner_id: owner.id, tax_id: '123-45-67890', default_currency: 'KRW' });
  const other = await M.Business.create({ name: `[확인용] 비용 검산 다른 곳 ${tag}`, slug: `expense-check2-${tag}`, owner_id: member.id });
  const { sequelize } = M.Invoice;
  const invIds = [];
  try {
    await M.BusinessMember.create({ business_id: biz.id, user_id: owner.id, role: 'owner', joined_at: new Date() });
    await M.BusinessMember.create({ business_id: biz.id, user_id: member.id, role: 'member', joined_at: new Date() });
    await M.BusinessMember.create({ business_id: other.id, user_id: member.id, role: 'owner', joined_at: new Date() });
    const custRow = await M.Client.create({ business_id: biz.id, user_id: cust.id, display_name: '고객', status: 'active' });
    const [own, mem, cli] = [owner, member, cust].map(client);
    const X = `/api/expenses/${biz.id}`; const I = `/api/invoices/${biz.id}`;
    const pc = await M.Project.create({ business_id: biz.id, name: `고객 ${tag}`, kind: 'client', status: 'active', owner_user_id: owner.id });
    const pi = await M.Project.create({ business_id: biz.id, name: `내부 ${tag}`, kind: 'internal', status: 'active', owner_user_id: owner.id });
    const foreign = await M.Project.create({ business_id: other.id, name: `남 ${tag}`, kind: 'client', status: 'active', owner_user_id: member.id });

    // ── A 비용 ──
    const base = { incurred_on: TODAY, category: 'supplies', vat_included: true };
    const c1 = await own.json('POST', X, { ...base, total_amount: 11000, vendor_name: '오피스' });
    check('실호출 비용 넣기', [c1.status, c1.body.data.supply_amount, c1.body.data.vat_amount], [201, 10000, 1000]);
    const bad = await Promise.all([{ total_amount: 0 }, { total_amount: 10000, vat_amount: 12000 }, { total_amount: 10000, vat_amount: -100 }, { total_amount: 100.5 }, { total_amount: 100, category: 'payroll' }, { total_amount: 100, project_id: foreign.id }, { total_amount: 100, incurred_on: D(40) }].map((o) => own.json('POST', X, { ...base, ...o })));
    check('6~9 · 모르는 분류 · 남의 프로젝트 · 먼 날짜 400', bad.map((r) => r.status), bad.map(() => 400));
    const up = await own.json('PUT', `${X}/${c1.body.data.id}`, { total_amount: 22000, vat_amount: 2000 });
    const got = await own.json('GET', `${X}?from=${TODAY}&to=${TODAY}`);
    check('실호출 고치기 → 다시 읽기', [up.status, got.body.data[0].total_amount, got.body.data[0].supply_amount, got.body.pagination.totals ? got.body.pagination.totals.counted_total : got.body.totals.counted_total], [200, 22000, 20000, 22000]);
    const del = await own.json('DELETE', `${X}/${c1.body.data.id}`);
    check('실호출 지우기', [del.status, await M.Expense.count({ where: { business_id: biz.id } })], [200, 0]);

    const E = (o) => M.Expense.create({ business_id: biz.id, incurred_on: TODAY, category: 'other', supply_amount: o.total_amount, currency: 'KRW', source: 'manual', ...o });
    const wipe = () => M.Expense.destroy({ where: { business_id: biz.id } });
    await E({ total_amount: 11000 }); await E({ total_amount: 22000, counted: false, exclude_reason: 'overhead' }); await E({ total_amount: 33000, currency: 'USD' });
    const P = { from: TODAY, to: TODAY, label: 'x' };
    check('20 뺀 줄·다른 통화는 안 센다', (await L.costSummary(biz.id, { ...P, home: 'KRW' })).total, 11000);
    await wipe();
    await E({ total_amount: 100, project_id: pc.id }); await E({ total_amount: 200, project_id: pi.id }); await E({ total_amount: 300 });
    const seg = async (segment) => (await L.costSummary(biz.id, { ...P, segment, home: 'KRW' })).total;
    const profitRow = (await stats.buildProfitTab(biz.id, P, 'client')).table.find((r) => Number(r.project_id ?? r.id) === Number(pc.id));
    check('21 세그먼트·수익성', [await seg('client'), await seg('internal'), await seg('all'), profitRow && profitRow.direct_cost], [400, 500, 600, 100]);
    await wipe();
    await E({ total_amount: 100 });
    let fin = await stats.buildFinanceTab(biz.id, P, 'all');
    check('22 매출 0', [fin.kpis.profit.value, fin.kpis.margin_pct.value], [-100, null]);
    await wipe();
    await E({ total_amount: 1, incurred_on: D(-2) }); await E({ total_amount: 10, incurred_on: D(-1) }); await E({ total_amount: 100 });
    check('23 기간 경계', (await L.costSummary(biz.id, { from: D(-2), to: D(-1), home: 'KRW' })).total, 11);

    // 고정비
    const oh = await own.json('POST', `${X}/overheads`, { name: '임대료', category: 'rent', amount: 3000000, cycle: 'monthly', starts_at: '2026-10-01' });
    const ohBad = await own.json('POST', `${X}/overheads`, { name: 'x', category: 'rent', amount: 1, cycle: 'monthly', starts_at: '2026-10-01', ends_at: '2026-09-01' });
    check('실호출 고정비 넣기·거꾸로 된 기간', [oh.status, ohBad.status, (await own.json('GET', `${X}/overheads`)).body.data.monthly_total], [201, 400, 3000000]);
    const mc = await L.monthlyCosts(biz.id, { months: L.monthsBack(TODAY, 12), home: 'KRW' });
    check('19 비용이 그 달에 들어간다', mc[TODAY.slice(0, 7)] - L.overheadAlloc([{ amount: 3000000, cycle: 'monthly', starts_at: '2026-10-01' }], `${TODAY.slice(0, 7)}-01`, TODAY) > 99.9, true);
    await wipe();
    const mc2 = await L.monthlyCosts(biz.id, { months: L.monthsBack('2026-12-31', 12), home: 'KRW' });
    check('19 12개월 추이', [Object.keys(mc).length, Object.values(mc2).map(Math.round)], [12, [0, 0, 0, 0, 0, 0, 0, 0, 0, 3000000, 3000000, 3000000]]);
    await E({ total_amount: 5000, category: 'meals' });
    const span = { from: D(-20), to: TODAY, label: 'x' };
    fin = await stats.buildFinanceTab(biz.id, span, 'all');
    const ov = await stats.buildOverviewTab(biz.id, span);
    check('24 개요 = 재무', [Math.round(ov.kpis.profit.value) === fin.kpis.profit.value, fin.kpis.total_cost.value > 5000], [true, true]);
    const f = async (c) => (await c.json('GET', `/api/stats/${biz.id}/finance?from=${span.from}&to=${span.to}`)).body.data;
    const [fo, fm] = [await f(own), await f(mem)];
    check('분류별 지출은 대표만', [fo.expenses_by_category.map((r) => r.category_label), !!fo.expenses_hidden, fm.expenses_by_category, fm.expenses_hidden, fm.insights.some((i) => i.code === 'finance_top_expense'), fo.kpis.total_cost.value === fm.kpis.total_cost.value], [['임대료', '비용 · 식대·접대'], false, [], true, false, true]);
    await wipe();

    // ── C 매입 ──
    const HEAD = ['작성일자', '승인번호', '발급일자', '전송일자', '공급자사업자등록번호', '종사업장번호', '상호', '대표자명', '공급받는자사업자등록번호', '종사업장번호', '상호', '대표자명', '합계금액', '공급가액', '세액', '품목명', '품목공급가액'];
    const row = (n, date, supply, vat, o = {}) => [date, `20261220410000${String(n).padStart(4, '0')}abcd${String(n).padStart(2, '0')}`, date, date, o.no || '211-87-03118', '', o.name || '김프리', '김', '123-45-67890', '', '우리', '대표', String(supply + vat), String(supply), String(vat), '작업', String(supply)];
    const tsv = (rows) => [['매입 전자세금계산서 목록'], HEAD, ...rows].map((r) => r.join('\t')).join('\n');
    const five = [1, 2, 3, 4, 5].map((n) => row(n, D(-10), n * 10000, n * 1000));
    const pv = async (rows) => (await own.table(`${X}/import/preview`, { text: tsv(rows) })).body.data;
    const ap = async (lines, over = {}) => (await own.json('POST', `${X}/import/apply`, { items: lines.filter((l) => l.action !== 'skip').map((l) => ({ ...l, ...over })) })).body.data;
    const p1 = await pv(five);
    check('30 미리보기는 안 쓴다 · 상호는 공급자 것', [p1.counts, p1.lines[0].vendor_name, p1.lines[0].vendor_biz_no, await M.Expense.count({ where: { business_id: biz.id } })], [{ new: 5, exists: 0, same_as_manual: 0 }, '김프리', '2118703118', 0]);
    const a1 = await ap(p1.lines);
    const p2 = await pv([...five, row(6, D(-9), 60000, 6000), row(7, D(-9), 70000, 7000)]);
    const a2 = await ap(p2.lines);
    const a3 = await ap(p1.lines);
    check('30 다시 올리면 새것만', [a1.created, p2.counts, a2.created, a3, await M.Expense.count({ where: { business_id: biz.id } })], [5, { new: 2, exists: 5, same_as_manual: 0 }, 2, { created: 0, excluded: 0, exists: 5, skipped: 0 }, 7]);
    await wipe();
    await E({ total_amount: 110000, supply_amount: 100000, vat_amount: 10000 });
    const p3 = await pv([row(1, D(-2), 100000, 10000), row(2, D(-2), 100000, 10000), row(3, D(-5), 100000, 10000)]);
    check('31 손 입력과 같아 보임(하나만 · 3일 밖은 아님)', p3.lines.map((l) => [l.status, l.action]), [['same_as_manual', 'skip'], ['new', 'add'], ['new', 'add']]);
    await wipe();
    const p4 = await pv([row(1, D(-2), -100000, -10000), row(2, D(-2), 0, 0)]);
    await ap(p4.lines);
    check('32·34 음수 저장 · 0원 건너뜀', [Number((await M.Expense.findOne({ where: { business_id: biz.id } })).total_amount), p4.skipped.zero, p4.lines.length], [-110000, 1, 1]);
    await wipe();
    const p5 = await pv([row(1, D(-3), 50000, 5000, { name: '클라우드' })]);
    const a5 = await ap(p5.lines, { action: 'overhead', category: 'software' });
    const p6 = await pv([row(2, D(-2), 50000, 5000, { name: '클라우드' })]);
    check('33 지난번 선택이 기본값 · 통계에 안 셈', [a5.excluded, p6.lines[0].action, p6.lines[0].category, p6.lines[0].remembered, (await L.costSummary(biz.id, { from: D(-10), to: TODAY, home: 'KRW' })).direct], [1, 'overhead', 'software', true, 0]);
    const sales = await own.table(`${X}/import/preview`, { text: tsv([row(9, D(-2), 1000, 100, { no: '123-45-67890' })]) });
    const fake = await own.json('POST', `${X}/import/apply`, { items: [{ ...p6.lines[0], action: 'constructor' }, { ...p6.lines[0], action: 'add', project_id: Number(foreign.id) }, { ...p6.lines[0], action: 'add', supply: 'x' }] });
    check('매출 목록 거절 · 이상한 줄 건너뜀', [sales.status, sales.body.code, fake.body.data], [400, 'looks_like_sales', { created: 0, excluded: 0, exists: 0, skipped: 3 }]);
    const buf = await buildXlsx([{ name: 'S', rows: [HEAD, ...five] }]);
    const px = await own.table(`${X}/import/preview`, {}, buf);
    check('엑셀 파일로도 같게', [px.status, px.body.data && px.body.data.used], [200, 5]);
    const imported = await M.Expense.findOne({ where: { business_id: biz.id } });
    const lock = await own.json('PUT', `${X}/${imported.id}`, { total_amount: 1, incurred_on: D(-1), category: 'rent', counted: true });
    check('가져온 줄은 금액·날짜 못 고침', [lock.body.data.total_amount, lock.body.data.category, lock.body.data.counted], [55000, 'rent', true]);

    // ── B 입금 ──
    const cl = await M.Client.create({ business_id: biz.id, display_name: '김담당', company_name: '링크솔루션', biz_name: '(주)링크솔루션', is_business: true, status: 'active' });
    const invoice = async (seq, total, o = {}, parts = []) => {
      const inv = await M.Invoice.create({ business_id: biz.id, client_id: cl.id, invoice_number: `INV-${tag}-${seq}`, title: `검산 ${seq}`, status: 'sent', currency: 'KRW', vat_rate: 0.1, total_amount: total, subtotal: total, tax_amount: 0, grand_total: total, paid_amount: 0, created_by: owner.id, sent_at: new Date(`${D(-12)}T03:00:00Z`), installment_mode: parts.length ? 'split' : 'single', ...o });
      invIds.push(inv.id);
      let n = 0;
      for (const amount of parts) await M.InvoiceInstallment.create({ invoice_id: inv.id, installment_no: ++n, label: `${n}회`, percent: 50, amount, status: 'sent' });
      return inv;
    };
    const i42 = await invoice('0042', 1100000);
    const i43 = await invoice('0043', 770000, { currency: 'USD' });
    const i44 = await invoice('0044', 3500000, {}, [1300000, 2200000]);
    const i45 = await invoice('0045', 999000, { status: 'draft' });
    const bankText = (rows) => ['거래일시\t적요\t기재내용\t출금액\t입금액\t잔액', ...rows.map(([d, t, o, i, b]) => [d, '이체', t, o, i, b].join('\t'))].join('\n');
    const stmt = bankText([[`${digits(D(-3))} 10:20:30`, '0042링크솔루션', 0, '1,100,000', 9000000], [D(-2), '0044링크솔루션', 0, 3500000, 12500000], [D(-2), '월세', 500000, 0, 12000000], [D(-1), '누구', 0, 770000, 12770000]]);
    const bp = async (t = stmt) => (await own.table(`${I}/bank-match/preview`, { text: t })).body.data;
    const m1 = await bp();
    check('35·43·47·54 실호출 미리보기', [m1.lines.map((l) => [l.result, l.text]), m1.skipped.withdrawal, JSON.stringify(m1).includes('9000000')], [[['sure', '0042링크솔루션 이체'], ['bundle', '0044링크솔루션 이체'], ['none', '누구 이체']], 1, false]);
    const item = (l) => ({ bank_ref: l.bank_ref, date: l.date, time: l.time, amount: l.amount, text: l.text, units: l.units.map((k) => m1.units.find((u) => u.key === k)) });
    const apply = async (items) => (await own.json('POST', `${I}/bank-match/apply`, { items })).body.data;
    const led = (inv) => M.InvoicePayment.findAll({ where: { invoice_id: inv.id }, order: [['id', 'ASC']] });
    const wrong = await apply([{ ...item(m1.lines[0]), amount: 1099999 }]);
    check('56 금액을 바꿔 보내면 안 됨', [wrong.applied, wrong.skipped[0].reason, (await led(i42)).length], [0, 'changed', 0]);
    const r59 = await apply([{ ...item(m1.lines[2]), amount: 999000, units: [{ invoice_id: i45.id, installment_id: null }] }, { ...item(m1.lines[2]), units: [{ invoice_id: i43.id, installment_id: null }] }]);
    check('59 초안·외화 청구서', [r59.applied, r59.skipped.map((s) => s.reason), (await led(i45)).length + (await led(i43)).length], [0, ['changed', 'changed'], 0]);
    const second = { ...item(m1.lines[0]), bank_ref: 'a'.repeat(40) };
    const [ra, rb] = await Promise.all([apply([item(m1.lines[0]), second]), apply([item(m1.lines[0])])]);
    await i42.reload();
    const l42 = await led(i42);
    check('49 두 입금·두 창 동시 → 한 번만', [ra.applied + rb.applied, l42.length, i42.status], [1, 1, 'paid']);
    const aud = await M.AuditLog.findAll({ where: { business_id: biz.id, action: 'invoice.paid', target_id: i42.id } });
    check('57 원장 행', [Number(l42[0].amount), l42[0].paid_at.toISOString(), [m1.lines[0].bank_ref, 'a'.repeat(40)].includes(l42[0].bank_ref), l42[0].memo, l42[0].method, aud.length], [1100000, new Date(`${D(-3)}T10:20:30+09:00`).toISOString(), true, '통장 대조 · 0042링크솔루션 이체', 'bank_transfer', 1]);
    const bun = await apply([item(m1.lines[1])]);
    await i44.reload();
    check('43 묶음 반영', [bun, (await led(i44)).map((p) => [Number(p.amount), p.bank_ref === m1.lines[1].bank_ref]), i44.status], [{ applied: 1, amount: 3500000, skipped: [] }, [[1300000, true], [2200000, true]], 'paid']);
    const again = await bp();
    check('50 같은 자료 다시', [again.counts.used + again.counts.paid, again.counts.sure, (await apply([item(m1.lines[1])])).skipped[0].reason], [2, 0, 'already_used']);
    const inst = (await M.InvoiceInstallment.findAll({ where: { invoice_id: i44.id }, order: [['installment_no', 'ASC']] }));
    const undo = await Promise.all(inst.map((x) => own.json('POST', `${I}/${i44.id}/installments/${x.id}/unmark-paid`, {})));
    if (undo.some((u) => u.status !== 200)) console.log('  undo', JSON.stringify(undo).slice(0, 300));
    check('53 결제 취소 → 다시 제안', (await bp()).lines[1].result, 'bundle');
    const i46 = await invoice('0046', 880000);
    await own.json('PATCH', `${I}/${i46.id}/status`, { status: 'paid' });
    check('51 손으로 확인한 건', (await bp(bankText([[D(-1), '0046링크솔루션', 0, 880000, 1]]))).lines[0].result, 'paid');

    // ── 권한 ──
    const doors = [['GET', X], ['POST', X], ['PUT', `${X}/1`], ['DELETE', `${X}/1`], ['GET', `${X}/overheads`], ['POST', `${X}/overheads`], ['PUT', `${X}/overheads/1`], ['DELETE', `${X}/overheads/1`], ['POST', `${X}/import/preview`], ['POST', `${X}/import/apply`], ['POST', `${I}/bank-match/preview`], ['POST', `${I}/bank-match/apply`]];
    const codes = async (c, list = doors) => (await Promise.all(list.map(([m, u]) => c.json(m, u, m === 'GET' ? null : {})))).map((r) => r.status);
    const all403 = doors.map(() => 403);
    check('58 멤버 403', await codes(mem), all403);
    check('58 고객 403', await codes(cli), all403);
    const outDoors = doors.map(([m, u]) => [m, u.replace(`/${biz.id}`, `/${other.id}`)]);
    check('58 다른 워크스페이스 403', await codes(own, outDoors), all403);
    const steal = await mem.json('PUT', `/api/expenses/${other.id}/${imported.id}`, { category: 'rent' });
    check('58 남의 비용 번호는 404', steal.status, 404);
    await wait(500);
    const logs = await M.AuditLog.findAll({ where: { business_id: biz.id }, attributes: ['action', 'new_value'] });
    const names = new Set(logs.map((l) => l.action));
    check('감사 기록', ['expense.create', 'expense.update', 'expense.delete', 'overhead.create', 'expense.import', 'invoice.bank_match.apply'].filter((a) => !names.has(a)), []);
    await custRow.destroy();
  } finally {
    await wait(300);
    const q = (sql, r) => sequelize.query(sql, { replacements: r }).catch((e) => console.log('  정리', e.message.slice(0, 120)));
    if (invIds.length) {
      for (const K of ['InvoicePayment', 'InvoiceInstallment', 'InvoiceItem', 'InvoiceStatusHistory']) await M[K].destroy({ where: { invoice_id: invIds } });
      await q('DELETE FROM bill_events WHERE entity_type = ? AND entity_id IN (?)', ['invoice', invIds]);
      await M.Invoice.destroy({ where: { id: invIds }, force: true });
    }
    const ids = [biz.id, other.id];
    for (const K of ['Expense', 'OverheadItem', 'AuditLog', 'Client', 'BusinessMember', 'Project']) await M[K].destroy({ where: { business_id: ids }, force: true }).catch((e) => console.log('  정리', K, e.message.slice(0, 160)));
    await M.Business.destroy({ where: { id: ids }, force: true }).catch((e) => console.log('  정리 Business', e.message.slice(0, 200)));
  }
}

(async () => {
  try { amounts(); reading(); matching(); await live(); } catch (e) { fail += 1; console.error('FAIL 중단', e); }
  console.log(`\n${fail ? 'FAIL' : 'PASS'} 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
