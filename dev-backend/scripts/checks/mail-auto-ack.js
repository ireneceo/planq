// 받은 메일 «접수 확인» 자동 회신 — 대조군 (docs/MAIL_AUTOACK_DESIGN.md §10.2)
//
// 실행: cd dev-backend && node scripts/checks/mail-auto-ack.js [--mutate=<코드>] [--keep-demo]
//   · 개발 서버 전용 — EMAIL_SENDING_ENABLED=false 가 아니면 바로 멈춘다(실발송 금지).
//   · 시험 워크스페이스(ws 6)에 «[확인용]» 메일함을 만들고 **진짜 수신 함수(ingestMessage)** 에 원문 MIME 을 넣는다(IMAP 없이).
//   · 판정 문 19개는 순수 표(decide)로 «걸리는가 + 그 문을 빼면 안 걸리는가(양성 대조)» 를 둘 다 잰다.
//   · --mutate=<코드>: 수신 경로 전체에서 그 문을 빼고 돌린다 — 그 문을 재는 대조군이 빨강으로 뒤집혀야 한다.
//   · --keep-demo: 끝나도 «[확인용] 자동 접수 확인 A» 메일함과 P2 스레드를 남긴다(화면 확인용 · 7일 뒤 정리 대상).
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
if (String(process.env.EMAIL_SENDING_ENABLED).toLowerCase() !== 'false') {
  console.error('❌ EMAIL_SENDING_ENABLED=false 가 아니다 — 실발송 위험, 멈춘다'); process.exit(2);
}
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const db = require('../../config/database'); const s = db.sequelize || db;
const M = require('../../models');
const AA = require('../../services/mailAutoAck');
const CRON = require('../../services/emailImapCron');
const { sanitizeExtraHeaders } = require('../../services/emailSend');

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9) || null;
const KEEP = process.argv.includes('--keep-demo');
const BIZ = 6;
const TAG = 'aa' + Date.now().toString(36);
const CUST = 'acktest-cust.co.kr';
let fail = 0; const lines = [];
const judge = (n, ok, d) => { lines.push(`${ok ? '✅' : '❌'} ${n} — ${d}`); if (!ok) fail++; };

// 수신 경로가 부르는 onInbound 를 감싸 결과 코드를 모은다(같은 모듈 객체 — 훅이 AA.onInbound 를 부른다)
const pending = []; const codes = [];
const origOn = AA.onInbound;
// hold: 자동 회신 단계 직전에 멈춰 «수신만 끝난 스레드» 를 재고, 놓은 뒤 다시 잰다(P2 — 자동 회신이 스레드를 안 바꾸는가)
let hold = null;
AA.onInbound = (f, o = {}) => { const p = (hold ? hold.p : Promise.resolve()).then(() => origOn(f, { ...o, skip: MUT })).then((r) => { codes.push(r.code); return r; }); pending.push(p); return p; };
const settle = async () => { await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); await Promise.all(pending.splice(0)); };

const b64 = (t) => `=?UTF-8?B?${Buffer.from(t, 'utf8').toString('base64')}?=`;
let seq = 0;
function raw({ from, fromName = '홍길동', to, cc, subject, body = '안녕하세요. 견적 문의드립니다. 다음 주에 미팅 가능할까요?', date = new Date(), msgId, inReplyTo, references, returnPath, replyTo, headers = {} }) {
  const id = msgId || `<${TAG}-${++seq}@${CUST}>`;
  const h = [];
  if (returnPath !== null) h.push(`Return-Path: <${returnPath === undefined ? from : returnPath}>`);
  h.push(`From: ${b64(fromName)} <${from}>`, `To: ${[].concat(to).join(', ')}`);
  if (cc) h.push(`Cc: ${[].concat(cc).join(', ')}`);
  if (replyTo) h.push(`Reply-To: ${replyTo}`);
  h.push(`Subject: ${b64(subject)}`, `Date: ${date.toUTCString()}`, `Message-ID: ${id}`);
  if (inReplyTo) h.push(`In-Reply-To: ${inReplyTo}`);
  if (references) h.push(`References: ${[].concat(references).join(' ')}`);
  for (const [k, v] of Object.entries(headers)) h.push(`${k}: ${v}`);
  h.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(body, 'utf8').toString('base64'));
  return { text: h.join('\r\n'), id };
}

