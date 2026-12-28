// 홈택스 «일괄발급» 엑셀 — 일반 양식(59칸, 한 파일 100건) (2026-12-28 · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md §4)
//   PlanQ 는 발행하지 않는다. 대표가 홈택스에 올려 발급하고 승인번호를 기존 발행 표시 문(mark-tax-invoice)으로 적는다.
//   ★ 무엇을 발행할지·금액은 증빙 큐와 한 원천(receiptsDue 의 행) — 여기서 새 판정·새 계산식을 만들지 않는다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { fetchReceiptRows, resolveReceiptProfile, loadPriorReceiptProfiles } = require('./receiptsDue');
const { taxBreakdownOf } = require('./taxBreakdown');
const { dateStrInTz, todayInTz } = require('../utils/datetime');
const { dateOnlyOf } = require('../utils/dateOnly');
const { buildXlsx } = require('./xlsxWriter');
const FORM_HEAD = require('./hometax/form-normal.json');   // 공식 양식 앞 6줄 그대로

const TZ = 'Asia/Seoul';
const COLS = 59;
const MAX_UNITS = 100;
const SHEET_NAME = '엑셀업로드양식';

// ★ 홈택스가 이 파일을 실제로 읽는지 확인되기 전까지 운영에서는 **플랫폼 관리자가 대표인 워크스페이스(우리 회사)에만** 연다
//   (Fable 완료 검증 2026-12-28 — 단추만 숨기지 않고 서버가 거절한다). 확인되면 true 로 바꿔 배포한다.
const OPEN_TO_ALL = false;
async function isOpenFor(businessId, production = process.env.NODE_ENV === 'production') {
  if (OPEN_TO_ALL || !production) return true;
  const { Business, User } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'owner_id'] });
  const owner = biz && await User.findByPk(biz.owner_id, { attributes: ['id', 'platform_role'] });
  return !!owner && require('./platformRole').isPlatformStaff({ user: owner });
}

