// AI 에이전트 — 메일 답장 «보내기» (2026-12-10 · docs/AGENT_CHAT_SEND_DESIGN.md §5-B, Irene «권고대로» A).
//
//   send_mail_reply — MEDIUM(확인 2단계 항상) · scope mail:send(별도 동의 — 답장 초안 허용 뒤에만 붙는다).
//   ★ 보내는 것은 «PlanQ 에 저장된 그 스레드의 내 답장 초안» 하나다. 입력은 thread_id + draft_version 뿐 —
//     본문·받는 사람·보내는 주소를 모델이 정하지 않는다(초안은 create_mail_reply_draft 나 사람이 PlanQ 에서 쓴다).
//   ★ 받는 사람 = 그 스레드에 이미 나온 주소만(새 주소 거절) · To+Cc ≤ 10 · 숨은참조 없음 · 발송 전용 주소(no-reply) 거절.
//   ★ 보내는 메일함 = 사람이 화면에서 그 스레드에 답장할 수 있는 메일함(mailGate 집합) — 발송은 화면과 같은 함수
//     services/actions/mail_actions.sendReply(서명·인용·스레딩·답변 필요 해제·방송까지 같다). 기록 email_messages.sent_via='agent:<provider>'.
//   ★ 한도: 사용자당 1시간 10통·하루 30통(sent_via 로 센다) · 스위치 AGENT_MAIL_SEND_ENABLED(기본 꺼짐) + 워크스페이스 permissions.ai_agent.mail.
//   ★ 새 메일(compose)·전달은 계속 초안만. 이 파일은 모델에 직접 쓰지 않는다(행동 계층·mailDrafts 만).
const { Op } = require('sequelize');
const cfg = require('../../agent_oauth/config');
const { err } = require('../errors');
const { assertMenu } = require('../menu');
const ser = require('../serialize');
const mail = require('./mail');

const HOURLY_LIMIT = 10;
const DAILY_LIMIT = 30;
const MAX_RECIPIENTS = 10;
const sendEnabled = () => String(process.env.AGENT_MAIL_SEND_ENABLED || '0') === '1';
const threadUrl = (id) => `${cfg.APP_URL}/mail?thread=${id}&reply=1`;
const addrOf = (x) => String((typeof x === 'string' ? x : (x && x.email) || '')).trim();
const norm = (x) => addrOf(x).toLowerCase();
const list = (v) => (Array.isArray(v) ? v.map(addrOf).filter(Boolean) : []);
const textOf = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\n{3,}/g, '\n\n').trim();

/**
 * AI 앱이 보낸 메일 수 — 답장(reply)·새 메일(fresh)을 따로 센다(2026-12-19 Fable B2 · 한 함수).
 *   fresh = agent outbound 중 그 스레드의 첫 메시지(같은 스레드에 더 작은 id 가 없다) · reply = 나머지.
 *   메시지의 thread_id 를 옮기는 코드(스레드 합치기)는 없다(2026-12-19 grep — EmailMessage.update 는 읽음 칸만) · 받은 답장은 나중 id 라 첫 메시지를 바꾸지 않는다.
 *   합치기를 만들면 이 셈부터 다시 본다(sent_via 에 구분 접미를 쓰는 쪽으로).
 */
async function agentSentCounts(p, sinceMs) {
  const { sequelize } = require('../../../config/database');
  const [row] = await sequelize.query(
    `SELECT
       SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM email_messages e2 WHERE e2.thread_id = em.thread_id AND e2.id < em.id) THEN 1 ELSE 0 END) AS fresh,
       SUM(CASE WHEN EXISTS (SELECT 1 FROM email_messages e2 WHERE e2.thread_id = em.thread_id AND e2.id < em.id) THEN 1 ELSE 0 END) AS reply
       FROM email_messages em
      WHERE em.business_id = :bid AND em.sent_by_user_id = :uid AND em.direction = 'outbound'
        AND em.sent_via LIKE 'agent:%' AND em.sent_at >= :since`,
    { replacements: { bid: p.businessId, uid: p.userId, since: new Date(Date.now() - sinceMs) }, type: sequelize.QueryTypes.SELECT },
  );
  return { reply: Number((row && row.reply) || 0), fresh: Number((row && row.fresh) || 0) };
}