async function ctxOf(account) {
  const T = require('../../services/emailTriage');
  const { selfEmailsForAccount } = require('../../services/emailAddress');
  const biz = await M.Business.findByPk(account.business_id, { attributes: ['owner_id'] });
  return { account, ownEmails: await T.buildOwnEmailSet(account.business_id), ownMatcher: await T.buildOwnAddressMatcher(account.business_id),
    selfEmails: await selfEmailsForAccount(account), ownerId: biz && biz.owner_id, io: null };
}
let uidSeq = 1000;
async function ingest(account, mail, { role = 'inbox', isBackfill = false, internalDate = new Date() } = {}) {
  const acc = await M.EmailAccount.findByPk(account.id);   // 켜짐 값을 매번 새로(수집 시작 때 읽는 값과 같게)
  const uid = ++uidSeq;
  const res = await CRON.__ingestMessage(await ctxOf(acc), {
    r: { parts: [{ which: '', body: mail.text }], attributes: { uid, date: internalDate } }, uid, box: { uidvalidity: 1 }, role, isBackfill,
  });
  await settle();
  const [m] = await s.query('SELECT id, thread_id FROM email_messages WHERE business_id=:b AND message_id=:m', { replacements: { b: BIZ, m: mail.id } });
  return { res, msg: m[0] || null };
}
const acksFor = async (msgId) => (await s.query('SELECT * FROM mail_auto_acks WHERE inbound_message_id=:m', { replacements: { m: msgId } }))[0];
const acksAcct = async (accId) => (await s.query('SELECT * FROM mail_auto_acks WHERE account_id=:a ORDER BY id', { replacements: { a: accId } }))[0];
const threadSnap = async (id) => (await s.query('SELECT reply_needed, reply_needed_reason, status, last_message_direction, message_count FROM email_threads WHERE id=:i', { replacements: { i: id } }))[0][0];

async function mkAccount(label, extra = {}) {
  return M.EmailAccount.create({
    business_id: BIZ, email: `${label}-${TAG}@acktest-ours.co.kr`, display_name: `[확인용] 자동 접수 확인 ${label.toUpperCase()}`,
    imap_host: 'imap.acktest.invalid', imap_username: `${label}-${TAG}`, imap_folder: 'INBOX', imap_last_uid: 100,
    is_active: false, auto_ack_enabled: true, auto_ack_body_ko: '[확인용] 메일 잘 받았습니다. 곧 답드릴게요.', ...extra,
  });
}

// ─── 1. 순수 판정 표 — 문마다 «걸린다» + «그 문을 빼면 그 코드가 안 나온다» ───
function pureMatrix() {
  const now = new Date();
  const base = {
    accountId: 1, businessId: BIZ, autoAckEnabled: true, role: 'inbox', isBackfill: false, ownCopy: false, spammy: false, isNew: true,
    triage: 'human', status: 'open', impersonated: false, fromEmail: `a@${CUST}`, replyToEmail: '', returnPath: `a@${CUST}`,
    toEmails: ['me@ours.co.kr'], ccEmails: [], selfEmails: ['me@ours.co.kr'], ownDomains: ['ours.co.kr'], ourAddresses: new Set(['me@ours.co.kr', 'b@ours.co.kr']),
    headers: {}, subject: '견적 문의', bodyText: '가능할까요?', arrivedAt: now.toISOString(),
  };
  const ok = AA.decide(base, { now });
  judge('판정 기본(사람·첫 메일·직접 수신)', ok.ok === true && ok.to === base.fromEmail, JSON.stringify(ok));
  const cases = [
    ['off', { autoAckEnabled: false }], ['not_inbox', { role: 'sent' }], ['backfill', { isBackfill: true }],
    ['own_copy', { ownCopy: true }], ['spam', { spammy: true }], ['not_first', { isNew: false }],
    ['stale', { arrivedAt: new Date(now - 2 * 3600000).toISOString() }], ['not_human', { triage: 'automated' }],
    ['impersonation', { impersonated: true }], ['bounce', { fromEmail: `mailer-daemon@${CUST}`, returnPath: '' }],
    ['auto_headers', { headers: { 'auto-submitted': 'auto-replied' } }], ['bulk_headers', { headers: { precedence: 'bulk' } }],
    ['auto_ack_in', { subject: 'Automatic reply: 견적' }], ['no_sender', { fromEmail: 'not-an-address', returnPath: 'absent' }],
    ['sender_address', { fromEmail: `noreply@${CUST}`, returnPath: `noreply@${CUST}` }], ['our_address', { fromEmail: 'b@ours.co.kr', returnPath: 'b@ours.co.kr' }],
    ['not_direct', { toEmails: ['other@x.co.kr'] }], ['return_path_null', { returnPath: '' }],
    ['return_path_mismatch', { returnPath: 'bounce-123@esp-mailer.net' }], ['reply_to_differs', { replyToEmail: 'other@x.co.kr' }],
  ];
  for (const [code, patch] of cases) {
    const f = { ...base, ...patch, headers: { ...(patch.headers || {}) } };
    const hit = AA.decide(f, { now });
    const off = AA.decide(f, { now, skip: code });
    judge(`문 ${code}`, hit.code === code && off.code !== code, `걸림=${hit.code} · 문 뺌=${off.ok ? 'ok' : off.code}`);
  }
  // 상태 «확인 권장» 은 보낸다 · 스팸·보관은 안 보낸다
  // 보낼 상태는 «답변 필요»(open) 만 — 확인 권장(uncertain)은 서비스 공지가 대부분(2026-12-11 Fable 완료 검증)
  judge('uncertain 막힘 / archived 막힘', AA.decide({ ...base, status: 'uncertain' }, { now }).code === 'not_human' && AA.decide({ ...base, status: 'archived' }, { now }).code === 'not_human', '');
  // 하위 도메인 Return-Path 는 통과(같은 회사 발송 서버)
  judge('Return-Path 하위 도메인 통과', AA.decide({ ...base, returnPath: `bounce@mail.${CUST}` }, { now }).ok === true, '');
  // 비상 정지
  process.env.MAIL_AUTO_ACK_DISABLED = '1';
  judge('비상 정지 env', AA.decide(base, { now }).code === 'global_off', '');
  delete process.env.MAIL_AUTO_ACK_DISABLED;
  // N17 — 분류 기준을 끄고 발신자 규칙으로 «사람» 이 된 광고(triage human) 도 원 헤더로 막힌다
  judge('N17 사람으로 올라온 광고 메일', AA.decide({ ...base, headers: { 'list-unsubscribe': '<mailto:u@x>' } }, { now }).code === 'bulk_headers', '');
  // 술어 오류 = 안 보냄
  judge('술어 오류 = 안 보냄', AA.decide({ ...base, get headers() { throw new Error('x'); } }, { now }).ok === false, '');
}

