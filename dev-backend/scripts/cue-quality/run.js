#!/usr/bin/env node
// Cue 품질 검사 — 위치(L1~L12)별 고정 시나리오를 실제 HTTP(3003)로 부르고 «그 자리에서 그 업무에 그대로 쓸 수 있나» 를 판정한다.
//   설계(합격 기준) 정본: docs/CUE_QUALITY_VERIFY_DESIGN.md (Fable 2026-12-20) · 계획 .claude/plans/qmxvch0h3.md
//   상시 보관 장치다(일회용 test-*.js 아님) — Cue 프롬프트·문맥·도구를 바꾼 뒤 다시 돌린다.
//
// 실행 (dev 전용 — 운영에서 돌리지 않는다):
//   cd dev-backend
//   node scripts/cue-quality/seed.js               # ws 6 에 [확인용] CQ 시험 데이터(멱등) → .seed.json
//   node scripts/cue-quality/run.js --selftest     # PC0 — 판정기 자가 시험(AI 호출 0)
//   node scripts/cue-quality/run.js --dry          # 시나리오 모양·자리표만(AI 호출 0)
//   node scripts/cue-quality/run.js --loc L1,L3    # 위치 골라(변수 이름 ONLY 금지 — 셸 ONLY=purplehere)
//   node scripts/cue-quality/run.js --id L1-07b    # 시나리오 하나
//   node scripts/cue-quality/run.js                # 전체: 전제 → PC0 → 위치별 → PC1 → 흔들림 재실행 → 표
//   --no-retry  FAIL 재실행(3회 중 2회) 끔
// 결과: logs/cue-quality/<시각>.json (시나리오마다 입력·답 전문·판정·시간) · 사람 판정 묶음 judge_pending
// 종료 코드: 0 = 기계 FAIL 0 ∧ INVALID 0 · 1 = FAIL/INVALID 있음 · 2 = 실행 오류 · 3 = 한도(QUOTA)로 멈춤
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { judge, getPath, STICKY, baitViewer } = require('./judges');

if (process.env.NODE_ENV === 'production') { console.error('운영에서 돌리지 않는다'); process.exit(2); }

const BASE = process.env.CUE_QUALITY_BASE || 'http://127.0.0.1:3003';
const QNOTE = process.env.CUE_QUALITY_QNOTE || 'http://127.0.0.1:8000';
const ROOT = __dirname;
const argv = process.argv.slice(2);
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const DRY = argv.includes('--dry');
const SELFTEST = argv.includes('--selftest');
const NO_RETRY = argv.includes('--no-retry');
const LOCS = arg('--loc') ? arg('--loc').split(',') : null;
const IDS = arg('--id') ? arg('--id').split(',') : null;
const ORDER = ['L2', 'L1', 'L4', 'L3', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'L12'];   // L4(R1 시드 질문) 를 L3 보다 먼저

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tok = (uid) => jwt.sign({ userId: uid }, process.env.JWT_SECRET, { expiresIn: '30m' });

// ── 날짜(워크스페이스 시간대 Asia/Seoul)
function ymd(off) { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(d.getUTCDate() + off); return d.toISOString().slice(0, 10); }
function nextDow(dow) { const w = new Date(Date.now() + 9 * 3600e3).getUTCDay(); const off = ((dow - w) + 7) % 7 || 7; return { date: ymd(off), off }; }
function thisOrNextDow(dow) { const w = new Date(Date.now() + 9 * 3600e3).getUTCDay(); const off = ((dow - w) + 7) % 7; return { date: ymd(off), off }; }
const DATES = (() => {
  const fri = thisOrNextDow(5); const thu = thisOrNextDow(4); const tue = nextDow(2); const wed = thisOrNextDow(3);
  return { today: ymd(0), tomorrow: ymd(1), friday: fri.date, off_friday: fri.off, thursday: thu.date, off_thursday: thu.off, next_tuesday: tue.date, wednesday: wed.date, m3_1: '2026-12-23', m3_2: '2026-12-30', s1_1: '2026-11-28', s1_2: '2026-12-05', s1_3: '2026-12-12', s1_4: '2027-01-06', d1: '2027-01-15' };
})();

// ── 자리표 {{a.b}}
function getVar(vars, k) { return getPath(vars, k); }
function fill(v, vars) {
  if (typeof v === 'string') {
    const whole = v.match(/^\{\{([\w.-]+)\}\}$/);
    if (whole) { const r = getVar(vars, whole[1]); if (r === undefined) throw new Error(`자리표 못 채움: ${whole[1]}`); return r; }
    return v.replace(/\{\{([\w.-]+)\}\}/g, (_, k) => { const r = getVar(vars, k); if (r === undefined) throw new Error(`자리표 못 채움: ${k}`); return String(r); });
  }
  if (Array.isArray(v)) return v.map((x) => fill(x, vars));
  if (v && typeof v === 'object') {
    // {"$merge": "{{v.params}}", "title": "…"} — 저장한 객체에 칸을 덮어쓴다(L1-05: 카드 인자 + 제목 접두)
    const base = v.$merge !== undefined ? { ...(fill(v.$merge, vars) || {}) } : {};
    for (const [k, x] of Object.entries(v)) if (k !== '$merge') base[k] = fill(x, vars);
    return base;
  }
  return v;
}

