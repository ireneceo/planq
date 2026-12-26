// Cue 에이전트 4단계 — 화면이 쓰는 서버 길 시험 (docs/cue-agent/STAGE4_DESIGN.md §7)
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6 node -r dotenv/config scripts/cue-staging/check-stage4-api.js
//   (restore 직후 · branch :3013 + mcp :3015 를 같은 플래그로) · 스테이징 DB 에서만 · 만든 것은 [확인용] · 외부 발송·AI 호출 없음
'use strict';
const crypto = require('crypto');
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
const MCP = 'http://127.0.0.1:3015';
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

  await require('./seed-agent')();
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
  const item = (kind, mid, title, extra = {}) => ({ title, source: { kind, message_id: mid }, ...extra });
  const cl = await login('client@test.planq.kr');
  const B = '/api/cue-agent/6';
  const mkTask = async (u, title, extra = {}) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: u.id, ...extra })).j?.data?.id;
  const todo = async (u) => (await call(u.tok, 'GET', '/api/dashboard/todo?business_id=6')).j.data || {};

  // ── /me 키 (B1) ──
  let r = await call(o.tok, 'GET', '/api/auth/me');
  ok('/me owner@6 → cue_agent:true', r.j.data?.cue_agent === true, JSON.stringify(r.j.data?.cue_agent));
  r = await call(cl.tok, 'GET', '/api/auth/me');
  ok('/me 고객 → 키 없음', r.s === 200 && !('cue_agent' in (r.j.data || {})), String(r.j.data?.cue_agent));
  r = await call(o.tok, 'GET', '/api/auth/me?view_ws=7', null, 7);
  ok('/me 꺼진 ws7 보기 → 키 없음', r.s === 200 && !('cue_agent' in (r.j.data || {})), `${r.s} ${r.j.data?.cue_agent}`);

  // ── 연결·기기 ──
  const cO = await connect(o, 47401, { mail: true });
  const cM2 = await connect(m2, 47402, { mail: true });
  for (const c of [cO, cM2]) await tool(c.tok, 'cue_register_device', { label: '[확인용] stage4', platform: 'linux' });

  // ── 맡길 수 있나 한 함수 (B10) ──
  const tConf = await mkTask(o, '[확인용] s4 기밀');
  await qx("UPDATE tasks SET security_level='confidential' WHERE id=?", [tConf]);
  r = await call(o.tok, 'POST', `${B}/jobs`, { task_id: tConf, instruction_template: 'do_task' });
  ok('기밀 업무 맡기기 → 409 task_restricted', r.s === 409 && r.j.message === 'task_restricted', `${r.s} ${r.j.message}`);
  const tRev = await mkTask(o, '[확인용] s4 검토 중');
  await qx("UPDATE tasks SET status='reviewing' WHERE id=?", [tRev]);
  r = await call(o.tok, 'POST', `${B}/jobs`, { task_id: tRev, instruction_template: 'do_task' });
  ok('검토 중 업무 → 409 task_restricted', r.s === 409 && r.j.message === 'task_restricted', `${r.s} ${r.j.message}`);
  r = await call(o.tok, 'GET', `${B}/suggest?ids=1`);
  ok('suggest ids=1 → 잘리지 않은 id 목록(개수 = 합계)', Array.isArray(r.j.data?.ids) && r.j.data.ids.length === r.j.data.total.count, JSON.stringify(r.j.data?.total));
  r = await call(o.tok, 'GET', `${B}/suggest`);
  ok('suggest 기본 → ids 없음', r.s === 200 && !('ids' in r.j.data));

  // ── 못 한 일 → 대안 고르기 · 내가 하기 (B3) + 확인 필요 버킷 (B11) ──
  const before = await todo(o);
  const tD = await mkTask(o, '[확인용] s4 못 할 일');
  r = await call(o.tok, 'POST', `${B}/jobs`, { task_id: tD, instruction_template: 'do_task' });
  const jD = r.j.data?.id;
  ok('맡기기 201', r.s === 201 && jD, `${r.s} ${r.j.message}`);
  let c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jD }));
  const nBefore = Number((await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_job'", [o.id])).n);
  r = await tool(cO.tok, 'cue_decline_job', { job_id: jD, claim_token: c.claim_token, reason: '[확인용] 권한이 없음', alternatives: ['[확인용] 대안 A', '[확인용] 대안 B'] });
  ok('못 함(declined)', data(r)?.job?.status === 'declined', code(r));
  const mid = await todo(o);
  const hasItem = (t) => (t.items || []).some((it) => it.id === `task-${tD}-cue_declined`) || (t.hidden_items || []).some?.((it) => it.id === `task-${tD}-cue_declined`);
  ok('확인 필요 +1 · Q task 배지 +1 (같은 공식)', mid.total - before.total === 1 && mid.taskCount - before.taskCount === 1, JSON.stringify([before.total, mid.total, before.taskCount, mid.taskCount]));
  ok('목록에 cue_declined 항목', hasItem(mid), JSON.stringify((mid.items || []).map((x) => x.id)).slice(0, 200));
  r = await call(o.tok, 'GET', `${B}/by-task?task_id=${tD}`);
  const bt = r.j.data?.items?.[0];
  ok('by-task — 상태·이유·대안·업무 제목', bt && bt.status === 'declined' && bt.alternatives.length === 2 && bt.task_title === '[확인용] s4 못 할 일' && bt.last_line?.kind === 'declined', JSON.stringify(bt).slice(0, 220));
  r = await call(m2.tok, 'GET', `${B}/by-task?task_id=${tD}`);
  ok('by-task — 남(member2)에게 0건', r.s === 200 && r.j.data.items.length === 0, JSON.stringify(r.j).slice(0, 120));
  // 같은 업무가 다른 버킷에도 있으면 +0 (한 업무 = 한 버킷) — 요청 확인(ack) 버킷으로 만든다
  await qx('UPDATE tasks SET request_by_user_id=?, request_ack_at=NULL WHERE id=?', [m1.id, tD]).catch(() => {});
  const dup = await todo(o);
  const cnt = (t) => (t.items || []).filter((it) => it.drawer && it.drawer.kind === 'task' && Number(it.drawer.id) === tD).length;
  const ids = (t) => (t.items || []).filter((it) => it.drawer && it.drawer.kind === 'task' && Number(it.drawer.id) === tD).map((it) => it.id);
  ok('한 업무 = 한 버킷(요청 확인 버킷에 있으면 cue 항목 없음 · total 불변)', JSON.stringify(ids(dup)) === JSON.stringify([`task-${tD}-ack`]) && dup.total === mid.total, JSON.stringify([ids(dup), dup.total, mid.total]));
  await qx('UPDATE tasks SET request_by_user_id=NULL WHERE id=?', [tD]).catch(() => {});
  // 알림 — 종 1행 + 메신저 크론이 잡지 않게 찍힘 + 메일 0
  const nRow = await q1("SELECT id, event_kind, title, link, messenger_escalated_at FROM notifications WHERE user_id=? AND entity_type='cue_agent_job' AND entity_id=? ORDER BY id DESC LIMIT 1", [o.id, jD]);
  ok('못 함 알림 1행(task 종류 · Cue 방 링크 · 메신저 찍힘)', Number((await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_job'", [o.id])).n) === nBefore + 1
    && nRow.event_kind === 'task' && nRow.link === `/talk?cue=1&job=${jD}` && !!nRow.messenger_escalated_at, JSON.stringify(nRow));
  ok('알림 제목에 AI 글 없음', !String(nRow.title).includes('권한이 없음'), nRow.title);
  const mails = Number((await q1("SELECT COUNT(*) n FROM email_logs WHERE created_at > NOW() - INTERVAL 5 MINUTE AND (subject LIKE '%Cue%' OR template LIKE '%cue%')")).n);
  ok('메일 0통', mails === 0, String(mails));
  // 대안 고르기
  r = await call(o.tok, 'POST', `${B}/jobs/${jD}/retry`, { alternative_index: 5 });
  ok('없는 대안 번호 → 400', r.s === 400 && r.j.message === 'alternative_invalid', `${r.s} ${r.j.message}`);
  for (const bad of ['', 'a', '1.0', -1, 0.5]) {
    r = await call(o.tok, 'POST', `${B}/jobs/${jD}/retry`, { alternative_index: bad });
    ok(`대안 번호 ${JSON.stringify(bad)} → 400`, r.s === 400 && r.j.message === 'alternative_invalid', `${r.s} ${r.j.message}`);
  }
  r = await call(o.tok, 'POST', `${B}/jobs/${jD}/stop`);
  ok('못 한 일에 /stop → 409(활성만)', r.s === 409, `${r.s} ${r.j.message}`);
  r = await call(o.tok, 'POST', `${B}/jobs/${jD}/retry`, { alternative_index: 1, text: '[확인용] 화면이 지어낸 지시' });
  ok('대안 고르기 → queued', r.s === 200 && r.j.data.status === 'queued', `${r.s} ${r.j.message}`);
  const ans = await q1("SELECT text, meta FROM cue_agent_job_events WHERE job_id=? AND kind='answer' ORDER BY seq DESC LIMIT 1", [jD]);
  ok('답 이벤트 = 저장된 대안 B(화면 글 무시)', ans.text === '[확인용] 대안 B', JSON.stringify(ans));
  c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jD }));
  ok('PC 가 다시 잡으면 대안을 읽는다', JSON.stringify(c).includes('[확인용] 대안 B'), JSON.stringify(c).slice(0, 160));
  await tool(cO.tok, 'cue_decline_job', { job_id: jD, claim_token: c.claim_token, reason: '[확인용] 또 못 함', alternatives: ['[확인용] 대안 C'] });
  r = await call(m2.tok, 'POST', `${B}/jobs/${jD}/dismiss`);
  ok('남의 일감 dismiss → 404', r.s === 404, String(r.s));
  r = await call(o.tok, 'POST', `${B}/jobs/${jD}/dismiss`);
  ok('내가 하기(dismiss) → stopped · user_took_over', r.s === 200 && r.j.data.status === 'stopped' && r.j.data.stop_reason === 'user_took_over', JSON.stringify(r.j).slice(0, 160));
  const after = await todo(o);
  ok('dismiss 뒤 확인 필요 원래대로(−1)', after.total === before.total && after.taskCount === before.taskCount, JSON.stringify([before.total, after.total]));
  r = await call(o.tok, 'POST', `${B}/jobs/${jD}/dismiss`);
  ok('두 번째 dismiss → 409', r.s === 409, String(r.s));

  // ── 질문·승인 알림 + 승인 카드 대상·상태 (B6·B8) ──
  const tAp = await mkTask(o, '[확인용] s4 승인 대상');
  const jAp = (await call(o.tok, 'POST', `${B}/jobs`, { task_id: tAp, instruction_template: 'do_task' })).j.data?.id;
  c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jAp }));
  await tool(cO.tok, 'cue_ask_user', { job_id: jAp, claim_token: c.claim_token, question: '[확인용] 어느 쪽?' });
  ok('질문 알림 1행', Number((await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_job' AND entity_id=?", [o.id, jAp])).n) === 1);
  await call(o.tok, 'POST', `${B}/jobs/${jAp}/answer`, { text: '[확인용] 이쪽' });
  c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jAp }));
  r = await tool(cO.tok, 'cue_request_approval', { job_id: jAp, claim_token: c.claim_token, tool: 'append_to_task', arguments: { task_id: 999999999, body: '[확인용] 덧붙임' } });
  ok('못 보는 업무 id 로 승인 요청 → approval_target_unresolved', code(r) === 'VALIDATION_ERROR:approval_target_unresolved', code(r));
  r = await tool(cO.tok, 'cue_request_approval', { job_id: jAp, claim_token: c.claim_token, tool: 'append_to_task', arguments: { task_id: tAp, body: '[확인용] 덧붙임' } });
  const apA = data(r)?.approval_id;
  ok('승인 요청(미리보기 없는 도구)', !!apA, code(r));
  ok('승인 알림 — 같은 일감은 tag 하나(행은 2)', Number((await q1("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='cue_agent_job' AND entity_id=?", [o.id, jAp])).n) === 2);
  r = await call(o.tok, 'GET', `${B}/approvals/${apA}`);
  const card = r.j.data || {};
  ok('카드 대상 = 업무 이름 · 잠기지 않음 · state pending', card.state === 'pending' && !card.stale && (card.target || []).some((x) => x.kind === 'task' && x.title === '[확인용] s4 승인 대상'), JSON.stringify(card).slice(0, 260));
  // 그 업무를 못 보게 되면 카드가 잠긴다
  const vl0 = (await q1('SELECT vlevel FROM tasks WHERE id=?', [tAp])).vlevel;
  await qx("UPDATE tasks SET vlevel='L1', target_member_ids=NULL, assignee_id=?, created_by=? WHERE id=?", [m1.id, m1.id, tAp]).catch((e) => console.log('vlevel', e.message));
  r = await call(o.tok, 'GET', `${B}/approvals/${apA}`);
  const locked = r.j.data || {};
  const restore = () => qx("UPDATE tasks SET vlevel=?, assignee_id=?, created_by=? WHERE id=?", [vl0, o.id, o.id, tAp]);
  if ((locked.target || []).length === 0 || locked.preview_error === 'target_unresolved') {
    ok('대상을 못 보면 카드 잠김(target_unresolved)', locked.preview_error === 'target_unresolved' && locked.stale === true, JSON.stringify(locked).slice(0, 200));
    r = await call(o.tok, 'POST', `${B}/approvals/${apA}/decide`, { decision: 'approved' });
    ok('잠긴 카드 승인 → 409 approval_target_unresolved', r.s === 409 && r.j.message === 'approval_target_unresolved', `${r.s} ${r.j.message}`);
  } else {
    ok('대상을 못 보면 카드 잠김(target_unresolved)', false, 'L1 로 바꿔도 보임: ' + JSON.stringify(locked.target));
  }
  await restore();
  r = await call(o.tok, 'POST', `${B}/approvals/${apA}/decide`, { decision: 'approved' });
  ok('되돌리면 승인 200', r.s === 200, `${r.s} ${r.j.message}`);
  r = await call(o.tok, 'GET', `${B}/approvals/${apA}`);
  ok('승인 뒤 state approved_waiting(아직 안 나감)', r.j.data?.state === 'approved_waiting', r.j.data?.state);
  c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jAp }));
  r = await tool(cO.tok, 'append_to_task', { task_id: tAp, body: '[확인용] 덧붙임' });
  ok('승인된 호출 실행', !r.c?.error, code(r));
  r = await call(o.tok, 'GET', `${B}/approvals/${apA}`);
  ok('실행 뒤 state executed', r.j.data?.state === 'executed', `${r.j.data?.state} ${r.j.data?.consumed}`);

  // ── inbox 최신 창 (B5) ──
  r = await call(o.tok, 'GET', `${B}/inbox?latest=1&limit=3`);
  const ev = r.j.data?.events || [];
  const maxSeq = Number((await q1('SELECT MAX(seq) m FROM cue_agent_job_events WHERE business_id=6 AND user_id=?', [o.id])).m);
  ok('inbox latest=1 → 최신 3개 · 오름차순 · has_older', ev.length === 3 && Number(ev[2].seq) === maxSeq && ev[0].seq < ev[2].seq && r.j.data.has_older === true, JSON.stringify(ev.map((x) => x.seq)));
  r = await call(o.tok, 'GET', `${B}/inbox?before_seq=${ev[0].seq}&limit=2`);
  ok('before_seq → 그 앞 2개', (r.j.data?.events || []).length === 2 && r.j.data.events[1].seq < ev[0].seq, JSON.stringify((r.j.data?.events || []).map((x) => x.seq)));

  // ── 상태 · 중지 전부 (B7 · S14) ──
  const tW1 = await mkTask(o, '[확인용] s4 대기 1'); const tW2 = await mkTask(o, '[확인용] s4 대기 2');
  await call(o.tok, 'POST', `${B}/jobs`, { task_id: tW1, instruction_template: 'do_task' });
  await call(o.tok, 'POST', `${B}/jobs`, { task_id: tW2, instruction_template: 'do_task' });
  r = await call(o.tok, 'GET', `${B}/status`);
  const s1 = r.j.data || {};
  ok('status — 대기(트리거 a) 수 · 기기(online 없음)', s1.waiting_trigger >= 2 && s1.device && s1.device.label === '[확인용] stage4' && !('online' in s1.device), JSON.stringify(s1).slice(0, 200));
  r = await call(m2.tok, 'POST', `${B}/stop-all`);
  ok('남의 stop-all 은 내 일감만(0)', r.s === 200 && r.j.data.stopped === 0, JSON.stringify(r.j.data));
  r = await call(o.tok, 'POST', `${B}/stop-all`);
  ok('stop-all = working 수(승인·결과 대기는 안 멈춤)', r.s === 200 && r.j.data.stopped === s1.working, JSON.stringify([r.j.data, s1.working]));
  ok('stop-all 뒤 working 0', (await call(o.tok, 'GET', `${B}/status`)).j.data.working === 0);

  // ── 투명성 패널 · 규칙 · 반복 작업 ──
  await qx("INSERT INTO cue_agent_rules (business_id, user_id, rule_text, source, enabled, created_at, updated_at) VALUES (6, ?, '[확인용] 규칙', 'user', 1, NOW(), NOW())", [o.id]).catch((e) => console.log('rule', e.message));
  const ruleId = Number((await q1("SELECT id FROM cue_agent_rules WHERE user_id=? ORDER BY id DESC LIMIT 1", [o.id])).id);
  r = await call(o.tok, 'GET', `${B}/panel`);
  const pn = r.j.data || {};
  const raw = JSON.stringify(r.j);
  ok('panel — 연결·규칙·수', (pn.connections || []).length >= 1 && (pn.rules || []).some((x) => x.id === ruleId) && pn.counts, raw.slice(0, 200));
  ok('panel — 열쇠·토큰 문자열 0', !/refresh_token|token_hash|claim_token|access_token/i.test(raw));
  ok('panel — 메일 권한 문장 키', (pn.connections[0].abilities || []).includes('mail_read'), JSON.stringify(pn.connections[0]));
  r = await call(m2.tok, 'DELETE', `${B}/rules/${ruleId}`);
  ok('남의 규칙 지우기 → 404', r.s === 404, String(r.s));
  r = await call(o.tok, 'DELETE', `${B}/rules/${ruleId}`);
  ok('내 규칙 지우기 200 · 행 없음', r.s === 200 && !(await q1('SELECT id FROM cue_agent_rules WHERE id=?', [ruleId])).id);
  r = await call(cl.tok, 'GET', `${B}/panel`);
  ok('고객 → panel 403', r.s === 403, String(r.s));

  // ── 결과물에 넣기 (F8 «본문에 넣기») ──
  // 일감을 잡아도 사람의 집중 타이머·근태는 그대로(Cue 가 자리 비운 사이 일할 수 있다)
  const fsN = async () => Number((await q1('SELECT COUNT(*) n FROM focus_sessions WHERE user_id=?', [o.id])).n);
  const atN = async () => Number((await q1('SELECT COUNT(*) n FROM attendance_events WHERE user_id=?', [o.id])).n);
  const [fs0, at0] = [await fsN(), await atN()];
  const tRes = await mkTask(o, '[확인용] s4 결과 넣기');
  r = await call(o.tok, 'POST', `${B}/jobs`, { task_id: tRes, instruction_template: 'do_task' });
  const jRes = r.j.data?.id;
  r = await call(o.tok, 'POST', `${B}/jobs/${jRes}/append-result`);
  ok('결과 없는 일감 넣기 → 409 invalid_transition', r.s === 409 && r.j.message === 'invalid_transition', `${r.s} ${r.j.message}`);
  c = data(await tool(cO.tok, 'cue_claim_job', { job_id: jRes }));
  ok('잡기 → 업무 진행 중 · 집중 타이머·출근 기록 0', (await q1('SELECT status FROM tasks WHERE id=?', [tRes])).status === 'in_progress' && (await fsN()) === fs0 && (await atN()) === at0, JSON.stringify([fs0, await fsN(), at0, await atN()]));
  r = await tool(cO.tok, 'cue_submit_result', { job_id: jRes, claim_token: c.claim_token, summary: '[확인용] 결과 <b>요약</b>' });
  ok('결과 제출 → review', data(r)?.job?.status === 'review', code(r));
  r = await call(o.tok, 'GET', `${B}/by-task?task_id=${tRes}`);
  ok('by-task — result_summary · appended false', r.j.data?.items?.[0]?.result_summary === '[확인용] 결과 <b>요약</b>' && r.j.data.items[0].appended === false, JSON.stringify(r.j.data?.items?.[0]).slice(0, 200));
  r = await call(m2.tok, 'POST', `${B}/jobs/${jRes}/append-result`);
  ok('남(member2)이 넣기 → 404', r.s === 404, String(r.s));
  const bodyBefore = (await q1('SELECT body FROM tasks WHERE id=?', [tRes])).body || '';
  r = await call(o.tok, 'POST', `${B}/jobs/${jRes}/append-result`);
  const bodyAfter = (await q1('SELECT body FROM tasks WHERE id=?', [tRes])).body || '';
  ok('넣기 200 · 결과물 끝에 이스케이프된 글', r.s === 200 && bodyAfter.startsWith(bodyBefore) && bodyAfter.includes('&lt;b&gt;') && !bodyAfter.includes('<b>'), `${r.s} ${r.j.message} ${bodyAfter.slice(-80)}`);
  r = await call(o.tok, 'POST', `${B}/jobs/${jRes}/append-result`);
  ok('두 번째 넣기 → 409 already_appended · 본문 그대로', r.s === 409 && r.j.message === 'already_appended' && (await q1('SELECT body FROM tasks WHERE id=?', [tRes])).body === bodyAfter, `${r.s} ${r.j.message}`);
  r = await call(o.tok, 'GET', `${B}/by-task?task_id=${tRes}`);
  ok('by-task — appended true', r.j.data?.items?.[0]?.appended === true);
  ok('감사 agent.cue_job_append_result 1건', Number((await q1("SELECT COUNT(*) n FROM audit_logs WHERE action='agent.cue_job_append_result' AND target_id=?", [jRes])).n) === 1);

  // ── 후보 배지 낸 사람 이름 (S17) ──
  const CARD = Number((await q1("SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.id=5325 AND m.kind='text' AND m.is_deleted=0 ORDER BY m.id DESC LIMIT 1")).id);
  await qx('UPDATE conversations SET auto_extract_enabled=0 WHERE id=5325');
  r = await tool(cO.tok, 'cue_submit_candidates', { items: [{ title: '[확인용] s4 후보', source: { kind: 'chat', message_id: CARD } }] });
  const cid = data(r)?.results?.[0]?.candidate_id;
  const list = (await call(o.tok, 'GET', '/api/task-candidates?business_id=6&scope=mine')).j.data?.items || [];
  const mine = list.find((x) => x.id === cid);
  ok('후보 cue_suggestion.user_name', !!(mine && mine.cue_suggestion && mine.cue_suggestion.user_name), JSON.stringify(mine && mine.cue_suggestion));

  console.log(`\n${pass} 통과 · ${fail} 실패`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch (_) { /* */ } process.exit(2); });
