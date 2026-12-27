// routes/sale_save.js — "고객으로 저장" (게스트 채팅·미매칭 메일·직접 등록). docs/Q_SALE_DESIGN.md §4.3
//   이메일·전화 **정확 일치** 고객이 있으면 새로 만들지 않고 그 고객에 연결한다(LLM 0).
//   /api/sale 아래 같은 접두어로 마운트된다.
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Client, User, GuestLink, Conversation, EmailThread, EmailMessage, Message, WorkspaceInquiry } = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
// 첫 상담 기록·단계·한도·감사는 services/actions/client_actions.saveInquiryClient 한 곳(2026-11-27)
const { extractInquiry } = require('../services/saleExtract');
const { writeAudit } = require('../services/auditService');
// ★ 2026-09-17 (Fable 게이트 FAIL) — 상담 칸의 **상태가 곧 이 원장**이다.
//   `classifyMailThreads` 가 `origin`(promote/restore/dismiss/purge)을 읽어 어느 칸에 놓을지 정한다.
//   그런데 `createAuditLog` 는 `setImmediate` fire-and-forget 이라 **200 을 돌려준 시점에 상태가 없다.**
//   화면은 `await 액션; await 재조회` 라 같은 경합에 걸려 **눌러도 그대로**인 일이 간헐로 났다
//   (Fable 실측: 승격 200 · 즉시 재조회 35→35 · 몇 초 뒤에야 854→853).
//   그래서 이 다섯 곳만 `writeAudit`(await + 실패는 던진다)로 쓴다 —
//   기록이 안 남으면 **아무 일도 안 일어난 것**이므로 200 을 주면 거짓말이다.
//   순수 기록(client.save_from_guest)은 종전대로 fire-and-forget 이다.
const {
  writeChain, broadcast, trimOrNull, normEmail, normPhoneDigits, EMAIL_RE, SOURCES,
  CLIENT_INCLUDE, loadClientWithIncludes, serializeClients,
} = require('../services/saleCommon');

/** 게스트 표시명의 원천은 messages.meta.guest.name 박제다 — 서버가 새로 짓지 않는다. */
async function guestDisplayName(link) {
  if (link.contact_name) return link.contact_name;
  const msg = await Message.findOne({
    where: { conversation_id: link.conversation_id, sender_id: link.guest_user_id, is_deleted: false },
    order: [['createdAt', 'DESC']],
    attributes: ['meta'],
  });
  const name = msg?.meta?.guest?.name;
  return name ? String(name).slice(0, 100) : null;
}

async function respondExisting(res, businessId, clientId) {
  const existing = await loadClientWithIncludes(businessId, clientId);
  if (!existing) return null;
  const [out] = await serializeClients(businessId, [existing]);
  return successResponse(res, { client: out, linked_existing: true });
}

// ── 붙여넣은 글에서 문의 정보 뽑기 (AI) ─────────────────────────────────────
//   Irene 2026-09-12: "문의 추가에 AI 입력". **저장하지 않는다** — 값을 폼에 채우고 사람이 확인해 저장한다.
//   비용: 여기 rate-limit + 서비스 안 checkUsageLimit + capText (CLAUDE.md 운영 1번 3종 세트).
const extractLimit = perUserDaily('sale-extract', {
  perMin: 5, perDay: 50,
  message: 'AI 추출이 너무 잦습니다. 잠시 후 다시 시도하세요.',
});
router.post('/:businessId/inquiry/extract', ...writeChain, ...extractLimit, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const out = await extractInquiry(businessId, req.body?.text, { userId: req.user.id });
    if (!out.ok) {
      // 실패도 **이유를 말한다** — 조용한 무반응은 "AI 가 안 된다" 로만 읽힌다
      const http = out.reason === 'usage_limit' ? 429 : out.reason === 'empty' ? 400 : 503;
      return errorResponse(res, out.reason, http);
    }
    return successResponse(res, out.data);
  } catch (err) { next(err); }
});

