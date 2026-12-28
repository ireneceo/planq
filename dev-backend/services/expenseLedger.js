// 비용 계산은 여기 한 곳 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §3)
//   인사이트 개요·수익성·재무 탭이 모두 이 함수를 부른다 — 식을 stats.js 에 다시 적지 않는다.
//   ★ 비용 한 줄 = 부가세 포함 지급액. 매출(결제 원장)이 부가세 포함이라 같은 기준이어야 이익이 맞는다.
//     «공급가 기준» 으로 바꿀 일이 생기면 costOf 와 매출을 **같이** 바꾼다.
//   ★ 인건비를 두 번 세지 않는다: 재무·개요 = 고정비 + 비용 · 수익성 = 시간×단가 + 그 프로젝트 비용. 비용 분류에 인건비가 없다.
const { Op } = require('sequelize');
const { dateOnlyOf } = require('../utils/dateOnly');

const CATEGORIES = ['outsourcing', 'supplies', 'software', 'rent', 'marketing', 'travel', 'meals', 'fees', 'tax', 'other'];
const OVERHEAD_CATEGORIES = ['payroll', 'rent', 'saas', 'legal', 'benefits', 'marketing', 'other'];
const CYCLES = ['monthly', 'quarterly', 'yearly'];
const VAT_DIVISOR = 1.1;
const MAX_AMOUNT = 9999999999;

const costOf = (row) => Number(row.total_amount) || 0;

// ── 한 줄의 공급가·부가세 ──
const decimalsOf = (currency) => (currency === 'KRW' || currency === 'JPY' ? 0 : 2);
const roundTo = (n, d) => { const k = 10 ** d; return (Math.sign(n) * Math.round(Math.abs(n) * k + 1e-6)) / k || 0; };
const fitsDecimals = (n, d) => Math.abs(n * 10 ** d - Math.round(n * 10 ** d)) < 1e-6;

/**
 * 합계 → { supply, vat, total }. vat 를 주면 그 값, 안 주면 vatIncluded(10%) 로 나눈다. 틀린 값이면 null.
 *   음수(환불·수정세금계산서)는 부호만 옮긴다.
 */
function splitTotal({ total, vat = null, vatIncluded = false, currency = 'KRW' }) {
  const isNumeric = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '');
  if (!isNumeric(total) || !(vat === null || vat === undefined || vat === '' || isNumeric(vat))) return null;   // true·[5] 가 1원·5원이 되지 않게
  const d = decimalsOf(currency);
  const t = Number(total);
  if (total === '' || total === null || !Number.isFinite(t) || t === 0 || Math.abs(t) > MAX_AMOUNT || !fitsDecimals(t, d)) return null;
  let v;
  if (vat !== null && vat !== undefined && vat !== '') {
    v = Number(vat);
    if (!Number.isFinite(v) || !fitsDecimals(v, d) || Math.abs(v) > Math.abs(t) || (v !== 0 && Math.sign(v) !== Math.sign(t))) return null;
  } else {
    v = vatIncluded ? roundTo(t - roundTo(t / VAT_DIVISOR, d), d) : 0;
  }
  return { supply: roundTo(t - v, d), vat: v || 0, total: t };
}

// ── 고정비 — 기간에 걸친 달마다 (한 달 금액 × 겹친 날 수 / 그 달의 날 수) ──
const DAY = 86400000;
const dayNo = (ymd) => { const t = Date.parse(`${String(ymd).slice(0, 10)}T00:00:00Z`); return Number.isNaN(t) ? null : t / DAY; };
const monthlyOf = (o) => { const a = Number(o.amount) || 0; return o.cycle === 'yearly' ? a / 12 : o.cycle === 'quarterly' ? a / 3 : a; };

/** 한 항목이 기간 [from, to](양 끝 포함)에 쓴 몫 — 반올림하지 않는다 */
function allocOne(item, from, to) {
  const start = item.starts_at ? dayNo(dateOnlyOf(item.starts_at)) : -Infinity;
  const end = item.ends_at ? dayNo(dateOnlyOf(item.ends_at)) : Infinity;
  const a = Math.max(dayNo(from) ?? Infinity, start);
  const b = Math.min(dayNo(to) ?? -Infinity, end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b) return 0;
  const m = monthlyOf(item);
  let sum = 0;
  const first = new Date(a * DAY);
  for (let y = first.getUTCFullYear(), mo = first.getUTCMonth(); ; mo += 1) {
    const ms = Date.UTC(y, mo, 1) / DAY;
    const next = Date.UTC(y, mo + 1, 1) / DAY;
    if (ms > b) break;
    sum += (m * (Math.min(b, next - 1) - Math.max(a, ms) + 1)) / (next - ms);
  }
  return sum;
}
const overheadAlloc = (items, from, to) => items.reduce((s, o) => s + allocOne(o, from, to), 0);

