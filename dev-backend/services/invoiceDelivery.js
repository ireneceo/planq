// cronalive-exempt: sweepStaleDeliveries 는 멈춘 «보내는 중» 표시만 되돌린다 — 발송 없음
// 청구서 발송(채팅 카드 · 이메일) — **응답 뒤 백그라운드**에서 돈다.
//
// 왜 분리했나 (운영 신고 2026-09-03, Irene: "발송 누르면 계속 로딩되고 있어"):
//   여태 /send 라우트가 PDF 생성과 SMTP 발송을 **await** 했다. 실측 —
//     PDF 2.6초 + SMTP 타임아웃(connection 10s · greeting 10s · socket 30s)
//   메일 서버가 느리면 사용자는 30~50초를 빈 화면 앞에서 기다린다. 그 사이 상태는 이미
//   'sent' 로 커밋돼 있으므로, **기다릴 이유가 없는 대기**였다.
//
// 그래서: 상태 전이는 트랜잭션 안에서 끝내고 즉시 응답한다. 발송은 여기서 한다.
//   진행 상태는 invoice.meta.email_delivery / chat_delivery 에 남고, 매 전이마다
//   invoice:updated 를 broadcast 해서 목록·상세가 저절로 갱신된다(CLAUDE.md §16).
//
// ★ 상태값을 늘리면 읽는 곳을 전수로 고친다(CLAUDE.md 상태값 규약).
//   여기 status 는 queued | sending | sent | failed | skipped 다섯이다.
//   프론트는 utils/invoiceDelivery.ts 의 같은 목록을 쓴다 — 값이 갈라지면 화면이 조용히 빈다.
// platformroom-exempt: 청구 고객의 고객방(channel_type 'customer')만 찾는다 — PlanQ 안내방은 고객방이 아니다
const { Op } = require('sequelize');
const { Invoice, InvoiceInstallment, Post, Client, Business, User, Conversation, Message } = require('../models');

const DELIVERY_STATUSES = ['queued', 'sending', 'sent', 'failed', 'skipped'];
// 이 시간을 넘겨도 'sending' 이면 프로세스가 죽은 것이다 — 스위퍼가 failed 로 내린다.
const STALE_MS = 10 * 60 * 1000;

// ★ Sequelize 는 JSON 컬럼의 in-place 변형을 감지하지 못한다 — 새 객체로 갈아끼워야 저장된다
//   (memory feedback_sequelize_json_inplace_mutation). 여기서 한 번만 처리한다.
async function patchMeta(invoiceId, patch) {
  const inv = await Invoice.findByPk(invoiceId, { attributes: ['id', 'meta'] });
  if (!inv) return null;
  const next = { ...(inv.meta || {}), ...patch };
  await Invoice.update({ meta: next }, { where: { id: invoiceId } });
  return next;
}

async function broadcast(io, invoiceId) {
  if (!io) return;
  try {
    const fresh = await Invoice.findByPk(invoiceId, {
      include: [
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status'], required: false },
      ],
    });
    if (fresh?.business_id) io.to(`business:${fresh.business_id}`).emit('invoice:updated', { id: fresh.id, business_id: fresh.business_id, status: fresh.status ?? null });
  } catch (e) { console.warn('[invoiceDelivery broadcast]', e.message); }
}

// 받는 사람 결정 — services/invoiceRecipient 한 벌(등록 고객이면 지금 고객 주소가 먼저, 청구서에 적힌 주소는 빈자리만).
//   옛 순서(청구서 주소 먼저)는 발행 창이 고객 주소를 복사해 둔 탓에, Q sale 에서 메일을 고쳐도 옛 주소로 갔다.
async function resolveRecipient(invoice) {
  return require('./invoiceRecipient').recipientEmailOf(invoice);
}

// ── 채팅 카드 ────────────────────────────────────────────────────────
/**
 * 청구서 카드를 둘 대화방 — 화면의 «어디로 가나» 표시(GET find-conversation)와 실제 배달이 **이 함수 하나**를 쓴다.
 *   프로젝트 청구 → 그 프로젝트에서 **이 청구 고객의** 채널(프로젝트 × 고객, 2026-10-07 Fable B 판정 7).
 *   ★ 다른 고객의 방으로 «대신» 보내지 않는다 — 전에는 프로젝트의 첫 고객 채널로 보내서 고객사가 둘인 프로젝트
 *   (운영 K-DINE)에서 Kate 의 청구서가 Aidan 에게도 보였다. 없으면 그 고객의 단독 방, 그래도 없으면 null.
 */
