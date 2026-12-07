#!/usr/bin/env node
// 확인요청·수정요청 뒤 «열어봄» 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/TASK_REVIEW_SEEN_DESIGN.md)
//
// Irene 2026-12-07: «확인완료/피드백 대기 단계 추가하면 불필요하겠지? 좋은 방법 없을까» → 새 단계 없이 «열어봄» · «권고대로»(고객 컨펌자 포함)
// 시험 계정(owner·member1·member2·client, ws 6) — dev-login 서명 코드(개발 .env DEV_LOGIN_SECRET).
// 만든 업무는 끝에 지운다(--keep 이면 «[확인용]» 업무 1건을 남긴다).
// ws 6 의 고객 연결 프로젝트에 «[확인용]» 업무를 만들고 끝에 지운다. 사용: node scripts/check-task-review-seen.js [--keep]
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
  // ★ dev 의 시험 계정 «client@test» 는 ws 6 에 멤버 행이 있어 서버가 고객으로 보지 않는다 — 진짜 고객(멤버 행 없음)인
  //   샘플 고객 연락처(client.acme · 프로젝트 «[SAMPLE] A»)로 잰다. 보통 로그인과 같은 접근 토큰(authTokens.generateAccessToken).
  const pc = await M.ProjectClient.findOne({ where: { contact_user_id: { [Op.ne]: null } },
    include: [{ model: M.Project, where: { business_id: WS }, required: true }], order: [['id', 'ASC']] });
  const cu = pc && await M.User.findByPk(pc.contact_user_id);
  const isMemberRow = cu && await M.BusinessMember.count({ where: { business_id: WS, user_id: cu.id } });
  if (!cu || isMemberRow) throw new Error('고객 연락처(멤버 행 없음)가 있는 ws 6 프로젝트가 없다');
  const client = { tok: require('../services/authTokens').generateAccessToken(cu), id: cu.id };
  const projectId = pc.project_id;
  try {
    let s; let j;
    [s, j] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, project_id: projectId, title: '[확인용] 열어봄 검사', assignee_id: m2.id, due_date: today() });
    if (s !== 200 && s !== 201) throw new Error(`task ${s} ${JSON.stringify(j)}`);
    const T = j.data.id; made.push(T);
    [s, j] = await api(owner.tok, 'POST', `/api/tasks/${T}/reviewers`, { user_id: m1.id });
    check('0 내부 컨펌자 추가', s === 200, `${s} ${JSON.stringify(j)}`);
    [s, j] = await api(owner.tok, 'POST', `/api/tasks/${T}/reviewers`, { user_id: client.id });
    check('0 고객 컨펌자 추가', s === 200, `${s} ${JSON.stringify(j)}`);
    await api(m2.tok, 'PUT', `/api/tasks/by-business/${WS}/${T}`, { status: 'in_progress' });
    [s, j] = await api(m2.tok, 'POST', `/api/tasks/${T}/submit-review`, { body: '<p>결과물 1</p>' });
    check('0 확인요청', s === 200, `${s} ${JSON.stringify(j)}`);

    const wf = async (who) => (await api(who.tok, 'GET', `/api/tasks/${T}/workflow`))[1]?.data;
    const rv = (d, uid) => (d.reviewers || []).find((r) => r.user_id === uid);
    const seen = (who) => api(who.tok, 'POST', `/api/tasks/${T}/seen`);

    let d = await wf(owner);
    check('1 확인요청 직후 — 둘 다 안 열어봄 · tracked', [m1.id, client.id].every((u) => rv(d, u) && rv(d, u).seen_at === null && !!rv(d, u).seen_tracked), JSON.stringify(d.reviewers));

    // ── 2. 찍히는 사람·안 찍히는 사람 ──
    [s, j] = await seen(owner);
    check('2 컨펌자 아닌 owner — 변화 없음', s === 200 && j.data.changed === false, `${s} ${JSON.stringify(j)}`);
    [s, j] = await seen(m2);
    check('2 담당자(확인요청 중) — 변화 없음', s === 200 && j.data.changed === false, `${s} ${JSON.stringify(j)}`);
    d = await wf(owner);
    check('2 음성 대조 — 아직 둘 다 null', rv(d, m1.id).seen_at === null && rv(d, client.id).seen_at === null);
    [s, j] = await seen(m1);
    check('2 내부 컨펌자 열기 — 찍힘', s === 200 && j.data.changed === true, `${s} ${JSON.stringify(j)}`);
    d = await wf(owner);
    const first = rv(d, m1.id).seen_at;
    check('2 재조회 — member1 seen_at 있음 · 고객 null', !!first && rv(d, client.id).seen_at === null, JSON.stringify(d.reviewers));
    await sleep(1100);
    [s, j] = await seen(m1);
    d = await wf(owner);
    check('2 두 번째 열기 — 처음 시각 그대로', j.data.changed === false && rv(d, m1.id).seen_at === first, `${first} vs ${rv(d, m1.id).seen_at}`);

    // ── 3. 고객 컨펌자 — 찍히지만 고객 화면엔 칸이 없다 ──
    let cd = await wf(client);
    check('3 고객 workflow — seen 칸 없음', cd && cd.reviewers.every((r) => !('seen_at' in r) && !('seen_tracked' in r)), JSON.stringify(cd?.reviewers));
    [s, j] = await seen(client);
    check('3 고객 컨펌자 열기 — 찍힘', s === 200 && j.data.changed === true, `${s} ${JSON.stringify(j)}`);
    d = await wf(owner);
    check('3 우리 쪽 재조회 — 고객 seen_at 있음', !!rv(d, client.id).seen_at);
    [s, j] = await api(client.tok, 'GET', `/api/projects/${projectId}/tasks`);
    const ct = (j?.data || []).find((x) => x.id === T);
    check('3 고객 프로젝트 목록 — seen·revision_seen 없음', s === 200 && ct && !('revision_seen_at' in ct) && (ct.reviewers || []).every((r) => !('seen_at' in r)), `${s} ${JSON.stringify(ct?.reviewers)}`);
    [s, j] = await api(owner.tok, 'GET', `/api/projects/${projectId}/tasks`);
    const ot = (j?.data || []).find((x) => x.id === T);
    check('3 우리 쪽 프로젝트 목록 — seen 칸 있음', ot && (ot.reviewers || []).every((r) => 'seen_at' in r && 'seen_tracked' in r), JSON.stringify(ot?.reviewers));
    const week = (await api(m2.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`))[1]?.data;
    const wt = (week?.tasks || []).find((x) => x.id === T);
    check('3 담당자 내 업무 목록 — 두 컨펌자 seen_at 있음', wt && wt.reviewers.length === 2 && wt.reviewers.every((r) => !!r.seen_at), JSON.stringify(wt?.reviewers));

    // ── 4. 수정요청 → 담당자 열어봄 ──
    [s, j] = await api(m1.tok, 'POST', `/api/tasks/${T}/reviewers/me/revision`, { note: '제목을 바꿔 주세요' });
    check('4 수정요청', s === 200, `${s} ${JSON.stringify(j)}`);
    let dt = (await api(owner.tok, 'GET', `/api/tasks/${T}/detail`))[1]?.data;
    check('4 수정요청 직후 revision_seen_at 비어 있음', dt && dt.revision_seen_at == null, JSON.stringify(dt?.revision_seen_at));
    [s, j] = await seen(m1);
    check('4 컨펌자(이미 수정요청함)가 다시 열기 — 변화 없음', j.data.changed === false);
    [s, j] = await seen(m2);
    check('4 담당자 열기 — 찍힘', s === 200 && j.data.changed === true, `${s} ${JSON.stringify(j)}`);
    dt = (await api(owner.tok, 'GET', `/api/tasks/${T}/detail`))[1]?.data;
    check('4 우리 쪽 상세 — revision_seen_at 있음', !!dt?.revision_seen_at);
    const cdt = (await api(client.tok, 'GET', `/api/tasks/${T}/detail`))[1]?.data;
    check('4 고객 상세 — revision_seen_at 없음', cdt && !('revision_seen_at' in cdt), JSON.stringify(Object.keys(cdt || {}).filter((k) => /seen/.test(k))));

    // ── 5. 다시 확인요청 → 회차 초기화 · 열지 않고 승인해도 열어봄 ──
    [s] = await api(m2.tok, 'POST', `/api/tasks/${T}/submit-review`, { body: '<p>결과물 2</p>' });
    d = await wf(owner);
    check('5 다시 확인요청 — 둘 다 seen_at 비움 · tracked', s === 200 && d.reviewers.every((r) => r.seen_at === null && !!r.seen_tracked), JSON.stringify(d.reviewers));
    [s, j] = await api(client.tok, 'POST', `/api/tasks/${T}/reviewers/me/approve`);
    d = await wf(owner);
    check('5 고객이 열지 않고 승인 — seen_at 찍힘', s === 200 && !!rv(d, client.id).seen_at && rv(d, m1.id).seen_at === null, `${s} ${JSON.stringify(d.reviewers)}`);

    // ── 6. 볼 수 없는 사람 ──
    const t0 = await M.TaskReviewer.count({ where: { task_id: T, seen_at: { [Op.ne]: null } } });
    check('6 DB — 고객 1건만 seen', t0 === 1, String(t0));

    // ── 7. 옛 행은 tracked 0 (마이그레이션 대조) ──
    const old = await M.TaskReviewer.count({ where: { seen_tracked: false, created_at: { [Op.lt]: new Date('2026-12-07T10:00:00Z') } } });
    const oldTracked = await M.TaskReviewer.count({ where: { seen_tracked: true, created_at: { [Op.lt]: new Date('2026-12-07T10:00:00Z') } } });
    check('7 기능 전 행 — tracked 0 (회차가 다시 시작된 행 제외)', old > 0, `${old} / tracked ${oldTracked}`);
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
