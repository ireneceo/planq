// Cue 횟수가 안 세지던 두 곳(보고서 요약·Q info 추가) + 자동 예측이 사람 값을 덮던 것(D92 0단계). 실제 라우트·DB · AI 답만 가짜(돈 0). dev 전용(1회용 워크스페이스).
//   실행: cd dev-backend && node scripts/check-cue-count-gaps.js
//   PM2 서버가 아니라 이 프로세스에 같은 라우트를 붙여 부른다 — 하루 AI 한도(services/aiBudget)를 쓰지도 건드리지도 않으려고.
process.env.LLM_DAILY_BUDGET_USD = '1000'; process.env.LLM_DAILY_HARD_USD = '1000';   // 이 프로세스만(가짜 AI 라 지출 0)
require('dotenv').config({ quiet: true });
require('../services/aiBudget').record = () => {};   // 가짜 호출을 실비 장부에 남기지 않는다
const realFetch = global.fetch; let ai = () => '{}';   // ai(보낸 글) → 답 글
global.fetch = async (url, o) => {
  if (!/openai\.com/.test(String(url))) return realFetch(url, o);
  const content = await ai(String(o.body));
  return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 120, completion_tokens: 40 } }), { status: 200 });
};
const express = require('express');
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const plan = require('../services/plan');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const ym = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GOOD = { kb: JSON.stringify([{ title: '환불 규정', body: '7일 안 전액' }, { title: '배송', body: '다음 날 출고' }]), report: JSON.stringify({ headline: '순항', situation: '3건 완료', complication: '특이 리스크 없음', resolution: '다음 주 배포' }) };
(async () => {
  const app = express(); app.use(express.json());
  app.use('/api', require('../routes/kb')); app.use('/api/businesses', require('../routes/businesses')); app.use('/api/reports', require('../routes/reports')); app.use('/api/tasks', require('../routes/tasks'));
  app.use((e, req, res, next) => { console.error(e); res.status(500).json({ success: false, message: e.message }); }); // eslint-disable-line no-unused-vars
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  await withTempBiz(async (make, { owner }) => {
    const H = { Authorization: `Bearer ${generateAccessToken(owner)}`, 'Content-Type': 'application/json' };
    const call = async (method, path, body) => { const r = await fetch(`${base}${path}`, { method, headers: H, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { s: r.status, m: j.message, code: j.code, d: j.data }; };
    const used = async (b, t) => { const r = await M.CueUsage.findOne({ where: { business_id: b.id, year_month: ym(), action_type: t } }); return r ? { n: r.action_count, tok: r.token_input } : { n: 0, tok: 0 }; };
    const b = await make({ plan: 'basic' });

    console.log('— Q info 추가');
    const text = '환불 규정: 구매 후 7일 안에 신청하면 전액 돌려드립니다.\n배송: 주문한 다음 날 출고하고 보통 이틀 걸립니다.';
    ai = () => '깨진 답';
    const bad = await call('POST', `/api/businesses/${b.id}/kb/ai-ingest`, { text }); const bu = await used(b, 'kb_ingest');
    ok(bad.s === 502 && bu.n === 0 && bu.tok === 120, `읽을 수 없는 답 → 횟수 ${bu.n} · 실비만 토큰 ${bu.tok}`);
    ai = () => '{"items":[]}';
    const none = await call('POST', `/api/businesses/${b.id}/kb/ai-ingest`, { text }); const nu = await used(b, 'kb_ingest');
    ok(none.s === 200 && nu.n === 0 && nu.tok === 240, `뽑힌 것 없음 → 횟수 ${nu.n} · 실비만 토큰 ${nu.tok}`);
    ai = () => GOOD.kb;
    const k = await call('POST', `/api/businesses/${b.id}/kb/ai-ingest`, { text });
    const ku = await used(b, 'kb_ingest');
    ok(k.s === 200 && k.d.candidates.length > 0, `후보 ${k.d && k.d.candidates && k.d.candidates.length}건 (${k.s} ${k.m || ''})`);
    ok(ku.n === 1 && ku.tok === 360, `Cue 1회 · 토큰 ${ku.tok} 기록 (횟수 ${ku.n})`);

    console.log('— 보고서 요약');
    const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const unit = await call('GET', `/api/reports/${b.id}/unit?scope=member&ref_id=${owner.id}&period_type=weekly&period_start=${d.toISOString().slice(0, 10)}`);
    ok(unit.s === 200 && unit.d.id, `보고서 열림 (${unit.s} ${unit.m || ''})`);
    const url = `/api/reports/${b.id}/unit/${unit.d && unit.d.id}/generate-narrative`;
    let calls = 0; let sent = null; const catchAi = (ans) => (body) => { calls += 1; sent = JSON.parse(JSON.parse(body).messages[1].content); return ans; };
    ai = catchAi(GOOD.report);
    const z = await call('POST', url, { lang: 'ko' }); const zu = await used(b, 'report_summary');
    ok(z.s === 422 && z.m === 'report_empty' && calls === 0 && zu.n === 0 && zu.tok === 0, `쓸 것이 없으면 AI 를 안 부름 (${z.s} ${z.m} · 호출 ${calls} · 횟수 ${zu.n} · 토큰 ${zu.tok})`);
    const proj = await M.Project.create({ business_id: b.id, name: '보고 시험', owner_user_id: owner.id, status: 'active' });
    const addTask = (title, extra = {}) => M.Task.create({ business_id: b.id, project_id: proj.id, title, status: 'in_progress', assignee_id: owner.id, created_by: owner.id, vlevel: 'L3', ...extra });
    await addTask('회사 소개서 고치기');
    ai = () => '{}';
    const eb = await call('POST', url, { lang: 'ko' }); const eu = await used(b, 'report_summary');
    ok(eb.s === 502 && eu.n === 0 && eu.tok === 120, `빈 답 → 코멘트를 덮을 글을 주지 않음 (${eb.s}) · 횟수 ${eu.n}`);
    ai = () => GOOD.report;
    const r = await call('POST', url, { lang: 'ko' });
    const ru = await used(b, 'report_summary');
    ok(r.s === 200 && r.d.narrative && !('usage' in r.d), `요약 만들어짐 · 응답에 사용량 정보 없음 (${r.s} ${r.m || ''})`);
    ok(ru.n === 1 && ru.tok === 240, `Cue 1회 · 토큰 ${ru.tok} 기록 (횟수 ${ru.n})`);

    console.log('— 회사 전체 보고서 요약(재료가 projects[].snap 안에 있다)');
    const wk = { period_type: 'weekly', period_start: d.toISOString().slice(0, 10) };
    const dr = await call('POST', `/api/reports/${b.id}/integrated/draft`, wk);
    await addTask('초안 뒤에 생긴 지연 업무', { due_date: '2026-01-05' });
    await M.ProjectIssue.create({ project_id: proj.id, body: '계약서 회신이 늦다', author_user_id: owner.id });
    const scr = (await call('GET', `/api/reports/${b.id}/integrated?period_type=weekly&period_start=${wk.period_start}`)).d.summary;
    ai = catchAi(JSON.stringify({ headline: '**순항**', situation: '진행 2건', complication: '지연 1건', resolution: '확인' }));
    const wr = await call('POST', `/api/reports/${b.id}/unit/${dr.d.id}/generate-narrative`, { lang: 'ko' });
    ok(wr.s === 200 && !/\*\*/.test(wr.d.narrative) && wr.d.narrative.startsWith('순항'), `요약에 ** 없음 (${wr.s})`);
    ok(scr.in_progress === 2 && scr.overdue === 1 && ['completed_in_period', 'in_progress', 'open_issues', 'overdue', 'deliverables'].every((x) => sent.kpi[x] === scr[x]), `AI 에 간 숫자 = 화면 숫자 · 초안 뒤 바뀐 것도 반영 (${JSON.stringify(sent.kpi)})`);
    ok(sent.in_progress.length === 2 && sent.risks.length === 1 && /계약서 회신/.test(sent.issues[0] || ''), `업무 두 번 안 셈 · 이슈 내용 들어감 (진행 ${sent.in_progress.length} · 지연 ${sent.risks.length} · 이슈 ${sent.issues.length})`);

    console.log('— 설정 › Cue 응답');
    const c = await call('GET', `/api/businesses/${b.id}/cue`);
    ok(c.d.usage.action_count === 3 && !('cost_usd' in c.d.usage) && !('by_type' in c.d.usage), `이번 달 ${c.d.usage.action_count}회 · 원가 없음`);

    console.log('— 한도가 다 찬 워크스페이스');
    await M.CueUsage.create({ business_id: b.id, year_month: ym(), action_type: 'answer', action_count: 999999, token_input: 0, token_output: 0, cost_usd: 0 });
    plan.invalidateBusinessCache(b.id);
    const k2 = await call('POST', `/api/businesses/${b.id}/kb/ai-ingest`, { text }); const r2 = await call('POST', url, { lang: 'ko' });
    ok(k2.s === 422 && r2.s === 422 && /quota_exceeded/.test(String(r2.code)), `둘 다 422 (${k2.code} · ${r2.code})`);
    ok((await used(b, 'report_summary')).n === 2 && (await used(b, 'kb_ingest')).n === 1, '막힌 요청은 안 셈');

    console.log('— 자동 예측 시간');
    ai = async () => { await sleep(1500); return '{"hours": 3, "reason": "x"}'; };
    const mk = async (title) => (await call('POST', '/api/tasks', { business_id: b.id, title })).d;
    const mine = await mk('거래처 견적서 비교표 만들기'); const idle = await mk('분기 실적 발표 자료 만들기');
    await M.Task.update({ estimated_hours: 7.5 }, { where: { id: mine.id } });   // AI 답이 오기 전에 사람이 적음
    let auto = null; for (let i = 0; i < 40 && !auto; i += 1) { await sleep(500); auto = Number((await M.Task.findByPk(idle.id)).estimated_hours) || null; }
    await sleep(4000);
    ok(auto > 0, `비워 둔 업무는 채워짐 (${auto}h)`);
    ok(Number((await M.Task.findByPk(mine.id)).estimated_hours) === 7.5, `사람이 적은 7.5h 그대로 (${(await M.Task.findByPk(mine.id)).estimated_hours})`);
    ok((await M.TaskEstimation.count({ where: { task_id: mine.id, source: 'ai' } })) === 0, '덮지 않은 업무에는 AI 예측 이력도 안 남음');
  });
  console.log(fail ? `\n실패 ${fail}` : '\n전부 통과'); await sequelize.close().catch(() => {}); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