// ── 웹폼 문의 본문 — 등록 폼(Cue 문의 추가)에 미리 채울 글 (#449 D5) ─────────────────
//   웹폼 릴레이(no-reply@…)는 보낸 주소가 사람이 아니라 그 주소로 고객을 만들 수 없다(save-as-client 400).
//   사람의 이름·연락처는 **본문**에 있다 — 마지막 수신 메일 본문을 돌려주면 화면이 기존 문의 추가(추출→확인)로 연다.
//   새 폼을 만들지 않는다(CLAUDE.md «새로 만들지 않는다»).
// audit-exempt: 읽기만 한다(마지막 수신 본문 조회) — 바꾸는 것이 없다
router.post('/:businessId/inbox/webform-text', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const id = Number(req.body?.email_thread_id || 0);
    if (!id) return errorResponse(res, 'thread_not_found', 404);
    const { accessibleAccountIds } = require('../services/clientTimeline');
    const acctIds = await accessibleAccountIds(businessId, req.user.id);
    const thread = await EmailThread.findOne({
      where: { id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      attributes: ['id', 'subject', 'client_id'],
    });
    if (!thread) return errorResponse(res, 'thread_not_found', 404);
    if (thread.client_id) return errorResponse(res, 'already_client', 400);
    const last = await EmailMessage.findOne({
      where: { business_id: businessId, thread_id: thread.id, direction: 'inbound' },
      order: [['id', 'DESC']], attributes: ['body_text', 'body_html'],
    });
    const raw = (last && (last.body_text || String(last.body_html || '').replace(/<[^>]+>/g, ' '))) || '';
    const text = raw.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
    if (!text) return errorResponse(res, 'empty', 400);
    return successResponse(res, { text, subject: thread.subject || null, email_thread_id: thread.id });
  } catch (err) { next(err); }
});

// ── [문의 아님] — 사람이 분류를 정정한다 ───────────────────────────────────
//   Irene 2026-09-12: "메일이 문의가 아닌데 가져오고 있어. 이런 걸 왜 가져와?" (은행 거래 알림)
//   기계가 못 가르는 것(브랜드 주소로 오는 알림·명세서)은 **한 번 눌러 끝내는 길**이 답이다.
//   패턴을 계속 늘리면 진짜 문의를 떨어뜨린다(실측: 과한 기준이 상담 903건을 10건으로 잘랐다).
//   ★ 정정은 메일 분류 자체에 남긴다(`email_threads.triage='automated'`) — 그래야 Q mail 에서도
//     같은 판단이 보이고, 상담 목록은 그 값을 읽어 자연히 내려간다(목록 전용 플래그를 새로 만들지 않는다).
// 사람의 판단(올림·빼기·되돌림·영구 빼기)이 바뀐 직후 — 상담 목록과 Q mail 「문의」 표시를 **즉시** 맞춘다.
//   (#449 D3 — 「문의」 표시가 30초 캐시라 올린 직후에도 옛 표시였다.)
function judgmentChanged(req, businessId, threadId, isInquiry) {
  require('../services/mailInquiryTag').invalidate(businessId);
  broadcast(req, businessId, 'inbox:refresh', { business_id: businessId });
  broadcast(req, businessId, 'mail:updated', { business_id: businessId, thread_id: threadId, is_inquiry: isInquiry });
}

// 이 스레드에 대한 사람의 **최신 판단**(mail.triage_correct 의 new_value). 없으면 {}.
async function lastJudgment(businessId, threadId) {
  const { AuditLog } = require('../models');
  const last = await AuditLog.findOne({
    where: { business_id: businessId, action: 'mail.triage_correct', target_type: 'email_thread', target_id: threadId },
    order: [['created_at', 'DESC'], ['id', 'DESC']], attributes: ['new_value'],
  });
  return (last && last.new_value) || {};
}

