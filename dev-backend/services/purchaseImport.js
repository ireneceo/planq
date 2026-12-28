// 홈택스 매입 세금계산서 목록 → 비용 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §6)
//   미리보기는 아무것도 쓰지 않는다. 저장은 사람이 줄마다 고른 뒤.
//   «고정비에 이미 있음»·«비용 아님» 도 counted=0 으로 저장한다 — 같은 자료를 다시 올려도 또 묻지 않게.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { Business, Expense, Project } = require('../models');
const { CATEGORIES, splitTotal } = require('./expenseLedger');
const { addDaysStr, todayInTz } = require('../utils/datetime');
const { dateOnlyOf } = require('../utils/dateOnly');
const { ImportError, readTable, cellAt, parseAmount, parseDate, MAX_ROWS } = require('./tableImport');

const TZ = 'Asia/Seoul';
const SAME_DAYS = 3;   // 손 입력과 «같아 보임» 으로 볼 날 차이(정한 값 — 써 보고 조정)
const ACTIONS = { add: null, overhead: 'overhead', not_expense: 'not_expense' };

const ROLES = [
  { key: 'date', words: ['작성일자', '작성일'], required: true, not: /품목/ },
  { key: 'approval', words: ['승인번호'] },
  { key: 'vendor_no', words: ['공급자사업자등록번호', '공급자등록번호', '공급자사업자번호'] },
  { key: 'vendor_name', words: ['공급자상호', '공급자명'], not: /이메일/ },
  { key: 'supply', words: ['공급가액'], required: true, not: /품목/ },
  { key: 'vat', words: ['세액'], not: /품목/ },
  { key: 'total', words: ['합계금액', '합계'], not: /품목/ },
  { key: 'item', words: ['품목명', '품목'], not: /품목(일자|규격|수량|단가|공급|세액|비고)/ },
];
const SPEC = {
  roles: ROLES,
  complete: (m) => m.date !== undefined && m.supply !== undefined,
  // «상호» 가 공급자·공급받는자 두 번 나온다. 두 등록번호 칸이 이름으로 갈리면 그 사이의 상호가 공급자 것이다. 안 갈리면 사람이 고른다.
  refine: (mapping, heads) => {
    const m = { ...mapping };
    const nos = heads.map((h, i) => (/등록번호|사업자번호/.test(h) ? i : -1)).filter((i) => i >= 0);
    const names = heads.map((h, i) => (/^(상호|상호명|업체명)$/.test(h) ? i : -1)).filter((i) => i >= 0);
    const buyer = heads.findIndex((h) => /공급받는자.*(등록번호|사업자번호)/.test(h));
    if (m.vendor_no === undefined && nos.length === 1) [m.vendor_no] = nos;
    if (m.vendor_name === undefined && names.length === 1) [m.vendor_name] = names;
    if (m.vendor_name === undefined && names.length > 1 && m.vendor_no !== undefined && buyer > m.vendor_no) {
      const between = names.filter((i) => i > m.vendor_no && i < buyer);
      if (between.length === 1) [m.vendor_name] = between;
    }
    const unsure = (m.vendor_no === undefined && nos.length > 1) || (m.vendor_name === undefined && names.length > 1);
    return { mapping: m, unsure };
  },
};

// 승인번호는 24자리이고 뒤쪽에 영문이 섞일 수 있다 — 숫자만 남기면 서로 다른 계산서가 같은 열쇠가 된다.
//   엑셀이 «2.02612E+23» 처럼 뭉갠 값은 길이가 모자라 버려지고 아래 h: 열쇠로 간다.
function approvalKey(v) {
  const s = String(v || '').normalize('NFKC').replace(/[\s-]/g, '').toLowerCase();
  return /^[0-9a-z]{20,40}$/.test(s) ? s : null;
}
const bizNoOf = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 10 ? d : null; };   // 13자리(주민번호 꼴)는 버린다

/** 표 → 줄. DB 를 보지 않는다. */
function parsePurchases(input) {
  const table = readTable(input, SPEC);
  if (table.needs_mapping) return table;
  const m = table.mapping;
  const skipped = { unreadable: 0, zero: 0 };
  const seen = new Map();
  const lines = [];
  for (const row of table.rows) {
    const when = parseDate(cellAt(row, m.date));
    const supply = parseAmount(cellAt(row, m.supply));
    const vat = m.vat === undefined ? 0 : parseAmount(cellAt(row, m.vat));
    if (!when || supply === undefined || supply === null || vat === undefined) { skipped.unreadable += 1; continue; }
    const total = supply + (vat || 0);
    if (total === 0) { skipped.zero += 1; continue; }
    if (!splitTotal({ total, vat: vat || 0, currency: 'KRW' })) { skipped.unreadable += 1; continue; }
    const no = bizNoOf(cellAt(row, m.vendor_no));
    let key = approvalKey(cellAt(row, m.approval));
    if (!key) {
      const base = [when.date, no || '', supply, vat || 0].join('|');
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      key = `h:${crypto.createHash('sha1').update(`${base}|${n}`).digest('hex')}`;
    }
    const stated = m.total === undefined ? null : parseAmount(cellAt(row, m.total));
    lines.push({
      key, date: when.date, vendor_name: cellAt(row, m.vendor_name).slice(0, 200) || null, vendor_biz_no: no,
      description: cellAt(row, m.item).slice(0, 300) || null, supply, vat: vat || 0, total,
      total_differs: typeof stated === 'number' && stated !== total,
    });
  }
  return { read: table.rows.length, skipped, lines };
}

