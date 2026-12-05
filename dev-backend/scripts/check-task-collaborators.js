#!/usr/bin/env node
// 업무 «함께 하는 사람» 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/TASK_COLLABORATORS_DESIGN.md 2.7)
//
// Irene 2026-12-05: «업무담당자가 2명 이상인 경우도 있는데 담당자가 추가될 방법은 없어?» → «권고대로»(대표 1 + 함께 N)
// 시험 계정(owner·member1·member2·client, ws 6) — dev-login 서명 코드(개발 .env DEV_LOGIN_SECRET).
// 만든 업무는 끝에 지운다(--keep 이면 «[확인용]» 업무 1건을 남긴다).
// 사용: node scripts/check-task-collaborators.js [--keep]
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
  const m1 = await login('member', WS);
  const m2 = await login('member2', WS);
  const client = await login('client', WS);
  const t0 = new Date(Date.now() - 1000);
  const mkTask = async (who, body) => {
    const [s, j] = await api(who.tok, 'POST', '/api/tasks', { business_id: WS, due_date: today(), ...body });
    if (s !== 200 && s !== 201) throw new Error(`create ${s} ${JSON.stringify(j)}`);
    made.push(j.data.id); return j.data.id;
  };
  const wf = async (who, id) => (await api(who.tok, 'GET', `/api/tasks/${id}/workflow`))[1]?.data;
  const addC = (who, id, uid) => api(who.tok, 'POST', `/api/tasks/${id}/collaborators`, { user_id: uid });
  const myWeek = async (who) => (await api(who.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`))[1]?.data;
  try {
    // ── 준비: 대표 담당 member2, 작성 owner (배정 업무) ──
    const T = await mkTask(owner, { title: '[확인용] 함께 하는 사람 검사', assignee_id: m2.id });
    await api(m2.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { status: 'in_progress' });
    const before = await myWeek(m1);

    // ── 1. 권한 — 추가 ──
    let [s, j] = await addC(m1, T, m1.id);
    check('1 무관 멤버가 추가 403', s === 403, `${s}`);
    [s] = await addC(client, T, m1.id);
    check('1 고객이 추가 403/404', s === 403 || s === 404, `${s}`);
    const beforeM2 = await myWeek(m2);
    [s, j] = await addC(owner, T, m1.id);
    const afterM2 = await myWeek(m2);
    check('4 대표 담당 summary·목록 수 불변', JSON.stringify(beforeM2.summary) === JSON.stringify(afterM2.summary) && beforeM2.tasks.length === afterM2.tasks.length, JSON.stringify([beforeM2.summary, afterM2.summary, beforeM2.tasks.length, afterM2.tasks.length]));
    check('1 작성자(owner) 추가 200', s === 200 && j.data.role === 'collaborator', `${s} ${JSON.stringify(j)}`);
    let d = await wf(owner, T);
    check('1 workflow collaborators 1 · watchers 0', d.collaborators.length === 1 && d.collaborators[0].user_id === m1.id && d.watchers.length === 0, JSON.stringify([d.collaborators, d.watchers]));

    // ── 1. 함께 하는 사람이 못 하는 것 ──
    [s] = await api(m1.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { status: 'completed' });
    check('1 함께가 완료 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { title: 'x' });
    check('1 함께가 제목 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { due_date: today() });
    check('1 함께가 기간 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { body: '<p>x</p>' });
    check('1 함께가 결과물 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'PATCH', `/api/tasks/${T}/time`, { progress_percent: 50 });
    check('1 함께가 진행률 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'PATCH', `/api/tasks/${T}/time`, { actual_hours: 3 });
    check('1 함께가 업무 시간 403', s === 403, `${s}`);
    [s] = await api(m1.tok, 'POST', `/api/tasks/${T}/comments`, { content: '함께 하는 사람 댓글' });
    check('1 함께가 댓글 200', s === 200, `${s}`);
    [s] = await api(m1.tok, 'GET', `/api/tasks/${T}/detail`);
    check('1 함께가 상세 200', s === 200, `${s}`);

    // ── 1. 내 시간 ──
    [s, j] = await api(m1.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: 2.5 });
    d = await wf(owner, T);
    check('1 내 시간 200 · 재조회 2.5', s === 200 && d.collaborators[0].actual_hours === 2.5, `${s} ${JSON.stringify(d.collaborators)}`);
    check('1 대표 담당이 /me 시간 403', (await api(m2.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: 1 }))[0] === 403);
    check('1 owner 가 /me 시간 403', (await api(owner.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: 1 }))[0] === 403);
    check('1 음수 400', (await api(m1.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: -1 }))[0] === 400);
    check('1 문자 400', (await api(m1.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: 'abc' }))[0] === 400);
    check('1 1000 400', (await api(m1.tok, 'PUT', `/api/tasks/${T}/collaborators/me/hours`, { actual_hours: 1000 }))[0] === 400);

    // ── 2. 겹침 ──
    check('2 대표 담당 409', (await addC(owner, T, m2.id))[0] === 409);
    check('2 중복 409', (await addC(owner, T, m1.id))[0] === 409);
    [s] = await addC(owner, T, client.id);
    check('2 고객 400', s === 400, `${s}`);
    const cue = await M.BusinessMember.findOne({ where: { business_id: WS, role: 'ai' }, attributes: ['user_id'] });
    if (cue) check('2 AI 400', (await addC(owner, T, cue.user_id))[0] === 400);
    const otherWs = await sequelize.query(
      `SELECT bm.user_id FROM business_members bm WHERE bm.business_id <> ${WS} AND bm.removed_at IS NULL AND bm.user_id IS NOT NULL
         AND bm.user_id NOT IN (SELECT user_id FROM business_members WHERE business_id = ${WS} AND user_id IS NOT NULL) LIMIT 1`, { type: 'SELECT' });
    if (otherWs[0]) check('2 다른 워크스페이스 사람 400', (await addC(owner, T, otherWs[0].user_id))[0] === 400);
    [s] = await api(owner.tok, 'POST', `/api/tasks/${T}/watchers`, { user_id: m1.id });
    check('2 함께 → 참조로 409', s === 409, `${s}`);
    [s] = await api(owner.tok, 'DELETE', `/api/tasks/${T}/watchers/${m1.id}`);
    check('2 참조 DELETE 주소로 함께 행 404', s === 404, `${s}`);
    [s] = await addC(owner, T, owner.id);
    check('2 작성자 자신을 함께로 200', s === 200, `${s}`);
    [s] = await api(owner.tok, 'DELETE', `/api/tasks/${T}/collaborators/${owner.id}`);
    check('2 빼기 200', s === 200, `${s}`);
    // 참조 → 승격: 업무 T2(member2 작성·담당)에 owner 를 참조로 → 함께로
    const T2 = await mkTask(m2, { title: '[확인용] 함께 승격 검사', assignee_id: m2.id });
    [s] = await api(m2.tok, 'POST', `/api/tasks/${T2}/watchers`, { user_id: owner.id });
    [s, j] = await addC(m2, T2, owner.id);
    const rows = await M.TaskWatcher.findAll({ where: { task_id: T2 } });
    check('2 참조 → 함께 승격(행 1 · role collaborator)', s === 200 && rows.length === 1 && rows[0].role === 'collaborator', `${s} ${JSON.stringify(rows.map((r) => r.toJSON()))}`);
    // 11번째
    const cnt = await M.TaskWatcher.count({ where: { task_id: T, role: 'collaborator' } });
    const fillers = await M.User.findAll({ where: { id: { [Op.notIn]: [owner.id, m1.id, m2.id, client.id] } }, attributes: ['id'], limit: 10 - cnt, order: [['id', 'ASC']] });
    const fillerIds = fillers.map((u) => u.id);
    await M.TaskWatcher.bulkCreate(fillerIds.map((uid) => ({ task_id: T, user_id: uid, role: 'collaborator', added_by_user_id: owner.id })));
    const full = await M.TaskWatcher.count({ where: { task_id: T, role: 'collaborator' } });
    if (full >= 10) {
      check('2 11번째 400', (await addC(owner, T, owner.id))[1]?.message === 'too_many_collaborators');
    } else {
      // FK 로 가짜 사용자 행이 안 들어가면(정상) 이 항목은 건너뛴다 — 한도 판정은 코드 리뷰로
      console.log(`SKIP 2 11번째 — 가짜 행 못 넣음(${full})`);
    }
    await M.TaskWatcher.destroy({ where: { task_id: T, user_id: fillerIds } });

    // ── 3. 보기 — 나만 보기(L1) 업무 ──
    const T3 = await mkTask(m2, { title: '[확인용] 함께 L1 검사', assignee_id: m2.id, vlevel: 'L1' });
    const g0 = (await api(m1.tok, 'GET', `/api/tasks/${T3}/detail`))[0];
    await addC(m2, T3, m1.id);
    const g1 = (await api(m1.tok, 'GET', `/api/tasks/${T3}/detail`))[0];
    const [sR] = await api(m1.tok, 'DELETE', `/api/tasks/${T3}/collaborators/${m1.id}`);
    const g2 = (await api(m1.tok, 'GET', `/api/tasks/${T3}/detail`))[0];
    check('3 L1: 넣기 전 막힘 → 넣으면 200 → 본인 빠지면 막힘', g0 >= 403 && g1 === 200 && sR === 200 && g2 >= 403, `${g0} ${g1} ${sR} ${g2}`);

    // ── 4. 내 업무 ──
    const after = await myWeek(m1);
    const inList = (after.tasks || []).some((t) => t.id === T);
    check('4 my-week 에 함께 업무 포함', inList && !(before.tasks || []).some((t) => t.id === T));
    check('4 summary 불변(함께는 집계 밖)', JSON.stringify(before.summary) === JSON.stringify(after.summary), `${JSON.stringify(before.summary)} → ${JSON.stringify(after.summary)}`);
    const row = (after.tasks || []).find((t) => t.id === T);
    check('4 목록 행 watchers 에 role 있음 · 시간 없음', row && (row.watchers || []).some((w) => w.user_id === m1.id && w.role === 'collaborator') && !JSON.stringify(row.watchers).includes('actual_hours'), JSON.stringify(row?.watchers));
    [s, j] = await api(m1.tok, 'POST', '/api/tasks/priority/toggle', { business_id: WS, task_id: T });
    check('4 함께 행 우선순위 토글 400', s === 400 && j?.message === 'not_owner_of_priority', `${s} ${JSON.stringify(j)}`);
    // 날짜 없는 미착수는 안 든다 (대표 담당과 같은 선)
    const T4 = await mkTask(owner, { title: '[확인용] 함께 백로그', assignee_id: m2.id, due_date: null });
    await addC(owner, T4, m1.id);
    check('4 날짜 없는 미착수 제외', !((await myWeek(m1)).tasks || []).some((t) => t.id === T4));

    // ── 7. 알림 ──
    await api(m2.tok, 'POST', `/api/tasks/${T}/comments`, { content: '대표 담당 댓글' });
    await sleep(2000);
    const nCount = (uid, id) => M.Notification.count({ where: { user_id: uid, link: { [Op.like]: `%task=${id}` }, created_at: { [Op.gte]: t0 } } });
    const n1 = await nCount(m1.id, T);
    check('7 함께 하는 사람 알림: 추가 + 댓글 = 2', n1 === 2, `${n1}`);
    const nSelf = await M.Notification.count({ where: { user_id: m1.id, link: { [Op.like]: `%task=${T}` }, created_at: { [Op.gte]: t0 }, title: { [Op.like]: '%함께 하는 사람 댓글%' } } });
    check('7 자기 댓글로 자기 알림 0', nSelf === 0);

    // ── 5. 따라가기 — 담당을 함께 하는 사람으로 바꾸면 흡수 + 이력에 시간 ──
    [s] = await api(owner.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { assignee_id: m1.id });
    const left = await M.TaskWatcher.count({ where: { task_id: T, user_id: m1.id } });
    const hist = await M.TaskStatusHistory.findOne({ where: { task_id: T, event_type: 'collaborator_remove', target_user_id: m1.id }, order: [['id', 'DESC']] });
    check('5 담당 변경 → 함께 행 흡수 · 이력 hours=2.5', s === 200 && left === 0 && hist && /absorbed hours=2\.5/.test(hist.note || ''), `${s} ${left} ${hist?.note}`);
    // 복사본에는 따라가지 않는다
    await addC(m2, T2, m1.id).catch(() => null);
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T2}/copy`);
    if (s === 200 || s === 201) {
      const cid = j.data?.id; if (cid) made.push(cid);
      check('5 복사본 함께 0행', (await M.TaskWatcher.count({ where: { task_id: cid } })) === 0);
    } else check('5 복사 호출', false, `${s} ${JSON.stringify(j)}`);

    // ── 8. 고객 응답 — 고객 토큰 workflow 에 함께 칸 내용 없음 ──
    const [cs, cj] = await api(client.tok, 'GET', `/api/tasks/${T2}/workflow`);
    check('8 고객: 못 보거나 collaborators 빈 배열', cs >= 403 || ((cj.data.collaborators || []).length === 0 && !JSON.stringify(cj).includes('actual_hours')), `${cs}`);

    // ── 감사 ──
    const audits = await M.AuditLog.count({ where: { action: { [Op.in]: ['task.collaborator_add', 'task.collaborator_remove', 'task.collaborator_hours'] }, created_at: { [Op.gte]: t0 } } });
    check('감사 행 남음', audits >= 5, `${audits}`);

    if (KEEP) {
      // 확인할 곳용 — T2 를 남긴다(owner 함께 · member1 함께)
      made.splice(made.indexOf(T2), 1);
      console.log(`KEEP task ${T2}`);
    }
  } catch (e) {
    console.error(e); fail += 1;
  } finally {
    for (const id of made) {
      await M.TaskWatcher.destroy({ where: { task_id: id } }).catch(() => null);
      await M.Task.destroy({ where: { id }, force: true }).catch((e) => console.warn('cleanup', id, e.message));
    }
    console.log(`\n${pass} PASS / ${fail} FAIL`);
    await sequelize.close();
    process.exit(fail ? 1 : 0);
  }
})();
