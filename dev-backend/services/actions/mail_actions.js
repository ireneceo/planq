// 행동 계층 — Q mail 답장 보내기 (2026-12-10 · docs/AGENT_CHAT_SEND_DESIGN.md §5-B, Irene «권고대로»).
//
//   왜 생겼나: 화면 답장 라우트(POST /api/email-threads/:biz/email-threads/:id/messages)의 본문이 라우트 안에 있었다.
//     외부 AI 앱(send_mail_reply)이 «사람이 화면에서 보내는 것과 같은 판정·같은 발송» 으로 보내야 해서 여기로 옮겼다 —
//     세 번째 사본을 만들지 않는다. 라우트는 입력 읽기·HTTP 코드 매핑만 남는다(동작 불변).
//   sendReply(actor, { businessId, threadId, body, io, sentVia })
//     actor = { id, platform_role } (req.user 와 같은 모양) · body = 화면이 보내던 그대로(body_html·to·cc·bcc·attachment_file_ids·account_id·from_alias_id·signature·quote_locale·keep_reply_needed)
//     sentVia = 'agent:<provider>' 면 email_messages.sent_via 에 남긴다(사람 발송은 NULL).
//   resolveAttachments — 화면 답장·새 메일·전달 세 라우트와 같이 쓴다(옛 라우트 파일 안 함수를 그대로 옮김).
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { EmailThread, EmailMessage, EmailAttachment, EmailAccount, File } = require('../../models');
const { sendMail, deliveryFromSendResult } = require('../emailSend');
const { inlineMailTableStyles, inlineMailTextStyles } = require('../emailHtmlInline');
const { buildQuote } = require('../emailQuote');
const { accessibleAccountIds, receivedAddressesOf } = require('../mailIdentity');
const { mergeParticipants, selfEmailsForAccount } = require('../emailAddress');
const { htmlToPreview } = require('../mailThreadRows');
const { broadcastMail } = require('../mailBroadcast');

const fail = (code, http, apiCode) => ({ ok: false, code, http, ...(apiCode ? { apiCode } : {}) });

