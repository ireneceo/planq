// 통장 입금 줄 ↔ 받을 청구 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §5)
//   ★ 여기는 «제안» 만 한다. 결제 완료는 대표가 고른 뒤 기존 확정 함수(services/invoicePayments)로만 간다 — 돈 상태를 직접 고치지 않는다.
//   ★ 통장 내역은 저장하지 않는다. 출금·0원 줄은 읽자마자 버리고, 잔액은 지문 계산에만 쓴다.
//   matchDeposits 는 DB 를 모르는 순수 함수 — 검산 scripts/check-expense-bank.js.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { Invoice, InvoiceInstallment, InvoicePayment, Client } = require('../models');
const { payerCodeOf, stripCorpMarks } = require('./receiptsDue');
const { markInvoicePaid, markInstallmentPaid } = require('./invoicePayments');
const { addDaysStr, dateStrInTz, startOfDayInTz, todayInTz } = require('../utils/datetime');
const { dateOnlyOf } = require('../utils/dateOnly');
const { ImportError, readTable, cellAt, parseAmount, parseDate, parseTime } = require('./tableImport');

const TZ = 'Asia/Seoul';
const PAID_DAYS = 3;      // 손으로 확인한 결제와 같은 입금으로 볼 날 차이(정한 값)
const MAX_BUNDLE = 12;    // 묶음을 찾아보는 한 고객의 열린 청구 수(정한 값)
const OPEN_STATUSES = ['sent', 'partially_paid', 'overdue'];

const ROLES = [
  { key: 'date', words: ['거래일시', '거래일자', '거래일', '일자', '날짜', '일시'], required: true },
  { key: 'time', words: ['거래시간', '시간'] },
  { key: 'deposit', words: ['입금액', '입금금액', '맡기신금액', '입금'], not: /출금|입금(자|인|은행|계좌|처)/ },
  { key: 'withdraw', words: ['출금액', '출금금액', '찾으신금액', '출금'], not: /입금|출금(자|인|은행|계좌|처)/ },
  { key: 'amount', words: ['거래금액', '금액'], not: /잔액/ },
  { key: 'kind', words: ['거래구분', '구분'] },
  { key: 'balance', words: ['거래후잔액', '잔액'] },
  { key: 'text', words: ['기재내용', '적요', '거래내용', '내용', '의뢰인', '입금자', '보낸분', '메모'], required: true, multi: true },
];
const SPEC = { roles: ROLES, complete: (m) => m.date !== undefined && (m.deposit !== undefined || m.amount !== undefined) && !!(m.text && m.text.length) };

// ── 입금 줄 ──
/** 표 → 입금 줄만. DB 를 보지 않는다. */
function parseDeposits(businessId, input) {
  const table = readTable(input, SPEC);
  if (table.needs_mapping) return table;
  const m = table.mapping;
  const skipped = { unreadable: 0, withdrawal: 0 };
  const seen = new Map();
  const lines = [];
  for (const row of table.rows) {
    const when = parseDate(cellAt(row, m.date));
    const raw = parseAmount(cellAt(row, m.deposit !== undefined ? m.deposit : m.amount));
    if (!when || raw === undefined) { skipped.unreadable += 1; continue; }
    const out = m.deposit === undefined && /출금|지급/.test(cellAt(row, m.kind));
    if (!raw || raw < 0 || out) { skipped.withdrawal += 1; continue; }
    const time = when.time || parseTime(cellAt(row, m.time));
    const text = [...new Set((m.text || []).map((i) => cellAt(row, i)).filter(Boolean))].join(' ').replace(/\s+/g, ' ').slice(0, 100);
    const balance = m.balance === undefined ? '' : String(parseAmount(cellAt(row, m.balance)) ?? '');
    const base = [businessId, when.date, time, raw, normAll(text), balance].join('|');
    const n = (seen.get(base) || 0) + 1;   // 값이 모두 같은 줄 — 순번으로 가른다
    seen.set(base, n);
    lines.push({ bank_ref: crypto.createHash('sha256').update(`${base}|${n}`).digest('hex').slice(0, 40), date: when.date, time, amount: raw, text });
  }
  return { read: table.rows.length, skipped, lines };
}