const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');
const isBizNo = (v) => digits(v).length === 10;
/** 홈택스 길이 기준 — 한글 등은 2바이트. 글자 중간에서 자르지 않는다. */
function cutBytes(s, max) {
  let out = '';
  let n = 0;
  for (const ch of String(s)) {
    const w = ch.codePointAt(0) > 0x7f ? 2 * ch.length : 1;
    if (n + w > max) break;
    out += ch; n += w;
  }
  return out;
}
const byteLen = (s) => [...String(s)].reduce((a, ch) => a + (ch.codePointAt(0) > 0x7f ? 2 * ch.length : 1), 0);
/** 양식에 넣을 글 — 줄바꿈·탭은 빈칸, 엑셀 수식으로 읽힐 첫 글자는 지운다 */
const text = (v, max) => cutBytes(String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/^[\s=+\-@']+/, '').trim(), max).trim();
const won = (n) => String(Math.round(Number(n)));
const email = (v) => {
  const s = String(v == null ? '' : v).trim();
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s) && byteLen(s) <= 40 && !/^[=+\-@]/.test(s) ? s : '';
};
const unitKey = (invoiceId, installmentId) => `${invoiceId}:${installmentId || 0}`;

const SUPPLIER_ATTRS = ['id', 'legal_name', 'tax_id', 'representative', 'address', 'biz_type', 'biz_item', 'email', 'tax_invoice_email'];
const CLIENT_ATTRS = ['id', 'display_name', 'company_name', 'biz_name', 'biz_ceo', 'biz_tax_id', 'biz_type', 'biz_item', 'biz_address', 'is_business', 'country', 'tax_invoice_email', 'billing_contact_email'];

function supplierOf(biz) {
  const b = biz || {};
  const missing = [];
  if (!isBizNo(b.tax_id)) missing.push('tax_id');
  if (!text(b.legal_name, 70)) missing.push('legal_name');
  if (!text(b.representative, 30)) missing.push('representative');
  return {
    missing,
    cells: [digits(b.tax_id), '', text(b.legal_name, 70), text(b.representative, 30), text(b.address, 150),
      text(b.biz_type, 40), text(b.biz_item, 60), email(b.tax_invoice_email) || email(b.email)],
  };
}

/** 공급받는자 — 칸마다: 이 청구서 제출본 → 같은 고객의 직전 제출본 → 고객 등록값 → 청구서에 적힌 값 */
function buyerOf(inv, prior) {
  const c = inv.Client || null;
  const own = inv.receipt_profile || null;
  const reg = resolveReceiptProfile({ ...plain(inv), receipt_profile: null }, c, null).profile || {};
  const sources = [own, prior, reg].filter(Boolean);
  const pick = (k) => { for (const s of sources) if (s[k] && String(s[k]).trim()) return s[k]; return null; };
  return {
    name: pick('biz_name') || (c && c.display_name) || inv.recipient_business_name || null,
    tax_id: pick('biz_tax_id') || inv.recipient_business_number || null,
    ceo: pick('biz_ceo'),
    address: pick('biz_address'),
    biz_type: pick('biz_category'),
    biz_item: pick('biz_item'),
    email: pick('tax_email') || inv.recipient_email || null,
  };
}
function plain(x) { return x && typeof x.get === 'function' ? x.get({ plain: true }) : x; }

/** 이 단위를 파일에 못 담는 이유(없으면 null) — 순서대로 첫 번째만 보여 준다 */
function excludeReason(row, inv, buyer) {
  if ((row.currency || 'KRW') !== 'KRW') return 'foreign_currency';
  if (Number(inv.vat_rate ?? 0) === 0 || Number(row.vat) === 0) return 'zero_rate';
  const nums = [row.supply, row.vat, row.amount].map(Number);
  if (nums.some((n) => !Number.isInteger(n)) || nums[0] <= 0 || nums[1] < 0 || nums[0] + nums[1] !== nums[2]) return 'amount_mismatch';
  if (!isBizNo(buyer.tax_id)) return 'no_tax_id';
  if (!text(buyer.name, 70)) return 'no_name';
  if (!text(buyer.ceo, 30)) return 'no_ceo';
  if (row.stage !== 'before_payment' && !row.paid_at) return 'no_paid_date';
  return null;
}

/** 품목 줄(1~4) — 회차는 1줄. 청구서 단위는 줄별 합이 합계와 꼭 맞고 4줄 이하일 때만 나눠 쓴다. */
function itemLines(row, inv) {
  const whole = (name) => [{ name, supply: row.supply, vat: row.vat }];
  if (row.installment_id) {
    const label = row.installment_label || `${row.installment_no}회차`;
    return whole(`${cutBytes(String(inv.title || ''), 98 - byteLen(label) - 2)} (${label})`);
  }
  const { items } = taxBreakdownOf(inv);
  if (!items.length) return whole(inv.title);
  const sum = (k) => items.reduce((a, it) => a + Number(it[k] || 0), 0);
  const clean = items.length <= 4 && items.every((it) => Number.isInteger(it.supply) && Number.isInteger(it.vat) && text(it.description, 100))
    && sum('supply') === Number(row.supply) && sum('vat') === Number(row.vat);
  if (clean) return items.map((it) => ({ name: it.description, supply: it.supply, vat: it.vat }));
  const first = text(items[0].description, 100) || inv.title;
  const tail = items.length > 1 ? ` 외 ${items.length - 1}건` : '';
  return whole(`${cutBytes(String(first), 100 - byteLen(tail))}${tail}`);
}

/** 한 단위 → 59칸 */
function cellsOf({ row, inv, supplier, buyer, writtenDate }) {
  const ymd = writtenDate.replace(/-/g, '');
  const cells = new Array(COLS).fill('');
  cells[0] = '01';
  cells[1] = ymd;
  supplier.cells.forEach((v, i) => { cells[2 + i] = v; });          // 2~9
  [digits(buyer.tax_id), '', text(buyer.name, 70), text(buyer.ceo, 30), text(buyer.address, 150),
    text(buyer.biz_type, 40), text(buyer.biz_item, 60), email(buyer.email), ''].forEach((v, i) => { cells[10 + i] = v; });   // 10~18
  cells[19] = won(row.supply);
  cells[20] = won(row.vat);
  cells[21] = text(row.installment_no ? `${row.invoice_number} ${row.installment_no}회차 ${row.installment_label || ''}` : row.invoice_number, 150);
  itemLines(row, inv).forEach((it, i) => {
    const at = 22 + i * 8;
    cells[at] = ymd.slice(6);
    cells[at + 1] = text(it.name, 100) || text(row.invoice_number, 100);
    cells[at + 5] = won(it.supply);
    cells[at + 6] = won(it.vat);
  });
  cells[58] = row.stage === 'before_payment' ? '02' : '01';
  return cells;
}

/** 발행을 기다리는 세금계산서 단위 전부(증빙 탭과 같은 행) + 담을 수 있는지. onlyInvoiceIds 를 주면 그 청구서만. */
async function loadUnits(businessId, { onlyInvoiceIds = null, transaction = undefined } = {}) {
  const models = require('../models');
  const { Invoice, InvoiceItem, InvoiceInstallment, Client, Business, TaxInvoiceExport } = models;
  const biz = await Business.findByPk(businessId, { attributes: SUPPLIER_ATTRS, transaction });
  const supplier = supplierOf(biz);
  const where = { business_id: businessId };
  if (onlyInvoiceIds) where.id = { [Op.in]: onlyInvoiceIds };
  const rows = (await fetchReceiptRows(models, where)).filter((r) => r.kind === 'tax' && r.effective === 'pending');
  if (!rows.length) return { supplier, units: [] };

  const ids = [...new Set(rows.map((r) => r.invoice_id))];
  const [invoices, open] = await Promise.all([
    Invoice.findAll({
      where: { id: { [Op.in]: ids }, business_id: businessId },
      include: [
        { model: InvoiceItem, as: 'items', separate: true, order: [['sort_order', 'ASC'], ['id', 'ASC']] },
        { model: InvoiceInstallment, as: 'installments', separate: true, attributes: ['id'] },
        { model: Client, attributes: CLIENT_ATTRS, required: false },
      ],
      transaction,
    }),
    TaxInvoiceExport.findAll({ where: { business_id: businessId, invoice_id: { [Op.in]: ids }, open_key: { [Op.ne]: null } }, attributes: ['open_key', 'invoice_id'], transaction }),
  ]);
  const priorOf = await loadPriorReceiptProfiles(invoices);
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const opened = new Set(open.map((o) => o.open_key));
  const openBy = new Map();
  for (const o of open) openBy.set(o.invoice_id, [...(openBy.get(o.invoice_id) || []), o.open_key]);
  // 같은 돈이 다른 열쇠로 한 번 더 담기지 않게 — 발행 방식(회차마다 ↔ 한 번에)이 바뀌면 열쇠가 달라진다(Fable 차단 B1).
  //   총액 1장은 그 청구서의 열린 줄이 하나라도 있으면, 회차는 총액 줄(또는 지금 없는 회차 줄)이 열려 있으면 못 담는다. 다른 회차끼리는 괜찮다.
  const overlaps = (row, inv) => (openBy.get(row.invoice_id) || []).some((k) => {
    const inst = Number(k.split(':')[1]);
    return !row.installment_id || !inst || !(inv.installments || []).some((i) => i.id === inst);
  });
  const today = todayInTz(TZ);
  const units = [];
  for (const row of rows) {
    const inv = byId.get(row.invoice_id);
    if (!inv) continue;
    const buyer = buyerOf(inv, priorOf(inv));
    const key = unitKey(row.invoice_id, row.installment_id);
    units.push({
      key, row, inv, buyer,
      reason: opened.has(key) || overlaps(row, inv) ? 'already_exported' : excludeReason(row, inv, buyer),
      default_date: row.stage === 'before_payment' ? today : (row.paid_at ? dateStrInTz(row.paid_at, TZ) : null),
    });
  }
  return { supplier, units };
}

const viewOf = (u) => ({
  key: u.key, invoice_id: u.row.invoice_id, installment_id: u.row.installment_id,
  invoice_number: u.row.invoice_number, installment_no: u.row.installment_no, installment_label: u.row.installment_label,
  client_id: u.inv.client_id || null, recipient_name: u.buyer.name || u.row.recipient_name,
  currency: u.row.currency, supply: Number(u.row.supply), vat: Number(u.row.vat), amount: Number(u.row.amount),
  written_date: u.default_date, receipt_code: u.row.stage === 'before_payment' ? '02' : '01',
  email_blank: !email(u.buyer.email),
  reason: u.reason,
});

async function listCandidates(businessId) {
  const { supplier, units } = await loadUnits(businessId);
  const views = units.map(viewOf);
  return {
    supplier_missing: supplier.missing,
    units: views.filter((v) => !v.reason),
    excluded: views.filter((v) => v.reason),
    max_units: MAX_UNITS,
    today: todayInTz(TZ),
  };
}

class ExportError extends Error {
  constructor(code, status = 400, data = null) { super(code); this.code = code; this.status = status; this.data = data; }
}

/** 날짜 글자가 달력에 있는 날인지 */
function isYmd(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 묶음 만들기 — 전부 아니면 전무. 같은 단위는 open_key UNIQUE 로 한 번만 담긴다. */
async function createBatch(businessId, userId, body) {
  const { Invoice } = require('../models');
  const { sequelize } = require('../config/database');
  const wanted = Array.isArray(body.units) ? body.units : [];
  if (wanted.length < 1 || wanted.length > MAX_UNITS) throw new ExportError('unit_count');
  const keys = wanted.map((u) => {
    const inv = Number(u && u.invoice_id);
    const inst = u && u.installment_id != null ? Number(u.installment_id) : 0;
    if (!Number.isInteger(inv) || inv <= 0 || !Number.isInteger(inst) || inst < 0) throw new ExportError('invalid_unit');
    return unitKey(inv, inst);
  });
  if (new Set(keys).size !== keys.length) throw new ExportError('invalid_unit');
  const today = todayInTz(TZ);
  const fixed = body.written_date || null;
  if (fixed && !isYmd(fixed)) throw new ExportError('invalid_date');
  if (fixed && fixed > today) throw new ExportError('future_date');
  if (fixed && Date.parse(today) - Date.parse(fixed) > 366 * 86400000) throw new ExportError('old_date');

  const invoiceIds = [...new Set(keys.map((k) => Number(k.split(':')[0])))].sort((x, y) => x - y);
  try {
    return await sequelize.transaction(async (transaction) => {
      // 청구서 행을 먼저 잠근다 — 발행 방식이 바뀌는 사이 두 파일이 같은 돈을 담는 것(다른 열쇠)은 UNIQUE 가 못 막는다
      await Invoice.findAll({ where: { id: { [Op.in]: invoiceIds }, business_id: businessId }, attributes: ['id'], order: [['id', 'ASC']], lock: transaction.LOCK.UPDATE, transaction });
      return makeBatch({ businessId, userId, body, keys, fixed, today, invoiceIds, transaction });
    });
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') throw new ExportError('already_exported', 409);
    throw e;
  }
}

async function makeBatch({ businessId, userId, body, keys, fixed, today, invoiceIds, transaction }) {
  const { TaxInvoiceExport } = require('../models');
  const { supplier, units } = await loadUnits(businessId, { onlyInvoiceIds: invoiceIds });
  if (supplier.missing.length) throw new ExportError('supplier_incomplete', 409, { missing: supplier.missing });
  const byKey = new Map(units.map((u) => [u.key, u]));
  const bad = keys.filter((k) => !byKey.has(k) || byKey.get(k).reason)
    .map((k) => ({ key: k, reason: byKey.has(k) ? byKey.get(k).reason : 'not_pending' }));
  if (bad.length) throw new ExportError(bad.every((b) => b.reason === 'already_exported') ? 'already_exported' : 'units_changed', 409, { units: bad });

  const picked = keys.map((k) => byKey.get(k));
  const total = (f) => picked.reduce((a, u) => a + Number(u.row[f]), 0);
  const c = body.confirmed || {};
  if (Number(c.count) !== picked.length || Number(c.supply_total) !== total('supply') || Number(c.vat_total) !== total('vat')) {
    throw new ExportError('changed', 409);   // 창을 연 뒤 금액·대상이 바뀌었다
  }

  const batchKey = `${today.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
  const records = picked.map((u) => {
    const writtenDate = fixed || u.default_date;
    return {
      business_id: businessId, batch_key: batchKey, invoice_id: u.row.invoice_id, installment_id: u.row.installment_id || null,
      open_key: u.key, written_date: writtenDate, supply: u.row.supply, vat: u.row.vat,
      receipt_code: u.row.stage === 'before_payment' ? '02' : '01',
      cells: cellsOf({ row: u.row, inv: u.inv, supplier, buyer: u.buyer, writtenDate }),
      created_by: userId,
    };
  });
  await TaxInvoiceExport.bulkCreate(records, { transaction });
  return { batch_key: batchKey, count: records.length, supply_total: total('supply'), vat_total: total('vat') };
}

/** 묶음 목록 — 줄마다 지금 상태를 파생: issued(번호 있음) · waiting(번호 대기) · changed(더는 대상 아님·금액 다름) · released(풀림) */
async function listBatches(businessId, { limit = 20, batchKey = null } = {}) {
  const models = require('../models');
  const { TaxInvoiceExport } = models;
  const { sequelize } = require('../config/database');
  // 아직 안 끝난 묶음이 최근 20개 뒤로 밀려 사라지지 않게 최근 200묶음까지 보고 «안 끝난 것» 을 앞에 둔다
  const heads = await TaxInvoiceExport.findAll({
    where: { business_id: businessId, ...(batchKey ? { batch_key: batchKey } : {}) },
    attributes: ['batch_key', [sequelize.fn('MAX', sequelize.col('id')), 'last_id']],
    group: ['batch_key'], order: [[sequelize.literal('last_id'), 'DESC']], limit: 200, raw: true,
  });
  if (!heads.length) return [];
  const lines = await TaxInvoiceExport.findAll({
    where: { business_id: businessId, batch_key: { [Op.in]: heads.map((h) => h.batch_key) } },
    order: [['id', 'ASC']],
  });
  const ids = [...new Set(lines.map((l) => l.invoice_id))];
  const rows = [];
  for (let i = 0; i < ids.length; i += 500) {   // fetchReceiptRows 는 한 번에 1000건까지
    rows.push(...await fetchReceiptRows(models, { business_id: businessId, id: { [Op.in]: ids.slice(i, i + 500) } }));
  }
  const rowBy = new Map(rows.filter((r) => r.kind === 'tax').map((r) => [unitKey(r.invoice_id, r.installment_id), r]));
  const batches = new Map(heads.map((h) => [h.batch_key, { batch_key: h.batch_key, created_at: null, lines: [] }]));
  for (const l of lines) {
    const row = rowBy.get(unitKey(l.invoice_id, l.installment_id));
    const state = l.released_at ? 'released'
      : row && row.status === 'issued' ? 'issued'
        : row && row.effective === 'pending' && Number(row.supply) === Number(l.supply) && Number(row.vat) === Number(l.vat) ? 'waiting' : 'changed';
    const b = batches.get(l.batch_key);
    b.created_at = b.created_at || l.createdAt || l.created_at;
    b.lines.push({
      id: Number(l.id), invoice_id: l.invoice_id, installment_id: l.installment_id,
      label: l.cells[21], recipient_name: l.cells[12], written_date: dateOnlyOf(l.written_date),
      supply: Number(l.supply), vat: Number(l.vat), receipt_code: l.receipt_code,
      state, issued_no: state === 'issued' ? row.issued_no : null,
    });
  }
  const out = [...batches.values()].map((b) => ({
    ...b,
    waiting: b.lines.filter((l) => l.state === 'waiting').length,
    changed: b.lines.filter((l) => l.state === 'changed').length,
    open: b.lines.some((l) => l.state === 'waiting' || l.state === 'changed'),
  }));
  return [...out.filter((b) => b.open), ...out.filter((b) => !b.open)].slice(0, limit);
}

/** 홈택스 파일 — 저장해 둔 칸 그대로. 앞 6줄은 공식 양식, 자료는 7행부터, 모든 칸 텍스트. */
function bulkFile(cellRows) {
  return buildXlsx([{ name: SHEET_NAME, rows: [...FORM_HEAD, ...cellRows], headerRows: FORM_HEAD.length, textColumns: COLS, widths: new Array(COLS).fill(14) }]);
}

async function batchFile(businessId, batchKey) {
  const { TaxInvoiceExport } = require('../models');
  // 다시 받은 파일에는 «번호 대기» 줄만 — 이미 발행됐거나(두 번 발행) 풀었거나(다른 파일에 담겼을 수 있음) 달라진 줄(올리면 안 됨)은 뺀다.
  const batch = (await listBatches(businessId, { batchKey }))[0];
  if (!batch) throw new ExportError('not_found', 404);
  const ids = batch.lines.filter((l) => l.state === 'waiting').map((l) => l.id);
  if (!ids.length) throw new ExportError('nothing_waiting', 409);
  const lines = await TaxInvoiceExport.findAll({ where: { business_id: businessId, id: { [Op.in]: ids } }, order: [['id', 'ASC']] });
  return { buffer: await bulkFile(lines.map((l) => l.cells)), filename: `hometax-bulk-${batchKey}.xlsx`, count: lines.length };
}

/** «홈택스에 올리지 않았어요» — 열린 줄을 풀어 다시 대기로. 이미 발행된 줄은 풀지 않는다. */
async function releaseLines(businessId, batchKey, userId, ids) {
  const { TaxInvoiceExport } = require('../models');
  const batch = (await listBatches(businessId, { batchKey }))[0];
  if (!batch) throw new ExportError('not_found', 404);
  const want = Array.isArray(ids) ? new Set(ids.map(Number)) : null;
  const target = batch.lines.filter((l) => (l.state === 'waiting' || l.state === 'changed') && (!want || want.has(l.id)));
  if (!target.length) throw new ExportError('nothing_to_release', 409);
  await TaxInvoiceExport.update(
    { open_key: null, released_at: new Date(), released_by: userId },
    { where: { business_id: businessId, batch_key: batchKey, id: { [Op.in]: target.map((l) => l.id) }, released_at: null } },
  );
  return { released: target.length, invoice_ids: [...new Set(target.map((l) => l.invoice_id))], line_ids: target.map((l) => l.id) };
}

/** 이 청구서에 열린 파일 줄이 있나 — 있으면 발행 방식(회차마다/한 번에)을 못 바꾼다(번호를 적을 길이 막힌다). 풀면 다시 바꿀 수 있다. */
async function hasOpenLine(invoiceId) {
  const { TaxInvoiceExport } = require('../models');
  return (await TaxInvoiceExport.count({ where: { invoice_id: invoiceId, open_key: { [Op.ne]: null } } })) > 0;
}

module.exports = {
  isOpenFor, hasOpenLine, MAX_UNITS, COLS, ExportError, isYmd, cutBytes, supplierOf, buyerOf, excludeReason, cellsOf,
  loadUnits, listCandidates, createBatch, listBatches, batchFile, bulkFile, releaseLines,
};
