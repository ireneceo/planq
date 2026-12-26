// 플랫폼 관리자 > AI 사용량 — 맨 위 «운영 / 개발 / 합계 / OpenAI 실제 / 차이» 와 개발 상세 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §5)
//   routes/admin_ai_usage.js 아래에 붙는다(거기서 platform_admin 을 확인한다 — 이 파일만 따로 붙어도 열리지 않게 여기서도 건다).
//   GET /overview     오늘·이번 달(UTC) — 모두 OpenAI 몫만(차이를 같은 것끼리 재려고). 모르는 칸은 null.
//   GET /dev?days=N   개발 비용의 날짜 × 용도(@시험 이름) × 모델
//   운영 서버: 운영 = 자기 장부, 개발 = 받은 표. 개발 서버: 개발 = 자기 장부, 운영 = null(여기서는 알 수 없다).
const express = require('express');
const router = express.Router();
const { sequelize } = require('../config/database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse } = require('../middleware/errorHandler');
const { syncState, utcDate } = require('../services/aiUsageExternal');

router.use(['/overview', '/dev'], authenticateToken, requireRole('platform_admin'));

const isProd = () => process.env.NODE_ENV === 'production';
const micro = (v) => Math.round((Number(v) || 0) * 1e6);
const OWN = 'ai_usage_daily WHERE 1 = 1';
const RECEIVED = "ai_usage_external_daily WHERE server = 'development'";

async function openaiSums(from, day, month) {
  const [[r]] = await sequelize.query(
    `SELECT SUM(CASE WHEN usage_date = :day THEN cost_usd ELSE 0 END) today, SUM(cost_usd) month FROM ${from} AND provider = 'openai' AND usage_date >= :month AND usage_date <= :day`,
    { replacements: { day, month } });
  return { today: micro(r.today), month: micro(r.month) };
}
// Cue 에이전트(서버 실행) — Anthropic 이라 위 OpenAI 대조에 섞지 않고 따로 한 줄. 회사 키 몫은 우리 돈이 아니라 넣지 않는다. 이 서버 장부만.
async function agentSums(day, month) {
  const [[r]] = await sequelize.query(
    "SELECT SUM(CASE WHEN created_at >= :day THEN cost_usd ELSE 0 END) today, SUM(cost_usd) month FROM cue_agent_usage WHERE key_source = 'platform' AND created_at >= :month",
    { replacements: { day: new Date(`${day}T00:00:00Z`), month: new Date(`${month}T00:00:00Z`) } });
  return { today: micro(r.today), month: micro(r.month) };
}
const each = (f) => { const o = { today: f('today'), month: f('month') }; return o.today === null && o.month === null ? null : o; };
const out = (o) => o && { today: o.today === null ? null : o.today / 1e6, month: o.month === null ? null : o.month / 1e6 };

router.get('/overview', async (req, res, next) => {
  try {
    const day = utcDate(); const month = `${day.slice(0, 7)}-01`; const prodServer = isProd();
    const [prod, sync] = await Promise.all([prodServer ? openaiSums(OWN, day, month) : null, prodServer ? syncState('development') : null]);
    // 한 번도 안 받았으면 0 이 아니라 «모름» 이다
    const dev = !prodServer ? await openaiSums(OWN, day, month) : (sync.last_received_at ? await openaiSums(RECEIVED, day, month) : null);
    const total = each((k) => (prod && dev ? prod[k] + dev[k] : null));
    // providerCredit.status 를 거친다 — providerLive 캐시를 크레딧 카드와 같이 쓴다
    const st = await require('../services/providerCredit').status('openai');
    const real = st.live ? { today: micro(st.today_usd), month: micro(st.month_usd) } : null;
    const agent = require('../services/cueAgentFlag').serverRunOn() ? { cue_agent: out(await agentSums(day, month)) } : {};
    return successResponse(res, {
      ...agent,
      server: prodServer ? 'production' : 'development', day, month_since: month,
      production: out(prod), development: out(dev), total: out(total), openai: out(real),
      diff: out(each((k) => (real && total ? real[k] - total[k] : null))),
      dev_sync: sync,
      openai_connected: !!st.live_key_set, openai_at: st.live_at || null,
      openai_projects: st.live ? (st.projects || []).map((p) => ({ name: p.name, usd: micro(p.usd) / 1e6 })) : [],
    });
  } catch (err) { next(err); }
});

router.get('/dev', async (req, res, next) => {
  try {
    const days = Math.min(400, Math.max(1, Number(req.query.days) || 30));
    const since = utcDate(Date.now() - (days - 1) * 86400000);
    const from = isProd() ? RECEIVED : OWN;
    const CAP = 5000;
    const [daily] = await sequelize.query(
      `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') date, SUM(calls) calls, SUM(cost_usd) cost_usd FROM ${from} AND usage_date >= ? GROUP BY usage_date ORDER BY usage_date DESC`, { replacements: [since] });
    const [rows] = await sequelize.query(
      `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') date, source, purpose, model, SUM(calls) calls, SUM(cost_usd) cost_usd FROM ${from} AND usage_date >= ?
        GROUP BY usage_date, source, purpose, model ORDER BY usage_date DESC, SUM(cost_usd) DESC, SUM(calls) DESC LIMIT ${CAP}`, { replacements: [since] });
    return successResponse(res, {
      days, since, capped: rows.length === CAP,
      cost_usd: daily.reduce((s, r) => s + micro(r.cost_usd), 0) / 1e6, calls: daily.reduce((s, r) => s + Number(r.calls), 0),
      daily: daily.map((r) => ({ date: r.date, calls: Number(r.calls), cost_usd: micro(r.cost_usd) / 1e6 })),
      rows: rows.map((r) => {
        const [purpose, test] = String(r.purpose).split('@');
        return { date: r.date, source: r.source, purpose, test: test || null, model: r.model, calls: Number(r.calls), cost_usd: micro(r.cost_usd) / 1e6 };
      }),
    });
  } catch (err) { next(err); }
});

module.exports = router;