async function chatTargetFor(invoice) {
  return (await chatTargetWithReason(invoice)).conversation;
}

/**
 * 같은 판정 + 이유. ★ 2026-12-14 (docs/CUSTOMER_ROOM_CREATION_DESIGN.md §3) — 고객방을 사람이 골라 합칠 수 있게 되면서
 *   **«그 고객만 있는 방»** 에만 저절로 간다(다른 고객이 참여한 방이면 후보에서 뺀다 · 게스트 링크 방문자는 세지 않는다).
 *   다 빠지면 null + reason 'room_shared'(메일은 그대로 나간다). 공용 방에 올리는 것은 «다시 올리기» 에서 사람이 고를 때만.
 * @returns {Promise<{ conversation: object|null, reason: null|'no_conversation'|'room_shared' }>}
 */
async function chatTargetWithReason({ business_id: businessId, project_id: projectId, client_id: clientId }) {
  const pch = require('./project_channel');
  const { ProjectClient, Client } = require('../models');
  let cid = clientId || null;
  if (!cid && projectId) {
    const rows = await ProjectClient.findAll({ where: { project_id: projectId, client_id: { [Op.ne]: null } }, attributes: ['client_id'] });
    const set = [...new Set(rows.map((r) => r.client_id))];
    if (set.length === 1) cid = set[0];
  }
  const candidates = [];
  if (projectId) {
    const cv = await pch.customerChannelForClient({ businessId, projectId, clientId });
    if (cv) candidates.push(cv);
  }
  if (cid) {
    const cv = await Conversation.findOne({ where: { business_id: businessId, client_id: cid, channel_type: 'customer', project_id: null }, order: [['last_message_at', 'DESC']] });
    if (cv) candidates.push(cv);
  }
  if (!candidates.length) return { conversation: null, reason: 'no_conversation' };
  // 이 고객의 계정들 — 고객 행의 계정 + 프로젝트 고객 행의 연락 계정
  const own = new Set();
  if (cid) {
    const cl = await Client.findOne({ where: { id: cid, business_id: businessId }, attributes: ['user_id'] });
    if (cl?.user_id) own.add(Number(cl.user_id));
    const pcs = await ProjectClient.findAll({ where: { client_id: cid, contact_user_id: { [Op.ne]: null } }, attributes: ['contact_user_id'] });
    for (const r of pcs) own.add(Number(r.contact_user_id));
  }
  for (const cv of candidates) {
    if (!(await pch.hasClientParticipant(cv.id, { exceptUserIds: [...own] }))) return { conversation: cv, reason: null };
  }
  return { conversation: null, reason: 'room_shared' };
}