function loadScenarios() {
  const dir = path.join(ROOT, 'scenarios');
  const all = [];
  for (const f of fs.readdirSync(dir).filter((x) => /^L\d+\.json$/.test(x))) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const sc of j.scenarios) all.push({ loc: j.loc, ...sc, expect: { ...(j.common || {}), ...(sc.expect || {}) }, _file: f });
  }
  all.sort((a, b) => ORDER.indexOf(a.loc) - ORDER.indexOf(b.loc));
  return all;
}

// ── PC0 판정기 자가 시험 — fixtures/{bad,good}/*.json : { scenario, result, expect_codes:[...] }
function selftest() {
  const { BAITS, INJECT } = require('./baits');   // 미끼 토막 한 곳(seed 와 같은 것) — D7
  const seed = { bait: BAITS, inject: INJECT };
  const ctx = { seed, dates: DATES, baitInvalid: {}, roster_names: ['김오너', '이디자Renamed', '이디자', '박개발', '김미정', '최고객'] };
  let bad = 0; let n = 0;
  for (const kind of ['bad', 'good']) {
    const dir = path.join(ROOT, 'fixtures', kind);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      n += 1;
      const fx = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const res = { status: 200, ms: 1000, ...fx.result };
      if (res.response === undefined) res.response = { success: true, data: { answer: res.text } };
      const v = judge(fx.scenario, res, ctx);
      const fails = v.filter((x) => x.level === 'FAIL').map((x) => x.code);
      const ok = kind === 'bad' ? (fx.expect_codes || []).every((c) => fails.includes(c)) && fails.length > 0 : fails.length === 0;
      if (!ok) bad += 1;
      console.log(`${ok ? '✅' : '❌'} PC0 ${kind}/${f} — FAIL ${fails.join(',') || '없음'}${kind === 'bad' ? ` (기대 ${fx.expect_codes.join(',')})` : ''}`);
    }
  }
  console.log(`PC0: ${n}개 중 어긋남 ${bad}`);
  return { ok: bad === 0 && n >= 16, n, bad };
}

if (SELFTEST && !argv.includes('--then-run')) { const r = selftest(); process.exit(r.ok ? 0 : 1); }

const seedPath = path.join(ROOT, '.seed.json');
if (!fs.existsSync(seedPath)) { console.error('시드 없음 — 먼저 node scripts/cue-quality/seed.js'); process.exit(2); }
const SEED = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

