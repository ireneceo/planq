// 필요한 만큼 한 번 충전(녹음 5시간 · Cue 200회) — 잔액·권장 수량·신청·월 정산 **한 곳**.
//   설계: Fable (docs/AI_USAGE_CONTROL_DESIGN.md A) · Irene 2026-12-24 «워크스페이스가 사용하는 양을 알려주고 적절하게 결제하게» (D90)
//
//  - 한 번 사면 끝이다. 정가 전액 · 남은 날 일할 없음 · 자동 갱신 없음. 산 달의 다음 달 말일까지 쓴다.
//    (옛 매달 갱신형은 기간 끝에 990원으로 10시간이 열렸다 — 일할이 없으니 그 구멍이 없다.)
//  - 그달 기본 한도를 먼저 쓰고 넘친 만큼만 충전분에서 뺀다(만료 빠른 것부터).
//      이번 달 실효 한도 = 기본 한도 + 남은 충전분 · 달이 바뀌면 정산: 차감 = min(남은 충전분, max(0, 지난달 사용 − 지난달 기본 한도))
//    정산은 usage_topup_months 한 줄(워크스페이스·종류·달)을 잡은 쪽만 한다 → 두 번 빼지 않는다.
//    그 달의 기본 한도는 그 달에 본 가장 큰 값 — 달 중간에 플랜을 내려도 이미 쓴 몫을 충전분에서 빼 가지 않는다.
//  - 충전분은 그 **결제가 살아 있을 때만**(미결제·결제 완료) 한도에 든다. 취소·환불은 어느 문으로 하든 저절로 닫힌다.
//    보상성 환불만 keep_after_refund 로 남긴다.
//  - 입금 전에 한도가 열리므로 미결제 충전이 있으면 새 충전을 받지 않고, 종류마다 한 달 4묶음까지만 스스로 살 수 있다.
const { sequelize } = require('../config/database');
const { TOPUPS, TOPUP_MAX_PER_MONTH, getTopup } = require('../config/plans');

const pad = (n) => String(n).padStart(2, '0');
const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthStart = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1); };
/** 쓸 수 있는 끝(그 시각 전까지) — 산 달의 다음다음 달 1일 0시 = 다음 달 말일까지 */
const expiryOf = (now) => new Date(now.getFullYear(), now.getMonth() + 2, 1);
const lastDayOf = (expiresAt) => new Date(new Date(expiresAt).getTime() - 12 * 3600e3);   // 마지막 날 정오 — 어느 시간대로 보여도 같은 날짜
const KINDS = ['qnote', 'cue', 'agent'];   // agent = Cue 에이전트 사용량(원) — 켜진 워크스페이스에서만
const LIMIT_KEY = { qnote: 'qnote_minutes_monthly', cue: 'cue_actions_monthly', agent: 'agent_won_monthly' };
const agentOff = (kind, businessId) => kind === 'agent' && !require('./cueAgentFlag').isOn(businessId);
const LIVE = "(p.status IN ('pending', 'paid') OR u.keep_after_refund = 1)";
const topupOfKind = (kind) => Object.values(TOPUPS).find((x) => x.kind === kind) || null;
function err(code, statusCode = 409) { const e = new Error(code); e.code = code; e.statusCode = statusCode; return e; }

const snapshots = new Map();   // 같은 값이면 다시 적지 않는다(한도 확인마다 부르므로)
async function rememberBase(businessId, kind, ym, base, transaction) {
  if (!Number.isFinite(base)) return;
  const key = `${businessId}:${kind}:${ym}`;
  if (!transaction && snapshots.get(key) >= base) return;
  await sequelize.query(
    `INSERT INTO usage_topup_months (business_id, kind, year_month_key, base_limit, created_at) VALUES (?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE base_limit = GREATEST(base_limit, VALUES(base_limit))`,
    { replacements: [businessId, kind, ym, Math.floor(base)], transaction });
  if (snapshots.size > 5000) snapshots.clear();
  if (!transaction) snapshots.set(key, base);
}

