#!/usr/bin/env node
// 고객 업무 흐름 «지금 여기 · 다음 할 일» 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/CUSTOMER_FLOW_CONNECT_DESIGN.md · Fable DESIGN-FIX 9건)
// 시험 계정(owner·member1·client, ws 6 / owner ws 7) — dev-login. 만든 고객·프로젝트·업무는 끝에 지운다(--keep 이면 «[확인용]» 남김).
// 사용: node scripts/check-work-flow.js [--keep]
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../models');
const { sequelize } = require('../config/database');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const KEEP = process.argv.includes('--keep');
const WS = 6;
let fail = 0; let pass = 0;
const made = { clients: [], projects: [] };
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(who, m, p, b) {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${who.tok}`, 'X-Workspace-Id': String(who.ws) } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id), ws };
}
const tag = KEEP ? '[확인용]' : '[흐름검사]';
async function newClient(owner, name, stage) {
  const c = await M.Client.create({ business_id: WS, display_name: `${tag} ${name}`, company_name: `${tag} ${name} 회사`, status: 'prospect', sales_stage: 'none' });
  made.clients.push(c.id);
  if (stage && stage !== 'none') {
    // 단계는 사람 문(routes/sale.js)으로만 — 순서대로 올린다
    for (const st of ['inquiry', 'consulting', 'proposal', 'negotiation', 'won']) {
      const [s, j] = await api(owner, 'POST', `/api/sale/${WS}/clients/${c.id}/stage`, { to: st });
      if (s !== 200) throw new Error(`stage ${st} ${s} ${JSON.stringify(j)}`);
      if (st === stage) break;
    }
  }
  return c.id;
}
async function newProject(owner, name, extra) {
  const [s, j] = await api(owner, 'POST', '/api/projects', { business_id: WS, name: `${tag} ${name}`, ...extra });
  if (s !== 200 && s !== 201) throw new Error(`project ${s} ${JSON.stringify(j)}`);
  const id = j.data.id || j.data.project?.id;
  made.projects.push(id);
  return id;
}
async function newTask(who, projectId, extra = {}) {
  const [s, j] = await api(who, 'POST', '/api/tasks', { business_id: WS, project_id: projectId, title: `${tag} 업무`, ...extra });
  if (s !== 200 && s !== 201) throw new Error(`task ${s} ${JSON.stringify(j)}`);
  return j.data.id;
}
const flowP = (who, pid) => api(who, 'GET', `/api/work-flow/project/${pid}`);
const flowC = (who, cid, ws = WS) => api(who, 'GET', `/api/work-flow/client/${ws}/${cid}`);
async function todoHas(who, id) {
  const [s, j] = await api(who, 'GET', `/api/dashboard/todo?business_id=${WS}`);
  if (s !== 200) throw new Error(`todo ${s}`);
  return { has: (j.data.items || []).some((x) => x.id === id), saleCount: j.data.saleCount, total: j.data.total };
}

(async () => {
  const owner = await login('owner', WS);
  const m1 = await login('member', WS);
  const client = await login('client', WS);
  const other = await login('owner', 7);   // 같은 사람의 ws 7 창 — 경로 워크스페이스 섞임 검사(F3)
  try {
    // ── A. 성사했는데 프로젝트 없음 → 고객 줄 ② + [프로젝트 만들기] · 확인 필요 새 항목 ──
    const cWon = await newClient(owner, '성사 고객', 'won');
    let [s, j] = await flowC(owner, cWon);
    check('A1 성사·프로젝트 0 → 칸 contract', s === 200 && j.data.stage === 'contract', j);
    check('A2 다음 = create_project(고객 붙여 열기)', j.data?.next?.kind === 'create_project' && /client=/.test(j.data.next.link), j.data?.next);
    let t = await todoHas(owner, `sale-${cWon}-make-project`);
    check('A3 확인 필요에 «성사 — 프로젝트를 만드세요» 있음(양성)', t.has, t);
    const saleBefore = t.saleCount;

    // ── B. 고객 자체로 붙여 프로젝트 만들기(P0-a 서버 경로) → client_id 로 묶임 · 확인 필요에서 빠짐 ──
    const p1 = await newProject(owner, '흐름 프로젝트', { client_ids: [cWon] });
    const pc = await M.ProjectClient.findAll({ where: { project_id: p1 } });
    check('B1 프로젝트 고객 행이 고객 자체(client_id)로 묶임', pc.length === 1 && Number(pc[0].client_id) === cWon, pc.map((r) => r.client_id));
    t = await todoHas(owner, `sale-${cWon}-make-project`);
    check('B2 프로젝트 생기면 확인 필요에서 빠짐(음성)', !t.has && t.saleCount === saleBefore - 1, t);

    // ── C. 새 고객 프로젝트(업무 0) → ② 계약, 다음 = 업무 정하기, 거래는 보조 링크만(Fable 1) ──
    [s, j] = await flowP(owner, p1);
    check('C1 업무 0 → 칸 contract · 5칸', s === 200 && j.data.stage === 'contract' && j.data.stages.length === 5, j.data);
    check('C2 거래 미착수 → 다음은 add_tasks(거래 행동 아님)', j.data.next?.kind === 'add_tasks', j.data.next);
    check('C3 거래 행동은 보조 링크(aside)로만', !!j.data.aside && /^deal\./.test(j.data.aside.kind), j.data.aside);
    check('C4 연결 고객 칩 링크(Q sale 읽기 권한자)', j.data.clients?.[0]?.id === cWon && j.data.clients[0].link === `/sale/${cWon}`, j.data.clients);

    // ── D. 업무 생김 → ③ 진행, 거래 미착수여도 ③ (Fable 1 «거래 미착수 + 업무 있음») ──
    const t1 = await newTask(owner, p1, { assignee_id: m1.id, vlevel: 'L3' });
    [s, j] = await flowP(owner, p1);
    check('D1 업무 있음 → 칸 work', j.data.stage === 'work', j.data);
    check('D2 거래 미착수 → aside 유지, next 는 거래 아님', !/^deal\./.test(j.data.next?.kind || '') && !!j.data.aside, j.data);

    // ── E. «나만 보기» 업무는 칸·숫자를 흔들지 않는다(Fable 2) ──
    await newTask(owner, p1, { assignee_id: owner.id, vlevel: 'L1' });
    const before = j.data.counts.total;
    [s, j] = await flowP(owner, p1);
    check('E1 L1 업무 추가해도 칸 그대로 work', j.data.stage === 'work', j.data.stage);
    check('E2 owner 건수엔 자기 L1 은 보인다(보는 사람 기준)', j.data.counts.total === before + 1, j.data.counts);

    // ── F. 볼 수 없는 사람: 고객 404 · 다른 워크스페이스 404 · 비참여 멤버 404 → 참여 후 200(member 건수엔 L1 없음) ──
    [s] = await flowP(client, p1);
    check('F1 고객 → 404', s === 404, s);
    // F2·F4 — dev 시험 계정은 owner 가 ws 7 대표이자 ws 6 대표이고, client@test 가 ws 6 멤버로 바뀌어 있다(데이터 표류).
    //   그래서 «남의 워크스페이스 사람» · «순수 고객» 은 dev DB 에서 찾아 서비스 판정 함수를 직접 부른다(같은 함수를 라우트가 부른다).
    const WF = require('../services/workFlowStatus');
    const [[outsider]] = await sequelize.query('SELECT u.id FROM users u JOIN business_members bm ON bm.user_id=u.id AND bm.removed_at IS NULL WHERE u.platform_role <> \'platform_admin\' AND u.id NOT IN (SELECT user_id FROM business_members WHERE business_id = :ws AND user_id IS NOT NULL) LIMIT 1', { replacements: { ws: WS } });
    const [[pureClient]] = await sequelize.query('SELECT c.user_id AS id FROM clients c WHERE c.business_id = :ws AND c.user_id IS NOT NULL AND c.user_id NOT IN (SELECT user_id FROM business_members WHERE business_id = :ws AND user_id IS NOT NULL) LIMIT 1', { replacements: { ws: WS } });
    check('F2 다른 워크스페이스 사람 → 프로젝트 흐름 없음(null=404)', outsider && (await WF.forProject(p1, { id: outsider.id, platform_role: 'user' })) === null, outsider);
    check('F2b 다른 워크스페이스 사람 → 고객 흐름 없음', outsider && (await WF.forClient(WS, cWon, { id: outsider.id, platform_role: 'user' })) === null, outsider);
    check('F2c 순수 고객 → 프로젝트·고객 흐름 없음', pureClient && (await WF.forProject(p1, { id: pureClient.id, platform_role: 'user' })) === null && (await WF.forClient(WS, cWon, { id: pureClient.id, platform_role: 'user' })) === null, pureClient);
    [s] = await flowC(other, cWon, 7);
    check('F3 다른 워크스페이스 경로로 남의 고객 → 404', s === 404, s);
    const visRow = await M.Project.findByPk(p1, { attributes: ['visibility'] });
    [s, j] = await flowP(m1, p1);
    if (visRow.visibility === 'workspace') check('F5 전체 공개 프로젝트 → 멤버 200', s === 200, s);
    else check('F5 비참여 멤버(멤버 공개 프로젝트) → 404', s === 404, s);
    await M.ProjectMember.findOrCreate({ where: { project_id: p1, user_id: m1.id }, defaults: { project_id: p1, user_id: m1.id, role: 'member' } });
    [s, j] = await flowP(m1, p1);
    check('F6 참여 멤버 200 · L1 업무는 건수에 없음', s === 200 && j.data.counts.total === before && j.data.stage === 'work', j.data);
    // 고객 쪽 줄 — 멤버가 못 보는 프로젝트는 이름 없이 숫자만(Fable 3)
    await M.ProjectMember.destroy({ where: { project_id: p1, user_id: m1.id } });
    if (visRow.visibility !== 'workspace') {
      [s, j] = await flowC(m1, cWon);
      const leak = JSON.stringify(j).includes('흐름 프로젝트');
      check('F7 고객 줄: 못 보는 프로젝트 이름 안 샘 · hidden_count 1 · 만들기 제안 없음', s === 200 && !leak && j.data.hidden_count === 1 && j.data.next?.kind !== 'create_project', j.data);
    }

    // ── G. 확인 요청 → ④ 검토 · 컨펌자에게 «확인할 업무 n» ──
    [s] = await api(owner, 'POST', `/api/tasks/${t1}/reviewers`, { user_id: owner.id });
    check('G0 컨펌자 지정', s === 200, s);
    [s, j] = await api(m1, 'POST', `/api/tasks/${t1}/submit-review`, {});
    check('G1 확인 요청', s === 200, j);
    [s, j] = await flowP(owner, p1);
    check('G2 칸 review · 대표 다음 = review_n(1)', j.data.stage === 'review' && j.data.next?.kind === 'review_n' && j.data.next.count === 1, j.data);

    // ── H. 내부 프로젝트 → 두 칸(③④)만 · 거래·성사 없음 ──
    const p2 = await newProject(owner, '내부 프로젝트', { kind: 'internal' });
    [s, j] = await flowP(owner, p2);
    check('H1 내부 → stages [work, review] · aside 없음 · money 없음', s === 200 && j.data.stages.join() === 'work,review' && !j.data.aside && !j.data.money, j.data);

    // ── I. 고객 2명 프로젝트 → 성사 제안 없음(Fable 4 «정확히 1명») ──
    const cA = await newClient(owner, '고객 A', 'negotiation');
    const cB = await newClient(owner, '고객 B', 'negotiation');
    const p3 = await newProject(owner, '두 고객 프로젝트', { client_ids: [cA, cB] });
    [s, j] = await flowP(owner, p3);
    check('I1 고객 2명 → clients 2 · suggest_won 없음', j.data.clients.length === 2 && !j.data.suggest_won, j.data);
    // 고객 A 줄 — 진행 프로젝트 1개면 그 프로젝트 기준 칸(같은 함수)
    [s, j] = await flowC(owner, cA);
    check('I2 고객 줄 = 그 프로젝트 칸(contract) · focus_project_id', j.data.stage === 'contract' && j.data.focus_project_id === p3, j.data);
    // 같은 고객에 두 번째 프로젝트 → 고객 줄은 프로젝트별 칸 목록
    const p4 = await newProject(owner, '두 번째 프로젝트', { client_ids: [cA] });
    [s, j] = await flowC(owner, cA);
    check('I3 진행 2개 → projects 2 (각자 stage) · 한 칸으로 뭉개지 않음', j.data.stage === null && j.data.projects.length === 2 && j.data.projects.every((p) => p.stage), j.data);
    void p4;

    // ── L. 칸은 보는 사람과 무관(Fable 완료 검증 비차단 1) — 계약 전 거래 시작 + 열린 업무가 전부 «특정 멤버»(L2) 대상 ──
    const p5 = await newProject(owner, '계약 전 거래 프로젝트', { client_ids: [cB] });
    await api(owner, 'POST', '/api/posts', { business_id: WS, project_id: p5, title: `${tag} 견적서`, category: 'quote', status: 'published' });
    await newTask(owner, p5, { assignee_id: owner.id, vlevel: 'L2', target_member_ids: [owner.id] });
    await M.ProjectMember.findOrCreate({ where: { project_id: p5, user_id: m1.id }, defaults: { project_id: p5, user_id: m1.id, role: 'member' } });
    const [, jo] = await flowP(owner, p5);
    const [sm, jm] = await flowP(m1, p5);
    check('L1 계약 전 거래 + L2 대상 업무 → 대표·비대상 멤버 같은 칸', sm === 200 && jo.data.stage === jm.data.stage && jo.data.stage === 'work', { owner: jo.data?.stage, member: jm.data?.stage });
    await M.ProjectMember.destroy({ where: { project_id: p5, user_id: m1.id } });

    // ── J. 흐름 조회는 읽기만 — 거래 단계 행이 바뀌지 않는다 ──
    const snap = async () => JSON.stringify((await M.ProjectStage.findAll({ where: { project_id: p1 }, order: [['id', 'ASC']], raw: true })).map((r) => [r.id, r.status, r.updated_at && String(r.updated_at)]));
    const s1 = await snap(); await flowP(owner, p1); await flowP(owner, p1); const s2 = await snap();
    check('J1 조회 전후 거래 단계 행 그대로', s1 === s2);

    // ── K. 문 검사 ──
    [s] = await api(owner, 'GET', '/api/work-flow/project/abc');
    check('K1 잘못된 id → 400', s === 400, s);
    [s] = await api(null, 'GET', `/api/work-flow/project/${p1}`);
    check('K2 무인증 → 401', s === 401, s);
  } finally {
    if (!KEEP) {
      const pids = made.projects.filter(Boolean);
      if (pids.length) {
        const tids = (await M.Task.findAll({ where: { project_id: pids }, attributes: ['id'], paranoid: false })).map((x) => x.id);
        if (tids.length) {
          await M.TaskReviewer.destroy({ where: { task_id: tids } });
          await sequelize.query('DELETE FROM task_status_history WHERE task_id IN (:tids)', { replacements: { tids } }).catch(() => {});
          await M.Task.destroy({ where: { id: tids }, force: true }).catch((e) => console.log('task cleanup', e.message));
        }
        for (const pid of pids) {
          await sequelize.query('DELETE FROM posts WHERE project_id = :pid', { replacements: { pid } }).catch(() => {});
          await sequelize.query('DELETE FROM project_stages WHERE project_id = :pid', { replacements: { pid } }).catch(() => {});
          await sequelize.query('DELETE FROM project_clients WHERE project_id = :pid', { replacements: { pid } }).catch(() => {});
          await sequelize.query('DELETE FROM project_members WHERE project_id = :pid', { replacements: { pid } }).catch(() => {});
          await M.Project.destroy({ where: { id: pid }, force: true }).catch((e) => console.log('project cleanup', pid, e.message));
        }
      }
      for (const cid of made.clients) {
        await sequelize.query('DELETE FROM client_stage_history WHERE client_id = :cid', { replacements: { cid } }).catch(() => {});
        await M.Client.destroy({ where: { id: cid }, force: true }).catch((e) => console.log('client cleanup', cid, e.message));
      }
    }
    console.log(`\n${pass} PASS / ${fail} FAIL${KEEP ? ' (남김: ' + JSON.stringify(made) + ')' : ''}`);
    await sequelize.close();
    process.exit(fail ? 1 : 0);
  }
})().catch(async (e) => { console.error('ERROR', e); process.exit(2); });
