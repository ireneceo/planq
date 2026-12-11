// 받은 메일 «접수 확인» 자동 회신 — 판정·자리 잡기·발송·기록 **한 곳** (2026-12-11)
//
// Irene: «나는 자동메시지 말한거야. 메일 잘 왔다고 답 하겠다» → «권고대로 진행»
// 설계 docs/MAIL_AUTOACK_DESIGN.md (Fable design) · 앞선 판정 docs/MAIL_AUTOREPLY_REVIEW.md (A)
//
// ★ 자동 회신은 email_messages 에 행을 만들지 않는다(D1). 이 파일은 email_threads·email_messages 를
//   **한 칸도 쓰지 않는다** — reply_needed·status·last_message_*·message_count 그대로, sendReply·onReplySent 안 부름.
//   기록은 mail_auto_acks(장부) 한 표.
// ★ 판정(decide)은 분류 결과(tr)를 믿지 않고 원 헤더·주소를 다시 본다(D4) — 워크스페이스가 끈 분류 기준·
//   발신자 규칙이 «사람» 으로 올려도 고리 방지는 안 풀린다.
// ★ 판정 조건(아래 decide 표·LIMITS)을 바꾸는 것은 Fable design/decision 이다(.claude/rules/qmail.md).
// ★ 닫힌 쪽으로 실패한다 — 술어가 던지면 안 보낸다. onInbound 는 절대 던지지 않는다(수신을 막지 않는다).
const { hget } = require('./emailHeaders');

const LIMITS = Object.freeze({
  freshMin: 30,          // 메일 서버 도착 뒤 30분 안의 새 메일만
  futureMin: 5,          // 도착 시각이 지금보다 5분 넘게 미래면 안 보냄(시계 이상)
  perSenderHours: 24,    // 같은 상대 × 같은 메일함 24시간 1통
  capHour: 20,           // 메일함당 1시간 20통 — 넘으면 자동 꺼짐
  capDay: 100,           // 메일함당 하루 100통 — 넘으면 자동 꺼짐
  failStreak: 3,         // 연속 3번 발송 실패 — 자동 꺼짐
  bodyMax: 2000,         // 문구 글자 수 상한
});
// 8번 문 — «답변 필요»(open) 만 보낸다. 2026-12-11 Fable 완료 검증 결정: 개발 30일 마른 실행에서
//   «확인 권장»(uncertain) 14통 중 12통이 서비스 공지·홍보(홈택스 세금계산서·인증번호·항공 공지 등)였다 —
//   세금계산서 알림에 회사 이름으로 «잘 받았습니다» 가 나가는 쪽이 더 나쁘다. 대가: 요청·물음 없는 사람 첫 메일은 못 받는다.
//   이 값을 넓히는 것은 판정 조건 변경 — Fable design/decision 으로(.claude/rules/qmail.md ⑫).
const SEND_STATUSES = Object.freeze(['open']);
// 빈도·상한에 세는 상태 — failed 는 상대가 못 받았으므로 세지 않는다.
const COUNTED = Object.freeze(['claimed', 'sent', 'suppressed']);

const DEFAULT_BODY = Object.freeze({
  ko: '안녕하세요.\n보내 주신 메일 잘 받았습니다. 내용을 확인한 뒤 답변드리겠습니다.\n감사합니다.',
  en: 'Hello,\nThank you for your email. We have received it and will get back to you after reviewing it.\nThank you.',
});
const TAIL = Object.freeze({
  ko: '※ 이 메일은 접수를 알리는 자동 회신입니다.',
  en: 'This is an automated acknowledgement of receipt.',
});
// account_off = 메일함을 끄면서 같이 꺼짐(사람 행위 · 알림 없음). 메일함을 다시 켜도 저절로 켜지지 않는다 — 다시 켤 때 확인창.
const OFF_REASONS = Object.freeze(['cap_hour', 'cap_day', 'send_fail', 'account_off']);

// 판정에서 직접 보는 헤더(설계 §2.1 facts.headers)
const HEADER_KEYS = [
  'auto-submitted', 'precedence', 'list-id', 'list-unsubscribe', 'list-post',
  'x-autoreply', 'x-autorespond', 'x-auto-response-suppress', 'x-loop',
  'x-planq-auto-ack', 'x-planq-notice',
  'feedback-id', 'x-mailgun-sid', 'x-sg-eid', 'x-campaign', 'x-csa-complaints',
];

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const lc = (s) => String(s || '').toLowerCase().trim();
const domainOf = (e) => { const s = lc(e); const i = s.lastIndexOf('@'); return i > 0 ? s.slice(i + 1) : ''; };
const sameOrSubDomain = (a, b) => !!a && !!b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