router.post('/:businessId/inbox/dismiss', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const kind = String(req.body?.kind || '');
    const id = Number(req.body?.id || 0);
    // ★ #449 D4 — 올린 **대화방**을 상담에서 빼는 문. 읽는 쪽(promotedConversationIds 의 `sale_inbox_demote`)만
    //   있고 쓰는 라우트가 없어, 채팅을 한 번 올리면 되돌릴 수 없었다. 같은 원장에 새 기록으로 뒤집는다.
    if (kind === 'conversation' && id) {
      const { Conversation } = require('../models');
      const conv = await Conversation.findOne({ where: { id, business_id: businessId, channel_type: 'customer' } });
      if (!conv) return errorResponse(res, 'conversation_not_found', 404);
      await writeAudit({
        userId: req.user.id, businessId, action: 'sale.inbox_promote',
        targetType: 'conversation', targetId: conv.id,
        oldValue: null, newValue: { origin: 'sale_inbox_demote' },
      });
      broadcast(req, businessId, 'inbox:refresh', { business_id: businessId });
      return successResponse(res, { id: conv.id, kind }, 'demoted');
    }
    if (kind !== 'email_thread' || !id) return errorResponse(res, 'unsupported_kind', 400);

    const { accessibleAccountIds } = require('../services/clientTimeline');
    const acctIds = await accessibleAccountIds(businessId, req.user.id);
    const thread = await EmailThread.findOne({
      where: { id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
    });
    if (!thread) return errorResponse(res, 'thread_not_found', 404);

    const before = thread.triage;
    // ★ 2026-12-26 (Fable 설계 A) — **문의 후보**에서 뺄 때는 메일을 건드리지 않는다. 후보는 우리가 답장한 실제 사람들
    //   (거래처·협력사)이라, 여기서 triage 를 바꾸면 그 메일이 Q mail «광고·알림» 으로 가고 답변 필요가 꺼진다.
    //   판단의 기록만 남기면 분류(classifyMailThreads)가 후보에서 빼고 휴지통에 보인다.
    const fromCandidate = String(req.body?.from || '') === 'candidate';
    // 그 사이 누가 상담에 올린 메일이면 후보가 아니다 — «올림» 판단을 조용히 덮지 않는다.
    if (fromCandidate && ['sale_inbox_promote', 'sale_inbox_restore'].includes((await lastJudgment(businessId, thread.id)).origin)) {
      return errorResponse(res, 'not_candidate', 409);
    }
    if (!fromCandidate) await thread.update({ triage: 'automated', reply_needed: false });
    await writeAudit({
      userId: req.user.id, businessId, action: 'mail.triage_correct',
      targetType: 'email_thread', targetId: thread.id,
      oldValue: { triage: before },
      newValue: { triage: thread.triage, origin: 'sale_inbox_dismiss', ...(fromCandidate ? { scope: 'candidate' } : {}) },
    });
    judgmentChanged(req, businessId, thread.id, false);
    return successResponse(res, { id: thread.id, triage: thread.triage }, 'dismissed');
  } catch (err) { next(err); }
});

// ─── 보관함에서 영구히 빼기 ──────────────────────────────────────────
//   Irene 2026-09-14: *"보관함에서는 X버튼을 눌러서 영구히 삭제 시켜."*
//
// ★ **메일 자체는 지우지 않는다.** 지우는 것은 *상담 목록에서의 자리*다 —
//   이 행의 원본은 Q mail 의 스레드이고, 거기서는 그대로 보여야 한다(영업에서 치웠다고
//   받은 메일이 사라지면 그건 우리가 고객의 자료를 지운 것이다).
//   그래서 "영구히" 의 뜻은 **다시는 상담·보관함에 나타나지 않는다** 이고,
//   되돌리기와 같은 방식(판단의 기록)으로 남긴다 — origin: sale_inbox_purge.
//   보관함 수집기는 스레드별 **최신 판단 1건**만 보므로, 이 기록이 최신이면 양쪽에서 다 빠진다.
//   ※ 되돌릴 길은 남아 있다(같은 스레드에 restore 를 남기면 돌아온다) — 화면에는 내놓지 않는다.
router.post('/:businessId/inbox/purge', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const kind = String(req.body?.kind || '');
    const id = Number(req.body?.id || 0);
    if (kind !== 'email_thread' || !id) return errorResponse(res, 'unsupported_kind', 400);

    const { accessibleAccountIds } = require('../services/clientTimeline');
    const acctIds = await accessibleAccountIds(businessId, req.user.id);
    const thread = await EmailThread.findOne({
      where: { id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
    });
    if (!thread) return errorResponse(res, 'thread_not_found', 404);

    const before = thread.triage;
    // ★ 문의 후보에서 뺀 줄은 메일을 건드리지 않은 채 휴지통에 있다 — 여기서도 그대로 둔다(Fable 검증 B1 · 2026-12-27).
    //   안 그러면 거래처 메일이 휴지통 ✕ 한 번에 Q mail «광고·알림» 으로 간다.
    const fromCandidate = (await lastJudgment(businessId, thread.id)).scope === 'candidate';
    if (!fromCandidate) await thread.update({ triage: 'automated', reply_needed: false });
    await writeAudit({
      userId: req.user.id, businessId, action: 'mail.triage_correct',
      targetType: 'email_thread', targetId: thread.id,
      oldValue: { triage: before },
      newValue: { triage: thread.triage, origin: 'sale_inbox_purge', ...(fromCandidate ? { scope: 'candidate' } : {}) },
    });
    judgmentChanged(req, businessId, thread.id, false);
    return successResponse(res, { id: thread.id }, 'purged');
  } catch (err) { next(err); }
});