// ── 읽기 ──
const listOverheads = (businessId) => require('../models').OverheadItem.findAll({
  where: { business_id: businessId }, attributes: ['id', 'category', 'name', 'amount', 'cycle', 'starts_at', 'ends_at'], raw: true,
});

/** 통계에 세는 비용 줄 — 뺀 줄·다른 통화는 여기서 걸러진다 */
async function countedExpenses(businessId, from, to, home) {
  const { Expense } = require('../models');
  if (dayNo(from) === null || dayNo(to) === null) return [];
  return Expense.findAll({
    where: { business_id: businessId, counted: true, currency: home, incurred_on: { [Op.between]: [from, to] } },
    attributes: ['project_id', 'category', 'total_amount', 'incurred_on'], raw: true,
  });
}

/** 세그먼트 — 공통 비용(프로젝트 없음)은 고정비처럼 어느 쪽에나 들어간다 */
async function segmentFilter(businessId, segment) {
  if (segment !== 'client' && segment !== 'internal') return () => true;
  const { Project } = require('../models');
  const ids = new Set((await Project.findAll({ where: { business_id: businessId, kind: segment }, attributes: ['id'], raw: true, paranoid: false })).map((p) => Number(p.id)));
  return (r) => r.project_id == null || ids.has(Number(r.project_id));
}

/** 총비용 = 고정비 몫 + 비용 합. 개요·재무 탭이 같이 쓴다. */
async function costSummary(businessId, { from, to, segment = 'all', home }) {
  const [overheads, rows, keep] = await Promise.all([
    listOverheads(businessId), countedExpenses(businessId, from, to, home), segmentFilter(businessId, segment),
  ]);
  const byCategory = {};
  const add = (k, v) => { if (v) byCategory[k] = (byCategory[k] || 0) + v; };
  for (const o of overheads) add(o.category || 'other', allocOne(o, from, to));
  let direct = 0;
  for (const r of rows) if (keep(r)) { direct += costOf(r); add(`exp_${r.category}`, costOf(r)); }
  const overhead = overheadAlloc(overheads, from, to);
  return {
    overhead, direct, total: overhead + direct,
    by_category: Object.entries(byCategory).map(([category, amount]) => ({ category, amount: Math.round(amount) })).sort((a, b) => b.amount - a.amount),
  };
}

/** 달마다 총비용 — months: [{ month:'YYYY-MM', from, to }] → { 'YYYY-MM': 금액 } */
async function monthlyCosts(businessId, { months, segment = 'all', home }) {
  const out = {};
  if (!months.length) return out;
  const [overheads, rows, keep] = await Promise.all([
    listOverheads(businessId), countedExpenses(businessId, months[0].from, months[months.length - 1].to, home), segmentFilter(businessId, segment),
  ]);
  for (const m of months) out[m.month] = overheadAlloc(overheads, m.from, m.to);
  for (const r of rows) {
    const k = dateOnlyOf(r.incurred_on).slice(0, 7);
    if (k in out && keep(r)) out[k] += costOf(r);
  }
  return out;
}

/** 끝 날짜가 든 달까지 n달 — 마지막 달은 끝 날짜까지만 */
function monthsBack(to, n) {
  const [y, m] = String(to).split('-').map(Number);
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const from = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10);
    const last = new Date(Date.UTC(y, m - i, 0)).toISOString().slice(0, 10);
    out.push({ month: from.slice(0, 7), from, to: i === 0 ? String(to).slice(0, 10) : last });
  }
  return out;
}

/** 프로젝트별 비용 합 — 수익성 탭 */
async function directByProject(businessId, { from, to, home }) {
  const out = {};
  for (const r of await countedExpenses(businessId, from, to, home)) if (r.project_id != null) out[r.project_id] = (out[r.project_id] || 0) + costOf(r);
  return out;
}

/**
 * 분류별 지출은 대표에게만 — 인건비·임대료·외주비가 그대로 보인다. 합계·이익은 종전대로.
 *   보는 사람을 모르는 저장 보고서는 언제나 가린다(services/report_generator).
 */
function hideExpenseDetail(data) {
  if (!data || !Array.isArray(data.expenses_by_category)) return data;
  return { ...data, expenses_by_category: [], expenses_hidden: true, insights: (data.insights || []).filter((i) => i.code !== 'finance_top_expense') };
}

module.exports = {
  CATEGORIES, OVERHEAD_CATEGORIES, CYCLES, MAX_AMOUNT, decimalsOf, costOf, splitTotal, monthlyOf, allocOne, overheadAlloc,
  costSummary, monthlyCosts, monthsBack, directByProject, hideExpenseDetail,
};
