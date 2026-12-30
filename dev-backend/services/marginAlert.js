// 원가 경보 — 결제 고객 한 곳의 이번 달 AI·녹음 원가가 순수입의 60%·100% 를 넘으면 플랫폼 관리자에게 메일 — **한 곳**.
//
// Irene 2026-12-24 «다 바꿔. 권고대로» (D90) · 근거 docs/AI_COST_AUDIT_2026-12-05.md §14 · 설계 docs/AI_USAGE_CONTROL_DESIGN.md D 0단계
//  - 대상: 살아 있는 구독(active·past_due·grace)이 있고 결제 면제가 아닌 곳. 무료·체험은 순수입이 0 이라 비율이 없다(체험 캡이 막는다).
//  - 순수입 = 지금 정기 청구 한 달치(billing.buildRenewalLines — 할인·추가 구매 포함) − 부가세. 연 결제는 ÷12. 카드 수수료는 빼지 않는다.
//    + 그 달에 산 한 번 충전(결제 완료분).
//  - 원가 = cue_usage 실비 + Cue 에이전트 장부(cue_agent_usage, 우리 키) + 녹음 분 × 단가(config/plans MARGIN_POLICY). 분은 실제 처리한 초(stt_seconds)로 센다 — 한도 차감 초가 아니다.
//  - 고객에게는 아무것도 보내지 않고, 아무것도 막지 않는다.
//  - 단계마다 한 달 한 번: usage_limit_notices(kind 'cost') UNIQUE 를 먼저 쥔 쪽만 보낸다. 못 보냈으면 놓아서 다음 날 다시 보낸다.
//  - 매일 cron. 1일에는 지난달도 한 번 더 본다(마지막 날 늦게 쓴 몫을 놓치지 않게).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { Business, Subscription } = require('../models');
const { MARGIN_POLICY } = require('../config/plans');

const LIVE = ['active', 'past_due', 'grace'];
const pad = (n) => String(n).padStart(2, '0');
const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const affected = (res) => Number(res && (res.affectedRows != null ? res.affectedRows : res)) || 0;
const usd = (v) => `$${v.toFixed(2)}`;

/** 한 달 순수입(USD) — 0 원이면 0 */
function monthlyNetUsd(sub, biz, { memberSeatsUsed } = {}) {
  const total = require('./billing').buildRenewalLines(sub, biz, { memberSeatsUsed }).reduce((s, l) => s + Number(l.amount || 0), 0);
  const monthly = sub.cycle === 'yearly' ? total / 12 : total;
  if (!(monthly > 0)) return 0;
  return (sub.currency || 'KRW') === 'KRW'
    ? monthly / MARGIN_POLICY.krw_vat_divisor / MARGIN_POLICY.krw_per_usd
    : monthly;   // 해외 결제는 부가세가 없다
}

/** 그 달에 산 한 번 충전(결제 완료분) 순수입(USD) — 원가에는 충전으로 더 쓴 몫이 이미 들어 있다 */
async function monthlyTopupNetUsd(businessId, ym) {
  const [rows] = await sequelize.query(
    `SELECT p.currency c, SUM(p.amount) a FROM usage_topups u JOIN payments p ON p.id = u.payment_id
      WHERE u.business_id = ? AND u.bought_month = ? AND p.status = 'paid' GROUP BY p.currency`, { replacements: [businessId, ym] });
  return rows.reduce((s, r) => s + (r.c === 'KRW' ? Number(r.a) / MARGIN_POLICY.krw_vat_divisor / MARGIN_POLICY.krw_per_usd : Number(r.a)), 0);
}