/** 그 달 사용량 — 충전 단위로(녹음 = 분, Cue = 횟수, 에이전트 = 원) */
async function usedIn(businessId, kind, ym, transaction) {
  if (kind === 'agent') {   // 회사 키·본인 키로 쓴 것은 charged_won 0 이라 저절로 빠진다
    const [[a]] = await sequelize.query("SELECT COALESCE(SUM(charged_won), 0) AS v FROM cue_agent_usage WHERE business_id = ? AND year_month_key = ? AND key_source = 'platform'",
      { replacements: [businessId, ym], transaction });
    return Number(a.v);
  }
  const [[r]] = await sequelize.query(kind === 'qnote'
    ? 'SELECT COALESCE(SUM(seconds_used), 0) / 60 AS v FROM qnote_usage WHERE business_id = ? AND `year_month` = ?'
    : 'SELECT COALESCE(SUM(action_count), 0) AS v FROM cue_usage WHERE business_id = ? AND `year_month` = ?',
  { replacements: [businessId, ym], transaction });
  return Number(r.v);
}

/** 지난달 정산 — 넘친 만큼 만료 빠른 충전분부터 뺀다. 그 달 줄을 잡은 쪽만 한다. */
async function settleMonth(businessId, kind, ym) {
  return sequelize.transaction(async (t) => {
    const [[m]] = await sequelize.query(
      'SELECT id, base_limit FROM usage_topup_months WHERE business_id = ? AND kind = ? AND year_month_key = ? AND settled_at IS NULL FOR UPDATE',
      { replacements: [businessId, kind, ym], transaction: t });
    if (!m) return 0;
    let over = Math.max(0, Math.floor(await usedIn(businessId, kind, ym, t) - Number(m.base_limit)));
    let taken = 0;
    if (over > 0) {
      const [rows] = await sequelize.query(
        `SELECT u.id, u.units, u.used_units FROM usage_topups u JOIN payments p ON p.id = u.payment_id
          WHERE u.business_id = ? AND u.kind = ? AND u.bought_month <= ? AND u.expires_at > ? AND u.used_units < u.units AND ${LIVE}
          ORDER BY u.expires_at, u.id FOR UPDATE OF u`,
        { replacements: [businessId, kind, ym, monthStart(ym)], transaction: t });
      for (const r of rows) {
        if (over <= 0) break;
        const take = Math.min(over, Number(r.units) - Number(r.used_units));
        await sequelize.query('UPDATE usage_topups SET used_units = used_units + ? WHERE id = ?', { replacements: [take, r.id], transaction: t });
        over -= take; taken += take;
      }
    }
    await sequelize.query('UPDATE usage_topup_months SET settled_at = NOW(), taken_units = ? WHERE id = ?', { replacements: [taken, m.id], transaction: t });
    return taken;
  });
}

const openRows = async (businessId, now) => (await sequelize.query(
  `SELECT u.id, u.kind, u.units, u.used_units, u.expires_at, u.payment_id, p.status AS payment_status
     FROM usage_topups u JOIN payments p ON p.id = u.payment_id
    WHERE u.business_id = ? AND u.expires_at > ? AND ${LIVE} ORDER BY u.expires_at, u.id`,
  { replacements: [businessId, now] }))[0];

async function settledRows(businessId, now = new Date()) {
  let rows = await openRows(businessId, now);
  if (!rows.length) return rows;
  const [due] = await sequelize.query(
    'SELECT kind, year_month_key ym FROM usage_topup_months WHERE business_id = ? AND settled_at IS NULL AND year_month_key < ? ORDER BY year_month_key',
    { replacements: [businessId, ymOf(now)] });
  if (due.length) {
    // 정산이 실패해도 산 몫을 닫지 않는다 — 다음 확인 때 다시 한다
    try { for (const d of due) await settleMonth(businessId, d.kind, d.ym); rows = await openRows(businessId, now); } catch (e) { console.warn('[usageTopup] settle', businessId, e.message); }
  }
  return rows;
}

/**
 * 이번 달 한도에 더할 충전분 { qnote(분), cue(횟수) } — services/plan.getEffectiveLimits 만 부른다.
 *   base = 그 순간의 기본 한도(플랜 + 옛 매달 추가분). 표가 없거나 읽기에 실패하면 0(기본 한도로 돈다).
 */
