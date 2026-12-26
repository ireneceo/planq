// Cue 에이전트 1단계 — 켠 상태(ws 6 만) 기능·권한·제약 시험 (docs/cue-agent/CUE_AGENT_DESIGN.md §6)
//   node scripts/cue-staging/check-on.js <branchUrl>   (branch 서버를 CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6 로 띄운 뒤)
//   ★ 스테이징 DB 에서만. 만든 업무 제목은 [확인용].
'use strict';
require('dotenv').config();
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const base = process.argv[2] || 'http://127.0.0.1:3013';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${extra}`); } };

async function call(tok, method, path, body, ws = 6) {
  const headers = { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws) };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let j; try { j = await r.json(); } catch (_) { j = {}; }
  return { s: r.status, j };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.j.data.access_token || r.j.data.accessToken || r.j.data.token, id: r.j.data.user.id };
}
const q1 = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0][0] || {};
const newTask = async (u, title, assignee) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title: `[확인용] ${title}`, assignee_id: assignee })).j?.data?.id;

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  await require('./seed-agent')();
  const o = await login('owner@test.planq.kr');
  const m1 = await login('member1@test.planq.kr');
  const m2 = await login('member2@test.planq.kr');
  const c = await login('client@test.planq.kr');
  const J = '/api/cue-agent/6/jobs';

  // ── 플래그 ──
  ok('T3 허용 목록 밖 ws 7 → 404', (await call(o.tok, 'GET', '/api/cue-agent/7/status', null, 7)).s === 404);
  ok('ws 6 상태 200', (await call(o.tok, 'GET', '/api/cue-agent/6/status')).s === 200);
  ok('로그인 없이 ws 6 → 401', (await call(null, 'GET', '/api/cue-agent/6/status')).s === 401);
  ok('T13 고객 → 403(워크스페이스 멤버 문)', (await call(c.tok, 'GET', '/api/cue-agent/6/status')).s === 403);
  const unknown = await fetch(base + '/api/no-such-route-xyz/7/status');
  const off7 = await fetch(base + '/api/cue-agent/7/status', { headers: { Authorization: `Bearer ${o.tok}` } });
  ok('Q-3 허용 목록 밖 404 본문 = 없는 주소 404 본문', off7.status === 404 && (await off7.text()).replace(/\/api\/[^<]+/, 'P') === (await unknown.text()).replace(/\/api\/[^<]+/, 'P'));

  // ── 맡기기 검사 ──
  const t1 = await newTask(o, 'Cue 맡기기', o.id);
  ok('업무 만들기', !!t1);
  ok('지시 없음 → 400', (await call(o.tok, 'POST', J, { task_id: t1 })).j.code === 'instruction_required');
  ok('모르는 틀 → 400', (await call(o.tok, 'POST', J, { task_id: t1, instruction_template: 'rm_rf' })).j.code === 'instruction_template_unknown');
  ok('지시 2001자 → 400', (await call(o.tok, 'POST', J, { task_id: t1, instruction: 'x'.repeat(2001) })).j.code === 'instruction_too_long');
  ok('T14 담당자 아님(member1 이 owner 업무) → 403', (await call(m1.tok, 'POST', J, { task_id: t1, instruction_template: 'do_task' })).s === 403);
  ok('T15 고객이 맡기기 → 403', (await call(c.tok, 'POST', J, { task_id: t1, instruction_template: 'do_task' })).s === 403);
  ok('없는 업무 → 404', (await call(o.tok, 'POST', J, { task_id: 99999999, instruction_template: 'do_task' })).s === 404);
  let r = await call(o.tok, 'POST', J, { task_id: t1, instruction: '자료 정리해 줘' });
  ok('맡기기 201 queued', r.s === 201 && r.j.data.status === 'queued', JSON.stringify(r.j).slice(0, 200));
  const job1 = r.j.data?.id;
  ok('응답에 잡기 열쇠 없음', r.j.data && !Object.keys(r.j.data).some((k) => /claim/.test(k)));
  ok('T9 같은 업무 두 번째 → 409', (await call(o.tok, 'POST', J, { task_id: t1, instruction_template: 'do_task' })).j.code === 'job_active_exists');
  ok('남의 일감 상세 → 404', (await call(m1.tok, 'GET', `${J}/${job1}`)).s === 404);
  r = await call(o.tok, 'GET', `${J}/${job1}`);
  ok('상세 + 지시 이벤트 1건', r.s === 200 && r.j.data.events.length === 1 && r.j.data.events[0].kind === 'instruction');
  ok('목록 bucket=working 1건 이상', ((await call(o.tok, 'GET', `${J}?bucket=working`)).j.data || []).some((x) => x.id === job1));
  ok('답하기(질문 대기 아님) → 409', (await call(o.tok, 'POST', `${J}/${job1}/answer`, { text: '네' })).s === 409);
  ok('retry(활성) → 409', (await call(o.tok, 'POST', `${J}/${job1}/retry`)).s === 409);

  // ── 중지·다시 ──
  r = await call(o.tok, 'POST', `${J}/${job1}/stop`);
  ok('T20 중지 → stopped', r.j.data?.status === 'stopped');
  let row = await q1('SELECT active_task_id a, stop_reason s FROM cue_agent_jobs WHERE id=?', [job1]);
  ok('중지 뒤 active_task_id 비움', row.a === null && row.s === 'user');
  ok('두 번 중지 → 409', (await call(o.tok, 'POST', `${J}/${job1}/stop`)).s === 409);
  r = await call(o.tok, 'POST', `${J}/${job1}/retry`);
  ok('다시 하기 → queued · attempt 0', r.j.data?.status === 'queued' && r.j.data.attempt === 0);
  row = await q1('SELECT active_task_id a, stop_requested_at s FROM cue_agent_jobs WHERE id=?', [job1]);
  ok('다시 하기 뒤 active_task_id 다시 채움·중지 표시 지움', row.a === t1 && row.s === null);

  // ── 담당자 변경 훅(재배정) ──
  await call(o.tok, 'PUT', `/api/tasks/by-business/6/${t1}`, { assignee_id: m1.id });
  row = await q1('SELECT status, stop_reason s FROM cue_agent_jobs WHERE id=?', [job1]);
  ok('T48 재배정 → stopped(assignee_changed)', row.status === 'stopped' && row.s === 'assignee_changed', JSON.stringify(row));

  // ── 인수인계 훅 ──
  const t2 = await newTask(m2, 'Cue 인수인계', m2.id);
  r = await call(m2.tok, 'POST', J, { task_id: t2, instruction_template: 'summarize' });
  const job2 = r.j.data?.id;
  ok('member2 맡기기', r.s === 201);
  const mem = (await call(o.tok, 'GET', '/api/businesses/6/members')).j.data || [];
  const m2row = mem.find((m) => Number(m.user_id) === m2.id || Number(m.user?.id) === m2.id);
  r = await call(o.tok, 'POST', `/api/businesses/6/members/${m2row?.id}/handover`, { to_user_id: m1.id });
  row = await q1('SELECT status, stop_reason s FROM cue_agent_jobs WHERE id=?', [job2]);
  ok('T48 인수인계 → stopped(assignee_changed)', row.status === 'stopped' && row.s === 'assignee_changed', `handover ${r.s} ${JSON.stringify(row)}`);

  // ── 업무 삭제 훅 ──
  const t3 = await newTask(o, 'Cue 삭제', o.id);
  const job3 = (await call(o.tok, 'POST', J, { task_id: t3, instruction_template: 'do_task' })).j.data?.id;
  r = await call(o.tok, 'DELETE', `/api/tasks/by-business/6/${t3}`);
  row = await q1('SELECT status, stop_reason s, task_id t FROM cue_agent_jobs WHERE id=?', [job3]);
  ok('T48 업무 삭제 → stopped(task_deleted) · task_id NULL(기록 남음)', r.s === 200 && row.status === 'stopped' && row.s === 'task_deleted' && row.t === null, `${r.s} ${JSON.stringify(row)}`);

  // ── 서버 Cue 와 겹치지 않기 ──
  const cueUser = (await q1('SELECT cue_user_id u FROM businesses WHERE id=6')).u;
  if (cueUser) {
    const t4 = await newTask(o, 'Cue 서버 담당', cueUser);
    ok('담당자가 서버 Cue → 409', (await call(o.tok, 'POST', J, { task_id: t4, instruction_template: 'do_task' })).j.code === 'assignee_is_server_cue');
  } else ok('ws 6 서버 Cue 없음 — 건너뜀', true);
  const t5 = await newTask(o, 'Cue 서버 실행기', o.id);
  await call(o.tok, 'POST', J, { task_id: t5, instruction_template: 'do_task' });
  process.env.CUE_AGENT_ENABLED = '1'; process.env.CUE_AGENT_WORKSPACE_IDS = '6';
  const hooks = require('../../services/cueAgent/hooks');
  ok('서버 Cue 실행기 → 활성 일감 있으면 건너뜀', (await hooks.shouldSkipServerCue(t5, 6)) === true);
  ok('일감 없는 업무 → 안 건너뜀', (await hooks.shouldSkipServerCue(t1, 6)) === false);
  ok('허용 목록 밖 워크스페이스 → 조회 없이 안 건너뜀', (await hooks.shouldSkipServerCue(t5, 7)) === false);

  // ── 멈춤 경합: 읽은 뒤 PC 가 queued→claimed 로 바꿔도 멈춤이 진다(Fable 검증 ②) ──
  const CueAgentJob = require('../../models/CueAgentJob');
  const jobState = require('../../services/cueAgent/jobState');
  const stale = await CueAgentJob.findOne({ where: { active_task_id: t5 } });
  await sequelize.query("UPDATE cue_agent_jobs SET status='claimed' WHERE id=?", { replacements: [stale.id] });
  const st = await jobState.transition(stale, 'stopped', { reason: 'assignee_changed' }).catch((e) => e);
  ok('낡은 행으로 멈춤 → 지금 상태(claimed)에서도 stopped', st && st.status === 'stopped' && st.active_task_id === null);
  ok('낡은 행으로 다른 전이 → 409', (await jobState.transition(stale, 'claimed', { deviceId: null }).catch((e) => e)).code === 'job_state_conflict');

  // ── 여러 업무 지우기 훅(반복 규칙 변경) ──
  const t6 = await newTask(o, 'Cue 반복 회차', o.id);
  await call(o.tok, 'POST', J, { task_id: t6, instruction_template: 'do_task' });
  ok('onTasksDeleting → stopped(task_deleted)', (await hooks.onTasksDeleting([t6], null)) === 1
    && (await q1('SELECT stop_reason s FROM cue_agent_jobs WHERE task_id=? ORDER BY id DESC LIMIT 1', [t6])).s === 'task_deleted');
  process.env.CUE_AGENT_ENABLED = '';
  ok('env 없으면 조회 없이 false', (await hooks.shouldSkipServerCue(t5, 6)) === false);

  // ── DB 제약 ──
  const bad = async (sql) => { try { await sequelize.query(sql); return false; } catch (e) { return true; } };
  ok('T17 CHECK: 대안 없는 반려 거절', await bad(`UPDATE cue_agent_jobs SET status='declined', decline_alternatives=NULL WHERE id=${job1}`));
  ok('T17 CHECK: 빈 배열 대안 거절', await bad(`UPDATE cue_agent_jobs SET status='declined', decline_alternatives=JSON_ARRAY() WHERE id=${job1}`));
  ok('CHECK: 지시·틀 둘 다 없음 거절', await bad(`UPDATE cue_agent_jobs SET instruction=NULL, instruction_template=NULL WHERE id=${job1}`));
  const t7 = await newTask(o, 'Cue UNIQUE', o.id);
  await call(o.tok, 'POST', J, { task_id: t7, instruction_template: 'do_task' });
  ok('UNIQUE 시험용 활성 1건 있음', (await q1('SELECT COUNT(*) n FROM cue_agent_jobs WHERE active_task_id=?', [t7])).n === 1);
  ok('UNIQUE: 같은 업무 활성 2건 거절', await bad(`INSERT INTO cue_agent_jobs (business_id,task_id,active_task_id,requested_by_user_id,run_as_user_id,status,trigger_type,instruction_template,created_at,updated_at) SELECT business_id,task_id,active_task_id,requested_by_user_id,run_as_user_id,'queued','chat','do_task',NOW(),NOW() FROM cue_agent_jobs WHERE active_task_id=${t7}`));
  const ev = await q1('SELECT COUNT(*) n, COUNT(DISTINCT seq) d FROM cue_agent_job_events WHERE business_id=6 AND user_id=?', [o.id]);
  ok('이벤트 seq 방별 중복 없음', Number(ev.n) > 0 && Number(ev.n) === Number(ev.d));
  const audit = await q1("SELECT COUNT(*) n FROM audit_logs WHERE action LIKE 'agent.cue_job_%'");
  ok('감사 agent.cue_job_* 남음', Number(audit.n) >= 4);

  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('[check-on] 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