/** 문구 정리 — 글자만(태그·제어문자 제거, 앞뒤 공백 정리). 저장 검사(PUT)와 발송이 같은 함수를 쓴다. */
function cleanBody(raw) {
  return String(raw == null ? '' : raw)
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

/** mailparser 의 Return-Path — 'absent'(헤더 없음) · ''(`<>`) · 주소(소문자). */
function returnPathOf(headers) {
  if (!headers) return 'absent';
  let raw;
  try { raw = typeof headers.get === 'function' ? headers.get('return-path') : headers['return-path']; } catch { raw = undefined; }
  if (raw == null) return 'absent';
  if (typeof raw === 'object') {
    const v = raw.value && raw.value[0];
    if (v && typeof v.address === 'string') return lc(v.address);
    raw = raw.text || '';
  }
  const s = String(raw).trim().replace(/^<|>$/g, '').trim();
  return lc(s);
}

/** ingestMessage 의 지역 값 → 평문 facts (순수 · DB 없음). ourAddresses 는 onInbound 가 채운다. */
function factsFromIngest({
  account, ctx, role, isBackfill, ownCopy, spammy, isNew, message, thread, triageFields, impersonation,
  parsed, fromEmail, toEmails, ccEmails, internalDate,
}) {
  const headers = {};
  for (const k of HEADER_KEYS) {
    const v = hget(parsed && parsed.headers, k);
    if (v != null && v !== '') headers[k] = String(v).slice(0, 500);
  }
  const rt = parsed && parsed.replyTo && parsed.replyTo.value && parsed.replyTo.value[0];
  const origId = parsed && parsed.messageId ? String(parsed.messageId) : null;
  const refs = parsed && parsed.references
    ? (Array.isArray(parsed.references) ? parsed.references : String(parsed.references).split(/\s+/)).filter(Boolean)
    : [];
  const imp = impersonation || null;
  const arrived = internalDate instanceof Date && !isNaN(internalDate) ? internalDate
    : (parsed && parsed.date instanceof Date && !isNaN(parsed.date) ? parsed.date : null);
  const self = ctx && ctx.selfEmails;
  return {
    accountId: account.id,
    businessId: account.business_id,
    ownerUserId: account.owner_user_id || null,
    autoAckEnabled: !!account.auto_ack_enabled,
    role,
    isBackfill: !!isBackfill,
    ownCopy: !!ownCopy,
    spammy: !!spammy,
    isNew: !!isNew,
    inboundMessageRowId: message && message.id,
    threadId: thread && thread.id,
    triage: (triageFields && triageFields.triage) || (thread && thread.triage) || null,
    status: (triageFields && triageFields.status) || (thread && thread.status) || null,
    impersonated: !!(imp && ((Array.isArray(imp.signals) && imp.signals.length > 0) || (imp.level && imp.level !== 'none'))),
    fromEmail: lc(fromEmail),
    replyToEmail: rt && rt.address ? lc(rt.address) : '',
    returnPath: returnPathOf(parsed && parsed.headers),
    toEmails: (toEmails || []).map((x) => lc(x && (x.email || x.address || x))).filter(Boolean),
    ccEmails: (ccEmails || []).map((x) => lc(x && (x.email || x.address || x))).filter(Boolean),
    selfEmails: (self ? Array.from(self) : [account.email]).map(lc).filter(Boolean),
    ownDomains: ((ctx && ctx.ownMatcher && ctx.ownMatcher.domains) || []).map(lc).filter(Boolean),
    ourAddresses: null,
    headers,
    subject: (parsed && parsed.subject) || '',
    bodyText: ((parsed && parsed.text) || '').slice(0, 4000),
    origMessageId: origId && !/^<?planq-imap-/i.test(origId) ? origId : null,
    origReferences: refs.slice(-20),
    arrivedAt: arrived ? arrived.toISOString() : null,
  };
}

/**
 * 순수 판정 — 하나라도 걸리면 그 코드로 끝(보내지 않음). 표 = 설계 §2.2.
 * @returns {{ok:false, code:string} | {ok:true, to:string}}
 */
function decide(facts, { now = new Date(), skip = null } = {}) {
  const on = (code) => !(skip && skip === code);   // 검사기 양성 대조(--mutate) 전용 — 운영 호출부는 넘기지 않는다
  try {
    const f = facts || {};
    const T = require('./emailTriage');
    const h = f.headers || {};
    if (on('global_off') && String(process.env.MAIL_AUTO_ACK_DISABLED || '') === '1') return { ok: false, code: 'global_off' };
    if (on('off') && !f.autoAckEnabled) return { ok: false, code: 'off' };
    if (on('not_inbox') && f.role !== 'inbox') return { ok: false, code: 'not_inbox' };
    if (on('backfill') && f.isBackfill) return { ok: false, code: 'backfill' };
    if (on('own_copy') && f.ownCopy) return { ok: false, code: 'own_copy' };
    if (on('spam') && f.spammy) return { ok: false, code: 'spam' };
    if (on('not_first') && !f.isNew) return { ok: false, code: 'not_first' };
    if (on('stale')) {
      const at = f.arrivedAt ? new Date(f.arrivedAt).getTime() : NaN;
      if (!Number.isFinite(at)) return { ok: false, code: 'stale' };
      const nowMs = now.getTime();
      if (nowMs - at > LIMITS.freshMin * 60000 || at - nowMs > LIMITS.futureMin * 60000) return { ok: false, code: 'stale' };
    }
    if (on('not_human') && (f.triage !== 'human' || !SEND_STATUSES.includes(f.status))) return { ok: false, code: 'not_human' };
    if (on('impersonation') && f.impersonated) return { ok: false, code: 'impersonation' };
    if (on('bounce') && T.isBounce(f.fromEmail, f.subject)) return { ok: false, code: 'bounce' };
    if (on('auto_headers')) {
      const autoSub = lc(h['auto-submitted']);
      if ((autoSub && autoSub !== 'no') || h['x-autoreply'] || h['x-autorespond'] || h['x-auto-response-suppress']
        || h['x-loop'] || h['x-planq-auto-ack'] || h['x-planq-notice'] || T.hasEspHeader(h)) {
        return { ok: false, code: 'auto_headers' };
      }
    }
    if (on('bulk_headers')) {
      const prec = lc(h.precedence);
      if (/\b(bulk|junk|list|auto_reply)\b/.test(prec) || h['list-id'] || h['list-unsubscribe'] || h['list-post']) {
        return { ok: false, code: 'bulk_headers' };
      }
    }
    if (on('auto_ack_in') && T.isAutoAck(h, f.subject, f.bodyText, { useBody: false })) return { ok: false, code: 'auto_ack_in' };
    if (on('no_sender') && !EMAIL_RE.test(f.fromEmail || '')) return { ok: false, code: 'no_sender' };
    if (on('sender_address') && T.isAutomatedSenderAddress(f.fromEmail)) return { ok: false, code: 'sender_address' };
    if (on('our_address')) {
      const ours = f.ourAddresses instanceof Set ? f.ourAddresses : new Set(f.ourAddresses || []);
      // 우리 주소 집합을 못 구했으면 판정 재료가 없다 → 안 보냄
      if (!f.ourAddresses) return { ok: false, code: 'our_address' };
      const d = domainOf(f.fromEmail);
      if (ours.has(f.fromEmail) || (f.selfEmails || []).includes(f.fromEmail) || (f.ownDomains || []).includes(d)) {
        return { ok: false, code: 'our_address' };
      }
    }
    if (on('not_direct')) {
      const self = new Set(f.selfEmails || []);
      const direct = [...(f.toEmails || []), ...(f.ccEmails || [])].some((e) => self.has(e));
      if (!direct) return { ok: false, code: 'not_direct' };
    }
    if (f.returnPath !== 'absent') {
      if (on('return_path_null') && f.returnPath === '') return { ok: false, code: 'return_path_null' };
      if (on('return_path_mismatch') && !sameOrSubDomain(domainOf(f.returnPath), domainOf(f.fromEmail))) {
        return { ok: false, code: 'return_path_mismatch' };
      }
    }
    if (on('reply_to_differs') && f.replyToEmail && f.replyToEmail !== f.fromEmail) return { ok: false, code: 'reply_to_differs' };
    return { ok: true, to: f.fromEmail };
  } catch (e) {
    return { ok: false, code: 'error' };
  }
}

/** 보낼 언어 — 받은 메일 기준(사람 답장과 같은 detectLang). */
function langFor(facts) {
  try {
    const { detectLang } = require('./emailBodyClean');
    return detectLang(facts.bodyText || '', 'ko', facts.subject || '') === 'en' ? 'en' : 'ko';
  } catch { return 'ko'; }
}

/** 나갈 글자(문구 + 빈 줄 + 꼬리). 순수. */
function bodyTextFor(account, lang) {
  const saved = cleanBody(lang === 'en' ? account.auto_ack_body_en : account.auto_ack_body_ko).slice(0, LIMITS.bodyMax);
  const body = saved || DEFAULT_BODY[lang];
  return `${body}\n\n${TAIL[lang]}`;
}

/** 나가는 편지 — 순수(설계 §5.2). ackId 는 X-PlanQ-Auto-Ack 헤더. */
function buildOutgoing(account, facts, decision, ackId, lang) {
  const { replySubjectOf } = require('./mailIdentity');
  const text = bodyTextFor(account, lang);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const refs = facts.origMessageId ? [...(facts.origReferences || []).filter((r) => r !== facts.origMessageId), facts.origMessageId] : [];
  return {
    to: [decision.to],
    subject: replySubjectOf(facts.subject || ''),
    html,
    text,
    inReplyTo: facts.origMessageId || undefined,
    references: refs.length ? refs : undefined,
    replyToAddresses: [...(facts.toEmails || []), ...(facts.ccEmails || [])],
    headers: {
      'Auto-Submitted': 'auto-replied',
      Precedence: 'auto_reply',
      'X-Auto-Response-Suppress': 'All',
      'X-PlanQ-Auto-Ack': String(ackId),
    },
  };
}

/**
 * 잠금 안에서 자리 잡기(설계 §2.3). 메일함 행 FOR UPDATE → 같은 상대 24시간 → 상한 → 장부 INSERT.
 * @returns {{ok:false, code, autoOff?}|{ok:true, ackId}}
 */
async function claim(facts, decision, { subject, bodyText, lang, now = new Date() } = {}) {
  const { sequelize } = require('../config/database');
  const t = await sequelize.transaction();
  let autoOff = null;
  try {
    const [acc] = await sequelize.query(
      'SELECT id, auto_ack_enabled FROM email_accounts WHERE id = :a AND business_id = :b FOR UPDATE',
      { replacements: { a: facts.accountId, b: facts.businessId }, type: sequelize.QueryTypes.SELECT, transaction: t });
    if (!acc || !Number(acc.auto_ack_enabled)) { await t.rollback(); return { ok: false, code: 'off_race' }; }
    const since24 = new Date(now.getTime() - LIMITS.perSenderHours * 3600000);
    const [same] = await sequelize.query(
      `SELECT COUNT(*) n FROM mail_auto_acks
        WHERE account_id = :a AND business_id = :b AND to_email = :to AND created_at > :since AND status IN (:st)`,
      { replacements: { a: facts.accountId, b: facts.businessId, to: decision.to, since: since24, st: COUNTED }, type: sequelize.QueryTypes.SELECT, transaction: t });
    if (Number(same.n) > 0) { await t.rollback(); return { ok: false, code: 'freq' }; }
    const since1h = new Date(now.getTime() - 3600000);
    const sinceDay = new Date(now.getTime() - 24 * 3600000);
    const [cnt] = await sequelize.query(
      `SELECT SUM(created_at > :h) hour_n, COUNT(*) day_n FROM mail_auto_acks
        WHERE account_id = :a AND business_id = :b AND created_at > :d AND status IN (:st)`,
      { replacements: { a: facts.accountId, b: facts.businessId, h: since1h, d: sinceDay, st: COUNTED }, type: sequelize.QueryTypes.SELECT, transaction: t });
    if (Number(cnt.hour_n || 0) >= LIMITS.capHour) autoOff = 'cap_hour';
    else if (Number(cnt.day_n || 0) >= LIMITS.capDay) autoOff = 'cap_day';
    if (autoOff) {
      await sequelize.query(
        'UPDATE email_accounts SET auto_ack_enabled = 0, auto_ack_off_reason = :r, auto_ack_off_at = :now WHERE id = :a AND business_id = :b',
        { replacements: { r: autoOff, now, a: facts.accountId, b: facts.businessId }, transaction: t });
      await t.commit();
      return { ok: false, code: autoOff, autoOff };
    }
    let ackId;
    try {
      const [insertId] = await sequelize.query(
        `INSERT INTO mail_auto_acks (business_id, account_id, thread_id, inbound_message_id, to_email, subject, body_text, lang, status, created_at)
         VALUES (:b, :a, :th, :m, :to, :subj, :body, :lang, 'claimed', :now)`,
        { replacements: {
          b: facts.businessId, a: facts.accountId, th: facts.threadId, m: facts.inboundMessageRowId,
          to: decision.to, subj: String(subject || '').slice(0, 500), body: bodyText, lang, now,
        }, type: sequelize.QueryTypes.INSERT, transaction: t });
      ackId = insertId;
    } catch (e) {
      if (e && (e.name === 'SequelizeUniqueConstraintError' || /Duplicate entry/i.test(e.message || ''))) {
        await t.rollback(); return { ok: false, code: 'dup_claim' };
      }
      throw e;
    }
    await t.commit();
    return { ok: true, ackId };
  } catch (e) {
    try { await t.rollback(); } catch { /* 이미 끝남 */ }
    throw e;
  }
}

/** 자동 꺼짐 알림(설계 §4) — 인앱 종 + 푸시(메일 알림은 끈다). */
async function notifyAutoOff({ businessId, accountId, reason }) {
  try {
    const { EmailAccount, BusinessMember } = require('../models');
    const { Op } = require('sequelize');
    const acc = await EmailAccount.findOne({ where: { id: accountId, business_id: businessId },
      attributes: ['id', 'email', 'owner_user_id', 'responsible_user_id', 'auto_ack_enabled_by'] });
    if (!acc) return;
    const { activeMemberIds } = require('./mailResponsible');
    let ids = [];
    if (acc.owner_user_id) ids = [acc.owner_user_id];
    else {
      const want = [acc.responsible_user_id, acc.auto_ack_enabled_by].filter(Boolean);
      if (acc.responsible_user_id) ids = want;
      else {
        const admins = await BusinessMember.findAll({
          where: { business_id: businessId, role: { [Op.in]: ['owner', 'admin'] }, removed_at: null, user_id: { [Op.ne]: null } },
          attributes: ['user_id'] });
        ids = [...admins.map((m) => m.user_id), ...want];
      }
    }
    const active = await activeMemberIds(businessId, [...new Set(ids)]);
    const userIds = Array.isArray(active) ? active : [...(active || [])];
    if (!userIds.length) return;
    const R = {
      ko: { cap_hour: '1시간에 20통을 넘었습니다', cap_day: '하루 100통을 넘었습니다', send_fail: '연속 3번 보내지 못했습니다' },
      en: { cap_hour: 'more than 20 in an hour', cap_day: 'more than 100 in a day', send_fail: 'failed to send 3 times in a row' },
    };
    const { notifyMany } = require('../routes/notifications');
    await notifyMany({
      userIds, businessId, eventKind: 'mail',
      title: (lang) => (lang === 'en'
        ? `Auto-acknowledgement for ${acc.email} was turned off`
        : `${acc.email} 자동 접수 확인이 꺼졌습니다`),
      body: (lang) => (lang === 'en'
        ? `Reason: ${R.en[reason] || reason}. Check it in Settings.`
        : `사유: ${R.ko[reason] || reason}. 설정에서 확인하세요.`),
      link: acc.owner_user_id ? '/business/settings/mail-accounts?scope=personal' : '/business/settings/mail-accounts',
      entityType: 'email_account', entityId: acc.id,
      skipChannels: ['email'],
      ioApp: global.__planqIo,
    });
  } catch (e) { console.warn('[mailAutoAck] notify', e.message); }
}

async function auditAutoOff({ businessId, accountId, reason, userId = null }) {
  try {
    await require('./auditService').writeAudit({
      action: 'email_account.auto_ack_auto_off', targetType: 'email_account', targetId: accountId, businessId, userId,
      oldValue: { enabled: true }, newValue: { enabled: false, reason },
    });
  } catch (e) { console.warn('[mailAutoAck] audit off', e.message); }
}

function emitSignal(facts) {
  try {
    const io = global.__planqIo;
    if (!io) return;
    const room = facts.ownerUserId ? `user:${facts.ownerUserId}` : `business:${facts.businessId}`;
    io.to(room).emit('mail:auto_ack', { thread_id: facts.threadId, business_id: facts.businessId });
  } catch { /* 신호뿐 */ }
}

/** 우리 주소 집합 — 워크스페이스 전 메일함·별칭 + 플랫폼 발신 주소. 못 구하면 null(→ 안 보냄). */
async function ourAddressesFor(businessId) {
  try {
    const set = await require('./mailReplyContext').ourAddressesOf(businessId);
    const out = new Set([...set].map(lc));
    const platform = lc(process.env.SMTP_FROM);
    if (platform) out.add(platform.replace(/^.*<|>.*$/g, ''));
    return out;
  } catch { return null; }
}

/**
 * 진입점 — decide → claim → 발송 → 장부 갱신 → 감사·신호. 절대 던지지 않는다.
 * @returns {Promise<{code:string, ackId?:number, status?:string}>}  (검사기가 결과를 읽는다)
 */
async function onInbound(facts, { now = new Date(), skip = null } = {}) {
  try {
    if (!facts.ourAddresses) facts.ourAddresses = await ourAddressesFor(facts.businessId);
    const decision = decide(facts, { now, skip });
    if (!decision.ok) {
      console.info(`[mailAutoAck] skip ${decision.code} acct=${facts.accountId}`);
      return { code: decision.code };
    }
    const { EmailAccount, MailAutoAck } = require('../models');
    const account = await EmailAccount.findOne({ where: { id: facts.accountId, business_id: facts.businessId } });
    if (!account) return { code: 'no_account' };
    const lang = langFor(facts);
    const { replySubjectOf } = require('./mailIdentity');
    const subject = replySubjectOf(facts.subject || '');
    const bodyText = bodyTextFor(account, lang);
    const c = await claim(facts, decision, { subject, bodyText, lang, now });
    if (!c.ok) {
      console.info(`[mailAutoAck] skip ${c.code} acct=${facts.accountId}`);
      if (c.autoOff) { await auditAutoOff({ businessId: facts.businessId, accountId: facts.accountId, reason: c.autoOff }); await notifyAutoOff({ businessId: facts.businessId, accountId: facts.accountId, reason: c.autoOff }); }
      return { code: c.code };
    }
    const out = buildOutgoing(account, facts, decision, c.ackId, lang);
    let status = 'failed'; let patch = {};
    try {
      const r = await require('./emailSend').sendMail(account, {
        to: out.to, subject: out.subject, html: out.html, text: out.text,
        inReplyTo: out.inReplyTo, references: out.references,
        replyToAddresses: out.replyToAddresses, signature: true, senderUserId: null,
        langHtml: out.html, langSubject: out.subject, headers: out.headers,
      });
      status = r && r.suppressed ? 'suppressed' : 'sent';
      patch = { sent_message_id: r && r.messageId ? String(r.messageId).slice(0, 500) : null, from_email: r && r.fromEmail ? lc(r.fromEmail) : null };
    } catch (e) {
      status = 'failed';
      patch = { error: String((e && (e.code || e.responseCode)) || 'send_error').slice(0, 255) };
    }
    await MailAutoAck.update({ status, sent_at: new Date(), ...patch }, { where: { id: c.ackId, business_id: facts.businessId } });
    try {
      await require('./auditService').writeAudit({
        action: status === 'failed' ? 'mail.auto_ack_failed' : 'mail.auto_ack_sent',
        targetType: 'email_thread', targetId: facts.threadId, businessId: facts.businessId, userId: null,
        newValue: { ack_id: c.ackId, to_email: decision.to, status, lang },
      });
    } catch (e) { console.warn('[mailAutoAck] audit', e.message); }
    if (status === 'failed') await maybeOffAfterFailures(facts);
    emitSignal(facts);
    return { code: 'ok', ackId: c.ackId, status };
  } catch (e) {
    console.warn('[mailAutoAck]', e.message);
    return { code: 'error' };
  }
}

/** 마지막 N행이 모두 failed 면 자동 꺼짐(send_fail). */
async function maybeOffAfterFailures(facts) {
  try {
    const { MailAutoAck } = require('../models');
    const last = await MailAutoAck.findAll({ where: { account_id: facts.accountId, business_id: facts.businessId },
      order: [['id', 'DESC']], limit: LIMITS.failStreak, attributes: ['status'] });
    if (last.length < LIMITS.failStreak || !last.every((r) => r.status === 'failed')) return;
    const { sequelize } = require('../config/database');
    const [res] = await sequelize.query(
      "UPDATE email_accounts SET auto_ack_enabled = 0, auto_ack_off_reason = 'send_fail', auto_ack_off_at = :now WHERE id = :a AND business_id = :b AND auto_ack_enabled = 1",
      { replacements: { now: new Date(), a: facts.accountId, b: facts.businessId } });
    if (res && res.affectedRows) {
      await auditAutoOff({ businessId: facts.businessId, accountId: facts.accountId, reason: 'send_fail' });
      await notifyAutoOff({ businessId: facts.businessId, accountId: facts.accountId, reason: 'send_fail' });
    }
  } catch (e) { console.warn('[mailAutoAck] fail streak', e.message); }
}

/**
 * 업체 보낸편지함 사본이 우리 자동 회신인가(설계 §6) — 그렇다면 수집하지 않는다('dup').
 * 받은편지함에서는 부르지 않는다(남의 자동 회신은 decide 11번이 다룬다). 던지지 않는다.
 */
async function isOwnAckCopy({ account, parsed, messageId, toEmails }) {
  try {
    const { MailAutoAck } = require('../models');
    const { Op } = require('sequelize');
    const hdr = hget(parsed && parsed.headers, 'x-planq-auto-ack');
    if (hdr && /^\d+$/.test(String(hdr).trim())) {
      const row = await MailAutoAck.findOne({ where: { id: Number(String(hdr).trim()), business_id: account.business_id, account_id: account.id }, attributes: ['id'] });
      if (row) return true;
    }
    if (messageId) {
      const row = await MailAutoAck.findOne({ where: { business_id: account.business_id, sent_message_id: String(messageId) }, attributes: ['id'] });
      if (row) return true;
    }
    // ③ 폴백(헤더·Message-ID 를 업체가 지운 경우) — 제목·받는 곳·±2분에 더해 **고정 꼬리 줄**이 본문에 있어야 한다.
    //   같은 제목으로 2분 안에 사람이 보낸 진짜 답장(꼬리 줄 없음)을 «사본» 으로 삼키지 않게(설계 §11-5 반례).
    const firstTo = lc(toEmails && toEmails[0] && (toEmails[0].email || toEmails[0].address || toEmails[0]));
    const d = parsed && parsed.date instanceof Date && !isNaN(parsed.date) ? parsed.date : null;
    const plain = String((parsed && (parsed.text || String(parsed.html || '').replace(/<[^>]+>/g, ' '))) || '');
    const hasTail = plain.includes(TAIL.ko) || plain.includes(TAIL.en);
    if (firstTo && d && hasTail) {
      const row = await MailAutoAck.findOne({ where: {
        business_id: account.business_id, account_id: account.id, to_email: firstTo,
        subject: String((parsed && parsed.subject) || '').slice(0, 500),
        status: { [Op.in]: ['sent', 'suppressed'] },
        sent_at: { [Op.between]: [new Date(d.getTime() - 120000), new Date(d.getTime() + 120000)] },
      }, attributes: ['id'] });
      if (row) return true;
    }
    return false;
  } catch (e) {
    console.warn('[mailAutoAck] copy check', e.message);
    return false;
  }
}

/** 스레드 상세 — 그 스레드의 자동 회신 기록(설계 §7.2). business_id 조건 필수. */
async function listForThread(businessId, threadId) {
  const { MailAutoAck } = require('../models');
  const rows = await MailAutoAck.findAll({
    where: { business_id: businessId, thread_id: threadId },
    order: [['id', 'ASC']],
    attributes: ['id', 'inbound_message_id', 'to_email', 'from_email', 'status', 'lang', 'body_text', 'created_at', 'sent_at'],
  });
  return rows.map((r) => r.get({ plain: true }));
}

/** 최근 24시간 나간 수(sent + suppressed) — 설정 화면 «최근 24시간 n통». */
async function sentLast24h(businessId, accountId) {
  const { MailAutoAck } = require('../models');
  const { Op } = require('sequelize');
  return MailAutoAck.count({ where: {
    business_id: businessId, account_id: accountId, status: { [Op.in]: ['sent', 'suppressed'] },
    created_at: { [Op.gt]: new Date(Date.now() - 24 * 3600000) },
  } });
}

module.exports = {
  LIMITS, SEND_STATUSES, DEFAULT_BODY, TAIL, OFF_REASONS,
  cleanBody, returnPathOf, factsFromIngest, decide, langFor, bodyTextFor, buildOutgoing,
  claim, onInbound, isOwnAckCopy, listForThread, sentLast24h, ourAddressesFor,
};

// ─── 설정(routes/email_accounts.js 가 부른다 · 설계 §7.1) ───

/** 응답 모양 — 관리 권한이 없는 사람에게는 켜짐만. 켠 사람은 id 만(이름은 화면이 멤버 목록으로 — 표시명 규칙). */
function settingsView(j, { manage = false, sent24h = 0 } = {}) {
  const enabled = !!j.auto_ack_enabled;
  if (!manage) return { enabled };
  return {
    enabled,
    body_ko: j.auto_ack_body_ko || '',
    body_en: j.auto_ack_body_en || '',
    default_body_ko: DEFAULT_BODY.ko, default_body_en: DEFAULT_BODY.en,
    tail_ko: TAIL.ko, tail_en: TAIL.en,
    body_max: LIMITS.bodyMax,
    enabled_by: j.auto_ack_enabled_by || null,
    enabled_at: j.auto_ack_enabled_at || null,
    off_reason: j.auto_ack_off_reason || null,
    off_at: j.auto_ack_off_at || null,
    sent_24h: sent24h,
    // 개발 서버(발송 정지)면 화면이 «실제로 보내지 않습니다(기록만)» 를 말한다
    sending_disabled: String(process.env.EMAIL_SENDING_ENABLED ?? 'true').toLowerCase() === 'false',
  };
}

/** 최근 24시간 나간 수(sent + suppressed) — 메일함 id 별 Map. */
async function sentCounts(businessId, ids) {
  const out = new Map();
  if (!ids || !ids.length) return out;
  const { MailAutoAck } = require('../models');
  const { Op, fn, col } = require('sequelize');
  const rows = await MailAutoAck.findAll({
    where: { business_id: businessId, account_id: { [Op.in]: ids }, status: { [Op.in]: ['sent', 'suppressed'] },
      created_at: { [Op.gt]: new Date(Date.now() - 24 * 3600000) } },
    attributes: ['account_id', [fn('COUNT', col('id')), 'n']], group: ['account_id'], raw: true,
  });
  for (const r of rows) out.set(Number(r.account_id), Number(r.n) || 0);
  return out;
}

/**
 * PUT body → patch 에 자동 회신 칸을 채운다. 오류면 코드 문자열(400), 아니면 null.
 * 켜는 요청(꺼짐→켜짐)은 저장될 한국어 문구가 있어야 하고 · 메일함이 켜져 있고 재연결이 필요 없어야 한다.
 */
function patchFromBody({ acc, body, patch, userId, needsReconnect = false }) {
  const b = body || {};
  for (const k of ['auto_ack_body_ko', 'auto_ack_body_en']) {
    if (b[k] === undefined) continue;
    const v = cleanBody(b[k]);
    if (v.length > LIMITS.bodyMax) return 'auto_ack_body_too_long';
    patch[k] = v || null;
  }
  if (b.auto_ack_enabled === undefined) return null;
  const want = b.auto_ack_enabled === true || b.auto_ack_enabled === 'true' || b.auto_ack_enabled === 1;
  const was = !!acc.auto_ack_enabled;
  if (want && !was) {
    const ko = patch.auto_ack_body_ko !== undefined ? patch.auto_ack_body_ko : acc.auto_ack_body_ko;
    if (!cleanBody(ko)) return 'auto_ack_body_required';
    const willActive = patch.is_active !== undefined ? patch.is_active : acc.is_active;
    if (!willActive) return 'auto_ack_account_inactive';
    if (needsReconnect) return 'auto_ack_account_reconnect';
    Object.assign(patch, { auto_ack_enabled: true, auto_ack_enabled_by: userId, auto_ack_enabled_at: new Date(),
      auto_ack_off_reason: null, auto_ack_off_at: null });
  } else if (!want && (was || acc.auto_ack_off_reason)) {
    // 끄기 — 자동으로 꺼진 뒤 사람이 «끔» 을 누른 경우도 경고를 내린다
    Object.assign(patch, { auto_ack_enabled: false, auto_ack_off_reason: null, auto_ack_off_at: null });
  }
  return null;
}

/**
 * 메일함을 끄면 자동 접수 확인도 끈다(사유 account_off) — 메일함을 끄는 모든 문(PUT is_active=false · DELETE)이 부른다.
 *   patch 에 칸을 채우고, 실제로 끄게 되면 저장 뒤 부를 감사 함수를 돌려준다(없으면 null).
 *   메일함을 다시 켜는 문은 이 칸을 건드리지 않는다 → 다시 켜려면 사람이 확인창을 거쳐 켠다(«켜는 순간이 확인»).
 */
function offWithAccount({ acc, patch, userId = null }) {
  const willActive = patch.is_active !== undefined ? !!patch.is_active : !!acc.is_active;
  if (willActive || !acc.auto_ack_enabled) return null;
  Object.assign(patch, { auto_ack_enabled: false, auto_ack_off_reason: 'account_off', auto_ack_off_at: new Date() });
  return () => auditAutoOff({ businessId: acc.business_id, accountId: acc.id, reason: 'account_off', userId });
}

module.exports.settingsView = settingsView;
module.exports.offWithAccount = offWithAccount;
module.exports.sentCounts = sentCounts;
module.exports.patchFromBody = patchFromBody;
