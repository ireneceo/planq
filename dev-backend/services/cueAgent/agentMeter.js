// Cue 에이전트 — 장부 쓰기와 한도 판정 **한 곳** (docs/cue-agent/STAGE6_DESIGN.md §4)
//   장부 = cue_agent_usage(API 호출 1번 = 1줄). 기존 Cue 횟수(cue_usage)·일일 브레이크(aiBudget)에는 넣지 않는다.
//   차감액 = 원가 × 환율 × 배수. 회사 키·본인 키는 차감 0(metered_won 은 멤버 한도 계산과 표시용으로 남긴다).
'use strict';
const { sequelize } = require('../../config/database');
const cfg = require('../../config/cueAgentRun');
const access = require('./agentAccess');

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymOf = (d) => dayOf(d).slice(0, 7);
const one = async (sql, r, transaction) => (await sequelize.query(sql, { replacements: r, transaction }))[0][0] || {};
const round2 = (v) => Math.round(v * 100) / 100;

/** 이 사람이 오늘·이번 달 쓴 환산액(본인 PC 키 제외)과 오늘 시작한 일감 수 */
async function memberUse(businessId, userId, now = new Date()) {
  const r = await one(
    `SELECT COALESCE(SUM(IF(usage_day = ?, metered_won, 0)), 0) d, COALESCE(SUM(metered_won), 0) m
       FROM cue_agent_usage WHERE business_id = ? AND user_id = ? AND usage_day >= ? AND usage_day <= ? AND key_source <> 'personal'`,
    [dayOf(now), businessId, userId, `${ymOf(now)}-01`, dayOf(now)]);
  const c = await one("SELECT COUNT(*) n FROM cue_agent_jobs WHERE business_id = ? AND run_as_user_id = ? AND exec_place = 'server' AND created_at >= ?",
    [businessId, userId, new Date(now.getFullYear(), now.getMonth(), now.getDate())]);
  return { day: Number(r.d), month: Number(r.m), jobsToday: Number(c.n) };
}

/** 회사 사용량 — limit(기본+충전) · used(우리 키로 차감된 것) · cap(회사가 스스로 건 월 상한) · left(원) */
async function pool(businessId, settings, now = new Date()) {
  const limit = (await require('../plan').getEffectiveLimits(businessId)).agent_won_monthly || 0;
  const r = await one("SELECT COALESCE(SUM(charged_won), 0) c, COALESCE(SUM(metered_won), 0) m FROM cue_agent_usage WHERE business_id = ? AND year_month_key = ? AND key_source <> 'personal'",
    [businessId, ymOf(now)]);
  const cap = settings && settings.monthly_cap_won != null ? Number(settings.monthly_cap_won) : null;
  const capLeft = cap == null ? Infinity : Math.max(0, cap - Number(r.m));
  return { limit, used: Number(r.c), metered: Number(r.m), cap, capLeft, left: Math.min(Math.max(0, limit - Number(r.c)), capLeft) };
}

const dailyOf = (settings, member) => (member && member.daily_won != null ? member.daily_won : settings.member_daily_won_default);
const monthlyOf = (settings, member) => (member && member.monthly_won != null ? member.monthly_won : settings.member_monthly_won_default);

/** 새 일감이 쓸 키 — 도는 일감은 바꾸지 않는다. */
async function pickKeySource(businessId, settings) {
  if (settings.key_mode === 'workspace') return 'workspace';
  if (settings.on_exhaust === 'workspace_key' && settings.api_key_status === 'ok') {
    const p = await pool(businessId, settings);
    if (p.limit - p.used < cfg.START_RESERVE_WON) return 'workspace';
  }
  return 'platform';
}

/**
 * 지금 써도 되나. nextUsd = 다음 호출의 최악 추정(없으면 «새 일감» 판정 = 시작 여유).
 * 반환 { ok, reason, limit, pool, use } — reason: 접근 사유 | agent_member_daily | agent_member_monthly | agent_member_jobs | agent_pool_exceeded | agent_company_cap | agent_platform_brake
 */