const requireKrw = (home) => { if (home !== 'KRW') throw new ImportError('krw_only'); };

async function preview(businessId, input, home) {
  requireKrw(home);
  const parsed = parsePurchases(input);
  if (parsed.needs_mapping) return parsed;
  const { lines } = parsed;
  const biz = await Business.findByPk(businessId, { attributes: ['tax_id'] });
  const ours = bizNoOf(biz && biz.tax_id);
  if (ours && lines.length && lines.every((l) => l.vendor_biz_no === ours)) throw new ImportError('looks_like_sales');

  const dates = lines.map((l) => l.date).sort();
  const nos = [...new Set(lines.map((l) => l.vendor_biz_no).filter(Boolean))];
  const [existing, manual, past] = lines.length ? await Promise.all([
    Expense.findAll({ where: { business_id: businessId, source: 'hometax', source_key: { [Op.in]: lines.map((l) => l.key) } }, attributes: ['source_key'], raw: true }),
    Expense.findAll({ where: { business_id: businessId, source: 'manual', incurred_on: { [Op.between]: [addDaysStr(dates[0], -SAME_DAYS), addDaysStr(dates[dates.length - 1], SAME_DAYS)] } }, attributes: ['id', 'incurred_on', 'total_amount'], raw: true }),
    nos.length ? Expense.findAll({ where: { business_id: businessId, source: 'hometax', vendor_biz_no: { [Op.in]: nos } }, attributes: ['vendor_biz_no', 'category', 'project_id', 'counted', 'exclude_reason'], order: [['incurred_on', 'DESC'], ['id', 'DESC']], limit: 5000, raw: true }) : [],
  ]) : [[], [], []];
  const have = new Set(existing.map((e) => e.source_key));
  const last = new Map();
  for (const p of past) if (!last.has(p.vendor_biz_no)) last.set(p.vendor_biz_no, p);
  const usedManual = new Set();
  const count = { new: 0, exists: 0, same_as_manual: 0 };
  const out = lines.map((l) => {
    let status = 'new';
    if (have.has(l.key)) status = 'exists';
    else {
      have.add(l.key);   // 같은 파일에 같은 승인번호가 또 있으면(품목이 여러 줄) 둘째부터는 이미 있음
      const twin = manual.find((x) => !usedManual.has(x.id) && Number(x.total_amount) === l.total
        && dateOnlyOf(x.incurred_on) >= addDaysStr(l.date, -SAME_DAYS) && dateOnlyOf(x.incurred_on) <= addDaysStr(l.date, SAME_DAYS));
      if (twin) { usedManual.add(twin.id); status = 'same_as_manual'; }
    }
    count[status] += 1;
    const p = last.get(l.vendor_biz_no);
    return {
      ...l, status, remembered: !!p,
      action: status !== 'new' ? 'skip' : p && !p.counted ? (p.exclude_reason === 'overhead' ? 'overhead' : 'not_expense') : 'add',
      category: p ? p.category : 'other', project_id: p && p.project_id != null ? Number(p.project_id) : null,
    };
  });
  return { read: parsed.read, used: lines.length, counts: count, skipped: parsed.skipped, lines: out };
}

/** 저장 — 화면 값을 믿지 않고 줄마다 다시 본다 */
async function apply(businessId, userId, items, home) {
  requireKrw(home);
  if (!Array.isArray(items) || !items.length || items.length > MAX_ROWS) throw new ImportError('invalid_items');
  const projectIds = [...new Set(items.map((i) => i && i.project_id).filter(Boolean).map(Number))];
  const projects = new Set((projectIds.length ? await Project.findAll({ where: { id: { [Op.in]: projectIds }, business_id: businessId }, attributes: ['id'], raw: true }) : []).map((p) => Number(p.id)));
  const maxDay = addDaysStr(todayInTz(TZ), 31);
  const out = { created: 0, excluded: 0, exists: 0, skipped: 0 };
  for (const it of items) {
    const when = parseDate(it && it.date);
    const supply = Number(it && it.supply);
    const vat = Number((it && it.vat) || 0);
    const amounts = Number.isFinite(supply) && Number.isFinite(vat) ? splitTotal({ total: supply + vat, vat, currency: 'KRW' }) : null;
    const key = it && typeof it.key === 'string' && (approvalKey(it.key) || (/^h:[0-9a-f]{40}$/.test(it.key) ? it.key : null));
    const okProject = !(it && it.project_id) || projects.has(Number(it.project_id));
    if (!when || when.date > maxDay || !amounts || !key || !Object.hasOwn(ACTIONS, it.action) || !CATEGORIES.includes(it.category) || !okProject) { out.skipped += 1; continue; }
    try {
      await Expense.create({
        business_id: businessId, project_id: it.project_id ? Number(it.project_id) : null, incurred_on: when.date,
        vendor_name: String(it.vendor_name || '').trim().slice(0, 200) || null, vendor_biz_no: bizNoOf(it.vendor_biz_no),
        description: String(it.description || '').trim().slice(0, 300) || null, category: it.category,
        supply_amount: amounts.supply, vat_amount: amounts.vat, total_amount: amounts.total, currency: 'KRW',
        counted: it.action === 'add', exclude_reason: ACTIONS[it.action], source: 'hometax', source_key: key, created_by: userId, updated_by: userId,
      });
      if (it.action === 'add') out.created += 1; else out.excluded += 1;
    } catch (e) {
      if (e.name !== 'SequelizeUniqueConstraintError') throw e;
      out.exists += 1;
    }
  }
  return out;
}

module.exports = { parsePurchases, preview, apply };
