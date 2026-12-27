// 플랫폼 발송 메일함의 보낸편지함 거르기 — 대조군 (docs/MAIL_SENT_SPAM_SYNC_DESIGN.md «2026-12-27» 절)
//
// 실행: cd dev-backend && node scripts/checks/mail-sent-origin.js [--mutate=person|log|ceiling|strict|inbox]
//   · 개발 서버 전용. 시험 워크스페이스(ws 6)에 임시 메일함을 만들고 **진짜 syncFolder·ingestMessage** 에 원문을 넣는다(가짜 IMAP 연결).
//   · --mutate: 문 하나를 빼고 돌린다 — 그 문을 재는 줄이 빨강으로 뒤집혀야 한다.
//   · 끝나면 만든 것을 전부 지운다.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
if (String(process.env.EMAIL_SENDING_ENABLED).toLowerCase() !== 'false') { console.error('❌ 개발 서버가 아니다 — 멈춘다'); process.exit(2); }
const Imap = require('imap');
const { Op } = require('sequelize');
const { simpleParser } = require('mailparser');
const M = require('../../models');
const O = require('../../services/mailSentOrigin');
const CRON = require('../../services/emailImapCron');
const AX = require('../../services/mailAutoExtract');

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9) || null;
const BIZ = 6; const TAG = `so${Date.now().toString(36)}`;
const PF = String(process.env.SMTP_FROM).toLowerCase();
let fail = 0;
const judge = (n, ok, d = '') => { console.log(`${ok ? '✅' : '❌'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) fail++; };
const DAY = 86400000;
let seq = 0;
const uuid = () => require('crypto').randomUUID();
function raw({ from = PF, to = `cust-${TAG}@sent-origin.co.kr`, cc, subject = `${TAG} 제목 ${++seq}`, date = new Date(), id, h = {} }) {
  const L = [`From: ${from}`, `To: ${to}`];
  if (cc) L.push(`Cc: ${cc}`);
  L.push(`Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, `Date: ${date.toUTCString()}`);
  if (id !== null) L.push(`Message-ID: ${id || `<${uuid()}@irenewp.com>`}`);
  for (const [k, v] of Object.entries(h)) L.push(`${k}: ${v}`);
  L.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', 'hello');
  return L.join('\r\n');
}
const gid = () => `<CA${uuid()}@mail.gmail.com>`;
const both = async (r) => {
  const a = O.isPersonWritten((await simpleParser(r)).headers);
  const b = O.isPersonWritten(Imap.parseHeader(r.split('\r\n\r\n')[0] + '\r\n\r\n'));
  return [a, b];
};
// 가짜 IMAP — uid → 원문. 진짜 연결처럼 UID 범위만 알아듣는다.
function fakeConn(box, { dropBody = new Set(), dropHead = new Set() } = {}) {
  const c = { bodies: [], heads: 0 };
  c.imap = {
    openBox: (_n, _ro, cb) => cb(null, { uidvalidity: 7, uidnext: Math.max(0, ...box.keys()) + 1 }),
    search: (crit, cb) => {
      const uidc = crit.find((x) => x[0] === 'UID'); const since = crit.find((x) => x[0] === 'SINCE');
      let u = [...box.keys()];
      if (uidc) u = u.filter((x) => x >= Number(uidc[1].split(':')[0]));
      if (since) u = u.filter((x) => new Date(/Date: (.*)/.exec(box.get(x))[1]) >= new Date(since[1].getTime() - DAY));
      cb(null, u);
    },
  };
  c.search = async ([[, range]], { bodies }) => {
    const [a, b] = range.split(':').map(Number);
    const us = [...box.keys()].filter((x) => x >= a && x <= b);
    if (bodies[0] === 'HEADER') { c.heads += us.length; return us.filter((u) => !dropHead.has(u)).map((u) => ({ attributes: { uid: u }, parts: [{ which: 'HEADER', body: Imap.parseHeader(`${box.get(u).split('\r\n\r\n')[0]}\r\n\r\n`) }] })); }
    c.bodies.push(...us);
    return us.filter((u) => !dropBody.has(u)).map((u) => ({ attributes: { uid: u }, parts: [{ which: '', body: box.get(u) }] }));
  };
  return c;
}