async function check({ businessId, userId, keySource, nextUsd = null, now = new Date() }) {
  const a = await access.canRun(businessId, userId, { keySource });
  if (!a.ok) return { ok: false, reason: a.reason };
  const use = await memberUse(businessId, userId, now);
  const p = await pool(businessId, a.settings, now);
  const need = nextUsd == null ? cfg.START_RESERVE_WON : cfg.toWon(nextUsd);
  const no = (reason) => ({ ok: false, reason, use, pool: p, settings: a.settings });
  if (nextUsd == null && use.jobsToday >= cfg.LIMITS.memberJobsPerDay) return no('agent_member_jobs');
  const daily = dailyOf(a.settings, a.member); const monthly = monthlyOf(a.settings, a.member);
  // 새 일감은 «이미 다 썼나» 만, 호출 앞은 «이 호출까지 들어가나» 를 본다
  const over = (cap, used) => cap != null && (nextUsd == null ? used >= cap : used + need > cap);
  if (over(daily, use.day)) return no('agent_member_daily');
  if (over(monthly, use.month)) return no('agent_member_monthly');
  if (p.capLeft < need) return no('agent_company_cap');
  if (keySource === 'platform') {
    if (p.limit - p.used < need) return no('agent_pool_exceeded');
    if ((await platformToday(now)) >= cfg.platformDaily().hard) return no('agent_platform_brake');
  }
  return { ok: true, reason: null, use, pool: p, settings: a.settings };
}

/** 플랫폼 하루 합계(USD · UTC 하루 · 우리 키) */
async function platformToday(now = new Date()) {
  const r = await one("SELECT COALESCE(SUM(cost_usd), 0) v FROM cue_agent_usage WHERE key_source = 'platform' AND created_at >= ?",
    [new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))]);
  return Number(r.v);
}

/** 호출 1번 적기 — 장부 줄과 일감 합계를 한 트랜잭션에서. 반환 { costUsd, meteredWon, chargedWon } */
async function record({ job, model, usage, requestId = null, keySource = job.key_source, seg = job.seg, turn = 0, now = new Date() }) {
  const CueAgentUsage = require('../../models/CueAgentUsage');
  const CueAgentJob = require('../../models/CueAgentJob');
  const costUsd = cfg.costOf(model, usage);
  const meteredWon = round2(cfg.toWon(costUsd));
  const chargedWon = keySource === 'platform' ? meteredWon : 0;
  await sequelize.transaction(async (t) => {
    await CueAgentUsage.create({
      business_id: job.business_id, job_id: job.id, user_id: job.run_as_user_id, year_month_key: ymOf(now), usage_day: dayOf(now), key_source: keySource, model: String(model).slice(0, 60),
      input_tokens: usage.input_tokens || 0, cache_write_tokens: usage.cache_creation_input_tokens || 0, cache_read_tokens: usage.cache_read_input_tokens || 0, output_tokens: usage.output_tokens || 0,
      cost_usd: costUsd.toFixed(6), metered_won: meteredWon, charged_won: chargedWon, provider_request_id: requestId ? String(requestId).slice(0, 80) : null, seg, turn, created_at: now,
    }, { transaction: t });
    await CueAgentJob.increment({ cost_usd: Number(costUsd.toFixed(6)), metered_won: meteredWon, turns_used: 1 }, { where: { id: job.id, business_id: job.business_id }, transaction: t, silent: true });
  });
  if (keySource === 'platform') {
    require('../usageLimitNotice').check(job.business_id, 'agent');            // 80·100% — 대표·관리자(실패해도 본 흐름 그대로)
    warnPlatform(now).catch((e) => console.warn('[agentMeter]', e.message));
  }
  return { costUsd, meteredWon, chargedWon };
}

let warnedDay = null;   // 하루 한 번만 — 재시작하면 한 번 더 갈 수 있다(많이 알리는 쪽이 안전)
async function warnPlatform(now) {
  const day = now.toISOString().slice(0, 10);
  const { warn, hard } = cfg.platformDaily();
  const v = await platformToday(now);
  const key = v >= hard ? `${day}:hard` : v >= warn ? `${day}:warn` : null;
  if (!key || warnedDay === key || warnedDay === `${day}:hard`) return;
  warnedDay = key;
  await require('../platformNotify').notifyPlatformAdmins({
    eventKind: 'payment', link: '/admin/ai-usage',
    title: v >= hard ? `[원가] Cue 에이전트 오늘 $${v.toFixed(2)} — 우리 키로 하는 일을 멈췄습니다` : `[원가] Cue 에이전트 오늘 원가가 $${v.toFixed(2)} 입니다`,
    body: `하루 알림 $${warn} · 정지 $${hard}. 회사 키로 쓰는 곳과 기존 Cue 답변은 그대로 돕니다. 내일(UTC 0시) 저절로 풀립니다.`,
  });
}

module.exports = { memberUse, pool, dailyOf, monthlyOf, pickKeySource, check, record, platformToday, dayOf, ymOf };