async function deliverChat({ invoice, actorUserId, message, shareUrl, io, conversationId = null }) {
  if (!(invoice.project_id || invoice.client_id)) return { status: 'skipped', reason: 'no_target' };
  // conversationId — 사람이 «다시 올리기» 에서 고른 방(routes/invoice_chat.js 가 이미 검사·확인함). 자동 발송·cron 은 넘기지 않는다.
  const picked = conversationId
    ? await Conversation.findOne({ where: { id: conversationId, business_id: invoice.business_id, channel_type: 'customer', archived_at: null } })
    : null;
  const { conversation: conv, reason: why } = picked ? { conversation: picked, reason: null } : await chatTargetWithReason(invoice);
  if (!conv) return { status: 'failed', reason: why || 'no_conversation' };

  const userMessage = String(message || '').slice(0, 1000);
  // 카드 대체 글(목록 미리보기·푸시) — 고객이 받을 언어(메일·PDF 와 같은 판정 services/invoiceLang)
  const tag = (await require('./invoiceLang').invoiceLangOf(invoice)) === 'en' ? '[Invoice]' : '[청구서]';
  const fallback = userMessage
    ? `${tag} ${invoice.invoice_number} · ${invoice.title} — ${userMessage}`
    : `${tag} ${invoice.invoice_number} · ${invoice.title}`;
  const msg = await Message.create({
    conversation_id: conv.id,
    sender_id: actorUserId,
    content: fallback,
    kind: 'card',
    meta: {
      card_type: 'invoice', invoice_id: invoice.id, invoice_number: invoice.invoice_number,
      share_token: invoice.share_token, share_url: shareUrl, title: invoice.title,
      total: Number(invoice.grand_total || 0), currency: invoice.currency,
      installment_mode: invoice.installment_mode,
      // 지금 상태 그대로 — 발행 순간엔 늘 sent 였지만, 이미 나간 청구서를 고객 방에 «다시 올리기»(routes/invoice_chat.js)는
      //   결제 완료·일부 결제 건도 카드로 만든다. sent 로 박으면 결제 끝난 건이 «결제 요청» 으로 보였다(Fable 완료 검증 2026-12-01).
      status: invoice.status, paid_at: invoice.paid_at || null,
      last_notify_at: null, last_notify_installment_id: null, note: userMessage || null,
    },
  });
  await conv.update({ last_message_at: new Date() });
  // 열어 보기만 하던 사람이 청구서 카드를 올리면 참여자다(2026-10-15 Fable A).
  if (actorUserId) await require('./convParticipants').promoteSpeaker(conv.id, actorUserId, { io });

  try {
    const full = await Message.findByPk(msg.id, { include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized'] }] });
    const fullJson = full.toJSON();
    try { const { applyMemberDisplayNameOne } = require('./displayName'); await applyMemberDisplayNameOne(fullJson, conv.business_id, ['sender']); } catch { /* best-effort */ }
    if (io) {
      io.to(`conv:${conv.id}`).emit('message:new', fullJson);
      require('./convBroadcast').emitConvWide(io, conv, 'message:new', fullJson).catch(() => {});
    }
  } catch (bErr) { console.warn('[invoiceDelivery chat broadcast]', bErr.message); }

  // 알림 fan-out — 누락하면 OS push 가 영영 0 이다 (CLAUDE.md §13)
  try {
    const { ConversationParticipant } = require('../models');
    const parts = await ConversationParticipant.findAll({ where: { conversation_id: conv.id }, attributes: ['user_id'] });
    const targetIds = parts.map((p) => p.user_id).filter((uid) => uid && uid !== actorUserId);
    if (targetIds.length) {
      const { notifyMany } = require('../routes/notifications');
      const biz = await Business.findByPk(conv.business_id, { attributes: ['name', 'brand_name'] }).catch(() => null);
      // ★ 청구를 받은 고객 본인은 여기서 알리지 않는다 — `notifyPayer` 가 발송이 다 끝난 뒤 **한 번** 알린다
      //   (2026-10-15 Fable 결정 P2·P3: 채팅+메일이면 알림 메일과 청구서 메일 두 통, 메일만이면 앱 알림 0 이었다).
      //   여기서는 카드가 놓인 대화방의 나머지 참여자(팀)만 그 대화방으로.
      const payerUserId = await payerUserIdOf(invoice);
      const otherIds = await require('./convReadAccess').openRecipients(conv, targetIds.filter((uid) => Number(uid) !== payerUserId));   // 지금 이 방을 못 보는 고객은 뺀다
      if (otherIds.length) {
        await notifyMany({
          userIds: otherIds,
          businessId: conv.business_id,
          eventKind: 'message',
          titleSpec: { feature: 'bill', action: 'bill_invoice_sent', subject: invoice.invoice_number },
          body: invoiceBody(invoice),
          workspaceName: biz?.brand_name || biz?.name || null,
          link: `/talk?conv=${conv.id}`,
          // 대화방 소속을 밝힌다 — 없으면 알림 끈 방에도 청구서 카드 알림이 갔다(docs/QTALK_MUTE_DESIGN.md §3-3).
          entityType: 'conversation', entityId: conv.id,
        });
      }
    }
  } catch (nErr) { console.warn('[invoiceDelivery chat notify]', nErr.message); }

  return { status: 'sent', conversation_id: conv.id, message_id: msg.id, title: conv.title || null };
}

// 청구를 받은 고객 본인 — invoice.client_id 의 활성 Client.user_id (auth-check 의 고객 술어와 같다).
async function payerUserIdOf(invoice) {
  if (!invoice.client_id) return null;
  const payer = await Client.findOne({ where: { id: invoice.client_id, status: 'active' }, attributes: ['user_id'] }).catch(() => null);
  return payer?.user_id ? Number(payer.user_id) : null;
}

// 알림 본문 — 받는 사람 언어로(notify 가 함수형 body 를 수신자 언어로 부른다).
function invoiceBody(invoice) {
  return (lang) => (lang === 'en'
    ? `${invoice.title ? `${invoice.title} — ` : ''}You have a new invoice.`
    : `${invoice.title || ''} 청구서가 도착했습니다.`);
}

/**
 * 고객 본인 알림 — **발송 1건에 정확히 1회**, 채팅·메일 어느 쪽으로 보냈든(2026-10-15 Fable 결정 P2·P3).
 *   · 채널 결과에 걸지 않는다 — 청구서는 이미 sent 로 «받은 청구서» 에 있고, 메일이 실패했을수록 이 알림이 유일한 길이다.
 *   · 앱 안 + 푸시만. 메일은 deliverEmail 만 보낸다(이메일을 안 고른 선택을 알림 메일로 뒤집지 않는다) —
 *     5분 뒤 미읽음 재알림 메일도 끈다(suppressEscalation).
 *   · eventKind 'invoice' — 고객의 «청구» 알림 설정이 먹게(대화방 알림 'message' 와 따로).
 */
async function notifyPayer({ invoice, actorUserId }) {
  const payerUserId = await payerUserIdOf(invoice);
  if (!payerUserId || payerUserId === Number(actorUserId)) return { notified: false };
  const { notify } = require('../routes/notifications');
  const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] }).catch(() => null);
  await notify({
    userId: payerUserId,
    businessId: invoice.business_id,
    eventKind: 'invoice',
    titleSpec: { feature: 'bill', action: 'bill_invoice_sent', subject: invoice.invoice_number },
    body: invoiceBody(invoice),
    workspaceName: biz?.brand_name || biz?.name || null,
    link: `/bills?tab=invoices&invoice=${invoice.id}`,
    entityType: 'invoice',
    entityId: invoice.id,
    actorUserId,
    skipChannels: ['email'],
    suppressEscalation: true,
  });
  return { notified: true, user_id: payerUserId };
}