(async () => {
  const made = []; const logs = [];
  const orig = { ...O };
  if (MUT === 'person') { O.isPersonWritten = () => true; O.acceptSentCopy = async () => true; }
  if (MUT === 'log') O.acceptSentCopy = async (x) => orig.isPersonWritten(x.headers);
  if (MUT === 'ceiling') O.fetchPersonSent = async (...a) => ({ ...(await orig.fetchPersonSent(...a)), ceiling: a[1][a[1].length - 1] });
  if (MUT === 'strict') O.acceptSentCopy = async (x) => !orig.headerOf(x.headers, 'x-planq-notice');
  if (MUT === 'inbox') O.isPlatformMail = async () => false;
  try {
    // ── 1. 술어: 헤더 단계 = 본문 단계 ──
    const T = [
      ['WordPress(Gmail API)', { id: gid(), h: { 'X-Mailer': 'WPMailSMTP/Mailer/gmail 4.10.5' } }, false],
      ['POS(표식 없음)', { id: `<${uuid()}@purplehere.com>` }, false],
      ['PlanQ 사람 회신(표식 없음)', {}, false],
      ['PlanQ 알림', { id: gid(), h: { 'X-PlanQ-Notice': 'invoice' } }, false],
      ['Plesk', { id: '<20261201.1@a.plesk.page>', h: { 'X-Mailer': 'PHP/8.4.28' } }, false],
      ['뉴스레터', { id: '<6b0a@mx.google.com>', h: { 'List-Unsubscribe': '<https://x.kr/u>' } }, false],
      ['부재중 자동응답', { id: gid(), h: { 'Auto-Submitted': 'auto-replied' } }, false],
      ['iPhone + List-Id', { h: { 'X-Mailer': 'iPhone Mail (22B83)', 'List-Id': '<a.b.kr>' } }, false],
      ['«Apple Mail» 을 흉내 낸 다른 이름', { h: { 'X-Mailer': 'NotApple Mail (1)' } }, false],
      ['Message-ID 없음', { id: null }, false],
      ['Gmail 웹', { id: gid() }, true],
      ['Gmail + Auto-Submitted: no', { id: gid(), h: { 'Auto-Submitted': 'no' } }, true],
      ['iPhone Mail', { h: { 'X-Mailer': 'iPhone Mail (22B83)' } }, true],
      ['Apple Mail · 접힌 헤더·소문자', { h: { 'x-mailer': 'Apple Mail\r\n (2.3826.200.121)' } }, true],
    ];
    for (const [n, o, want] of T) { const g = await both(raw(o)); judge(`술어 ${n}`, g[0] === want && g[1] === want, `${g} · 기대 ${want}`); }

    // ── 2. 진짜 폴더 동기화 ──
    const mk = async (name) => {
      const a = await M.EmailAccount.create({ business_id: BIZ, owner_user_id: null, email: `${name}-${TAG}@sent-origin-us.kr`, display_name: `[확인용] ${name}`,
        imap_host: 'imap.invalid.kr', imap_port: 993, imap_tls: true, imap_username: name, auth_type: 'password', is_active: false, viewer_mode: 'list' });
      made.push(a.id); return a;
    };
    const ctxOf = async (a, platformSender) => ({ account: a, ownEmails: new Set([a.email]), ownMatcher: { emails: [], domains: [] }, selfEmails: [a.email, PF], ownerId: null, io: null, platformSender });
    const rowOf = (a, last_uid) => M.EmailAccountFolder.create({ account_id: a.id, role: 'sent', folder: 'Sent', last_uid, uid_validity: 7 });
    const sentOf = async (a) => M.EmailMessage.findAll({ where: { source_folder: 'sent', direction: 'outbound',
      thread_id: { [Op.in]: (await M.EmailThread.findAll({ where: { account_id: a.id }, attributes: ['id'], raw: true })).map((t) => t.id) } } });

    const A = await mk('plat'); await M.EmailAccountAlias.create({ business_id: BIZ, account_id: A.id, email: PF });
    judge('별칭이 플랫폼 주소면 플랫폼 메일함', await O.isPlatformSenderAccount(A) === true);
    const af = M.EmailAccountAlias.findAll; M.EmailAccountAlias.findAll = async () => { throw new Error('시험'); };
    judge('별칭 조회 실패 → 엄격', await O.isPlatformSenderAccount(A) === true); M.EmailAccountAlias.findAll = af;

    const box = new Map(); for (let u = 101; u <= 460; u++) box.set(u, raw({}));
    [150, 151, 400].forEach((u) => box.set(u, raw({ id: gid() })));
    let row = await rowOf(A, 100); let c = fakeConn(box);
    let r = await CRON.__syncFolder(c, await ctxOf(A, true), row);
    judge('자동 357통 사이 사람 3통만', r.added === 3 && c.bodies.length === 3 && r.cursor === 460, JSON.stringify(r));
    judge('저장된 보낸메일 3행', (await sentOf(A)).length === 3);

    // 500통 넘게 밀린 때 — 훑지 않은 곳을 넘지 않는다
    const B = await mk('many'); const big = new Map(); for (let u = 1; u <= 700; u++) big.set(u + 10, raw({}));
    big.set(705, raw({ id: gid() })); row = await rowOf(B, 10); c = fakeConn(big);
    r = await CRON.__syncFolder(c, await ctxOf(B, true), row); const c1 = r.cursor;
    const r2 = await CRON.__syncFolder(c, await ctxOf(B, true), row);
    judge('700통 밀림 — 500 뒤 다음 회차', c1 === 510 && r2.cursor === 710 && r2.added === 1, `${c1} → ${r2.cursor}, 추가 ${r2.added}`);

    // 사람 메일이 한도(50)를 넘을 때
    const C = await mk('limit'); const hb = new Map(); for (let i = 0; i < 60; i++) { hb.set(100 + i * 2, raw({ id: gid(), from: `me@x${TAG}.kr` })); hb.set(101 + i * 2, raw({})); }
    row = await rowOf(C, 99); c = fakeConn(hb); r = await CRON.__syncFolder(c, await ctxOf(C, true), row);
    const lim = r.cursor; const r3 = await CRON.__syncFolder(c, await ctxOf(C, true), row);
    judge('사람 60통 — 50 저장 후 51번째 앞에서 멈춤, 다음에 10', r.added === 50 && lim === 199 && r3.added === 10 && r3.cursor === 219, `${r.added}@${lim} · ${r3.added}@${r3.cursor}`);

    // 저장 실패·본문 누락 — 그 위로 커서가 안 간다
    const D = await mk('broken'); const db = new Map(); for (let u = 11; u <= 30; u++) db.set(u, raw({})); db.set(20, raw({ id: gid() }));
    row = await rowOf(D, 10); c = fakeConn(db); const cr = M.EmailMessage.create; M.EmailMessage.create = async () => { throw new Error('시험 실패'); };
    r = await CRON.__syncFolder(c, await ctxOf(D, true), row); M.EmailMessage.create = cr;
    judge('저장 실패 → 커서가 그 메일을 안 넘음', r.cursor < 20, `cursor ${r.cursor}`);
    r = await CRON.__syncFolder(fakeConn(db, { dropBody: new Set([20]) }), await ctxOf(D, true), row);
    judge('본문 누락 → 커서가 그 메일을 안 넘음', r.cursor < 20, `cursor ${r.cursor}`);
    r = await CRON.__syncFolder(fakeConn(db, { dropHead: new Set([20]) }), await ctxOf(D, true), row);
    judge('헤더 누락 → 커서가 그 메일을 안 넘음', r.cursor < 20, `cursor ${r.cursor}`);
    r = await CRON.__syncFolder(c, await ctxOf(D, true), row); judge('다시 돌면 저장되고 끝까지', r.added === 1 && r.cursor === 30, JSON.stringify(r));

    // 첫 가져오기 — 자동 메일 400통 뒤에 있는 사람 메일도 들어온다
    const E = await mk('first'); const fb = new Map(); for (let u = 1; u <= 400; u++) fb.set(u, raw({ date: new Date(Date.now() - 5 * DAY) })); fb.set(3, raw({ id: gid(), date: new Date(Date.now() - 20 * DAY) }));
    row = await rowOf(E, 0); r = await CRON.__syncFolder(fakeConn(fb), await ctxOf(E, true), row);
    judge('첫 가져오기 — 거른 뒤 최신 300', r.added === 1 && r.cursor === 400 && r.backfill, JSON.stringify(r));

    // ── 3. ingestMessage 의 문 ──
    const put = async (a, role, text, ctx) => CRON.__ingestMessage(ctx, { r: { parts: [{ which: '', body: text }] }, uid: 9000 + (++seq), box: { uidvalidity: 7 }, role, isBackfill: false });
    const G = await mk('plain'); const gx = await ctxOf(G, false); gx.selfEmails = [G.email];
    judge('일반 메일함: PlanQ 알림은 건너뜀', await put(G, 'sent', raw({ from: G.email, h: { 'X-PlanQ-Notice': 'invite' } }), gx) === 'skip');
    judge('일반 메일함: 플랫폼 주소로 나간 표식 없는 메일도 건너뜀', await put(G, 'sent', raw({}), gx) === 'skip');
    judge('일반 메일함: 그 밖은 종전대로 들어옴', await put(G, 'sent', raw({ from: G.email, h: { 'X-Mailer': 'PHPMailer 7' } }), gx) === 'new');
    const ls = `${TAG} 원장`; const lt = `led-${TAG}@sent-origin.co.kr`;
    logs.push((await M.EmailLog.create({ to_email: lt, subject: ls, status: 'sent' })).id);
    const ax = await ctxOf(A, true);
    judge('발송 기록에 있으면 사람 표시가 있어도 건너뜀', await put(A, 'sent', raw({ id: gid(), to: lt, subject: ls }), ax) === 'skip');
    judge('같은 사람·다른 제목은 들어옴', await put(A, 'sent', raw({ id: gid(), to: lt, subject: `${ls} 2` }), ax) === 'new');

    const dirOf = async (subject) => { const m = await M.EmailMessage.findOne({ where: { business_id: BIZ, subject } }); return m && m.direction; };
    const s1 = `${TAG} 받은함 알림`; await put(A, 'inbox', raw({ to: `x@other-ws.kr, ${PF}`, subject: s1, h: { 'X-PlanQ-Notice': 'invite', 'Auto-Submitted': 'auto-generated' } }), ax);
    judge('받은편지함: 다른 워크스페이스로 간 알림은 보낸메일이 아님', await dirOf(s1) === 'inbound', await dirOf(s1));
    const s2 = `${TAG} 받은함 내 답장`; await put(A, 'inbox', raw({ from: A.email, to: `x@other-ws.kr, ${A.email}`, subject: s2 }), ax);
    judge('받은편지함: 내가 쓴 답장 사본은 종전대로 보낸메일', await dirOf(s2) === 'outbound', await dirOf(s2));

    // ── 4. 밀린 옛 메일의 부작용 ──
    const now = new Date();
    const th = await M.EmailThread.create({ business_id: BIZ, account_id: A.id, subject: `${TAG} 옛`, status: 'open', triage: 'human', reply_needed: true, reply_needed_reason: 'inbound', participants: [], message_count: 1, unread_count: 1, last_message_at: now, last_message_direction: 'inbound', last_message_preview: 'P' });
    const base = `<in-${TAG}@cust.kr>`;
    await M.EmailMessage.create({ thread_id: th.id, business_id: BIZ, direction: 'inbound', message_id: base, from_email: 'c@cust.kr', to_emails: [], subject: 'q', sent_at: now });
    let sched = 0; const os = AX.scheduleFromInbound; AX.scheduleFromInbound = (x) => { if (!x.isBackfill) sched++; };
    await put(A, 'sent', raw({ id: gid(), date: new Date(Date.now() - 40 * DAY), h: { 'In-Reply-To': base } }), ax);
    const oldSched = sched; await put(A, 'sent', raw({ id: gid(), h: { 'In-Reply-To': base }, date: new Date(Date.now() - 3600000) }), ax);
    AX.scheduleFromInbound = os; await th.reload();
    judge('옛 사본: 답변 필요·마지막 메시지 그대로', !!th.reply_needed && th.last_message_direction === 'inbound' && th.message_count === 3, `reply=${th.reply_needed} last=${th.last_message_direction} n=${th.message_count}`);
    judge('옛 사본: 자동 추출 예약 0 · 최근 사본은 예약', oldSched === 0 && sched === 1, `${oldSched}/${sched}`);
  } catch (e) { fail++; console.error('❌ 시험이 멈춤', e); } finally {
    if (logs.length) await M.EmailLog.destroy({ where: { id: { [Op.in]: logs } } });
    if (made.length) {
      await M.EmailThread.destroy({ where: { business_id: BIZ, account_id: { [Op.in]: made } } });
      await M.EmailAccountFolder.destroy({ where: { account_id: { [Op.in]: made } } });
      await M.EmailAccountAlias.destroy({ where: { account_id: { [Op.in]: made } } });
      await M.EmailAccount.destroy({ where: { id: { [Op.in]: made } }, force: true });
      const left = await M.EmailThread.count({ where: { account_id: { [Op.in]: made } } }) + await M.EmailAccount.count({ where: { id: { [Op.in]: made } } });
      judge('뒷정리 — 남은 행 0', left === 0, String(left));
    }
    console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과'); process.exit(fail ? 1 : 0);
  }
})();