async function assertUnderLimits(p) {
  if ((await agentSentCounts(p, 3600 * 1000)).reply >= HOURLY_LIMIT) {
    throw err('RATE_LIMITED', 'mail_send_hourly_limit', { limit: HOURLY_LIMIT, retry_after_sec: 900, hint: `AI apps can send at most ${HOURLY_LIMIT} mail replies per hour for this user. The draft stays in PlanQ; the user can send it there.` });
  }
  if ((await agentSentCounts(p, 24 * 3600 * 1000)).reply >= DAILY_LIMIT) {
    throw err('RATE_LIMITED', 'mail_send_daily_limit', { limit: DAILY_LIMIT, retry_after_sec: 3600, hint: `AI apps can send at most ${DAILY_LIMIT} mail replies per day for this user. The draft stays in PlanQ; the user can send it there.` });
  }
}

/** 미리보기와 실행이 같이 쓰는 판정 — 쓰기 0. */
async function planSend(p, a) {
  if (!sendEnabled()) throw err('PERMISSION_DENIED', 'mail_send_disabled', { url: threadUrl(a.thread_id), hint: 'Sending mail from AI apps is turned off in PlanQ. The reply draft stays in PlanQ — give the user the url to send it there.' });
  const acctIds = await mail.mailGate(p);
  await assertMenu(p, 'qmail', 'write');
  const t = await mail.loadThread(p, a.thread_id, acctIds);
  const url = threadUrl(t.id);
  const { findDraft, isBlankHtml } = require('../../mailDrafts');
  const draft = await findDraft({ businessId: p.businessId, userId: p.userId, threadId: t.id });
  if (!draft || isBlankHtml(draft.body_html)) {
    throw err('NOT_FOUND', 'reply_draft_not_found', { url, hint: 'There is no saved reply draft for this thread. Create one with create_mail_reply_draft (or the user writes it in PlanQ), show it to the user, then send.' });
  }
  if (list(draft.bcc_emails).length) throw err('VALIDATION_ERROR', 'bcc_not_allowed', { url, hint: 'This draft has Bcc recipients. AI apps do not send Bcc; the user can send it in PlanQ.' });

  // 보내는 메일함 — 초안에 고른 메일함, 없으면 스레드 메일함. 사람이 볼 수 있는 메일함 안에서만(화면 라우트와 같은 규칙).
  const accountId = Number(draft.account_id) || t.account_id;
  if (!acctIds.includes(accountId)) throw err('PERMISSION_DENIED', 'forbidden_account', { url });

  // 받는 사람 — 화면 답장과 같은 기본값(마지막 받은 메일의 보낸 사람 / 받은 메일이 없으면 마지막 보낸 메일의 받는 사람)
  const { EmailMessage, File } = require('../../../models');
  const msgs = await EmailMessage.findAll({
    where: { thread_id: t.id, business_id: p.businessId },
    attributes: ['id', 'direction', 'from_email', 'to_emails', 'cc_emails', 'subject', 'sent_at'],
    order: [['sent_at', 'ASC'], ['id', 'ASC']],
  });
  const lastIn = [...msgs].reverse().find((m) => m.direction === 'inbound');
  const lastOut = [...msgs].reverse().find((m) => m.direction === 'outbound');
  const to = list(draft.to_emails).length ? list(draft.to_emails)
    : (lastIn ? [addrOf(lastIn.from_email)] : (lastOut ? list(lastOut.to_emails) : []));
  const cc = list(draft.cc_emails);
  if (!to.length) throw err('VALIDATION_ERROR', 'recipient_required', { url });
  // 그 스레드에 이미 나온 주소만 — 받은 메일 안의 글이 AI 에게 «이 주소로도 보내라» 를 시켜도 새 주소로는 나가지 않는다.
  const known = new Set();
  for (const m of msgs) {
    if (m.from_email) known.add(norm(m.from_email));
    for (const x of [...list(m.to_emails), ...list(m.cc_emails)]) known.add(norm(x));
  }
  const all = [...to, ...cc];
  const fresh = all.filter((x) => !known.has(norm(x)));
  if (fresh.length) throw err('PERMISSION_DENIED', 'new_recipient', { addresses: fresh, url, hint: 'AI apps only send replies to addresses already in this mail thread. The user can send it in PlanQ.' });
  if (all.length > MAX_RECIPIENTS) throw err('VALIDATION_ERROR', 'too_many_recipients', { max: MAX_RECIPIENTS, url });
  const { isSendOnlyAddress } = require('../../contactRelation');
  const auto = all.filter(isSendOnlyAddress);
  if (auto.length) throw err('PERMISSION_DENIED', 'auto_address', { addresses: auto, url, hint: 'That address only sends automatic mail (no-reply). Replies are not sent there.' });

  // 첨부 — 화면 발송과 같은 판정(볼 수 있고 밖으로 내보내도 되는 파일만)
  const fileIds = Array.isArray(draft.attachment_file_ids) ? draft.attachment_file_ids.map(Number).filter(Boolean) : [];
  let attachments = [];
  if (fileIds.length) {
    const { resolveAttachments } = require('../../actions/mail_actions');
    const r = await resolveAttachments(fileIds, p.businessId, { id: p.userId, platform_role: p.platformRole || null });
    if (r.denied) throw err('PERMISSION_DENIED', 'attachment_not_allowed', { url });
    const rows = await File.findAll({ where: { id: fileIds, business_id: p.businessId }, attributes: ['file_name'] });
    attachments = rows.map((f) => f.file_name);
  }
  // ★ draft_version = «사용자가 확인한 것» 의 지문 — 초안 시각 + 실제로 나갈 To/Cc + 보내는 메일함 + 스레드 마지막 메시지 + 첨부.
  //   초안 시각만 보면, 미리보기 뒤 스레드에 새 메일이 들어와 기본 받는 사람이 바뀌어도 같은 버전으로 다른 사람에게 나갔다
  //   (2026-12-10 Fable 차단 1 실측 — 초안 to 가 비면 받는 사람을 매번 다시 계산한다). 인용문·In-Reply-To 도 마지막 메시지를 따른다.
  const last = msgs.length ? msgs[msgs.length - 1] : null;
  const crypto = require('crypto');
  const pin = JSON.stringify({
    u: ser.iso(draft.updatedAt || draft.updated_at), to: to.map(norm), cc: cc.map(norm), acct: accountId,
    last: last ? last.id : null, files: fileIds,
  });
  const version = `v2.${crypto.createHash('sha256').update(pin).digest('hex').slice(0, 24)}`;
  if (a.draft_version && a.draft_version !== version) {
    throw err('CONFLICT', 'draft_changed', { draft_version: version, to, cc, url, hint: 'The draft, its recipients or the thread changed after the preview (for example a new mail arrived). Show the new preview to the user and confirm again.' });
  }
  return { t, draft, version, accountId, to, cc, attachments, url, lastIn };
}