// ── 이메일 ──────────────────────────────────────────────────────────
//   to 를 지정하면 그 주소로 보낸다(미리보기: 본인에게). 없으면 고객 주소를 찾는다.
//   ★ 참조(cc)는 고객에게 보내는 길에서만 — 미리보기(forcedTo · audience 'self')는 **참조 없음**을 코드로 못박는다.
//     안 그러면 «나에게 미리보기» 가 아직 안 보낸 초안을 고객 회계 담당에게 보낸다(Fable 2026-12-03 ②).
async function deliverEmail({ invoice, actorUserId, message, shareUrl, to: forcedTo, audience }) {
  const { sendInvoiceEmail } = require('./emailService');
  const { payerCodeOf, receiptKindOf } = require('./receiptsDue');
  const toCustomer = audience === 'customer' && !forcedTo;
  const targets = toCustomer ? await require('./invoiceRecipient').mailTargetsOf(invoice) : { to: forcedTo, cc: [] };
  const recipient = targets.to;
  if (!recipient) return { status: 'failed', reason: 'no_recipient_email' };

  const business = await Business.findByPk(invoice.business_id, {
    attributes: ['name', 'brand_name', 'mail_from_name', 'mail_reply_to'],
  });
  const sender = await User.findByPk(actorUserId, { attributes: ['name'] });
  const { getMemberDisplayName } = require('./displayName');
  const senderDisp = await getMemberDisplayName(invoice.business_id, actorUserId, sender?.name);

  // PDF 첨부는 best-effort — 실패해도 메일 자체는 나간다
  let attachments = null;
  try {
    const { buildInvoicePdf } = require('./invoicePdf');
    const { pdf } = await buildInvoicePdf(invoice.id);
    attachments = [{ filename: `${invoice.invoice_number || 'invoice'}.pdf`, content: pdf, contentType: 'application/pdf' }];
  } catch (pdfErr) { console.warn('[invoiceDelivery] PDF attach failed:', pdfErr.message); }

  // ★ Client 가 include 안 된 경로가 있다 — invoice.Client 만 믿으면 입금 코드가 조용히 빈다
  const mailClient = invoice.Client || (invoice.client_id ? await Client.findByPk(invoice.client_id) : null);
  await require('./receiptCountry').attachSellerCountry(invoice);
  const res = await sendInvoiceEmail({
    lang: await require('./invoiceLang').invoiceLangOf(invoice),   // 미리보기도 고객이 받을 언어로
    payerCode: payerCodeOf(invoice, mailClient),
    willIssueTax: receiptKindOf(invoice, mailClient) === 'tax' && invoice.tax_invoice_status !== 'issued',
    to: recipient,
    cc: targets.cc,
    businessId: invoice.business_id,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoice_number,
    title: invoice.title,
    total: Number(invoice.grand_total || 0),
    currency: invoice.currency,
    dueDate: invoice.due_date,
    senderName: senderDisp.name || '',
    ...require('./workspaceSender').workspaceSender(business),
    message: String(message || '').slice(0, 1000) || null,
    shareUrl,
    attachments,
  });
  // 실패에도 pdf_attached 를 남긴다 — "메일이 안 갔다" 와 "PDF 를 못 만들었다" 는 다른 사고다.
  //   참조는 실제로 실은 것(cc)과 막혀 뺀 것(cc_dropped)을 같이 남긴다 — 상세 발송 칩·이력이 읽는다.
  const ccInfo = { cc: res.cc || [], ...(res.cc_dropped && res.cc_dropped.length ? { cc_dropped: res.cc_dropped } : {}) };
  return res.status === 'sent'
    ? { status: 'sent', to: recipient, ...ccInfo, pdf_attached: !!attachments }
    : { status: 'failed', to: recipient, ...ccInfo, reason: 'smtp_rejected', pdf_attached: !!attachments };
}

