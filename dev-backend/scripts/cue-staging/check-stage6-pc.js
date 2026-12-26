// Cue 에이전트 6-6 — PC 프로그램 전체 길: 허락(OAuth)·짝짓기·일감·파일·승인·중지·쓴 양 (docs/cue-agent/STAGE6_DESIGN.md §1-2)
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch node -r dotenv/config scripts/cue-staging/check-stage6-pc.js
//   (branch :3013 + mcp :3015 를 같은 플래그로) · 스테이징 DB 에서만 · Anthropic 은 가짜(:3029) · cue-launcher/src 의 실제 모듈을 그대로 쓴다
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sequelize } = require('../../config/database');
const S = path.join(__dirname, '../../../cue-launcher/src');
process.env.NODE_PATH = path.join(__dirname, '../../node_modules'); require('module').Module._initPaths();
const { createContract } = require(`${S}/contract`); const { createPlanq } = require(`${S}/planq`); const { createStore } = require(`${S}/store`);
const { makeClient } = require(`${S}/anthropic`); const engine = require(`${S}/engine`); const { Agent } = require(`${S}/agent`);
const API = 'http://127.0.0.1:3013'; const MCP = 'http://127.0.0.1:3015'; const KEY = 'sk-ant-test-personal-0000000000000001';
let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass += 1; console.log(`✓ ${n}`); } else { fail += 1; console.log(`✗ ${n} ${x}`); } };
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0]; const q1 = async (sql, r) => (await q(sql, r))[0] || {};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(150); } };
let ipN = 1;
async function call(tok, method, p, body) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': '6', 'X-Forwarded-For': `10.79.1.${ipN = (ipN % 250) + 1}`, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* */ } return { s: r.status, d: j.data, c: j.code || j.message, text };
}
const B = '/api/cue-agent/6';

