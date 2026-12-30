#!/usr/bin/env node
// 메일함 끄기·다시 켜기 회귀 검사 (2026-12-30 · fb#485 · services/mailAccountPower)
//   실제 HTTP(3003) + dev DB. ws 6 에 시험 메일함 둘(개인·공용)과 스레드를 만들고 끝에 지운다.
//   재는 것: ① 켜짐 = «답변 필요»·확인필요에 있음(대조) ② 끄면 둘 다에서 빠지고 «전체»·상세는 남음 ③ 다시 켜면 커서 0·실패 0 으로 되돌고 복귀
//            ④ 편집 저장(is_active 그대로)은 커서를 안 건드림 ⑤ 공용 메일함 책임자를 다른 사람으로 = 대표에게 할 일로 안 뜨고 보기는 됨
//            ⑥ «답장 없음» 알림은 꺼진 메일함에서 안 감(대조: 켜면 감) ⑦ 멤버는 공용을 못 끔 · 남의 개인은 404
//   사용: node scripts/checks/mail-power.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../../models');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
let pass = 0; let fail = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as) {
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return { tok: j.data.access_token || j.data.accessToken || j.data.token, id: Number(j.data.user.id) };
}
const P = (p) => `/api/businesses/${WS}${p}`;
const inFolder = async (u, folder, tid) => {
  const [, d] = await api(u.tok, 'GET', P(`/email-threads?folder=${folder}&limit=100`));
  return ((d && d.data) || []).some((t) => t.id === tid);
};
const { mailTodoScope } = require('../../services/mailTodoWhere');
async function inTodo(userId, tid) {
  const { where } = await mailTodoScope(WS, userId);
  if (!where) return false;
  return (await M.EmailThread.count({ where: { ...where, id: tid, business_id: WS } })) > 0;
}

