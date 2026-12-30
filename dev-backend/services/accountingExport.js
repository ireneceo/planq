// 회계용 엑셀 — 기간의 청구·입금·증빙·거래처를 한 파일로 (2026-12-28 · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md §3)
//   세무사·회계 프로그램에 넘기는 원자료다. 날짜는 전부 한국 달력, 외화는 환산하지 않고 통화 칸으로 가른다.
//   자료 시트에는 합계 줄을 넣지 않는다(붙여 넣을 때 방해) — 합계는 «요약» 시트에만.
const { Op, fn, col, where: sqlWhere } = require('sequelize');
const { buildReceiptRows } = require('./receiptsDue');
const { recipientOf } = require('./invoiceRecipient');
const { dateStrInTz, rangeInTz } = require('../utils/datetime');
const { dateOnlyOf } = require('../utils/dateOnly');
const { roundMoney } = require('./money');
const { buildXlsx } = require('./xlsxWriter');
const { isYmd, ExportError } = require('./hometaxBulk');

const TZ = 'Asia/Seoul';
const MAX_DAYS = 366;
const MAX_ROWS = 5000;

const L = {
  ko: {
    sheets: ['청구', '입금', '증빙', '거래처', '요약'],
    invoice: ['발행일', '청구번호', '상태', '거래처', '사업자번호', '제목', '프로젝트', '통화', '공급가액', '세액', '합계', '세율(%)', '세금 방식', '분할', '지급기한', '입금액', '미수', '완납일'],
    payment: ['날짜', '구분', '청구번호', '회차', '거래처', '사업자번호', '금액', '통화', '수단', '수수료', '메모'],
    receipt: ['날짜', '종류', '구분', '청구번호', '회차', '거래처', '등록번호', '통화', '공급가액', '세액', '합계', '발행번호', '정정 사유'],
    client: ['상호', '사업자번호', '대표', '업태', '종목', '주소', '계산서 메일'],
    summary: ['기간', '통화', '청구 공급가액', '청구 세액', '청구 합계', '입금(환불 뺀 금액)', '발행 증빙 공급가액', '발행 증빙 세액'],
    status: { sent: '발송', partially_paid: '일부 입금', paid: '완납', overdue: '연체', canceled: '취소' },
    tax_mode: { exclusive: '별도', inclusive: '포함' }, split: '분할', single: '일시불',
    pay: '입금', refund: '환불', method: { portone: '카드', bank_transfer: '계좌이체', cash: '현금', other: '기타' },
    kind: { tax: '세금계산서', cash: '현금영수증' }, issue: '발행', correction: '정정',
    reason: { clerical: '기재 오류', amount_change: '금액 변경', return: '반품', cancel: '취소', duplicate: '중복 발행', other: '기타' },
  },
  en: {
    sheets: ['Invoices', 'Payments', 'Receipts', 'Clients', 'Summary'],
    invoice: ['Issue date', 'Invoice no.', 'Status', 'Client', 'Business no.', 'Title', 'Project', 'Currency', 'Supply amount', 'Tax', 'Total', 'Tax rate (%)', 'Tax mode', 'Installments', 'Due date', 'Paid', 'Outstanding', 'Paid in full on'],
    payment: ['Date', 'Type', 'Invoice no.', 'Installment', 'Client', 'Business no.', 'Amount', 'Currency', 'Method', 'Fee', 'Memo'],
    receipt: ['Date', 'Kind', 'Type', 'Invoice no.', 'Installment', 'Client', 'Registration no.', 'Currency', 'Supply amount', 'Tax', 'Total', 'Issue no.', 'Correction reason'],
    client: ['Business name', 'Business no.', 'Representative', 'Business type', 'Business item', 'Address', 'Tax invoice email'],
    summary: ['Period', 'Currency', 'Invoiced supply', 'Invoiced tax', 'Invoiced total', 'Received (net of refunds)', 'Receipts issued: supply', 'Receipts issued: tax'],
    status: { sent: 'Sent', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', canceled: 'Canceled' },
    tax_mode: { exclusive: 'Excluded', inclusive: 'Included' }, split: 'Split', single: 'Single',
    pay: 'Payment', refund: 'Refund', method: { portone: 'Card', bank_transfer: 'Bank transfer', cash: 'Cash', other: 'Other' },
    kind: { tax: 'Tax invoice', cash: 'Cash receipt' }, issue: 'Issued', correction: 'Correction',
    reason: { clerical: 'Clerical error', amount_change: 'Amount change', return: 'Return', cancel: 'Cancellation', duplicate: 'Duplicate', other: 'Other' },
  },
};

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
/** 사용자가 적은 글 — 엑셀이 수식으로 읽을 첫 글자면 ' 를 붙인다 */
const user = (v) => { const s = String(v == null ? '' : v).trim(); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
const day = (v) => (v ? dateStrInTz(v, TZ) : '');
const CLIENT_ATTRS = ['id', 'display_name', 'company_name', 'biz_name', 'biz_ceo', 'biz_tax_id', 'biz_type', 'biz_item', 'biz_address', 'biz_address_en',
  'is_business', 'country', 'tax_invoice_email', 'billing_contact_email', 'invite_email', 'tax_invoice_before_payment'];

function parseRange(from, to) {
  if (!isYmd(from) || !isYmd(to) || from > to) throw new ExportError('invalid_range');
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 + 1;
  if (days > MAX_DAYS) throw new ExportError('range_too_long');
  return rangeInTz(from, to, TZ);
}

async function collect(businessId, from, to) {
  const { Invoice, InvoiceInstallment, InvoicePayment, Client, Project, ReceiptCorrection } = require('../models');
  const { gte, lt } = parseRange(from, to);
  const inside = { [Op.gte]: gte, [Op.lt]: lt };
  const isIn = (v) => { const t = v ? new Date(v).getTime() : NaN; return t >= gte.getTime() && t < lt.getTime(); };
  const cap = (rows) => { if (rows.length > MAX_ROWS) throw new ExportError('too_many_rows', 400, { max: MAX_ROWS }); return rows; };
  const clientInc = { model: Client, attributes: CLIENT_ATTRS, required: false };

  const invoices = cap(await Invoice.findAll({
    where: {
      business_id: businessId, status: { [Op.ne]: 'draft' },
      [Op.and]: [sqlWhere(fn('COALESCE', col('Invoice.issued_at'), col('Invoice.sent_at'), col('Invoice.created_at')), inside)],
    },
    include: [clientInc], limit: MAX_ROWS + 1,
  }));
  const invDate = (i) => i.issued_at || i.sent_at || i.createdAt || i.created_at;
  invoices.sort((a, b) => new Date(invDate(a)) - new Date(invDate(b)) || a.id - b.id);

  const pays = cap(await InvoicePayment.findAll({
    where: { [Op.or]: [{ paid_at: inside }, { refunded_at: inside }] },
    include: [{ model: Invoice, where: { business_id: businessId }, attributes: { exclude: ['meta'] }, include: [clientInc] }],
    limit: MAX_ROWS + 1,
  }));
  const instIds = [...new Set(pays.map((p) => p.installment_id).filter(Boolean))];
  const insts = instIds.length ? await InvoiceInstallment.findAll({ where: { id: { [Op.in]: instIds } }, attributes: ['id', 'installment_no', 'label'] }) : [];
  const instBy = new Map(insts.map((i) => [i.id, i]));
  const payments = [];
  for (const p of pays) {
    const base = { invoice: p.Invoice, inst: instBy.get(p.installment_id) || null, currency: p.Invoice.currency || p.currency || 'KRW', method: p.method, memo: p.memo };
    if (isIn(p.paid_at)) payments.push({ ...base, at: p.paid_at, refund: false, amount: Number(p.amount || 0), fee: num(p.fee_amount) });
    const back = Number(p.refunded_amount || 0);
    const backAt = p.refunded_at || p.paid_at;
    if (back > 0 && isIn(backAt)) payments.push({ ...base, at: backAt, refund: true, amount: -back, fee: null });
  }
  payments.sort((a, b) => new Date(a.at) - new Date(b.at));
  cap(payments);

  // 증빙 — 발행일이 기간 안인 청구서·회차만 골라 증빙 탭과 같은 행으로 만든다
  const instHits = await InvoiceInstallment.findAll({
    where: { [Op.or]: [{ tax_invoice_at: inside }, { cash_receipt_at: inside }] },
    include: [{ model: Invoice, where: { business_id: businessId }, attributes: [] }],
    attributes: ['invoice_id'], limit: MAX_ROWS + 1,
  });
  cap(instHits);
  const issuedInv = cap(await Invoice.findAll({
    where: {
      business_id: businessId, status: { [Op.ne]: 'draft' },
      [Op.or]: [{ tax_invoice_issued_at: inside }, { cash_receipt_issued_at: inside }, { id: { [Op.in]: [...new Set(instHits.map((i) => i.invoice_id))] } }],
    },
    include: [clientInc, { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
    limit: MAX_ROWS + 1,
  }));
  await require('./receiptCountry').attachSellerCountry(issuedInv);
  const invBy = new Map(issuedInv.map((i) => [i.id, i]));
  const receipts = buildReceiptRows(issuedInv).filter((r) => r.status === 'issued' && isIn(r.issued_at)).map((r) => ({
    date: day(r.issued_at), kind: r.kind, correction: false, invoice: invBy.get(r.invoice_id), installment_no: r.installment_no, installment_label: r.installment_label,
    name: r.recipient_name, tax_id: r.kind === 'tax' ? r.tax_id : null, currency: r.currency, supply: r.supply, vat: r.vat, total: r.amount, no: r.issued_no, reason: null,
  }));
  const corr = cap(await ReceiptCorrection.findAll({
    where: { business_id: businessId, [Op.or]: [{ written_at: { [Op.between]: [from, to] } }, { written_at: null, created_at: inside }] },
    include: [{ model: Invoice, where: { business_id: businessId }, required: true, include: [clientInc] }], limit: MAX_ROWS + 1,
  }));
  const corrInst = corr.map((c) => c.installment_id).filter(Boolean);
  const corrInsts = corrInst.length ? await InvoiceInstallment.findAll({ where: { id: { [Op.in]: corrInst } }, attributes: ['id', 'installment_no', 'label'] }) : [];
  const corrBy = new Map(corrInsts.map((i) => [i.id, i]));
  for (const c of corr) {
    const who = recipientOf(c.Invoice, c.Invoice.Client);
    const ins = corrBy.get(c.installment_id);
    const own = c.kind === 'tax' ? c.Invoice.receipt_profile || {} : {};
    receipts.push({
      date: dateOnlyOf(c.written_at) || day(c.createdAt || c.created_at), kind: c.kind, correction: true, invoice: c.Invoice, installment_no: ins ? ins.installment_no : null, installment_label: ins ? ins.label : null,
      name: own.biz_name || who.name, tax_id: c.kind === 'tax' ? own.biz_tax_id || who.tax_id : null, currency: c.currency || 'KRW',
      supply: null, vat: null, total: num(c.amount_delta), no: c.corrected_no, reason: c.reason,   // 증감 총액 하나뿐 — 공급가·세액으로 나누지 않는다
    });
  }
  receipts.sort((a, b) => a.date.localeCompare(b.date));
  cap(receipts);

  const pids = [...new Set(invoices.map((i) => i.project_id).filter(Boolean))];
  const projects = pids.length ? await Project.findAll({ where: { id: { [Op.in]: pids }, business_id: businessId }, attributes: ['id', 'name'] }) : [];
  return { invoices, invDate, payments, receipts, projectName: new Map(projects.map((p) => [Number(p.id), p.name])) };
}

function toSheets({ invoices, invDate, payments, receipts, projectName }, { from, to, lang }) {
  const t = L[lang === 'en' ? 'en' : 'ko'];
  const instName = (no, label) => (no ? user(`${no}${label ? ` ${label}` : ''}`) : '');
  const outstanding = (i) => (i.status === 'canceled' ? 0 : roundMoney(Number(i.grand_total || 0) - Number(i.paid_amount || 0), i.currency));

  const invoiceRows = invoices.map((i) => {
    const r = recipientOf(i, i.Client);
    return [day(invDate(i)), i.invoice_number, t.status[i.status] || i.status, user(r.name), user(r.tax_id), user(i.title), user(projectName.get(Number(i.project_id))),
      i.currency || 'KRW', num(i.subtotal), num(i.tax_amount), num(i.grand_total), i.vat_rate == null ? null : Math.round(Number(i.vat_rate) * 10000) / 100,
      t.tax_mode[i.tax_mode || 'exclusive'], i.installment_mode === 'split' ? t.split : t.single, dateOnlyOf(i.due_date) || '', Number(i.paid_amount || 0), outstanding(i), day(i.paid_at)];
  });
  const paymentRows = payments.map((p) => {
    const r = recipientOf(p.invoice, p.invoice.Client);
    return [day(p.at), p.refund ? t.refund : t.pay, p.invoice.invoice_number, p.inst ? instName(p.inst.installment_no, p.inst.label) : '', user(r.name), user(r.tax_id),
      p.amount, p.currency, t.method[p.method] || p.method, p.fee, user(p.memo)];
  });
  const receiptRows = receipts.map((r) => [r.date, t.kind[r.kind], r.correction ? t.correction : t.issue, r.invoice.invoice_number, instName(r.installment_no, r.installment_label),
    user(r.name), user(r.tax_id), r.currency, num(r.supply), num(r.vat), num(r.total), user(r.no), r.reason ? t.reason[r.reason] || r.reason : '']);

  const clients = new Map();
  for (const inv of [...invoices, ...payments.map((p) => p.invoice), ...receipts.map((r) => r.invoice)]) {
    const r = recipientOf(inv, inv.Client);
    const key = inv.client_id ? `c${inv.client_id}` : `x${r.name || ''}|${r.tax_id || ''}`;
    if (clients.has(key) || (!r.name && !r.tax_id)) continue;
    const c = inv.Client || {};
    clients.set(key, [user(r.name), user(r.tax_id), user(r.ceo), user(c.biz_type), user(c.biz_item), user(r.address), user(r.email)]);
  }

  const sums = new Map();
  const at = (cur) => { if (!sums.has(cur)) sums.set(cur, [0, 0, 0, 0, 0, 0]); return sums.get(cur); };
  const add = (cur, i, v) => { const s = at(cur); s[i] = roundMoney(s[i] + Number(v || 0), cur); };
  invoices.filter((i) => i.status !== 'canceled').forEach((i) => { const c = i.currency || 'KRW'; add(c, 0, i.subtotal); add(c, 1, i.tax_amount); add(c, 2, i.grand_total); });
  payments.forEach((p) => add(p.currency, 3, p.amount));
  receipts.filter((r) => !r.correction).forEach((r) => { add(r.currency, 4, r.supply); add(r.currency, 5, r.vat); });
  if (!sums.size) at('KRW');
  const summaryRows = [...sums.entries()].sort(([a], [b]) => (a === 'KRW' ? -1 : b === 'KRW' ? 1 : a.localeCompare(b))).map(([cur, s]) => [`${from} ~ ${to}`, cur, ...s]);

  const W = { invoice: [12, 16, 10, 22, 15, 30, 20, 7, 14, 13, 14, 9, 10, 8, 12, 14, 13, 12], payment: [12, 8, 16, 14, 22, 15, 14, 7, 11, 10, 26], receipt: [12, 12, 8, 16, 14, 22, 15, 7, 14, 13, 14, 26, 12], client: [24, 15, 12, 14, 18, 36, 26], summary: [25, 7, 16, 14, 16, 20, 20, 16] };
  return [['invoice', invoiceRows], ['payment', paymentRows], ['receipt', receiptRows], ['client', [...clients.values()]], ['summary', summaryRows]]
    .map(([k, rows], i) => ({ name: t.sheets[i], rows: [t[k], ...rows], widths: W[k] }));
}

async function buildAccountingFile(businessId, { from, to, lang }) {
  const data = await collect(businessId, from, to);
  const sheets = toSheets(data, { from, to, lang });
  return {
    buffer: await buildXlsx(sheets), filename: `planq-accounting-${from}_${to}.xlsx`, sheets,
    counts: { invoices: data.invoices.length, payments: data.payments.length, receipts: data.receipts.length },
  };
}

module.exports = { buildAccountingFile };
