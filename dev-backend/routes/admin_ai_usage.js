// 플랫폼 관리자 > AI 사용량 (2026-12-05, Irene «ai api 사용량을 워크스페이스별, 사용자별로»).
//   읽는 곳은 실비 장부 ai_usage_daily 하나(services/aiBudget.record — 게이트웨이 services/llm.js 의 모든 호출 + Q note).
//   ★ 읽기 전용 · platform_admin 전용 · 장부에 없는 숫자를 만들지 않는다(옛 cue_usage 월 합계는 사용자 축이 없어 섞지 않는다).
//   ★ business_id 0 = 플랫폼 몫/모름(뒷일·워크스페이스 없는 호출) · user_id 0 = 모름(자동 작업·cron). 화면이 그대로 «모름» 으로 보인다.
//
//   GET /api/admin/ai-usage?days=30[&business_id=N]
//     days 1~400 (UTC 날짜 — 장부와 OpenAI 화면 경계가 UTC) · business_id 를 주면 사용자·용도·날짜가 그 워크스페이스로 좁혀진다
//     (워크스페이스 표는 그대로).
//     &group=paid|free_trial|tester|partner|internal|unknown — 고객 종류로 좁힌다(워크스페이스 표 포함). 종류별 합계(groups)는 늘 전체라
//     더하면 totals 와 같다. 종류 판정은 services/aiUsageGroups 한 곳.
//   GET /api/admin/ai-usage/openai — OpenAI 가 실제로 청구한 이번 달 지출(프로젝트별) · 이 서버 장부의 같은 달 합계. 외부 조회라 따로 부른다.
const express = require('express');
const router = express.Router();
const { sequelize } = require('../config/database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse } = require('../middleware/errorHandler');
const { GROUPS, GROUP_BIZ_COLS, groupOf } = require('../services/aiUsageGroups');

router.use(authenticateToken, requireRole('platform_admin'));

const ROW_CAP = 300; // 집계 행 상한 — 워크스페이스·사용자가 늘어도 응답이 끝없이 커지지 않게

const utcDate = (d) => d.toISOString().slice(0, 10);
const num = (v) => Number(v) || 0;
// 이 숫자가 어느 서버 장부인가 — 개발·운영은 DB 가 따로라 섞이지 않는다
const serverName = () => (process.env.NODE_ENV === 'production' ? 'production' : 'development');
const usd = (v) => Math.round(num(v) * 1e6) / 1e6;

router.get('/', async (req, res, next) => {
  try {
    const days = Math.min(400, Math.max(1, Number(req.query.days) || 30));
    const since = utcDate(new Date(Date.now() - (days - 1) * 86400000));
    const bizRaw = req.query.business_id;
    const bizNum = Number(bizRaw);
    // 0 = «플랫폼 몫/모름» 줄만 · 숫자가 아니면 거르지 않는다(전체)
    const bizFilter = bizRaw !== undefined && bizRaw !== '' && Number.isInteger(bizNum) && bizNum >= 0 ? bizNum : null;
    const group = GROUPS.includes(req.query.group) ? req.query.group : null;
    const q = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

    const sumCols = `ROUND(SUM(u.cost_usd), 6) cost_usd, SUM(u.calls) calls, SUM(u.blocked_calls) blocked_calls,
      SUM(u.tokens_in) tokens_in, SUM(u.tokens_cached) tokens_cached, SUM(u.tokens_out) tokens_out`;
    const base = 'FROM ai_usage_daily u WHERE u.usage_date >= :since';

    // 종류별 합계 — 표의 행 상한(300)과 무관하게 전 워크스페이스를 더한다
    const perBiz = await q(`SELECT u.business_id ledger_biz, ${GROUP_BIZ_COLS.map((c) => `b.${c}`).join(', ')}, ${sumCols}
      FROM ai_usage_daily u LEFT JOIN businesses b ON b.id = u.business_id WHERE u.usage_date >= :since
      GROUP BY u.business_id, ${GROUP_BIZ_COLS.map((c) => `b.${c}`).join(', ')}`, { since });
    const groupByBiz = new Map(perBiz.map((r) => [num(r.ledger_biz), groupOf(r)]));
    const inGroup = [...groupByBiz].filter(([, g]) => g === group).map(([id]) => id);

    const grouped = group === null ? base : `${base} AND u.business_id IN (:ids)`;
    const scoped = bizFilter === null ? grouped : `${grouped} AND u.business_id = :biz`;
    const rep = { since, biz: bizFilter, cap: ROW_CAP, ids: inGroup.length ? inGroup : [-1] };

    const [totAll] = await q(`SELECT ${sumCols}, COUNT(DISTINCT u.business_id) workspaces, COUNT(DISTINCT u.user_id) users ${base}`, rep);
    const [totScoped] = bizFilter === null && group === null ? [totAll]
      : await q(`SELECT ${sumCols}, COUNT(DISTINCT u.business_id) workspaces, COUNT(DISTINCT u.user_id) users ${scoped}`, rep);

    const workspaces = await q(`SELECT u.business_id, b.brand_name, b.name, ${sumCols}, COUNT(DISTINCT u.user_id) users
      ${grouped.replace('FROM ai_usage_daily u', 'FROM ai_usage_daily u LEFT JOIN businesses b ON b.id = u.business_id')}
      GROUP BY u.business_id, b.brand_name, b.name ORDER BY cost_usd DESC, calls DESC LIMIT :cap`, rep);

    const users = await q(`SELECT u.user_id, u.business_id, us.name user_name, us.email user_email, b.brand_name, b.name, ${sumCols}
      ${scoped.replace('FROM ai_usage_daily u', 'FROM ai_usage_daily u LEFT JOIN users us ON us.id = u.user_id LEFT JOIN businesses b ON b.id = u.business_id')}
      GROUP BY u.user_id, u.business_id, us.name, us.email, b.brand_name, b.name ORDER BY cost_usd DESC, calls DESC LIMIT :cap`, rep);

    const purposes = await q(`SELECT u.source, u.purpose, u.model, ${sumCols} ${scoped}
      GROUP BY u.source, u.purpose, u.model ORDER BY cost_usd DESC, calls DESC LIMIT :cap`, rep);

    const daily = await q(`SELECT DATE_FORMAT(u.usage_date, '%Y-%m-%d') d, ROUND(SUM(u.cost_usd), 6) cost_usd, SUM(u.calls) calls
      ${scoped} GROUP BY u.usage_date ORDER BY u.usage_date DESC`, rep);

    const [first] = await q('SELECT DATE_FORMAT(MIN(usage_date), \'%Y-%m-%d\') d FROM ai_usage_daily', {});

    const totals = (t) => ({
      cost_usd: usd(t && t.cost_usd), calls: num(t && t.calls), blocked_calls: num(t && t.blocked_calls),
      tokens_in: num(t && t.tokens_in), tokens_cached: num(t && t.tokens_cached), tokens_out: num(t && t.tokens_out),
      workspaces: num(t && t.workspaces), users: num(t && t.users),
    });
    const sums = (r) => ({
      cost_usd: usd(r.cost_usd), calls: num(r.calls), blocked_calls: num(r.blocked_calls),
      tokens_in: num(r.tokens_in), tokens_cached: num(r.tokens_cached), tokens_out: num(r.tokens_out),
    });
    const groups = GROUPS.map((key) => {
      const rows = perBiz.filter((r) => groupByBiz.get(num(r.ledger_biz)) === key);
      const add = (f) => rows.reduce((s, r) => s + num(r[f]), 0);
      return {
        key, workspaces: rows.length,
        ...sums(Object.fromEntries(['cost_usd', 'calls', 'blocked_calls', 'tokens_in', 'tokens_cached', 'tokens_out'].map((f) => [f, add(f)]))),
      };
    });
    const bizName = (r) => (num(r.business_id) === 0 ? null : (r.brand_name || r.name || null));

    return successResponse(res, {
      days, since, until: utcDate(new Date()), business_id: bizFilter, group, server: serverName(),
      ledger_started: (first && first.d) || null,
      totals: totals(totAll),
      scoped_totals: totals(totScoped),
      groups,
      workspaces: workspaces.map((r) => ({ business_id: num(r.business_id), business_name: bizName(r), group: groupByBiz.get(num(r.business_id)) || 'unknown', users: num(r.users), ...sums(r) })),
      users: users.map((r) => ({
        user_id: num(r.user_id), user_name: num(r.user_id) ? (r.user_name || null) : null, user_email: num(r.user_id) ? (r.user_email || null) : null,
        business_id: num(r.business_id), business_name: bizName(r), ...sums(r),
      })),
      purposes: purposes.map((r) => ({ source: r.source, purpose: r.purpose, model: r.model, ...sums(r) })),
      daily: daily.map((r) => ({ date: r.d, cost_usd: usd(r.cost_usd), calls: num(r.calls) })),
    });
  } catch (err) { next(err); }
});

// OpenAI 실제 지출 — 키가 없으면 connected=false(«연결 안 됨»). 숫자를 지어내지 않는다.
router.get('/openai', async (req, res, next) => {
  try {
    const month = `${utcDate(new Date()).slice(0, 7)}-01`;
    const [own] = await sequelize.query(
      "SELECT ROUND(SUM(cost_usd), 6) usd FROM ai_usage_daily WHERE provider = 'openai' AND usage_date >= :month",
      { replacements: { month }, type: sequelize.QueryTypes.SELECT });
    // providerCredit.status 를 거친다 — providerLive 캐시는 기준일마다 따로라, 직접 부르면 크레딧 카드와 번갈아 외부를 다시 부른다
    const st = await require('../services/providerCredit').status('openai');
    return successResponse(res, {
      server: serverName(), since: month,
      connected: !!st.live_key_set, live: !!st.live, at: st.live_at || null,
      month_usd: st.live ? usd(st.month_usd) : null,
      projects: st.live ? (st.projects || []).map((p) => ({ name: p.name, usd: usd(p.usd) })) : [],
      ledger_month_usd: usd(own && own.usd),
    });
  } catch (err) { next(err); }
});

module.exports = router;