(async () => {
  const owner = await login('owner'); const m1 = await login('member');
  const made = [];
  async function mk(tag, extra) {
    // 받기 서버는 .invalid — 다시 켜도 실제로 붙지 않는다(서버의 동기화가 커서를 바꾸지 못해 값을 그대로 잴 수 있다)
    const acc = await M.EmailAccount.create({ business_id: WS, email: `power-${tag}-${Date.now()}@test.planq.kr`, imap_host: 'imap.invalid', imap_username: 'x', imap_last_uid: 777, fail_count: 12, last_sync_at: new Date(), ...extra });
    made.push(acc.id);
    const th = await M.EmailThread.create({ business_id: WS, account_id: acc.id, subject: `메일함 끄기 시험 ${tag}`, status: 'open', triage: 'human', reply_needed: true, message_count: 1, unread_count: 1, last_message_at: new Date(), last_message_direction: 'inbound' });
    return { acc, th };
  }
  try {
    const p = await mk('personal', { owner_user_id: owner.id });
    const url = P(`/email-accounts/${p.acc.id}`);
    check('1 켜짐 — 답변 필요·확인필요에 있다(대조)', await inFolder(owner, 'reply_needed', p.th.id) && await inTodo(owner.id, p.th.id));
    let [s, d] = await api(m1.tok, 'PUT', url, { is_active: false });
    check('7 남의 개인 메일함 끄기 → 404', s === 404, { s });

    [s, d] = await api(owner.tok, 'PUT', url, { is_active: false });
    check('2 끄기 저장 → 다시 읽어 꺼짐', s === 200 && d.data.is_active === false && !(await M.EmailAccount.findByPk(p.acc.id)).is_active, { s, m: d && d.message });
    check('2b 확인필요·답변 필요에서 빠진다', !(await inFolder(owner, 'reply_needed', p.th.id)) && !(await inTodo(owner.id, p.th.id)));
    [s] = await api(owner.tok, 'GET', P(`/email-threads/${p.th.id}`));
    check('2c 지난 메일은 «전체»·상세에 남는다', await inFolder(owner, 'all', p.th.id) && s === 200, { s });
    // ⑥ — 꺼진 메일함은 «답장 없음» 대상이 아니다. notify 를 바꿔치기해 실제로 보내지 않는다.
    const N = require('../../routes/notifications'); const real = N.notify; let sent = [];
    N.notify = async (x) => { sent.push(x); };
    const Cron = require('../../services/mailFollowUpCron');
    const run = Cron.runMailFollowUpCron;
    const old = new Date(Date.now() - 3 * 86400000 - 3600000);
    await p.th.update({ last_message_direction: 'outbound', last_message_at: old, reply_needed: false, follow_up_days: 3 });
    const msg = await M.EmailMessage.create({ business_id: WS, thread_id: p.th.id, message_id: `<power-${Date.now()}@t>`, direction: 'outbound', from_email: p.acc.email, to_emails: [{ email: 'a@b.test' }], subject: 't', sent_at: old, sent_by_user_id: owner.id, delivery_status: 'sent' });
    await M.EmailThreadParticipant.findOrCreate({ where: { thread_id: p.th.id, user_id: owner.id }, defaults: { is_following: true } }).then(([r]) => r.update({ is_following: true }));
    const mine = () => sent.filter((x) => String(x.link || '').includes(`thread=${p.th.id}`)).length;
    await run(); const offN = mine(); sent = [];
    await M.EmailAccount.update({ is_active: true }, { where: { id: p.acc.id } });
    await run(); const onN = mine();
    await M.EmailAccount.update({ is_active: false }, { where: { id: p.acc.id } });
    N.notify = real;
    check('6 «답장 없음» 알림 — 꺼짐 0 · 켜짐 1(대조)', offN === 0 && onN === 1, { offN, onN });
    await msg.destroy();
    await p.th.update({ last_message_direction: 'inbound', reply_needed: true, last_message_at: new Date() });

    [s, d] = await api(owner.tok, 'PUT', url, { is_active: true });
    let row = await M.EmailAccount.findByPk(p.acc.id, { raw: true });
    check('3 다시 켜기 — 커서 0(꺼진 동안 메일은 지난 메일로) · 실패 이어세기 풀림', s === 200 && d.data.is_active === true && row.imap_last_uid === 0 && row.fail_count < 12, { s, uid: row.imap_last_uid, f: row.fail_count });
    check('3b 다시 답변 필요·확인필요에 있다', await inFolder(owner, 'reply_needed', p.th.id) && await inTodo(owner.id, p.th.id));
    await M.EmailAccount.update({ imap_last_uid: 777 }, { where: { id: p.acc.id } });
    [s] = await api(owner.tok, 'PUT', url, { is_active: true, display_name: '시험' });
    row = await M.EmailAccount.findByPk(p.acc.id, { raw: true });
    check('4 켜진 채 편집 저장은 커서를 안 건드린다', s === 200 && row.imap_last_uid === 777, { s, uid: row.imap_last_uid });

    // ⑨ 꺼진 동안 «진행 중이던 대화» 에 온 답장 — 우리가 답한 스레드(reason=replied)에 지난 메일로 들어와도 최근 14일이면 답변 필요에 오른다.
    //    16일 전 답장은 안 오른다(대조). 진짜 수신 함수에 원문을 넣는다(IMAP 없음).
    const CR = require('../../services/emailImapCron'); const RT = require('../../services/mailRetriage');
    const T = require('../../services/emailTriage'); const { selfEmailsForAccount } = require('../../services/emailAddress');
    const mkConv = async (tag, daysAgo) => {
      const t0 = new Date(Date.now() - (daysAgo + 2) * 86400000); const ours = `<power-${tag}-${Date.now()}@test.planq.kr>`;
      const cust = `minsu.kim@power-${tag}-cust.co.kr`;
      const th = await M.EmailThread.create({ business_id: WS, account_id: p.acc.id, subject: `견적 ${tag}`, status: 'open', triage: 'human', reply_needed: false, reply_needed_reason: 'replied', message_count: 1, unread_count: 0, last_message_at: t0, last_message_direction: 'outbound', participants: [{ email: cust }] });
      await M.EmailMessage.create({ business_id: WS, thread_id: th.id, message_id: ours, direction: 'outbound', from_email: p.acc.email, to_emails: [{ email: cust }], subject: `견적 ${tag}`, sent_at: t0, sent_by_user_id: owner.id });
      const raw = [`Return-Path: <${cust}>`, `From: Minsu Kim <${cust}>`, `To: ${p.acc.email}`, `Subject: Re: =?UTF-8?B?${Buffer.from(`견적 ${tag}`).toString('base64')}?=`, `Date: ${new Date(Date.now() - daysAgo * 86400000).toUTCString()}`, `Message-ID: <${tag}-${Date.now()}@power-cust.co.kr>`, `In-Reply-To: ${ours}`, `References: ${ours}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', Buffer.from('네, 보내 주신 견적으로 진행하고 싶습니다. 다음 주에 시작할 수 있을까요?').toString('base64')].join('\r\n');
      const acc = await M.EmailAccount.findByPk(p.acc.id);
      const ctx = { account: acc, ownEmails: await T.buildOwnEmailSet(WS), ownMatcher: await T.buildOwnAddressMatcher(WS), selfEmails: await selfEmailsForAccount(acc), ownerId: owner.id, io: null };
      await CR.__ingestMessage(ctx, { r: { parts: [{ which: '', body: raw }], attributes: { uid: 5000 + daysAgo, date: new Date() } }, uid: 5000 + daysAgo, box: { uidvalidity: 1 }, role: 'inbox', isBackfill: true });
      return th.id;
    };
    const near = await mkConv('near', 2); const far = await mkConv('far', 16);
    await RT.promoteBackfillReplies({ accountId: p.acc.id });
    const nr = await M.EmailThread.findByPk(near, { raw: true }); const fr = await M.EmailThread.findByPk(far, { raw: true });
    check('9 꺼진 동안 온 답장(2일 전) → 답변 필요', nr.message_count === 2 && !!nr.reply_needed, { mc: nr.message_count, rn: nr.reply_needed, why: nr.reply_needed_reason, c: nr.triage_criterion });
    check('9b 16일 전 답장은 안 올린다(대조)', fr.message_count === 2 && !fr.reply_needed, { mc: fr.message_count, rn: fr.reply_needed });

    const g = await mk('team', { owner_user_id: null });
    const gurl = P(`/email-accounts/${g.acc.id}`);
    check('5 책임자 없음 — 대표에게 할 일로 뜬다(대조)', await inTodo(owner.id, g.th.id));
    [s] = await api(owner.tok, 'PUT', gurl, { responsible_user_id: m1.id });
    check('5b 책임자 = 멤버 — 대표에게 할 일로 안 뜨고 멤버에게만', s === 200 && !(await inTodo(owner.id, g.th.id)) && !(await inFolder(owner, 'reply_needed', g.th.id)) && await inTodo(m1.id, g.th.id), { s });
    check('5c 대표는 «전체» 에서 그대로 본다', await inFolder(owner, 'all', g.th.id));
    [s] = await api(m1.tok, 'PUT', gurl, { is_active: false });
    check('7b 책임자여도 멤버는 공용 메일함을 못 끈다 → 403', s === 403, { s });
    [s] = await api(owner.tok, 'DELETE', gurl);
    check('8 옛 DELETE 길도 같은 결과(책임자에게서도 빠짐)', s === 200 && !(await inTodo(m1.id, g.th.id)), { s });
  } finally {
    const ths = (await M.EmailThread.findAll({ where: { account_id: made }, attributes: ['id'], raw: true })).map((t) => t.id);
    if (ths.length) {
      await M.EmailThreadParticipant.destroy({ where: { thread_id: ths } });
      await M.EmailMessage.destroy({ where: { thread_id: ths } });
      await M.EmailThread.destroy({ where: { id: ths } });
    }
    if (made.length) await M.EmailAccount.destroy({ where: { id: made } });
  }
  console.log(`\n${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
