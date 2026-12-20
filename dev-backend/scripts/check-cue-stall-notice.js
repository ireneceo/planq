#!/usr/bin/env node
// Cue 가 맡긴 업무를 진행하지 못했을 때 «안내가 남는다» — 회귀 검사 (2026-12-20 · docs/CUE_TASK_STALL_NOTICE_DESIGN.md)
//   실 HTTP(3003) + dev DB. AI 호출 0(재료 없음·권한 거부는 AI 앞에서 끝난다). ws 6 [확인용] 업무를 만든다(7일 정리에 맡김).
//   ① 재료 없음(L5-05 와 같은 경로): 종 1통 · stall 감사 1 · 메일 0 · 상태 그대로 · 패널 사유 코드 · 원문 detail 없음
//      → [다시 실행] 422 group · 알림 그대로 1 · 담당 바꿨다 되돌려도(재배정 트리거) 24시간 중복 막기로 1
//   ② 권한 거부(요청자 = AI): cue_kind 없음에도 패널 · 사유 principal · 받는 사람 = 부른 사람(내부) · [다시 실행] 이 not_a_cue_task 아님
//   ③ 한도 묶음: 워크스페이스당 24시간 1통(직접 호출 두 번 — 두 번째는 dedupe)
//   ④ 고객 응답에 cue_meta 없음
//   양성 대조: CUE_STALL_PC=1 이면 실행기의 알림 호출을 끈 상태로 본다 → ① 이 FAIL 이어야 한다(손으로 되돌린 뒤 돌린다 — 이 스크립트는 코드를 바꾸지 않는다).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.NODE_ENV === 'production') { console.error('운영에서 돌리지 않는다'); process.exit(2); }
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');