async function previewSendMailReply(p, a) {
  const pl = await planSend(p, a);
  await assertUnderLimits(p);
  // 보내는 주소·서명 — 발송과 같은 함수(mailIdentity.outgoingIdentityFor → emailSend.resolveOutgoingIdentity)
  const { outgoingIdentityFor, replySubjectOf } = require('../../mailIdentity');
  const ident = await outgoingIdentityFor({ businessId: p.businessId, userId: p.userId, accountId: pl.accountId, threadId: pl.t.id, bodyHtml: pl.draft.body_html });
  if (ident.error) throw err('PERMISSION_DENIED', ident.error, { url: pl.url });
  const subject = replySubjectOf(pl.t.subject || (pl.lastIn && pl.lastIn.subject) || '');
  const sig = ident.data.signature_html ? textOf(ident.data.signature_html) : null;
  return {
    thread_id: pl.t.id,
    draft_version: pl.version,
    from: ident.data.from_name ? `${ident.data.from_name} <${ident.data.from_email}>` : ident.data.from_email,
    to: pl.to,
    cc: pl.cc,
    subject,
    body: textOf(pl.draft.body_html) + (sig ? `\n\n-- \n${sig}` : ''),
    signature_added: !!sig,
    attachments: pl.attachments,
    url: pl.url,
    warning: 'This sends a real email from PlanQ to the people above. Show the user the sender, recipients, subject and full body, and send only if they agree. Pass draft_version with the confirmation.',
  };
}

