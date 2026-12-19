#!/usr/bin/env node
// 이어지는 업무(바통) 회귀 검사 — 실제 HTTP(3003) + dev DB 대조 (docs/TASK_BATON_DESIGN.md §9)
//   시험 계정 owner·member1·member2 (ws 6, dev-login). «[확인용] 바통» 업무를 만들고 끝에 지운다(--keep 이면 남긴다).
//   사용: node scripts/check-task-baton.js [--keep]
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
const since = new Date(Date.now() - 2000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`);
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
    headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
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
const tag = Date.now().toString(36).slice(-4);
async function mk(owner, title, assignee, extra = {}) {
  const [s, j] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: `[확인용] 바통 ${tag} ${title}`, assignee_id: assignee, ...extra });
  if (s !== 200 && s !== 201) throw new Error(`create ${title} ${s} ${JSON.stringify(j)}`);
  const id = (j.data && (j.data.id || (j.data.task && j.data.task.id)));
  made.push(id);
  return id;
}
const batonNotes = (taskId, userId) => M.Notification.count({
  where: { entity_type: 'task', entity_id: taskId, user_id: userId, created_at: { [Op.gte]: since },
    [Op.or]: [{ title: { [Op.like]: '%끝냈습니다%' } }, { title: { [Op.like]: '%끝났습니다%' } }, { title: { [Op.like]: '%finished%' } }] },
});
const anyNotes = (taskId, userId, like) => M.Notification.count({
  where: { entity_type: 'task', entity_id: taskId, user_id: userId, created_at: { [Op.gte]: since }, title: { [Op.like]: like } },
});
const ledger = async (id) => !!(await M.TaskBatonState.findByPk(id));
const setStatus = (tok, id, status) => api(tok, 'PUT', `/api/tasks/by-business/${WS}/${id}`, { status });
const chip = async (tok, id) => { const [, j] = await api(tok, 'GET', `/api/tasks/${id}/detail`); return j && j.data ? (j.data.task || j.data).baton_state : 'ERR'; };

(async () => {
  const owner = await login('owner', WS);
  const m1 = await login('member', WS);
  const m2 = await login('member2', WS);
  const client = await login('client', WS).catch(() => null);

  // ① 앞 2개(A·B) → 다음 C. A 만 끝나면 안 열림, B 까지 끝나면 1통만
  const A = await mk(owner, 'A 기획', m1.id);
  const B = await mk(owner, 'B 디자인', owner.id);
  const C = await mk(owner, 'C 개발', m2.id);
  let [s, j] = await api(owner.tok, 'POST', `/api/tasks/${C}/baton`, { prev_task_id: A });
  check('걸기 A→C 200', s === 200 && j.data.linked, [s, j]);
  [s, j] = await api(owner.tok, 'POST', `/api/tasks/${A}/baton`, { next_task_id: C });
  check('같은 연결 다시 → already', s === 200 && j.data.already === true, [s, j]);
  [s] = await api(owner.tok, 'POST', `/api/tasks/${C}/baton`, { prev_task_id: B });
  check('걸기 B→C', s === 200);
  check('칩 C = locked', (await chip(m2.tok, C)) === 'locked', await chip(m2.tok, C));
  check('칩 A 는 칩 없음(앞 없음)', (await chip(m1.tok, A)) === null, await chip(m1.tok, A));

  // 순환 거절: C→A (A→C 가 있으므로)
  [s, j] = await api(owner.tok, 'POST', `/api/tasks/${A}/baton`, { prev_task_id: C });
  check('순환 C→A 거절 baton_cycle', s === 400 && j && /baton_cycle/.test(j.message || j.error || ''), [s, j]);
  [s, j] = await api(owner.tok, 'POST', `/api/tasks/${A}/baton`, { prev_task_id: A });
  check('자기 자신 거절', s === 400, [s, j]);
  if (client) {
    [s] = await api(client.tok, 'POST', `/api/tasks/${C}/baton`, { prev_task_id: A });
    check('고객 걸기 거절(403/404)', s === 403 || s === 404, s);
  }

  // A 끝 → C 아직 안 열림
  [s, j] = await api(m1.tok, 'POST', `/api/tasks/${A}/complete`, {});
  check('A 완료 200', s === 200, [s, j]);
  await sleep(1500);
  check('A 만 끝남 → C 장부 없음', !(await ledger(C)));
  check('A 만 끝남 → C 담당 바통 알림 0', (await batonNotes(C, m2.id)) === 0);
  check('칩 C 여전히 locked', (await chip(m2.tok, C)) === 'locked');

  // B 끝 → C 열림 + 1통
  [s, j] = await api(owner.tok, 'POST', `/api/tasks/${B}/complete`, {});
  check('B 완료 200', s === 200, [s, j]);
  await sleep(1500);
  check('B 까지 끝남 → C 장부 있음', await ledger(C));
  check('C 담당에게 바통 알림 정확히 1통', (await batonNotes(C, m2.id)) === 1, await batonNotes(C, m2.id));
  check('칩 C = ready', (await chip(m2.tok, C)) === 'ready');
  const note = await M.Notification.findOne({ where: { entity_id: C, user_id: m2.id, created_at: { [Op.gte]: since } }, order: [['id', 'DESC']] });
  check('알림 링크에 baton_from', note && /baton_from=/.test(note.link || ''), note && note.link);

  // 되돌림: B 를 다시 진행 중 → C 담힘 + 되돌림 알림
  [s, j] = await setStatus(owner.tok, B, 'in_progress');
  check('B 되돌림 200', s === 200, [s, j]);
  await sleep(1500);
  check('되돌림 → C 장부 지움', !(await ledger(C)));
  check('되돌림 알림 1통', (await anyNotes(C, m2.id, '%다시 진행 중%')) === 1, await anyNotes(C, m2.id, '%다시 진행 중%'));
  // 다시 끝 → 다시 열림 알림(새 열림이라 1통 더)
  await api(owner.tok, 'POST', `/api/tasks/${B}/complete`, {});
  await sleep(1500);
  check('다시 끝 → 장부 다시', await ledger(C));
  check('바통 알림 누적 2통(열림·다시 열림)', (await batonNotes(C, m2.id)) === 2, await batonNotes(C, m2.id));

  // ② 확인자 있는 앞: D(확인자 owner) → E. 확인요청만으로는 안 열리고 승인 때 열림
  const D = await mk(owner, 'D 확인자있음', m1.id);
  const E = await mk(owner, 'E 다음', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${E}/baton`, { prev_task_id: D });
  [s, j] = await api(m1.tok, 'POST', `/api/tasks/${D}/reviewers`, { user_id: owner.id });
  check('확인자 추가', s === 200 || s === 201, [s, j]);
  [s, j] = await api(m1.tok, 'POST', `/api/tasks/${D}/submit-review`, {});
  check('확인 요청', s === 200, [s, j]);
  await sleep(1200);
  check('확인 중 → E 안 열림', !(await ledger(E)));
  [s, j] = await api(owner.tok, 'POST', `/api/tasks/${D}/reviewers/me/approve`, {});
  check('승인 200', s === 200, [s, j]);
  await sleep(1500);
  const dNow = await M.Task.findByPk(D, { attributes: ['status'] });
  check('승인 → D done_feedback', dNow.status === 'done_feedback', dNow.status);
  check('승인 때 E 열림 + 1통', (await ledger(E)) && (await batonNotes(E, m2.id)) === 1, await batonNotes(E, m2.id));
  await api(m1.tok, 'POST', `/api/tasks/${D}/complete`, {});
  await sleep(1200);
  check('최종 완료 때 또 알리지 않음', (await batonNotes(E, m2.id)) === 1, await batonNotes(E, m2.id));

  // ③ 취소: F → G, F 취소 → G 담당에게 취소 알림, 연결 흐림(칩 없음)
  const F = await mk(owner, 'F 취소될 앞', m1.id);
  const G = await mk(owner, 'G 다음', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${G}/baton`, { prev_task_id: F });
  [s, j] = await setStatus(owner.tok, F, 'canceled');
  check('F 취소 200', s === 200, [s, j]);
  await sleep(1500);
  check('취소 알림 1통', (await anyNotes(G, m2.id, '%취소되었습니다%')) === 1, await anyNotes(G, m2.id, '%취소%'));
  check('취소된 앞만 → 칩 없음', (await chip(m2.tok, G)) === null, await chip(m2.tok, G));
  const cancelGeneric = await M.Notification.count({ where: { entity_id: F, user_id: m2.id, created_at: { [Op.gte]: since } } });
  check('G 담당은 F «취소» 일반 알림 안 받음(중복 0)', cancelGeneric === 0, cancelGeneric);

  // ④ 일찍 끝냄 = 알림만: 다음 업무가 이미 진행 중
  const H = await mk(owner, 'H 앞', m1.id);
  const I = await mk(owner, 'I 이미 시작', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${I}/baton`, { prev_task_id: H });
  await setStatus(m2.tok, I, 'in_progress');
  await sleep(800);
  check('다음 먼저 시작 → 칩 slip', (await chip(m2.tok, I)) === 'slip', await chip(m2.tok, I));
  await api(m1.tok, 'POST', `/api/tasks/${H}/complete`, {});
  await sleep(1500);
  const iNow = await M.Task.findByPk(I, { attributes: ['status'] });
  check('앞 끝나도 다음 상태 그대로(in_progress)', iNow.status === 'in_progress', iNow.status);
  check('그래도 알림 1통', (await batonNotes(I, m2.id)) === 1, await batonNotes(I, m2.id));
  check('이제 칩 없음(진행 중·앞 끝)', (await chip(m2.tok, I)) === null, await chip(m2.tok, I));

  // ⑤ 끝낸 사람 = 다음 담당 → 알림 없음
  const J = await mk(owner, 'J 앞', m2.id);
  const K = await mk(owner, 'K 같은 사람', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${K}/baton`, { prev_task_id: J });
  await api(m2.tok, 'POST', `/api/tasks/${J}/complete`, {});
  await sleep(1500);
  check('자기가 끝낸 앞 → 알림 0(장부는 있음)', (await batonNotes(K, m2.id)) === 0 && (await ledger(K)));

  // ⑥ 흐름 줄 · 풀기
  [s, j] = await api(m2.tok, 'GET', `/api/tasks/${C}/baton?from=${B}`);
  check('흐름 줄 노드 3 · 선 2', s === 200 && j.data.nodes.length === 3 && j.data.edges.length === 2, [s, j && j.data]);
  check('배너 from = B', j && j.data.from && j.data.from.id === B, j && j.data.from);
  [s, j] = await api(owner.tok, 'DELETE', `/api/tasks/${C}/baton/${A}?side=prev`);
  check('풀기 A→C', s === 200 && j.data.removed === true, [s, j]);
  [s, j] = await api(owner.tok, 'GET', `/api/tasks/${C}/baton/candidates?side=prev&q=${encodeURIComponent('바통 ' + tag)}`);
  check('후보 목록 200', s === 200 && Array.isArray(j.data), [s]);
  const bRow = (j.data || []).find((x) => x.id === B);
  check('후보에서 B 는 already', bRow && bRow.blocked === 'already', bRow);
  const [, jn] = await api(owner.tok, 'GET', `/api/tasks/${A}/baton/candidates?side=prev&q=${encodeURIComponent('바통 ' + tag)}`);
  const cRow = (jn.data || []).find((x) => x.id === C);
  check('A 의 앞 후보에서 C 는 cycle 아님(A→C 풀었음)·D 는 없음 아님', !cRow || cRow.blocked !== 'cycle', cRow);
  const [, jc] = await api(owner.tok, 'GET', `/api/tasks/${B}/baton/candidates?side=prev&q=${encodeURIComponent('바통 ' + tag)}`);
  const cyc = (jc.data || []).find((x) => x.id === C);
  check('B 의 앞 후보에서 C 는 cycle(B→C 있음)', cyc && cyc.blocked === 'cycle', cyc);
  if (client) {
    [s] = await api(client.tok, 'GET', `/api/tasks/${C}/baton`);
    check('고객 흐름 줄 404', s === 404, s);
  }
  // 고객 응답에 baton_* 없음 — 직렬화 대조
  const { serializeTaskForClient } = require('../utils/taskClientView');
  const sv = serializeTaskForClient({ id: 1, title: 'x', baton_state: 'ready', baton_prev_count: 1, baton_next_count: 0 });
  check('고객 직렬화에서 baton_* 지움', sv.baton_state === undefined && sv.baton_prev_count === undefined, sv);

  // ⑦ 앞 삭제 → 다음에 알림, 연결 사라짐
  const L = await mk(owner, 'L 지울 앞', owner.id);
  const N = await mk(owner, 'N 다음', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${N}/baton`, { prev_task_id: L });
  [s, j] = await api(owner.tok, 'DELETE', `/api/tasks/by-business/${WS}/${L}`);
  check('앞 삭제 200', s === 200, [s, j]);
  await sleep(1500);
  check('삭제 알림 1통', (await anyNotes(N, m2.id, '%삭제되었습니다%')) === 1, await anyNotes(N, m2.id, '%삭제%'));
  check('연결 행 사라짐', (await M.TaskBatonLink.count({ where: { next_task_id: N } })) === 0);
  made.splice(made.indexOf(L), 1);

  // ⑧ 양성 대조군 — 훅을 끄면(장부를 미리 넣어 두면) 열림 알림이 안 간다 = 판정이 장부를 정말 본다
  const P = await mk(owner, 'P 앞', m1.id);
  const Q = await mk(owner, 'Q 다음', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${Q}/baton`, { prev_task_id: P });
  await sequelize.query('INSERT INTO task_baton_state (task_id, business_id, opened_at) VALUES (?, ?, NOW())', { replacements: [Q, WS] });
  await api(m1.tok, 'POST', `/api/tasks/${P}/complete`, {});
  await sleep(1500);
  check('대조군: 장부가 이미 있으면 다시 알리지 않음(0)', (await batonNotes(Q, m2.id)) === 0, await batonNotes(Q, m2.id));

  console.log(`\n${pass} PASS · ${fail} FAIL`);
  if (!KEEP) {
    for (const id of made) { try { await M.Task.destroy({ where: { id } }); } catch (e) { console.warn('cleanup', id, e.message); } }
  } else console.log('남김:', made.join(','));
  await sleep(500);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