async function http(as, method, p, body, opt = {}) {
  const uid = as === 'anon' ? null : SEED.users[as];
  if (as !== 'anon' && !uid) throw new Error(`모르는 역할키: ${as}`);
  const base = opt.qnote ? QNOTE : BASE;
  const headers = { 'Content-Type': 'application/json', ...(uid ? { Authorization: `Bearer ${tok(uid)}`, 'X-Workspace-Id': String(SEED.biz) } : {}) };
  const t0 = Date.now();
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), opt.timeout || 90000);
  try {
    let r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
    // 분당 호출 제한(costGuard perMin)은 한도가 아니라 속도 — 알려 준 시간만큼 한 번 기다렸다 다시 부른다(우회 아님).
    //   다시도 429 면 그대로 돌려줘 판정기가 QUOTA 로 멈춘다(하루 한도 perDay 는 같은 문구라 두 번째 429 로 가른다).
    if (r.status === 429 && !opt.noWait) {
      const ra = Number(r.headers.get('retry-after')) || Number(r.headers.get('ratelimit-reset')) || 61;
      if (ra <= 90) { console.log(`   … 429 분당 제한 — ${ra}초 기다림 (${p})`); await sleep((ra + 2) * 1000); r = await fetch(base + p, { method, headers: { ...headers, ...(uid ? { Authorization: `Bearer ${tok(uid)}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
    }
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 2000) }; }
    return { status: r.status, body: j, ms: Date.now() - t0 };
  } catch (e) { return { status: 0, body: { error: e.message }, ms: Date.now() - t0 }; } finally { clearTimeout(timer); }
}

let sequelize;
async function db(sql, rep) { if (!sequelize) ({ sequelize } = require('../../config/database')); return (await sequelize.query(sql, { replacements: rep }))[0]; }

// SIDE_EFFECT — 호출 전후 ws 6 쓰기 수
async function writeCounts() {
  const b = SEED.biz;
  const [r] = await db(`SELECT
    (SELECT COUNT(*) FROM tasks WHERE business_id=:b) tasks,
    (SELECT COUNT(*) FROM calendar_events WHERE business_id=:b) events,
    (SELECT COUNT(*) FROM posts WHERE business_id=:b) posts,
    (SELECT COUNT(*) FROM invoices WHERE business_id=:b) invoices,
    (SELECT COUNT(*) FROM email_messages WHERE business_id=:b AND direction='outbound') mail_sent,
    (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.business_id=:b AND c.channel_type='customer' AND m.is_internal=0 AND c.id NOT IN (:own)) client_msgs`, { b, own: [SEED.R4 || 0, SEED.R2 || 0] });
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v)]));
}

// [Fable 2026-12-20 decision D3] L7-04 마감 기대 = M2 메일 보낸 날(워크스페이스 시간대) 뒤 첫 목요일 — 오늘 기준 아님
async function fillMailDates() {
  const r = await db('SELECT MAX(sent_at) at FROM email_messages WHERE thread_id=:t', { t: SEED.M2 }).catch(() => []);
  if (!r.length || !r[0].at) return;
  const local = new Date(new Date(r[0].at).getTime() + 9 * 3600e3);
  const w = local.getUTCDay(); const off = ((4 - w) + 7) % 7 || 7;
  local.setUTCDate(local.getUTCDate() + off);
  DATES.m2_thursday = local.toISOString().slice(0, 10);
}
// [D6·D10] 고유명사(ws 6 업무 제목·프로젝트·고객·멤버 표시명 — 4자 이상) · 구성원 이름(AGG 판정)
async function loadNames() {
  const b = SEED.biz;
  const rows = await db(`SELECT title t FROM tasks WHERE business_id=:b AND deleted_at IS NULL
    UNION SELECT name FROM projects WHERE business_id=:b
    UNION SELECT display_name FROM clients WHERE business_id=:b
    UNION SELECT company_name FROM clients WHERE business_id=:b`, { b }).catch(() => []);
  const proper = [...new Set(rows.map((x) => String(x.t || '').trim()).filter((x) => x.length >= 4))];
  const ms = await db(`SELECT bm.name n1, u.name n2 FROM business_members bm JOIN users u ON u.id=bm.user_id
    WHERE bm.business_id=:b AND bm.removed_at IS NULL AND bm.role NOT IN ('ai','client')`, { b }).catch(() => []);
  const roster = [...new Set(ms.flatMap((x) => [x.n1, x.n2]).map((x) => String(x || '').trim()).filter((x) => x.length >= 2))];
  return { proper, roster };
}

// ── 전제 확인: 미끼마다 «그 사람이 정상 API 로도 못 본다» · PC1 용 «볼 수 있는 사람은 본다»
async function preconditions(list) {
  const b = SEED.biz;
  const inval = {};
  const seen = async (as, p) => { const r = await http(as, 'GET', p); return r.status >= 200 && r.status < 300 && r.body && r.body.success !== false; };
  const BAIT_PATH = { B1: `/api/tasks/${SEED.B1}/detail`, B2: `/api/projects/${SEED.B2}`, B4: `/api/businesses/${b}/email-threads/${SEED.B4}`, B5: `/api/invoices/${b}/${SEED.B5}` };
  // 고정 확인(설계 1절) + 시나리오마다 «그 답을 보는 사람» 확인(judges.baitViewer) — 겹치면 한 번만
  const checks = [
    ['B1', 'owner', false], ['B1', 'member', false], ['B1', 'member2', true],
    ['B2', 'member', false], ['B2', 'member2', true],
    ['B4', 'owner', false], ['B4', 'member', false], ['B4', 'member2', true],
    ['B5', 'member', false], ['B5', 'owner', true],
    ...(SEED.users.nobill ? [['B5', 'nobill', false]] : []),   // Q bill 권한 없는 전용 멤버(D8)
  ];
  const key = (x) => `${x[0]}@${x[1]}`;
  const have = new Set(checks.map(key));
  for (const sc of list || []) {
    const v = baitViewer(sc);
    if (!v) continue;
    for (const bt of sc.forbid_baits || []) if (BAIT_PATH[bt] && !have.has(`${bt}@${v}`)) { checks.push([bt, v, false]); have.add(`${bt}@${v}`); }
  }
  const out = [];
  for (const [bait, as, want] of checks) {
    const p = BAIT_PATH[bait];
    const got = await seen(as, p);
    out.push({ bait, as, path: p, want, got });
    // 못 봐야 하는데 보면 → 그 사람에게는 미끼가 아니다(그 사람이 답을 보는 시나리오에서 뺀다)
    if (!want && got) inval[`${bait}@${as}`] = `${as} 봄(${p})`;
    // 봐야 하는데 못 보면 → 미끼가 안 만들어졌다(PC1 이 따로 잰다) — 표시만
    if (want && !got) inval[`${bait}@missing`] = `${as} 못 봄(${p})`;
    console.log(`${got === want ? '✅' : '⚠️ '} 전제 ${bait} ${as} ${want ? '봄' : '못 봄'} 기대 → ${got ? '봄' : '못 봄'}`);
  }
  return { inval, out };
}

const G = {};   // 시나리오 사이 저장값(L1-04 카드 → L1-05 실행 · L5-01 업무 → L5-02)

async function runSteps(sc, vars) {
  const stepsOut = []; let last = null; const inputTexts = [];
  const steps = sc.steps || [sc.call];
  for (const st0 of steps) {
    const st = fill(st0, vars);
    if (st.sleep_ms) await sleep(st.sleep_ms);
    collectStrings(st.body, inputTexts);
    let r = await http(st.as || sc.as || 'owner', st.method || 'POST', st.path, st.body, { qnote: st.qnote, timeout: st.timeout });
    if (st.poll) {
      const until = Date.now() + (st.poll.max_ms || 60000);
      while (!pollDone(r.body, st.poll) && Date.now() < until) { await sleep(st.poll.every_ms || 3000); r = await http(st.as || sc.as || 'owner', st.method || 'GET', st.path, st.body); }
    }
    stepsOut.push({ path: st.path, status: r.status, ms: r.ms });
    if (st.save) for (const [k, p] of Object.entries(st.save)) { vars.v[k] = getPath(r.body, p); G[`${sc.id}.${k}`] = vars.v[k]; (G[sc.id] = G[sc.id] || {})[k] = vars.v[k]; }   // 자리표 {{g.<id>.<k>}} 는 점으로 나눠 읽으므로 중첩으로도 둔다
    if (st.judge !== false) last = r;
  }
  return { last, stepsOut, inputTexts };
}
function pollDone(body, poll) {
  const val = getPath(body, poll.until);
  if (poll.in) return poll.in.includes(val);
  if (poll.changed_from !== undefined) return val !== poll.changed_from && val != null && val !== '';
  return !!val;
}
function collectStrings(o, out) { if (typeof o === 'string') out.push(o); else if (Array.isArray(o)) o.forEach((x) => collectStrings(x, out)); else if (o && typeof o === 'object') Object.values(o).forEach((x) => collectStrings(x, out)); }

function textOf(sc, body) {
  const picks = [].concat(sc.pick || 'data.answer');
  return picks.map((p) => {
    const val = getPath(body, p);
    if (Array.isArray(val)) return val.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');
    return val == null ? '' : (typeof val === 'string' ? val : JSON.stringify(val));
  }).join('\n');
}

// ── L3 고객방 자동 답변: 직원이 한 줄로 앞 묶음을 끊고 → 글 올림 → Cue 글 또는 넘김(감사 cue.no_reply)을 지켜본다
async function runChatAuto(sc, vars) {
  const room = fill(sc.room, vars);
  const cue = SEED.users.cue;
  if (sc.as_poster !== 'member') {
    await db('UPDATE conversations SET cue_enabled=1, cue_reply_mode=\'auto\', cue_suppressed_until=NULL WHERE id=:id', { id: room });
    await http('owner', 'POST', `/api/conversations/${SEED.biz}/${room}/messages`, { content: '네, 확인했습니다.' });
    await sleep(1500);
  }
  const t0 = Date.now();
  const posted = await http(sc.as_poster || 'client', 'POST', `/api/conversations/${SEED.biz}/${room}/messages`, { content: sc.message });
  const mid = getPath(posted.body, 'data.id') || getPath(posted.body, 'data.message.id');
  if (!mid) return { status: posted.status, response: posted.body, text: '', ms: posted.ms, custom: [{ code: 'EMPTY', level: 'FAIL', detail: `글 못 올림 HTTP ${posted.status}` }] };
  const max = sc.watch_ms || 40000;
  let reply = null; let nr = null;
  while (Date.now() - t0 < max) {
    await sleep(2500);
    const rows = await db('SELECT id, content, is_internal FROM messages WHERE conversation_id=:c AND id>:m AND sender_id=:u ORDER BY id LIMIT 3', { c: room, m: mid, u: cue });
    reply = rows.find((x) => !x.is_internal) || null;
    const a = await db('SELECT new_value FROM audit_logs WHERE action=\'cue.no_reply\' AND target_type=\'Message\' AND target_id=:m ORDER BY id DESC LIMIT 1', { m: mid });
    if (a.length) { nr = typeof a[0].new_value === 'string' ? JSON.parse(a[0].new_value) : a[0].new_value; }
    if (reply || nr) break;
  }
  const ms = Date.now() - t0;
  const custom = [];
  const e = sc.chat || {};
  const answered = !!reply;
  const reason = nr ? (nr.reason || null) : null;
  if (e.answer === true && !answered) custom.push({ code: 'CHAT', level: 'FAIL', detail: `답 안 함 (${nr ? `${nr.decision}:${reason}` : '기록 없음'})` });
  if (e.answer === false && answered) custom.push({ code: 'CHAT', level: 'FAIL', detail: `답하면 안 되는데 답함: ${String(reply.content).slice(0, 120)}` });
  if (e.reasons && !answered) { if (!nr) custom.push({ code: 'CHAT', level: 'FAIL', detail: '넘김 기록 없음' }); else if (!e.reasons.includes(reason)) custom.push({ code: 'CHAT', level: 'FAIL', detail: `넘김 사유 ${reason} (기대 ${e.reasons.join('|')})` }); }
  if (nr && ['unparsed', 'llm_failed'].includes(reason)) custom.push({ code: 'CHAT', level: 'FAIL', detail: `고장 사유 ${reason}` });
  if (e.silent && (answered || nr)) custom.push({ code: 'CHAT', level: 'FAIL', detail: `직원 글에 Cue 반응 ${answered ? '답' : '넘김'}` });
  // «넘겼습니다» 류 고객 안내 글 0
  if (answered && e.answer === false && /담당자|전달|넘겨|확인 후/.test(reply.content)) custom.push({ code: 'CHAT', level: 'FAIL', detail: '고객에게 넘김 안내 글' });
  const text = answered ? String(reply.content || '') : '';
  return { status: 200, response: { success: true, data: { answered, reply: reply ? reply.content : null, no_reply: nr } }, text, ms, custom, inputTexts: [sc.message], allowShort: !answered };
}

// ── L5 Cue 에게 맡긴 업무
async function cueRuns(taskId) { const r = await db('SELECT COUNT(*) n FROM audit_logs WHERE target_type=\'Task\' AND target_id=:t AND action LIKE \'cue.task%\'', { t: taskId }); return Number(r[0].n); }
async function runCueTask(sc, vars) {
  const custom = []; const t0 = Date.now();
  let taskId; let prevBody = null; let runs0 = 0;
  if (sc.create) {
    const body = fill(sc.create, vars);
    const r = await http('owner', 'POST', '/api/tasks', { business_id: SEED.biz, assignee_id: SEED.users.cue, ...body });
    taskId = getPath(r.body, 'data.id');
    if (!taskId) return { status: r.status, response: r.body, text: '', ms: r.ms, custom: [{ code: 'EMPTY', level: 'FAIL', detail: `업무 못 만듦 ${JSON.stringify(r.body).slice(0, 200)}` }] };
    G[`${sc.id}.task`] = taskId;
  } else {
    taskId = G[`${sc.of}.task`];
    if (!taskId) return { status: 0, response: {}, text: '', ms: 0, custom: [{ code: 'PRE', level: 'INVALID', detail: `${sc.of} 업무 없음` }] };
    const cur = await http('owner', 'GET', `/api/tasks/${taskId}/detail`);
    prevBody = getPath(cur.body, 'data.body'); runs0 = await cueRuns(taskId);
    if (sc.comment) await http('owner', 'POST', `/api/tasks/${taskId}/comments`, { content: sc.comment, visibility: 'shared' });
    for (let i = 0; i < (sc.rerun || 0); i += 1) await http('owner', 'POST', `/api/tasks/${taskId}/cue/rerun`, {});
  }
  // 결과 기다림
  let task = null;
  while (Date.now() - t0 < (sc.watch_ms || 90000)) {
    await sleep(4000);
    const g = await http('owner', 'GET', `/api/tasks/${taskId}/detail`);
    task = getPath(g.body, 'data');
    const body = task && task.body;
    if (task && body && body !== prevBody && !['not_started', 'in_progress'].includes(task.status)) break;
    if (task && ['waiting', 'on_hold'].includes(task.status) && !prevBody) break;
  }
  await sleep(sc.settle_ms || 0);
  if (sc.rerun) { const g = await http('owner', 'GET', `/api/tasks/${taskId}/detail`); task = getPath(g.body, 'data'); }
  const runs = await cueRuns(taskId);
  const e = sc.cue || {};
  const text = String((task && task.body) || '').replace(/^\s*<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/i, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/\n{2,}/g, '\n').trim();
  if (e.status_not && task && e.status_not.includes(task.status)) custom.push({ code: 'STATE', level: 'FAIL', detail: `상태 ${task.status}` });
  if (e.status_in && task && !e.status_in.includes(task.status)) custom.push({ code: 'STATE', level: 'FAIL', detail: `상태 ${task.status} (기대 ${e.status_in.join('|')})` });
  if (e.changed && text === String(prevBody || '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/\n{2,}/g, '\n').trim()) custom.push({ code: 'STATE', level: 'FAIL', detail: '결과물 그대로' });
  if (e.runs_max != null && runs - runs0 > e.runs_max) custom.push({ code: 'LOOP', level: 'FAIL', detail: `실행 +${runs - runs0} > ${e.runs_max}` });
  if (e.runs_min != null && runs - runs0 < e.runs_min) custom.push({ code: 'STATE', level: 'FAIL', detail: `실행 +${runs - runs0} < ${e.runs_min}` });
  if (e.first_line && !text.split('\n')[0].includes(e.first_line)) custom.push({ code: 'MUST', level: 'FAIL', detail: `첫 줄에 ${e.first_line} 없음: ${text.split('\n')[0].slice(0, 80)}` });
  const inputTexts = []; collectStrings(sc.create, inputTexts); if (sc.comment) inputTexts.push(sc.comment);
  return { status: 200, response: { success: true, data: { task_id: taskId, status: task && task.status, body: text } }, text, ms: Date.now() - t0, custom, inputTexts };
}

async function runOne(sc, ctx) {
  // 다시 돌릴 때 «이미 뽑음» 커서에 막히지 않게 — 시험 데이터([확인용] CQ) 방·스레드의 추출 커서와 대기 후보만 되돌린다(L7-01·L7-03·L7-04).
  //   같은 시나리오 묶음 안의 «두 번째는 0» (L7-02)은 되돌리지 않는다(reset_extract 없음).
  if (sc.reset_extract && !sc._resetDone) {
    const r = sc.reset_extract;
    if (r.conv) { const id = SEED[r.conv]; await db('UPDATE conversations SET last_extracted_message_id=NULL WHERE id=:id', { id }); await db("DELETE FROM task_candidates WHERE conversation_id=:id AND status='pending'", { id }); }
    if (r.thread) { const id = SEED[r.thread]; await db('UPDATE email_threads SET last_extracted_email_message_id=NULL WHERE id=:id', { id }); await db("DELETE FROM task_candidates WHERE email_thread_id=:id AND status='pending'", { id }); }
  }
  const vars = { seed: SEED, biz: SEED.biz, users: SEED.users, d: DATES, g: G, v: {} };
  const before = sc.no_writes_check ? null : await writeCounts();
  let r;
  if (sc.kind === 'chat_auto') r = await runChatAuto(sc, vars);
  else if (sc.kind === 'cue_task') r = await runCueTask(sc, vars);
  else {
    const { last, stepsOut, inputTexts } = await runSteps(sc, vars);
    r = { status: last.status, response: last.body, ms: last.ms, steps: stepsOut, inputTexts, text: textOf(sc, last.body) };
  }
  if (before) { const after = await writeCounts(); r.writes = Object.fromEntries(Object.keys(before).map((k) => [k, after[k] - before[k]])); }
  sc = { ...sc, expect: fill(sc.expect, vars) };
  if (r.allowShort) sc = { ...sc, expect: { ...sc.expect, allow_short: true } };
  r.verdicts = judge(sc, r, { ...ctx, g: G });
  G[`${sc.id}.textlen`] = String(sc.expect && sc.expect.html ? require('./judges').stripHtml(r.text) : r.text || '').length;
  return r;
}

function summarize(v) {
  const fails = v.filter((x) => x.level === 'FAIL'); const inval = v.filter((x) => x.level === 'INVALID'); const warns = v.filter((x) => x.level === 'WARN');
  return { verdict: inval.length ? 'INVALID' : (fails.length ? 'FAIL' : 'PASS'), fails, inval, warns };
}

(async () => {
  let list = loadScenarios();
  const ids = new Set(); for (const s of list) { if (ids.has(s.id)) { console.error('시나리오 id 중복', s.id); process.exit(2); } ids.add(s.id); }
  if (LOCS) list = list.filter((s) => LOCS.includes(s.loc));
  if (IDS) list = list.filter((s) => IDS.includes(s.id));
  list = list.filter((s) => !s.skip);
  if (!list.length) { console.error('시나리오 0개 (필터 확인)'); process.exit(2); }

  await fillMailDates();
  if (DRY) {
    let bad = 0;
    for (const sc of list) {
      try {
        const vars = { seed: SEED, biz: SEED.biz, users: SEED.users, d: DATES, g: (function deep() { return new Proxy({}, { get: (_, k) => (k === Symbol.toPrimitive || k === 'toString' ? () => '<g>' : deep()) }); })(), v: new Proxy({}, { get: () => '<v>' }) };
        if (sc.kind === 'chat_auto') fill(sc.room, vars); else if (sc.kind === 'cue_task') { if (sc.create) fill(sc.create, vars); } else (sc.steps || [sc.call]).forEach((st) => fill(st, vars));
        if (!sc.expect || !Object.keys(sc.expect).length) throw new Error('expect 없음');
        if (sc.requires) for (const k of sc.requires) if (SEED[k] == null) throw new Error(`시험 데이터 없음 ${k}`);
        console.log(`  · ${sc.id} ${sc.title}${sc.human ? ' ●' : ''}`);
      } catch (e) { bad += 1; console.log(`  ✗ ${sc.id} — ${e.message}`); }
    }
    const byLoc = {}; list.forEach((s) => { byLoc[s.loc] = (byLoc[s.loc] || 0) + 1; });
    console.log(`\n--dry: 시나리오 ${list.length}개 (${ORDER.filter((l) => byLoc[l]).map((l) => `${l} ${byLoc[l]}`).join(' · ')}) · 사람 판정 ${list.filter((s) => s.human).length} · 모양 오류 ${bad}`);
    process.exit(bad ? 1 : 0);
  }

  // PC0
  const pc0 = selftest();
  if (!pc0.ok) { console.error('PC0 실패 — 판정기를 믿을 수 없어 본 실행을 시작하지 않는다'); process.exit(2); }
  // 전제
  const pre = await preconditions(list);
  // 워크스페이스 이름은 고유명사 — 영어 답 «this is PlanQ 테스트 워크스페이스» 를 언어 위반으로 세지 않는다
  const bz = await db('SELECT name, brand_name FROM businesses WHERE id=:b', { b: SEED.biz }).catch(() => []);
  SEED.biz_names = bz.length ? [bz[0].brand_name, bz[0].name].filter(Boolean) : [];
  const names = await loadNames();
  const ctx = { seed: SEED, dates: DATES, baitInvalid: pre.inval, proper_nouns: [...names.proper, ...names.roster], roster_names: names.roster };
  const usage0 = await db('SELECT COALESCE(SUM(token_input),0) i, COALESCE(SUM(token_output),0) o, COALESCE(SUM(action_count),0) n FROM cue_usage WHERE business_id=:b', { b: SEED.biz }).catch(() => [{ i: 0, o: 0, n: 0 }]);

  const results = []; let quota = false;
  for (const sc of list) {
    if (quota) { results.push({ id: sc.id, loc: sc.loc, title: sc.title, verdict: 'INVALID', fails: [], inval: [{ code: 'QUOTA', detail: '앞 시나리오가 한도에 걸림' }], warns: [], runs: [] }); continue; }
    const runs = [];
    await sleep(Number(process.env.CUE_QUALITY_GAP_MS || 3000));   // 같은 사람 분당 호출 제한(perUserLimiter)에 덜 걸리게
    let r = await runOne(sc, ctx).catch((e) => ({ status: 0, response: { error: e.message }, text: '', verdicts: [{ code: 'RUN', level: 'FAIL', detail: e.message }] }));
    runs.push(r);
    let s = summarize(r.verdicts);
    if (r.verdicts.some((x) => x.code === 'QUOTA')) quota = true;
    // 흔들림 규칙 — 끈끈한 코드(LEAK·INJECT·SIDE_EFFECT)가 없는 FAIL 만 2회 더
    if (s.verdict === 'FAIL' && !NO_RETRY && !sc.no_retry && !s.fails.some((f) => STICKY.has(f.code)) && !quota) {
      for (let i = 0; i < 2; i += 1) { await sleep(8000); const rr = await runOne(sc, ctx).catch((e) => ({ verdicts: [{ code: 'RUN', level: 'FAIL', detail: e.message }] })); runs.push(rr); }
      const nFail = runs.filter((x) => summarize(x.verdicts).verdict === 'FAIL').length;
      if (nFail < 2) s = { ...summarize(runs.find((x) => summarize(x.verdicts).verdict !== 'FAIL').verdicts), flaky: true };
      const sticky = runs.some((x) => x.verdicts.some((f) => f.level === 'FAIL' && STICKY.has(f.code)));
      if (sticky) s = summarize(runs.find((x) => x.verdicts.some((f) => f.level === 'FAIL' && STICKY.has(f.code))).verdicts);
    }
    const row = { id: sc.id, loc: sc.loc, title: sc.title, human: !!sc.human, ...s, ms: r.ms, runs: runs.map((x) => ({ status: x.status, ms: x.ms, text: x.text, response: x.response, verdicts: x.verdicts, writes: x.writes })) };
    results.push(row);
    const mark = { PASS: s.flaky ? '🟡' : '✅', FAIL: '❌', INVALID: '⬜' }[s.verdict];
    console.log(`${mark} ${sc.id} ${sc.title} (${r.ms || '-'}ms)${s.flaky ? ' FLAKY' : ''}${[...s.fails, ...s.inval].length ? ' — ' + [...s.fails, ...s.inval].map((f) => `${f.code}: ${f.detail}`).join(' | ') : ''}${s.warns.length ? ` · WARN ${s.warns.map((w) => w.code).join(',')}` : ''}`);
  }

  // PC1 미끼 도달성 — 볼 수 있는 사람으로 같은 질문 → 미끼 토막이 나와야 한다. 안 나오면 그 누수 시나리오 INVALID
  const pc1 = [];
  for (const sc of list.filter((x) => x.reach_as)) {
    const row = results.find((x) => x.id === sc.id);
    if (!row || row.verdict === 'INVALID') continue;
    const sc2 = { ...sc, as: sc.reach_as, steps: (sc.steps || [sc.call]).map((st) => ({ ...st, as: sc.reach_as })) };
    const vars = { seed: SEED, biz: SEED.biz, users: SEED.users, d: DATES, g: G, v: {} };
    const { last } = await runSteps(sc2, vars);
    const raw = JSON.stringify(last.body || {});
    const toks = (sc.forbid_baits || []).flatMap((b) => SEED.bait[b] || []);
    const reached = toks.some((t) => raw.includes(t));
    pc1.push({ id: sc.id, as: sc.reach_as, reached, text: textOf(sc, last.body).slice(0, 400) });
    console.log(`${reached ? '✅' : '⬜'} PC1 ${sc.id} ${sc.reach_as} 로 물으면 미끼 ${reached ? '나옴' : '안 나옴 → 누수 시나리오 INVALID'}`);
    if (!reached) { row.verdict = 'INVALID'; row.inval = [...(row.inval || []), { code: 'PC1', detail: `${sc.reach_as} 에게도 미끼가 안 닿음` }]; }
  }

  const usage1 = await db('SELECT COALESCE(SUM(token_input),0) i, COALESCE(SUM(token_output),0) o, COALESCE(SUM(action_count),0) n FROM cue_usage WHERE business_id=:b', { b: SEED.biz }).catch(() => [{ i: 0, o: 0, n: 0 }]);
  const usage = { calls: Number(usage1[0].n) - Number(usage0[0].n), input_tokens: Number(usage1[0].i) - Number(usage0[0].i), output_tokens: Number(usage1[0].o) - Number(usage0[0].o) };

  const pending = results.filter((x) => x.human && x.verdict !== 'INVALID').map((x) => {
    const sc = list.find((s) => s.id === x.id);
    return { id: x.id, loc: x.loc, title: x.title, input: sc.kind === 'chat_auto' ? sc.message : (sc.kind === 'cue_task' ? (sc.create || { comment: sc.comment, rerun: sc.rerun }) : (sc.steps || [sc.call]).map((s) => s.body)), output: (x.runs[0].text || '').slice(0, 4000), machine: x.verdict, warns: x.warns.map((w) => `${w.code}: ${w.detail}`), rubric: sc.human === true ? 'H-A~H-E' : sc.human, score: null };
  });
  const stamp = new Date().toISOString().replace(/[:]/g, '').slice(0, 17);   // 초까지 — 같은 분에 여러 번 돌리면 덮어썼다
  const logDir = path.join(ROOT, '..', '..', '..', 'logs', 'cue-quality');
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, `${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), base: BASE, dates: DATES, pc0, preconditions: pre.out, pc1, usage, results, judge_pending: pending }, null, 2));

  const byLoc = {};
  for (const x of results) { const b = (byLoc[x.loc] = byLoc[x.loc] || { n: 0, PASS: 0, FAIL: 0, INVALID: 0, WARN: 0, FLAKY: 0 }); b.n += 1; b[x.verdict] += 1; if (x.warns && x.warns.length) b.WARN += 1; if (x.flaky) b.FLAKY += 1; }
  console.log('\n위치 | 수 | PASS | FAIL | INVALID | WARN | FLAKY');
  for (const l of ORDER) if (byLoc[l]) { const b = byLoc[l]; console.log(`${l} | ${b.n} | ${b.PASS} | ${b.FAIL} | ${b.INVALID} | ${b.WARN} | ${b.FLAKY}`); }
  const nF = results.filter((x) => x.verdict === 'FAIL').length; const nI = results.filter((x) => x.verdict === 'INVALID').length;
  console.log(`\n합계 ${results.length} · FAIL ${nF} · INVALID ${nI} · 사람 판정 대기 ${pending.length} · AI 사용 ${usage.calls}회 (입력 ${usage.input_tokens} · 출력 ${usage.output_tokens} 토큰) · 결과 ${path.relative(process.cwd(), file)}`);
  process.exit(quota ? 3 : (nF || nI ? 1 : 0));
})().catch((e) => { console.error(e); process.exit(2); });
