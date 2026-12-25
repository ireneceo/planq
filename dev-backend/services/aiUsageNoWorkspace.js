// cronalive-exempt: 관리자 AI 사용량 — 회사가 없는 줄을 나누는 술어(워크스페이스 단위 작업 아님)
// «워크스페이스 없음»(business_id 0) 을 사람 말로 나눈다 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §6)
//   platform     PlanQ 자체 작업 — 우리 일 용도(usageDomains 의 platform 사전 · pf_ 접두어). 목록을 여기 따로 두지 않는다.
//   meeting_old  회의 기록(예전 기록) — Q note 가 회사를 적기 시작한 날(그날 포함)까지의 Q note 줄
//   unresolved   회사 확인 안 됨 — 나머지. 지난 기록을 추정해 채우지 않는다.
const { sequelize } = require('../config/database');
const { domainOfPurpose } = require('./usageAnalytics/usageDomains');

const KINDS = ['meeting_old', 'platform', 'unresolved'];

/** Q note 가 회사를 처음 적은 날 — 장부 전체에서(화면 기간과 무관). 아직 없으면 null = 지금까지 전부 예전 기록. */
async function meetingCutoff() {
  const [[r]] = await sequelize.query("SELECT DATE_FORMAT(MIN(usage_date), '%Y-%m-%d') d FROM ai_usage_daily WHERE source = 'qnote' AND business_id > 0");
  return (r && r.d) || null;
}
function kindOf({ source, purpose, date }, cutoff) {
  if (domainOfPurpose(purpose) === 'platform') return 'platform';
  if (source === 'qnote' && (!cutoff || date <= cutoff)) return 'meeting_old';
  return 'unresolved';
}

async function breakdown(since) {
  const cutoff = await meetingCutoff();
  const [rows] = await sequelize.query(
    `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') date, source, purpose, SUM(calls) calls, SUM(blocked_calls) blocked_calls, SUM(cost_usd) cost_usd
       FROM ai_usage_daily WHERE business_id = 0 AND usage_date >= ? GROUP BY usage_date, source, purpose`, { replacements: [since] });
  const kinds = Object.fromEntries(KINDS.map((k) => [k, { key: k, cost: 0, calls: 0, blocked_calls: 0, by: new Map() }]));
  for (const r of rows) {
    const k = kinds[kindOf(r, cutoff)];
    const cost = Math.round(Number(r.cost_usd) * 1e6); const calls = Number(r.calls);
    k.cost += cost; k.calls += calls; k.blocked_calls += Number(r.blocked_calls);
    const id = `${r.source}|${r.purpose}`;
    const p = k.by.get(id) || { source: r.source, purpose: r.purpose, cost: 0, calls: 0 };
    p.cost += cost; p.calls += calls; k.by.set(id, p);
  }
  return KINDS.map((key) => {
    const { cost, calls, blocked_calls: blocked, by } = kinds[key];
    return {
      key, cost_usd: cost / 1e6, calls, blocked_calls: blocked,
      purposes: [...by.values()].sort((a, b) => b.cost - a.cost || b.calls - a.calls).slice(0, 100).map((p) => ({ source: p.source, purpose: p.purpose, calls: p.calls, cost_usd: p.cost / 1e6 })),
    };
  });
}

module.exports = { KINDS, kindOf, meetingCutoff, breakdown };
