// Cue 에이전트 «OFF 면 그대로» 증명 — 같은 DB 사본에서 기준 서버와 브랜치 서버에 같은 요청을 보내 비교한다
//   (docs/cue-agent/CUE_AGENT_DESIGN.md §4-4 · T1·T2)
//
//   node scripts/cue-staging/golden.js read  <baseUrl> <out.json>    — 읽기 요청 묶음
//   node scripts/cue-staging/golden.js write <baseUrl> <out.json>    — 쓰기 재생(훅이 들어간 길) + 바뀐 행 수
//   node scripts/cue-staging/golden.js diff  <a.json> <b.json>       — 정규화 뒤 다른 곳 출력 · 다르면 exit 1
//   ★ 쓰기 재생은 DB 를 바꾼다 — 기준·브랜치 사이에 scripts/cue-staging.sh restore 로 같은 사본을 다시 깐다.
//   ★ 스테이징 DB(planq_cue_staging_db)에서만 돈다. 시험 계정 비밀번호는 create-test-accounts.js 의 값.
'use strict';
const fs = require('fs');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const USERS = { owner: 'owner@test.planq.kr', member1: 'member1@test.planq.kr', member2: 'member2@test.planq.kr', client: 'client@test.planq.kr' };
const RANGE = 'start=2026-11-01T00:00:00.000Z&end=2027-01-31T00:00:00.000Z';

async function call(base, tok, method, path, body, ws) {
  const headers = { 'Content-Type': 'application/json' };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  if (ws) headers['X-Workspace-Id'] = String(ws);
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch (_) { json = { _raw: text.slice(0, 300) }; }
  return { status: r.status, body: json };
}

