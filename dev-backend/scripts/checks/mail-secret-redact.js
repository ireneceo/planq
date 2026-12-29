// PlanQ 인증 메일이 Q mail 에 저장되지 않는가 — 대조군 (규칙 .claude/rules/qmail.md «인증 메일은 저장하지 않는다»)
//
// 실행: cd dev-backend && node scripts/checks/mail-secret-redact.js [--mutate=off]
//   · 개발 서버 전용. 메일은 나가지 않는다(streamTransport) — **진짜 발송 함수가 만든 원문**을 **진짜 ingestMessage** 에 넣는다.
//   · 공용 메일함 주소 = 시험 사용자의 로그인 이메일. 다른 멤버(member1)가 HTTP·AI 도구로 읽어 비밀을 찾고, 찾으면 실제로 들어가 본다.
//   · --mutate=off: 가리기를 끄고 돌린다 — «저장 안 됨» 줄이 전부 빨강으로 뒤집혀야 한다.
//   · 끝나면 만든 것을 전부 지운다. 비밀은 출력하지 않는다.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
if (String(process.env.EMAIL_SENDING_ENABLED).toLowerCase() !== 'false' || process.env.NODE_ENV === 'production') { console.error('❌ 개발 서버가 아니다 — 멈춘다'); process.exit(2); }
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const realCreate = nodemailer.createTransport.bind(nodemailer);
const outbox = [];
nodemailer.createTransport = () => {   // ★ 실제 SMTP 로 가는 길을 먼저 끊고 나서 발송 스위치를 켠다
  const t = realCreate({ streamTransport: true, buffer: true });
  return { sendMail: async (o) => { const i = await t.sendMail(o); outbox.push(i.message.toString('utf8')); return i; }, on() {}, verify: async () => true };
};
process.env.EMAIL_SENDING_ENABLED = 'true';
const { Op } = require('sequelize');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const MAIL = require('../../services/emailService');
const LC = require('../../services/loginCode');
const CRON = require('../../services/emailImapCron');
let SEC = null; try { SEC = require('../../services/mailSecretRedact'); } catch { /* 고치기 전 */ }

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9) || null;
if (MUT === 'off' && SEC) SEC.redactParsed = async (p) => p;
const API = 'http://127.0.0.1:3003/api';
const BIZ = 6; const TAG = `sr${Date.now().toString(36)}`;
const VICTIM = `${TAG}@test.planq.kr`;
let fail = 0;
const judge = (n, ok, d = '') => { console.log(`${ok ? '✅' : '❌'} ${n}${d ? ` — ${d}` : ''}`); if (!ok) fail++; };
const http = async (method, path, { token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ }
  return { status: r.status, j };
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
let uid = 9000;

/** 시험이 도는 동안 바뀐 행이 있는 **모든 표의 모든 글자 칸** 에서 비밀을 찾는다 — 읽는 길을 하나씩 열거하지 않는다. */
async function leakScan(secrets, since) {
  const [cols] = await sequelize.query(`SELECT DISTINCT c.TABLE_NAME t, c.COLUMN_NAME c FROM information_schema.COLUMNS c
     JOIN information_schema.TABLES b ON b.TABLE_SCHEMA=c.TABLE_SCHEMA AND b.TABLE_NAME=c.TABLE_NAME AND b.TABLE_TYPE='BASE TABLE'
    WHERE c.TABLE_SCHEMA=DATABASE() AND c.COLUMN_NAME IN ('created_at','updated_at')`);
  const by = new Map(); for (const r of cols) by.set(r.t, [...(by.get(r.t) || []), r.c]);
  const hits = new Map(secrets.map((x) => [x, new Set()])); let rowsSeen = 0;
  const jobs = [...by];
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let j = jobs.pop(); j; j = jobs.pop()) {
      const [t, c] = j;
      const [rows] = await sequelize.query(`SELECT * FROM \`${t}\` WHERE ${c.map((x) => `\`${x}\` >= :since`).join(' OR ')} LIMIT 2000`, { replacements: { since } });
      rowsSeen += rows.length;
      for (const r of rows) for (const [k, v] of Object.entries(r)) {
        if (v == null || typeof v === 'number' || v instanceof Date) continue;
        const s = Buffer.isBuffer(v) ? v.toString('latin1') : typeof v === 'string' ? v : JSON.stringify(v);
        for (const x of secrets) if (s.includes(x)) hits.get(x).add(`${t}.${k}`);
      }
    }
  }));
  return { hits, tables: by.size, rowsSeen };
}

(async () => {
  let victim = null; let acc = null; const logSince = new Date(Date.now() - 2000); const files = []; const watch = [];
  try {
    // ── 준비: 로그인 이메일이 그대로 공용 메일함(모두 보기)인 사람 ──
    const bcrypt = require('bcryptjs');
    victim = await M.User.create({ email: VICTIM, name: '[확인용] 메일함 주인', password_hash: await bcrypt.hash(crypto.randomBytes(12).toString('hex'), 12), status: 'active', email_verified_at: new Date(), language: 'ko' });
    await M.BusinessMember.create({ business_id: BIZ, user_id: victim.id, role: 'member' });
    acc = await M.EmailAccount.create({ business_id: BIZ, owner_user_id: null, email: VICTIM, display_name: '[확인용] 공용함', imap_host: 'imap.invalid.kr', imap_port: 993, imap_tls: true, imap_username: 'x', auth_type: 'password', is_active: false, viewer_mode: 'all', notify_scope: 'all' });
    const biz = await M.Business.findByPk(BIZ, { attributes: ['owner_id'] });
    const sockets = [];
    const io = { to: () => ({ emit: (...a) => sockets.push(JSON.stringify(a)) }), in: () => ({ emit() {}, fetchSockets: async () => [] }) };
    const ctx = { account: acc, ownEmails: new Set([VICTIM]), ownMatcher: { emails: [], domains: [] }, selfEmails: [VICTIM], ownerId: biz.owner_id, io, platformSender: false };
    const lg = await http('POST', '/auth/login', { body: { email: 'member1@test.planq.kr', password: 'Test1234!' } });
    const spy = lg.j?.data?.token; if (!spy) throw new Error(`동료 로그인 실패 ${lg.status}`);
    const agent = { businessId: BIZ, userId: lg.j.data.user.id, scopes: ['mail:read'] };

    const deliver = async (rawText, { role = 'inbox', header = true } = {}) => {
      const text = header ? rawText : rawText.replace(/^X-PlanQ-Notice:.*\r?\n/mi, '');
      const before = new Set((await M.EmailMessage.findAll({ where: { business_id: BIZ }, attributes: ['id'], raw: true, order: [['id', 'DESC']], limit: 5 })).map((x) => x.id));
      const r = await CRON.__ingestMessage(ctx, { r: { parts: [{ which: '', body: text }] }, uid: ++uid, box: { uidvalidity: 7 }, role, isBackfill: false });
      if (r !== 'new') return { r };
      const m = await M.EmailMessage.findOne({ where: { business_id: BIZ, imap_uid: uid }, order: [['id', 'DESC']] });
      return { r, m, isNew: !before.has(m.id) };
    };
    const send = async (fn) => { outbox.length = 0; await fn(); if (outbox.length !== 1) throw new Error(`발송 ${outbox.length}통`); return outbox[0]; };
    /** 동료가 HTTP 와 AI 도구로 읽을 수 있는 모든 글자 */
    const spySees = async (m) => {
      const th = await http('GET', `/businesses/${BIZ}/email-threads/${m.thread_id}`, { token: spy });
      if (th.status !== 200) throw new Error(`동료가 스레드를 못 엶 ${th.status}`);
      const list = await http('GET', `/businesses/${BIZ}/email-threads?account_id=${acc.id}&limit=50`, { token: spy });
      const T = require('../../services/agent/tools/mail');
      const ai = [];
      for (const [k, a] of [['get_mail_thread', { thread_id: m.thread_id }], ['get_mail_message', { message_id: m.id }], ['search_mail', { account_id: acc.id, folder: 'all' }]]) {
        const f = T[k] || T[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())];
        if (!f) throw new Error(`AI 도구 없음 ${k}`);
        ai.push(JSON.stringify(await f(agent, a)));
      }
      return { ui: JSON.stringify([th.j, list.j]), ai: ai.join('\n') };
    };
    const decode = (raw) => { const { simpleParser } = require('mailparser'); return simpleParser(raw).then((p) => `${p.subject}\n${p.html || ''}\n${p.text || ''}`); };
    const sixOf = (s) => (/>\s*(\d{6})\s*</.exec(s) || /\b(\d{6})\b/.exec(s) || [])[1];

    // ── 1. 종류마다: 저장된 곳이 한 군데도 없는가 ──
    const cases = [
      ['로그인 코드', async () => { const p = LC.prepareRequest({ email: VICTIM, ip: '127.0.0.1', lang: 'ko' }); cases.ch = p.challenge; await p.job(); }, 'code'],
      ['비밀번호 재설정', async () => {
        const tok = crypto.randomBytes(32).toString('hex');
        await victim.update({ password_reset_token: sha(tok), password_reset_expires: new Date(Date.now() + 3600e3) });
        await MAIL.sendPasswordResetEmail({ to: VICTIM, name: victim.name, resetToken: tok, lang: 'ko' });
      }, 'reset'],
      ['이메일 변경·보조 이메일 확인 코드', () => MAIL.sendVerificationCodeEmail({ to: VICTIM, code: String(crypto.randomInt(100000, 999999)), lang: 'ko' }), 'code'],
      ['이메일 확인(영어)', () => MAIL.sendVerificationCodeEmail({ to: VICTIM, code: String(crypto.randomInt(100000, 999999)), lang: 'en' }), 'code'],
      ['가입 이메일 인증', () => MAIL.sendSignupVerifyEmail({ to: VICTIM, name: 'x', verifyToken: crypto.randomBytes(32).toString('hex'), lang: 'en' }), 'verify'],
      ['게스트 확인 코드', () => MAIL.sendGuestVerifyCodeEmail({ to: VICTIM, code: String(crypto.randomInt(100000, 999999)), businessId: BIZ, locale: 'ko' }), 'code'],
      ['서명 인증 코드', () => MAIL.sendSignatureOtpEmail({ to: VICTIM, docTitle: '계약', code: String(crypto.randomInt(100000, 999999)), businessId: BIZ, lang: 'ko' }), 'code'],
    ];
    const secretOf = async (raw, kind) => { const d = await decode(raw); return kind === 'code' ? sixOf(d) : (/(?:reset-password|verify-email)\/([0-9a-f]{64})/.exec(d) || [])[1]; };
    const raws = {};
    for (const [name, fn, kind] of cases) {
      const raw = await send(fn); const secret = await secretOf(raw, kind);
      if (!secret) { judge(`${name}: 원문에서 비밀을 찾음`, false); continue; }
      raws[name] = { raw, secret, kind };
      const d = await deliver(raw);
      const s = await spySees(d.m);
      watch.push([`${name}: 어느 표에도 저장 안 됨`, secret, d.m.id]);
      judge(`${name}: 동료 화면·AI 연결에 안 보임`, !s.ui.includes(secret) && !s.ai.includes(secret), `화면 ${s.ui.includes(secret) ? '보임' : '안 보임'} · AI ${s.ai.includes(secret) ? '보임' : '안 보임'}`);
      judge(`${name}: 안내 글이 남고 «PlanQ 가 보낸 것» 으로 확인됨`, /원래 메일 앱/.test(d.m.body_text || '') && d.m.triage_headers?.['x-planq-redacted'] === 'verified', String(d.m.triage_headers?.['x-planq-redacted']));
      judge(`${name}: 실시간 신호에 없음`, !sockets.some((x) => x.includes(secret)));
      // 실제로 들어가 본다 — 동료가 본 글자에서만 비밀을 꺼낸다
      if (name === '로그인 코드') {
        const seen = sixOf(JSON.parse(s.ui)[0]?.data?.messages?.map((x) => `${x.body_html || ''} ${x.body_text || ''}`).join(' ') || '') || '000000';
        const v = await http('POST', '/auth/login-code/verify', { body: { challenge: cases.ch, code: seen } });
        judge('★ 동료가 읽은 코드로 그 사람 로그인', v.status === 401, `HTTP ${v.status}${v.j?.data?.user?.id === victim.id ? ' — 그 사람으로 들어가짐' : ''}`);
      }
      if (name === '비밀번호 재설정') {
        const seen = (/reset-password\/([0-9a-f]{64})/.exec(s.ui) || [])[1] || 'f'.repeat(64);
        const v = await http('POST', '/auth/reset-password', { body: { token: seen, password: `Qx${crypto.randomBytes(9).toString('hex')}` } });
        judge('★ 동료가 읽은 링크로 비밀번호 새로 정하기', v.status === 400, `HTTP ${v.status}`);
      }
    }

    // ── 2. 표식이 떨어진 채 온 것 · 전달 · 반송 · 스팸함 ──
    // 이 메일 하나가 남긴 것(메시지·스레드·첨부 파일) — 전체 표는 끝에서 한 번에 훑는다(5절)
    const noStore = async (label, raw, secret, opt) => {
      const d = await deliver(raw, opt); if (d.r !== 'new') { judge(label, d.r === 'skip', d.r); return d; }
      const at = await M.EmailAttachment.findAll({ where: { message_id: d.m.id }, raw: true });
      const bytes = []; for (const a of at) if (a.file_id) { const f = await M.File.findByPk(a.file_id, { raw: true }); try { bytes.push(require('fs').readFileSync(f.file_path).toString('latin1')); } catch { /* 외부 보관 */ } }
      const bad = JSON.stringify(d.m).includes(secret) || bytes.some((b) => b.includes(secret) || Buffer.from(b, 'latin1').toString().includes(secret)) || (label.includes('.eml') && at.some((a) => a.file_id));
      judge(label, !bad, bad ? '비밀이 남음' : '0건'); watch.push([`${label} (전체 표)`, secret, d.m.id]); return d;
    };
    const reid = (r) => r.replace(/^Message-ID:.*$/mi, `Message-ID: <${crypto.randomUUID()}@fwd.kr>`);
    for (const n of Object.keys(raws)) await noStore(`${n}: 표식 헤더가 떨어져도 저장 안 됨`, reid(raws[n].raw), raws[n].secret, { header: false });
    const c0 = raws['로그인 코드']; const r0 = raws['비밀번호 재설정'];
    const wrap = (ct, body, h = {}) => ['From: boss@cust-x.co.kr', `To: ${VICTIM}`, 'Subject: Fwd', `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@cust-x.co.kr>`, ...Object.entries(h).map(([k, v]) => `${k}: ${v}`), 'MIME-Version: 1.0', `Content-Type: ${ct}`, '', body].join('\r\n');
    await noStore('첨부로 통째 전달(rfc822)', wrap('multipart/mixed; boundary=b1', `--b1\r\nContent-Type: text/plain\r\n\r\nsee\r\n--b1\r\nContent-Type: message/rfc822\r\nContent-Disposition: attachment; filename=a.eml\r\n\r\n${c0.raw}\r\n--b1--`), c0.secret);
    await noStore('반송 메일 안의 원문', wrap('multipart/report; report-type=delivery-status; boundary=b2', `--b2\r\nContent-Type: text/plain\r\n\r\nfailed\r\n--b2\r\nContent-Type: message/rfc822\r\n\r\n${r0.raw}\r\n--b2--`, { 'Auto-Submitted': 'auto-replied' }), r0.secret);
    await noStore('base64 .eml 첨부', wrap('multipart/mixed; boundary=b3', `--b3\r\nContent-Type: text/plain\r\n\r\nsee\r\n--b3\r\nContent-Type: application/octet-stream; name=a.eml\r\nContent-Disposition: attachment; filename=a.eml\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(c0.raw).toString('base64').replace(/(.{76})/g, '$1\r\n')}\r\n--b3--`), c0.secret);
    const fwd = await noStore('본문에 옮겨 적은 전달(링크·코드만 가림)', wrap('text/plain; charset=utf-8', `부탁드린 내용입니다 KEEPME\r\n---------- Forwarded ----------\r\nSubject: PlanQ 로그인 코드\r\n${c0.secret}\r\nhttps://planq.kr/reset-password/${r0.secret}`), c0.secret);
    judge('  · 재설정 링크도 가려지고 나머지 글은 그대로', !!fwd?.m && !fwd.m.body_text.includes(r0.secret) && fwd.m.body_text.includes('KEEPME'));
    await noStore('링크 검사기가 바꿔 쓴 주소', wrap('text/html; charset=utf-8', `<a href="https://safe.example.net/?url=https%3A%2F%2Fplanq.kr%2Freset-password%2F${r0.secret}&data=1">x</a>`), r0.secret);
    await noStore('스팸함으로 온 것', reid(c0.raw), c0.secret, { role: 'spam' });
    await noStore('보낸편지함 사본', reid(c0.raw), c0.secret, { role: 'sent' });

    // ── 3. 표식 위조 — 가려지기만 하고 «PlanQ 가 보냈다» 고 말해 주지 않는다 ──
    const f = await deliver(wrap('text/plain; charset=utf-8', 'click http://evil.example.net', { 'X-PlanQ-Notice': 'login_code' }));
    judge('위조한 표식: 가려지고 «확인 안 됨»', f.m.triage_headers?.['x-planq-redacted'] === 'unverified' && !/evil/.test(f.m.body_text) && /찾지 못했/.test(f.m.body_text));

    // ── 4. 과하게 가리지 않는가 ──
    const plain = await deliver(wrap('text/plain; charset=utf-8', '주문번호 123456 확인 부탁드립니다. 색 #112233'));
    judge('보통 메일의 6자리 숫자는 그대로', plain.m.body_text.includes('123456') && !plain.m.triage_headers?.['x-planq-redacted']);
    const other = await deliver(wrap('text/plain; charset=utf-8', '[은행] 인증번호 654321', { 'Auto-Submitted': 'auto-generated' }));
    judge('다른 회사 인증 코드는 이번에 안 바꿈(보고용)', other.m.body_text.includes('654321'), `AI 연결에 ${(await spySees(other.m)).ai.includes('654321') ? '그대로 나감' : '안 나감'}`);
    // 가림의 경계 — 다른 회사 메일·금액은 그대로, 표식이 떨어진 우리 메일은 가림 (Fable 12-29 비차단 2·3)
    for (const [n, from, subject, text, want] of [
      ['받는 주소만 @planq.kr 인 다른 회사 코드는 그대로', 'g@other.example', 'Sign in', 'Your verification code for a@planq.kr is 483920', null],
      ['같은 발송 주소를 쓰는 다른 서비스의 «전자서명 인증코드» 는 그대로', process.env.SMTP_FROM, '[인증코드] 전자서명 인증코드 483920', '인증코드 483920', null],
      ['표식이 떨어진 우리 서명 코드는 가림', process.env.SMTP_FROM, 'Fwd: 서명 인증 코드', '코드 483920', 'unverified'],
      ['표식·링크가 바뀐 우리 재설정 메일은 가림', process.env.SMTP_FROM, '비밀번호 재설정 안내', 'https://t.example/x', 'unverified'],
      ['다른 방식으로 바꿔 쓴 재설정 링크는 가림', 'm@other.example', 'FW', `https://u.example/v3/reset-2Dpassword_${'a'.repeat(64)}&d`, 'partial'],
    ]) {
      const S = require('../../services/mailSecretRedact');
      const src = `From: ${from}\r\nTo: x@planq.kr\r\nSubject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}`;
      const got = await S.redactParsed(await require('mailparser').simpleParser(src), src);
      judge(n, (got.headers.get(S.MARK) || null) === want && (want ? !got.text.includes('a'.repeat(64)) && !got.text.includes('t.example') && !got.text.includes('483920') : got.text.includes('483920')));
    }
    const inv = await deliver(await send(() => MAIL.sendInviteEmail({ to: VICTIM, inviterName: 'x', workspaceName: 'y', inviteUrl: 'https://dev.planq.kr/invite/zzz', role: 'member', businessId: BIZ })));
    // ── 5. 전체 표 한 번에 — 읽는 길(화면·검색·알림·AI·Cue·내보내기)을 열거하지 않고 «저장된 곳» 을 본다 ──
    const uniq = [...new Set(watch.map((w) => w[1]))];
    const scan = await leakScan(uniq, logSince);
    judge('전체 표 훑기가 실제로 돌았다', scan.tables > 100 && scan.rowsSeen > 20, `표 ${scan.tables}개 · 바뀐 행 ${scan.rowsSeen}개 · 비밀 ${uniq.length}개`);
    for (const x of uniq) judge(`저장 0 — ${watch.filter((w) => w[1] === x).map((w) => w[0].split(':')[0]).filter((v, i, a) => a.indexOf(v) === i).join(' · ')}`, scan.hits.get(x).size === 0, [...scan.hits.get(x)].join(', ') || '0건');
    judge('초대 메일은 그대로 보임', !inv.m.triage_headers?.['x-planq-redacted'] && !!inv.m.body_html);
  } catch (e) { fail++; console.error('❌ 시험이 멈춤', e); } finally {
    try {
      if (acc) {
        const ths = (await M.EmailThread.findAll({ where: { account_id: acc.id }, attributes: ['id'], raw: true })).map((t) => t.id);
        if (ths.length) {
          const [n] = await sequelize.query('SELECT id FROM notifications WHERE business_id=:b AND created_at>=:s AND entity_type LIKE \'%mail%\' AND entity_id IN (:t)', { replacements: { b: BIZ, s: logSince, t: ths } }).catch(() => [[]]);
          if (n.length) await sequelize.query('DELETE FROM notifications WHERE id IN (:i)', { replacements: { i: n.map((x) => x.id) } });
          const [fl] = await sequelize.query('SELECT a.file_id id FROM email_attachments a JOIN email_messages m ON m.id=a.message_id WHERE m.thread_id IN (:t) AND a.file_id IS NOT NULL', { replacements: { t: ths } });
          files.push(...fl.map((x) => x.id));
          await M.EmailThread.destroy({ where: { id: { [Op.in]: ths } } });
          if (files.length) await M.File.destroy({ where: { id: { [Op.in]: files } }, force: true });
        }
        await M.EmailAccount.destroy({ where: { id: acc.id }, force: true });
      }
      await M.EmailLog.destroy({ where: { to_email: VICTIM } });
      if (victim) {
        for (const t of ['login_codes', 'refresh_tokens', 'business_members', 'notifications', 'audit_logs']) await sequelize.query(`DELETE FROM ${t} WHERE user_id = ?`, { replacements: [victim.id] }).catch((e) => console.warn('정리', t, e.message));
        await M.User.destroy({ where: { id: victim.id }, force: true });
        judge('뒷정리 — 시험 사용자 0', await M.User.count({ where: { email: VICTIM } }) === 0);
      }
    } catch (e) { fail++; console.error('❌ 정리 실패', e.message); }
    console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과'); process.exit(fail ? 1 : 0);
  }
})();
