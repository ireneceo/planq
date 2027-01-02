#!/usr/bin/env node
// 메일 서버 «막힘» — 기록·알림·풀림·관리자 목록 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   실제 HTTP(3003) + 개발 DB(ws 6). 막힌 서버 = example.com:993(실제로 아무 답이 없다 — 고객 메일 서버에는 접속하지 않는다).
//   풀림은 진짜 syncOne 을 태우되 IMAP 연결만 가짜로 바꾼다. 만든 것은 끝에 지운다.  사용: node scripts/checks/mail-blocks.js   (약 40초)
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../../models');
const MB = require('../../services/mailBlocks');
const mailRoute = require('../../services/mailRoute');
const { encrypt } = require('../../services/encryption');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6; const DEAD = 'example.com';
const TAG = `blk${Date.now().toString(36)}`;
let pass = 0; let fail = 0;
const check = (name, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || d === undefined ? '' : ` — ${JSON.stringify(d)}`}`); if (ok) pass += 1; else fail += 1; };
const b64u = (x) => Buffer.from(x).toString('base64url');
async function api(tok, method, p, body) {
  const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
}
async function login(as) {
  const p = b64u(JSON.stringify({ as, scope: as === 'admin' ? {} : { ws: WS }, exp: Date.now() + 60000, n: crypto.randomUUID(), next: '/' }));
  const { s, j } = await api(null, 'POST', '/api/auth/dev-login', { code: `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}` });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  const u = j.data.user || j.data;
  return { tok: j.data.access_token || j.data.accessToken || j.data.token, id: Number(u.id) };
}
const B = `/api/businesses/${WS}/email-accounts`;
const notes = (email, uid) => M.Notification.findAll({ where: { title: { [Op.like]: `%${email}%` }, ...(uid ? { user_id: uid } : {}) }, raw: true, order: [['id', 'ASC']] });
const rowOf = (where) => M.MailServerBlock.findOne({ where, order: [['id', 'DESC']] });
const timeout = () => Object.assign(new Error('Timed out while connecting to server'), { source: 'timeout-connection' });
const mk = (email, extra) => M.EmailAccount.create({
  business_id: WS, email, imap_host: DEAD, imap_port: 993, imap_username: email, imap_password_encrypted: encrypt('x'), is_active: true, last_sync_at: new Date(), imap_last_uid: 5, viewer_mode: 'list', ...extra,
});
const fakeConn = { openBox: async () => ({ uidvalidity: 1 }), search: async () => [], end: () => {}, getBoxes: async () => ({}), imap: { on() {}, once() {} } };

(async () => {
  const [owner, m1, m2, admin] = await Promise.all(['owner', 'member', 'member2', 'admin'].map(login));
  const made = [];
  try {
    const admins = (await M.BusinessMember.findAll({ where: { business_id: WS, role: ['owner', 'admin'], removed_at: null }, raw: true })).map((x) => x.user_id).filter(Boolean).sort();
    const shared = await mk(`${TAG}-shared@example.com`, { owner_user_id: null, responsible_user_id: m1.id }); made.push(shared);
    const mine = await mk(`${TAG}-mine@example.com`, { owner_user_id: m1.id }); made.push(mine);
    await require('../../services/mailViewers').startAsList(shared, m1.id);

    // ① 등록하다 막힘 (실제 HTTP · 실제 타임아웃)
    const reg = `${TAG}-reg@example.com`;
    const body = { email: reg, scope: 'personal', imap_host: DEAD, imap_port: 993, imap_username: reg, imap_password: 'x' };
    const [r1, t1] = await Promise.all([api(m1.tok, 'POST', B, body), api(m1.tok, 'POST', `${B}/${shared.id}/test`)]);
    check('① 등록 400 imap_unreachable', r1.s === 400 && r1.j.message === 'imap_unreachable', r1);
    const rr = await rowOf({ email: reg });
    check('① 기록 1줄 · 시도한 사람 · 받기만', rr && rr.user_id === m1.id && rr.imap_blocked && !rr.smtp_blocked && !rr.resolved_at, rr);
    check('① 알림 1건 = 시도한 사람에게만 · 안내 주소', (await notes(reg)).length === 1 && (await notes(reg, m1.id))[0].link === `/business/settings/mail-accounts?scope=personal&blocked=${rr.id}`, await notes(reg));
    await MB.registrationBlocked({ businessId: WS, userId: m1.id, scope: 'personal', email: reg, body, code: 'imap_unreachable' });
    check('① 다시 시도해도 하루 1건', (await notes(reg)).length === 1);

    // ② 연결 테스트 (실제 HTTP)
    const sr = await rowOf({ email_account_id: shared.id });
    check('② 테스트 응답 코드', t1.s === 200 && t1.j.data.error_code === 'imap_unreachable' && t1.j.data.smtp_error === 'smtp_unreachable', t1.j);
    check('② 기록 받기·보내기', sr && sr.imap_blocked && sr.smtp_blocked, sr);
    const who = [...new Set((await notes(shared.email)).map((n) => n.user_id))].sort();
    check('② 공용 알림 = 대표·관리자 + 담당, 각 1건', (await notes(shared.email)).length === who.length && JSON.stringify(who) === JSON.stringify([...new Set([...admins, m1.id])].sort()), { who, admins });

    // ③ 누가 보나
    const ids = async (u) => ((await api(u.tok, 'GET', `${B}/blocks`)).j.data.rows || []).filter((x) => x.email.startsWith(TAG));
    const [lo, l1, l2] = await Promise.all([ids(owner), ids(m1), ids(m2)]);
    check('③ 본인: 등록분+공용 2줄 · can_view', l1.length === 2 && l1.every((x) => x.can_view), l1);
    check('③ 대표: 공용 1줄(명단 밖 can_view=false) · 남의 등록분 없음', lo.length === 1 && lo[0].account_id === shared.id && lo[0].can_view === false, lo);
    check('③ 명단 밖 멤버: 0줄', l2.length === 0, l2);
    check('③ 무토큰 401', (await api(null, 'GET', `${B}/blocks`)).s === 401);
    check('③ 우리 서버 주소는 서버 설정값', JSON.stringify((await api(m1.tok, 'GET', `${B}/blocks`)).j.data.ips) === JSON.stringify(require('../../services/mailEgress').egressIps()));

    // ④ 받다가 끊김 — 3번 연속부터, 개인 메일은 주인에게만
    await MB.syncFailed(mine, timeout(), 1); await MB.syncFailed(mine, timeout(), 2);
    check('④ 1~2번째 실패는 막힘 아님', !(await rowOf({ email_account_id: mine.id })));
    MB.__resetAlive({ at: Date.now(), ok: false }); await MB.syncFailed(mine, timeout(), 3);
    check('④ 우리 인터넷이 끊겼으면 막힘 아님(대조군)', !(await rowOf({ email_account_id: mine.id })));
    MB.__resetAlive({ at: 0, ok: false });
    await MB.syncFailed(mine, Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }), 3);
    await MB.syncFailed(mine, new Error('Invalid credentials (Failure)'), 3);
    check('④ 거절·비밀번호 오류는 막힘 아님(대조군)', !(await rowOf({ email_account_id: mine.id })));
    await MB.syncFailed(mine, timeout(), 3); await Promise.all([MB.syncFailed(mine, timeout(), 4), MB.syncFailed(mine, timeout(), 5)]);
    const mr = await rowOf({ email_account_id: mine.id });
    const mn = await notes(mine.email);
    check('④ 3번째부터 기록 · 주인에게만 1건', mr && mr.imap_blocked && mn.length === 1 && mn[0].user_id === m1.id, { mr, mn });
    check('④ 대표에게는 개인 메일 줄이 안 보임', !(await ids(owner)).some((x) => x.account_id === mine.id));

    // ⑤ 풀림 — 진짜 syncOne, IMAP 연결만 가짜
    const real = mailRoute.connectImap; mailRoute.connectImap = async () => ({ conn: fakeConn, route: 'direct' });
    const sync = async (a) => { await require('../../services/emailImapCron').syncOne(await M.EmailAccount.findByPk(a.id)); };
    await sync(mine); await sync(mine);
    await mr.reload();
    const mn2 = await notes(mine.email);
    check('⑤ 받기 성공 → 풀림 · «다시 연결됐어요» 1건만', !!mr.resolved_at && !mr.imap_blocked && mn2.length === 2 && /다시 연결됐어요|Connected again/.test(mn2[1].title), mn2);
    check('⑤ 안내 목록에서 사라짐', !(await ids(m1)).some((x) => x.account_id === mine.id));

    // ⑥ 같은 날 다시 막힘 = 조용히 · 하루 뒤에는 알림
    await MB.report(mine, { imap: 'blocked' }); await mr.reload();
    check('⑥ 같은 날 다시 막히면 기록만', !mr.resolved_at && (await notes(mine.email)).length === 2);
    await MB.report(mine, { imap: 'ok' });
    check('⑥ 알린 적 없으면 풀림도 조용히', (await notes(mine.email)).length === 2);
    await M.MailServerBlock.update({ notified_at: new Date(Date.now() - 25 * 3600000) }, { where: { id: mr.id } });
    await MB.report(mine, { imap: 'blocked' });
    check('⑥ 하루가 지나면 다시 알림(대조군)', (await notes(mine.email)).length === 3);
    await MB.report(mine, { imap: 'reached' }); await mr.reload();
    check('⑥ 비밀번호가 틀린 채 닿으면 풀리되 «다시 연결됐어요» 는 없음', !!mr.resolved_at && (await notes(mine.email)).length === 3);

    // ⑦ 공용: 받기만 풀리고 보내기가 그대로면 아직 막힘
    await sync(shared); await sr.reload();
    check('⑦ 받기 풀림·보내기 막힘 → 줄은 남고 받기만 내려감', !sr.resolved_at && !sr.imap_blocked && sr.smtp_blocked, sr);
    mailRoute.connectImap = real;

    // ⑧ 6시간마다 문만 두드리기 — 열린 서버(gmail)로 바꾸면 «이제 연결할 수 있어요»
    const old = new Date(Date.now() - 7 * 3600000);
    await M.MailServerBlock.update({ last_tried_at: old, imap_host: 'imap.gmail.com' }, { where: { id: rr.id } });
    await M.MailServerBlock.update({ last_tried_at: old }, { where: { id: sr.id } });
    await MB.reprobe(); await rr.reload(); await sr.reload();
    check('⑧ 등록 못 한 주소: 열리면 알림 1건', !!rr.resolved_at && (await notes(reg)).length === 2 && /이제 연결할 수 있어요|Ready to connect/.test((await notes(reg))[1].title), await notes(reg));
    check('⑧ 아직 닫힌 서버는 그대로 · 마지막 재시도 갱신(대조군)', !sr.resolved_at && sr.last_tried_at > old);

    // ⑨ 관리자 목록
    const [a1, a2, a3] = await Promise.all([api(admin.tok, 'GET', '/api/admin/mail-blocks?state=open&limit=200'), api(admin.tok, 'GET', '/api/admin/mail-blocks?state=resolved&limit=200'), api(owner.tok, 'GET', '/api/admin/mail-blocks')]);
    const ar = (a1.j.data || []).find((x) => x.id === sr.id);
    check('⑨ 관리자: 서버·처음 감지·마지막 재시도', ar && ar.smtp_host && ar.first_detected_at && ar.last_tried_at && ar.stage === 'connected' && ar.business_name, ar);
    check('⑨ 풀린 것은 «풀림» 에', (a2.j.data || []).some((x) => x.id === mr.id));
    check('⑨ 대표는 403', a3.s === 403, a3.s);

    // ⑩ 지우기·공개 메일·청소
    await MB.registrationBlocked({ businessId: WS, userId: m1.id, scope: 'personal', email: reg, body, code: 'imap_unreachable' });
    check('⑩ 남의 등록분 지우기 404', (await api(owner.tok, 'DELETE', `${B}/blocks/${rr.id}`)).s === 404);
    check('⑩ 계정 줄은 못 지움 404', (await api(m1.tok, 'DELETE', `${B}/blocks/${sr.id}`)).s === 404);
    check('⑩ 내 등록분 지우기 200', (await api(m1.tok, 'DELETE', `${B}/blocks/${rr.id}`)).s === 200 && !(await rowOf({ email: reg })));
    await MB.registrationBlocked({ businessId: WS, userId: m1.id, scope: 'personal', email: reg, body: { imap_host: 'imap.gmail.com' }, code: 'imap_unreachable' });
    check('⑩ Gmail 등은 막힘으로 적지 않음', !(await rowOf({ email: reg })));
    await M.MailServerBlock.update({ resolved_at: new Date(Date.now() - 91 * 86400000) }, { where: { id: mr.id } });
    await MB.purge();
    check('⑩ 풀린 지 90일 지나면 치움 · 막힌 계정은 남김', !(await rowOf({ id: mr.id })) && !!(await rowOf({ id: sr.id })));
    await shared.update({ is_active: false });
    check('⑩ 꺼 둔 메일함은 안내에서 빠짐', (await ids(m1)).length === 0);
    await MB.purge();
    check('⑩ 꺼 둔 메일함의 막힘 줄은 청소 때 사라짐', !(await rowOf({ id: sr.id })));
    check('⑩ 번호가 아닌 지우기 404', (await api(m1.tok, 'DELETE', `${B}/blocks/abc`)).s === 404);
    await MB.report(mine, { imap: 'blocked' });
    MB.__resetAlive({ at: Date.now(), ok: false });
    await MB.registrationBlocked({ businessId: WS, userId: m1.id, scope: 'personal', email: reg, body, code: 'imap_unreachable' });
    check('⑩ 우리 인터넷이 끊긴 순간의 등록은 막힘 아님', !(await rowOf({ email: reg })));
    MB.__resetAlive({ at: 0, ok: false });
    await MB.syncFailed(mine, Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }), 4);
    check('⑩ 응답 없음 → 거절로 바뀌면 막힘이 닫힘', !(await M.MailServerBlock.count({ where: { email_account_id: mine.id, resolved_at: null } })));
  } finally {
    await M.Notification.destroy({ where: { title: { [Op.like]: `%${TAG}%` } } });
    await M.MailServerBlock.destroy({ where: { email: { [Op.like]: `${TAG}%` } } });
    for (const a of made) await M.EmailAccount.destroy({ where: { id: a.id } });
  }
  console.log(`\n${fail ? '✗' : '✓'} ${pass} 통과 · ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(2); });