const BASE = 'http://127.0.0.1:3003';
const tok = (id) => jwt.sign({ userId: id }, process.env.JWT_SECRET, { expiresIn: '30m' });
const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
const one = async (sql, rep) => (await q(sql, rep))[0] || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let BIZ;
async function http(uid, method, p, body) {
  const r = await fetch(BASE + p, { method, headers: { Authorization: `Bearer ${tok(uid)}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, body: j };
}
let pass = 0; let fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass += 1; console.log(`  ✓ ${name}`); } else { fail += 1; console.log(`  ✗ ${name} ${detail}`); }
}
const notices = (taskId, userId) => one(`SELECT COUNT(*) n FROM notifications WHERE entity_type='task' AND entity_id=:t ${userId ? 'AND user_id=:u' : ''} AND link LIKE '%task=%'`, { t: taskId, u: userId }).then((r) => Number(r.n));
const stallNotices = (taskId) => q("SELECT user_id, title, body FROM notifications WHERE entity_type='task' AND entity_id=:t ORDER BY id", { t: taskId });
const audits = (taskId, action) => one('SELECT COUNT(*) n FROM audit_logs WHERE target_type=\'Task\' AND target_id=:t AND action=:a', { t: taskId, a: action }).then((r) => Number(r.n));
async function waitAudit(taskId, actions, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const r = await one(`SELECT COUNT(*) n FROM audit_logs WHERE target_type='Task' AND target_id=:t AND action IN (:a)`, { t: taskId, a: actions });
    if (Number(r.n) > 0) return true;
    await sleep(700);
  }
  return false;
}

(async () => {
  const biz = await one("SELECT id, cue_user_id, owner_id FROM businesses WHERE slug='planq-test'");
  BIZ = biz.id; const CUE = biz.cue_user_id;
  const uid = async (e) => (await one('SELECT id FROM users WHERE email=:e', { e })).id;
  const OWNER = await uid('owner@test.planq.kr'); const M1 = await uid('member1@test.planq.kr'); const CLIENT = await uid('client@test.planq.kr');
  const stamp = new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '');

  // ① 재료 없음 — member1 이 Cue 에게 «요약» 업무(설명·본문 없음)
  console.log('① 재료 없음 (L5-05 경로)');
  const t0 = new Date();
  const c1 = await http(M1, 'POST', '/api/tasks', { business_id: BIZ, assignee_id: CUE, title: `[확인용] CQ 빈 업무 요약 ${stamp}` });
  const T1 = c1.body?.data?.id;
  check('업무 만듦', !!T1, JSON.stringify(c1.body).slice(0, 200));
  if (!T1) { await sequelize.close(); process.exit(1); }
  await waitAudit(T1, ['cue.task_skipped']);
  await sleep(1500);
  check('감사 cue.task_skipped(no_content) ≥1', (await one("SELECT COUNT(*) n FROM audit_logs WHERE target_type='Task' AND target_id=:t AND action='cue.task_skipped' AND JSON_EXTRACT(new_value,'$.reason')='no_content_to_summarize'", { t: T1 })).n >= 1);
  const n1 = await notices(T1, M1);
  check('member1 종 알림 정확히 1건', n1 === 1, `= ${n1}`);
  const rows1 = await stallNotices(T1);
  check('알림 제목·본문에 영문 사유 코드·Error 없음', rows1.every((r) => !/no_content|Error|_/.test(`${r.title} ${r.body}`)), JSON.stringify(rows1));
  check('다른 사람(대표)에게는 안 감', (await notices(T1, OWNER)) === 0);
  check('cue.stall_notified 1행', (await audits(T1, 'cue.stall_notified')) === 1);
  const mails = await one("SELECT COUNT(*) n FROM email_logs WHERE created_at >= :t AND (related_entity_type='task' AND related_entity_id=:id OR subject LIKE :s)", { t: t0, id: T1, s: `%빈 업무 요약 ${stamp}%` });
  check('메일 0', Number(mails.n) === 0, `= ${mails.n}`);
  const d1 = await http(M1, 'GET', `/api/tasks/${T1}/detail`);
  check('상태 그대로(not_started)', d1.body?.data?.status === 'not_started', d1.body?.data?.status);
  const ev1 = d1.body?.data?.cue_meta?.last_event;
  check('패널 사유 코드 no_content_to_summarize', ev1?.reason_code === 'no_content_to_summarize', JSON.stringify(ev1));
  check('패널에 원문 detail 키 없음', ev1 && !('detail' in ev1));

  const rr = await http(M1, 'POST', `/api/tasks/${T1}/cue/rerun`);
  check('[다시 실행] 422 + group no_content', rr.status === 422 && rr.body?.group === 'no_content', `${rr.status} ${JSON.stringify(rr.body)}`);
  // 재배정 트리거(담당 → 나 → Cue) — 같은 묶음 24시간 안이라 알림이 늘면 안 된다
  const skipped0 = await audits(T1, 'cue.task_skipped');
  const p1 = await http(M1, 'PUT', `/api/tasks/by-business/${BIZ}/${T1}`, { assignee_id: M1 });
  const p2 = await http(M1, 'PUT', `/api/tasks/by-business/${BIZ}/${T1}`, { assignee_id: CUE });
  check('재배정 PUT 두 번 200', p1.status === 200 && p2.status === 200, `${p1.status} ${p2.status} ${JSON.stringify(p2.body).slice(0, 160)}`);
  await sleep(3000);
  check('재배정이 실행기를 다시 돌림(건너뜀 +1 이상 — 중복 막기를 실제로 지남)', (await audits(T1, 'cue.task_skipped')) > skipped0);
  const n1b = await notices(T1, M1);
  check('다시 실행·재배정 뒤에도 알림 1건(중복 막기)', n1b === 1, `= ${n1b}`);
  check('stall_notified 여전히 1행', (await audits(T1, 'cue.stall_notified')) === 1);

  // ② 권한 거부 — 요청자를 Cue 계정으로(AI 가 AI 에게 위임 = principal_is_ai)
  console.log('② 권한 거부');
  const c2 = await http(OWNER, 'POST', '/api/tasks', { business_id: BIZ, assignee_id: OWNER, title: `[확인용] CQ 거부 경로 ${stamp}`, description: '권한 거부 시험' });
  const T2 = c2.body?.data?.id;
  check('업무 만듦', !!T2);
  await q('UPDATE tasks SET request_by_user_id=:c WHERE id=:t', { c: CUE, t: T2 });
  const p3 = await http(OWNER, 'PUT', `/api/tasks/by-business/${BIZ}/${T2}`, { assignee_id: CUE });
  check('담당 → Cue PUT 200', p3.status === 200, `${p3.status} ${JSON.stringify(p3.body).slice(0, 160)}`);
  await waitAudit(T2, ['cue.task_denied']);
  await sleep(1500);
  const d2 = await http(OWNER, 'GET', `/api/tasks/${T2}/detail`);
  check('cue_kind 없음', !d2.body?.data?.cue_kind);
  check('그래도 패널(cue_meta) 있음 · 사유 principal', d2.body?.data?.cue_meta?.last_event?.group === 'principal', JSON.stringify(d2.body?.data?.cue_meta?.last_event));
  check('부른 사람(대표·내부)에게 1건', (await notices(T2, OWNER)) === 1);
  check('Cue(AI)에게는 0건', (await notices(T2, CUE)) === 0);
  const rr2 = await http(OWNER, 'POST', `/api/tasks/${T2}/cue/rerun`);
  check('[다시 실행] 이 not_a_cue_task(400) 아님 → 422 principal', rr2.status === 422 && rr2.body?.group === 'principal', `${rr2.status} ${JSON.stringify(rr2.body)}`);

  // ③ 한도 묶음 — 워크스페이스당 24시간 1통
  console.log('③ 한도 묶음');
  const { reportStall } = require('../services/cueTaskNotice');
  const tA = await one('SELECT * FROM tasks WHERE id=:t', { t: T1 });
  const tB = await one('SELECT * FROM tasks WHERE id=:t', { t: T2 });
  const r1 = await reportStall({ task: tA, reason: 'usage_limit_exceeded', triggeredBy: M1, principalId: M1, cueUserId: CUE });
  const r2 = await reportStall({ task: tB, reason: 'usage_limit_exceeded', triggeredBy: OWNER, principalId: OWNER, cueUserId: CUE });
  check('첫 호출 = 보냄 또는 24시간 안 이미 보냄', r1.notified || r1.skipped === 'dedupe_24h', JSON.stringify(r1));
  check('다른 업무 두 번째 호출 = dedupe_24h', r2.skipped === 'dedupe_24h', JSON.stringify(r2));
  const r3 = await reportStall({ task: tA, reason: 'assignee_not_cue' });
  check('해당 없음 묶음은 안 보냄', !r3.notified && r3.skipped === 'silent_group');
  const r4 = await reportStall({ task: tA, reason: 'no_content_to_summarize', silent: true });
  check('silent 호출은 안 보냄', !r4.notified && r4.skipped === 'silent_call');

  // ④ 고객 응답
  console.log('④ 고객 응답');
  const dc = await http(CLIENT, 'GET', `/api/tasks/${T1}/detail`);
  check('고객 응답에 cue_meta 없음(403 포함)', dc.status !== 200 || !('cue_meta' in (dc.body?.data || {})), `${dc.status}`);

  console.log(`\n결과: PASS ${pass} · FAIL ${fail}`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await sequelize.close().catch(() => {}); process.exit(1); });