/** 그 달 원가(USD) — { ai, recording, total, minutes } */
async function monthlyCostUsd(businessId, ym) {
  const [[ai]] = await sequelize.query(
    'SELECT COALESCE(SUM(cost_usd),0) usd FROM cue_usage WHERE business_id = ? AND `year_month` = ?', { replacements: [businessId, ym] });
  // Cue 에이전트(서버 실행) 원가 — 우리 키로 쓴 것만. 회사 키·본인 키는 우리 원가가 아니다
  const [[agent]] = !require('./cueAgentFlag').envOn() ? [[{ usd: 0 }]] : await sequelize.query(
    "SELECT COALESCE(SUM(cost_usd),0) usd FROM cue_agent_usage WHERE business_id = ? AND year_month_key = ? AND key_source = 'platform'", { replacements: [businessId, ym] });
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  const [days] = await sequelize.query(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') d, SUM(COALESCE(stt_seconds, seconds)) s FROM qnote_usage_events
      WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY d`, { replacements: [businessId, `${ym}-01`, next] });
  const rateOn = (d) => MARGIN_POLICY.recording_usd_per_min.filter((r) => r.from <= d).pop().usd;
  let recording = 0; let seconds = 0;
  for (const r of days) { recording += (Number(r.s) / 60) * rateOn(r.d); seconds += Number(r.s); }
  const aiUsd = Number(ai.usd) + Number(agent.usd);
  return { ai: aiUsd, recording, total: aiUsd + recording, minutes: Math.round(seconds / 60) };
}

async function claim(businessId, ym, stage) {
  const [res] = await sequelize.query(
    `INSERT IGNORE INTO usage_limit_notices (business_id, year_month_key, kind, stage, limit_value, day_key, created_at)
     VALUES (?, ?, 'cost', ?, 0, '', NOW())`, { replacements: [businessId, ym, String(stage)] });
  return affected(res) > 0;
}
const release = (businessId, ym, stages) => sequelize.query(
  "DELETE FROM usage_limit_notices WHERE business_id = ? AND year_month_key = ? AND kind = 'cost' AND stage IN (?)",
  { replacements: [businessId, ym, stages.map(String)] });

async function checkOne(biz, sub, ym) {
  const memberSeatsUsed = await require('./memberSeats').seatsForInvoice(sub, biz);
  const net = monthlyNetUsd(sub, biz, { memberSeatsUsed }) + await monthlyTopupNetUsd(biz.id, ym);
  if (!(net > 0)) return null;
  const cost = await monthlyCostUsd(biz.id, ym);
  const pct = (cost.total / net) * 100;
  const passed = MARGIN_POLICY.stages.filter((s) => pct >= s);
  if (!passed.length) return null;
  // 넘은 단계를 다 쥐고 가장 높은 것 하나만 보낸다 — 100% 를 알린 다음 날 60% 가 또 오지 않게
  const fresh = [];
  for (const s of passed) if (await claim(biz.id, ym, s)) fresh.push(s);
  const top = passed[passed.length - 1];
  if (!fresh.includes(top)) return null;

  const name = biz.brand_name || biz.name;
  const r = await require('./platformNotify').notifyPlatformAdmins({
    eventKind: 'payment',
    emailOnly: true,
    title: top >= 100
      ? `[원가] ${name} — ${ym} 원가가 요금을 넘었습니다 (${Math.round(pct)}%)`
      : `[원가] ${name} — ${ym} 원가가 요금의 ${Math.round(pct)}% 입니다`,
    body: [
      `${name} (워크스페이스 ${biz.id}) · ${sub.plan_code} · ${sub.cycle === 'yearly' ? '연 결제' : '월 결제'}`,
      `· 한 달 순수입 약 ${usd(net)} (부가세 뺀 금액)`,
      `· ${ym} 원가 약 ${usd(cost.total)} = AI ${usd(cost.ai)} + 음성 기록 ${cost.minutes}분 ${usd(cost.recording)}`,
      '',
      '고객 쪽은 그대로 쓸 수 있고 고객에게 간 알림은 없습니다. 이 단계는 이번 달에 다시 알리지 않습니다.',
    ].join('\n'),
    link: '/admin/businesses',
    relatedEntityId: biz.id,
  });
  if (!r || r.error || !r.sent) {   // 한 통도 안 나갔으면 놓아서 다음 날 다시
    await release(biz.id, ym, fresh);
    return null;
  }
  return { business_id: biz.id, ym, stage: top, pct: Math.round(pct) };
}

/** 매일 cron. 반환 { checked, alerts, errors } */
async function run(now = new Date()) {
  const months = [ymOf(now)];
  if (now.getDate() === 1) months.unshift(ymOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const subs = await require('./workspaceAlive').filterAliveRows(await Subscription.findAll({ where: { status: { [Op.in]: LIVE } }, order: [['id', 'DESC']] }));
  const seen = new Set();
  const out = { checked: 0, alerts: [], errors: 0 };
  for (const sub of subs) {
    if (seen.has(sub.business_id)) continue;
    seen.add(sub.business_id);
    try {
      const biz = await Business.findByPk(sub.business_id);
      if (!biz || (await require('./plan').getBusinessPlan(biz.id)).exempt) continue;
      out.checked += 1;
      for (const ym of months) {
        const a = await checkOne(biz, sub, ym);
        if (a) out.alerts.push(a);
      }
    } catch (e) { out.errors += 1; console.warn('[marginAlert]', sub.business_id, e.message); }
  }
  return out;
}

module.exports = { run, monthlyNetUsd, monthlyTopupNetUsd, monthlyCostUsd };
