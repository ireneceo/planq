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

async function sentCount(p, sinceMs) {
  const { EmailMessage } = require('../../../models');
  return EmailMessage.count({
    where: {
      business_id: p.businessId, sent_by_user_id: p.userId, direction: 'outbound',
      sent_via: { [Op.like]: 'agent:%' }, sent_at: { [Op.gte]: new Date(Date.now() - sinceMs) },
    },
  });
}

async function assertUnderLimits(p) {
  if ((await sentCount(p, 3600 * 1000)) >= HOURLY_LIMIT) {
    throw err('RATE_LIMITED', 'mail_send_hourly_limit', { limit: HOURLY_LIMIT, retry_after_sec: 900, hint: `AI apps can send at most ${HOURLY_LIMIT} mail replies per hour for this user. The draft stays in PlanQ; the user can send it there.` });
  }
  if ((await sentCount(p, 24 * 3600 * 1000)) >= DAILY_LIMIT) {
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

module.exports = { previewSendMailReply, sendMailReply, planSend, HOURLY_LIMIT, DAILY_LIMIT };   // planSend — Cue 에이전트 승인 지문이 «지금 나갈 초안 버전» 을 다시 계산한다(services/cueAgent/runner PINS)