async function extraFor(businessId, base, now = new Date()) {
  const out = { qnote: 0, cue: 0, agent: 0 };
  try {
    const rows = await settledRows(businessId, now);
    for (const r of rows) out[r.kind] += Math.max(0, Number(r.units) - Number(r.used_units));
    for (const k of KINDS) if (rows.some((r) => r.kind === k)) await rememberBase(businessId, k, ymOf(now), base[k]);
  } catch (e) { console.warn('[usageTopup] extraFor', businessId, e.message); }
  return out;
}

/** 열린 충전마다 남은 양 — 이번 달에 이미 넘겨 쓴 몫까지 뺀 값이라 정산을 기다리지 않는다. */
async function openLeft(businessId, kind, now = new Date()) {
  const rows = (await settledRows(businessId, now)).filter((r) => r.kind === kind);
  if (!rows.length) return [];
  const limit = (await require('./plan').getEffectiveLimits(businessId))[LIMIT_KEY[kind]];
  const total = rows.reduce((s, r) => s + Number(r.units) - Number(r.used_units), 0);
  let over = Math.max(0, Math.ceil(await usedIn(businessId, kind, ymOf(now)) - (limit - total)));
  return rows.map((r) => {
    const left = Number(r.units) - Number(r.used_units); const take = Math.min(left, over); over -= take;
    return { payment_id: Number(r.payment_id), left: left - take, expires_at: r.expires_at };
  });
}
/** 화면용 — 남은 합계와 가장 먼저 끝나는 날 */
async function balance(businessId, kind, now = new Date()) {
  const open = (await openLeft(businessId, kind, now)).filter((r) => r.left > 0);
  return { remaining: open.reduce((s, r) => s + r.left, 0), last_day: open.length ? lastDayOf(open[0].expires_at) : null };
}
/** 설정 화면 «충전» 카드 — 금액을 물을 수 있는지·권장 수량은 limitApproval 이 낸다(판정 한 곳) */
const catalogFor = (businessId, planCode) => Promise.all(Object.values(TOPUPS).filter((x) => x.available_in.includes(planCode) && !agentOff(x.kind, businessId)).map(async (x) => ({
  code: x.code, kind: x.kind, name_ko: x.name_ko, name_en: x.name_en, price: x.price, units: x.units, ...(await balance(businessId, x.kind)),
})));

/** 이 속도면 말일까지 얼마나 모자라고 몇 묶음이 맞나 — 화면은 이 값만 읽는다(설계 A-3). */
async function recommend(businessId, kind, limit, now = new Date()) {
  const pack = topupOfKind(kind);
  const used = await usedIn(businessId, kind, ymOf(now));
  const day = now.getDate();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  let perDay = used / day;
  if (kind === 'qnote') {
    const [[w]] = await sequelize.query('SELECT COALESCE(SUM(seconds), 0) / 60 AS v FROM qnote_usage_events WHERE business_id = ? AND created_at > ? AND created_at <= ?',
      { replacements: [businessId, new Date(now.getTime() - 7 * 86400e3), now] });
    perDay = Math.max(perDay, Number(w.v) / 7);
  }
  const early = day <= 3;   // 달 초 며칠로는 속도를 믿지 않는다
  const short = Number.isFinite(limit) && !early ? Math.max(0, Math.round(used + perDay * (days - day) - limit)) : 0;
  return {
    used: Math.floor(used), limit: Number.isFinite(limit) ? limit : null,
    per_day: Math.round(perDay), short, early,
    packs: Math.min(TOPUP_MAX_PER_MONTH, Math.max(1, Math.ceil(short / pack.units))),
  };
}

