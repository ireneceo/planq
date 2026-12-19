#!/usr/bin/env node
// 공용 메일함 «볼 수 있는 사람» 명단 — 회귀 검사 (2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §7 A2)
//   실제 HTTP(3003) + dev DB. ws 6 공용 메일함 help-check(647)의 명단을 바꿔 보고 끝에 원래대로 되돌린다.
//   owner=15(김오너) · member1=16(이디자) · member2=17(박개발, 이 메일함 책임자).
//   양성 대조군: «모든 멤버» 로 되돌리면 member2 에게 다시 보인다(닫힘이 명단 때문이라는 증명).
//   사용: node scripts/checks/mail-viewers.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../../models');
const MV = require('../../services/mailViewers');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
const ACC = 647;
let fail = 0; let pass = 0;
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
async function login(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, WS) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}
const P = (p) => `/api/businesses/${WS}${p}`;
async function seesAccount(u) {
  const [, d] = await api(u.tok, 'GET', P('/mail-accounts'));
  const list = (d && d.data && (d.data.accounts || d.data)) || [];
  return list.some((a) => a.id === ACC);
}
async function threadIds(u) {
  const [, d] = await api(u.tok, 'GET', P('/email-threads?folder=all&limit=500'));
  return new Set(((d && d.data) || []).map((t) => t.id));
}

