// 업무 후보 — 누구에게 가나 · 누가 처리하나 · 버리기/되돌리기 실호출 검사 (2026-12-28 · docs/CANDIDATE_OWNER_DESIGN.md §6)
//   node scripts/check-candidate-owner.js      (개발 DB · 포트 3003 · ws6 시험 계정 셋 · 심은 것은 끝에 지운다)
require('dotenv').config();
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 전용'); process.exit(2); }
const M = require('../models');
const ca = require('../services/candidateAccess');
const ex = require('../services/task_extractor');
const S = M.TaskCandidate.sequelize; S.options.logging = false;
const API = 'http://127.0.0.1:3003', WS = 6;
let ok = 0; const bad = [];
const is = (label, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { ok += 1; console.log(`  ✓ ${label}`); } else { bad.push(label); console.log(`  ✗ ${label} — 받음 ${g} · 기대 ${w}`); } };

(async () => {
  const made = { cand: [], conv: [], proj: [], task: [] , acct: [], thread: [] };
  const login = async (email) => {
    const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Test1234!' }) });
    const j = await r.json(); if (!j.success) throw new Error(`login ${email} ${r.status}`);
    const d = j.data; return { id: d.user.id, tk: d.token || d.accessToken || d.access_token };
  };
  const call = async (u, method, path, body) => {
    const r = await fetch(API + path, { method, headers: { Authorization: `Bearer ${u.tk}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  try {
    const O = await login('owner@test.planq.kr'), A = await login('member1@test.planq.kr'), B = await login('member2@test.planq.kr'), C = await login('client@test.planq.kr');
    const cand = async (f) => { const c = await M.TaskCandidate.create({ title: '[검사] 후보', status: 'pending', extracted_at: new Date(), source_message_ids: [], ...f }); made.cand.push(c.id); return c; };
    const room = async (users, project_id = null) => {
      const c = await M.Conversation.create({ business_id: WS, title: '[검사] 방', channel_type: 'internal', project_id }); made.conv.push(c.id);
      for (const u of users) await M.ConversationParticipant.create({ conversation_id: c.id, user_id: u.id, role: 'member' });
      return c;
    };
    const mine = async (u, id) => { const r = await call(u, 'GET', `/api/task-candidates?business_id=${WS}&scope=mine`); return r.j.data.items.find((x) => x.id === id) || null; };
    const who = async (id) => { const o = []; for (const [n, u] of [['O', O], ['A', A], ['B', B]]) { const x = await mine(u, id); if (x) o.push(`${n}:${x.triage_basis}`); } return o; };

    console.log('① 사적 방 — 관리자 있음');
    const r1 = await room([O, A]);
    const c1 = await cand({ conversation_id: r1.id });
    is('담당 없음 → 참여한 관리자에게만', await who(c1.id), ['O:admin']);
    const oth = (await call(A, 'GET', `/api/task-candidates?business_id=${WS}&scope=others&conversation_id=${r1.id}`)).j.data;
    is('권한 없는 참여자에겐 개수만(제목 0)', [oth.others_count, oth.items.length, oth.others_owner_names.length], [1, 0, 1]);
    is('출처 없는 others 400', (await call(A, 'GET', `/api/task-candidates?business_id=${WS}&scope=others`)).s, 400);
    is('방 패널(옛 목록)도 권한 있는 것만', [(await call(A, 'GET', `/api/projects/conversations/${r1.id}/task-candidates`)).j.data.length, (await call(O, 'GET', `/api/projects/conversations/${r1.id}/task-candidates`)).j.data.map((x) => x.triage_basis)], [0, ['admin']]);
    is('옛 번들 목록에도 없음', (await call(A, 'GET', `/api/tasks/extracted-candidates?business_id=${WS}`)).j.data.some((x) => x.id === c1.id), false);
    for (const [n, p, b] of [['등록', `/api/task-candidates/${c1.id}/register`, {}], ['버리기', `/api/task-candidates/${c1.id}/reject`, {}], ['합치기', `/api/task-candidates/${c1.id}/merge-into`, { task_id: 1 }], ['옛 등록', `/api/projects/task-candidates/${c1.id}/register`, {}], ['옛 버리기', `/api/projects/task-candidates/${c1.id}/reject`, {}], ['옛 합치기', `/api/projects/task-candidates/${c1.id}/merge-into/1`, {}]]) {
      const r = await call(A, 'POST', p, b); is(`권한 없는 참여자 ${n} 403`, [r.s, r.j.message], [403, 'not_triage_owner']);
    }
    is('못 보는 멤버 404', (await call(B, 'POST', `/api/task-candidates/${c1.id}/reject`, {})).s, 404);
    is('고객 403', (await call(C, 'POST', `/api/task-candidates/${c1.id}/reject`, {})).s, 403);
    await c1.update({ guessed_assignee_user_id: A.id });
    is('이름으로 확인된 담당 → 그 사람에게만', await who(c1.id), ['A:assignee']);
    const all = (await call(O, 'GET', `/api/task-candidates?business_id=${WS}&scope=all`)).j.data.items.find((x) => x.id === c1.id);
    is('대표 전체 보기 = 대신 처리', [all?.my_role, all?.triage_owners.map((x) => x.id)], ['oversee', [A.id]]);
    await c1.update({ guessed_assignee_user_id: null });
    is('담당 지우면 돌아온다', await who(c1.id), ['O:admin']);
    const c1b = await cand({ conversation_id: r1.id, extracted_by_user_id: A.id });
    is('직접 뽑은 참여자에게', await who(c1b.id), ['A:extractor']);
    is('뽑은 멤버 버리기 200', (await call(A, 'POST', `/api/task-candidates/${c1b.id}/reject`, {})).s, 200);

    console.log('② 사적 방 — 관리자 없음');
    const r2 = await room([A, B]);
    const c2 = await cand({ conversation_id: r2.id });
    is('참여자 모두 · 대표에겐 안 감', await who(c2.id), ['A:participants', 'B:participants']);
    is('대표 전체 보기에도 없음(누수 0)', (await call(O, 'GET', `/api/task-candidates?business_id=${WS}&scope=all`)).j.data.items.some((x) => x.id === c2.id), false);
    is('대표 처리 404', (await call(O, 'POST', `/api/task-candidates/${c2.id}/reject`, {})).s, 404);

    console.log('③ 프로젝트 대화');
    const p = await M.Project.create({ business_id: WS, name: '[검사] 후보 프로젝트', owner_user_id: O.id, status: 'active' }); made.proj.push(p.id);
    const pm = await M.ProjectMember.create({ project_id: p.id, user_id: A.id, role: '디자인', is_pm: true });
    await M.ProjectMember.findOrCreate({ where: { project_id: p.id, user_id: B.id }, defaults: { role: '개발', is_pm: false } });
    await M.ProjectMember.destroy({ where: { project_id: p.id, user_id: O.id } });
    const r3 = await room([O, A, B], p.id);
    const c3 = await cand({ conversation_id: r3.id, project_id: p.id });
    is('PM 에게만', await who(c3.id), ['A:pm']);
    is('일반 멤버 프로젝트 패널 0', (await call(B, 'GET', `/api/projects/${p.id}/task-candidates`)).j.data.length, 0);
    is('일반 멤버 처리 403', (await call(B, 'POST', `/api/task-candidates/${c3.id}/reject`, {})).j.message, 'not_triage_owner');
    await pm.update({ is_pm: false });
    is('PM 없으면 대표·관리자', await who(c3.id), ['O:admin']);

    console.log('④ 버리기·되돌리기');
    const todo = async () => (await call(O, 'GET', `/api/dashboard/todo?business_id=${WS}`)).j.data.candidateCount;
    const list = async () => (await call(O, 'GET', `/api/task-candidates?business_id=${WS}&scope=mine`)).j.data.mine_count;
    const n0 = await todo(); is('배지 = 목록', n0, await list());
    const ev = () => M.WorkEvent.count({ where: { source_type: 'candidate', source_id: c1.id, kind: 'candidate.rejected' } });
    is('사유 없이 버리기 200', (await call(O, 'POST', `/api/task-candidates/${c1.id}/reject`, {})).s, 200);
    is('배지 −1 · 버림 기록 1', [await todo(), await ev()], [n0 - 1, 1]);
    is('남은 되돌리기 404/409(못 봄·남의 것)', [(await call(B, 'POST', '/api/task-candidates/restore', { ids: [c1.id] })).s, (await call(A, 'POST', '/api/task-candidates/restore', { ids: [c1.id] })).s], [404, 403]);
    const rs = await call(O, 'POST', '/api/task-candidates/restore', { ids: [c1.id] });
    await c1.reload();
    is('되돌리기 200 · 다시 대기 · 배지 원래대로 · 기록 걷힘', [rs.s, c1.status, c1.resolved_at, await todo(), await ev()], [200, 'pending', null, n0, 0]);
    is('대기 중 되돌리기 409', (await call(O, 'POST', '/api/task-candidates/restore', { ids: [c1.id] })).s, 409);
    is('틀린 사유 400', (await call(O, 'POST', `/api/task-candidates/${c1.id}/reject`, { reason: 'x' })).s, 400);
    await call(O, 'POST', `/api/task-candidates/${c1.id}/reject`, {});
    is('다시 버리면 기록도 다시', await ev(), 1);
    await c1.update({ resolved_at: new Date(Date.now() - 11 * 60000) });
    is('11분 지나면 409', [(await call(O, 'POST', '/api/task-candidates/restore', { ids: [c1.id] })).j.message], ['restore_window_passed']);
    await c1.update({ resolved_at: new Date(), resolved_by_user_id: A.id });
    is('남이 버린 것 409', (await call(O, 'POST', '/api/task-candidates/restore', { ids: [c1.id] })).s, 409);
    const reg = await call(O, 'POST', `/api/task-candidates/${c3.id}/register`, { title: '[검사] 업무', assignee_id: O.id });
    made.task.push(reg.j.data?.task?.id);
    is('등록 201 · 등록된 것 되돌리기 409', [reg.s, (await call(O, 'POST', '/api/task-candidates/restore', { ids: [c3.id] })).s], [201, 409]);
    is('빈 ids 400', (await call(O, 'POST', '/api/task-candidates/restore', { ids: [] })).s, 400);
    const audits = async (a) => (await S.query('SELECT COUNT(*) n FROM audit_logs WHERE action = ? AND target_id = ?', { replacements: [a, c1.id] }))[0][0].n;
    await new Promise((r) => setTimeout(r, 300));
    is('감사 reject 2 · restore 1', [Number(await audits('task_candidate.reject')), Number(await audits('task_candidate.restore'))], [2, 1]);

    console.log('⑤ 메일함');
    const acct = async (f) => { const a = await M.EmailAccount.create({ business_id: WS, email: `chk${Date.now()}${Math.floor(Math.random() * 1e4)}@example.com`, display_name: '[검사]', imap_host: 'imap.example.invalid', imap_username: 'x', is_active: false, status: 'disabled', ...f }, { validate: false }); made.acct.push(a.id); return a; };
    const mailCand = async (a, status = 'open', f = {}) => { const t = await M.EmailThread.create({ business_id: WS, account_id: a.id, subject: '[검사]', status, last_message_at: new Date() }, { validate: false }); made.thread.push(t.id); return cand({ email_thread_id: t.id, business_id: WS, ...f }); };
    try {
      const shared = await acct({}), personal = await acct({ owner_user_id: A.id });
      const m1 = await mailCand(shared), m2 = await mailCand(personal);
      is('공용 책임자 없음 → 관리자', await who(m1.id), ['O:admin']);
      is('공용 메일 일반 사용자 옛 문 403', (await call(A, 'POST', `/api/businesses/${WS}/email-threads/${m1.email_thread_id}/task-candidates/${m1.id}/reject`, {})).j.message, 'not_triage_owner');
      is('공용 메일 패널 목록 — 일반 0 · 대표 1', [(await call(A, 'GET', `/api/businesses/${WS}/email-threads/${m1.email_thread_id}/task-candidates`)).j.data.length, (await call(O, 'GET', `/api/businesses/${WS}/email-threads/${m1.email_thread_id}/task-candidates`)).j.data.length], [0, 1]);
      await shared.update({ responsible_user_id: B.id });
      is('공용 책임자 있음 → 책임자', await who(m1.id), ['B:mailResponsible']);
      is('개인 메일함 → 주인', await who(m2.id), ['A:mailOwner']);
      const m3 = await mailCand(personal, 'archived');
      is('보관 메일 — 모음엔 없음 · 패널에선 처리됨', [await who(m3.id), (await call(A, 'GET', `/api/businesses/${WS}/email-threads/${m3.email_thread_id}/task-candidates`)).j.data.length, (await call(A, 'POST', `/api/task-candidates/${m3.id}/reject`, {})).s], [[], 1, 200]);
    } catch (e) { bad.push('메일'); console.log('  ✗ 메일 —', e.message); }

    console.log('⑥ 노트');
    const nt = await cand({ business_id: WS, qnote_session_id: 990000001, extracted_by_user_id: A.id });
    is('뽑은 사람에게만', await who(nt.id), ['A:extractor']);
    const nl = (await call(A, 'GET', `/api/businesses/${WS}/qnote-sessions/990000001/task-candidates`)).j.data.find((x) => x.id === nt.id);
    is('노트 목록도 «왜 내 것» 을 싣는다', [nl?.my_role, nl?.triage_basis], ['owner', 'extractor']);
    is('남의 노트 목록 0', (await call(O, 'GET', `/api/businesses/${WS}/qnote-sessions/990000001/task-candidates`)).j.data?.length || 0, 0);
    is('남이 옛 노트 문 404 · 본인 200', [(await call(O, 'POST', `/api/businesses/${WS}/qnote-sessions/990000001/task-candidates/${nt.id}/reject`, {})).s, (await call(A, 'POST', `/api/businesses/${WS}/qnote-sessions/990000001/task-candidates/${nt.id}/reject`, {})).s], [404, 200]);

    console.log('⑦ 담당 추정');
    const pool = new Map([[A.id, { user_id: A.id, role: '디자인', accountName: '이디자', displayName: '이디자' }], [B.id, { user_id: B.id, role: '개발', accountName: '박개발', displayName: '박개발' }]]);
    const [g1, g2, g3] = ex.resolveAssignees([{ guessed_role: '디자인' }, { guessed_assignee_name: '이디자', guessed_role: '디자인' }, { guessed_role: 'null' }], pool);
    is('역할만 → 담당 없음 · 이름 → 담당', [g1.guessed_assignee_user_id, g1.guessed_role, g2.guessed_assignee_user_id, g2.guessed_role, g3.guessed_role], [null, '디자인', A.id, null, null]);

    console.log('⑧ 대기 후보 전수 — 책임자 0명');
    const [bz] = await S.query('SELECT id FROM businesses WHERE deleted_at IS NULL');
    let seen = 0; const zero = [];
    for (const b of bz) {
      const memo = ca.newMemo();
      for (const c of await ca.loadPending(b.id)) { seen += 1; if (!(await ca.triageOwnersOf(memo, b.id, c)).length) zero.push(`${b.id}:${c.id}:${c._source}`); }
    }
    console.log(`  (${seen}건 봄)`);
    is('0명 없음', [seen > 0, zero], [true, []]);
  } catch (e) { bad.push('실행'); console.log('  ✗ 실행 —', e.stack); } finally {
    for (const id of made.task.filter(Boolean)) await M.Task.destroy({ where: { id } }).catch((e) => console.log('정리', e.message));
    await M.TaskCandidate.destroy({ where: { id: made.cand } });
    await M.WorkEvent.destroy({ where: { source_type: 'candidate', source_id: made.cand } });
    await M.EmailThread.destroy({ where: { id: made.thread } }); await M.EmailAccount.destroy({ where: { id: made.acct } });
    await M.ConversationParticipant.destroy({ where: { conversation_id: made.conv } }); await M.Conversation.destroy({ where: { id: made.conv } });
    await M.ProjectMember.destroy({ where: { project_id: made.proj } }); await M.Project.destroy({ where: { id: made.proj } }).catch((e) => console.log('정리', e.message));
  }
  console.log(`통과 ${ok} · 실패 ${bad.length}${bad.length ? ` — ${bad.join(' / ')}` : ''}`);
  process.exit(bad.length ? 1 : 0);
})();
