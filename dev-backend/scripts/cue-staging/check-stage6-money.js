// Cue 에이전트 6-3 — 요금 연결 시험 (docs/cue-agent/STAGE6_DESIGN.md §6 6-3)
//   check-stage6-run.js 와 같은 방법으로 돌린다. 서버를 띄울 때 OPENAI_API_KEY=sk-test OPENAI_API_BASE=http://127.0.0.1:3029/v1 도 준다
//   (기존 Cue 가 «계속 답하는지» 를 가짜 OpenAI 로 본다 — 실제 호출 0).
'use strict';
const http = require('http');
const { sequelize } = require('../../config/database');
const API = 'http://127.0.0.1:3013'; const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${String(extra).slice(0, 600)}`); } };
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
const q1 = async (sql, r) => (await q(sql, r))[0] || {};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let ipN = 1;
async function call(tok, method, p, body, ws = 6) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws), 'X-Forwarded-For': `10.80.0.${ipN = (ipN % 250) + 1}`, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (_) { /* */ }
  return { s: r.status, d: j.data, c: j.code || j.message, text };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s} ${r.text}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: r.d.user.id };
}
const J = '/api/cue-agent/6/jobs'; const A = '/api/cue-agent/6/agent'; const LA = '/api/plan/6/limit-approval';
const KEY = 'sk-ant-test-company-00000000000000001';

(async () => {
  if ((await q1('SELECT DATABASE() d')).d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  const fake = await require('../fake-anthropic').start(3019);
  let openai = 0;
  const oa = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }).on('end', () => {
    openai += 1; const body = JSON.parse(b || '{}');
    if (req.url.includes('embeddings')) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ data: [].concat(body.input).map((_, index) => ({ index, embedding: Array(1536).fill(0.01) })), usage: { prompt_tokens: 1, total_tokens: 1 } })); }
    const text = '[확인용] 기존 Cue 답'; const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
    if (body.stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage })}\n\n`); return res.end('data: [DONE]\n\n');
    }
    res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage }));
  }); }).listen(3029);

  await require('./seed-agent')();
  for (const x of ['cue_agent_usage', 'cue_agent_members', 'cue_agent_settings', 'cue_agent_approvals', 'cue_agent_job_events', 'cue_agent_jobs', 'cue_agent_consents']) await q(`DELETE FROM ${x}`);
  await q("DELETE FROM usage_limit_notices WHERE kind = 'agent'"); await q("DELETE FROM usage_topups WHERE kind = 'agent'"); await q("DELETE FROM usage_topup_months WHERE kind = 'agent'");
  await q("UPDATE payments SET status = 'canceled' WHERE business_id = 6 AND kind = 'topup' AND status = 'pending'");
  await q("UPDATE payments SET kind = 'addon' WHERE business_id = 6 AND kind = 'topup' AND addon_code = 'agent_10k'");   // 앞 실행의 월 4묶음 셈에 안 걸리게
  await sleep(31000);   // 서버의 요금제 캐시(30초) — seed 가 프로로 되돌렸다
  const [o, m, ad] = [await login('owner@test.planq.kr'), await login('member1@test.planq.kr'), await login('admin@test.planq.kr')];
  const setup = (x = {}) => call(o.tok, 'PUT', `${A}/setup`, { members: [{ user_id: o.id }, { user_id: m.id }], member_daily_won_default: 100000, key_mode: 'platform', on_exhaust: 'stop', consent: true, consent_version: 's6-1', ...x });
  let r = await setup(); if (r.s !== 200) throw new Error(r.text);
  for (const u of [o, m]) await call(u.tok, 'POST', `${A}/consent`, { version: 's6-1' });
  const newTask = async (u) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title: '[확인용] Cue 6-3', assignee_id: u.id })).d?.id;
  const submit = async () => ({ tools: [{ name: 'cue_submit_result', input: { summary: '[확인용] 끝' } }] });
  fake.script = submit;
  const give = async (u) => call(u.tok, 'POST', J, { task_id: await newTask(u), instruction: '[확인용] 시험' });
  const until = async (id, ms = 20000) => { const end = Date.now() + ms; for (;;) { const j = await q1('SELECT * FROM cue_agent_jobs WHERE id = ?', [id]); if (['review', 'failed', 'stopped', 'declined'].includes(j.status) || Date.now() > end) return j; await sleep(150); } };
  const spend = (won, usd = 0, src = 'platform', at = new Date()) => q("INSERT INTO cue_agent_usage (business_id, job_id, user_id, year_month_key, usage_day, key_source, model, cost_usd, metered_won, charged_won, created_at) VALUES (6, NULL, ?, ?, ?, ?, 'test', ?, ?, ?, ?)",
    [o.id, `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`, at.toISOString().slice(0, 10), src, usd, won, src === 'platform' ? won : 0, at]);
  const pool = async () => (await call(o.tok, 'GET', `${A}/settings`)).d.pool;

  console.log('— 소진 → 요청 → 대표 승인 → 한도 열림 → 다시 실행');
  await spend(3900);
  r = await give(m); ok('다 쓰면 새 일 안 받음', r.s === 409 && r.c === 'agent_pool_exceeded', r.text);
  r = await call(m.tok, 'POST', `${A}/limit-request`, {}); ok('멤버 요청 → 풀 요청', r.s === 200 && r.d.kind === 'pool' && r.d.already_today === false, r.text);
  const nt = await q1("SELECT link, title FROM notifications WHERE user_id = ? AND link LIKE '%approve=agent_10k%' ORDER BY id DESC LIMIT 1", [o.id]);
  ok('대표 알림에 승인 링크', !!nt.link, JSON.stringify(nt));
  ok('멤버는 승인 못 함(금액도 안 보임)', (await call(m.tok, 'GET', `${LA}?kind=agent`)).d.quote === null && (await call(m.tok, 'POST', `${LA}/approve`, { kind: 'agent', quote: { quantity: 1 } })).s === 403);
  r = await call(o.tok, 'GET', `${LA}?kind=agent&quantity=1`); const quote = r.d.quote;
  ok('대표가 보는 값 — 1만원 = 10,000원어치', r.d.approvable && Number(quote.charge_amount) === 10000 && Number(quote.units) === 10000, r.text);
  ok('본 값과 다르면 결제 안 만듦', (await call(o.tok, 'POST', `${LA}/approve`, { kind: 'agent', quote: { ...quote, charge_amount: 9000 } })).c === 'quote_changed');
  const two = await Promise.all([1, 2].map(() => call(o.tok, 'POST', `${LA}/approve`, { kind: 'agent', quote })));
  ok('두 번 눌러도 충전 1건', two.filter((x) => x.s === 200).length === 1, two.map((x) => x.text).join(' | '));
  let p = await pool(); ok('한도 14,000 · 남은 10,100', p.limit_won === 14000 && p.left_won === 10100, JSON.stringify(p));
  r = await give(m); let j = await until(r.d?.id); ok('다시 맡기면 끝까지', j.status === 'review' && j.key_source === 'platform' && Number(j.metered_won) > 0, `${r.text} ${j.status}`);

  console.log('— 입금 안 되면(플랫폼이 닫음) 한도도 닫힘');
  const payId = two.find((x) => x.s === 200).d.payment_id;
  r = await call(o.tok, 'POST', `/api/plan/6/topups/${payId}/cancel`, {}); ok('쓴 충전은 대표가 취소 못 함? — 기본량 안에서만 썼으면 됨', r.s === 200 || r.c === 'topup_used', r.text);
  if (r.s !== 200) await call(ad.tok, 'POST', `/api/admin/payments/${payId}/cancel-topup`, {});
  await sleep(200); p = await pool(); ok('충전이 닫히면 한도 4,000', p.limit_won === 4000, JSON.stringify(p));

  console.log('— 다 쓰면 회사 키로');
  r = await call(o.tok, 'PUT', `${A}/key`, { api_key: KEY, accept_terms: true }); r = await setup({ on_exhaust: 'workspace_key' }); ok('«다 쓰면 회사 키» 고르기', r.s === 200, r.text);
  await spend(200); const used0 = (await pool()).used_won; const s0 = fake.calls.length;
  r = await give(m); j = await until(r.d?.id);
  p = await pool(); ok('소진 뒤 새 일 = 회사 키 · 차감 0 · 풀 불변', j.status === 'review' && j.key_source === 'workspace' && fake.calls.slice(s0).every((c) => c.key === KEY) && p.used_won === used0, `${r.text} ${j.status} ${j.key_source} ${JSON.stringify(p)}`);
  await q("DELETE FROM cue_agent_usage WHERE model = 'test'");
  r = await give(m); j = await until(r.d?.id); ok('양이 다시 생기면 우리 사용량으로', j.key_source === 'platform' && j.status === 'review', `${j.key_source} ${j.status}`);

  console.log('— 플랫폼 하루 정지선 — 우리 키만 멈추고 기존 Cue 는 계속');
  const help = () => call(o.tok, 'POST', '/api/cue/help', { question: '오늘 할 일 알려줘', mode: 'workspace' });
  openai = 0; r = await help(); ok('(대조) 평소 기존 Cue 답함', r.s === 200 && openai > 0 && /기존 Cue 답/.test(r.text), r.text);
  await spend(0, 6);
  r = await give(m); ok('우리 키 새 일 안 받음', r.s === 409 && r.c === 'agent_platform_brake', r.text);
  openai = 0; r = await help(); ok('기존 Cue 는 그대로 답함', r.s === 200 && openai > 0 && /기존 Cue 답/.test(r.text), r.text);
  await setup({ key_mode: 'workspace' }); r = await give(m); j = await until(r.d?.id); ok('회사 키 일은 계속', j.status === 'review' && j.key_source === 'workspace', `${r.text} ${j.status}`);
  const ov = await call(ad.tok, 'GET', '/api/admin/ai-usage/overview');
  const real = Number((await q1("SELECT SUM(cost_usd) v FROM cue_agent_usage WHERE key_source = 'platform'")).v);
  ok('운영 화면 — 우리 키 몫만 따로 한 줄', ov.s === 200 && Math.abs(ov.d.cue_agent.today - real) < 1e-5 && ov.d.cue_agent.today >= 6, `${JSON.stringify(ov.d && ov.d.cue_agent)} ${real}`);
  await q("DELETE FROM cue_agent_usage WHERE model = 'test'"); await call(o.tok, 'DELETE', `${A}/key`); await setup();

  console.log('— 달 넘김');
  const topup = require('../../services/usageTopup'); const { invalidateBusinessCache } = require('../../services/plan');
  await q('DELETE FROM cue_agent_usage'); await q("DELETE FROM usage_topups WHERE kind = 'agent'"); await q("DELETE FROM usage_topup_months WHERE kind = 'agent'"); await q("UPDATE payments SET kind = 'addon', status = 'canceled' WHERE business_id = 6 AND kind = 'topup' AND addon_code = 'agent_10k'");
  const now = new Date(); const last = new Date(now.getFullYear(), now.getMonth() - 1, 15); const next = new Date(now.getFullYear(), now.getMonth() + 1, 3);
  await topup.order({ businessId: 6, kind: 'agent', quantity: 1, userId: o.id, now: last });
  await spend(7000, 0, 'platform', last);   // 지난달 기본 4,000 + 충전에서 3,000
  await sleep(31000); invalidateBusinessCache(6);
  p = await pool(); ok('지난달 넘긴 3,000 만 충전에서 빠짐 → 이번 달 4,000 + 7,000 · 쓴 것 0', p.limit_won === 11000 && p.used_won === 0, JSON.stringify(p));
  ok('산 달의 다음 달까지만', (await topup.extraFor(6, { qnote: 0, cue: 0, agent: 4000 }, next)).agent === 0);
  ok('정산은 한 번만', Number((await q1("SELECT SUM(used_units) v FROM usage_topups WHERE business_id = 6 AND kind = 'agent'")).v) === 3000);

  await q('DELETE FROM cue_agent_usage'); await q("DELETE FROM usage_topups WHERE kind = 'agent'"); await q("DELETE FROM usage_topup_months WHERE kind = 'agent'");
  await fake.stop(); oa.close();
  console.log(`\n${fail ? '✗' : '✓'} ${pass} 통과 · ${fail} 실패`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('시험 오류:', e); process.exit(2); });
