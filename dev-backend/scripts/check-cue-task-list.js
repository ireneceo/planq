#!/usr/bin/env node
// Cue 업무 목록(P1-A · docs/CUSTOMER_AI_OUTCOME_PLAN.md 6장) — 개수 대조 · 저장된 초안 · 만든 번호 전부 저장 · 지금 상태의 권한 · 예약 요청 기록
//   개발 DB 전용 · 진짜 AI 0회(가짜 답). 시험 워크스페이스(6)에 만들고 지운다. 서버(3003)가 떠 있어야 한다.
//   node scripts/check-cue-task-list.js
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
const jwt = require('jsonwebtoken');
const M = require('../models');
const C = require('../services/cueTaskCount'); const TL = require('../services/cueTaskList');
const S = require('../services/cueScheduleRequest'); const tools = require('../services/cue_tools');
const BIZ = 6; const RUN = Date.now().toString(36);   // 같은 내용은 서버가 «이미 만든 것» 으로 돌려준다 — 실행마다 제목을 다르게
let bad = 0; let n = 0;
const ok = (name, cond, extra) => { n += 1; if (!cond) bad += 1; if (!cond || process.env.V) console.log(`${cond ? '✅' : '❌'} ${name}${cond || extra === undefined ? '' : ` — ${JSON.stringify(extra)}`}`); };

// ── ① 개수 세기 ──
const L7 = Array.from({ length: 7 }, (_, i) => `${i + 1}. 할 일 ${i + 1}`).join('\n');
for (const [t, prev, want] of [
  ['7개 전부 업무로 만들어 줘', '', 7], ['업무 세 개 만들어 줘', '', 3], ['위에 거 전부 업무로 만들어 줘', L7, 7], ['이거 다 만들어 줘', L7, 7],
  ['1. 견적서\n2. 회의록\n3. 발송\n업무로 추가해 줘', '', 3], ['create 5 tasks from this', '', 5], ['Turn all of these into tasks', L7, 7], ['빠진 3개도 업무 목록에 담아 줘', '', 3],
  ['업무 5개 정도로 나눠 줘', '', null], ['3~5개로 나눠 줘', '', null], ['내 업무 5개 있는데 하나 더 만들어 줘', '', null], ['견적서 업무 만들어 줘', L7, null], ['5개월 계획을 업무로 만들어 줘', '', null],
]) ok(`세기: ${t.replace(/\n/g, '/')}`, C.expectedCount(t, prev) === want, C.expectedCount(t, prev));
for (const [t, k, want] of [['전부 추가해 줘', 7, true], ['7개 전부 업무로 만들어 줘', 7, true], ['그래 그대로 다 만들어줘', 7, true], ['add them all', 7, true], ['5개 전부 추가해 줘', 7, false],
  ['전부 추가하고 담당은 이디자로 해 줘', 7, false], ['3번 빼고 다 추가해 줘', 7, false], ['전부 추가하지 마', 7, false], ['어떻게 추가해?', 7, false]]) ok(`그대로 올리기: ${t}`, C.isAddAll(t, k) === want);

// ── ② 예약 요청 ──
for (const [t, k] of [['매주 월요일에 미수금 보내 줘', 'receivables'], ['매일 아침 늦은 업무 알려 줘', 'late_tasks'], ['매일 확인 필요한 거 정리해 줘', 'needs_attention'], ['매달 1일에 매출 정리해 줘', 'other'], ['Every Monday send me overdue invoices', 'receivables']]) ok(`예약 종류: ${t}`, S.looksLikeSchedule(t) && S.kindOf(t) === k, S.kindOf(t));
for (const t of ['이번 주 늦은 업무 알려 줘', '매주 월요일 10시 회의 일정 추가해 줘', '매주 뭐가 바뀌었어?']) ok(`예약 아님: ${t}`, !S.looksLikeSchedule(t));

