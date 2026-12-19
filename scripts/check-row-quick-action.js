#!/usr/bin/env node
// 업무 목록 앞자리 판정표 — components/QTask/popoutQuickAction.ts (2026-12-19 · docs/TASK_ROW_QUICK_REVIEW_DESIGN.md)
//   팝아웃·메인 표·폰 행이 같이 쓰는 순수 함수라 표 하나로 잰다. TS 를 typescript 로 옮겨(빌드 없이) 그대로 부른다.
//   양성 대조군: QA_CONTROL=1 이면 옛 판정(ack 없음 · submit 은 진행 중·수정요청만)을 흉내 내 표가 FAIL 하는지 본다.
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

const { quickActionFor, rowAckPending } = loadTs('components/QTask/popoutQuickAction.ts');
const control = process.env.QA_CONTROL === '1';
const qa = control
  ? (status, rc, me) => {   // 옛 판정
    if (!me) return 'none'; if (status === 'canceled') return 'none';
    if (status === 'completed') return rc === 0 ? 'uncheck' : 'checked_locked';
    if (status === 'reviewing') return 'reviewing'; if (rc === 0) return 'complete';
    if (status === 'in_progress' || status === 'revision_requested') return 'submit'; return 'none';
  }
  : quickActionFor;

const ME = 7, OTHER = 9;
const unacked = (status, extra = {}) => ({ status, assignee_id: ME, request_by_user_id: OTHER, request_ack_at: null, source: 'internal_request', ...extra });
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got} want ${want}`); }
}
const row = (t, rc) => qa(t.status, rc, t.assignee_id === ME, rowAckPending(t, ME));

// ① 미확인 받은 요청 → ack (컨펌자 0/1 · 시작 전/진행대기/진행 중)
for (const st of ['not_started', 'waiting', 'in_progress']) for (const rc of [0, 1]) eq(`unacked ${st} rc${rc}`, row(unacked(st), rc), 'ack');
// ② 확인함 + 컨펌자 → submit (시작 전·진행대기·진행 중·수정요청)
for (const st of ['not_started', 'waiting', 'in_progress', 'revision_requested']) eq(`acked ${st} rc1`, row(unacked(st, { request_ack_at: '2026-12-19' }), 1), 'submit');
// ③ 확인 중 = 표시만 (미확인이라도 reviewing 은 요청확인 단계가 아님)
eq('reviewing rc1', row(unacked('reviewing'), 1), 'reviewing');
// ④ 완료
eq('completed rc0', row(unacked('completed'), 0), 'uncheck');
eq('completed rc1', row(unacked('completed'), 1), 'checked_locked');
// ⑤ 취소 · 보류(컨펌자 있음)
eq('canceled', row(unacked('canceled'), 1), 'none');
eq('on_hold rc1', row(unacked('on_hold', { request_ack_at: 'x' }), 1), 'none');
eq('done_feedback rc1', row(unacked('done_feedback', { request_ack_at: 'x' }), 1), 'none');
// ⑥ 담당자 아님 → 전부 없음
eq('not assignee unacked', row(unacked('not_started', { assignee_id: OTHER }), 1), 'none');
// ⑦ 직접 만든 업무(manual) → ack 아님 · 내가 요청한 내 업무 → ack 아님
eq('manual not ack', row(unacked('not_started', { source: 'manual' }), 0), 'complete');
eq('self request not ack', row(unacked('not_started', { request_by_user_id: ME }), 1), 'submit');
// ⑧ 컨펌자 없는 확인함 업무 = 완료 체크 그대로
eq('acked rc0', row(unacked('in_progress', { request_ack_at: 'x' }), 0), 'complete');

console.log(`${control ? '[대조군] ' : ''}row quick action: ${pass} PASS · ${fail} FAIL`);
process.exit(control ? (fail > 0 ? 0 : 1) : (fail > 0 ? 1 : 0));