// ─── 2. 나가는 편지 원문 — 헤더·받는 곳 1명·스레딩 (발송 없음 · streamTransport) ───
async function wireCheck(account) {
  const facts = { ...{ subject: '견적 문의', toEmails: [account.email], ccEmails: [], origMessageId: `<orig-${TAG}@${CUST}>`, origReferences: [`<prev-${TAG}@${CUST}>`] } };
  const out = AA.buildOutgoing(account, facts, { to: `cust@${CUST}` }, 77, 'ko');
  const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  const info = await t.sendMail({ from: account.email, to: out.to.join(', '), subject: out.subject, html: out.html, text: out.text,
    inReplyTo: out.inReplyTo, references: out.references, headers: sanitizeExtraHeaders(out.headers) });
  const p = await simpleParser(info.message);
  const H = (k) => String(p.headers.get(k) || '');
  judge('편지 헤더 4종', H('auto-submitted') === 'auto-replied' && H('precedence') === 'auto_reply' && H('x-auto-response-suppress') === 'All' && H('x-planq-auto-ack') === '77',
    `AS=${H('auto-submitted')} P=${H('precedence')} XARS=${H('x-auto-response-suppress')} X=${H('x-planq-auto-ack')}`);
  judge('받는 곳 1명 · cc 없음', p.to.value.length === 1 && !p.cc, p.to.text);
  judge('스레딩 In-Reply-To·References', p.inReplyTo === facts.origMessageId && [].concat(p.references).includes(facts.origMessageId), `${p.inReplyTo}`);
  judge('제목 Re: · 꼬리 줄', p.subject === 'Re: 견적 문의' && p.text.includes(AA.TAIL.ko) && !p.text.includes('가능할까요'), p.subject);
  const sh = sanitizeExtraHeaders({ Bcc: 'x@y.co.kr', 'Auto-Submitted': 'a\r\nBcc: e@v.il', Precedence: 'auto_reply' });
  judge('허용 목록 밖·줄바꿈 값 버림', JSON.stringify(sh) === JSON.stringify({ Precedence: 'auto_reply' }), JSON.stringify(sh));
}

