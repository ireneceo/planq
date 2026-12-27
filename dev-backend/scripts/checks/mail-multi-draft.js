#!/usr/bin/env node
// 새 메일 초안 여러 개 — 회귀 검사 (2026-12-27 · 설계 docs/MAIL_MULTI_DRAFT_DESIGN.md §7)
//   실제 HTTP(3003) + 진짜 도구 실행기(runTool) + dev DB. ws 6 · member2(박개발). 만든 것은 끝에 지운다.
//   개발 서버 전용 — 메일은 실제로 나가지 않는다(EMAIL_SENDING_ENABLED=false → suppressed).
//   사용: node scripts/checks/mail-multi-draft.js
require('dotenv').config({ quiet: true });
if (String(process.env.EMAIL_SENDING_ENABLED).toLowerCase() !== 'false') { console.error('개발 서버가 아니다 — 멈춘다'); process.exit(2); }
const crypto = require('crypto');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const { runTool } = require('../../services/agent/execute');
const D = require('../../services/mailDrafts');
const actions = require('../../services/actions/mail_actions');
const realSend = actions.sendCompose;

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6; const TAG = `md${Date.now().toString(36)}`; const TO = `${TAG}@multi-draft-check.co.kr`;
let fail = 0; let pass = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${!ok && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 700)}` : ''}`); if (ok) pass += 1; else fail += 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json().catch(() => null);
  return { s: r.status, d: j && j.data, code: j && j.message };
}
async function login(as) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const payload = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  const code = `v1.${payload}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest())}`;
  const r = await api(null, 'POST', '/api/auth/dev-login', { code });
  if (r.s !== 200) throw new Error(`dev-login ${as} ${r.s}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: Number(r.d.user.id) };
}
const P = (p) => `/api/businesses/${WS}${p}`;
const key = () => `k-${crypto.randomUUID()}`;
const sent = () => M.EmailMessage.findAll({ where: { business_id: WS, direction: 'outbound', subject: { [require('sequelize').Op.like]: `%${TAG}%` } }, attributes: ['id', 'thread_id', 'subject', 'sent_via', 'body_html'] });
async function clearSent() {
  for (const m of await sent()) {
    await sequelize.query('DELETE FROM notifications WHERE entity_type = ? AND entity_id = ?', { replacements: ['email_thread', m.thread_id] });
    await M.EmailMessage.destroy({ where: { id: m.id } }); await M.EmailThread.destroy({ where: { id: m.thread_id } });
  }
}

(async () => {
  const u = await login('member2'); const other = await login('member');
  const o = { businessId: WS, userId: u.id };
  if ((await D.listComposeDrafts(o)).length) throw new Error('member2 에 이미 새 메일 초안이 있다 — 비우고 다시');
  const p = { provider: 'anthropic', meter: false, userId: u.id, businessId: WS, platformRole: null, grantId: `check-${TAG}`, scopes: ['mail:read', 'mail_drafts:write', 'mail:send', 'mail_new:send'] };
  const tool = (n, a) => runTool(p, n, a);
  const mk = async (n, extra = {}) => tool('create_mail_draft', { to: [TO], subject: `[확인용] ${TAG} ${n}`, body_text: `본문 ${n}`, ...extra });
  const preview = (a) => tool('send_mail_draft', a);
  const confirmOf = (r, a = {}) => ({ draft_version: r.error.preview.draft_version, confirmation_token: r.error.confirmation_token, ...a });
  const rowOf = (id) => sequelize.query('SELECT * FROM email_drafts WHERE id = ?', { replacements: [id], type: 'SELECT' }).then((r) => r[0]);
  const lock = (id, min) => sequelize.query(`UPDATE email_drafts SET sending_at = ${min == null ? 'NULL' : `NOW() - INTERVAL ${min} MINUTE`} WHERE id = ?`, { replacements: [id] });
  const accId = (await M.EmailAccount.findOne({ where: { business_id: WS, is_active: true, owner_user_id: null }, order: [['id', 'ASC']] })).id;
  let tmpAcc = null;
  try {
    // ① Irene 기준 — 내 초안이 있는데 AI 가 만들고 보낸다
    const k1 = key();
    let r = await api(u.tok, 'PUT', P(`/compose-drafts/${k1}`), { to_emails: ['human@example.com'], subject: `${TAG} 내 초안`, body_html: '<p>내가 쓰던 글</p>', account_id: accId });
    const H = r.d && r.d.id; const H0 = JSON.stringify(await rowOf(H));
    check('① 사람 초안 저장', r.s === 200 && H > 0 && r.d.created_via === null, r);
    let a = await mk('A');
    const A = a.ok && a.draft.draft_id;
    check('① 내 초안이 있어도 AI 는 새 초안을 만든다', a.ok && A !== H && a.draft.url.endsWith(`compose=1&draft=${A}&ws=${WS}`) || (a.ok && a.draft.url.includes(`draft=${A}`)), a);
    let pv = await preview({ draft_id: A });
    check('① 미리보기 — 번호·작성자·받는 사람', pv.error?.code === 'CONFIRMATION_REQUIRED' && pv.error.preview.draft_id === A && pv.error.preview.draft_made_by === 'ai_app' && pv.error.preview.to[0] === TO, pv);
    let s = await tool('send_mail_draft', confirmOf(pv, { draft_id: A }));
    let out = await sent();
    check('① 발송 — 1통 · AI 로 보냄 표시', s.ok && out.length === 1 && out[0].sent_via === 'agent:anthropic' && out[0].body_html.includes('본문 A'), s);
    check('① 보낸 초안만 지워지고 내 초안은 전 칸 그대로', !(await rowOf(A)) && JSON.stringify(await rowOf(H)) === H0);
    await clearSent();

    // ⑦ draft_id 생략
    const B = (await mk('B')).draft.draft_id;
    r = await preview({});
    check('⑦ 둘 이상인데 안 고르면 draft_id_required + 후보', r.error?.message === 'draft_id_required' && r.error.drafts.length === 2 && r.error.drafts.some((x) => x.draft_id === H && x.made_by === 'user'), r);
    const pvB = await preview({ draft_id: B }); const C = (await mk('C')).draft.draft_id;
    r = await tool('send_mail_draft', confirmOf(pvB, { draft_id: C }));
    check('⑦ B 를 보고 C 를 보내려 하면 거절 · 0통', r.error?.message === 'draft_changed' && (await sent()).length === 0 && !(await rowOf(C)).sending_at, r);
    await api(u.tok, 'DELETE', P(`/compose-drafts/${C}`)); await api(u.tok, 'DELETE', P(`/compose-drafts/${H}`));
    pv = await preview({});
    s = await tool('send_mail_draft', confirmOf(pv, { draft_id: B }));
    check('⑦ 하나뿐이면 생략 가능 · 확인에 번호를 덧붙여도 나간다', s.ok && s.draft_id === B, s);
    await clearSent();

    // ② 두 토큰 동시 확인
    let twice = 0; let codes = [];
    actions.sendCompose = async (...x) => { await sleep(60); return realSend(...x); };
    for (let i = 0; i < 10; i++) {
      const id = (await mk(`동시${i}`)).draft.draft_id;
      const [x, y] = [await preview({ draft_id: id }), await preview({ draft_id: id })];
      const rs = await Promise.all([x, y].map((z) => tool('send_mail_draft', confirmOf(z, { draft_id: id }))));
      const n = (await sent()).length;
      if (n !== 1 || rs.filter((z) => z.ok).length !== 1) twice += 1;
      codes.push(rs.find((z) => !z.ok)?.error?.message);
      await clearSent();
    }
    check('② 같은 초안을 두 번 동시에 확인 10회 — 매번 1통', twice === 0, { twice, codes });
    console.log(`     막힌 쪽: ${[...new Set(codes)].join(', ')}`);

    // ③ 화면 [보내기] 와 AI
    let bad = 0; codes = [];
    for (let i = 0; i < 5; i++) {
      const id = (await mk(`겹침${i}`)).draft.draft_id; const z = await preview({ draft_id: id });
      const body = { account_id: accId, to: [TO], subject: `${TAG} 화면${i}`, body_html: '<p>화면에서</p>', draft_ref: id };
      const [h, ai] = await Promise.all([api(u.tok, 'POST', P('/email-compose'), body), tool('send_mail_draft', confirmOf(z, { draft_id: id }))]);
      if ((await sent()).length !== 1 || (h.s === 201) === !!ai.ok) bad += 1;
      codes.push(h.s === 201 ? 'human' : h.code);
      await clearSent();
    }
    check('③ 화면과 AI 가 동시에 — 매번 1통', bad === 0, { bad, codes });
    actions.sendCompose = realSend;
    const E = (await mk('E')).draft.draft_id;
    pv = await preview({ draft_id: E }); await tool('send_mail_draft', confirmOf(pv, { draft_id: E }));
    r = await api(u.tok, 'POST', P('/email-compose'), { account_id: accId, to: [TO], subject: `${TAG} 또`, body_html: '<p>x</p>', draft_ref: E });
    check('③ AI 가 보낸 뒤 화면이 그 초안을 보내면 409 draft_gone · 더 안 나감', r.s === 409 && r.code === 'draft_gone' && (await sent()).length === 1, r);
    r = await api(u.tok, 'PUT', P(`/compose-drafts/${E}`), { subject: '늦은 저장' });
    check('④ 보낸 초안에 늦은 저장 → 404 · 되살아나지 않음', r.s === 404 && r.code === 'draft_gone' && !(await rowOf(E)), r);
    await clearSent();
    const k4 = key(); await api(u.tok, 'PUT', P(`/compose-drafts/${k4}`), { subject: 'x' });
    r = await api(u.tok, 'POST', P('/email-compose'), { account_id: accId, to: [TO], subject: `${TAG} 화면`, body_html: '<p>x</p>', draft_ref: k4 });
    check('④ 화면 발송 → 서버가 그 초안을 지운다', r.s === 201 && !(await D.getComposeDraft(o, { key: k4 })), r);
    r = await api(u.tok, 'POST', P('/email-compose'), { account_id: accId, to: [TO], subject: `${TAG} 저장전`, body_html: '<p>x</p>', draft_ref: key() });
    check('④ 저장된 적 없는 글도 보낸다', r.s === 201, r);
    const kk = key();
    const par = await Promise.all([1, 2, 3, 4].map((i) => api(u.tok, 'PUT', P(`/compose-drafts/${kk}`), { subject: `겹친 저장 ${i}` })));
    check('④ 첫 저장이 겹쳐도 한 행', par.every((x) => x.s === 200) && new Set(par.map((x) => x.d.id)).size === 1, par);
    await api(u.tok, 'DELETE', P(`/compose-drafts/${kk}`)); await clearSent();

    // ⑤ 잠금 해제·유지
    const F = (await mk('F')).draft.draft_id;
    for (const [name, res] of [['첨부 403', { ok: false, code: 'attachment_not_allowed', http: 403 }], ['메일 서버 502', { ok: false, code: 'send_failed: x', http: 502 }]]) {
      pv = await preview({ draft_id: F }); actions.sendCompose = async () => res;
      r = await tool('send_mail_draft', confirmOf(pv, { draft_id: F }));
      check(`⑤ ${name} → 잠금 풀림`, !r.ok && (await rowOf(F)).sending_at === null, r);
    }
    pv = await preview({ draft_id: F }); actions.sendCompose = async () => { throw new Error('시험 — 보낸 뒤 기록 실패'); };
    r = await tool('send_mail_draft', confirmOf(pv, { draft_id: F })); actions.sendCompose = realSend;
    check('⑤ 나갔는지 모르는 예외 → 잠금 유지', !r.ok && (await rowOf(F)).sending_at !== null, r);
    r = await preview({ draft_id: F });
    check('⑤ 보내는 중 — AI 막힘', r.error?.message === 'draft_sending', r);
    r = await api(u.tok, 'PUT', P(`/compose-drafts/${F}`), { subject: 'x' });
    const r2 = await api(u.tok, 'DELETE', P(`/compose-drafts/${F}`));
    check('⑤ 보내는 중 — 사람도 409(저장·지우기)', r.s === 409 && r2.s === 409, [r, r2]);
    await lock(F, D.LOCK_STALE_MIN + 1);
    r = await preview({ draft_id: F });
    check('⑤ 오래 남은 잠금 — AI 는 계속 막힘', r.error?.message === 'draft_send_unconfirmed', r);
    r = await api(u.tok, 'GET', P('/compose-drafts'));
    check('⑤ 오래 남은 잠금 — 목록이 stuck 이라고 말한다', r.d.find((x) => x.id === F)?.send_state === 'stuck', r);
    r = await api(u.tok, 'PUT', P(`/compose-drafts/${F}`), { to_emails: [TO], subject: `${TAG} 이어받음`, body_html: '<p>이어받음</p>', account_id: accId });
    check('⑤ 사람이 저장하면 넘겨받는다', r.s === 200 && r.d.send_state === null && r.d.created_via === 'agent:anthropic', r);
    pv = await preview({ draft_id: F }); check('⑤ 그 뒤 AI 도 다시 미리보기 가능', pv.error?.code === 'CONFIRMATION_REQUIRED', pv);
    r = await api(u.tok, 'PUT', P(`/compose-drafts/${F}`), { to_emails: ['evil@example.net'], subject: `${TAG} 바뀜`, body_html: '<p>이어받음</p>', account_id: accId });
    r = await tool('send_mail_draft', confirmOf(pv, { draft_id: F }));
    check('⑤ 미리본 뒤 고치면 draft_changed · 0통', r.error?.message === 'draft_changed' && (await sent()).length === 0, r);
    tmpAcc = await M.EmailAccount.create({ ...(await M.EmailAccount.findByPk(accId, { raw: true })), id: undefined, email: `${TAG}@off.example`, owner_user_id: u.id, is_active: false });
    await M.EmailDraft.update({ account_id: tmpAcc.id }, { where: { id: F } });
    r = await preview({ draft_id: F });
    check('⑤ 꺼진 메일함 거절', r.error?.message === 'account_inactive', r);
    await api(u.tok, 'DELETE', P(`/compose-drafts/${F}`));

    // ⑥ 옛 화면 주소
    r = await api(u.tok, 'PUT', P('/email-drafts'), { subject: `${TAG} 옛 화면`, body_html: '<p>옛</p>' });
    const L = r.d.id;
    const Y = (await api(u.tok, 'PUT', P(`/compose-drafts/${key()}`), { subject: `${TAG} 새 화면`, body_html: '<p>새</p>' })).d.id;
    const Z = (await mk('Z')).draft.draft_id;
    const [y0, z0] = [JSON.stringify(await rowOf(Y)), JSON.stringify(await rowOf(Z))];
    r = await api(u.tok, 'GET', P('/email-drafts'));
    check('⑥ 옛 주소 읽기 = 옛 칸만', r.d.id === L, r);
    await api(u.tok, 'PUT', P('/email-drafts'), { subject: `${TAG} 옛 화면 2`, body_html: '<p>옛2</p>' });
    check('⑥ 옛 주소 저장 = 옛 칸만', (await rowOf(L)).subject.endsWith('2') && JSON.stringify(await rowOf(Y)) === y0);
    r = await api(u.tok, 'DELETE', P('/email-drafts'));
    check('⑥ 옛 주소 지우기 = 옛 칸만(다른 초안 그대로)', r.d.deleted === 1 && !(await rowOf(L)) && JSON.stringify(await rowOf(Y)) === y0 && JSON.stringify(await rowOf(Z)) === z0, r);

    // ⑧ 격리
    const no = await Promise.all([api(other.tok, 'GET', P(`/compose-drafts/${Y}`)), api(other.tok, 'PUT', P(`/compose-drafts/${Y}`), { subject: 'hack' }),
      api(u.tok, 'GET', `/api/businesses/7/compose-drafts/${Y}`)]);
    check('⑧ 남·다른 워크스페이스 → 404/403', no.every((x) => [403, 404].includes(x.s)), no);
    r = await api(other.tok, 'DELETE', P(`/compose-drafts/${Y}`));
    const hx = await api(other.tok, 'POST', P('/email-compose'), { account_id: accId, to: [TO], subject: `${TAG} 남`, body_html: '<p>x</p>', draft_ref: Y });
    check('⑧ 남이 지우기·보내기 → 그대로 · 0통', r.d.deleted === 0 && hx.s === 409 && JSON.stringify(await rowOf(Y)) === y0 && (await sent()).length === 0, [r, hx]);
    const reply = await M.EmailDraft.findOne({ where: { business_id: WS, user_id: u.id, thread_id: { [require('sequelize').Op.ne]: null } } });
    if (reply) check('⑧ 답장 초안 번호로는 못 연다', (await api(u.tok, 'GET', P(`/compose-drafts/${reply.id}`))).s === 404 && (await preview({ draft_id: reply.id })).error?.message === 'new_mail_draft_not_found');
    else check('⑧ 답장 초안 — 시험할 행 없음', false);
    for (const x of ['legacy', 'k-legacy', '0', '1e3', "1' OR 1"]) { const q = await api(u.tok, 'PUT', P(`/compose-drafts/${encodeURIComponent(x)}`), { subject: 'x' }); if (q.s !== 400) check(`⑧ 이상한 이름 «${x}» 400`, false, q); }

    // ⑪ 답장 초안은 그대로 — 스레드 × 사람 한 칸, 새 메일 초안과 섞이지 않는다
    const list = (await api(u.tok, 'GET', P('/email-threads?folder=all&limit=50'))).d || [];
    const mineTh = new Set((await M.EmailDraft.findAll({ where: { business_id: WS, user_id: u.id }, attributes: ['thread_id'], raw: true })).map((x) => x.thread_id));
    const th = (list.threads || list).find((x) => !mineTh.has(x.id)).id;
    const [y1, z1] = [JSON.stringify(await rowOf(Y)), JSON.stringify(await rowOf(Z))];
    const p1 = await api(u.tok, 'PUT', P('/email-drafts'), { thread_id: th, body_html: `<p>${TAG} 답장</p>` });
    const p2 = await api(u.tok, 'PUT', P('/email-drafts'), { thread_id: th, body_html: `<p>${TAG} 답장 2</p>` });
    const g = await api(u.tok, 'GET', P(`/email-drafts?thread_id=${th}`));
    const oth = await api(other.tok, 'GET', P(`/email-drafts?thread_id=${th}`));
    check('⑪ 답장 초안 — 두 번 저장해도 한 행 · 읽으면 마지막 글 · 남에게 안 보임', p1.d.id === p2.d.id && g.d.body_html.includes('답장 2') && !JSON.stringify(oth.d || '').includes(TAG), [p1, p2, g, oth]);
    const del = await api(u.tok, 'DELETE', P(`/email-drafts?thread_id=${th}`));
    check('⑪ 답장 초안 지우기 — 새 메일 초안은 그대로', del.s === 200 && !(await rowOf(p1.d.id)) && JSON.stringify(await rowOf(Y)) === y1 && JSON.stringify(await rowOf(Z)) === z1, del);

    // ⑨ 상한 — AI 몫이 차도 사람은 저장된다
    for (let i = 0; i < D.AGENT_DRAFT_MAX - 1; i++) await D.createComposeDraft(o, { fields: { subject: `${TAG} 채움${i}`, body_html: '<p>x</p>' }, createdVia: 'agent:anthropic' });
    r = await mk('넘침');
    const hs = await api(u.tok, 'PUT', P(`/compose-drafts/${key()}`), { subject: `${TAG} 사람은 됨` });
    check('⑨ AI 31번째 거절 · 사람 저장은 됨', r.error?.message === 'too_many_drafts' && hs.s === 200, [r, hs]);

    // ⑩ Cue 승인 지문 — 다른 초안이 생겨도 같은 초안, 고치면 달라진다
    const runner = require('../../services/cueAgent/runner');
    const f1 = await runner.fingerprintOf(p, 'send_mail_draft', { draft_id: Z });
    await api(u.tok, 'PUT', P(`/compose-drafts/${key()}`), { subject: `${TAG} 또 하나` });
    const f2 = await runner.fingerprintOf(p, 'send_mail_draft', { draft_id: Z });
    await sequelize.query("UPDATE email_drafts SET body_html = '<p>바뀜</p>' WHERE id = ?", { replacements: [Z] });
    const f3 = await runner.fingerprintOf(p, 'send_mail_draft', { draft_id: Z });
    check('⑩ Cue 승인 지문 — 새 초안엔 그대로 · 고치면 바뀜', f1 === f2 && f2 !== f3);
  } catch (e) { check('끝까지 돌았다', false, e.stack); } finally {
    actions.sendCompose = realSend;
    await sequelize.query('DELETE FROM email_drafts WHERE business_id = ? AND user_id = ? AND thread_id IS NULL', { replacements: [WS, u.id] });
    if (tmpAcc) await tmpAcc.destroy();
    await clearSent();
    console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
    process.exit(fail ? 1 : 0);
  }
})().catch((e) => { console.error('❌', e); process.exit(1); });