const call = (name, args) => ({ id: `c${Math.random()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const fake = (replies) => { const f = async (o) => { f.calls.push(o); const r = replies[f.calls.length - 1] || { content: '끝' }; return { content: r.content || '', tool_calls: r.calls || [], model: 'fake' }; }; f.calls = []; return f; };
const list = (k, extra = {}) => call('create_task_list', { requested_count: 7, goal: '파트너십 준비', tasks: Array.from({ length: k }, (_, i) => ({ title: `[확인용] ZQ 할 일 ${i + 1} ${RUN}`, ...extra })) });

(async () => {
  const made = { threads: [], tasks: new Set() };
  const since = new Date();
  try {
    const uid = async (e) => (await M.User.findOne({ where: { email: `${e}@test.planq.kr` } })).id;
    const [owner, member, other] = await Promise.all(['owner', 'member1', 'member2'].map(uid));
    const p = await tools.principalOf(member, BIZ, null);
    const conv = async (q, llm, o = {}) => tools.converse({ p, messages: [...(o.pre || []), { role: 'user', content: q }], callLLM: llm, llmOpts: { purpose: 'kb_answer' }, draft: o.draft || null });
    const cands = (r) => (r.proposal && r.proposal.candidates) || [];

    // ── ③ 개수 대조 ──
    let f = fake([{ calls: [list(1)] }, { calls: [list(7)] }]); let r = await conv('7개 전부 업무로 만들어 줘', f);
    ok('1개만 오면 한 번 다시 → 7개', cands(r).length === 7 && f.calls.length === 2, [cands(r).length, f.calls.length]);
    ok('다시 받을 때 목록 도구만', f.calls[1].toolChoice?.allowed_tools?.tools?.[0]?.function?.name === 'create_task_list');
    f = fake([{ calls: [list(1)] }, { calls: [list(1)] }, { calls: [list(7)] }]); r = await conv('7개 전부 업무로 만들어 줘', f);
    ok('그래도 모자라면 7개 중 1개를 카드가 말한다(다시는 1번뿐)', r.proposal.tool === 'task_batch' && r.proposal.requested_count === 7 && cands(r).length === 1 && f.calls.length === 2, [r.proposal.requested_count, cands(r).length, f.calls.length]);
    f = fake([{ calls: [list(5)] }, { calls: [list(2)] }]); r = await conv('7개 전부 업무로 만들어 줘', f);
    ok('두 번째가 더 모자라면 첫 번째를 쓴다', cands(r).length === 5, cands(r).length);
    f = fake([{ calls: [call('create_task', { title: '[확인용] ZQ 하나' })] }, { calls: [list(7)] }]); r = await conv('7개 전부 업무로 만들어 줘', f);
    ok('하나짜리 도구로 1개만 와도 걸린다', cands(r).length === 7);
    f = fake([{ content: '1. 가\n2. 나' }, { calls: [list(7)] }]); r = await conv('업무 7개 만들어 줘', f);
    ok('카드 없이 글로 답하면 한 번 되돌린다', cands(r).length === 7 && !!r.content, r.content);
    f = fake([{ calls: [call('create_task', { title: '[확인용] ZQ 견적서' })] }]); r = await conv('견적서 업무 만들어 줘', f);
    ok('대조 — 하나는 종전 카드 한 장', r.proposal.tool === 'create_task' && f.calls.length === 1);

    // ── ④ 금액 · 담당 · 제안 ──
    f = fake([{ calls: [call('create_task_list', { requested_count: 2, tasks: [{ title: '[확인용] ZQ 미수금 1,200,000원 확인', due_date: '2027-01-08', due_suggested: true, done_criteria: '- 입금 확인' }, { title: '[확인용] ZQ 계약금 50만원 청구', assignee_name: '없는사람' }] })] }]);
    r = await conv('계약금 50만원 청구랑 한빛 미수금 확인, 업무 2개로 만들어 줘', f, { pre: [{ role: 'system', content: '[컨텍스트]\n한빛 미수금 1,200,000원' }] });
    ok('문맥에서 본 금액은 업무 글에 안 들어간다', !/1,?200,?000/.test(JSON.stringify(cands(r))), cands(r)[0]?.title);
    ok('대조 — 사용자가 말한 금액은 남는다', /50만원/.test(cands(r)[1]?.title || ''));
    ok('제안한 마감·완료 기준·못 찾은 이름이 줄에 있다', cands(r)[0]?.due_suggested === true && !!cands(r)[0]?.done_criteria && cands(r)[1]?.assignee_name === '없는사람', cands(r));

    const dz = await M.User.findOne({ where: { email: 'member2@test.planq.kr' } });   // 묻는 사람(member1)이 아닌 멤버 — 본인을 부르면 «나» 로 비는 것이 맞다
    const two = { requested_count: 2, tasks: [{ title: '[확인용] ZQ 소개 자료', assignee_user_id: dz.id }, { title: '[확인용] ZQ 첫 미팅' }] };
    r = await conv(`소개 자료는 ${dz.name} 담당, 첫 미팅은 내가 할게. 업무 2개로 만들어 줘`, fake([{ calls: [call('create_task_list', two)] }]));
    ok('이름을 부른 줄에만 그 담당이 들어간다', cands(r)[0]?.assignee_user_id === dz.id && !cands(r)[1]?.assignee_user_id, cands(r));
    r = await conv('소개 자료랑 첫 미팅, 업무 2개로 만들어 줘', fake([{ calls: [call('create_task_list', two)] }]));
    ok('대조 — 부르지 않은 사람은 담당으로 안 넣는다', !cands(r)[0]?.assignee_user_id, cands(r));

    // ── ⑤ 저장된 초안 → 그대로 올리기 · 나머지 담기 ──
    f = fake([{ calls: [list(7)] }]); const seven = (await conv('7개 전부 업무로 만들어 줘', f)).proposal;
    const th = await M.CueThread.create({ user_id: member, kind: 'workspace', business_id: BIZ, surface: 'drawer', title: '[확인용] ZQ', turn_count: 1, last_turn_at: new Date() }); made.threads.push(th.id);
    const mkTurn = (proposal, o = {}) => M.CueTurn.create({ thread_id: th.id, user_id: member, business_id: BIZ, q: 'q', a: 'a', actions: [{ proposal, status: 'pending' }], ...o });
    const t1 = await mkTurn(seven);
    const req = (u, b) => ({ user: { id: u }, body: { history_on: 1, thread_id: th.id, ...b }, app: null });
    let d = await TL.loadDraft(req(member), { businessId: BIZ });
    ok('저장된 초안을 찾는다', d && d.turnId === t1.id && d.batch.candidates.length === 7);
    ok('남의 대화 번호로는 못 찾는다', !(await TL.loadDraft(req(owner), { businessId: BIZ })));
    f = fake([]); r = await conv('전부 추가해 줘', f, { draft: d });
    ok('«전부 추가해 줘» = AI 0회 · 저장본 그대로', f.calls.length === 0 && JSON.stringify(cands(r)) === JSON.stringify(d.batch.candidates) && r.supersedes?.turnId === t1.id);
    const short = { ...seven, candidates: seven.candidates.slice(0, 4), requested_count: 7 };
    f = fake([{ calls: [call('create_task_list', { requested_count: 3, tasks: [5, 6, 7].map((i) => ({ title: `[확인용] ZQ 할 일 ${i} ${RUN}` })) })] }]);
    r = await conv('빠진 3개도 업무 목록에 담아 줘', f, { draft: { ...d, batch: short } });
    ok('[나머지 담기] = 있던 4줄 + 새 3줄', cands(r).length === 7 && r.proposal.requested_count === 7 && new Set(cands(r).map((c) => c.idx)).size === 7, cands(r).length);

    // ── ⑥ 실제 서버 — 고침 저장 · 추가 · 번호 · 상태 · 권한 ──
    const tok = (id) => jwt.sign({ userId: id }, process.env.JWT_SECRET, { expiresIn: '10m' });
    const http = async (u, method, path, body) => { const x = await fetch(`http://127.0.0.1:3003${path}`, { method, headers: { Authorization: `Bearer ${tok(u)}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ), 'X-Workspace-Pinned': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: x.status, j: await x.json().catch(() => ({})) }; };
    let h = await http(member, 'PATCH', `/api/cue/turns/${t1.id}/cards/0`, { goal: '고친 목표', rows: [{ idx: 0, title: `[확인용] ZQ 고친 제목 ${RUN}`, cue_args: { title: 'x' } }] });
    const saved = (await M.CueTurn.findByPk(t1.id)).actions[0].proposal;
    ok('고친 목록이 저장된다(허락한 칸만)', h.status === 200 && saved.goal === '고친 목표' && saved.candidates[0].title === `[확인용] ZQ 고친 제목 ${RUN}` && saved.candidates[0].cue_args.title !== 'x', h);
    ok('남의 카드는 못 고친다', (await http(owner, 'PATCH', `/api/cue/turns/${t1.id}/cards/0`, { goal: 'x' })).status === 404);
    const body = { business_id: BIZ, mode: 'cue_batch', base_date: saved.base_date, goal: saved.goal, turn_id: t1.id, card_idx: 0, candidates: saved.candidates.map((c, i) => ({ ...c, ...(i === 1 ? { done_criteria: '표 1장', due_offset_days: -3, start_offset_days: -3 } : {}) })) };
    ok('남의 카드 번호로 추가 못 한다', (await http(owner, 'POST', '/api/tasks/ai-create/confirm', body)).status === 404);
    const [a, b] = await Promise.all([http(member, 'POST', '/api/tasks/ai-create/confirm', body), http(member, 'POST', '/api/tasks/ai-create/confirm', body)]);
    const ids = a.j.data?.task_ids || []; [...ids, ...(b.j.data?.task_ids || [])].forEach((x) => made.tasks.add(x));
    ok('동시에 두 번 눌러도 업무는 7개', ids.length === 7 && made.tasks.size === 7 && (a.j.data.count + b.j.data.count) === 7, [a.j, b.j]);
    const act = (await M.CueTurn.findByPk(t1.id)).actions[0];
    ok('번호 7개가 대화에 전부 저장된다', act.status === 'done' && act.created_ids.length === 7 && act.result.task_ids.length === 7);
    const rows = await M.Task.findAll({ where: { id: ids } });
    ok('설명 = 목표 첫 줄 + 완료 기준 끝', /목표: 고친 목표/.test(rows.find((x) => x.id === ids[1]).description || '') && /완료 기준[\s\S]*표 1장/.test(rows.find((x) => x.id === ids[1]).description || ''), rows.find((x) => x.id === ids[1]).description);
    await M.Task.update({ status: 'completed' }, { where: { id: ids[0] } });
    await M.Task.update({ vlevel: 'L1', created_by: owner, assignee_id: owner, request_by_user_id: null, title: 'ZQSECRET' }, { where: { id: ids[2] } });
    h = await http(member, 'GET', `/api/cue/threads/${th.id}/turns`); const ts = h.j.data?.tasks;
    ok('맨 위 줄 = 7개 중 완료 1 · 지연 1 · 못 봄 1', ts && ts.summary.total === 7 && ts.summary.completed === 1 && ts.summary.late === 1 && ts.summary.hidden === 1, ts && ts.summary);
    ok('못 보는 업무의 제목은 응답 어디에도 없다', !JSON.stringify(h.j).includes('ZQSECRET') && !JSON.stringify(h.j).includes('할 일 3'));
    ok('대조 — 보이는 업무 제목은 있다', JSON.stringify(ts.states).includes('할 일 4'));
    ok('남이 대화를 열면 404', (await http(other, 'GET', `/api/cue/threads/${th.id}/turns`)).status === 404);

    // ── ⑦ 부분 실패 · 새 목록이 앞 초안을 닫는다 ──
    const t2 = await mkTurn({ ...seven, candidates: seven.candidates.slice(0, 2).map((c, i) => ({ ...c, title: `[확인용] ZQ 부분 ${i} ${RUN}`, cue_args: { ...c.cue_args, title: `[확인용] ZQ 부분 ${i} ${RUN}`, ...(i ? { project_id: 99999999 } : {}) } })) });
    h = await http(member, 'POST', '/api/tasks/ai-create/confirm', { ...body, turn_id: t2.id, candidates: (await M.CueTurn.findByPk(t2.id)).actions[0].proposal.candidates });
    (h.j.data?.task_ids || []).forEach((x) => made.tasks.add(x)); const act2 = (await M.CueTurn.findByPk(t2.id)).actions[0];
    ok('일부만 되면 만든 번호는 적고 못 만든 줄은 남는다', act2.status === 'pending' && act2.created_ids.length === 1 && act2.proposal.candidates.length === 1, h.j);
    const out = await require('../services/cueHistory').saveTurn(req(member), { mode: 'workspace', businessId: BIZ, q: 'q2', answer: 'a2', proposals: [seven], supersedes: { turnId: t2.id, cardIdx: 0 } });
    ok('새 목록이 저장되면 앞 초안은 닫히고 만든 번호는 남는다', out.saved && (await M.CueTurn.findByPk(t2.id)).actions[0].status === 'dismissed' && (await M.CueTurn.findByPk(t2.id)).actions[0].created_ids.length === 1);

    // ── ⑧ 예약 요청 — 답 고정 · 하루 1건 · 원문 없음 ──
    const { Op } = require('sequelize'); const cnt = () => M.AuditLog.findAll({ where: { business_id: BIZ, action: S.ACTION, created_at: { [Op.gte]: since } } });
    await M.AuditLog.destroy({ where: { business_id: BIZ, action: S.ACTION } });
    for (let i = 0; i < 2; i += 1) { r = await conv('매주 월요일에 미수금 보내 줘', fake([{ calls: [call('note_schedule_request', {})] }])); }
    const logs = await cnt();
    ok('«아직 안 됩니다» 로 답한다', /아직 안 됩니다/.test(r.content) && !r.proposal);
    ok('같은 종류는 하루 1건 · 원문·사람 없음', logs.length === 1 && !JSON.stringify(logs).includes('월요일') && logs[0].user_id === null, logs.length);
    f = fake([{ content: '네, 보내 드릴게요' }, { calls: [call('note_schedule_request', {})] }]); r = await conv('매일 아침 늦은 업무 알려 줘', f);
    ok('모델이 놓치면 한 번 되묻는다', /아직 안 됩니다/.test(r.content) && f.calls.length === 2);
    await M.AuditLog.destroy({ where: { business_id: BIZ, action: S.ACTION } });
  } finally {
    const ids = [...made.tasks];
    const left = await M.Task.findAll({ where: { business_id: BIZ, title: { [require('sequelize').Op.like]: '[확인용] ZQ%' } }, attributes: ['id'] });
    const all = [...new Set([...ids, ...left.map((x) => x.id)])];
    if (all.length) { for (const m of ['TaskReviewer', 'TaskStatusHistory', 'TaskComment', 'TaskWatcher']) if (M[m]) await M[m].destroy({ where: { task_id: all } }).catch(() => {}); await M.Task.destroy({ where: { id: all } }).catch((e) => console.error('정리', e.message)); }
    if (made.threads.length) { await M.CueTurn.destroy({ where: { thread_id: made.threads } }); await M.CueThread.destroy({ where: { id: made.threads } }); }
  }
  console.log(bad ? `❌ ${bad}/${n} 실패` : `✅ Cue 업무 목록 ${n}/${n}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