(async () => {
  pureMatrix();
  const A = await mkAccount('a'); const B = await mkAccount('b'); const C = await mkAccount('c', { auto_ack_enabled: false }); const D = await mkAccount('d');
  const made = [A, B, C, D];
  try {
    await wireCheck(A);
    // 사람 주소 모양(이름 두 토막) + 우리에게 직접 + 물음 → «답변 필요»(open). 보낼 상태는 open 만이다(SEND_STATUSES).
    const cust = (n) => `gildong.hong.${n}-${TAG}@${CUST}`;
    const auditN = async (action, since) => (await s.query('SELECT COUNT(*) n FROM audit_logs WHERE business_id=:b AND action=:a AND created_at >= :t', { replacements: { b: BIZ, a: action, t: since } }))[0][0].n;
    const t0 = new Date(Date.now() - 1000);

    // P1 꺼진 메일함
    let r = await ingest(C, raw({ from: cust('p1'), to: C.email, subject: `[확인용] P1 ${TAG}` }));
    judge('P1 꺼진 메일함 0통', r.res === 'new' && (await acksFor(r.msg.id)).length === 0, r.res);

    // P2 켠 메일함 · 사람 첫 메일 → 1통(suppressed) · 스레드 칸 그대로
    const p2 = raw({ from: cust('p2'), to: A.email, subject: `[확인용] P2 견적 문의 ${TAG}` });
    codes.length = 0;
    let release; hold = { p: new Promise((res) => { release = res; }) };
    const accA = await M.EmailAccount.findByPk(A.id); const uidP2 = ++uidSeq;
    await CRON.__ingestMessage(await ctxOf(accA), { r: { parts: [{ which: '', body: p2.text }], attributes: { uid: uidP2, date: new Date() } }, uid: uidP2, box: { uidvalidity: 1 }, role: 'inbox', isBackfill: false });
    const [[p2m]] = await s.query('SELECT id, thread_id FROM email_messages WHERE message_id=:m', { replacements: { m: p2.id } });
    const snapBefore = await threadSnap(p2m.thread_id);
    release(); hold = null; await settle();
    r = { res: 'new', msg: p2m };
    const p2acks = await acksFor(r.msg.id);
    const p2thread = r.msg.thread_id;
    const snapAfter = await threadSnap(p2thread);
    const [[p2msgs]] = await s.query("SELECT COUNT(*) n, SUM(direction='outbound') o FROM email_messages WHERE thread_id=:t", { replacements: { t: p2thread } });
    judge('P2 사람 첫 메일 1통', p2acks.length === 1 && p2acks[0].status === 'suppressed' && p2acks[0].to_email === cust('p2'), `code=${codes.join(',')} rows=${p2acks.length} status=${p2acks[0] && p2acks[0].status}`);
    judge('P2 자동 회신 전후 스레드 칸 같음(답변 필요·상태·방향·건수) · 메시지 1 · outbound 0',
      JSON.stringify(snapBefore) === JSON.stringify(snapAfter) && snapAfter.last_message_direction === 'inbound' && Number(p2msgs.n) === 1 && Number(p2msgs.o || 0) === 0,
      `전 ${JSON.stringify(snapBefore)} / 후 ${JSON.stringify(snapAfter)}`);
    judge('P2 감사 1 · 상세 기록 1', Number(await auditN('mail.auto_ack_sent', t0)) === 1 && (await AA.listForThread(BIZ, p2thread)).length === 1, '');
    judge('P2 장부 본문 = 저장 문구 + 꼬리', String(p2acks[0] && p2acks[0].body_text).startsWith('[확인용] 메일 잘 받았습니다') && String(p2acks[0].body_text).includes(AA.TAIL.ko), '');

    // N1 같은 상대 두 번째 새 스레드(24시간 안)
    codes.length = 0;
    r = await ingest(A, raw({ from: cust('p2'), to: A.email, subject: `[확인용] N1 다른 문의 ${TAG}` }));
    judge('N1 같은 상대 24시간 0통', (await acksFor(r.msg.id)).length === 0 && codes.includes('freq'), codes.join(','));
    // N2 같은 스레드 두 번째 메일
    codes.length = 0;
    r = await ingest(A, raw({ from: cust('n2'), to: A.email, subject: `Re: [확인용] P2 견적 문의 ${TAG}`, inReplyTo: p2.id, references: p2.id }));
    judge('N2 같은 스레드 다음 메일 0통', r.msg.thread_id === p2thread && (await acksFor(r.msg.id)).length === 0, `thread=${r.msg.thread_id} codes=${codes.join(',')}`);
    // N3 백필 50통
    let n3 = 0;
    for (let i = 0; i < 50; i += 1) { const x = await ingest(A, raw({ from: cust(`bf${i}`), to: A.email, subject: `[확인용] N3 옛 메일 ${i} ${TAG}` }), { isBackfill: true }); n3 += (await acksFor(x.msg.id)).length; }
    judge('N3 백필 50통 → 0통', n3 === 0, `${n3}`);
    // N4·N5·N6·N7·N8·N9·N10
    const zero = async (name, mail, opts, acc = A) => { codes.length = 0; const x = await ingest(acc, mail, opts); const n = x.msg ? (await acksFor(x.msg.id)).length : 0; judge(name, n === 0, `res=${x.res} codes=${codes.join(',') || '(바깥 문)'}`); return x; };
    await zero('N4 Auto-Submitted 0통', raw({ from: cust('n4'), to: A.email, subject: `[확인용] N4 ${TAG}`, headers: { 'Auto-Submitted': 'auto-replied' } }));
    await zero('N5 Precedence bulk 0통', raw({ from: cust('n5a'), to: A.email, subject: `[확인용] N5a ${TAG}`, headers: { Precedence: 'bulk' } }));
    await zero('N5 List-Unsubscribe 0통', raw({ from: cust('n5b'), to: A.email, subject: `[확인용] N5b ${TAG}`, headers: { 'List-Unsubscribe': '<mailto:u@acktest-cust.co.kr>' } }));
    await zero('N6 noreply 0통', raw({ from: `noreply-${TAG}@${CUST}`, to: A.email, subject: `[확인용] N6a ${TAG}` }));
    await zero('N6 mailer-daemon 0통', raw({ from: `mailer-daemon@${CUST}`, to: A.email, subject: `[확인용] N6b ${TAG}`, returnPath: '' }));
    await zero('N7 같은 워크스페이스 다른 메일함 0통', raw({ from: B.email, to: A.email, subject: `[확인용] N7 ${TAG}` }));
    await zero('N8 숨은참조(받는 사람에 없음) 0통', raw({ from: cust('n8'), to: `someone-${TAG}@other-co.co.kr`, subject: `[확인용] N8 ${TAG}` }));
    await zero('N9 Return-Path <> 0통', raw({ from: cust('n9a'), to: A.email, subject: `[확인용] N9a ${TAG}`, returnPath: '' }));
    await zero('N9 Return-Path 다른 도메인 0통', raw({ from: cust('n9b'), to: A.email, subject: `[확인용] N9b ${TAG}`, returnPath: `bounce-1@esp-mailer.net` }));
    await zero('N9 Reply-To 다름 0통', raw({ from: cust('n9c'), to: A.email, subject: `[확인용] N9c ${TAG}`, replyTo: `other-${TAG}@other-co.co.kr` }));
    await zero('N10 2시간 전 도착 0통', raw({ from: cust('n10'), to: A.email, subject: `[확인용] N10 ${TAG}`, date: new Date(Date.now() - 2 * 3600000) }), { internalDate: new Date(Date.now() - 2 * 3600000) });
    await zero('N11 보낸편지함 역할 0통', raw({ from: A.email, to: cust('n11a'), subject: `[확인용] N11a ${TAG}` }), { role: 'sent' });
    await zero('N11 스팸함 역할 0통', raw({ from: cust('n11b'), to: A.email, subject: `[확인용] N11b ${TAG}` }), { role: 'spam' });

    // N22 확인 권장(uncertain) — 사람 모양이 아닌 회사 주소의 안내성 메일. 수신 경로에서 not_human 이 막는다
    //   (--mutate=not_human 이면 이 대조군만 빨강 — 뒤쪽 문은 이 메일을 막지 않는다)
    {
      codes.length = 0;
      const x = await ingest(A, raw({ from: `notice${TAG}@${CUST}`, fromName: '에이씨케이 고객센터', to: A.email, subject: `[확인용] N22 서비스 안내 ${TAG}`, body: '서비스 이용 안내드립니다. 자세한 내용은 홈페이지를 확인해 주세요.' }));
      const [[st]] = await s.query('SELECT status, triage FROM email_threads WHERE id=:t', { replacements: { t: x.msg.thread_id } });
      judge('N22 확인 권장(uncertain) 메일 0통', st.triage === 'human' && st.status !== 'open' && (await acksFor(x.msg.id)).length === 0,
        `triage=${st.triage} status=${st.status} codes=${codes.join(',')}`);
    }

    // N12 고리 — 우리 자동 회신(헤더 그대로)을 다른 켠 메일함(B)이 받음 → 0통
    const fakeAck = raw({ from: cust('loop'), to: B.email, subject: `Re: [확인용] N12 ${TAG}`, headers: { 'Auto-Submitted': 'auto-replied', Precedence: 'auto_reply', 'X-Auto-Response-Suppress': 'All', 'X-PlanQ-Auto-Ack': '1' } });
    await zero('N12 고리(자동 회신을 받은 켠 메일함) 0통', fakeAck, {}, B);
    // A→B 우리 메일함끼리 왕복도 0
    await zero('N12 메일함끼리 왕복 0통', raw({ from: A.email, to: B.email, subject: `[확인용] N12b ${TAG}` }), {}, B);

    // N13 같은 상대 두 통 동시 → 1
    const n13a = raw({ from: cust('n13'), to: A.email, subject: `[확인용] N13 하나 ${TAG}` });
    const n13b = raw({ from: cust('n13'), to: A.email, subject: `[확인용] N13 둘 ${TAG}` });
    const ctxA = await ctxOf(await M.EmailAccount.findByPk(A.id));
    await Promise.all([n13a, n13b].map((m) => { const uid = ++uidSeq; return CRON.__ingestMessage(ctxA, { r: { parts: [{ which: '', body: m.text }], attributes: { uid, date: new Date() } }, uid, box: { uidvalidity: 1 }, role: 'inbox', isBackfill: false }); }));
    await settle();
    const [[n13]] = await s.query('SELECT COUNT(*) n FROM mail_auto_acks WHERE account_id=:a AND to_email=:t', { replacements: { a: A.id, t: cust('n13') } });
    judge('N13 같은 상대 동시 두 통 → 1통', Number(n13.n) === 1, `${n13.n}`);

    // N14 같은 받은 메일로 onInbound 두 번 → 1
    const n14 = await ingest(A, raw({ from: cust('n14'), to: A.email, subject: `[확인용] N14 ${TAG}` }));
    const [[mrow]] = await s.query('SELECT * FROM email_messages WHERE id=:i', { replacements: { i: n14.msg.id } });
    const again = await origOn({ ...(await factsAgain(A, mrow)) });
    judge('N14 같은 메일 두 번 → 1통', (await acksFor(n14.msg.id)).length === 1 && ['dup_claim', 'freq'].includes(again.code), again.code);

    // N15 상한 — 서로 다른 상대 21통 → 20통 + 자동 꺼짐 + 감사 + 알림
    const tN15 = new Date(Date.now() - 1000);
    for (let i = 0; i < 21; i += 1) await ingest(D, raw({ from: cust(`cap${i}`), to: D.email, subject: `[확인용] N15 ${i} ${TAG}` }));
    const dRows = await acksAcct(D.id);
    const dAcc = await M.EmailAccount.findByPk(D.id);
    const [[notiN]] = await s.query("SELECT COUNT(*) n FROM notifications WHERE business_id=:b AND entity_type='email_account' AND entity_id=:a AND created_at >= :t", { replacements: { b: BIZ, a: D.id, t: tN15 } }).catch(() => [[{ n: -1 }]]);
    judge('N15 상한 20통에서 멈춤 + 자동 꺼짐', dRows.length === 20 && !dAcc.auto_ack_enabled && dAcc.auto_ack_off_reason === 'cap_hour', `rows=${dRows.length} enabled=${dAcc.auto_ack_enabled} reason=${dAcc.auto_ack_off_reason}`);
    judge('N15 자동 꺼짐 감사 1 · 알림 ≥1', Number(await auditN('email_account.auto_ack_auto_off', tN15)) === 1 && Number(notiN.n) >= 1, `notifications=${notiN.n}`);

    // N16 보낸편지함 사본 세 갈래 → 'dup' · 스레드 그대로
    const ack = (await acksFor((await s.query('SELECT id FROM email_messages WHERE message_id=:m', { replacements: { m: p2.id } }))[0][0].id))[0];
    const before16 = await threadSnap(p2thread);
    const copyBody = `${ack.body_text}`;
    const c1 = await ingest(A, raw({ from: A.email, to: ack.to_email, subject: ack.subject, body: copyBody, headers: { 'X-PlanQ-Auto-Ack': String(ack.id) } }), { role: 'sent' });
    const c2 = await ingest(A, raw({ from: A.email, to: ack.to_email, subject: ack.subject, body: 'x', msgId: ack.sent_message_id }), { role: 'sent' });
    const c3 = await ingest(A, raw({ from: A.email, to: ack.to_email, subject: ack.subject, body: copyBody, date: new Date(ack.sent_at) }), { role: 'sent' });
    const after16 = await threadSnap(p2thread);
    judge('N16 사본 ①헤더 ②Message-ID ③제목·받는 곳·시각·꼬리 → 모두 dup', c1.res === 'dup' && c2.res === 'dup' && c3.res === 'dup', `${c1.res}/${c2.res}/${c3.res}`);
    judge('N16 사본 뒤 스레드 «답변 필요» 그대로', JSON.stringify(before16) === JSON.stringify(after16), JSON.stringify(after16));
    // 반례 — 사람이 같은 제목·같은 상대에게 2분 안에 보낸 진짜 답장(꼬리 없음)은 삼키지 않는다
    const human = await ingest(A, raw({ from: A.email, to: ack.to_email, subject: ack.subject, body: '네 확인했습니다. 내일 연락드릴게요.', date: new Date(ack.sent_at) }), { role: 'sent' });
    judge('N16 반례 사람 답장은 수집됨', human.res === 'new', human.res);

    // N18 같은 메일이 두 메일함(A·B) → 1통
    const n18 = raw({ from: cust('n18'), to: [A.email, B.email], subject: `[확인용] N18 ${TAG}` });
    const r18a = await ingest(A, n18); const r18b = await ingest(B, n18);
    const [[n18c]] = await s.query('SELECT COUNT(*) n FROM mail_auto_acks WHERE to_email=:t', { replacements: { t: cust('n18') } });
    judge('N18 두 메일함 같은 메일 → 1통', Number(n18c.n) === 1 && r18b.res === 'dup', `${n18c.n} ${r18a.res}/${r18b.res}`);

    // N19 응답 없음 cron 후보 아님(마지막 방향 inbound)
    judge('N19 응답 없음 후보 아님', (await threadSnap(p2thread)).last_message_direction === 'inbound', '');
    // N20 상대가 자동 회신에 답함 → 같은 스레드 · 0통
    codes.length = 0;
    const n20 = await ingest(A, raw({ from: cust('p2'), to: A.email, subject: ack.subject, inReplyTo: ack.sent_message_id, references: [p2.id, ack.sent_message_id] }));
    judge('N20 자동 회신에 답 → 같은 스레드 · 0통', n20.msg.thread_id === p2thread && (await acksFor(n20.msg.id)).length === 0, `thread=${n20.msg.thread_id}`);

    // 다른 워크스페이스 장부 조회 0(멀티테넌트)
    judge('다른 워크스페이스 상세 기록 0', (await AA.listForThread(BIZ + 1000, p2thread)).length === 0, '');

    // N21 권한 — HTTP PUT (로그인 토큰)
    await httpChecks(C);
  } finally {
    if (!KEEP) {
      for (const a of made) {
        await s.query('DELETE FROM email_attachments WHERE message_id IN (SELECT id FROM email_messages WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=:a))', { replacements: { a: a.id } });
        await s.query('DELETE FROM mail_auto_acks WHERE account_id=:a', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_messages WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=:a)', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_thread_participants WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=:a)', { replacements: { a: a.id } }).catch(() => {});
        await s.query('DELETE FROM email_threads WHERE account_id=:a', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_accounts WHERE id=:a', { replacements: { a: a.id } });
      }
    } else {
      // 화면 확인용으로 A 만 남기고 나머지는 지운다
      for (const a of made.filter((x) => x.id !== A.id)) {
        await s.query('DELETE FROM mail_auto_acks WHERE account_id=:a', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_messages WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=:a)', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_thread_participants WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=:a)', { replacements: { a: a.id } }).catch(() => {});
        await s.query('DELETE FROM email_threads WHERE account_id=:a', { replacements: { a: a.id } });
        await s.query('DELETE FROM email_accounts WHERE id=:a', { replacements: { a: a.id } });
      }
      // 남기는 A 도 계약대로 — 꺼진 메일함이면 자동 회신도 꺼짐(사유 account_off). 시험 틀은 수신을 직접 넣느라 꺼진 메일함에 켜 두었다
      await s.query("UPDATE email_accounts SET auto_ack_enabled=0, auto_ack_off_reason='account_off', auto_ack_off_at=NOW() WHERE id=:a AND is_active=0 AND auto_ack_enabled=1", { replacements: { a: A.id } });
      lines.push(`ℹ 남김: 메일함 #${A.id} (${A.email})`);
    }
  }
  console.log(lines.join('\n'));
  console.log(`\n${MUT ? `[mutate=${MUT}] ` : ''}${fail ? `❌ FAIL ${fail}` : '✅ PASS'} — ${lines.filter((l) => l.startsWith('✅')).length}/${lines.filter((l) => /^[✅❌]/.test(l)).length}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// 저장된 메시지로 facts 를 다시 만든다(N14 — 같은 받은 메일로 진입점 두 번)
async function factsAgain(A, m) {
  const acc = await M.EmailAccount.findByPk(A.id);
  const parsed = await simpleParser(`From: <${m.from_email}>\r\nTo: ${acc.email}\r\nSubject: ${m.subject}\r\nMessage-ID: ${m.message_id}\r\nReturn-Path: <${m.from_email}>\r\n\r\nx`);
  const th = await M.EmailThread.findByPk(m.thread_id);
  return AA.factsFromIngest({ account: acc, ctx: await ctxOf(acc), role: 'inbox', isBackfill: false, ownCopy: false, spammy: false, isNew: true,
    message: { id: m.id }, thread: th, triageFields: { triage: th.triage, status: th.status }, impersonation: null,
    parsed, fromEmail: m.from_email, toEmails: [{ email: acc.email }], ccEmails: [], internalDate: new Date() });
}

async function httpChecks(C) {
  const { generateAccessToken } = require('../../services/authTokens');
  const tok = async (email) => { const [r] = await s.query('SELECT * FROM users WHERE email=:e', { replacements: { e: email } }); return r[0] ? generateAccessToken(r[0]) : null; };
  const put = async (t, id, body) => { const r = await fetch(`http://localhost:3003/api/businesses/${BIZ}/email-accounts/${id}`, { method: 'PUT', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const owner = await tok('owner@test.planq.kr'); const member = await tok('member1@test.planq.kr');
  if (!owner || !member) { lines.push('⬜ N21 미측정 — 시험 계정 없음'); return; }
  await s.query('UPDATE email_accounts SET is_active=1, auto_ack_body_ko=NULL, auto_ack_enabled=0 WHERE id=:a', { replacements: { a: C.id } });
  try {
    const m1 = await put(member, C.id, { auto_ack_enabled: true, auto_ack_body_ko: '안녕하세요' });
    judge('N21 멤버가 공용 메일함 켜기 → 403', m1.s === 403, `${m1.s}`);
    const o0 = await put(owner, C.id, { auto_ack_enabled: true });
    judge('켜기 — 한국어 문구 없음 → 400', o0.s === 400 && o0.j && o0.j.message === 'auto_ack_body_required', `${o0.s} ${o0.j && o0.j.message}`);
    const big = await put(owner, C.id, { auto_ack_body_ko: 'x'.repeat(2001) });
    judge('문구 2001자 → 400', big.s === 400, `${big.s}`);
    const o1 = await put(owner, C.id, { auto_ack_enabled: true, auto_ack_body_ko: '<b>[확인용]</b> 잘 받았습니다' });
    const a1 = o1.j && o1.j.data && o1.j.data.auto_ack;
    judge('대표 켜기 → 200 · 태그 제거 · 켠 사람 기록', o1.s === 200 && a1 && a1.enabled === true && a1.body_ko === '[확인용] 잘 받았습니다' && a1.enabled_by, `${o1.s} ${JSON.stringify(a1 && { e: a1.enabled, b: a1.body_ko, by: a1.enabled_by })}`);
    const list = await fetch(`http://localhost:3003/api/businesses/${BIZ}/email-accounts`, { headers: { Authorization: 'Bearer ' + member, 'X-Workspace-Id': String(BIZ) } }).then((r) => r.json());
    const mv = (list.data || []).find((x) => x.id === C.id);
    judge('멤버 응답엔 켜짐만(문구 없음)', mv && mv.auto_ack && mv.auto_ack.enabled === true && mv.auto_ack.body_ko === undefined, JSON.stringify(mv && mv.auto_ack));
    const o2 = await put(owner, C.id, { auto_ack_enabled: false });
    judge('대표 끄기 → 200 · 꺼짐', o2.s === 200 && o2.j.data.auto_ack.enabled === false, `${o2.s}`);
    const [[au]] = await s.query("SELECT new_value FROM audit_logs WHERE business_id=:b AND action='email_account.update' AND target_id=:a ORDER BY id DESC LIMIT 1", { replacements: { b: BIZ, a: C.id } });
    const nv = typeof au.new_value === 'string' ? au.new_value : JSON.stringify(au.new_value);
    judge('감사에 문구 본문 없음(길이만)', !nv.includes('잘 받았습니다') && nv.includes('auto_ack_enabled'), nv.slice(0, 160));

    // ── 메일함을 끄면 자동 접수 확인도 꺼진다(사유 account_off) · 다시 켜도 저절로 안 켜진다 (2026-12-11 Fable DEFECT)
    const del = async (t, id) => { const r = await fetch(`http://localhost:3003/api/businesses/${BIZ}/email-accounts/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + t, 'X-Workspace-Id': String(BIZ) } }); return { s: r.status }; };
    const row = async () => (await s.query('SELECT is_active, auto_ack_enabled, auto_ack_off_reason FROM email_accounts WHERE id=:a', { replacements: { a: C.id }, type: s.QueryTypes.SELECT }))[0];
    const offAudits = async () => Number((await s.query("SELECT COUNT(*) n FROM audit_logs WHERE business_id=:b AND action='email_account.auto_ack_auto_off' AND target_id=:a AND new_value LIKE '%account_off%'", { replacements: { b: BIZ, a: C.id }, type: s.QueryTypes.SELECT }))[0].n);
    for (const via of ['PUT', 'DELETE']) {
      const on = await put(owner, C.id, { auto_ack_enabled: true });
      const a0 = await offAudits();
      const off = via === 'PUT' ? await put(owner, C.id, { is_active: false }) : await del(owner, C.id);
      const r1 = await row();
      const aa = off.j && off.j.data && off.j.data.auto_ack;
      judge(`${via} 메일함 끄기 → 자동 접수 확인도 꺼짐 · 사유 account_off`,
        on.s === 200 && off.s === 200 && !Number(r1.is_active) && !Number(r1.auto_ack_enabled) && r1.auto_ack_off_reason === 'account_off'
          && (via === 'DELETE' || (aa && aa.enabled === false && aa.off_reason === 'account_off')),
        `켬 ${on.s} · 끔 ${off.s} · 행 ${JSON.stringify(r1)}`);
      judge(`${via} 감사 1건(auto_ack_auto_off · account_off)`, (await offAudits()) === a0 + 1, `${a0} → ${await offAudits()}`);
      const back = await put(owner, C.id, { is_active: true });
      const r2 = await row();
      judge(`${via} 뒤 메일함 다시 켬 → 자동 회신은 꺼진 채(사유 유지)`,
        back.s === 200 && Number(r2.is_active) === 1 && !Number(r2.auto_ack_enabled) && r2.auto_ack_off_reason === 'account_off'
          && back.j.data.auto_ack.enabled === false,
        `${back.s} ${JSON.stringify(r2)}`);
    }
    // 이미 꺼진 자동 회신은 메일함을 꺼도 사유를 만들지 않는다(음성 대조)
    await put(owner, C.id, { auto_ack_enabled: false });
    await put(owner, C.id, { is_active: false });
    const r3 = await row();
    judge('자동 회신 꺼진 메일함 끄기 → 사유 없음(음성 대조)', !Number(r3.auto_ack_enabled) && r3.auto_ack_off_reason === null, JSON.stringify(r3));
  } finally {
    await s.query('UPDATE email_accounts SET is_active=0 WHERE id=:a', { replacements: { a: C.id } });
  }
}