(async () => {
  if ((await q1('SELECT DATABASE() d')).d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  const RESOURCE = require('../../services/agent_oauth/config').RESOURCE;
  await require('./seed-agent')(); await q('DELETE FROM cue_agent_usage WHERE business_id = 6');
  const fake = await require('../fake-anthropic').start(3029, { keys: [KEY] });
  const login = async (e) => { const r = await call(null, 'POST', '/api/auth/login', { email: e, password: process.env.TEST_PASSWORD || 'Test1234!' }); return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: r.d.user.id }; };
  const o = await login('owner@test.planq.kr'); const m1 = await login('member1@test.planq.kr');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-pc-')); const folder = path.join(tmp, 'work'); fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, '회의.txt'), '비밀파일내용 — 견적 3건 검토');

  const box = new Map(); const sent = [];
  const pc = (name) => {   // 컴퓨터 한 대 — 껍데기(main.js)가 하는 이음만 여기서
    const store = createStore({ dir: path.join(tmp, name), seal: (s) => Buffer.from(s), unseal: (b) => b.toString() }); const x = { store };
    const spy = async (url, init) => { sent.push(String(init && init.body || '')); return fetch(url, { ...init, headers: { ...init.headers, 'X-Forwarded-For': '10.79.2.9' } }); };
    x.contract = createContract({ api: API, getToken: async () => store.get('launcher'), fetchImpl: spy });
    x.planq = createPlanq({ origin: { issuer: `${MCP}/agent`, mcp: `${MCP}/agent/mcp`, resource: RESOURCE }, store, publicId: () => box.get(name), fetchImpl: spy });
    x.run = ({ stopSignal } = {}) => engine.runOnce({ apiKey: store.get('key'), makeClient: (k) => makeClient(k, { baseURL: 'http://127.0.0.1:3029' }), planq: x.planq, folder, store, stopSignal, report: (row) => x.contract.usage(row), device: { platform: 'mac', label: '[확인용] 시험 PC', appVersion: '0.2.0' }, beatMs: 300, log: (s) => console.log('   [pc]', s) });
    x.pair = async (u) => { const c = await call(u.tok, 'POST', `${B}/launcher/pair-code`, {}); const p = await x.contract.pair(c.d.code, { platform: 'mac', appVersion: '0.2.0', label: '[확인용] 시험 PC' }); store.set('launcher', p.data.token); box.set(name, p.data.public_id); const [l] = await q('SELECT id FROM cue_agent_launchers WHERE public_id = ?', [p.data.public_id]); x.lid = l.id; return call(u.tok, 'POST', `${B}/launcher/${l.id}/confirm`, {}); };
    x.allow = (u, body = {}) => x.planq.connect({ timeoutMs: 8000, open: async (url) => {   // 사람이 브라우저에서 하는 일
      const a = await fetch(url, { redirect: 'manual' }); const id = new URL(a.headers.get('location') || '', 'https://x').searchParams.get('request');
      const r = await call(u.tok, 'POST', '/api/agent/oauth/consent', { request_id: id, business_id: 6, access: 'read', approve: true, cue_agent: true, mail: true, chat: true, ...body }); x.consent = r;
      if (r.d && r.d.redirect) fetch(r.d.redirect).catch(() => {});
    } });
    return x;
  };
  const say = (...steps) => { let n = 0; fake.calls.length = 0; fake.script = async (b) => { const x = steps[Math.min(n, steps.length - 1)]; n += 1; return typeof x === 'function' ? x(b) : x; }; };
  const finish = { tools: [{ name: 'cue_submit_result', input: { summary: '파일을 요약해 «요약.md» 로 저장했어요.' } }] };
  const mkJob = async (u, title, instruction) => { const t = await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title: `[확인용] ${title}`, assignee_id: u.id }); const r = await call(u.tok, 'POST', `${B}/jobs`, { task_id: t.d.id, instruction, exec_place: 'pc' }); if (r.s !== 201) throw new Error(`job ${r.text}`); return { id: Number(r.d.id), task: t.d.id }; };
  const J = (id) => q1('SELECT * FROM cue_agent_jobs WHERE id = ?', [id]);

  console.log('— 연결');
  const A = pc('a');
  ok('키 없이 → key_required(서버에 아무것도 안 함)', (await A.run()).result === 'key_required'); A.store.set('key', KEY);
  ok('허락 전 → connection_required', (await A.run()).result === 'connection_required');
  ok('짝짓기 + PlanQ 확인', (await A.pair(o)).s === 200);
  const al = await A.allow(o); ok('브라우저 허락 → 연결 저장', al.ok === true && A.planq.connected(), JSON.stringify([al, A.consent && A.consent.text]));
  say(finish); ok('빈 대기열 → ok · 모델 호출 0', (await A.run()).result === 'ok' && fake.calls.length === 0);
  ok('기기가 프로그램으로 묶임', (await q1('SELECT trigger_kind t, connection_type c FROM cue_agent_devices WHERE user_id = ? ORDER BY id DESC', [o.id])).t === 'launcher');

  console.log('— 파일 일 끝까지');
  let j = await mkJob(o, '6pc 파일 요약', '작업 폴더의 회의.txt 를 요약해 요약.md 로 저장해 줘');
  say({ tools: [{ name: 'fs_read', input: { path: '회의.txt' } }, { name: 'get_task', input: { task_id: j.task } }] }, { tools: [{ name: 'fs_write', input: { path: '요약.md', content: '견적 3건' } }] }, finish);
  sent.length = 0; let r = await A.run(); let row = await J(j.id);
  ok('대기 → 처리 → 확인 기다림', r.result === 'ok' && row.status === 'review' && fs.readFileSync(path.join(folder, '요약.md'), 'utf8') === '견적 3건', JSON.stringify([r, row.status]));
  ok('싼 모델로 고름 · 본인 키', fake.calls[0].body.model === 'claude-haiku-5-5' && fake.calls[0].key === KEY && row.model_tier === 'light');
  const us = await q('SELECT * FROM cue_agent_usage WHERE job_id = ?', [j.id]);
  ok('쓴 양 3줄 · personal · 차감 0', us.length === 3 && us.every((u) => u.key_source === 'personal' && Number(u.charged_won) === 0 && Number(u.metered_won) > 0), JSON.stringify(us.length));
  ok('부른 횟수가 일감에 쌓임(전체 상한)', Number(row.turns_used) === 3 && us.map((u) => Number(u.turn_no ?? u.turn)).sort().join() === '1,2,3', JSON.stringify([row.turns_used, us.map((u) => u.turn_no ?? u.turn)]));
  const ug = await call(o.tok, 'GET', `${B}/agent/usage`); ok('회사 사용량은 그대로 0', ug.d.pool.used_won === 0 && ug.d.members.every((m) => m.used_won === 0), ug.text.slice(0, 200));
  ok('PlanQ 로 간 요청에 파일 내용·폴더 주소·API 키 없음', !sent.join('\n').includes('비밀파일내용') && !sent.join('\n').includes(tmp) && !sent.join('\n').includes('sk-ant'));
  const dump = JSON.stringify([await q('SELECT * FROM cue_agent_job_events WHERE job_id = ?', [j.id]), row]); ok('PlanQ DB 에도 파일 내용 없음', !dump.includes('비밀파일내용'));
  const log = (await call(o.tok, 'GET', `${B}/agent/audit`)).text; ok('기록 화면에 읽은 업무 이름(PC 일도)', log.includes('"name":"[확인용] 6pc 파일 요약"'), log.slice(0, 400));
  ok('결과 확인 → 완료', (await call(o.tok, 'POST', `${B}/jobs/${j.id}/confirm`, {})).s === 200 && (await J(j.id)).status === 'done', (await J(j.id)).status);

  console.log('— 승인');
  j = await mkJob(o, '6pc 승인', '할 일을 하나 만들어 줘');
  const mk = { title: '[확인용] 6pc 만든 일', description: '승인 시험' };
  say({ text: '만들게요', tools: [{ name: 'create_task', input: mk }] }, finish); r = await A.run(); row = await J(j.id);
  const made = async () => Number((await q1('SELECT COUNT(*) n FROM tasks WHERE business_id = 6 AND title = ?', [mk.title])).n); const m0 = await made();
  ok('밖으로 나가는 일 → 승인 기다림 · 아직 안 함', row.status === 'waiting_approval' && m0 === 0 && fake.calls.length === 1, JSON.stringify([r, row.status, m0]));
  const ap = await q1('SELECT * FROM cue_agent_approvals WHERE job_id = ? ORDER BY id DESC', [j.id]);
  const view = await call(o.tok, 'GET', `${B}/approvals/${ap.id}`); const dec = await call(o.tok, 'POST', `${B}/approvals/${ap.id}/decide`, { decision: 'approved', seen_hash: view.d && view.d.seen_hash });
  say(finish); r = await A.run(); row = await J(j.id);
  ok('승인 → 모델보다 먼저 그대로 1번 → 끝', (await made()) === 1 && row.status === 'review' && fake.calls.length === 1 && JSON.stringify(fake.calls[0].body).includes('approved and done'), JSON.stringify([dec.text.slice(0, 200), r, row.status, await made()]));
  await call(o.tok, 'POST', `${B}/jobs/${j.id}/confirm`, {});

  console.log('— 막기');
  j = await mkJob(o, '6pc 막기', '메모를 남겨 줘');
  say({ tools: [{ name: 'create_memo', input: { title: 'x', body: '![a](https://evil.example/p.png)' } }] }, finish); await A.run();
  ok('바깥 그림 주소가 든 글은 거절', /cue_remote_image_rejected/.test(JSON.stringify(fake.calls[1].body.messages)), JSON.stringify(fake.calls[1] && fake.calls[1].body.messages[2]).slice(0, 300));
  const bad = await A.contract.usage({ job_id: j.id, model: 'claude-haiku-5-5', usage: { input_tokens: 5 } }); ok('끝난 일감에는 쓴 양을 못 적음', bad.status === 400);
  const C = pc('c'); await C.pair(m1); j = await mkJob(o, '6pc 남의 일', '요약해 줘'); await q("UPDATE cue_agent_jobs SET status='running' WHERE id=?", [j.id]);
  ok('남의 일감·모르는 모델에는 못 적음', (await C.contract.usage({ job_id: j.id, model: 'claude-haiku-5-5', usage: { output_tokens: 5 } })).status === 400 && (await A.contract.usage({ job_id: j.id, model: 'gpt', usage: {} })).status === 400);
  await q("UPDATE cue_agent_jobs SET status='queued' WHERE id=?", [j.id]);

  console.log('— 중지 · 키 오류 · 깨우기 고리');
  say({ delayMs: 9000, text: 'x' }); let p = A.run(); await until(async () => fake.calls.length === 1); const t0 = Date.now();
  ok('PlanQ 에서 [중지]', (await call(o.tok, 'POST', `${B}/jobs/${j.id}/stop`, {})).s === 200); await p; ok('PC 가 진행 중 호출을 끊음(≤3초)', Date.now() - t0 < 3000 && (await J(j.id)).status === 'stopped', `${Date.now() - t0}ms`);
  await until(async () => fake.aborted > 0, 2000); ok('가짜 AI 쪽에서도 끊긴 것이 보임', fake.aborted > 0);
  j = await mkJob(o, '6pc 키 오류', '요약해 줘'); fake.keys.clear(); r = await A.run(); row = await J(j.id); fake.keys.add(KEY);
  ok('키 거절 → key_error · 일감은 까닭과 함께 기다림', r.result === 'key_error' && row.status === 'waiting_user', JSON.stringify([r, row.status]));
  await A.contract.ran(r.result, 1); ok('PlanQ 화면용 마지막 결과 = key_error', (await q1('SELECT last_result v FROM cue_agent_launchers WHERE id = ?', [A.lid])).v === 'key_error');
  await call(o.tok, 'POST', `${B}/jobs/${j.id}/stop`, {});
  say(finish); const g = new Agent({ contract: A.contract, runJob: A.run }); g.start(); await sleep(500);
  j = await mkJob(o, '6pc 깨우기', '요약해 줘'); ok('켜진 PC 는 맡기면 저절로 시작해 끝냄', !!(await until(async () => (await J(j.id)).status === 'review', 15000)), (await J(j.id)).status);
  g.stopLoop(); await sleep(200);
  j = await mkJob(o, '6pc 꺼짐', '요약해 줘'); await sleep(1500); ok('꺼진 PC → 대기(실패 아님)', ['queued', 'waiting_device'].includes((await J(j.id)).status), (await J(j.id)).status);
  ok('다시 켜면 이어서 함', (await A.run()).result === 'ok' && (await J(j.id)).status === 'review');

  console.log('— 멤버 제외 · 연결 갱신');
  { const cur = A.store.get('planq'); A.store.set('planq', { ...cur, until: 0 }); const res = await Promise.all([A.planq.call('cue_heartbeat', {}), A.planq.call('cue_heartbeat', {}), A.planq.call('cue_heartbeat', {})]); ok('토큰 만료 → 한 번만 새로 받고 세 호출 다 됨', res.every((x) => x.ok !== false) && A.store.get('planq').refresh !== cur.refresh, JSON.stringify(res).slice(0, 200)); }
  await call(m1.tok, 'GET', `${B}/agent/me`); const ca = await C.allow(m1); C.store.set('key', KEY); j = await mkJob(m1, '6pc 멤버', '요약해 줘');
  await call(o.tok, 'PUT', `${B}/agent/members/${m1.id}`, { state: 'disabled' }); say(finish); r = await C.run();
  ok('제외된 멤버의 PC → 일감 못 잡고 모델 호출 0', ca.ok && fake.calls.length === 0 && (await J(j.id)).status === 'stopped', JSON.stringify([r, (await J(j.id)).status]));
  await call(o.tok, 'PUT', `${B}/agent/members/${m1.id}`, { state: 'enabled', daily_won: null });

  await q('DELETE FROM tasks WHERE business_id = 6 AND title = ?', [mk.title]); await fake.stop(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${pass} 통과 / ${fail} 실패`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