// 발신 별칭 id 파싱 — **0 은 "계정 주소 명시 선택"이고 미지정이 아니다.** (라우트 파일과 같은 규칙 — 옮겨 온 사본이 아니라 이쪽이 정본)
function parseFromAliasId(body) {
  const v = (body || {}).from_alias_id;
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// 첨부 — ★ 2026-09-27 보내는 사람이 볼 수 있고 밖으로 내보내도 되는 파일만. 하나라도 안 되면 denied(발송 전체 거절).
//   trustedIds 는 전달할 때 **원본 메일의 첨부**(호출부가 그 메일 접근을 이미 확인했다).
const deniedHttp = (code) => (code === 'drive_link_not_allowed' ? 400 : 403);
async function resolveAttachments(fileIds, businessId, user, trustedIds = []) {
  if (!Array.isArray(fileIds) || !fileIds.length) return { atts: [], files: [] };
  const files = await File.findAll({
    where: { id: { [Op.in]: fileIds.map(Number) }, business_id: businessId, deleted_at: null },
  });
  // 드라이브 «원본 연결» — 보낸 그대로 남아야 하는 자리라 거절한다(원본이 바뀌거나 사라지면 무엇을 보냈는지 모르게 된다)
  if (files.some(require('../fileOrigin').isDriveLink)) return { atts: [], files: [], denied: 'drive_link_not_allowed' };
  const trusted = new Set(trustedIds.map(Number));
  const { canUserSeeFile } = require('../../middleware/imageViewer');
  const { blocksExternalShare } = require('../securityLevel');
  for (const f of files) {
    if (trusted.has(Number(f.id))) continue;
    if (!user || !(await canUserSeeFile(user.id, user.platform_role, f)) || blocksExternalShare(f)) return { atts: [], files: [], denied: 'attachment_not_allowed' };
  }
  const atts = files
    .map(f => {
      // 경로 기준은 dev-backend/ — 옛 라우트(routes/)와 같은 곳을 가리키게 두 단계 올라간다
      const abs = path.isAbsolute(f.file_path) ? f.file_path : path.join(__dirname, '..', '..', f.file_path);
      return { filename: f.file_name, path: abs, contentType: f.mime_type || undefined, _exists: fs.existsSync(abs) };
    })
    .filter(a => a._exists)
    .map(({ _exists, ...a }) => a);
  return { atts, files };
}

/**
 * 답장 보내기 — 실패는 { ok:false, code, http, apiCode? } · 성공은 { ok:true, data }.
 *   (화면 라우트가 그대로 HTTP 로 옮기고, AI 도구는 code 를 오류로 옮긴다.)
 */
async function sendReply(actor, opts = {}) {
  const io = opts.io || null;
  // mailBroadcast 는 req 모양을 받는다 — 같은 함수를 쓰려고 io 만 든 껍데기(MCP 프로세스는 remoteIo)
  const ioReq = { app: { get: (k) => (k === 'io' ? io : null) } };
  const businessId = Number(opts.businessId);
  const threadId = Number(opts.threadId);
  const body = opts.body || {};
  const { body_html, to, cc, bcc, attachment_file_ids } = body;
  // ★ 2026-09-10 (Irene): "답변필요에도 답변을 지금 하더라도 남겨놔야 해서 다시 답변을 해야 할
  //   수도 있어. 예를 들면 제가 곧 답변드리겠습니다. 이렇게 보내고 답변 보낼 준비 해야 할 수도."
  //   보낸 것이 **임시 답변**이면 공은 아직 우리에게 있다 → 답변 필요에 남긴다.
  //   기본은 꺼짐이다(체크한 사람만) — 모든 답장이 남으면 목록이 곧 전체 메일이 된다.
  const keepReplyNeeded = body?.keep_reply_needed === true;
  if (!body_html || !String(body_html).trim()) return fail('body_required', 400);

  const acctIds = await accessibleAccountIds(businessId, actor.id);
  const thread = await EmailThread.findOne({
    where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
  });
  if (!thread) return fail('thread_not_found', 404);

  // 보내는 메일함 — 기본은 이 메일이 온 메일함. 화면에서 다른 메일함(회사·개인)을 골랐으면 그 메일함으로 보낸다
  //   (2026-11-04 Irene «답장하기에 보내는 사람에 왜 개인메일만 나와? … 등록된 모든 메일이 보내는 메일로 나와야지»).
  //   고른 메일함도 **내가 볼 수 있는 메일함**(accessibleAccountIds — 남의 개인 메일함 제외)이어야 한다. 미리보기
  //   (mailIdentity.outgoingIdentityFor)와 같은 규칙.
  const askedAccountId = Number(body.account_id) || null;
  if (askedAccountId && !acctIds.includes(askedAccountId)) return fail('forbidden_account', 403);
  const account = await EmailAccount.findOne({ where: { id: askedAccountId || thread.account_id, business_id: businessId } });
  if (!account) return fail('account_not_found', 404);

  // 스레드 메시지 — 스레딩 헤더 + 답장 수신자 결정
  const msgs = await EmailMessage.findAll({
    where: { thread_id: threadId, business_id: businessId },
    order: [['sent_at', 'ASC'], ['id', 'ASC']],
  });
  const lastInbound = [...msgs].reverse().find(m => m.direction === 'inbound');
  const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;

  // 수신자: 명시 to 우선, 없으면 마지막 inbound 발신자.
  //   받은 메일이 없는 대화(우리가 먼저 보내고 아직 답이 없음)면 마지막 보낸 메일의 받는 사람 — 다시 연락하기.
  //   옛 코드는 여기서 recipient_required 400 이라 «답장하기» 가 아무것도 못 보냈다(2026-11-13).
  const lastOutbound = [...msgs].reverse().find(m => m.direction === 'outbound');
  const addrOf = (x) => (typeof x === 'string' ? x : (x && x.email) || '');
  let toList = (Array.isArray(to) && to.length) ? to
    : (lastInbound ? [lastInbound.from_email]
      : (lastOutbound && Array.isArray(lastOutbound.to_emails) ? lastOutbound.to_emails.map(addrOf) : []));
  toList = toList.map(s => String(s || '').trim()).filter(Boolean);
  if (!toList.length) return fail('recipient_required', 400);

  // 제목: Re: 접두 (이미 있으면 그대로)
  //   ★ 공식은 `services/mailIdentity.replySubjectOf` **한 곳** — 미리보기가 같은 것을 부른다.
  //     여기에만 있던 탓에 화면은 제목을 모르고, `detectLang` 이 제목을 ×3 가중해
  //     «미리보기 en / 실발송 ko» 가 났다(Fable 실측).
  const { replySubjectOf } = require('../mailIdentity');
  const subject = replySubjectOf(thread.subject || (lastMsg && lastMsg.subject) || '');

  // RFC 스레딩 헤더
  const inReplyTo = lastMsg ? lastMsg.message_id : null;
  const references = msgs.map(m => m.message_id).filter(Boolean);

  const { atts, files, denied: attDenied } = await resolveAttachments(attachment_file_ids, businessId, actor);
  if (attDenied) return fail(attDenied, deniedHttp(attDenied), attDenied);

  // 이 스레드가 "어느 주소로" 왔는지 — 그 주소로 답한다 (별칭 자동 선택의 근거)
  //   미리보기(services/mailIdentity)와 **같은 함수** — To 먼저, 그다음 Cc.
  let lastInboundTo = null;
  try {
    lastInboundTo = await receivedAddressesOf(thread.id);
  } catch (e) { console.warn('[qmail] lastInboundTo', e.message); }

  // 표 인라인 — 저장본과 발송본 **양쪽**에 같은 값을 쓴다(보낸메일함도 같이 고쳐진다).
  //   우리 에디터가 만든 표(pq-table)만 손댄다 — 전달된 남의 표는 건드리지 않는다.
  const bodyHtmlOut = inlineMailTableStyles(inlineMailTextStyles(body_html));

  // 답장 인용 — 받은 메일을 붙여 수신자가 무슨 메일에 대한 답인지 알게 한다.
  //   **보내는 편지에만** 붙는다(저장본은 인용 없이 기록 — 스레드 화면은 이미 맥락을 보여준다).
  let quote = null;
  try {
    const qSrc = await EmailMessage.findOne({
      where: { thread_id: thread.id, direction: 'inbound' },
      order: [['sent_at', 'DESC']],
      attributes: ['sent_at', 'subject', 'from_name', 'from_email', 'body_html', 'body_text'],
    });
    if (qSrc) {
      // 인용 머리말 언어 — 기본값은 **받은 메일의 언어**다. 영어 고객에게 한국어 머리말이
      //   붙으면 그 자체가 사고라, 'ko' 하드코딩을 쓰지 않는다(#153 detectLang 재사용).
      //   프론트가 quote_locale 을 보내면 그것이 우선(사용자가 답장 언어를 바꾼 경우).
      const { detectLang, cleanVisibleBody } = require('../emailBodyClean');
      const asked = String(body?.quote_locale || '').toLowerCase();
      const locale = (asked === 'en' || asked === 'ko')
        ? asked
        : detectLang(cleanVisibleBody(qSrc.body_text, qSrc.body_html), 'ko', qSrc.subject || '');
      quote = buildQuote({
        date: qSrc.sent_at, fromName: qSrc.from_name, fromEmail: qSrc.from_email,
        bodyHtml: qSrc.body_html, bodyText: qSrc.body_text,
        locale: locale === 'en' ? 'en' : 'ko',
        timeZone: await require('../emailQuote').senderTimeZone(actor.id, businessId),   // 보내는 사람 시간대(서울 고정이던 것)
      });
    }
  } catch (e) { console.warn('[qmail] buildQuote', e.message); }

  // 발송 (실패 시 502 — outbound row 안 만듦. 프론트는 작성 내용 유지)
  let sendResult;
  try {
    sendResult = await sendMail(account, {
      // 언어 판정 원천 — **사용자가 쓴 답장 본문만**(인용문·원문 제외)
      langHtml: String(body_html || ''),
      to: toList, cc, bcc, subject, html: bodyHtmlOut, quote,
      inReplyTo, references, attachments: atts,
      // 발신 주소 — 사용자가 고른 별칭이 있으면 그것, 없으면 "이 메일이 온 주소" 로 답한다.
      //   다른 도메인 주소로 답장이 나가면 사고다 (Send-as: docs/MAIL_ALIAS_AND_VOICE_DESIGN.md §A-4).
      fromAliasId: parseFromAliasId(body),
      replyToAddresses: lastInboundTo,
      // #262 — 이 발송만 서명 끄기. 계정 설정(signature_enabled)은 건드리지 않는다.
      signature: body.signature !== false,
      // #378 — 본문 이미지 권한 검사에 쓴다(타 멤버 개인 파일이 실려 나가지 않도록).
      senderUserId: actor.id,
    });
  } catch (e) {
    console.error('[qmail] reply send failed:', e.message);
    // ★ #378 — 본문 이미지 문제는 **사용자가 고칠 수 있는** 오류다(보안등급·용량·바이트 없음).
    //   502 로 뭉뚱그리면 "서버 탓" 으로 읽혀 무엇을 고쳐야 할지 알 수 없다.
    if (e.code && String(e.code).startsWith('mail_image_')) {
      return fail(e.code, 400);
    }
    return fail(`send_failed: ${e.message}`, 502);
  }

  const now = new Date();
  const preview = htmlToPreview(body_html);
  const delivery = deliveryFromSendResult(sendResult);

  const outMsg = await EmailMessage.create({
    thread_id: threadId,
    business_id: businessId,
    direction: 'outbound',
    message_id: sendResult.messageId || `<planq-${threadId}-${now.getTime()}@planq>`,
    in_reply_to: inReplyTo,
    references_chain: references.join(' ') || null,
    // 실제 나간 주소를 기록한다 — account.email 하드코딩이면 별칭으로 보낸 메일도
    //   보낸메일함엔 계정 주소로 남아 "표시 ≠ 실발신" 이 된다.
    from_email: sendResult.fromEmail || account.email,
    from_name: sendResult.fromName || account.display_name || null,
    to_emails: toList,
    cc_emails: (Array.isArray(cc) && cc.length) ? cc : null,
    bcc_emails: (Array.isArray(bcc) && bcc.length) ? bcc : null,
    subject,
    body_html: bodyHtmlOut,
    body_text: preview,
    sent_by_user_id: actor.id,
    // AI 앱이 보낸 답장 — 화면 «… 로 보냄» 표시·감사의 근거(사람 발송은 NULL)
    sent_via: opts.sentVia || null,
    is_read: true,
    ...delivery,
    sent_at: now,
  });

  for (const f of files) {
    await EmailAttachment.create({
      message_id: outMsg.id,
      file_id: f.id,
      filename: f.file_name,
      mime_type: f.mime_type || null,
      size_bytes: f.file_size || null,
    });
  }

  // 답장 했으니 reply_needed 해제 + uncertain → open
  // #200 — reason 을 null 로 지우면 재판정(retriage-mail.js)의 제외 필터를 그대로 통과해
  //   **이미 답장한 스레드가 답변 필요로 되살아났다**(운영 189 의 reason 진동이 물증).
  //   'replied' 로 박제한다. 새 inbound 가 오면 threadFieldsForInbound 가 'inbound' 로 덮어
  //   재점등은 정상 작동한다.
  // #200(b') — 발송 수신자도 스레드 참여자다. 여태 outbound 경로가 participants 를
  //   전혀 안 써서, 내가 먼저 보낸 스레드는 상대가 답장해도 findOrCreateThread 의
  //   "제목+참여자" 매칭이 실패해 새 스레드로 쪼개졌다.
  const replySelfEmails = await selfEmailsForAccount(account);
  const nextParticipants = mergeParticipants(
    thread.participants,
    [...toList, ...(Array.isArray(cc) ? cc : [])],
    { excludeEmails: replySelfEmails },
  );

  await thread.update({
    // 임시 답변이면 답변 필요를 **끄지 않는다.** reason 을 'holding' 으로 박아 두면
    //   ① 재판정(scripts/retriage-mail.js)이 건드리지 않고(사용자의 판단이다)
    //   ② 목록이 "왜 아직 남아 있는지" 를 말할 수 있다(임시답변 칩).
    reply_needed: keepReplyNeeded,
    reply_needed_reason: keepReplyNeeded ? 'holding' : 'replied',
    last_message_at: now,
    last_message_direction: 'outbound',
    last_message_preview: preview,
    message_count: (thread.message_count || 0) + 1,
    participants: nextParticipants,
    ...(thread.status === 'uncertain' ? { status: 'open' } : {}),
  });

  // 반대 신호 — 사람이 직접 답장한 발신자는 "답장 불필요" 규칙에서 즉시 빼준다.
  //   (학습된 규칙보다 실제 대응이 강한 신호. 안 그러면 시스템이 계속 그 사람 메일을 숨긴다)
  try {
    const rules = require('../mailSenderRules');
    const removed = await rules.onReplySent({ businessId, toEmails: toList });
    // 누가 답장해서 어느 규칙이 풀렸는지 감사에 남긴다 — 규칙 지우기는 대표·관리자 몫이라(D71 C) 자동 해제의 흔적이 있어야 한다(Fable 비차단 N2)
    if (removed.removed > 0) require('../auditService').createAuditLog({ userId: actor.id, businessId, action: 'mail_rule.auto_release_on_reply', targetType: 'email_thread', targetId: threadId, oldValue: { rules: removed.rules }, newValue: { removed: removed.removed, restored: removed.restored } });
  } catch (e) { console.warn('[mailSenderRules reply]', e.message); }

  // 답변 업무(services/mailReplyTask) — 담당자가 답장하면 완료 · 남이 답했으면 댓글. 임시 답변은 건드리지 않는다.
  //   스레드가 위에서 «답했음» 으로 바뀐 것과 같은 기준이다(발송 정지 서버도 스레드는 답했음으로 본다).
  //   메일은 이미 처리됐다 — 이 훅의 실패가 답장 응답을 바꾸지 않는다(Fable C5).
  try {
    await require('../mailReplyTask').onReplySent({ thread, senderUserId: actor.id, sentAt: now, keepReplyNeeded });
  } catch (e) { console.warn('[mailReplyTask reply]', e.message); }

  if (thread.project_id) require('../mailLink').signalProjectHistory(io, thread.project_id);
  broadcastMail(ioReq, businessId, 'mail:updated', {
    thread_id: threadId,
    reply_needed: keepReplyNeeded,
    reply_needed_reason: keepReplyNeeded ? 'holding' : 'replied',
    last_message_at: now,
    last_message_direction: 'outbound',
    last_message_preview: preview,
  });

  return { ok: true, data: {
    id: outMsg.id,
    thread_id: threadId,
    direction: 'outbound',
    message_id: outMsg.message_id,
    delivery_status: delivery.delivery_status,
    delivery_error: delivery.delivery_error,
    suppressed: !!sendResult.suppressed,   // 프론트가 "실제 발송 안 됨" 안내를 띄우는 근거
    sent_at: now,
    rejected: sendResult.rejected,
  } };
}

// ─── 새 메일 보내기 (2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md §5) ───
//   화면 POST /:biz/email-compose 본문을 옮겼다(라우트는 입력·HTTP 코드만 — 동작 불변). AI 앱 send_mail_draft 도 이 함수를 쓴다.
//   sendCompose(actor, { businessId, body, io, sentVia, requireActive })
//     body = 화면이 보내던 그대로(account_id·to·cc·bcc·subject·body_html·attachment_file_ids·from_alias_id·signature)
//     requireActive — AI 길은 꺼진 메일함으로 보내지 않는다(화면은 종전대로).
async function sendCompose(actor, opts = {}) {
  const io = opts.io || null;
  const ioReq = { app: { get: (k) => (k === 'io' ? io : null) } };
  const businessId = Number(opts.businessId);
  const body = opts.body || {};
  const { account_id, to, cc, bcc, subject, body_html, attachment_file_ids } = body;
  if (!body_html || !String(body_html).trim()) return fail('body_required', 400);
  const toList = (Array.isArray(to) ? to : [to]).map(s => String(s || '').trim()).filter(Boolean);
  if (!toList.length) return fail('recipient_required', 400);

  // 발신 계정 — 본인이 접근 가능한 계정만 (개인 메일 격리 동일 적용)
  const acctIds = await accessibleAccountIds(businessId, actor.id);
  const accId = Number(account_id);
  if (!acctIds.includes(accId)) return fail('account_not_accessible', 403);
  const account = await EmailAccount.findOne({ where: { id: accId, business_id: businessId } });
  if (!account) return fail('account_not_found', 404);
  if (opts.requireActive && account.is_active === false) return fail('account_inactive', 403);

  const { atts, files, denied: attDenied } = await resolveAttachments(attachment_file_ids, businessId, actor);
  if (attDenied) return fail(attDenied, deniedHttp(attDenied), attDenied);
  const subj = String(subject || '').trim() || '(제목 없음)';
  const bodyHtmlOut2 = inlineMailTableStyles(inlineMailTextStyles(body_html));

  let sendResult;
  try {
    // 표 인라인 — 저장본과 발송본에 같은 값 (전달은 인용을 붙이지 않는다: 원문이 이미 본문에 있다)
    sendResult = await sendMail(account, { to: toList, cc, bcc, subject: subj, html: bodyHtmlOut2, attachments: atts, fromAliasId: parseFromAliasId(body), signature: body.signature !== false, senderUserId: actor.id, langHtml: String(body_html || ''),
      // ★ 제목도 **사용자가 쓴 것만**. 서버 기본값('(제목 없음)'·'Fwd: 원제목')은 판정에서 뺀다 —
      //   detectLang 이 제목을 ×3 가중해서, 빈 제목의 짧은 영어 메일이 한국어로 뒤집혔다.
      langSubject: String(subject || '') });
  } catch (e) {
    console.error('[qmail] compose send failed:', e.message);
    // ★ #378 — 본문 이미지 문제는 **사용자가 고칠 수 있는** 오류다(보안등급·용량·바이트 없음).
    //   502 로 뭉뚱그리면 "서버 탓" 으로 읽혀 무엇을 고쳐야 할지 알 수 없다.
    if (e.code && String(e.code).startsWith('mail_image_')) return fail(e.code, 400);
    return fail(`send_failed: ${e.message}`, 502);
  }

  const now = new Date();
  const preview = htmlToPreview(body_html);
  // #200(b') — 새 스레드도 처음부터 참여자를 갖는다. 이게 비어 있으면 상대 답장이
  //   헤더 없이 올 때 같은 제목 스레드로 못 붙는다.
  const composeParticipants = mergeParticipants(
    [],
    [...toList, ...(Array.isArray(cc) ? cc : [])],
    { excludeEmails: await selfEmailsForAccount(account) },
  );
  const thread = await EmailThread.create({
    business_id: businessId, account_id: accId, subject: subj, status: 'open',
    reply_needed: false, message_count: 1, unread_count: 0,
    last_message_at: now, last_message_direction: 'outbound', last_message_preview: preview,
    participants: composeParticipants,
  });
  // 고객·프로젝트 연결 — **우리가 보낸 메일도 걸어야 한다.** 술어는 services/mailLink.js 하나(받은 메일 경로와 같은 함수).
  try {
    await require('../mailLink').linkThread(thread, { addresses: [...toList, ...(Array.isArray(cc) ? cc : [])] });
  } catch (e) { console.warn('[mail/compose] linkThread', e.message); }
  const outMsg = await EmailMessage.create({
    thread_id: thread.id, business_id: businessId, direction: 'outbound',
    message_id: sendResult.messageId || `<planq-compose-${thread.id}-${now.getTime()}@planq>`,
    from_email: sendResult.fromEmail || account.email, from_name: sendResult.fromName || account.display_name || null,
    to_emails: toList,
    cc_emails: (Array.isArray(cc) && cc.length) ? cc : null,
    bcc_emails: (Array.isArray(bcc) && bcc.length) ? bcc : null,
    subject: subj, body_html: bodyHtmlOut2, body_text: preview,
    sent_by_user_id: actor.id, is_read: true, ...deliveryFromSendResult(sendResult), sent_at: now,
    ...(opts.sentVia ? { sent_via: String(opts.sentVia).slice(0, 20) } : {}),
  });
  for (const f of files) {
    await EmailAttachment.create({ message_id: outMsg.id, file_id: f.id, filename: f.file_name, mime_type: f.mime_type || null, size_bytes: f.file_size || null });
  }
  broadcastMail(ioReq, businessId, 'mail:new', { thread_id: thread.id });
  if (thread.project_id) require('../mailLink').signalProjectHistory(io, thread.project_id);
  return { ok: true, data: {
    id: thread.id, thread_id: thread.id, message_id: outMsg.id, rejected: sendResult.rejected,
    delivery_status: outMsg.delivery_status, suppressed: !!sendResult.suppressed,
  } };
}

module.exports = { sendReply, sendCompose, resolveAttachments, parseFromAliasId };