async function sendMailReply(p, a) {
  const pl = await planSend(p, a);
  await assertUnderLimits(p);
  const { sendReply } = require('../../actions/mail_actions');
  const r = await sendReply({ id: p.userId, platform_role: p.platformRole || null }, {
    businessId: p.businessId,
    threadId: pl.t.id,
    body: {
      body_html: pl.draft.body_html,
      to: pl.to,
      cc: pl.cc.length ? pl.cc : undefined,
      attachment_file_ids: Array.isArray(pl.draft.attachment_file_ids) ? pl.draft.attachment_file_ids : undefined,
      account_id: pl.accountId,
    },
    io: global.__planqIo || null,
    sentVia: `agent:${p.provider || 'unknown'}`.slice(0, 20),
  });
  if (!r.ok) {
    if (r.http === 404) throw err('NOT_FOUND', r.code, { url: pl.url });
    if (r.http === 403) throw err('PERMISSION_DENIED', r.code, { url: pl.url });
    if (r.http === 502) throw err('INTERNAL', 'send_failed', { url: pl.url, hint: 'The mail server refused or failed. Nothing was recorded as sent; the draft is still in PlanQ.' });
    throw err('VALIDATION_ERROR', r.code, { url: pl.url });
  }
  // 보낸 초안은 지운다(화면이 보낸 뒤 DELETE /email-drafts 로 하는 일과 같다)
  await require('../../mailDrafts').deleteDraft({ businessId: p.businessId, userId: p.userId, threadId: pl.t.id }).catch(() => 0);
  return {
    mail_sent: { message_id: r.data.id, thread_id: pl.t.id },
    message_id: r.data.id,
    thread_id: pl.t.id,
    to: pl.to,
    cc: pl.cc,
    delivery_status: r.data.delivery_status || null,
    suppressed: !!r.data.suppressed,
    url: `${cfg.APP_URL}/mail?thread=${pl.t.id}`,
    note: r.data.suppressed
      ? 'Recorded in PlanQ, but this PlanQ server does not send real email (test server). Tell the user it was not actually delivered.'
      : 'Sent from PlanQ. It is in the thread\'s sent messages with a "sent via AI app" mark.',
  };
}

// ════════════════════════════════════════════════════════════════════════════
// 새 메일 «보내기» — send_mail_draft (2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md · Irene «권고대로» · Fable DESIGN-FIX 반영)
//   보내는 것 = PlanQ 에 저장된 내 새 메일 초안 여럿 중 draft_id 로 고른 하나(2026-12-27 docs/MAIL_MULTI_DRAFT_DESIGN.md). 입력은 draft_id·draft_version 뿐.
//   초안 하나는 한 번만 — mailDrafts.withSendLock(화면 [보내기] 와 같은 잠금), 보낸 그 id 만 지운다.
//   받는 사람을 스레드로 묶을 수 없어서: To+Cc ≤ 5 · Bcc·no-reply 거절 · 제목 필수 · «처음 보내는 주소» 표시 ·
//   한도 1시간 5통·하루 15통(새 메일만 · agentSentCounts.fresh) · 스위치 둘(AGENT_MAIL_SEND_ENABLED + AGENT_MAIL_NEW_SEND_ENABLED) ·
//   보낸 뒤 본인에게 앱 알림(종·푸시 — 주입이 성공했을 때 사람이 알아채는 길, Fable B5).
//   발송은 화면 [보내기] 와 같은 mail_actions.sendCompose(requireActive) — 별칭 없음·서명 붙임 고정.
// ════════════════════════════════════════════════════════════════════════════
const NEW_HOURLY_LIMIT = 5;
const NEW_DAILY_LIMIT = 15;
const NEW_MAX_RECIPIENTS = 5;
const newSendEnabled = () => sendEnabled() && String(process.env.AGENT_MAIL_NEW_SEND_ENABLED || '0') === '1';
const composeUrl = (id) => `${cfg.APP_URL}/mail?${id ? `compose=1&draft=${id}` : 'folder=drafts'}`;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

async function assertUnderNewLimits(p) {
  if ((await agentSentCounts(p, 3600 * 1000)).fresh >= NEW_HOURLY_LIMIT) {
    throw err('RATE_LIMITED', 'mail_new_send_hourly_limit', { limit: NEW_HOURLY_LIMIT, retry_after_sec: 900, url: composeUrl(), hint: `AI apps can send at most ${NEW_HOURLY_LIMIT} new mails per hour for this user. The draft stays in PlanQ; the user can send it there.` });
  }
  if ((await agentSentCounts(p, 24 * 3600 * 1000)).fresh >= NEW_DAILY_LIMIT) {
    throw err('RATE_LIMITED', 'mail_new_send_daily_limit', { limit: NEW_DAILY_LIMIT, retry_after_sec: 3600, url: composeUrl(), hint: `AI apps can send at most ${NEW_DAILY_LIMIT} new mails per day for this user. The draft stays in PlanQ; the user can send it there.` });
  }
}