// ─── 보관함에서 되돌리기 ─────────────────────────────────────────────
//   Irene 2026-09-13: *"문의아님 분류한거 다시 되돌리고 싶으면 어떻게 해?"*
//   [문의 아님]은 사람의 판단이고 사람은 틀린다. 되돌릴 길이 없으면 그건 삭제나 마찬가지다.
//   ★ 되돌림도 **기록으로 남긴다**(origin: sale_inbox_restore). 그래야 보관함 목록에서 빠진다 —
//     보관함은 "마지막 판단이 dismiss 인 것" 이므로, 지운 흔적이 아니라 **새 기록**으로 뒤집는다.
router.post('/:businessId/inbox/restore', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const kind = String(req.body?.kind || '');
    const id = Number(req.body?.id || 0);
    if (kind !== 'email_thread' || !id) return errorResponse(res, 'unsupported_kind', 400);

    const { accessibleAccountIds } = require('../services/clientTimeline');
    const acctIds = await accessibleAccountIds(businessId, req.user.id);
    const thread = await EmailThread.findOne({
      where: { id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
    });
    if (!thread) return errorResponse(res, 'thread_not_found', 404);

    const before = thread.triage;
    // 후보에서 뺀 직후의 «되돌리기» — 상담으로 올리는 것이 아니라 **판단을 없던 것으로** 한다(후보로 돌아간다).
    //   방금 그 판단(후보에서 뺌)이 최신일 때만 — 그 사이 다른 사람이 내린 판단을 덮지 않는다.
    if (String(req.body?.to || '') === 'candidate') {
      const v = await lastJudgment(businessId, thread.id);
      if (v.origin !== 'sale_inbox_dismiss' || v.scope !== 'candidate') return errorResponse(res, 'not_dismissed_candidate', 409);
      await writeAudit({
        userId: req.user.id, businessId, action: 'mail.triage_correct',
        targetType: 'email_thread', targetId: thread.id,
        oldValue: { triage: before }, newValue: { triage: before, origin: 'sale_inbox_reset' },
      });
      judgmentChanged(req, businessId, thread.id, false);
      return successResponse(res, { id: thread.id, triage: before }, 'reset');
    }
    await thread.update({ triage: 'human' });
    await writeAudit({
      userId: req.user.id, businessId, action: 'mail.triage_correct',
      targetType: 'email_thread', targetId: thread.id,
      oldValue: { triage: before }, newValue: { triage: 'human', origin: 'sale_inbox_restore' },
    });
    judgmentChanged(req, businessId, thread.id, true);
    return successResponse(res, { id: thread.id, triage: 'human' }, 'restored');
  } catch (err) { next(err); }
});