// ── 신호 ──
function normAll(v) { return String(v || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
const nameKey = (v) => normAll(stripCorpMarks(String(v || '').normalize('NFKC')));

/** 입금 글에서 번호 덩어리와 글자를 뽑는다 */
function readText(text) {
  const t = String(text || '').normalize('NFKC');
  return { nums: new Set(t.match(/\d+(?:-\d+)*/g) || []), all: normAll(t), letters: nameKey(t.replace(/[\d-]+/g, ' ')) };
}
function signalsOf(rd, unit) {
  const seq = String(unit.seq || '');
  const number = seq.length >= 3 && (rd.nums.has(seq) || (!!unit.installment_no && (rd.nums.has(`${seq}-${unit.installment_no}`) || rd.nums.has(`${seq}${unit.installment_no}`))));
  const names = (unit.names || []).map(nameKey).filter((n) => n.length >= 2);
  const full = names.some((n) => rd.letters.includes(n) || rd.all.includes(n));
  const partial = !full && rd.letters.length >= 3 && names.some((n) => n.startsWith(rd.letters));
  return { number, full, partial, strong: number || full };
}

/** 합이 target 인 2개 이상 묶음 — 정확히 하나일 때만 돌려준다 */
function onlyBundle(units, target) {
  if (units.length < 2 || units.length > MAX_BUNDLE) return null;
  let found = null;
  for (let mask = 1; mask < 1 << units.length; mask += 1) {
    const pick = units.filter((_, i) => mask & (1 << i));
    if (pick.length < 2 || pick.reduce((s, u) => s + u.amount, 0) !== target) continue;
    if (found) return null;
    found = pick;
  }
  return found;
}

/**
 * @param lines    [{ bank_ref, date, time, amount, text }]
 * @param units    열린 청구 [{ key, client_key, seq, installment_no, names, amount, sent_on, due_date }]
 * @param paidRows bank_ref 없는 결제 원장 [{ id, date, amount, seq, installment_no, names }]
 * @param usedRefs Set<bank_ref>
 * @returns 줄마다 { ...line, result:'used'|'paid'|'sure'|'candidate'|'bundle'|'amount_differs'|'none', units:[key], diff, duplicate }
 */
function matchDeposits(lines, units, paidRows, usedRefs, today = todayInTz(TZ)) {
  const sorted = lines.map((l) => ({ ...l })).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0));
  const usedPaid = new Set();
  const live = [];
  for (const l of sorted) {
    Object.assign(l, { result: 'none', units: [], diff: null, duplicate: false });
    if (usedRefs.has(l.bank_ref)) { l.result = 'used'; continue; }
    const rd = readText(l.text);
    const near = (p) => Math.abs(Date.parse(p.date) - Date.parse(l.date));
    const hit = paidRows.filter((p) => !usedPaid.has(p.id) && p.amount === l.amount && near(p) <= PAID_DAYS * 86400000 && signalsOf(rd, p).strong)
      .sort((a, b) => near(a) - near(b))[0];
    if (hit) { usedPaid.add(hit.id); l.result = 'paid'; continue; }
    const sig = new Map(units.map((u) => [u.key, signalsOf(rd, u)]));
    const same = units.filter((u) => u.amount === l.amount);
    const dateOk = (u) => l.date <= today && (!u.sent_on || l.date >= u.sent_on);
    live.push({ l, sig, same, strong: units.filter((u) => sig.get(u.key).strong), sure: same.filter((u) => sig.get(u.key).strong && dateOk(u)) });
  }
  const claims = new Map();
  for (const x of live) for (const u of x.sure) claims.set(u.key, (claims.get(u.key) || 0) + 1);
  for (const { l, sig, same, strong, sure } of live) {
    if (sure.length === 1 && claims.get(sure[0].key) === 1) { l.result = 'sure'; l.units = [sure[0].key]; continue; }
    if (same.length) {
      const rank = (u) => { const s = sig.get(u.key); return s.number ? 0 : s.full ? 1 : s.partial ? 2 : 3; };
      l.result = 'candidate';
      l.units = [...same].sort((a, b) => rank(a) - rank(b) || String(a.due_date || '9').localeCompare(String(b.due_date || '9'))).map((u) => u.key);
      l.duplicate = sure.some((u) => claims.get(u.key) > 1);
      continue;
    }
    const clients = new Set(strong.map((u) => u.client_key));
    const bundle = clients.size === 1 ? onlyBundle(units.filter((u) => clients.has(u.client_key)), l.amount) : null;
    if (bundle) { l.result = 'bundle'; l.units = bundle.map((u) => u.key); continue; }
    if (strong.length) { l.result = 'amount_differs'; l.units = strong.map((u) => u.key); l.diff = strong.length === 1 ? l.amount - strong[0].amount : null; }
  }
  return sorted;
}