/**
 * 발송을 백그라운드로 돌린다. **await 하지 말 것** — 그러면 분리한 의미가 없다.
 * 진행 상태는 invoice.meta 에 남고 매 전이마다 broadcast 된다.
 */
// notifyPayer:false — 고객 방에 카드를 **다시** 올릴 때(이미 채팅 카드가 나간 청구서). 고객 본인 알림은 첫 채팅 발송 때만(2026-12-01 Fable 권고).
function queueDelivery({ invoiceId, actorUserId, sendChat, sendEmail, message, shareUrl, io, emailTo = null, audience, notifyPayer: shouldNotifyPayer = true, chatConversationId = null }) {
  // 누구에게 가는 발송인가 — 라우트가 정한다. 'self'(미리보기)면 고객에게 알리지 않는다.
  //   기본값을 두지 않는다: 새 호출부가 빠뜨리면 조용히 고객에게 알림이 가는 대신 여기서 멈춘다.
  if (audience !== 'customer' && audience !== 'self') throw new Error('queueDelivery: audience must be customer|self');
  const now = new Date().toISOString();
  const initial = {};
  if (sendChat) initial.chat_delivery = { status: 'queued', queued_at: now };
  if (sendEmail) initial.email_delivery = { status: 'queued', queued_at: now };
  // 상세의 발송 칩은 «이번 발송» 을 보여 준다 — 고객에게 다시 보낼 때 이번에 안 쓰는 채널의 지난 결과는 지운다.
  //   재발송(메일만)인데 첫 발송의 «채팅 · 실패 · 연결된 대화방이 없습니다» 가 그대로 남아 이번 일처럼 보였다(Irene 10-29).
  //   지난 결과는 이력(billEvents 'delivered')에 남아 있다. 미리보기(self)는 고객 발송이 아니라 손대지 않는다.
  if (audience === 'customer') {
    if (!sendChat) initial.chat_delivery = null;
    if (!sendEmail) initial.email_delivery = null;
  }
  // 큐 표시는 응답 전에 남긴다 — 사용자가 즉시 "보내는 중" 을 본다
  const started = patchMeta(invoiceId, initial);

  setImmediate(async () => {
    await started.catch(() => null);
    let invoice;
    try {
      invoice = await Invoice.findByPk(invoiceId, { include: [{ model: Client, required: false }] });
      if (!invoice) return;
    } catch (e) { console.warn('[invoiceDelivery load]', e.message); return; }

    const patch = {};
    if (sendChat) {
      await patchMeta(invoiceId, { chat_delivery: { status: 'sending', queued_at: now } });
      await broadcast(io, invoiceId);
      try {
        patch.chat_delivery = { ...(await deliverChat({ invoice, actorUserId, message, shareUrl, io, conversationId: chatConversationId })), finished_at: new Date().toISOString() };
      } catch (e) {
        patch.chat_delivery = { status: 'failed', reason: e.message, finished_at: new Date().toISOString() };
      }
    }
    if (sendEmail) {
      await patchMeta(invoiceId, { email_delivery: { status: 'sending', queued_at: now } });
      await broadcast(io, invoiceId);
      try {
        patch.email_delivery = { ...(await deliverEmail({ invoice, actorUserId, message, shareUrl, to: emailTo, audience })), finished_at: new Date().toISOString() };
      } catch (e) {
        patch.email_delivery = { status: 'failed', reason: e.message, finished_at: new Date().toISOString() };
      }
    }
    await patchMeta(invoiceId, patch);
    await broadcast(io, invoiceId);

    if (audience === 'customer' && shouldNotifyPayer) {
      try { await notifyPayer({ invoice, actorUserId }); }
      catch (e) { console.warn('[invoiceDelivery payer notify]', e.message); }
    }

    // 이력 — 무엇이 어디로 나갔는지는 화면 상태와 별개로 남긴다
    try {
      const { logBillEvent } = require('./billEvents');
      await logBillEvent('invoice', invoiceId, 'delivered', {
        actorUserId,
        detail: {
          chat: patch.chat_delivery?.status || null,
          email: patch.email_delivery?.status || null,
          email_to: patch.email_delivery?.to || null,
          email_cc: patch.email_delivery?.cc && patch.email_delivery.cc.length ? patch.email_delivery.cc : null,
          chat_conversation_id: patch.chat_delivery?.conversation_id || null,
        },
      });
    } catch (e) { console.warn('[invoiceDelivery billEvent]', e.message); }
  });

  return { queued: true, chat: !!sendChat, email: !!sendEmail };
}

