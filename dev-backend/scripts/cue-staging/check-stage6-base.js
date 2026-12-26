// Cue 에이전트 6-1 — 설정·쓸 사람·한도·충전·감사 서버 길 시험 (docs/cue-agent/STAGE6_DESIGN.md §6 6-1)
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6,7 CUE_AGENT_SERVER_RUN=1 ANTHROPIC_BASE_URL=http://127.0.0.1:3019 node -r dotenv/config scripts/cue-staging/check-stage6-base.js
//   (branch :3013 을 같은 플래그로) · 스테이징 DB 에서만 · 실제 Anthropic 호출 0(가짜 서버 :3019)
'use strict';
const { sequelize } = require('../../config/database');
const cfg = require('../../config/cueAgentRun');
const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${extra}`); } };
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
let ipN = 1;
async function call(tok, method, p, body, ws = 6) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws), 'X-Forwarded-For': `10.78.0.${ipN = (ipN % 250) + 1}`, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (_) { /* */ }
  return { s: r.status, d: j.data, c: j.code || j.message, j, text };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: r.d.user.id };
}
const B = '/api/cue-agent/6'; const A = `${B}/agent`;
const KEY = 'sk-ant-test-company-00000000000000001';

(async () => {
  if ((await q('SELECT DATABASE() d'))[0].d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  const fake = await require('../fake-anthropic').start(3019);
  const meter = require('../../services/cueAgent/agentMeter');
  await require('./seed-agent')();   // 앞 시험이 남긴 것 치우기 — 설정·쓸 사람은 바로 아래에서 비운다
  for (const t of ['cue_agent_usage', 'cue_agent_members', 'cue_agent_settings', 'cue_agent_jobs', 'cue_agent_consents']) await q(`DELETE FROM ${t}`);
  await q("DELETE FROM usage_limit_notices WHERE kind = 'agent'"); await q("DELETE FROM usage_topups WHERE kind = 'agent'"); await q("DELETE FROM usage_topup_months WHERE kind = 'agent'");
  await q("UPDATE payments SET status = 'canceled' WHERE business_id = 6 AND kind = 'topup' AND status = 'pending'");
  const [bz] = await q('SELECT plan, subscription_status s, billing_exempt e, plan_expires_at x FROM businesses WHERE id = 6');
  await q("UPDATE businesses SET plan = 'basic', subscription_status = 'active', plan_expires_at = DATE_ADD(NOW(), INTERVAL 60 DAY), billing_exempt = 0 WHERE id = 6");
  const [o, m1, m2, cl] = [await login('owner@test.planq.kr'), await login('member1@test.planq.kr'), await login('member2@test.planq.kr'), await login('client@test.planq.kr')];
  if (bz.plan !== 'basic' || bz.s !== 'active' || Number(bz.e)) await new Promise((r) => { setTimeout(r, 31000); });   // 바뀌었을 때만 서버의 요금제 캐시(30초)를 기다린다

  console.log('— 기본은 아무도 못 씀 · 권한');
  let r = await call(m1.tok, 'GET', `${A}/me`);
  ok('설정 전 me = 못 씀(agent_setup_required)', r.s === 200 && r.d.can_run === false && r.d.reason === 'agent_setup_required', r.text);
  r = await call(o.tok, 'GET', `${A}/settings`);
  ok('설정 전 멤버 전원 none · 기본 하루 3,000원 · 키 없음', r.s === 200 && r.d.members.length >= 3 && r.d.members.every((m) => m.state === 'none') && r.d.member_daily_won_default === 3000 && r.d.key.status === 'none', r.text.slice(0, 300));
  ok('베이직 기본량 2,000원', r.d.pool.limit_won === 2000 && r.d.pool.approx_jobs === null, JSON.stringify(r.d.pool));
  for (const [who, t, codes] of [['멤버', m1.tok, [403]], ['고객', cl.tok, [403]], ['로그인 없음', null, [401]]]) {
    const xs = [await call(t, 'GET', `${A}/settings`), await call(t, 'PUT', `${A}/setup`, {}), await call(t, 'PATCH', `${A}/settings`, {}), await call(t, 'PUT', `${A}/key`, {}), await call(t, 'DELETE', `${A}/key`), await call(t, 'PUT', `${A}/members/${m1.id}`, {}), await call(t, 'GET', `${A}/audit`)];
    ok(`${who}: 관리 문 7개 전부 ${codes}`, xs.every((x) => codes.includes(x.s)), xs.map((x) => x.s).join());
  }
  ok('고객: me·usage·요청도 403', [await call(cl.tok, 'GET', `${A}/me`), await call(cl.tok, 'GET', `${A}/usage`), await call(cl.tok, 'POST', `${A}/access-request`, {})].every((x) => x.s === 403));
  ok('다른 워크스페이스(7) 사람이 아니면 403', [await call(m1.tok, 'GET', '/api/cue-agent/7/agent/settings', null, 7), await call(m1.tok, 'GET', '/api/cue-agent/7/agent/me', null, 7)].every((x) => x.s === 403));
  const off = await call(o.tok, 'GET', '/api/cue-agent/3/agent/me', null, 3); const none = await call(o.tok, 'GET', '/api/no-such/3/agent/me', null, 3);
  ok('꺼진 워크스페이스 = 없는 주소와 같은 404', off.s === 404 && none.s === 404 && off.text.replace('cue-agent', 'x') === none.text.replace('no-such', 'x'), off.text + none.text);

  console.log('— 사용 요청');
  r = await call(m2.tok, 'POST', `${A}/access-request`, { note: '주간 보고 정리' });
  ok('요청 1번 → requested · 알림 감', r.s === 200 && r.d.state === 'requested' && !r.d.already_today, r.text);
  const bell = async (uid) => (await q("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND link LIKE '%cue-agent?tab=members&member=%'", [uid]))[0].n;
  const n1 = Number(await bell(o.id));
  r = await call(m2.tok, 'POST', `${A}/access-request`, {});
  ok('같은 날 또 → 알림은 그대로', r.d.already_today === true && n1 >= 1 && Number(await bell(o.id)) === n1, `${n1}`);

  console.log('— 마법사');
  const base = { members: [{ user_id: m1.id }, { user_id: m2.id, daily_won: 100 }], member_daily_won_default: 2000, monthly_cap_won: null, key_mode: 'platform', on_exhaust: 'stop', consent: true, consent_version: 's6-1' };
  const put = (x) => call(o.tok, 'PUT', `${A}/setup`, { ...base, ...x });
  ok('동의 없이는 400', (await put({ consent: false })).c === 'agent_consent_required' && (await put({ consent_version: 'old' })).s === 400);
  ok('사람 0명 400 · 고객 넣기 400 · 다른 회사 사람 400', (await put({ members: [] })).s === 400 && (await put({ members: [{ user_id: cl.id }] })).c === 'member_invalid' && (await put({ members: [{ user_id: 1 }] })).s === 400);
  ok('이상한 금액(음수·소수·글자·0) 전부 400', (await Promise.all([-1, 1.5, '100', 0].map((v) => put({ member_daily_won_default: v })))).every((x) => x.s === 400));
  ok('키 없이 «회사 키» 고르기 400', (await put({ key_mode: 'workspace' })).c === 'agent_key_required' && (await put({ on_exhaust: 'workspace_key' })).c === 'agent_key_required');
  ok('실패한 저장들은 아무것도 남기지 않음', Number((await q('SELECT COUNT(*) n FROM cue_agent_settings WHERE business_id=6 AND setup_completed_at IS NOT NULL'))[0].n) === 0);
  r = await put({});
  ok('저장 → 켜짐', r.s === 200 && !!r.d.setup_completed_at, r.text);
  r = await call(o.tok, 'GET', `${A}/settings`);
  const st = Object.fromEntries(r.d.members.map((m) => [m.user_id, m]));
  ok('다시 읽기 = 저장한 값(2명 켜짐 · 100원 · 기본 2,000 · 마법사 연 사람은 안 골랐으니 none)', st[m1.id].state === 'enabled' && st[m2.id].state === 'enabled' && st[m2.id].daily_won === 100 && r.d.member_daily_won_default === 2000 && st[o.id].state === 'none', JSON.stringify(r.d.members));
  r = await call(m1.tok, 'GET', `${A}/me`);
  ok('멤버 me = 쓸 수 있음 · 오늘 2,000원', r.d.can_run === true && r.d.today_left_won === 2000 && r.d.pool_left_won === 2000 && r.d.consented === false, r.text);

  console.log('— 회사 키(대표만)');
  ok('모양 틀린 키 400 · 약관 안 고르면 400', (await call(o.tok, 'PUT', `${A}/key`, { api_key: 'abc', accept_terms: true })).c === 'agent_key_format' && (await call(o.tok, 'PUT', `${A}/key`, { api_key: KEY })).c === 'key_terms_required');
  ok('거절되는 키 400', (await call(o.tok, 'PUT', `${A}/key`, { api_key: 'sk-ant-bad-000000000000000000', accept_terms: true })).c === 'agent_key_invalid');
  r = await call(o.tok, 'PUT', `${A}/key`, { api_key: KEY, accept_terms: true });
  ok('맞는 키 저장 — 끝 4자리만', r.s === 200 && r.d.status === 'ok' && r.d.last4 === '0001' && !r.text.includes(KEY), r.text);
  const row = (await q('SELECT api_key_enc FROM cue_agent_settings WHERE business_id=6'))[0];
  ok('DB 에는 암호문', row.api_key_enc.startsWith('pq1:') && !row.api_key_enc.includes('sk-ant') && require('../../services/encryption').decrypt(row.api_key_enc) === KEY);
  const aud = await q("SELECT action, old_value, new_value FROM audit_logs WHERE business_id=6 AND action LIKE 'agent.cue_%' ORDER BY id DESC LIMIT 40");
  ok('감사에 키 평문·암호문 없음 · 설정·키·요청 기록 있음', !JSON.stringify(aud).includes('sk-ant') && !JSON.stringify(aud).includes('pq1:') && ['agent.cue_setup', 'agent.cue_key_set', 'agent.cue_access_request'].every((a) => aud.some((x) => x.action === a)));

  console.log('— 맡기기 문 · 한도 판정');
  const [task] = await q("SELECT id FROM tasks WHERE business_id=6 AND assignee_id=? AND status IN ('not_started','waiting','in_progress') AND COALESCE(security_level,'general')='general' AND id NOT IN (SELECT task_id FROM cue_agent_jobs WHERE task_id IS NOT NULL) ORDER BY id DESC LIMIT 1", [m1.id]);
  const job = (t, x = {}) => call(t, 'POST', `${B}/jobs`, { task_id: task.id, instruction_template: 'summarize', ...x });
  ok('동의 전 409', (await job(m1.tok)).c === 'agent_consent_required');
  await call(m1.tok, 'POST', `${A}/consent`, { version: 's6-1' });
  ok('실행 자리 이상한 값 400 · 짝지은 PC 없이 pc 409', (await job(m1.tok, { exec_place: 'cloud' })).s === 400 && (await job(m1.tok, { exec_place: 'pc' })).c === 'launcher_required');
  r = await job(m1.tok);
  ok('맡기기 201 — 서버 · 우리 키', r.s === 201 && r.d.exec_place === 'server' && r.d.key_source === 'platform', r.text);
  const J = r.d.id; const jobRow = await require('../../models/CueAgentJob').findByPk(J);

  // 살아 있는 실행기가 이 일감을 집으면 그 몫이 장부에 섞인다 — 사람 기다림으로 세우고, 돌던 한 턴이 끝나길 기다려 비운 뒤 잰다
  await q("UPDATE cue_agent_jobs SET status='waiting_user' WHERE id=?", [J]); await new Promise((res) => setTimeout(res, 3000));
  await q("UPDATE cue_agent_jobs SET status='waiting_user', turns_used=0, cost_usd=0, metered_won=0 WHERE id=?", [J]); await q('DELETE FROM cue_agent_usage WHERE job_id=?', [J]);
  console.log('— 장부 검산 5건(손계산)');
  const cases = [
    ['claude-haiku-5-5', { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 3000, output_tokens: 400 }, (1000 * 0.1 + 2000 * 0.125 + 3000 * 0.01 + 400 * 0.5) / 1e6],
    ['claude-haiku-5-5', { input_tokens: 100001, output_tokens: 10 }, (100001 * 0.5 + 10 * 2.5) / 1e6],
    ['claude-sonnet-5-6', { input_tokens: 500, cache_creation_input_tokens: 4000, cache_read_input_tokens: 20000, output_tokens: 1500 }, (500 * 2 + 4000 * 2.5 + 20000 * 0.1 + 1500 * 10) / 1e6],
    ['claude-sonnet-5-6', { input_tokens: 0, output_tokens: 1 }, 10 / 1e6],
    ['claude-mystery-9', { input_tokens: 1000, output_tokens: 1000 }, (1000 * 2 + 1000 * 10) / 1e6],
  ];
  let sumWon = 0;
  for (const [model, usage, usd] of cases) {
    const x = await meter.record({ job: jobRow, model, usage });
    const w = Math.round(usd * 1500 * 2.75 * 100) / 100; sumWon += w;
    ok(`${model} ${JSON.stringify(usage)} = $${usd.toFixed(6)} · ${w}원`, Math.abs(x.costUsd - usd) < 1e-9 && x.chargedWon === w, JSON.stringify(x));
  }
  const wsUse = await meter.record({ job: jobRow, model: 'claude-sonnet-5-6', usage: { input_tokens: 1000, output_tokens: 1000 }, keySource: 'workspace' });
  ok('회사 키 = 차감 0(환산액만)', wsUse.chargedWon === 0 && wsUse.meteredWon === 49.5, JSON.stringify(wsUse));
  await meter.record({ job: jobRow, model: 'claude-sonnet-5-6', usage: { input_tokens: 1000, output_tokens: 1000 }, keySource: 'personal' });
  const s6 = await require('../../services/cueAgent/agentAccess').settingsOf(6);
  const p = await meter.pool(6, s6); const use = await meter.memberUse(6, m1.id);
  ok(`장부 합 = 한도 계산(${sumWon.toFixed(2)}원) · 멤버 합은 회사 키까지(본인 PC 키는 빼고)`, Math.abs(p.used - sumWon) < 0.001 && Math.abs(use.day - sumWon - 49.5) < 0.001 && use.jobsToday === 1, JSON.stringify([p, use]));
  const jr = (await q('SELECT cost_usd, metered_won, turns_used FROM cue_agent_jobs WHERE id=?', [J]))[0]; const lr = (await q('SELECT SUM(cost_usd) c, SUM(metered_won) m, COUNT(*) n FROM cue_agent_usage WHERE job_id=?', [J]))[0];
  ok('일감 합계 = 장부 합계', Number(jr.cost_usd) === Number(lr.c) && Number(jr.metered_won) === Number(lr.m) && jr.turns_used === lr.n, JSON.stringify([jr, lr]));
  r = await call(m1.tok, 'GET', `${A}/usage`); const ro = await call(o.tok, 'GET', `${A}/usage`);
  ok('사용량 — 멤버는 자기 줄만 · 관리자는 전체', r.d.members.length === 1 && r.d.members[0].user_id === m1.id && ro.d.members.length >= 3 && ro.d.pool.used_won === Math.round(sumWon), JSON.stringify(r.d));

  console.log('— 한도에 닿기');
  const spend = (won, uid = m1.id, src = 'platform') => q("INSERT INTO cue_agent_usage (business_id, job_id, user_id, year_month_key, usage_day, key_source, model, cost_usd, metered_won, charged_won, created_at) VALUES (6, NULL, ?, ?, ?, ?, 'test', ?, ?, ?, NOW())", [uid, meter.ymOf(new Date()), meter.dayOf(new Date()), src, won / 4125, won, src === 'platform' ? won : 0]);
  const chk = (uid, ks = 'platform', nextUsd = null) => meter.check({ businessId: 6, userId: uid, keySource: ks, nextUsd });
  await spend(100, m2.id);
  ok('멤버 하루 상한(100원) → agent_member_daily', (await chk(m2.id)).reason === 'agent_member_daily');
  r = await call(m2.tok, 'POST', `${A}/limit-request`, {});
  ok('한도 요청 → 멤버 한도로 알림', r.s === 200 && r.d.kind === 'member' && !r.d.already_today, r.text);
  ok('한도에 안 닿은 멤버의 요청은 409', (await call(m1.tok, 'POST', `${A}/limit-request`, {})).c === 'not_near_limit');
  await call(o.tok, 'PATCH', `${A}/settings`, { monthly_cap_won: 500 });
  ok('회사 월 상한(500원) → agent_company_cap', (await chk(m1.id)).reason === 'agent_company_cap');
  await call(o.tok, 'PATCH', `${A}/settings`, { monthly_cap_won: null, member_daily_won_default: 50000 });
  const left = async () => (await meter.pool(6, await require('../../services/cueAgent/agentAccess').settingsOf(6))).left;
  const usageNotice = require('../../services/usageLimitNotice');
  const cnt = async (stage) => Number((await q("SELECT COUNT(*) n FROM usage_limit_notices WHERE business_id=6 AND kind='agent' AND stage=?", [stage]))[0].n);
  await spend(Math.floor(await left()) - 350); await usageNotice.check(6, 'agent'); await usageNotice.check(6, 'agent');
  ok('80% 알림 1번(350원 남음 — 아직 새 일은 받음)', (await cnt('80')) === 1 && (await cnt('100')) === 0 && (await chk(m1.id)).ok);
  await spend(Math.floor(await left()) - 299);
  ok('시작 여유(300원) 아래 → 새 일감 agent_pool_exceeded · 작은 호출은 아직 됨', (await chk(m1.id)).reason === 'agent_pool_exceeded' && (await chk(m1.id, 'platform', 0.01)).ok, String(await left()));
  ok('다음 호출이 남은 양보다 크면 막힘', (await chk(m1.id, 'platform', 0.08)).reason === 'agent_pool_exceeded');
  ok('회사 키면 풀과 상관없이 됨', (await chk(m1.id, 'workspace')).ok);
  await call(o.tok, 'PATCH', `${A}/settings`, { on_exhaust: 'workspace_key' });
  ok('«다 쓰면 회사 키로» → 새 일감이 회사 키를 고름', (await meter.pickKeySource(6, await require('../../services/cueAgent/agentAccess').settingsOf(6))) === 'workspace');

  console.log('— 알림 80·100 · 충전 → 열림 → 취소');
  await usageNotice.check(6, 'agent'); await usageNotice.check(6, 'agent');
  ok('새 일을 못 받는 순간(남은 양 < 300원) «다 썼어요» 알림 1번 — 100% 를 기다리지 않음', (await cnt('100')) === 1);
  await spend(299);
  ok('회사 키로 넘어가게 해 둔 동안은 «더 요청» 이 필요 없음(409)', (await call(m1.tok, 'POST', `${A}/limit-request`, {})).c === 'not_near_limit');
  await call(o.tok, 'PATCH', `${A}/settings`, { on_exhaust: 'stop' });
  const ap = (t, qs = '') => call(t, 'GET', `/api/plan/6/limit-approval?kind=agent${qs}`);
  r = await ap(o.tok, '&quantity=1');
  ok('승인 창: 10,000원 1묶음', r.s === 200 && r.d.approvable && r.d.quote.charge_amount === 10000 && r.d.quote.units === 10000, r.text);
  const mv = await ap(m1.tok); ok('멤버에게는 금액 없음 · 요청만', mv.d.quote === null && mv.d.can_request === true);
  ok('멤버가 승인 403 · 요청 200', (await call(m1.tok, 'POST', '/api/plan/6/limit-approval/approve', { kind: 'agent', quote: r.d.quote })).s === 403 && (await call(m1.tok, 'POST', `${A}/limit-request`, {})).d.kind === 'pool');
  const buy = await call(o.tok, 'POST', '/api/plan/6/limit-approval/approve', { kind: 'agent', quote: r.d.quote });
  ok('승인 → 바로 10,000원 열림', buy.s === 200 && Math.round(await left()) === 10000 && (await chk(m1.id)).ok, `${buy.text} ${await left()}`);
  await spend(4000);
  ok('쓴 충전은 취소 안 됨', (await call(o.tok, 'POST', `/api/plan/6/topups/${buy.d.payment_id}/cancel`, {})).c === 'topup_used');
  await q("DELETE FROM cue_agent_usage WHERE business_id=6 AND model='test' AND metered_won=4000");
  ok('안 쓴 충전은 취소 → 다시 닫힘', (await call(o.tok, 'POST', `/api/plan/6/topups/${buy.d.payment_id}/cancel`, {})).s === 200 && (await left()) < 1 && (await chk(m1.id)).reason === 'agent_pool_exceeded', String(await left()));
  ok('꺼진 워크스페이스는 종류 자체가 없음(400)', (await call(o.tok, 'GET', '/api/plan/3/limit-approval?kind=agent', null, 3)).s !== 200);

  console.log('— 달 넘김 정산');
  const topup = require('../../services/usageTopup');
  const now = new Date(); const next = new Date(now.getFullYear(), now.getMonth() + 1, 10);
  const usedNow = await topup.usedIn(6, 'agent', meter.ymOf(now));
  const pay = await topup.order({ businessId: 6, kind: 'agent', quantity: 1, userId: o.id });
  await spend(3000);
  const extra = await topup.extraFor(6, { qnote: 0, cue: 0, agent: 2000 }, next);
  ok(`이달 기본을 넘긴 몫만 충전에서 빠짐(다음 달 ${extra.agent}원)`, extra.agent === 10000 - Math.floor(usedNow + 3000 - 2000), `${extra.agent} used ${usedNow}`);
  await topup.cancelUnpaid({ businessId: 6, paymentId: pay.id, by: 'platform', userId: o.id });
  await q("DELETE FROM cue_agent_usage WHERE business_id=6 AND model='test'");

  console.log('— 원가 경보·브레이크');
  const margin = require('../../services/marginAlert'); const c0 = await margin.monthlyCostUsd(6, meter.ymOf(now)); await spend(4125); await spend(4125, m1.id, 'workspace');
  ok('내부 원가에 우리 키 몫($1)만 더해짐', Math.abs((await margin.monthlyCostUsd(6, meter.ymOf(now))).total - c0.total - 1) < 1e-6);
  await q("UPDATE cue_agent_usage SET cost_usd=6, charged_won=0, metered_won=0 WHERE business_id=6 AND model='test' AND key_source='platform'");
  ok('플랫폼 하루 정지선($5) → 우리 키만 막힘 · 회사 키는 됨', (await chk(m1.id)).reason === 'agent_platform_brake' && (await chk(m1.id, 'workspace')).ok);
  await q("DELETE FROM cue_agent_usage WHERE business_id=6 AND model='test'");

  console.log('— 멤버 빼기 · 감사');
  // 6-2 부터 실행기가 살아 있어 대기 일감을 바로 집는다(가짜 AI 가 없으면 실패로 끝남) — «사람을 기다리는 중» 으로 되돌려 놓고 끈다
  await q("UPDATE cue_agent_jobs SET status='waiting_user', active_task_id=task_id, fail_code=NULL, stop_reason=NULL, finished_at=NULL WHERE id=?", [J]);
  r = await call(o.tok, 'PUT', `${A}/members/${m1.id}`, { state: 'disabled' });
  const js = (await q('SELECT status, stop_reason FROM cue_agent_jobs WHERE id=?', [J]))[0];
  ok('끄면 기다리던 일이 같은 요청 안에서 멈춤', r.s === 200 && r.d.stopped_jobs === 1 && js.status === 'stopped' && js.stop_reason === 'member_disabled', JSON.stringify([r.d, js]));
  ok('꺼진 멤버: 맡기기 403 · 다시 하기 403', (await job(m1.tok)).c === 'agent_member_not_enabled' && (await call(m1.tok, 'POST', `${B}/jobs/${J}/retry`, {})).s === 403);
  ok('사용 요청 다시 가능 → requested', (await call(m1.tok, 'POST', `${A}/access-request`, {})).d.state === 'requested');
  r = await call(o.tok, 'GET', `${A}/audit`);
  const it = r.j.data.find((x) => x.job_id === J);
  ok('감사 줄 — 누가·키·얼마·끝난 모습', it && it.user.id === m1.id && it.key_source === 'platform' && it.metered_won > 0 && it.stop_reason === 'member_disabled' && Array.isArray(it.materials), JSON.stringify(it));
  { // 읽은 자료 이름 = 보는 사람 권한 · 사람 이름 = 워크스페이스 표시명
    const [bm] = await q('SELECT id, name FROM business_members WHERE business_id=6 AND user_id=?', [m1.id]);
    await q("UPDATE business_members SET name='표시명-감사시험' WHERE id=?", [bm.id]);
    const [t1] = await q('SELECT id, title FROM tasks WHERE id = (SELECT task_id FROM cue_agent_jobs WHERE id=?)', [J]);
    const post = async (title, v) => (await sequelize.query("INSERT INTO posts (business_id, author_id, title, kind, status, visibility, vlevel, created_at, updated_at) SELECT 6, ?, ?, p.kind, p.status, p.visibility, ?, NOW(), NOW() FROM posts p WHERE p.business_id=6 LIMIT 1", { replacements: [m1.id, title, v] }))[0];
    const open = await post('감사시험 열린 문서', 'L3'); const shut = await post('감사시험 나만 보기 문서', 'L1');
    const [conv] = await q("SELECT id, title FROM conversations WHERE business_id=7 LIMIT 1");
    const L = [{ tool: 'get_task', target: { kind: 'task', id: t1.id }, ok: true }, { tool: 'get_document', target: { kind: 'document', id: open }, ok: true }, { tool: 'get_document', target: { kind: 'document', id: open }, ok: true },
      { tool: 'get_document', target: { kind: 'document', id: shut }, ok: true }, { tool: 'get_document', target: { kind: 'document', id: 1 }, ok: false }, ...(conv ? [{ tool: 'get_chat_messages', target: { kind: 'chat_room', id: conv.id }, ok: true }] : [])];
    await q('UPDATE cue_agent_jobs SET run_log=? WHERE id=?', [JSON.stringify(L), J]);
    r = await call(o.tok, 'GET', `${A}/audit`); const x = r.j.data.find((y) => y.job_id === J); const nm = (k, id) => x.materials.find((m) => m.kind === k && Number(m.id) === Number(id));
    ok('감사 자료: 업무·문서 이름이 실림 · 같은 것 한 번 · 실패한 읽기 빠짐', nm('task', t1.id)?.name === t1.title && nm('document', open)?.name === '감사시험 열린 문서' && x.materials.length === (conv ? 4 : 3), JSON.stringify(x.materials));
    ok('감사 자료: 남의 «나만 보기» 제목은 응답 어디에도 없음(이름 null)', nm('document', shut)?.name === null && !r.text.includes('나만 보기 문서'), JSON.stringify(x.materials));
    ok('감사 자료: 다른 워크스페이스 방은 이름 null', !conv || nm('chat_room', conv.id)?.name === null);
    { const fl = async (v) => (await sequelize.query("INSERT INTO files (business_id, uploader_id, file_name, file_path, file_size, vlevel, created_at, updated_at) VALUES (6, ?, ?, '/x', 1, ?, NOW(), NOW())", { replacements: [m1.id, `감사시험-${v}.txt`, v] }))[0];
      const ev = async (v) => (await sequelize.query("INSERT INTO calendar_events (business_id, title, start_at, end_at, created_by, vlevel, visibility, created_at, updated_at) VALUES (6, ?, NOW(), NOW(), ?, ?, 'business', NOW(), NOW())", { replacements: [`감사시험일정-${v}`, m1.id, v] }))[0];
      const f3 = await fl('L3'); const f1 = await fl('L1'); const e3 = await ev('L3'); const e1 = await ev('L1');
      await q('UPDATE cue_agent_jobs SET run_log=? WHERE id=?', [JSON.stringify([['file', f3], ['file', f1], ['event', e3], ['event', e1]].map(([kind, id]) => ({ tool: 'x', target: { kind, id }, ok: true }))), J]);
      const w = (await call(o.tok, 'GET', `${A}/audit`)); const z = w.j.data.find((k) => k.job_id === J).materials; const g = (k, id) => z.find((m) => m.kind === k && Number(m.id) === Number(id))?.name;
      ok('감사 자료: 파일·일정도 이름 · 남의 «나만 보기» 는 null', g('file', f3) === '감사시험-L3.txt' && g('event', e3) === '감사시험일정-L3' && g('file', f1) === null && g('event', e1) === null, JSON.stringify(z));
      await q('DELETE FROM files WHERE id IN (?, ?)', [f3, f1]); await q('DELETE FROM calendar_events WHERE id IN (?, ?)', [e3, e1]); }
    ok('감사 사람 이름 = 워크스페이스 표시명', x.user.name === '표시명-감사시험', JSON.stringify(x.user));
    await q("UPDATE cue_agent_jobs SET run_log='[{\"tool\":\"search_mail\",\"target\":null,\"ok\":true}]' WHERE id=?", [J]);
    r = await call(o.tok, 'GET', `${A}/audit`); const y = r.j.data.find((z) => z.job_id === J);
    ok('찾아보기만 한 일 → searched', y.materials.every((m) => m.kind === 'task') && y.searched === true, JSON.stringify(y));
    await q('DELETE FROM posts WHERE id IN (?, ?)', [open, shut]); await q('UPDATE business_members SET name=? WHERE id=?', [bm.name, bm.id]); await q('UPDATE cue_agent_jobs SET run_log=NULL WHERE id=?', [J]);
  }
  r = await call(o.tok, 'DELETE', `${A}/key`);
  ok('키 삭제 → 암호문 없음 · «다 쓰면» 은 멈춤으로', r.s === 200 && r.d.key.status === 'none' && r.d.on_exhaust === 'stop' && (await q('SELECT api_key_enc e FROM cue_agent_settings WHERE business_id=6'))[0].e === null);
  await call(o.tok, 'PUT', `${A}/members/${m2.id}`, { state: 'enabled', daily_won: null });
  await q("UPDATE businesses SET plan='free' WHERE id=6"); require('../../services/plan').invalidateBusinessCache(6);
  ok('무료 요금제 → 못 씀', (await chk(m2.id)).reason === 'agent_plan_unsupported');
  await q("UPDATE businesses SET plan='basic' WHERE id=6"); require('../../services/plan').invalidateBusinessCache(6);

  console.log('— 막힌 까닭별 요청(충전으로 안 풀리면 충전을 권하지 않음) · 동시 저장');
  const asks = async () => Number((await q("SELECT COUNT(*) n FROM notifications WHERE link LIKE '%approve=agent_10k%'"))[0].n);
  const k0 = await asks();
  await q("UPDATE cue_agent_settings SET key_mode='workspace' WHERE business_id=6");
  r = await call(m2.tok, 'POST', `${A}/limit-request`, {});
  ok('회사 키 없음 → 409 agent_key_invalid · 충전 요청 안 감', r.s === 409 && r.c === 'agent_key_invalid' && (await asks()) === k0, r.text);
  r = await call(m2.tok, 'GET', `${A}/me`);
  ok('me 도 같은 답(못 씀 · agent_key_invalid)', r.d.can_run === false && r.d.reason === 'agent_key_invalid', r.text);
  r = await call(o.tok, 'PATCH', `${A}/settings`, { monthly_cap_won: 5000 });
  ok('키가 없어도 무관한 설정은 바뀜', r.s === 200 && r.d.monthly_cap_won === 5000, r.text);
  await q("UPDATE cue_agent_settings SET key_mode='platform', monthly_cap_won=NULL WHERE business_id=6");
  await q("INSERT INTO cue_agent_usage (business_id,job_id,user_id,year_month_key,usage_day,key_source,model,cost_usd,metered_won,charged_won,created_at) SELECT 6,?,?,?,CURDATE(),'platform','test',6,0,0,NOW()", [J, m1.id, meter.ymOf(new Date())]);
  r = await call(m2.tok, 'POST', `${A}/limit-request`, {});
  ok('우리 쪽 정지선 → 409 agent_platform_brake · 충전 요청 안 감', r.s === 409 && r.c === 'agent_platform_brake' && (await asks()) === k0, r.text);
  await q("DELETE FROM cue_agent_usage WHERE business_id=6 AND model='test'");
  ok('같은 사람 두 번 → 400', (await put({ members: [{ user_id: m1.id }, { user_id: m1.id, daily_won: 5 }] })).c === 'member_duplicate');
  await q('DELETE FROM cue_agent_members WHERE business_id=6'); await q('DELETE FROM cue_agent_settings WHERE business_id=6');
  const five = await Promise.all([1, 2, 3, 4, 5].map(() => put({})));
  ok('마법사 동시 저장 5번 → 전부 200 · 멤버 2명', five.every((x) => x.s === 200) && Number((await q("SELECT COUNT(*) n FROM cue_agent_members WHERE business_id=6 AND state='enabled'"))[0].n) === 2, five.map((x) => x.s).join());

  await q('UPDATE businesses SET plan=?, subscription_status=?, billing_exempt=?, plan_expires_at=? WHERE id=6', [bz.plan, bz.s, bz.e, bz.x]);   // 원래 요금제로 — 다음 시험이 한도에 걸리지 않게
  await fake.stop();
  console.log(`\n${fail ? '✗' : '✓'} ${pass} 통과 · ${fail} 실패`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('시험 오류:', e); process.exit(2); });
