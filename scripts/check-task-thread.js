#!/usr/bin/env node
// 업무 상세 댓글 흐름의 «행동 줄» 표 검사 — components/QTask/taskThreadEvents.ts buildThread (2026-12-22 · D74)
//   한 행동이 **정확히 한 번** 말해지는가: 확인 요청(메모 유/무 × 결과물 유/무) · 승인(메모 유/무) · 수정 요청.
//   양성 대조군: TT_CONTROL=1 이면 짝짓기 재료(context·review_round)를 지워 중복이 생기고 표가 FAIL 한다.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const ts = require(path.join(__dirname, '../dev-frontend/node_modules/typescript'));
const file = path.join(__dirname, '../dev-frontend/src/components/QTask/taskThreadEvents.ts');
const m = new Module(file, module);
m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, file);
const { buildThread } = m.exports;
const control = process.env.TT_CONTROL === '1';

const T = (s) => `2026-12-22T01:00:${String(s).padStart(2, '0')}.000Z`;
const A = { id: 1, name: '루아' }; const R = { id: 2, name: '아이린' };
const h = (id, event_type, s, x = {}) => ({ id, event_type, to_status: null, actor_role: null, round: null, createdAt: T(s), actor: A, ...x });
const c = (id, s, context, author = A) => ({ id, createdAt: T(s), author, context: control ? null : context });
const v = (id, s, rr) => ({ id, round: id, reviewRound: control ? null : rr, submitted: rr != null, at: T(s), who: A.name, whoId: A.id });
// 사람이 읽는 글자로 — 확인요청:S 승인:A 결과물:V 댓글:C
const say = (nodes) => nodes.map((n) => (n.kind === 'version' ? (n.submitted ? 'S+V' : 'V') : n.kind === 'event' ? n.action
  : n.comment.context === 'submit' ? 'C(S)' : n.comment.context === 'approve' ? 'C(A)' : n.comment.context === 'revision' ? 'C(R)' : 'C')).join(' ');

const cases = [
  ['확인요청 — 메모 없음·결과물 없음', [], [], [h(1, 'review_submit', 1, { round: 1 })], 'submit'],
  ['확인요청 — 메모 없음·결과물 있음', [], [v(1, 1, 1)], [h(1, 'review_submit', 1, { round: 1 })], 'S+V'],
  ['확인요청 — 메모 있음·결과물 없음', [c(9, 1, 'submit')], [], [h(1, 'review_submit', 1, { round: 1, note: 'ㄱ' })], 'C(S)'],
  ['확인요청 — 메모 있음·결과물 있음', [c(9, 2, 'submit')], [v(1, 1, 1)], [h(1, 'review_submit', 1, { round: 1, note: 'ㄱ' })], 'V C(S)'],
  ['승인 — 메모 없음', [], [], [h(1, 'approve', 3, { actor: R, actor_role: 'reviewer' })], 'approve'],
  ['승인 — 메모 있음', [c(9, 3, 'approve', R)], [], [h(1, 'approve', 3, { actor: R, note: 'ㄱ' })], 'C(A)'],
  ['승인 메모가 안 보이는 사람(고객) — 줄이 말한다', [], [], [h(1, 'approve', 3, { actor: R, note: '내부 메모' })], 'approve'],
  ['수정 요청 — 댓글만', [c(9, 3, 'revision', R)], [], [h(1, 'revision', 3, { actor: R })], 'C(R)'],
  ['두 회차 — 첫째만 메모', [c(9, 1, 'submit')], [], [h(1, 'review_submit', 1, { round: 1, note: 'ㄱ' }), h(2, 'review_submit', 30, { round: 2 })], 'C(S) submit'],
  ['메모 없이 보낸 직후(5초) 메모로 다시 — 첫 줄이 사라지지 않는다', [c(9, 6, 'submit')], [v(1, 6, 2)], [h(1, 'review_submit', 1, { round: 1 }), h(2, 'review_submit', 6, { round: 2, note: 'ㄱ' })], 'submit V C(S)'],
  ['저장본 버전은 확인 요청이 아니다', [], [v(1, 1, null)], [], 'V'],
  ['요청 확인·취소·되돌림·완료', [], [], [h(1, 'ack', 1), h(2, 'review_cancel', 2), h(3, 'revert', 3, { actor_role: 'reviewer' }), h(4, 'revert', 4, { to_status: 'in_progress' }), h(5, 'completed', 5)], 'ack cancelReview revertDecision revertStatus completed'],
  ['목록 체크로 완료 = 완료 · 진행 시작·담당 변경은 없음', [], [], [h(1, 'status_change', 1, { to_status: 'in_progress' }), h(2, 'assignee_change', 2), h(3, 'status_change', 3, { to_status: 'completed' })], 'completed'],
  ['시각 없는 새 댓글은 맨 아래', [{ id: 9, author: A, context: null }], [], [h(1, 'ack', 50)], 'ack C'],
];
let fail = 0;
for (const [name, cs, vs, hs, want] of cases) {
  const nodes = buildThread(cs, vs, hs);
  const got = say(nodes); const leak = JSON.stringify(nodes).includes('내부 메모');
  const ok = got === want && !leak; if (!ok) fail += 1;
  console.log(`${ok ? '✓' : '✗'} ${name} — ${got}${ok ? '' : ` (기대 ${want}${leak ? ' · 메모 원문 샘' : ''})`}`);
}
console.log(`\n${cases.length - fail}/${cases.length} 통과`);
process.exit(fail ? 1 : 0);
