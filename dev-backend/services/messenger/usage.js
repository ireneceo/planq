// 메신저 알림 — 이 달 발송 수·크레딧·원가 (설정 화면 대표용 · 플랫폼 관리자 통계) · 읽기만
//   정본 = messenger_logs(보낸 것만 센다). 달은 KST 1일 0시부터(크레딧 포함량과 같은 달 — credits.periodOf).
const { Op, fn, col } = require('sequelize');
const { periodOf } = require('./credits');

// 'YYYY-MM' → [UTC 시작, UTC 끝)
function monthRange(period) {
  const p = /^\d{4}-\d{2}$/.test(String(period || '')) ? period : periodOf();
  const [y, m] = p.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1) - 9 * 3600 * 1000);
  const end = new Date(Date.UTC(y, m, 1) - 9 * 3600 * 1000);
  return { period: p, start, end };
}

/** 그 워크스페이스의 이 달 업무 알림 — 채널별·멤버별(대표 화면) */
async function workspaceMonth(businessId, period) {
  const { MessengerLog } = require('../../models');
  const { start, end, period: p } = monthRange(period);
  const where = { business_id: businessId, kind: 'alert', status: 'sent', created_at: { [Op.gte]: start, [Op.lt]: end } };
  const rows = await MessengerLog.findAll({
    where, attributes: ['user_id', 'channel', [fn('COUNT', col('id')), 'sent'], [fn('SUM', col('credits_charged')), 'credits']],
    group: ['user_id', 'channel'], raw: true,
  });
  const byChannel = {};
  const byUser = new Map();
  let sent = 0; let creditsUsed = 0;
  for (const r of rows) {
    const n = Number(r.sent) || 0; const c = Number(r.credits) || 0;
    sent += n; creditsUsed += c;
    byChannel[r.channel] = (byChannel[r.channel] || 0) + n;
    const u = byUser.get(r.user_id) || { user_id: r.user_id, sent: 0, credits: 0 };
    u.sent += n; u.credits += c; byUser.set(r.user_id, u);
  }
  // 사람 이름은 워크스페이스 표시명(계정 이름을 그대로 내보내지 않는다 — rules/security-detail)
  const { getMemberNameMap } = require('../displayName');
  const names = await getMemberNameMap(businessId, [...byUser.keys()]);
  const members = [...byUser.values()].map((u) => ({ ...u, name: (names.get(u.user_id) || {}).name || null })).sort((a, b) => b.sent - a.sent);
  return { period: p, sent, credits: creditsUsed, by_channel: byChannel, members };
}

/** 플랫폼 관리자 — 이 달 종류별·워크스페이스별 건수·크레딧·원가 */
async function adminMonth(period) {
  const { MessengerLog, Business } = require('../../models');
  const { start, end, period: p } = monthRange(period);
  const base = { status: 'sent', created_at: { [Op.gte]: start, [Op.lt]: end } };
  const kinds = await MessengerLog.findAll({
    where: base, attributes: ['kind', 'channel', [fn('COUNT', col('id')), 'sent'], [fn('SUM', col('cost_krw')), 'cost'], [fn('SUM', col('credits_charged')), 'credits']],
    group: ['kind', 'channel'], raw: true,
  });
  const ws = await MessengerLog.findAll({
    where: { ...base, kind: 'alert', business_id: { [Op.ne]: null } },
    attributes: ['business_id', [fn('COUNT', col('id')), 'sent'], [fn('SUM', col('cost_krw')), 'cost'], [fn('SUM', col('credits_charged')), 'credits']],
    group: ['business_id'], order: [[fn('COUNT', col('id')), 'DESC']], limit: 100, raw: true,
  });
  const bizRows = ws.length ? await Business.findAll({ where: { id: ws.map((w) => w.business_id) }, attributes: ['id', 'name', 'brand_name'], raw: true }) : [];
  const bname = new Map(bizRows.map((b) => [b.id, b.brand_name || b.name]));
  const num = (v) => Number(v) || 0;
  const byKind = kinds.map((k) => ({ kind: k.kind, channel: k.channel, sent: num(k.sent), cost_krw: num(k.cost), credits: num(k.credits) }));
  const total = byKind.reduce((a, k) => ({ sent: a.sent + k.sent, cost_krw: a.cost_krw + k.cost_krw, credits: a.credits + k.credits }), { sent: 0, cost_krw: 0, credits: 0 });
  const enabledCount = await Business.count({ where: { messenger_alerts_enabled: true, deleted_at: null } });
  // 충전 판매(S2) — 이 달(KST) 입금 확인된 알림 크레딧 결제 · 매출만(비매출·환불된 것 제외) · 통화별
  const { Payment } = require('../../models');
  const rev = await Payment.findAll({
    where: { kind: 'credit', status: 'paid', is_revenue: true, paid_at: { [Op.gte]: start, [Op.lt]: end } },
    attributes: ['currency', [fn('SUM', col('amount')), 'amt'], [fn('COUNT', col('id')), 'n']], group: ['currency'], raw: true,
  });
  const revOf = (cur) => { const r = rev.find((x) => x.currency === cur); return r ? Number(r.amt) || 0 : 0; };
  const revCount = rev.reduce((a, r) => a + (Number(r.n) || 0), 0);
  return {
    period: p, total, by_kind: byKind, enabled_workspaces: enabledCount,
    credit_revenue_krw: revOf('KRW'), credit_revenue_usd: revOf('USD'), credit_orders_paid: revCount,
    workspaces: ws.map((w) => ({ business_id: w.business_id, name: bname.get(w.business_id) || null, sent: num(w.sent), credits: num(w.credits), cost_krw: num(w.cost) })),
  };
}

module.exports = { monthRange, workspaceMonth, adminMonth };