// ── [상담으로 보내기] — 사람이 올린다 ──────────────────────────────────────
//   Irene 2026-09-16: *"메일목록에서, 채팅 메시지에서, 상담리스트로 보내기 기능이 있어야 할 것 같아. 그치?"*
//
// ★ 이 문이 있어야 **자동 유입 기준을 좁힐 수 있다**(services/saleMailCriteria).
//   기계는 관계가 증명된 것만 들이고, 놓친 것은 사람이 한 번 눌러 올린다 — 둘은 한 벌이다.
//   [문의 아님]의 정확한 반대 방향이고, **같은 원장**(판단의 기록)을 쓴다. 새 컬럼·새 테이블 0.
router.post('/:businessId/inbox/promote', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const kind = String(req.body?.kind || '');
    const id = Number(req.body?.id || 0);
    // 근거 메시지 — 채팅에서 올릴 때 "어느 말 때문에 올렸는지" 가 남아야 나중에 읽힌다.
    const messageId = Number(req.body?.message_id || 0) || null;
    if (!id) return errorResponse(res, 'unsupported_kind', 400);

    if (kind === 'email_thread') {
      const { accessibleAccountIds } = require('../services/clientTimeline');
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      // 이미 고객에 붙은 스레드는 상담이 아니라 **그 고객의 이력**이다(목록의 뜻이 그렇다).
      if (thread.client_id) return errorResponse(res, 'already_client', 400);
      // ★ 올렸는데 **목록에 안 나타나는 상태**로 두지 않는다 (2026-09-17).
      //   상담 목록은 이제 `status <> 'spam' AND triage='human'` 을 보고, 확인완료(archived)한 것도
      //   **올린 것이면 들어온다**(`mailThreadVerdict` 가 `promoted` 를 가장 먼저 본다).
      //   스팸은 되살리는 것이 이 버튼의 뜻이 아니므로 **거절해서 알린다** — 조용히 200 을 주면
      //   사용자에게는 "눌렀는데 아무 일도 안 일어남" 이고, 그것이 Fable 이 잡은 결함이다.
      if (thread.status === 'spam') return errorResponse(res, 'thread_is_spam', 400);
      const before = thread.triage;
      // 분류 자체도 사람 판단으로 맞춘다 — Q mail 에서도 같은 판단이 보여야 한다(dismiss 와 대칭).
      const patch = {};
      if (before !== 'human') patch.triage = 'human';
      // ★ **보관을 풀지 않는다** (2026-09-17, Fable 15차 비차단 1).
      //   여기서 `archived → uncertain` 으로 되돌리면 Q mail 의 «확인 권장» 목록
      //   (`status='uncertain' ∧ reply_needed=false`)에 그 메일이 **되살아난다** —
      //   사용자가 이미 치운 것을 상담으로 올렸다는 이유로 Q mail 에 다시 띄우는 셈이다.
      //   상담 유입은 이제 status 가 아니라 **판정(promoted)** 이 정한다. 상태는 그대로 둔다.
      if (Object.keys(patch).length) await thread.update(patch);
      await writeAudit({
        userId: req.user.id, businessId, action: 'mail.triage_correct',
        targetType: 'email_thread', targetId: thread.id,
        oldValue: { triage: before }, newValue: { triage: 'human', origin: 'sale_inbox_promote' },
      });
      judgmentChanged(req, businessId, thread.id, true);
      return successResponse(res, { id: thread.id, kind }, 'promoted');
    }

    if (kind === 'conversation') {
      const { Conversation } = require('../models');
      const conv = await Conversation.findOne({ where: { id, business_id: businessId } });
      if (!conv) return errorResponse(res, 'conversation_not_found', 404);
      // ★ 고객 대화방만 올린다. 팀 대화방을 올리면 목록의 "누구" 가 우리 멤버가 되어
      //   상담 목록의 뜻이 무너진다 — 화면도 같은 술어로 메뉴를 감춘다(양쪽이 같아야 한다).
      if (conv.channel_type !== 'customer') return errorResponse(res, 'not_customer_chat', 400);
      if (conv.client_id) return errorResponse(res, 'already_client', 400);
      await writeAudit({
        userId: req.user.id, businessId, action: 'sale.inbox_promote',
        targetType: 'conversation', targetId: conv.id,
        oldValue: null, newValue: { origin: 'sale_inbox_promote', message_id: messageId },
      });
      broadcast(req, businessId, 'inbox:refresh', { business_id: businessId });
      return successResponse(res, { id: conv.id, kind }, 'promoted');
    }

    return errorResponse(res, 'unsupported_kind', 400);
  } catch (err) { next(err); }
});