async function login(base, who) {
  const r = await call(base, null, 'POST', '/api/auth/login', { email: USERS[who], password: PASSWORD });
  if (r.status !== 200) throw new Error(`login ${who} ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return { tok: r.body.data.access_token || r.body.data.accessToken || r.body.data.token, user: r.body.data.user };
}

const ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;
function norm(v, key = '') {
  if (Array.isArray(v)) return v.map((x) => norm(x));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = norm(v[k], k);
    return o;
  }
  if (typeof v === 'string') {
    if (/token|request_id|requestId|etag/i.test(key)) return '<tok>';
    if (ISO.test(v)) return '<ts>';
    // 서명 링크의 토큰 — scrub 이 NOT NULL 토큰 칸을 사본마다 무작위로 덮어(restore 마다 다름) 링크 문자열에 섞여 나온다
    if (/\/sign\/[0-9a-f]{32,64}/.test(v)) return v.replace(/\/sign\/[0-9a-f]{32,64}/g, '/sign/<tok>');
  }
  if (/(_at|At|_ago|elapsed|server_time|now)$/.test(key) && v != null) return '<ts>';
  return v;
}

// 판매 «다음 행동» 은 마지막 연락 시각이 비어 동률이면 LIMIT 경계에서 어느 고객이 들어갈지 정해지지 않는다
//   (services/todo/saleBucket — ORDER BY last_touch_at ASC LIMIT 120 · Fable 3단계 비차단 5). 그 항목만 «개수» 로 비교한다.
function foldTies(v) {
  if (Array.isArray(v)) {
    const tie = v.filter((x) => x && typeof x.id === 'string' && /^sale-\d+-next-action$/.test(x.id));
    const rest = v.filter((x) => !tie.includes(x)).map(foldTies);
    return tie.length ? [...rest, { sale_next_action_count: tie.length }] : rest;
  }
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = foldTies(v[k]); return o; }
  return v;
}

// 같은 사본에서만 잰다 — restore 가 남긴 표지를 한 번 쓰고 지운다
function takeFresh() {
  const path = require('path'); const fs = require('fs');
  const f = path.join(path.dirname(process.env.DOTENV_CONFIG_PATH || '.'), 'fresh');
  if (!fs.existsSync(f)) throw new Error('restore 직후가 아니다 — scripts/cue-staging.sh restore 를 먼저(같은 사본이 아니면 읽기 부작용이 차이로 나온다)');
  fs.unlinkSync(f);
}

async function readPlan(base) {
  const out = [];
  const sessions = [['owner', 6], ['member1', 6], ['member2', 6], ['client', 6], ['owner', 7]];
  for (const [who, ws] of sessions) {
    const { tok } = await login(base, who);
    const paths = [
      '/api/auth/me', '/api/dashboard/todo', '/api/tasks/my-week', `/api/tasks/by-business/${ws}`, '/api/tasks/requested',
      `/api/task-candidates?business_id=${ws}&scope=mine`, `/api/conversations/${ws}`, `/api/conversations/${ws}/unread-total`,
      `/api/projects?business_id=${ws}`, `/api/clients/${ws}`, `/api/notifications?business_id=${ws}`,
      `/api/calendar/by-business/${ws}?${RANGE}`, `/api/businesses/${ws}/members`,
      `/api/cue-agent/${ws}/status`, `/api/cue-agent/${ws}/jobs`,
    ];
    const seen = {};
    for (const p of paths) {
      const r = await call(base, tok, 'GET', p, null, ws);
      seen[p] = r;
      out.push({ who, ws, method: 'GET', path: p, status: r.status, body: norm(p === '/api/dashboard/todo' ? foldTies(r.body) : r.body) });
    }
    // 목록에서 이어지는 상세(같은 사본이라 양쪽 id 가 같다)
    const tasks = (seen[`/api/tasks/by-business/${ws}`].body?.data || []).slice(0, 4);
    for (const t of tasks) {
      const p = `/api/tasks/${t.id}/detail`;
      const r = await call(base, tok, 'GET', p, null, ws);
      out.push({ who, ws, method: 'GET', path: p, status: r.status, body: norm(r.body) });
    }
    const convs = (seen[`/api/conversations/${ws}`].body?.data || []).slice(0, 2);
    for (const c of convs) {
      const p = `/api/projects/conversations/${c.id}/messages?limit=30`;
      const r = await call(base, tok, 'GET', p, null, ws);
      out.push({ who, ws, method: 'GET', path: p, status: r.status, body: norm(r.body) });
    }
  }
  return out;
}

// 감사 기록은 «이번 실행이 만든 것» 만 센다 — «최근 1시간» 으로 세면 두 실행 사이(2분)에 사본의 옛 줄이 창 밖으로 빠져 헛차이가 난다(12-25 실측 5건)
async function lastAuditId() {
  require('dotenv').config();
  const { sequelize } = require('../../config/database');
  const [[r]] = await sequelize.query('SELECT COALESCE(MAX(id),0) n FROM audit_logs');
  return Number(r.n);
}
async function rowCounts(sinceAuditId) {
  require('dotenv').config();
  const { sequelize } = require('../../config/database');
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  const tables = ['tasks', 'task_status_history', 'audit_logs', 'notifications', 'messages', 'work_events', 'task_comments',
    'cue_agent_jobs', 'cue_agent_job_events'];
  const out = {};
  for (const t of tables) { const [[r]] = await sequelize.query(`SELECT COUNT(*) n FROM ${t}`); out[t] = Number(r.n); }
  const [acts] = await sequelize.query('SELECT action, COUNT(*) n FROM audit_logs WHERE id > ? GROUP BY action ORDER BY action', { replacements: [sinceAuditId] });
  out.recent_audit = acts.map((a) => `${a.action}:${a.n}`);
  await sequelize.close();
  return out;
}

async function writePlan(base) {
  const out = [];
  const audit0 = await lastAuditId();
  const rec = (label, r) => out.push({ label, status: r.status, body: norm(r.body) });
  const o = await login(base, 'owner');
  const m1 = await login(base, 'member1');
  const m2 = await login(base, 'member2');
  const ws = 6;
  // 1 업무 만들기(본인 담당) → 재배정 2번 → 상태 전이 → 댓글 → 메시지 → 인수인계 → 삭제
  let r = await call(base, o.tok, 'POST', '/api/tasks', { business_id: ws, title: '[확인용] golden 쓰기 재생', assignee_id: o.user.id }, ws);
  rec('create', r);
  const tid = r.body?.data?.id;
  if (!tid) throw new Error('업무 만들기 실패 ' + JSON.stringify(r.body).slice(0, 200));
  rec('reassign→member1', await call(base, o.tok, 'PUT', `/api/tasks/by-business/${ws}/${tid}`, { assignee_id: m1.user.id }, ws));
  rec('reassign→owner', await call(base, o.tok, 'PUT', `/api/tasks/by-business/${ws}/${tid}`, { assignee_id: o.user.id }, ws));
  rec('status in_progress', await call(base, o.tok, 'PUT', `/api/tasks/by-business/${ws}/${tid}`, { status: 'in_progress' }, ws));
  rec('hold', await call(base, o.tok, 'POST', `/api/tasks/${tid}/hold`, {}, ws));
  rec('resume', await call(base, o.tok, 'POST', `/api/tasks/${tid}/resume`, {}, ws));
  rec('complete', await call(base, o.tok, 'POST', `/api/tasks/${tid}/complete`, {}, ws));
  rec('revert', await call(base, o.tok, 'POST', `/api/tasks/${tid}/revert-status`, {}, ws));
  rec('comment', await call(base, o.tok, 'POST', `/api/tasks/${tid}/comments`, { content: '[확인용] golden 댓글' }, ws));
  const convs = (await call(base, o.tok, 'GET', `/api/conversations/${ws}`, null, ws)).body?.data || [];
  if (convs[0]) rec('message', await call(base, o.tok, 'POST', `/api/conversations/${ws}/${convs[0].id}/messages`, { content: '[확인용] golden 메시지' }, ws));
  // 인수인계 — member2 의 열린 업무를 member1 에게(인수인계 길의 훅)
  const t2 = await call(base, o.tok, 'POST', '/api/tasks', { business_id: ws, title: '[확인용] golden 인수인계', assignee_id: m2.user.id }, ws);
  rec('create for handover', t2);
  rec('handover m2→m1', await call(base, o.tok, 'POST', `/api/businesses/${ws}/members/${await memberRowId(base, o.tok, ws, m2.user.id)}/handover`, { to_user_id: m1.user.id }, ws));
  rec('delete', await call(base, o.tok, 'DELETE', `/api/tasks/by-business/${ws}/${tid}`, null, ws));
  if (t2.body?.data?.id) rec('delete 2', await call(base, o.tok, 'DELETE', `/api/tasks/by-business/${ws}/${t2.body.data.id}`, null, ws));
  out.push({ label: 'row_counts', body: await rowCounts(audit0) });
  return out;
}

async function memberRowId(base, tok, ws, userId) {
  const r = await call(base, tok, 'GET', `/api/businesses/${ws}/members`, null, ws);
  const row = (r.body?.data || []).find((m) => Number(m.user_id) === Number(userId) || Number(m.user?.id) === Number(userId));
  return row ? (row.id || row.member_id) : 0;
}

function diff(a, b) {
  const A = JSON.parse(fs.readFileSync(a, 'utf8'));
  const B = JSON.parse(fs.readFileSync(b, 'utf8'));
  let bad = 0;
  if (A.length !== B.length) { console.log(`개수 다름 ${A.length} vs ${B.length}`); bad += 1; }
  for (let i = 0; i < Math.min(A.length, B.length); i += 1) {
    const x = JSON.stringify(norm(A[i])); const y = JSON.stringify(norm(B[i]));   // 저장 뒤에 더한 정규화도 비교 때 다시 적용
    if (x !== y) {
      bad += 1;
      const lab = A[i].label || `${A[i].who}@${A[i].ws} ${A[i].method} ${A[i].path}`;
      let k = 0; while (k < x.length && x[k] === y[k]) k += 1;
      console.log(`✗ ${lab}\n   기준: …${x.slice(Math.max(0, k - 80), k + 120)}\n   브랜치: …${y.slice(Math.max(0, k - 80), k + 120)}`);
    }
  }
  console.log(bad ? `다름 ${bad}건 / ${A.length}` : `같음 ${A.length}/${A.length} (diff 0)`);
  return bad;
}

(async () => {
  const [mode, x, y] = process.argv.slice(2);
  if (mode === 'diff') process.exit(diff(x, y) ? 1 : 0);
  const base = x;
  if (mode === 'read') takeFresh();   // 쓰기 재생은 같은 사본에서 읽기 뒤에 이어 돈다(기준·브랜치 같은 순서)
  const data = mode === 'read' ? await readPlan(base) : mode === 'write' ? await writePlan(base) : null;
  if (!data) throw new Error('read|write|diff');
  fs.writeFileSync(y, JSON.stringify(data, null, 1));
  const st = {};
  for (const d of data) if (d.status) st[d.status] = (st[d.status] || 0) + 1;
  console.log(`${mode} ${data.length}건 → ${y} · 상태 ${JSON.stringify(st)}`);
  process.exit(0);
})().catch((e) => { console.error('[golden] 실패:', e.message); process.exit(1); });