(async () => {
  const owner = await login('owner');
  const m1 = await login('member');
  const m2 = await login('member2');
  // 명단을 «고른 사람만» 으로 저장하면 이 메일함 답변 업무가 L1 로 좁혀지고 빠진 사람 담당이 풀린다(afterViewersChanged) —
  //   A2·A5 둘 다 그렇게 하므로 맨 처음 상태를 잡아 두고 맨 끝에 되돌린다(시험이 시험 데이터를 바꿔 두지 않게).
  const replyTasks0 = await M.Task.findAll({
    where: { id: (await M.EmailThread.findAll({ where: { account_id: ACC }, attributes: ['reply_task_id'], raw: true })).map((r) => r.reply_task_id).filter(Boolean) },
    attributes: ['id', 'vlevel', 'assignee_id', 'target_member_ids'], raw: true,
  });
  const acc0 = await M.EmailAccount.findByPk(ACC, { raw: true });
  const rows0 = await M.EmailAccountViewer.findAll({ where: { email_account_id: ACC }, raw: true });
  const thread = await M.EmailThread.findOne({ where: { business_id: WS, account_id: ACC }, order: [['id', 'DESC']], raw: true });
  if (!thread) throw new Error('647 스레드 없음');
  // 시험 담당 행(member2 가 이 스레드 답변 담당) — 빠질 때 내려가는지 본다
  const [part, partCreated] = await M.EmailThreadParticipant.findOrCreate({ where: { thread_id: thread.id, user_id: m2.id }, defaults: { thread_id: thread.id, user_id: m2.id, is_assigned: false } });
  const part0 = { is_assigned: part.is_assigned };
  await part.update({ is_assigned: true });

  try {
    // 1. 지금(모든 멤버) — 명단 읽기
    let [s, d] = await api(owner.tok, 'GET', P(`/email-accounts/${ACC}/viewers`));
    const ids = new Set(((d && d.data && d.data.viewers) || []).map((v) => v.user_id));
    check('1 «모든 멤버» 명단 = 활성 사람 멤버(대표·두 멤버 포함 · AI 제외)', s === 200 && d.data.mode === 'all' && ids.has(15) && ids.has(16) && ids.has(17) && !ids.has(19), { s, ids: [...ids] });
    check('1b member2 도 그 메일함을 본다(대조 시작점)', await seesAccount(m2) && (await threadIds(m2)).has(thread.id));

    // 2. 멤버는 못 바꾼다
    [s] = await api(m1.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [16] });
    check('2 멤버의 명단 저장 → 403', s === 403, { s });

    // 3. 잘못된 명단
    [s, d] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [19] });
    check('3 AI 를 명단에 → 400 invalid_viewer', s === 400 && d.message === 'invalid_viewer', { s, m: d && d.message });
    [s, d] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [] });
    check('3b 빈 명단 → 400 viewers_required', s === 400 && d.message === 'viewers_required', { s, m: d && d.message });

    // 4. 미리보기 = 저장
    [s, d] = await api(owner.tok, 'POST', P(`/email-accounts/${ACC}/viewers/preview`), { mode: 'list', user_ids: [15, 16] });
    const pv = d && d.data;
    check('4 미리보기 — member2 가 빠지고 담당 1+·책임자 비움', s === 200 && pv.removed.some((r) => r.user_id === 17) && pv.cleared.assigned >= 1 && pv.cleared.responsible === true, { s, pv });
    const assigned0 = (await M.EmailAccount.findByPk(ACC, { raw: true })).responsible_user_id;
    check('4b 미리보기는 쓰지 않는다(책임자 그대로)', assigned0 === 17, { assigned0 });
    [s, d] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [15, 16] });
    check('4c 저장 수 = 미리보기 수', s === 200 && JSON.stringify(d.data.cleared) === JSON.stringify(pv.cleared), { s, saved: d && d.data, pv });

    // 5. 효과
    const accNow = await M.EmailAccount.findByPk(ACC, { raw: true });
    const partNow = await M.EmailThreadParticipant.findOne({ where: { thread_id: thread.id, user_id: m2.id }, raw: true });
    check('5 책임자 비움 · member2 담당 내려감', accNow.responsible_user_id === null && !partNow.is_assigned, { r: accNow.responsible_user_id, a: partNow.is_assigned });
    check('5b member2 — 메일함 목록·스레드 목록에서 사라짐', !(await seesAccount(m2)) && !(await threadIds(m2)).has(thread.id));
    [s] = await api(m2.tok, 'GET', P(`/email-threads/${thread.id}`));
    check('5c member2 — 스레드 상세 404', s === 404 || s === 403, { s });
    [s] = await api(m2.tok, 'GET', P(`/email-accounts/${ACC}/viewers`));
    check('5d member2 — 명단 읽기도 404(있다는 것도 모름)', s === 404, { s });
    check('5e member1 — 그대로 본다', await seesAccount(m1) && (await threadIds(m1)).has(thread.id));
    const aud = (await MV.viewerIdsOf(WS, accNow)).map((v) => v.user_id);
    check('5f 읽음 표시·알림 대상(viewerIdsOf) = 명단 둘', aud.length === 2 && aud.includes(15) && aud.includes(16), { aud });

    // 6. 책임자·담당은 명단 안에서만
    [s, d] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}`), { responsible_user_id: 17 });
    check('6 명단 밖 사람을 책임자로 → 400 not_a_viewer', s === 400 && d.message === 'not_a_viewer', { s, m: d && d.message });
    [s, d] = await api(owner.tok, 'POST', P(`/email-threads/${thread.id}/assign`), { user_id: 17 });
    check('6b 명단 밖 사람을 답변 담당으로 → 400', s === 400, { s, m: d && d.message });

    // 7. 대표가 명단 밖이어도 관리는 한다
    [s] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [16] });
    [, d] = await api(owner.tok, 'GET', P('/email-accounts'));
    const row = ((d && d.data) || []).find((a) => a.id === ACC);
    check('7 대표 명단 밖 — 설정 목록엔 can_view:false 로 남음', s === 200 && row && row.can_view === false && row.viewer_mode === 'list', { s, row: row && { can_view: row.can_view, vm: row.viewer_mode } });
    check('7b 대표 명단 밖 — 메일 목록엔 없음', !(await threadIds(owner)).has(thread.id));

    // 8. 명단의 사람이 다 나가면 대표에게(아무도 못 보는 메일함 없음)
    await M.EmailAccountViewer.destroy({ where: { email_account_id: ACC } });
    await M.EmailAccountViewer.create({ business_id: WS, email_account_id: ACC, user_id: 19, added_by: 15 });   // AI 만 남은 명단(= 사람 0)
    const fb = (await MV.viewerIdsOf(WS, await M.EmailAccount.findByPk(ACC, { raw: true }))).map((v) => v.user_id);
    check('8 사람 0 명단 → 활성 대표만', fb.length >= 1 && fb.every((u) => [15].includes(u)), { fb });

    // 9. 양성 대조군 — «모든 멤버» 로 되돌리면 다시 보인다
    [s] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'all' });
    check('9 «모든 멤버» 로 → member2 다시 보임(대조군)', s === 200 && await seesAccount(m2) && (await threadIds(m2)).has(thread.id), { s });
  } finally {
    await M.EmailAccount.update({ viewer_mode: acc0.viewer_mode, responsible_user_id: acc0.responsible_user_id }, { where: { id: ACC } });
    await M.EmailAccountViewer.destroy({ where: { email_account_id: ACC } });
    for (const r of rows0) await M.EmailAccountViewer.create(r);
    if (partCreated) await M.EmailThreadParticipant.destroy({ where: { thread_id: thread.id, user_id: m2.id } });
    else await M.EmailThreadParticipant.update(part0, { where: { thread_id: thread.id, user_id: m2.id } });
  }
  // ── A3 첨부 파일 — 메일함 425(공용) 첨부 file 14934(L3 · 올린 사람 = 대표) ──
  const ACC3 = 425; const FID = 14934;
  const acc3 = await M.EmailAccount.findByPk(ACC3, { raw: true });
  const rows3 = await M.EmailAccountViewer.findAll({ where: { email_account_id: ACC3 }, raw: true });
  const fname = (await M.File.findByPk(FID, { raw: true })).file_name;
  const inList = async (u) => { const [, d] = await api(u.tok, 'GET', `/api/files/${WS}?ids=${FID}`); return ((d && d.data) || []).some((f) => f.id === FID); };
  // 내려받기 — 이 시험 파일은 바이트가 없어 통과하면 410(file_missing). 권한에서 막히면 403/404.
  const dl = async (u) => { const st = (await api(u.tok, 'GET', `/api/files/${WS}/${FID}/download`))[0]; return st === 410 ? 200 : st; };
  const found = async (u) => { const [, d] = await api(u.tok, 'GET', `/api/search?business_id=${WS}&q=${encodeURIComponent(fname.slice(6, 14))}&limit=20`); return (((d && d.data) || {}).files || []).some((f) => f.id === FID); };
  try {
    const search0 = await found(m2);
    check('A3-0 대조 시작점 — «모든 멤버» 에선 member2 가 첨부를 목록·내려받기로 본다', await inList(m2) && (await dl(m2)) === 200, { search0 });
    await M.EmailAccount.update({ viewer_mode: 'list' }, { where: { id: ACC3 } });
    await M.EmailAccountViewer.destroy({ where: { email_account_id: ACC3 } });
    await M.EmailAccountViewer.create({ business_id: WS, email_account_id: ACC3, user_id: 16, added_by: 15 });
    for (const [nm, u] of [['member2', m2], ['owner(올린 사람)', owner]]) {
      const d = await dl(u);
      const li = await inList(u); const se = await found(u);
      check(`A3-1 ${nm} — Q file 목록에 없음 · 내려받기 403/404 · 검색 0`, !li && (d === 403 || d === 404) && !se, { d, li, se });
    }
    check('A3-2 member1(명단) — 목록·내려받기 200', await inList(m1) && (await dl(m1)) === 200);
  } finally {
    await M.EmailAccount.update({ viewer_mode: acc3.viewer_mode }, { where: { id: ACC3 } });
    await M.EmailAccountViewer.destroy({ where: { email_account_id: ACC3 } });
    for (const r of rows3) await M.EmailAccountViewer.create(r);
  }
  check('A3-3 되돌리면 owner 다시 내려받기 200(대조군)', (await dl(owner)) === 200);

  // ── A5 답변 업무 — «메일 답변: <제목>» 이 명단 밖으로 나가지 않는다 (2026-12-19 Fable 게이트 FAIL 차단 2) ──
  //   647 의 답변 업무 7825 에 member2 를 담당으로 두고 명단 [owner, member1] 로 바꾼다 → L1 로 좁혀지고 담당이 비고 member2 검색·상세에서 사라진다.
  //   출처 링크: member2 가 만든 일반 업무에 그 메일을 붙여 두면 명단 밖일 때 source_ref 가 비고, 명단 안 member1 에게는 보인다.
  const th5 = await M.EmailThread.findOne({ where: { account_id: ACC, reply_task_id: { [require('sequelize').Op.ne]: null } } });
  const task5 = th5 && await M.Task.findByPk(th5.reply_task_id);
  if (!task5) { check('A5 준비 — 647 에 답변 업무가 있다', false); } else {
    const snap = replyTasks0.find((t) => t.id === task5.id) || task5;
    const t0 = { vlevel: snap.vlevel, assignee_id: snap.assignee_id, target_member_ids: snap.target_member_ids };
    await M.Task.update({ vlevel: t0.vlevel, target_member_ids: t0.target_member_ids }, { where: { id: task5.id }, hooks: false });   // A2 가 좁혀 둔 것을 시작점으로 되돌림
    const acc5 = await M.EmailAccount.findByPk(ACC, { raw: true });
    const rows5 = await M.EmailAccountViewer.findAll({ where: { email_account_id: ACC }, raw: true });
    const parts5 = await M.EmailThreadParticipant.findAll({ where: { thread_id: th5.id }, raw: true });
    const q5 = encodeURIComponent('책임자 시험');
    const searchHas = async (u, id) => { const [, d] = await api(u.tok, 'GET', `/api/search?business_id=${WS}&q=${q5}&limit=30`); return (((d && d.data) || {}).tasks || []).some((t) => t.id === id); };
    let mine = null;
    try {
      await M.Task.update({ assignee_id: m2.id }, { where: { id: task5.id }, hooks: false });
      const [cs, cj] = await api(m2.tok, 'POST', '/api/tasks', { business_id: WS, title: `[확인용] 메일 출처 검사 ${Date.now().toString(36).slice(-4)}`, assignee_id: m2.id });
      mine = cj && cj.data && (cj.data.id || (cj.data.task && cj.data.task.id));
      if (mine) await M.Task.update({ email_thread_id: th5.id }, { where: { id: mine }, hooks: false });
      const src = async (u) => { const [st, d] = await api(u.tok, 'GET', `/api/tasks/${mine}/detail`); return st === 200 ? ((d.data || {}).source_ref || null) : `http${st}`; };
      check('A5-0 대조 시작점(«모든 멤버») — member2 검색에 답변 업무 · 출처 링크 email', await searchHas(m2, task5.id) && (await src(m2) || {}).type === 'email', { cs, mine });
      const [ps] = await api(owner.tok, 'PUT', P(`/email-accounts/${ACC}/viewers`), { mode: 'list', user_ids: [owner.id, m1.id] });
      await task5.reload();
      check('A5-1 명단 저장 → 답변 업무 «나만 보기»(L1) · 빠진 member2 담당 해제', ps === 200 && task5.vlevel === 'L1' && task5.assignee_id === null, { ps, vlevel: task5.vlevel, assignee: task5.assignee_id });
      const [d2] = await api(m2.tok, 'GET', `/api/tasks/${task5.id}/detail`);
      check('A5-2 member2 — 통합 검색에 없음 · 상세 403/404', !(await searchHas(m2, task5.id)) && (d2 === 403 || d2 === 404), { d2 });
      check('A5-3 member2 자기 업무의 출처 링크 = 없음(메일 제목 안 나감)', (await src(m2)) === null, { s: await src(m2) });
      check('A5-4 명단 안 member1 — 같은 업무의 출처 링크 email(대조군)', (await src(m1) || {}).type === 'email');
      // A6 업무 화면으로 담당 바꾸기 — 메일 쪽과 같은 계약(명단 밖 400 · 명단 안 200)
      const [a6x] = await api(owner.tok, 'PUT', `/api/tasks/by-business/${WS}/${task5.id}`, { assignee_id: m2.id });
      const [a6o] = await api(owner.tok, 'PUT', `/api/tasks/by-business/${WS}/${task5.id}`, { assignee_id: m1.id });
      await task5.reload();
      check('A6 업무 화면 담당 — 명단 밖 member2 400 · 명단 안 member1 200', a6x === 400 && a6o === 200 && task5.assignee_id === m1.id, { a6x, a6o, assignee: task5.assignee_id });
    } finally {
      await M.EmailAccount.update({ viewer_mode: acc5.viewer_mode, responsible_user_id: acc5.responsible_user_id }, { where: { id: ACC } });
      await M.EmailAccountViewer.destroy({ where: { email_account_id: ACC } });
      for (const r of rows5) await M.EmailAccountViewer.create(r);
      // 담당 해제(reassign) 뒤에 늦게 끝나는 저장이 있어 바로 되돌리면 덮인다 — 잠깐 기다렸다가 되돌리고 읽어서 확인한다
      await new Promise((r) => setTimeout(r, 3000));
      await M.Task.update(t0, { where: { id: task5.id }, hooks: false });
      const back = await M.Task.findByPk(task5.id, { attributes: ['vlevel', 'assignee_id'], raw: true });
      if (back.vlevel !== t0.vlevel || back.assignee_id !== t0.assignee_id) console.warn('[mail-viewers] 7825 되돌리기 어긋남', back, t0);
      await M.EmailThreadParticipant.destroy({ where: { thread_id: th5.id } });
      for (const r of parts5) await M.EmailThreadParticipant.create(r);
      if (mine) await M.Task.destroy({ where: { id: mine } });
    }
  }

  await new Promise((r) => setTimeout(r, 2000));
  for (const t of replyTasks0) await M.Task.update({ vlevel: t.vlevel, assignee_id: t.assignee_id, target_member_ids: t.target_member_ids }, { where: { id: t.id }, hooks: false });

  console.log(`\n결과: PASS ${pass} / FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