// ── 불러오기 ──
const CLIENT_ATTRS = ['id', 'display_name', 'company_name', 'biz_name'];
const INVOICE_ATTRS = ['id', 'invoice_number', 'title', 'status', 'currency', 'grand_total', 'installment_mode', 'client_id', 'sent_at', 'issued_at', 'due_date', 'notify_payer_name', 'recipient_business_name', 'meta'];
const unitKey = (invoiceId, installmentId) => `${invoiceId}:${installmentId || 0}`;

function identityOf(inv, client, inst) {
  const code = payerCodeOf(inv, client);
  const seq = (/^\d+/.exec(code) || [''])[0];
  return {
    seq, installment_no: inst ? inst.installment_no : null,
    names: [code.slice(seq.length), client && client.biz_name, client && client.company_name, client && client.display_name,
      client ? null : inv.recipient_business_name, inv.notify_payer_name, inst && inst.notify_payer_name].filter(Boolean),
  };
}

async function openUnits(businessId, invoiceIds = null) {
  const rows = await Invoice.findAll({
    where: { business_id: businessId, status: { [Op.in]: OPEN_STATUSES }, currency: 'KRW', ...(invoiceIds ? { id: { [Op.in]: invoiceIds } } : {}) },
    attributes: INVOICE_ATTRS,
    include: [{ model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
  });
  const clientIds = [...new Set(rows.map((r) => r.client_id).filter(Boolean))];
  const clients = new Map((clientIds.length ? await Client.findAll({ where: { id: { [Op.in]: clientIds }, business_id: businessId }, attributes: CLIENT_ATTRS, paranoid: false }) : []).map((c) => [c.id, c]));
  const units = [];
  for (const inv of rows) {
    const client = clients.get(inv.client_id) || null;
    const sent = inv.sent_at || inv.issued_at;
    const base = {
      invoice_id: inv.id, invoice_number: inv.invoice_number, title: inv.title, client_key: client ? `c${client.id}` : `i${inv.id}`,
      client_name: (client && (client.biz_name || client.company_name || client.display_name)) || inv.recipient_business_name || '',
      sent_on: sent ? dateStrInTz(new Date(sent), TZ) : null,
    };
    const parts = inv.installment_mode === 'split' ? inv.installments.filter((i) => i.status !== 'paid' && i.status !== 'canceled') : [null];
    for (const inst of parts) {
      units.push({
        ...base, ...identityOf(inv, client, inst), key: unitKey(inv.id, inst && inst.id), installment_id: inst ? inst.id : null,
        label: inst ? inst.label : null, amount: Number(inst ? inst.amount : inv.grand_total), due_date: dateOnlyOf((inst && inst.due_date) || inv.due_date) || null,
      });
    }
  }
  return units;
}

/** 손으로 확인한 결제(지문 없음 · 카드 결제 제외) */
async function manualPayments(businessId, from, to) {
  const rows = await InvoicePayment.findAll({
    where: { bank_ref: null, pg_provider: null, paid_at: { [Op.gte]: startOfDayInTz(from, TZ), [Op.lt]: startOfDayInTz(addDaysStr(to, 1), TZ) } },
    include: [{ model: Invoice, where: { business_id: businessId, currency: 'KRW' }, attributes: INVOICE_ATTRS }],
  });
  const clientIds = [...new Set(rows.map((r) => r.Invoice.client_id).filter(Boolean))];
  const instIds = rows.map((r) => r.installment_id).filter(Boolean);
  const [cs, is] = await Promise.all([
    clientIds.length ? Client.findAll({ where: { id: { [Op.in]: clientIds }, business_id: businessId }, attributes: CLIENT_ATTRS, paranoid: false }) : [],
    instIds.length ? InvoiceInstallment.findAll({ where: { id: { [Op.in]: instIds } }, attributes: ['id', 'installment_no', 'notify_payer_name'] }) : [],
  ]);
  const clients = new Map(cs.map((c) => [c.id, c]));
  const insts = new Map(is.map((i) => [i.id, i]));
  return rows.map((r) => ({
    id: r.id, date: dateStrInTz(new Date(r.paid_at), TZ), amount: Number(r.amount),
    ...identityOf(r.Invoice, clients.get(r.Invoice.client_id) || null, insts.get(r.installment_id) || null),
  }));
}

async function usedRefsOf(businessId, refs) {
  if (!refs.length) return new Set();
  const rows = await InvoicePayment.findAll({
    where: { bank_ref: { [Op.in]: refs } }, attributes: ['bank_ref'],
    include: [{ model: Invoice, where: { business_id: businessId }, attributes: [] }], raw: true,
  });
  return new Set(rows.map((r) => r.bank_ref));
}

async function preview(businessId, input) {
  const parsed = parseDeposits(businessId, input);
  if (parsed.needs_mapping) return parsed;
  const { lines } = parsed;
  const counts = { used: 0, paid: 0, sure: 0, candidate: 0, bundle: 0, amount_differs: 0, none: 0 };
  if (!lines.length) return { read: parsed.read, skipped: parsed.skipped, counts, lines: [], units: [] };
  const dates = lines.map((l) => l.date).sort();
  const [units, paid, used] = await Promise.all([
    openUnits(businessId),
    manualPayments(businessId, addDaysStr(dates[0], -PAID_DAYS), addDaysStr(dates[dates.length - 1], PAID_DAYS)),
    usedRefsOf(businessId, lines.map((l) => l.bank_ref)),
  ]);
  const out = matchDeposits(lines, units, paid, used);
  const shown = new Set();
  for (const l of out) { counts[l.result] += 1; l.units.forEach((k) => shown.add(k)); }
  return {
    read: parsed.read, skipped: parsed.skipped, counts, lines: out,
    units: units.filter((u) => shown.has(u.key)).map(({ key, invoice_id, installment_id, installment_no, invoice_number, title, label, client_name, amount, due_date }) => ({ key, invoice_id, installment_id, installment_no, invoice_number, title, label, client_name, amount, due_date })),
  };
}

// ── 반영 ──
/** 줄 하나를 다시 본다. 화면이 보낸 금액·청구를 믿지 않는다. → { units } 또는 { reason } */
async function checkItem(businessId, it, today) {
  const refs = Array.isArray(it.units) ? it.units : [];
  const when = parseDate(it.date);
  const amount = Number(it.amount);
  if (!/^[0-9a-f]{40}$/.test(String(it.bank_ref || '')) || !when || when.date > today || !(amount > 0) || !refs.length || refs.length > MAX_BUNDLE) return { reason: 'changed' };
  const keys = refs.map((u) => unitKey(Number(u && u.invoice_id), Number((u && u.installment_id) || 0)));
  if (new Set(keys).size !== keys.length || refs.some((u) => !Number.isInteger(Number(u && u.invoice_id)))) return { reason: 'changed' };
  if ((await usedRefsOf(businessId, [it.bank_ref])).size) return { reason: 'already_used' };
  const ids = [...new Set(refs.map((u) => Number(u.invoice_id)))];
  const open = new Map((await openUnits(businessId, ids)).map((u) => [u.key, u]));
  const units = keys.map((k) => open.get(k));
  if (units.some((u) => !u)) {
    const paidInvoices = await Invoice.count({ where: { id: { [Op.in]: ids }, business_id: businessId, status: 'paid' } });
    const instIds = refs.map((u) => Number(u.installment_id)).filter(Boolean);
    const paidInst = instIds.length ? await InvoiceInstallment.count({ where: { id: { [Op.in]: instIds }, invoice_id: { [Op.in]: ids }, status: 'paid' }, include: [{ model: Invoice, where: { business_id: businessId }, attributes: [] }] }) : 0;
    return { reason: paidInvoices || paidInst ? 'already_paid' : 'changed' };
  }
  if (units.reduce((s, u) => s + u.amount, 0) !== amount) return { reason: 'changed' };
  return { units, when };
}

async function apply(businessId, items, { userId, ip, io }) {
  if (!Array.isArray(items) || !items.length || items.length > 500) throw new ImportError('invalid_items');
  // GET_LOCK 은 연결에 묶인다 — 트랜잭션 하나로 같은 연결을 쥔다(확정은 각자 자기 트랜잭션).
  const lock = `planq:bankmatch:${businessId}`;
  const holder = await sequelize.transaction();
  let got = false;
  try {
    const [[g]] = await sequelize.query('SELECT GET_LOCK(?, 5) AS g', { replacements: [lock], transaction: holder });
    got = Number(g.g) === 1;
    if (!got) throw new ImportError('busy', 409);
    const today = todayInTz(TZ);
    const out = { applied: 0, amount: 0, skipped: [] };
    for (const it of items) {
      const c = await checkItem(businessId, it || {}, today);
      if (c.reason) { out.skipped.push({ bank_ref: String((it && it.bank_ref) || '').slice(0, 40), reason: c.reason }); continue; }
      const time = parseTime(it.time) || c.when.time || '12:00:00';
      const paidAt = new Date(Math.min(Date.parse(`${c.when.date}T${time}+09:00`), Date.now()));
      const memo = `통장 대조 · ${String(it.text || '').replace(/\s+/g, ' ').trim().slice(0, 30)}`;
      let done = 0;
      let failed = null;
      for (const u of c.units) {
        // ★ source 는 'manual' 그대로 — 다른 값이면 markInstallmentPaid 가 초안·취소 청구서를 막지 않는다
        const args = { businessId, invoiceId: u.invoice_id, paidAt, markedByUserId: userId, method: 'bank_transfer', io, source: 'manual', actor: { userId, ip }, bankRef: it.bank_ref, ledgerMemo: memo };
        try {
          const r = u.installment_id ? await markInstallmentPaid({ ...args, installmentId: u.installment_id }) : await markInvoicePaid(args);
          if (r.alreadyPaid) { failed = 'already_paid'; break; }
          done += 1;
          out.amount += u.amount;
        } catch (e) {
          if (e.code !== 'NOT_FOUND' && e.code !== 'INVALID_STATE') console.error('[bank-match apply]', e.message);
          failed = e.code === 'NOT_FOUND' || e.code === 'INVALID_STATE' ? 'changed' : 'failed';
          break;
        }
      }
      if (done) out.applied += 1;
      if (failed) out.skipped.push({ bank_ref: it.bank_ref, reason: done ? 'partial' : failed });
    }
    return out;
  } finally {
    if (got) await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [lock], transaction: holder }).catch(() => null);
    await holder.rollback().catch(() => null);
  }
}

module.exports = { parseDeposits, matchDeposits, preview, apply };
