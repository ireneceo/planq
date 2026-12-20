// Cue 에이전트 4단계 — 실제 브라우저 화면 시험(스테이징 빌드 :3017 → :3013) · 같은 실행 순서는 check-stage4-api.js 머리말
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6 node -r dotenv/config scripts/cue-staging/check-stage4-api.js
//   (restore 직후 · branch :3013 + mcp :3015 를 같은 플래그로) · 스테이징 DB 에서만 · 만든 것은 [확인용] · 외부 발송·AI 호출 없음
'use strict';
const crypto = require('crypto');
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
const MCP = 'http://127.0.0.1:3015';
const WEB = 'http://localhost:3017';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${extra}`); } };
const q1 = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0][0] || {};
const qx = (sql, rep) => sequelize.query(sql, { replacements: rep });

async function call(tok, method, path, body, ws = 6) {
  const headers = { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws) };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let j; try { j = await r.json(); } catch (_) { j = {}; }
  return { s: r.status, j };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.j.data.access_token || r.j.data.accessToken || r.j.data.token, id: r.j.data.user.id, email };
}
let rpcId = 0;
async function mcp(token, method, params) {
  const r = await fetch(MCP + '/agent/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: (rpcId += 1), method, params }),
  });
  const txt = await r.text();
  const line = txt.startsWith('{') ? txt : (txt.split('\n').find((l) => l.startsWith('data:')) || '').slice(5);
  let j = {}; try { j = JSON.parse(line); } catch (_) { /* 본문 없음 */ }
  return { s: r.status, j };
}
async function tool(token, name, args) {
  const r = await mcp(token, 'tools/call', { name, arguments: args || {} });
  const c = r.j.result?.structuredContent || (() => { try { return JSON.parse(r.j.result?.content?.[0]?.text || '{}'); } catch { return {}; } })();
  return { s: r.s, c, raw: r.j };
}
const code = (x) => x.c?.error?.code + ':' + x.c?.error?.message;
const data = (x) => x.c?.data ?? x.c;
const st = (x, i = 0) => data(x)?.results?.[i]?.status;

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  const flag = require('../../services/cueAgentFlag');
  if (flag.fingerprint() !== 'on:6') throw new Error(`이 프로세스 플래그 ${flag.fingerprint()} — env.branch 로 돌릴 것`);
  const cfg = require('../../services/agent_oauth/config');
  const CONTROL = process.env.CUE_CHECK_CONTROL || '';

  const o = await login('owner@test.planq.kr');
  const m1 = await login('member1@test.planq.kr');
  const m2 = await login('member2@test.planq.kr');
  const J = '/api/cue-agent/6/jobs';

  async function newRequest(redirect) {
    const reg = await fetch(MCP + '/agent/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: '[확인용] Cue stage4', redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
    const clientId = (await reg.json()).client_id;
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const qs = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 's', resource: cfg.RESOURCE });
    const a = await fetch(`${MCP}/agent/authorize?${qs}`, { redirect: 'manual' });
    return { clientId, verifier, redirect, requestId: new URL(a.headers.get('location') || '', 'https://x').searchParams.get('request') };
  }
  async function connect(u, port, extra = {}) {
    const rq = await newRequest(`http://127.0.0.1:${port}/callback`);
    const r = await call(u.tok, 'POST', '/api/agent/oauth/consent', { request_id: rq.requestId, business_id: 6, access: 'read', approve: true, cue_agent: true, ...extra });
    if (r.s !== 200) throw new Error('consent ' + JSON.stringify(r.j));
    const codeV = new URL(r.j.data.redirect).searchParams.get('code');
    const t = await fetch(MCP + '/agent/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: codeV, code_verifier: rq.verifier, client_id: rq.clientId, redirect_uri: rq.redirect, resource: cfg.RESOURCE }) });
    const tj = await t.json();
    if (!tj.access_token) throw new Error('token ' + JSON.stringify(tj));
    const g = await q1('SELECT id, scopes FROM agent_grants WHERE user_id=? AND client_id=? ORDER BY id DESC LIMIT 1', [u.id, rq.clientId]);
    return { tok: tj.access_token, grantId: g.id, scopes: g.scopes };
  }
  const mkTask = async (u, title, extra = {}) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: u.id, ...extra })).j?.data?.id;
  const B = '/api/cue-agent/6';
  const cO = await connect(o, 47411, { mail: true });
  await tool(cO.tok, 'cue_register_device', { label: '[확인용] stage4 ui', platform: 'linux' });
  // 물음 대기 · 못 함 · 결과 검토 — 일감 셋
  const mk = async (title) => { const t = await mkTask(o, title); const j = (await call(o.tok, 'POST', `${B}/jobs`, { task_id: t, instruction_template: 'do_task' })).j.data.id; const c = data(await tool(cO.tok, 'cue_claim_job', { job_id: j })); return { t, j, c }; };
  const Q = await mk('[확인용] s4ui 물음');
  await tool(cO.tok, 'cue_ask_user', { job_id: Q.j, claim_token: Q.c.claim_token, question: '[확인용] 어느 파일로 할까요?' });
  const D = await mk('[확인용] s4ui 못 함');
  await tool(cO.tok, 'cue_decline_job', { job_id: D.j, claim_token: D.c.claim_token, reason: '[확인용] 권한 없음', alternatives: ['[확인용] 대안 A'] });
  const R = await mk('[확인용] s4ui 결과');
  await tool(cO.tok, 'cue_submit_result', { job_id: R.j, claim_token: R.c.claim_token, summary: '[확인용] 결과 요약 한 줄' });
  ok('준비 — 물음·못 함·검토 일감', (await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [Q.j])).status === 'waiting_user'
    && (await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [D.j])).status === 'declined' && (await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [R.j])).status === 'review');

  process.env.E2E_BASE = WEB;
  const lib = require('../../../scripts/e2e/lib/browser');
  const { browser, page } = await lib.launch();
  const errs = []; const cueReq = []; const locales = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 160)));
  page.on('request', (rq) => { const u = rq.url(); if (u.includes('/api/cue-agent/')) cueReq.push(u); if (u.includes('/cueagent.json')) locales.push(u); });
  await lib.login(page, { email: 'owner@test.planq.kr', password: PASSWORD });
  const shown = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return 'none';
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return `size ${r.width}x${r.height}`;
    const x = Math.min(window.innerWidth - 2, Math.max(1, r.left + Math.min(r.width / 2, 40))); const y = Math.min(window.innerHeight - 2, Math.max(1, r.top + Math.min(r.height / 2, 12)));
    const hit = document.elementFromPoint(x, y); return hit && (el === hit || el.contains(hit)) ? 'ok' : `covered by ${hit && (hit.getAttribute('data-testid') || hit.tagName)}`;
  }, sel);
  const waitSel = (sel, ms = 15000) => page.waitForSelector(sel, { timeout: ms }).then(() => true).catch(() => false);
  for (const w of [390, 768, 1440]) {
    await page.setViewport({ width: w, height: w === 390 ? 844 : 900, isMobile: w === 390, hasTouch: w === 390 });
    await page.goto(`${WEB}/talk?cue=1`, { waitUntil: 'domcontentloaded' });
    ok(`${w} Cue 방 열림`, await waitSel('[data-testid="cue-room"]'));
    await waitSel(`[data-testid="cue-question-${Q.j}"]`);
    for (const [n, s] of [['물음 카드', `cue-question-${Q.j}`], ['못 함 카드', `cue-declined-${D.j}`], ['결과 카드', `cue-result-${R.j}`], ['입력칸', 'cue-room-input']]) {
      await page.evaluate((x) => document.querySelector(`[data-testid="${x}"]`)?.scrollIntoView({ block: 'center' }), s);
      const v = await shown(`[data-testid="${s}"]`);
      ok(`${w} ${n} 보임`, v === 'ok', v);
    }
    await page.goto(`${WEB}/tasks?task=${R.t}`, { waitUntil: 'domcontentloaded' });
    ok(`${w} 업무 상세 Cue 칸`, await waitSel('[data-testid="task-detail-cue"]'));
    // 폰은 상세가 목록을 덮는다 — 목록은 따로 연다
    await page.goto(`${WEB}/tasks?tab=all`, { waitUntil: 'domcontentloaded' });
    // 목록은 앞 80줄만 그린다 — 사람처럼 검색칸에 «s4ui» 를 쳐서 시험 업무만 남긴다
    await waitSel('input[placeholder="업무 검색..."]', 10000);
    const sbox = await page.$$('input[placeholder="업무 검색..."]');
    for (const b of sbox) { if (await b.boundingBox()) { await b.click(); await b.type('s4ui'); break; } }
    await waitSel('[data-testid="task-row-cue-chip"],[data-testid="task-row-cue-line"]', 10000);
    const chip = await page.$$eval('[data-testid="task-row-cue-chip"],[data-testid="task-row-cue-line"]', (a) => a.length).catch(() => 0);
    ok(`${w} 업무 목록 Cue 표시(${chip})`, chip >= 1);
  }
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${WEB}/talk?cue=1`, { waitUntil: 'domcontentloaded' });
  ok('1440 사이드바 Cue 줄', await waitSel('[data-testid="cue-sidebar-row"]'));
  ok('1440 Q talk 목록 Cue 방', await waitSel('[data-testid="qtalk-cue-room"]'));
  // 화면에서 답하기 → 일감이 다시 대기로(서버 상태로 판정)
  await waitSel(`[data-testid="cue-question-${Q.j}"] textarea`);
  await page.type(`[data-testid="cue-question-${Q.j}"] textarea`, '[확인용] 두 번째 파일');
  await page.evaluate((id) => { const b = [...document.querySelectorAll(`[data-testid="cue-question-${id}"] button`)].pop(); b && b.click(); }, Q.j);
  let st2 = ''; for (let i = 0; i < 20 && st2 !== 'queued'; i++) { await new Promise((r) => setTimeout(r, 500)); st2 = (await q1('SELECT status FROM cue_agent_jobs WHERE id=?', [Q.j])).status; }
  ok('화면 답하기 → 일감 queued', st2 === 'queued', st2);
  // 실시간 — 방을 연 채로 PC 쪽이 승인을 요청하면 새로고침 없이 카드가 뜬다 → 화면에서 승인(확인창) → 서버에 approved
  const A = await mk('[확인용] s4ui 승인');
  await new Promise((r) => setTimeout(r, 800));
  const ap = data(await tool(cO.tok, 'cue_request_approval', { job_id: A.j, claim_token: A.c.claim_token, tool: 'append_to_task', arguments: { task_id: A.t, body: '[확인용] 덧붙임' } }))?.approval_id;
  const live = await waitSel(`[data-testid="cue-approval-${ap}"]`, 8000);
  ok('실시간 — 새로고침 없이 승인 카드', !!ap && live, String(ap));
  await page.evaluate((x) => document.querySelector(`[data-testid="cue-approval-${x}"]`)?.scrollIntoView({ block: 'center' }), ap);
  const apv = await shown(`[data-testid="cue-approval-${ap}"]`);
  ok('승인 카드 보임 · 대상 업무 이름', apv === 'ok' && (await page.$eval(`[data-testid="cue-approval-${ap}"]`, (el) => el.innerText)).includes('s4ui 승인'), apv);
  await waitSel(`[data-testid="cue-approve-${ap}"]:not([disabled])`, 8000);
  await page.click(`[data-testid="cue-approve-${ap}"]`);
  const dlg = await waitSel('[aria-modal="true"]', 5000);
  await page.evaluate(() => { const m = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const b = m && [...m.querySelectorAll('button')].pop(); b && b.click(); });
  let dec = null; for (let i = 0; i < 20 && !dec; i++) { await new Promise((r) => setTimeout(r, 500)); dec = (await q1('SELECT decision FROM cue_agent_approvals WHERE id=?', [ap])).decision; }
  ok('확인창 → 승인 approved', dlg && dec === 'approved', String(dec));
  // 투명성 패널 «동의» — 연결 동의 날짜가 보인다(«동의 기록 없음» 이 아니다 · Fable 차단 2)
  await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
  const pc = await waitSel('[data-testid="cue-panel-consent"]', 10000);
  const ptxt = pc ? await page.$eval('[data-testid="cue-panel"]', (el) => el.innerText).catch(() => '') : '';
  ok('패널 동의 = 연결 동의 날짜', pc && !ptxt.includes('동의 기록이 없습니다'), ptxt.slice(-120));
  await page.goto(`${WEB}/talk?cue=1`, { waitUntil: 'domcontentloaded' });
  await new Promise((r) => setTimeout(r, 1500));
  // 후보 [Cue에게 맡기기] — 확인창 먼저 · 취소면 업무 0 · 확인하면 업무 +1 · 일감(candidate) 1 (Fable 차단 1)
  const nTask = async () => Number((await q1('SELECT COUNT(*) n FROM tasks WHERE business_id=6')).n);
  await page.goto(`${WEB}/inbox?seg=candidates`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="candidate-cue-delegate"]', 15000);
  // 화면에 보이는 첫 후보 카드로 잰다 — id 는 바(data-candidate-id)에서, 제목은 DB 에서
  const cand = Number(await page.$eval('[data-testid="candidate-cue-bar"]', (b) => b.getAttribute('data-candidate-id')));
  const candTitle = (await q1('SELECT title FROM task_candidates WHERE id=?', [cand]))?.title || '';
  const clickMine = () => page.evaluate((id) => {
    const btn = document.querySelector(`[data-testid="candidate-cue-bar"][data-candidate-id="${id}"] [data-testid="candidate-cue-delegate"]`);
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); return true; } return false;
  }, cand);
  // 이 화면에 먼저 뜨는 다른 창(오늘 시작하기 등)은 닫고 잰다 — 남아 있으면 확인창 판정이 그 창을 집는다
  for (let i = 0; i < 3 && await page.$('[aria-modal="true"]'); i++) { await page.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 400)); }
  const pre = await page.$$eval('[aria-modal="true"]', (a) => a.map((m) => m.innerText.slice(0, 30)));
  ok('다른 창 없이 시작', pre.length === 0, JSON.stringify(pre));
  const t0 = await nTask();
  const found = await clickMine();
  const dlg1 = await waitSel('[aria-modal="true"]', 5000);
  const dlgText = dlg1 ? await page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].pop().innerText) : '';
  ok('후보 맡기기 → 확인창(후보 제목·담당 나)', found && dlg1 && dlgText.includes(candTitle.slice(0, 20)) && dlgText.includes('담당자를 나로'), `${found} ${dlgText.slice(0, 120)}`);
  await page.evaluate(() => { const m = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const b = m && [...m.querySelectorAll('button')].find((x) => /취소/.test(x.innerText)); b && b.click(); });
  await new Promise((r) => setTimeout(r, 1500));
  ok('취소 → 업무 수 그대로', (await nTask()) === t0, `${t0} ${await nTask()}`);
  await clickMine();
  await waitSel('[aria-modal="true"]', 5000);
  await page.evaluate(() => { const m = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const b = m && [...m.querySelectorAll('button')].pop(); b && b.click(); });
  let jc = 0; for (let i = 0; i < 20 && !jc; i++) { await new Promise((r) => setTimeout(r, 500)); jc = Number((await q1('SELECT COUNT(*) n FROM cue_agent_jobs WHERE candidate_id=?', [cand])).n); }
  ok('확인 → 업무 +1 · 후보 일감 1', (await nTask()) === t0 + 1 && jc === 1, `${t0} ${await nTask()} jobs=${jc}`);
  ok('화면 오류 0', errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  ok('켜진 직원 — Cue 요청 있음(대조군)', cueReq.length > 0, String(cueReq.length));
  // 영어 한 번
  const lang0 = (await q1('SELECT language FROM users WHERE id=?', [o.id])).language;
  await qx("UPDATE users SET language='en' WHERE id=?", [o.id]);
  await page.evaluate(() => localStorage.setItem('i18nextLng', 'en'));
  await page.goto(`${WEB}/talk?cue=1`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="cue-room"]');
  await new Promise((r) => setTimeout(r, 1500));
  ok('영어 번역 실림', locales.some((u) => u.includes('/en/cueagent.json')), JSON.stringify(locales.slice(-2)));
  const koLeft = await page.$eval('[data-testid="cue-room-input"]', (el) => el.getAttribute('placeholder') || '').catch(() => '?');
  ok('영어 입력칸 문구', !/[가-힣]/.test(koLeft) && koLeft.length > 0, koLeft);
  await page.evaluate(() => localStorage.setItem('i18nextLng', 'ko'));
  await qx('UPDATE users SET language=? WHERE id=?', [lang0, o.id]);
  await browser.close();

  // 고객 — Cue 요청·번역·화면 0
  const b2 = await lib.launch();
  const req2 = [];
  b2.page.on('request', (rq) => { const u = rq.url(); if (u.includes('/api/cue-agent/') || u.includes('cueagent.json')) req2.push(u); });
  await lib.login(b2.page, { email: 'client@test.planq.kr', password: PASSWORD });
  for (const p of ['/talk?cue=1', '/tasks', '/dashboard']) { await b2.page.goto(`${WEB}${p}`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}); }
  const anyCue = await b2.page.$$eval('[data-testid^="cue-"],[data-testid*="-cue-"]', (a) => a.length);
  ok('고객 — Cue 요청·번역 0', req2.length === 0, JSON.stringify(req2.slice(0, 3)));
  ok('고객 — Cue 화면 0', anyCue === 0, String(anyCue));
  await b2.browser.close();

  // 꺼진 워크스페이스(ws7)에 있는 직원 — Cue 요청·번역·화면 0 (서버는 켜져 있음)
  const ws0 = (await q1('SELECT active_business_id a FROM users WHERE id=?', [o.id])).a;
  await qx('UPDATE users SET active_business_id=7 WHERE id=?', [o.id]);
  const b3 = await lib.launch();
  const req3 = [];
  b3.page.on('request', (rq) => { const u = rq.url(); if (u.includes('/api/cue-agent/') || u.includes('cueagent.json')) req3.push(u); });
  await lib.login(b3.page, { email: 'owner@test.planq.kr', password: PASSWORD });
  await b3.page.setViewport({ width: 1440, height: 900 });
  for (const p of ['/talk?cue=1', '/tasks', '/dashboard']) { await b3.page.goto(`${WEB}${p}`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}); }
  const anyCue3 = await b3.page.$$eval('[data-testid^="cue-"],[data-testid*="-cue-"]', (a) => a.length);
  ok('꺼진 ws7 직원 — Cue 요청·번역 0', req3.length === 0, JSON.stringify(req3.slice(0, 3)));
  ok('꺼진 ws7 직원 — Cue 화면 0', anyCue3 === 0, String(anyCue3));
  await b3.browser.close();
  await qx('UPDATE users SET active_business_id=? WHERE id=?', [ws0, o.id]);

  console.log(`\n${pass} 통과 · ${fail} 실패`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch (_) { /* */ } process.exit(2); });