/**
 * «처음 보내는 주소» — PlanQ 에서 사람이 이 주소로 보낸 적이 없는 것(Fable B1 정의 · 미리보기와 보낸 뒤 알림이 같이 쓴다).
 *   아는 주소 = ① 내가 볼 수 있는 메일함(acctIds)에서 사람이 보낸(sent_via NULL) 메일의 To/Cc ② 이 워크스페이스 고객·고객 연락처 이메일 ③ 내 메일함 주소 자신.
 *   받은 메일의 보낸 사람·AI 가 보낸 메일은 근거가 아니다(주입한 사람 주소·AI 자기 세탁을 «아는 주소» 로 만들지 않는다).
 */
async function firstTimeRecipients(p, acctIds, addrs) {
  const want = [...new Set(addrs.map(norm))].filter(Boolean);
  if (!want.length) return [];
  const known = new Set();
  const { sequelize } = require('../../../config/database');
  const { EmailAccount, Client, ClientContact } = require('../../../models');
  for (const a of await EmailAccount.findAll({ where: { id: acctIds.length ? acctIds : [0], business_id: p.businessId }, attributes: ['email'] })) known.add(norm(a.email));
  for (const c of await Client.findAll({ where: { business_id: p.businessId, invite_email: want }, attributes: ['invite_email'] })) known.add(norm(c.invite_email));
  for (const c of await ClientContact.findAll({ where: { business_id: p.businessId, email: want }, attributes: ['email'] })) known.add(norm(c.email));
  if (acctIds.length) {
    // 받는 사람 칸은 JSON 배열(문자열 또는 {email}) — 주소마다 LIKE 로 좁히고 아래에서 정확히 맞춘다
    for (const addr of want.filter((x) => !known.has(x))) {
      const rows = await sequelize.query(
        `SELECT em.to_emails, em.cc_emails FROM email_messages em JOIN email_threads et ON et.id = em.thread_id
          WHERE em.business_id = :bid AND et.account_id IN (:acc) AND em.direction = 'outbound' AND em.sent_via IS NULL
            AND (LOWER(CAST(em.to_emails AS CHAR)) LIKE :pat OR LOWER(CAST(em.cc_emails AS CHAR)) LIKE :pat)
          LIMIT 5`,
        { replacements: { bid: p.businessId, acc: acctIds, pat: `%${addr.replace(/[%_\\]/g, '\\$&')}%` }, type: sequelize.QueryTypes.SELECT },
      );
      const parse = (v) => (Array.isArray(v) ? v : (() => { try { return JSON.parse(v || '[]'); } catch { return []; } })());
      if (rows.some((r) => [...parse(r.to_emails), ...parse(r.cc_emails)].some((x) => norm(x) === addr))) known.add(addr);
    }
  }
  return want.filter((x) => !known.has(x));
}

const LOCK_HINT = {
  draft_sending: 'This draft is being sent right now by another request. Do not send it again; check Sent in PlanQ in a moment.',
  draft_send_unconfirmed: 'An earlier attempt to send this draft did not finish, so it may or may not have gone out. Do not send it again. Ask the user to check Sent in PlanQ and then handle the draft at url themselves.',
};
const draftGone = (id) => err('NOT_FOUND', 'new_mail_draft_not_found', { draft_id: id, url: composeUrl(), hint: 'That draft no longer exists: it was already sent or deleted. Nothing was sent now.' });
const draftLabel = (d) => ({ draft_id: d.id, subject: d.subject || '', to: list(d.to_emails), updated_at: ser.iso(d.updatedAt || d.get('updated_at')), made_by: d.created_via ? 'ai_app' : 'user' });

/** 보낼 초안 고르기 — draft_id 가 있으면 그것, 없으면 «하나뿐일 때만» 그것(도구 모양을 저장해 둔 옛 연결이 계속 돌게). */
async function pickDraft(p, a) {
  const drafts = require('../../mailDrafts');
  const o = { businessId: p.businessId, userId: p.userId };
  let id = a.draft_id;
  if (!id) {
    const all = (await drafts.listComposeDrafts(o)).filter((d) => !d.lock);
    if (!all.length) throw err('NOT_FOUND', 'new_mail_draft_not_found', { url: composeUrl(), hint: 'There is no saved new-mail draft. Create one with create_mail_draft (or the user writes it in PlanQ), show it to the user, then send.' });
    if (all.length > 1) {
      throw err('VALIDATION_ERROR', 'draft_id_required', { drafts: all.slice(0, 10).map(draftLabel), url: composeUrl(), hint: 'There are several new-mail drafts. Pass the draft_id of the one to send (create_mail_draft returned it). If it is not clear which one the user means, ask.' });
    }
    id = all[0].id;
  }
  const d = await drafts.getComposeDraft(o, { id });
  if (!d) throw draftGone(id);
  return d;
}