// audit-exempt: 감사(client.save_from_guest / link_from_sale)는 services/actions/client_actions.saveInquiryClient 가 남긴다
router.post('/:businessId/save-as-client', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const body = req.body || {};
    const from = String(body.from || '');
    let seed;          // { display_name, company_name, phone, email, sales_source, touchAt }
    let link = null;
    let thread = null;
    let inquiry = null;

    if (from === 'guest_link') {
      link = await GuestLink.findOne({ where: { id: Number(body.guest_link_id), business_id: businessId } });
      if (!link) return errorResponse(res, 'guest_link_not_found', 404);
      const parent = link.kind === 'personal' && link.parent_link_id
        ? await GuestLink.findOne({ where: { id: link.parent_link_id, business_id: businessId } })
        : null;
      const alreadyId = link.client_id || parent?.client_id || null;
      if (alreadyId) {
        const done = await respondExisting(res, businessId, alreadyId);
        if (done) return done;
      }
      seed = {
        display_name: await guestDisplayName(link),
        company_name: null,
        phone: null,
        email: normEmail(link.contact_email || link.requested_email),
        sales_source: 'guest_link',
        touchAt: link.last_used_at || link.createdAt,
      };
    } else if (from === 'email_thread') {
      const { accessibleAccountIds } = require('../services/clientTimeline');
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      thread = await EmailThread.findOne({
        where: { id: Number(body.email_thread_id), business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      if (thread.client_id) {
        const done = await respondExisting(res, businessId, thread.client_id);
        if (done) return done;
      }
      const first = await EmailMessage.findOne({
        where: { business_id: businessId, thread_id: thread.id, direction: 'inbound' },
        order: [['sent_at', 'ASC']],
        attributes: ['from_email', 'from_name'],
      });
      if (!first || !first.from_email) return errorResponse(res, 'no_inbound_sender', 400);
      // ★ #449 D5 — 웹폼 릴레이(no-reply@…)가 첫 발신자면 그 주소로 고객을 만들지 않는다
      //   (`invite_email = noreply@…` 고객이 생긴다). 사람의 연락처는 본문에 있다 — 문의 추가 폼으로 등록한다.
      if (require('../services/emailTriage').isAutomatedSenderAddress(first.from_email)) {
        return errorResponse(res, 'relay_sender_use_manual', 400);
      }
      seed = {
        display_name: trimOrNull(first.from_name, 100) || normEmail(first.from_email),
        company_name: null,
        phone: null,
        email: normEmail(first.from_email),
        sales_source: 'email',
        touchAt: thread.last_message_at,
      };
    } else if (from === 'inquiry') {
      // 공개 페이지·창구 문의 폼(2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §5.4) — 한 번 눌러 문의 고객으로
      inquiry = await WorkspaceInquiry.findOne({ where: { id: Number(body.inquiry_id) || 0, business_id: businessId } });
      if (!inquiry) return errorResponse(res, 'inquiry_not_found', 404);
      if (inquiry.client_id) {
        const done = await respondExisting(res, businessId, inquiry.client_id);
        if (done) return done;
      }
      seed = {
        display_name: trimOrNull(inquiry.name, 100),
        company_name: trimOrNull(inquiry.company, 200),
        phone: trimOrNull(inquiry.phone, 40),
        email: normEmail(inquiry.email),
        sales_source: 'web',
        touchAt: inquiry.created_at,
      };
    } else if (from === 'manual') {
      // #449 D5 — 웹폼 문의를 본문으로 등록할 때 **그 스레드를 새 고객에 붙인다**(손으로 쓴 등록과 같은 문, 연결만 더한다).
      if (body.email_thread_id) {
        const { accessibleAccountIds } = require('../services/clientTimeline');
        const acctIds = await accessibleAccountIds(businessId, req.user.id);
        thread = await EmailThread.findOne({
          where: { id: Number(body.email_thread_id), business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
        });
        if (!thread) return errorResponse(res, 'thread_not_found', 404);
        if (thread.client_id) return errorResponse(res, 'already_client', 400);
      }
      seed = {
        display_name: trimOrNull(body.display_name, 100),
        company_name: trimOrNull(body.company_name, 200),
        phone: trimOrNull(body.phone, 40),
        email: normEmail(body.email),
        sales_source: SOURCES.includes(body.sales_source) ? body.sales_source : 'manual',
        touchAt: null,
      };
      if (!seed.display_name && !seed.company_name) return errorResponse(res, 'name_required', 400);
      if (seed.email && !EMAIL_RE.test(seed.email)) return errorResponse(res, 'invalid_email', 400);
    } else {
      return errorResponse(res, 'invalid_from', 400);
    }

    // 등록 본체는 행동 계층 한 곳 — 외부 AI(create_client_inquiry)도 같은 함수(docs/QSALE_CLIENT_TOUCHPOINT_DESIGN.md D)
    const saved = await require('../services/actions/client_actions').saveInquiryClient({
      businessId, userId: req.user.id, from, seed, link, thread, inquiry, req,
      interaction: body.interaction || null,
    });
    if (!saved.ok) return res.status(422).json(saved.quota);
    const { client, linkedExisting, interactionError } = saved;

    const fresh = await Client.findOne({ where: { id: client.id, business_id: businessId }, include: CLIENT_INCLUDE });
    const [out] = await serializeClients(businessId, [fresh]);
    return successResponse(res, { client: out, linked_existing: linkedExisting, interaction_error: interactionError },
      linkedExisting ? 'linked' : 'created', linkedExisting ? 200 : 201);
  } catch (err) { next(err); }
});

module.exports = router;
