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
    [Op.or]: [{ title: { [Op.like]: '%시작할 수 있어요%' } }, { title: { [Op.like]: '%끝났어요%' } }, { title: { [Op.like]: '%is finished%' } }] },
});
const anyNotes = (taskId, userId, like) => M.Notification.count({
  where: { entity_type: 'task', entity_id: taskId, user_id: userId, created_at: { [Op.gte]: since }, title: { [Op.like]: like } },
});
const ledger = async (id) => { const r = await M.TaskBatonState.findByPk(id); return !!r && !r.relocked_at; };   // 지금 열려 있나
const todo = async (tok) => { const [, j] = await api(tok, 'GET', `/api/dashboard/todo?business_id=${WS}`); return j.data; };
const todoOf = async (tok, id) => { const d = await todo(tok); return (d.items || d.all || []).filter((x) => x.drawer && x.drawer.kind === 'task' && Number(x.drawer.id) === Number(id)); };
const detail = async (tok, id) => { const [, j] = await api(tok, 'GET', `/api/tasks/${id}/detail`); return j.data.task || j.data; };
const slipOf = async (tok, id) => { const [, j] = await api(tok, 'GET', `/api/tasks/${id}/baton`); return j.data.slip; };
const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);   // ws 6 = 한국 시간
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

  check('알림 문구 — «앞»(담당)이 끝나 «이 업무»…시작할 수 있어요', note && /«.*B 디자인»\(.+\)[이가] 끝나 «.*C 개발»[을를] 시작할 수 있어요/.test(note.title), note && note.title);
  let td = await todoOf(m2.tok, C);
  check('확인할 일에 «시작 가능» 한 줄', td.length === 1 && td[0].verb === 'baton_ready', td);

  // 되돌림: B 를 다시 진행 중 → C 다시 잠김 · 알림 없음(2026-12-22)
  const before = await M.Notification.count({ where: { entity_id: C, user_id: m2.id } });
  [s, j] = await setStatus(owner.tok, B, 'in_progress');
  check('B 되돌림 200', s === 200, [s, j]);
  await sleep(1500);
  check('되돌림 → C 닫힘 · 칩 locked', !(await ledger(C)) && (await chip(m2.tok, C)) === 'locked');
  check('되돌림 알림 0', (await M.Notification.count({ where: { entity_id: C, user_id: m2.id } })) === before);
  check('되돌림 → 확인할 일에서 내려감', !(await todoOf(m2.tok, C)).some((x) => x.verb === 'baton_ready'));
  // 다시 끝 → 다시 열림 · 같은 사람에게 또 알리지 않는다
  await api(owner.tok, 'POST', `/api/tasks/${B}/complete`, {});
  await sleep(1500);
  check('다시 끝 → 다시 열림', (await ledger(C)) && (await chip(m2.tok, C)) === 'ready');
  check('바통 알림 누적 1통(완료→취소→다시 완료)', (await batonNotes(C, m2.id)) === 1, await batonNotes(C, m2.id));
  check('다시 열리면 확인할 일에 다시 올라옴', (await todoOf(m2.tok, C)).length === 1);
  await setStatus(m2.tok, C, 'in_progress');
  check('시작하면 확인할 일에서 내려감', (await todoOf(m2.tok, C)).length === 0, await todoOf(m2.tok, C));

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

  // ⑤ 끝낸 사람 = 다음 담당 → 그래도 보낸다(2026-12-22 — 종 목록에서 자기 차례를 다시 볼 수 있게)
  const J = await mk(owner, 'J 앞', m2.id);
  const K = await mk(owner, 'K 같은 사람', m2.id);
  await api(owner.tok, 'POST', `/api/tasks/${K}/baton`, { prev_task_id: J });
  await api(m2.tok, 'POST', `/api/tasks/${J}/complete`, {});
  await sleep(1500);
  check('자기가 끝낸 앞 → 알림 1통', (await batonNotes(K, m2.id)) === 1 && (await ledger(K)), await batonNotes(K, m2.id));
  check('자기 차례도 확인할 일에', (await todoOf(m2.tok, K)).some((x) => x.verb === 'baton_ready'));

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
  const sv = serializeTaskForClient({ id: 1, title: 'x', baton_state: 'ready', baton_reason: 'x', baton_blocker: { id: 2, title: '남의 업무' }, baton_prev_count: 1, baton_next_count: 0 });
  check('고객 직렬화에서 baton_* 지움', sv.baton_state === undefined && sv.baton_reason === undefined && sv.baton_blocker === undefined && sv.baton_prev_count === undefined, sv);

  // ⑨ 어긋남 세 까닭 — 바르게 나오고 단추로 풀린다 (2026-12-22)
  const fixIt = (tok, id, body) => api(tok, 'POST', `/api/tasks/${id}/baton/fix`, body);
  const R1 = await mk(owner, 'R1 앞', m1.id, { start_date: day(0), due_date: day(6) });
  const R2 = await mk(owner, 'R2 먼저 시작', m2.id, { start_date: day(2), due_date: day(9) });
  await api(owner.tok, 'POST', `/api/tasks/${R2}/baton`, { prev_task_id: R1 });
  await sleep(600);
  td = await todoOf(m1.tok, R1);
  check('시작일 3일 안 → 앞 담당 확인할 일 «다음 사람이 기다려요»', td.length === 1 && td[0].verb === 'baton_next_waiting' && td[0].context.includes('R2') && td[0].context.includes(day(2).slice(5).replace('-', '/')), td);
  check('이어지는 업무 안내는 제목 아래 줄로(context_line)', td.length === 1 && td[0].context_line === true, td);
  check('잠김 딱지에 앞 업무 이름', ((await detail(m2.tok, R2)).baton_blocker || {}).id === R1, (await detail(m2.tok, R2)).baton_blocker);
  await setStatus(m2.tok, R2, 'in_progress'); await sleep(500);
  let sl = await slipOf(m2.tok, R2);
  check('까닭 started_early · 되돌리기 단추', sl && sl.reason === 'started_early' && sl.can_revert === true && sl.can_postpone === false, sl);
  if (client) { [s] = await fixIt(client.tok, R2, { action: 'revert' }); check('고객은 풀기 못 함', s === 403 || s === 404, s); }
  [s, j] = await fixIt(m1.tok, R2, { action: 'revert' });
  check('권한 없는 멤버(담당·요청자 아님) 되돌리기 403', s === 403, [s, j]);
  [s, j] = await fixIt(m2.tok, R2, { action: 'revert' });
  await sleep(500);
  check('되돌리기 → 시작 전 · 칩 locked · 어긋남 없음', s === 200 && (await detail(m2.tok, R2)).status === 'not_started' && (await chip(m2.tok, R2)) === 'locked' && (await slipOf(m2.tok, R2)) === null, [s, j]);

  await api(owner.tok, 'PUT', `/api/tasks/by-business/${WS}/${R2}`, { start_date: day(-1), due_date: day(3) }); await sleep(500);
  sl = await slipOf(m2.tok, R2);
  check('까닭 start_passed · 제안 = 앞 마감 다음 날', sl && sl.reason === 'start_passed' && sl.can_postpone && sl.suggest_start === day(7), sl);
  [s, j] = await fixIt(m2.tok, R2, { action: 'postpone', start_date: day(-2) });
  check('지난 날로 미루기 거절', s === 400, [s, j]);
  [s, j] = await fixIt(m2.tok, R2, { action: 'postpone', start_date: sl && sl.suggest_start });
  const r2 = await detail(m2.tok, R2);
  check('미루기 → 시작·마감 같은 폭 · 칩 locked', s === 200 && String(r2.start_date).slice(0, 10) === day(7) && String(r2.due_date).slice(0, 10) === day(11) && r2.baton_state === 'locked', [s, j, r2.start_date, r2.due_date, r2.baton_state]);

  await M.TaskReviewer.create({ task_id: R1, user_id: owner.id, state: 'pending', is_client: false, added_by_user_id: owner.id }).catch((e) => check('확인자 넣기', false, e.message));
  await api(m1.tok, 'PATCH', `/api/tasks/${R1}/time`, { progress_percent: 100 }); await sleep(700);
  sl = await slipOf(m2.tok, R2);
  check('까닭 prev_not_closed(진행률 100 · 완료 안 누름)', sl && sl.reason === 'prev_not_closed' && sl.blockers[0].can_nudge === true, [sl, (await detail(m1.tok, R1)).status]);
  const [n1, n2] = await Promise.all([fixIt(m2.tok, R2, { action: 'nudge', prev_task_id: R1 }), fixIt(m2.tok, R2, { action: 'nudge', prev_task_id: R1 })]);
  check('완료 부탁 동시 두 번 → 하나만 200', [n1[0], n2[0]].sort().join() === '200,409', [n1, n2]);
  await sleep(600);
  check('앞 담당에게 완료 부탁 1통', (await anyNotes(R1, m1.id, '%완료 부탁드려요%')) === 1, await anyNotes(R1, m1.id, '%완료 부탁%'));
  await M.TaskReviewer.destroy({ where: { task_id: R1 } });
  await api(m1.tok, 'POST', `/api/tasks/${R1}/complete`, {}); await sleep(1200);
  check('앞이 완료를 누르면 풀림(ready) · 알림 1통', (await chip(m2.tok, R2)) === 'ready' && (await batonNotes(R2, m2.id)) === 1, [await chip(m2.tok, R2), await batonNotes(R2, m2.id)]);

  // ⑩ AI 도구 change_task_status — 미리보기 → 토큰 → 실행 · sequence_reason · 확인할 일 같은 숫자
  const { runTool } = require('../services/agent/execute');
  const pr = (u) => ({ provider: 'cue', meter: false, userId: u.id, businessId: WS, platformRole: null, grantId: `check-${tag}`, scopes: ['tasks:read', 'tasks:write', 'workspace:read', 'calendar:read', 'mail:read'] });
  const statusNotes = (uid) => M.Notification.count({ where: { user_id: uid, created_at: { [Op.gte]: since }, title: { [Op.like]: `%상태 변경%${tag} S2%` } } });
  const S1 = await mk(owner, 'S1 앞', m1.id, { due_date: day(5) });
  const S2 = await mk(owner, 'S2 다음', m2.id, { start_date: day(6), due_date: day(8) });
  await api(owner.tok, 'POST', `/api/tasks/${S2}/baton`, { prev_task_id: S1 });
  let o = await runTool(pr(m2), 'change_task_status', { task_id: S2, status: 'in_progress' });
  check('도구 첫 호출 = 미리보기만', o.error && o.error.code === 'CONFIRMATION_REQUIRED' && o.error.preview.before.status === 'not_started' && o.error.preview.after.status === 'in_progress' && o.error.preview.will_notify.some((x) => x.user_id === owner.id) && !o.error.preview.will_notify.some((x) => x.user_id === m2.id) && (await detail(m2.tok, S2)).status === 'not_started', o);
  o = await runTool(pr(m2), 'change_task_status', { task_id: S2, status: 'waiting', confirmation_token: o.error.confirmation_token });
  check('다른 인자에 토큰 재사용 거절', o.error && o.error.message === 'confirmation_invalid', o);
  const go = async (u, a) => { const x = await runTool(pr(u), 'change_task_status', a); return x.error && x.error.confirmation_token ? runTool(pr(u), 'change_task_status', { ...a, confirmation_token: x.error.confirmation_token }) : x; };
  o = await go(m2, { task_id: S2, status: 'in_progress' });
  check('토큰으로 실행 → 진행 중 · sequence slip + 까닭', o.ok && o.task.status === 'in_progress' && o.sequence_state === 'slip' && /already started/.test(o.sequence_reason || ''), o);
  o = await runTool(pr(m2), 'search_tasks', { sequence_state: 'slip', query: tag });
  const hit = (o.items || o.tasks || o.results || []).find((x) => x.task_id === S2);
  check('search_tasks 에 sequence_reason', hit && /S1/.test(hit.sequence_reason || ''), o.error || hit);
  o = await go(m2, { task_id: S2, status: 'not_started' });
  check('되돌리면 sequence locked · 까닭 없음', o.ok && o.sequence_state === 'locked' && o.sequence_reason === null, o);
  o = await runTool(pr(m1), 'change_task_status', { task_id: S2, status: 'in_progress' });
  check('권한 없는 사람은 토큰도 못 받음', o.error && o.error.code === 'PERMISSION_DENIED', o);
  await sleep(600);
  check('요청자에게 상태 변경 알림(본인 제외)', (await statusNotes(owner.id)) === 2 && (await statusNotes(m2.id)) === 0, [await statusNotes(owner.id), await statusNotes(m2.id)]);
  await api(m1.tok, 'POST', `/api/tasks/${S1}/complete`, {}); await sleep(1200);
  o = await runTool(pr(m1), 'change_task_status', { task_id: S1, status: 'in_progress' });
  check('끝난 업무는 거절(task_closed 또는 권한)', o.error && ['CONFLICT', 'PERMISSION_DENIED'].includes(o.error.code), o);
  o = await runTool(pr(m2), 'get_attention_items', {});
  const web = await todo(m2.tok);
  check('get_attention_items 에 «시작 가능» 포함', JSON.stringify(o).includes(`task=${S2}`) || JSON.stringify(o.items || o).includes(`"task_id":${S2}`) || JSON.stringify(o).includes(`-${S2}-baton_ready`), o.error || (o.items || []).slice(0, 3));
  check('도구 total = 화면 total', o.total === web.total, [o.total, web.total]);

  // ⑪ 프로젝트 모아 보기
  const proj = await M.Project.findOne({ where: { business_id: WS }, order: [['id', 'DESC']] });
  await M.Task.update({ project_id: proj.id }, { where: { id: [S1, S2] }, hooks: false });
  await M.Task.update({ status: 'in_progress', progress_percent: 0 }, { where: { id: [S1, S2] }, hooks: false });
  [s, j] = await api(owner.tok, 'GET', `/api/tasks/baton/slips?project_id=${proj.id}`);
  check('프로젝트 «순서 어긋남» 모아 보기', s === 200 && j.data.some((x) => x.task.id === S2 && x.reason === 'started_early' && x.blockers[0].id === S1), [s, j]);
  if (client) { [s] = await api(client.tok, 'GET', `/api/tasks/baton/slips?project_id=${proj.id}`); check('고객 모아 보기 404', s === 404, s); }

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
