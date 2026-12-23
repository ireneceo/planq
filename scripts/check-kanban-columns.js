#!/usr/bin/env node
// Q task 카드 보기 — 어떤 업무든 꼭 한 칸에 들어가는가 (2026-12-23 · components/QTask/kanbanColumns.ts)
//   보드 3 × 상태 전부(+미확인 요청·지난 마감·모르는 값) × 역할(담당·컨펌자·함께·의뢰자). 칸 이름은 ko/en 번역이 있어야 한다.
//   대조군: KC_CONTROL=1 이면 옛 «이번 주» 조건(내 담당 5칸)을 흉내 내 FAIL 해야 한다.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const ts = require(path.join(__dirname, '../dev-frontend/node_modules/typescript'));

const SRC = path.join(__dirname, '../dev-frontend/src');
function loadTs(rel) {
  const file = path.join(SRC, rel);
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const origReq = m.require.bind(m);
  m.require = (id) => (id.startsWith('.') ? loadTs(path.relative(SRC, path.resolve(path.dirname(file), id)) + '.ts') : origReq(id));
  m._compile(out, file);
  return m.exports;
}

const { groupKanban, kanbanColumnKey, kanbanBoardOf } = loadTs('components/QTask/kanbanColumns.ts');
const { STATUS_CODES, displayStatus } = loadTs('utils/taskLabel.ts');
const ME = 7, OTHER = 9, TODAY = '2026-12-23';
const labels = ['ko', 'en'].map((l) => JSON.parse(fs.readFileSync(path.join(SRC, `../public/locales/${l}/qtask.json`), 'utf8')).columnGroup);

const group = process.env.KC_CONTROL === '1'
  ? (tasks, board) => (board !== 'week' ? groupKanban(tasks, board, ME, TODAY)
    : ['task_requested', 'waiting', 'in_progress', 'external_review', 'revision_requested']
      .map((key) => ({ key, items: tasks.filter((x) => x.assignee_id === ME && displayStatus(x, TODAY) === key) })))
  : (tasks, board) => groupKanban(tasks, board, ME, TODAY);

let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}${got === undefined ? '' : `: ${got}`}`); } };

const roles = {
  assignee: { assignee_id: ME, request_by_user_id: ME },
  reviewer: { assignee_id: OTHER, reviewers: [{ user_id: ME }] },
  collab: { assignee_id: OTHER, watchers: [{ user_id: ME, role: 'collaborator' }] },
  requester: { assignee_id: OTHER, request_by_user_id: ME },
};
const dates = { none: {}, past: { due_date: '2026-12-01' }, future: { due_date: '2026-12-30' } };
const sources = { manual: { source: 'manual' }, unacked: { source: 'internal_request', request_ack_at: null } };
const statuses = [...STATUS_CODES.filter((s) => s !== 'task_requested'), 'brand_new_status'];

const all = [];
for (const [r, role] of Object.entries(roles)) for (const status of statuses)
  for (const [d, date] of Object.entries(dates)) for (const [s, src] of Object.entries(sources))
    all.push({ id: `${r}/${status}/${d}/${s}`, status, ...role, ...date, ...src });

for (const board of ['week', 'requested', 'observer']) {
  for (const task of all) {
    const cols = group([task], board).filter((c) => c.items.length);
    ok(`${board} ${task.id} 칸 수`, cols.length === 1, cols.length);
    for (const c of cols) if (task.status !== 'brand_new_status') ok(`${board} 칸 이름 ${c.key}`, labels.every((l) => l[c.key]));
  }
  const cols = group(all, board);
  ok(`${board} 합 = 목록`, cols.reduce((n, c) => n + c.items.length, 0) === all.length);
  ok(`${board} 빈 칸 없음`, cols.every((c) => c.items.length));
}
// 이번 주 — 역할에 맞는 이름
const wk = (t) => kanbanColumnKey(t, 'week', ME, TODAY);
ok('내 확인중', wk({ ...roles.assignee, status: 'reviewing' }) === 'reviewing_self');
ok('컨펌자 확인중', wk({ ...roles.reviewer, status: 'reviewing' }) === 'reviewReceived');
ok('함께 확인중', wk({ ...roles.collab, status: 'reviewing' }) === 'reviewing_obs');
ok('지난 미진행', wk({ ...roles.assignee, status: 'not_started', due_date: '2026-12-01' }) === 'not_started');
ok('보드', kanbanBoardOf('mine', 'week') === 'week' && kanbanBoardOf('mine', 'requested') === 'requested' && kanbanBoardOf('workspace', 'week') === 'observer');

console.log(`kanban-columns: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