/**
 * 죽은 발송 정리 — 프로세스가 발송 도중 재시작되면 'sending' 이 영원히 남는다.
 * 화면은 그것을 "보내는 중" 으로 그리므로, 사용자에게는 무한 로딩과 같아진다.
 */
async function sweepStaleDeliveries() {
  const { Op } = require('sequelize');
  const cutoff = new Date(Date.now() - STALE_MS);
  const rows = await Invoice.findAll({
    where: { meta: { [Op.ne]: null }, updated_at: { [Op.lt]: cutoff } },
    attributes: ['id', 'meta'],
    limit: 500,
    order: [['updated_at', 'DESC']],
  });
  let fixed = 0;
  for (const r of rows) {
    const m = r.meta || {};
    const patch = {};
    for (const key of ['email_delivery', 'chat_delivery']) {
      const d = m[key];
      if (d && (d.status === 'sending' || d.status === 'queued')) {
        const at = new Date(d.queued_at || 0).getTime();
        if (!at || Date.now() - at > STALE_MS) {
          patch[key] = { ...d, status: 'failed', reason: 'timeout_no_result', finished_at: new Date().toISOString() };
        }
      }
    }
    if (Object.keys(patch).length) { await patchMeta(r.id, patch); fixed++; }
  }
  if (fixed) console.log(`[invoiceDelivery] 죽은 발송 ${fixed}건 정리`);
  return fixed;
}

module.exports = { queueDelivery, notifyPayer, sweepStaleDeliveries, DELIVERY_STATUSES, STALE_MS, resolveRecipient, deliverEmail, deliverChat, chatTargetFor, chatTargetWithReason };