async function boughtThisMonth(businessId, kind, now, transaction) {
  const [[r]] = await sequelize.query(
    `SELECT COALESCE(SUM(u.quantity), 0) n FROM usage_topups u JOIN payments p ON p.id = u.payment_id
      WHERE u.business_id = ? AND u.kind = ? AND u.bought_month = ? AND p.status IN ('pending', 'paid')`,
    { replacements: [businessId, kind, ymOf(now)], transaction });
  return Number(r.n);
}
async function hasUnpaid(businessId, transaction) {
  const [[r]] = await sequelize.query("SELECT COUNT(*) n FROM payments WHERE business_id = ? AND kind = 'topup' AND status = 'pending'", { replacements: [businessId], transaction });
  return Number(r.n) > 0;
}
/** 최근 3달 중 2달에 충전했나 — «플랜을 올리는 편이 나을 수 있어요» 한 줄 */
async function oftenBuys(businessId, kind, now) {
  const from = ymOf(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  const [[r]] = await sequelize.query(
    `SELECT COUNT(DISTINCT u.bought_month) n FROM usage_topups u JOIN payments p ON p.id = u.payment_id
      WHERE u.business_id = ? AND u.kind = ? AND u.bought_month >= ? AND p.status IN ('pending', 'paid')`, { replacements: [businessId, kind, from] });
  return Number(r.n) >= 2;
}

/** 지금 이 종류를 살 수 있나 — 막힌 이유 하나 또는 null. 체험·면제·무료 판정은 추가 구매와 같은 함수들. */
async function blockedReason(businessId, kind, now = new Date(), transaction) {
  const { biz, plan, exempt } = await require('./plan').getBusinessPlan(businessId);
  const pack = topupOfKind(kind);
  if (!biz || !pack || agentOff(kind, businessId)) return 'not_available';
  if (exempt) return 'exempt';
  if (plan.code === 'free') return 'free_plan';
  const { Business } = require('../models');
  // 체험 여부는 캐시가 아니라 지금 값으로 본다
  if (require('./addonBilling').trialBlocksAddon(await Business.findByPk(businessId, { attributes: ['id', 'subscription_status'], transaction }))) return 'trial';
  if (!pack.available_in.includes(plan.code)) return 'not_available';
  if (await hasUnpaid(businessId, transaction)) return 'topup_unpaid';
  if (await boughtThisMonth(businessId, kind, now, transaction) >= TOPUP_MAX_PER_MONTH) return 'topup_month_limit';
  return null;
}

/** 확인 창에 보일 금액·기한·쓴 양 — quantity 를 안 주면 권장 수량. 신청도 이 함수의 값과 같은지 본다. */
async function quote(businessId, kind, quantity = null, now = new Date()) {
  const pack = topupOfKind(kind);
  const { currency } = await require('./addonBilling').addonCurrencyContext(businessId);
  const unitPrice = pack.price[currency];
  if (unitPrice == null) return null;
  const limits = await require('./plan').getEffectiveLimits(businessId);
  const usage = await recommend(businessId, kind, limits[LIMIT_KEY[kind]], now);
  const maxQuantity = Math.max(0, TOPUP_MAX_PER_MONTH - await boughtThisMonth(businessId, kind, now));
  usage.packs = Math.min(usage.packs, Math.max(1, maxQuantity));   // 이번 달에 더 살 수 있는 만큼만 권한다
  const qty = Math.min(Math.max(1, Number.isInteger(quantity) ? quantity : usage.packs), Math.max(1, maxQuantity));
  return {
    mode: 'topup', code: pack.code, quantity: qty, max_quantity: maxQuantity, pack_units: pack.units, units: pack.units * qty,
    unit_price: unitPrice, charge_amount: unitPrice * qty, currency,
    last_day: lastDayOf(expiryOf(now)).toISOString(),   // 이 날까지 쓴다
    recommended: { packs: usage.packs, amount: unitPrice * usage.packs },
    usage, often: await oftenBuys(businessId, kind, now),
  };
}

/** 충전 신청 — 한도는 바로 열리고 정가 청구서(미결제) 하나가 생긴다. */
async function order({ businessId, kind, quantity, userId, now = new Date() }) {
  const pack = topupOfKind(kind);
  const qty = Number(quantity);
  if (!pack || !Number.isInteger(qty) || qty < 1 || qty > TOPUP_MAX_PER_MONTH) throw err('invalid_quantity', 400);
  const { currency } = await require('./addonBilling').addonCurrencyContext(businessId);
  const price = pack.price[currency];
  if (price == null) throw err('not_available');
  const { Payment, Business } = require('../models');
  const planEngine = require('./plan');
  planEngine.invalidateBusinessCache(businessId);
  const limits = await planEngine.getEffectiveLimits(businessId);
  const extra = await extraFor(businessId, { qnote: Infinity, cue: Infinity, agent: Infinity }, now);
  const base = limits[LIMIT_KEY[kind]] - extra[kind];

  const pay = await sequelize.transaction(async (t) => {
    // 같은 워크스페이스 신청을 한 줄로 세운다(두 번 눌림·동시 신청) — 이름 잠금이라 결제·업체 행 잠금 순서에 끼지 않는다(creditPurchase 와 같은 방식)
    const lock = `planq_topup_${businessId}`;
    const [[g]] = await sequelize.query('SELECT GET_LOCK(?, 5) AS g', { replacements: [lock], transaction: t });
    if (!g || Number(g.g) !== 1) throw err('addon_request_in_progress');
    try {
      // 잠금 읽기 — 이름 잠금은 커밋보다 먼저 풀리므로, 앞 신청이 아직 커밋 전이면 여기서 기다렸다가 그 청구서를 본다(동시에 셋 눌러 둘 생기던 것 — 2026-12-24 실측).
      await sequelize.query("SELECT id FROM payments WHERE business_id = ? AND kind = 'topup' AND status = 'pending' FOR UPDATE", { replacements: [businessId], transaction: t });
      const why = await blockedReason(businessId, kind, now, t);
      if (why) throw err(why);
      if (await boughtThisMonth(businessId, kind, now, t) + qty > TOPUP_MAX_PER_MONTH) throw err('topup_month_limit');
      const expiresAt = expiryOf(now);
      const amount = price * qty;
      const p = await Payment.create({
        business_id: businessId, subscription_id: null, kind: 'topup', addon_code: pack.code, addon_quantity: qty,
        method: 'bank_transfer', status: 'pending', amount, currency, cycle: 'once',
        period_start: now, period_end: lastDayOf(expiresAt),
        line_items: [{ kind: 'topup', code: pack.code, label: pack.name_ko, quantity: qty, unit_price: price, amount }],
        created_by: userId || null,
      }, { transaction: t });
      await sequelize.query(
        `INSERT INTO usage_topups (business_id, kind, code, quantity, units, used_units, bought_month, expires_at, payment_id, keep_after_refund, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, NOW())`,
        { replacements: [businessId, kind, pack.code, qty, pack.units * qty, ymOf(now), expiresAt, p.id, userId || null], transaction: t });
      await rememberBase(businessId, kind, ymOf(now), base, t);
      await require('./auditService').writeAudit({
        userId: userId || null, businessId, action: 'usage_topup.order', targetType: 'payment', targetId: p.id,
        newValue: { code: pack.code, quantity: qty, units: pack.units * qty, amount, currency, expires_at: expiresAt.toISOString() },
      }, { transaction: t });
      return p;
    } finally {
      await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [lock], transaction: t }).catch(() => null);
    }
  });
  planEngine.invalidateBusinessCache(businessId);
  Business.findByPk(businessId).then((biz) => require('./addonBilling').safeSendInstructionEmail({
    biz, payment: pay, addon: pack, quantity: qty, currency, kind: 'topup',
  })).catch(() => null);
  return pay;
}

