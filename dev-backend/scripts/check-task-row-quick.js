#!/usr/bin/env node
// 목록에서 «요청 확인» · 진행 없이 «확인 요청» 회귀 — 실제 HTTP(3003) + dev DB (docs/TASK_ROW_QUICK_REVIEW_DESIGN.md)
// Irene 2026-12-19 «요청확인이 오면 … 확인했다는 체크 … 진행안했어도 확인요청» → «권고대로». 화면 판정표는 scripts/check-row-quick-action.js.
// 시험 계정(owner·member2, ws 6) · 만든 업무는 끝에 지운다(--keep 이면 남김). 사용: node scripts/check-task-row-quick.js [--keep]
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const KEEP = process.argv.includes('--keep');
const WS = 6;
let fail = 0; let pass = 0;
const made = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

(async () => {
  const owner = await login('owner', WS);
  const m2 = await login('member2', WS);
  const since = new Date(Date.now() - 1000);
  try {
    let s; let j;
    // ── 1. 요청 업무(owner → member2) — 행 «요청 확인» 대상 ──
    [s, j] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: '[확인용] 목록에서 요청 확인·확인요청', assignee_id: m2.id, due_date: today(), as_request: true });
    if (s !== 200 && s !== 201) throw new Error(`task ${s} ${JSON.stringify(j)}`);
    const T = j.data.id; made.push(T);
    let wk = (await api(m2.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`))[1]?.data;
    let wt = (wk?.tasks || []).find((x) => x.id === T);
    check('1 담당자 내 업무 목록에 있음 + 판정 칸(source·request_by·request_ack_at·reviewer_count)', !!wt && 'source' in wt && wt.request_by_user_id === owner.id && wt.request_ack_at == null && Number(wt.reviewer_count) >= 1,
      JSON.stringify(wt && { source: wt.source, rb: wt.request_by_user_id, ack: wt.request_ack_at, rc: wt.reviewer_count, st: wt.status }));
    const st0 = wt && wt.status;

    // ── 2. 요청 확인 ──
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T}/ack`);
    check('2 담당자 요청 확인 200', s === 200, `${s} ${JSON.stringify(j)}`);
    wk = (await api(m2.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`))[1]?.data;
    wt = (wk?.tasks || []).find((x) => x.id === T);
    check('2 재조회 — 확인 시각 있음 · 시작 전이면 진행대기', !!wt && !!wt.request_ack_at && (st0 !== 'not_started' || wt.status === 'waiting'), JSON.stringify(wt && { st: wt.status, ack: wt.request_ack_at }));
    await sleep(800);
    const n = await M.Notification.count({ where: { user_id: owner.id, created_at: { [Op.gte]: since } } });
    check('2 요청자에게 알림 1건 이상', n >= 1, String(n));
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T}/ack`);
    check('2 두 번 확인 — 거절(already_acked)', s >= 400 && String(j?.message || '').startsWith('already_acked'), `${s} ${JSON.stringify(j)}`);
    [s, j] = await api(owner.tok, 'POST', `/api/tasks/${T}/ack`);
    check('2 담당자 아닌 사람 확인 — 403', s === 403, `${s} ${JSON.stringify(j)}`);

    // ── 3. 진행 없이 확인요청(진행대기 → 확인 중) + 남길 말 ──
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T}/submit-review`, { note: '[확인용] 목록에서 보낸 확인요청' });
    check('3 진행대기에서 확인요청 200', s === 200, `${s} ${JSON.stringify(j)}`);
    const t3 = await M.Task.findByPk(T);
    check('3 상태 reviewing', t3.status === 'reviewing', t3.status);
    const h = await M.TaskStatusHistory.findOne({ where: { task_id: T, event_type: 'review_submit' }, order: [['id', 'DESC']] });
    check('3 이력 — 진행 중을 거치지 않고 → 확인 중', h && h.from_status !== 'in_progress' && h.to_status === 'reviewing', h && `${h.from_status}→${h.to_status}`);
    const c = await M.TaskComment.count({ where: { task_id: T, content: '[확인용] 목록에서 보낸 확인요청' } });
    check('3 남길 말 = 댓글 1건', c === 1, String(c));
    const wf = (await api(m2.tok, 'GET', `/api/tasks/${T}/workflow`))[1]?.data;
    check('3 확인창이 읽는 컨펌자 이름', (wf?.reviewers || []).length >= 1 && wf.reviewers.every((r) => r.user && r.user.name), JSON.stringify((wf?.reviewers || []).map((r) => r.user && r.user.name)));

    // ── 4. 경계 — 컨펌자 0명 업무는 확인요청 거절 · 보류 중 거절 ──
    [s, j] = await api(m2.tok, 'POST', '/api/tasks', { business_id: WS, title: '[확인용] 컨펌자 없는 업무', assignee_id: m2.id, due_date: today() });
    const T2 = j.data.id; made.push(T2);
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T2}/submit-review`, {});
    check('4 컨펌자 0명 확인요청 — 거절', s >= 400 && String(j?.message || '').startsWith('no_reviewers'), `${s} ${JSON.stringify(j)}`);
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T2}/ack`);
    check('4 직접 만든 업무 확인 — 거절(not_required_for_manual)', s >= 400, `${s} ${JSON.stringify(j)}`);
  } catch (e) {
    check('예외', false, e.stack);
  } finally {
    if (!KEEP) {
      for (const id of made) {
        await M.TaskReviewer.destroy({ where: { task_id: id } });
        await M.TaskStatusHistory.destroy({ where: { task_id: id } });
        await M.TaskComment.destroy({ where: { task_id: id } });
        await M.Task.destroy({ where: { id } }).catch((e) => console.warn('task cleanup', e.message));
      }
    }
    console.log(`\n${pass} PASS · ${fail} FAIL`);
    await sequelize.close().catch(() => {});
    process.exit(fail ? 1 : 0);
  }
})();
