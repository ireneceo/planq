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

  console.log(`\n결과: PASS ${pass} / FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