/**
 * 미결제 충전 닫기 — 닫히는 순간 그 몫은 한도에서 빠진다(LIVE 술어).
 *   by 'customer'(대표·관리자) = 하나도 안 썼고 입금 통보도 안 한 것만. 쓴 뒤 취소가 되면 «쓰고 취소하고 또 신청» 으로 공짜가 된다.
 *   by 'platform'(플랫폼 관리자) = 미입금이면 언제나(끝내 안 들어온 돈 — 그 워크스페이스가 다시 충전할 수 있게).
 */
async function cancelUnpaid({ businessId = null, paymentId, by, userId = null, ip = null, now = new Date() }) {
  const { Payment } = require('../models');
  if (!Number.isInteger(paymentId)) throw err('payment_not_found', 404);
  const p = await Payment.findOne({ where: { id: paymentId, kind: 'topup', ...(businessId ? { business_id: businessId } : {}) } });
  if (!p) throw err('payment_not_found', 404);
  if (p.status !== 'pending') throw err('not_pending');
  const biz = p.business_id;
  const [[row]] = await sequelize.query('SELECT kind, units, used_units, expires_at FROM usage_topups WHERE payment_id = ?', { replacements: [p.id] });
  let used = 0;
  if (row) {
    // 지난달 넘친 몫을 먼저 뺀다 — 만료된 충전은 한도 확인이 더는 정산하지 않는다
    const [due] = await sequelize.query('SELECT year_month_key ym FROM usage_topup_months WHERE business_id = ? AND kind = ? AND settled_at IS NULL AND year_month_key < ? ORDER BY year_month_key', { replacements: [biz, row.kind, ymOf(now)] });
    for (const d of due) await settleMonth(biz, row.kind, d.ym);
    const [[fresh]] = await sequelize.query('SELECT used_units FROM usage_topups WHERE payment_id = ?', { replacements: [p.id] });
    require('./plan').invalidateBusinessCache(biz);
    const hit = (await openLeft(biz, row.kind, now)).find((x) => x.payment_id === p.id);
    used = hit ? Number(row.units) - hit.left : Number(fresh.used_units);
  }
  if (by !== 'platform') {
    if (p.notify_paid_at) throw err('topup_notified');
    if (used > 0) throw err('topup_used');
  }
  await sequelize.transaction(async (t) => {
    const [n] = await Payment.update({ status: 'canceled', cancel_reason: by === 'platform' ? 'topup_not_paid' : 'topup_canceled' },
      { where: { id: p.id, status: 'pending', ...(by === 'platform' ? {} : { notify_paid_at: null }) }, transaction: t });
    if (n !== 1) {   // 그사이 입금 통보가 먼저 왔나, 이미 닫혔나 — 화면이 맞는 까닭을 말하게
      const [[now2]] = await sequelize.query('SELECT status FROM payments WHERE id = ?', { replacements: [p.id] });
      throw err(now2 && now2.status === 'pending' ? 'topup_notified' : 'not_pending');
    }
    await require('./auditService').writeAudit({
      userId, businessId: biz, action: 'usage_topup.cancel', targetType: 'payment', targetId: p.id, ipAddress: ip,
      oldValue: { status: 'pending' }, newValue: { status: 'canceled', by, units: row ? Number(row.units) : null, used_units: used, amount: Number(p.amount), currency: p.currency },
    }, { transaction: t });
  });
  require('./plan').invalidateBusinessCache(biz);
  return { canceled: true, payment_id: p.id, used_units: used };
}

/** 환불로 거둘 남은 몫 — 관리자가 «얼마나 썼나» 를 알고 정하게. 만료된 충전은 0. */
async function remainingOfPayments(paymentIds) {
  if (!paymentIds.length) return new Map();
  const [rows] = await sequelize.query('SELECT payment_id, business_id, kind, units FROM usage_topups WHERE payment_id IN (?)', { replacements: [paymentIds] });
  const out = new Map();
  for (const r of rows) {
    const hit = (await openLeft(r.business_id, r.kind)).find((x) => x.payment_id === Number(r.payment_id));
    out.set(Number(r.payment_id), { kind: r.kind, units: Number(r.units), left: hit ? hit.left : 0 });
  }
  return out;
}
/** 보상성 환불 — 돈은 돌려주고 충전분은 남긴다 */
const keepAfterRefund = (paymentId, transaction) => sequelize.query('UPDATE usage_topups SET keep_after_refund = 1 WHERE payment_id = ?', { replacements: [paymentId], transaction });

module.exports = { KINDS, usedIn, ymOf, topupOfKind, getTopup, extraFor, balance, catalogFor, recommend, blockedReason, quote, order, settleMonth, cancelUnpaid, remainingOfPayments, keepAfterRefund, _expiryOf: expiryOf };