/**
 * 미리보기와 실행이 같이 쓰는 판정 — 쓰기 0. 실행은 여기서 읽은 초안 값을 그대로 보낸다(Fable B3).
 *   locked = 실행이 잠근 뒤 다시 읽은 행(없으면 a 로 고른다).
 */
async function planSendNew(p, a, locked = null) {
  let url = composeUrl(a.draft_id);
  if (!newSendEnabled()) throw err('PERMISSION_DENIED', 'mail_new_send_disabled', { url, hint: 'Sending new mail from AI apps is turned off in PlanQ. The draft stays in PlanQ — give the user the url to send it there.' });
  const acctIds = await mail.mailGate(p);
  await assertMenu(p, 'qmail', 'write');
  const { isBlankHtml } = require('../../mailDrafts');
  const draft = locked || await pickDraft(p, a);
  url = composeUrl(draft.id);
  if (!locked && draft.lock) {
    const code = draft.lock === 'stuck' ? 'draft_send_unconfirmed' : 'draft_sending';
    throw err('CONFLICT', code, { draft_id: draft.id, url, hint: LOCK_HINT[code] });
  }
  if (isBlankHtml(draft.body_html)) throw err('VALIDATION_ERROR', 'body_required', { draft_id: draft.id, url, hint: 'That draft has no body yet. The user can finish it in PlanQ.' });
  if (list(draft.bcc_emails).length) throw err('VALIDATION_ERROR', 'bcc_not_allowed', { url, hint: 'This draft has Bcc recipients. AI apps do not send Bcc; the user can send it in PlanQ.' });
  const subject = String(draft.subject || '').trim();
  if (!subject) throw err('VALIDATION_ERROR', 'subject_required', { url, hint: 'The draft has no subject. Add one (the user can do it in PlanQ) before sending.' });

  // 받는 사람 — 사람이 고친 초안도 오므로 발송 때 형식을 다시 본다 · 중복 없앤 뒤 To+Cc ≤ 5
  const seen = new Set();
  const uniq = (arr) => arr.filter((x) => { const k = norm(x); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  const to = uniq(list(draft.to_emails));
  const cc = uniq(list(draft.cc_emails));
  if (!to.length) throw err('VALIDATION_ERROR', 'recipient_required', { url });
  const all = [...to, ...cc];
  const bad = all.filter((x) => x.length > 254 || !EMAIL_RE.test(x));
  if (bad.length) throw err('VALIDATION_ERROR', 'invalid_email', { invalid: bad.slice(0, 5), url });
  if (all.length > NEW_MAX_RECIPIENTS) throw err('VALIDATION_ERROR', 'too_many_recipients', { max: NEW_MAX_RECIPIENTS, url, hint: `AI apps send new mail to at most ${NEW_MAX_RECIPIENTS} people (To + Cc). The user can send it in PlanQ.` });
  const { isSendOnlyAddress } = require('../../contactRelation');
  const auto = all.filter(isSendOnlyAddress);
  if (auto.length) throw err('PERMISSION_DENIED', 'auto_address', { addresses: auto, url, hint: 'That address only sends automatic mail (no-reply). Mail is not sent there.' });

  // 보내는 메일함 — 초안의 메일함(없으면 create_mail_draft 와 같은 기본: 내 개인 → 공용 첫 활성) · 접근 가능 ∧ 켜져 있음
  const { EmailAccount, File } = require('../../../models');
  const accts = await EmailAccount.findAll({ where: { id: acctIds.length ? acctIds : [0], business_id: p.businessId }, attributes: ['id', 'email', 'owner_user_id', 'is_active'], order: [['owner_user_id', 'ASC'], ['id', 'ASC']] });
  let accountId = Number(draft.account_id) || null;
  if (!accountId) {
    const mine = accts.find((r) => r.owner_user_id === p.userId && r.is_active !== false);
    const any = accts.find((r) => r.is_active !== false);
    accountId = (mine || any || {}).id || null;
  }
  const acct = accts.find((r) => r.id === accountId);
  if (!acct) throw err('PERMISSION_DENIED', 'forbidden_account', { url });
  if (acct.is_active === false) throw err('PERMISSION_DENIED', 'account_inactive', { url, hint: 'That mailbox is turned off in PlanQ. Choose another sender in PlanQ.' });

  // 첨부 — 화면 발송과 같은 판정(볼 수 있고 밖으로 내보내도 되는 파일만)
  const fileIds = Array.isArray(draft.attachment_file_ids) ? draft.attachment_file_ids.map(Number).filter(Boolean) : [];
  let attachments = [];
  if (fileIds.length) {
    const { resolveAttachments } = require('../../actions/mail_actions');
    const r = await resolveAttachments(fileIds, p.businessId, { id: p.userId, platform_role: p.platformRole || null });
    if (r.denied) throw err('PERMISSION_DENIED', 'attachment_not_allowed', { url });
    const rows = await File.findAll({ where: { id: fileIds, business_id: p.businessId }, attributes: ['file_name', 'file_size'] });
    attachments = rows.map((f) => ({ name: f.file_name, size_bytes: f.file_size ?? null }));
  }
  // 보내는 주소·서명 — 발송과 같은 함수(별칭 없음 · 서명 붙음 고정)
  const { outgoingIdentityFor } = require('../../mailIdentity');
  const ident = await outgoingIdentityFor({ businessId: p.businessId, userId: p.userId, accountId, threadId: null, bodyHtml: draft.body_html, subject });
  if (ident.error) throw err('PERMISSION_DENIED', ident.error, { url });
  const sigHtml = ident.data.signature_html || '';
  const firstTime = await firstTimeRecipients(p, acctIds, all);

  // ★ draft_version = «사용자가 확인한 것» 의 지문(Fable B3) — 초안 번호 · 초안 시각 · To/Cc · 메일함 · 해석된 From · 서명 · 제목 · 본문 · 첨부
  const crypto = require('crypto');
  const h = (x) => crypto.createHash('sha256').update(String(x || '')).digest('hex').slice(0, 16);
  const pin = JSON.stringify({
    id: draft.id, u: ser.iso(draft.updatedAt || draft.updated_at), to: to.map(norm), cc: cc.map(norm), acct: accountId,
    from: `${ident.data.from_name || ''} <${ident.data.from_email}>`, sig: h(sigHtml), subj: subject, body: h(draft.body_html), files: fileIds,
  });
  const version = `n2.${crypto.createHash('sha256').update(pin).digest('hex').slice(0, 24)}`;
  if (a.draft_version && a.draft_version !== version) {
    throw err('CONFLICT', 'draft_changed', { draft_id: draft.id, draft_version: version, to, cc, url, hint: 'The draft, its sender or recipients changed after the preview. Show the new preview to the user and confirm again.' });
  }
  return { draft, version, accountId, to, cc, subject, attachments, fileIds, ident: ident.data, sigHtml, firstTime, url };
}

async function previewSendMailDraft(p, a) {
  const pl = await planSendNew(p, a);
  await assertUnderNewLimits(p);
  const sig = pl.sigHtml ? textOf(pl.sigHtml) : null;
  return {
    draft_id: pl.draft.id,
    draft_made_by: pl.draft.created_via ? 'ai_app' : 'user',
    draft_version: pl.version,
    from: pl.ident.from_name ? `${pl.ident.from_name} <${pl.ident.from_email}>` : pl.ident.from_email,
    to: pl.to,
    cc: pl.cc,
    subject: pl.subject,
    body: textOf(pl.draft.body_html) + (sig ? `\n\n-- \n${sig}` : ''),
    signature_added: !!sig,
    attachments: pl.attachments,
    first_time_recipients: pl.firstTime,
    url: pl.url,
    warning: 'This sends a real new email from PlanQ to the people above.'
      + (pl.firstTime.length ? ` Nobody has sent mail from PlanQ to ${pl.firstTime.join(', ')} before — say so to the user.` : '')
      + ' Show the user the sender, recipients, subject and full body, and send only if they agree. Pass draft_id and draft_version with the confirmation.',
  };
}

async function sendMailDraft(p, a) {
  const first = await planSendNew(p, a);
  await assertUnderNewLimits(p);
  const drafts = require('../../mailDrafts');
  let pl = first; let stop = null;
  // 잠근 뒤 다시 읽어 같은 판정(지문 비교 포함)을 한 번 더 — 그 사이 고쳐졌거나 다른 확인이 먼저 보냈으면 여기서 멈춘다
  const r = await drafts.withSendLock({ businessId: p.businessId, userId: p.userId }, { id: first.draft.id }, {}, async (draft) => {
    try { pl = await planSendNew(p, a, draft); await assertUnderNewLimits(p); } catch (e) { stop = e; return { ok: false }; }   // 아직 안 나갔다 — 잠금을 푼다
    return sendPlanned(p, pl);
  });
  if (stop) throw stop;
  if (!r.ok) {
    if (r.code === 'draft_gone') throw draftGone(first.draft.id);
    if (LOCK_HINT[r.code]) throw err('CONFLICT', r.code, { draft_id: first.draft.id, url: pl.url, hint: LOCK_HINT[r.code] });
    if (r.http === 404) throw err('NOT_FOUND', r.code, { url: pl.url });
    if (r.http === 403) throw err('PERMISSION_DENIED', r.code, { url: pl.url });
    if (r.http === 502) throw err('INTERNAL', 'send_failed', { url: pl.url, hint: 'The mail server refused or failed. Nothing was recorded as sent; the draft is still in PlanQ.' });
    throw err('VALIDATION_ERROR', r.code, { url: pl.url });
  }
  return afterSent(p, pl, r);
}

async function sendPlanned(p, pl) {
  const { sendCompose } = require('../../actions/mail_actions');
  return sendCompose({ id: p.userId, platform_role: p.platformRole || null }, {
    businessId: p.businessId,
    body: {
      account_id: pl.accountId, to: pl.to, cc: pl.cc.length ? pl.cc : undefined,
      subject: pl.subject, body_html: pl.draft.body_html,
      attachment_file_ids: pl.fileIds.length ? pl.fileIds : undefined,
      signature: true,
    },
    io: global.__planqIo || null,
    sentVia: `agent:${p.provider || 'unknown'}`.slice(0, 20),
    requireActive: true,
  });
}

async function afterSent(p, pl, r) {
  // 본인에게 앱 알림(종·푸시 — 메일 없음) — 사람 없이 나갔을 때 알아채는 길(Fable B5)
  const app = p.provider === 'anthropic' ? 'Claude' : p.provider === 'openai' ? 'ChatGPT' : p.provider === 'cue_agent' ? 'Cue' : 'AI app';
  const toLine = pl.to.concat(pl.cc).join(', ');
  try {
    const { notify } = require('../../../routes/notifications');
    await notify({
      userId: p.userId, businessId: p.businessId, eventKind: 'mail',
      title: (lang) => (lang === 'en' ? `${app} sent a new mail` : `${app} 가 새 메일을 보냈습니다`),
      body: (lang) => {
        const first = pl.firstTime.length ? (lang === 'en' ? ` · first time to ${pl.firstTime.join(', ')}` : ` · 처음 보내는 주소 ${pl.firstTime.join(', ')}`) : '';
        return `${toLine} · ${pl.subject}${first}`.slice(0, 300);
      },
      link: `/mail?thread=${r.data.thread_id}`,
      entityType: 'email_thread', entityId: r.data.thread_id,
      skipChannels: ['email', 'kakao', 'whatsapp'], suppressEscalation: true,
    });
  } catch (e) { console.warn('[send_mail_draft notify]', e.message); }
  const rejected = Array.isArray(r.data.rejected) ? r.data.rejected : [];
  return {
    mail_sent: { message_id: r.data.message_id, thread_id: r.data.thread_id },
    draft_id: pl.draft.id,
    message_id: r.data.message_id,
    thread_id: r.data.thread_id,
    to: pl.to,
    cc: pl.cc,
    rejected,
    first_time_recipients: pl.firstTime,
    delivery_status: r.data.delivery_status || null,
    suppressed: !!r.data.suppressed,
    url: `${cfg.APP_URL}/mail?thread=${r.data.thread_id}`,
    note: r.data.suppressed
      ? 'Recorded in PlanQ, but this PlanQ server does not send real email (test server). Tell the user it was not actually delivered.'
      : (rejected.length
        ? `Sent from PlanQ, but the mail server refused ${rejected.join(', ')}. Tell the user those did not receive it.`
        : 'Sent from PlanQ. It is in Sent with a "sent via AI app" mark, and the user got a PlanQ notification.'),
  };
}

module.exports = { previewSendMailReply, sendMailReply, planSend, HOURLY_LIMIT, DAILY_LIMIT,
  previewSendMailDraft, sendMailDraft, planSendNew, firstTimeRecipients, agentSentCounts, NEW_HOURLY_LIMIT, NEW_DAILY_LIMIT, NEW_MAX_RECIPIENTS };   // planSend — Cue 에이전트 승인 지문이 «지금 나갈 초안 버전» 을 다시 계산한다(services/cueAgent/runner PINS)
