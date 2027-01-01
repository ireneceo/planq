// 행동 계층 — Q talk 대화방에 글 «쓰기» 한 곳 (2026-12-10, docs/AGENT_CHAT_SEND_DESIGN.md §2 · Fable 설계)
//
// 왜 있는가 — 같은 일이 routes/projects.js(화면이 실제로 쓰는 문)와 routes/conversations.js 두 곳에 인라인으로 갈라져 있었고,
//   외부 AI(Claude·ChatGPT)가 «채팅 보내기» 를 하려면 세 번째 사본이 필요했다. 세 문이 이 함수들을 같이 부른다.
//
//   prepareChatPost  — 판정만(쓰기 0): 방 찾기 · 프로젝트 고객 채널 규칙 · canAccessConversation · 안내방 · 보관 방
//   postChatMessage  — 만들기 → 참여자 승격 → 응대 상태/Cue 초안 닫기 → 방송 → (선택)감사 → 알림 → 번역 → 안내방 → Cue 자동 응답 → 자동 추출
//   agentPostTarget  — 외부 AI 가 올릴 수 있는 방인가(내부·그룹 방 · 고객 쪽이 있는 방은 allowCustomer 일 때만 — 설계 §5-A)
//
// 카드(services/chatPost)·게스트 글(services/guestMessage)·공지(team_channel)·안내방 관리자 문은 범위 밖 — 옮기지 않았다.
const { Op } = require('sequelize');
const { fail, done } = require('./_subject');

const M = () => require('../../models');

/**
 * 판정 — 쓰기 0. 거절은 { ok:false, code, http, message? }.
 * @param {{ userId:number }} actor
 * @param {{ conversationId:number, businessId?:number, isInternal?:boolean }} opts
 *   businessId 가 오면 그 워크스페이스로 묶어 찾는다(AI 는 항상 준다 — 이 한 줄이 워크스페이스 묶음이다).
 */
async function prepareChatPost(actor, { conversationId, businessId = null, isInternal = false } = {}) {
  const { Conversation } = M();
  const userId = actor?.userId;
  if (!userId) return fail('actor_required', 403);
  const where = { id: conversationId };
  if (businessId) where.business_id = businessId;
  const conv = await Conversation.findOne({ where });
  if (!conv) return fail('conversation_not_found', 404);
  const { canAccessConversation } = require('../../middleware/access_scope');
  if (conv.project_id) {
    const { role, error } = await require('../projectAccess').loadProjectOrForbidden(conv.project_id, userId);
    if (error) return { ok: false, code: error.message, http: error.code };
    if (role === 'client' && conv.channel_type !== 'customer') return fail('forbidden_channel', 403);
    // 고객 채널이어도 **자기 회사 채널**이어야 한다 — 목록과 같은 술어.
    if (!(await canAccessConversation(userId, conv))) return fail('forbidden_channel', 403);
  } else if (!(await canAccessConversation(userId, conv))) {
    // 프로젝트 없는 대화방 — 목록과 같은 술어(멤버 이상 · 그 방 참여자·연결 고객). Fable 2026-09-24 실측 구멍.
    return fail('forbidden', 403);
  }
  // PlanQ 안내방에 PlanQ 팀은 관리자 받은편지함(/api/admin/support)으로만 쓴다.
  if (await require('../supportRoom').staffWriteBlocked(conv, userId)) return fail('use_admin_support', 403);
  // 고객 쪽(고객·게스트) — 프로젝트 없는 고객 방도(2026-11-12)
  const isClient = await require('../convCare').isCustomerSender(conv, userId);
  // 운영 #240 (Fable 판정) — 보관된 대화: 고객은 자동 재개, 직원은 409.
  const { decideArchivedWrite } = require('../conversationLifecycle');
  const archive = decideArchivedWrite(conv, { isClient });
  if (archive.action === 'block') return { ok: false, code: archive.code, http: 409, message: archive.message };
  return { ok: true, conv, isClient, archive, isInternal: isClient ? false : !!isInternal };
}

/**
 * 외부 AI 가 올릴 수 있는 방인가 — 1단계(설계 §1.2), 닫힌 쪽이 기본.
 *   channel_type ∈ {internal, group} · client_id 없음 · 참여자 중 고객(role client)·게스트(is_guest) 0명.
 * @returns {Promise<{ok:true}|{ok:false, code:string}>}
 */
async function agentPostTarget(conv, { allowCustomer = false } = {}) {
  if (!conv) return { ok: false, code: 'conversation_not_found' };
  const { isPlatformConversation } = require('../../middleware/access_scope');
  if (isPlatformConversation(conv)) return { ok: false, code: 'conversation_not_found' };
  // 고객 쪽이 있는 방(고객 채널·고객 연결·고객/게스트 참여자)은 2단계(설계 §5-A) — 별도 동의 scope + 스위치가 있을 때만 연다.
  const customerSide = () => (allowCustomer ? { ok: true, customer: true } : { ok: false, code: 'customer_room_not_enabled' });
  if (!['internal', 'group', 'customer'].includes(conv.channel_type)) return { ok: false, code: 'customer_room_not_enabled' };
  if (conv.channel_type === 'customer' || conv.client_id) return customerSide();
  const { ConversationParticipant, User } = M();
  // 참여자(viewer 제외 기본 범위) — 고객 쪽이 한 명이라도 있는 방이면 고객 방이다. 고객은 열어 보기만으로 내부 방에 들 수 없다(canAccessConversation).
  const parts = await ConversationParticipant.findAll({ where: { conversation_id: conv.id }, attributes: ['user_id', 'role'] });
  if (parts.some((p) => p.role === 'client')) return customerSide();
  const ids = parts.map((p) => p.user_id).filter(Boolean);
  if (ids.length) {
    const guests = await User.count({ where: { id: { [Op.in]: ids }, is_guest: true } });
    if (guests > 0) return customerSide();
  }
  return { ok: true, customer: false };
}

/** 고객이 들을 수 있는 방으로 다시 보내는 글(편집 등) — AI 가 고객 방에 올린 글(meta.via.customer)이면 via 를 뺀다.
 *  직원만 있는 방의 글은 그대로(빼면 고친 직후 «… 로 보냄» 이 사라진다). */
function viaForRoom(payload) {
  return payload && payload.meta && payload.meta.via && payload.meta.via.customer ? withoutVia(payload) : payload;
}

/** meta.via 를 뺀 사본 — 고객이 듣는 방(conv:<id>)·고객 응답에는 «AI 로 보냄» 표시를 싣지 않는다(설계 §1.2). */
function withoutVia(payload) {
  if (!payload || !payload.meta || !payload.meta.via) return payload;
  const { via, ...rest } = payload.meta;
  return { ...payload, meta: Object.keys(rest).length ? rest : null };
}

/**
 * 쓰기 — prepareChatPost 가 ok 를 준 뒤에만 부른다.
 * @param {object} prep  prepareChatPost 결과
 * @param {object} o
 *   senderId · content · kind('text') · replyToMessageId · attachKind/attachCount(첨부만 보낼 때 알림 문구 힌트)
 *   via({agent:'anthropic'|'openai'|…}) · io · req(감사 ip — 없어도 된다) · audit(true 면 message.create 감사 한 줄)
 * @returns {Promise<{ msg, payload }>}
 */
async function postChatMessage(prep, o = {}) {
  const { Message, User, ConversationParticipant, Business, BusinessMember, Client } = M();
  const { conv, isClient, archive } = prep;
  const internalFlag = !!prep.isInternal;
  const io = o.io || null;
  const req = o.req || null;
  const senderId = o.senderId;
  const kind = o.kind || 'text';
  const cleaned = o.content ? String(o.content).trim() : '';
  const attachKind = o.attachKind === 'image' || o.attachKind === 'file' ? o.attachKind : null;
  const attachCount = Math.min(50, Math.max(1, Math.floor(Number(o.attachCount)) || 1));

  if (archive && archive.action === 'reactivate') {
    const { unarchivePatch } = require('../conversationLifecycle');
    await conv.update(unarchivePatch());
    try {
      require('../auditService').logAudit(req, {
        action: 'conversation.reactivate', targetType: 'conversation', targetId: conv.id,
        businessId: conv.business_id, userId: senderId, newValue: { reason: 'client_message', status: 'active' },
      });
    } catch (e) { console.warn('[conv reactivate audit]', e.message); }
    // §16 실시간 — 목록으로 돌아온 사실을 열려 있는 화면들이 즉시 알아야 한다.
    try { if (io) io.to(`business:${conv.business_id}`).emit('conversation:updated', { id: conv.id, status: 'active' }); } catch (e) { console.warn('[conv reactivate emit]', e.message); }
  }

  // 비밀값(2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md) — o.secret = { value } (라우트 routes/chat_secrets 가 검사 뒤에만 준다).
  //   메시지(표지만) → 봉인(AAD 에 메시지 번호) → 비밀 행을 한 트랜잭션으로. 실패하면 메시지도 없다(Fable FIX 2). 방송은 커밋 뒤(아래).
  const secret = o.secret && typeof o.secret.value === 'string' ? o.secret : null;
  const chatSecret = secret ? require('../chatSecret') : null;
  let meta = o.via ? { via: o.via } : null;
  if (secret) meta = chatSecret.withSecretMeta(meta, 'active');
  const replyTo = o.replyToMessageId
    ? await require('../messageReply').resolveReplyTo(conv, senderId, o.replyToMessageId)   // 같은 대화 메시지만
    : null;
  const createRow = (transaction) => Message.create({
    conversation_id: conv.id,
    sender_id: senderId,
    content: cleaned,
    kind,
    is_ai: false,
    is_internal: internalFlag,
    ...(meta ? { meta } : {}),
    reply_to_message_id: replyTo,
  }, transaction ? { transaction } : undefined);
  const msg = secret
    ? await require('../../config/database').sequelize.transaction(async (t) => {
      const row = await createRow(t);
      await chatSecret.sealForMessage({ businessId: conv.business_id, conversationId: conv.id, messageId: row.id, senderId, value: secret.value }, t);
      return row;
    })
    : await createRow(null);
  await conv.update({ last_message_at: new Date() });
  // 열어 보기만 하던 사람이 말하면 참여자다(2026-10-15 Fable A) — 알림 팬아웃(아래 참여자 조회)보다 먼저.
  await require('../convParticipants').promoteSpeaker(conv.id, senderId, { io });
  if (isClient) await require('../convCare').onCustomerMessage(conv, { io, isClient });   // 응대 상태 — 고객 글이면 open
  else if (!internalFlag && conv.channel_type === 'customer') await require('../cueDrafts').supersedePendingDrafts(conv, { beforeMessageId: msg.id, cause: 'staff_reply', io });   // 직원 공개 답 → 대기 Cue 초안 닫기(내부 메모는 답이 아니다)

  // 응답·방송 payload — sender 포함, 워크스페이스 표시명
  const { serializeMessageAttachments } = require('../filePreview');
  const { applyMemberDisplayNameOne, applyGuestDisplayName } = require('../displayName');
  const full = await Message.findByPk(msg.id, {
    include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] }],
  });
  const fullJson = full.toJSON();
  serializeMessageAttachments(fullJson);
  await applyMemberDisplayNameOne(fullJson, conv.business_id, ['sender']);
  applyGuestDisplayName(fullJson);
  // 첨부만 보낼 때 토스터가 «이미지가 첨부되었습니다» 를 말하도록 힌트(첨부는 이 뒤에 올라온다).
  if (!cleaned && attachKind) fullJson.attachment_hint = { kind: attachKind, count: attachCount };
  // 읽음 표시 분모 — 보내자마자 «0명 읽음»
  fullJson.other_count = await require('../convParticipants').countOthers(conv.id, senderId);
  fullJson.read_by_count = 0;

  // 방송 — conv 방은 고객에게 보이는 글만(내부 메모·직원 전용 카드는 :staff). 고객이 듣는 방엔 meta.via 를 싣지 않는다.
  if (io) {
    try {
      const { isVisibleToClient } = require('../../utils/messageVisibility');
      const visible = isVisibleToClient(fullJson);
      // 고객이 들을 수 있는 방(고객 채널·고객 연결)일 때만 뺀다 — 직원만 있는 방에서 빼면 먼저 도착한 사본에 표시가 없어 화면에서 빠진다.
      const customerEars = conv.channel_type === 'customer' || !!conv.client_id || !!(o.via && o.via.customer);
      io.to(visible ? `conv:${conv.id}` : `conv:${conv.id}:staff`).emit('message:new', visible && customerEars ? withoutVia(fullJson) : fullJson);
      // 워크스페이스 전체(직원만) — 사적 방은 참여자에게만(services/convBroadcast, D3)
      require('../convBroadcast').emitConvWide(io, conv, 'message:new', fullJson).catch(() => {});
    } catch (e) { console.warn('[chat broadcast]', e.message); }
  }

  if (o.audit) {
    require('../auditService').logAudit(req, {
      action: 'message.create', targetType: 'Message', targetId: msg.id,
      businessId: conv.business_id, userId: senderId,
      ...(o.via ? { newValue: { via: `agent:${o.via.agent}`, conversation_id: conv.id, length: cleaned.length } } : {}),
    });
  }

  // ── 알림 fan-out — 멘션(mention) + 일반 새 메시지(message). CLAUDE.md 운영 안정성 13 — 새 메시지 문은 notify 강제.
  //   보내는 사람 제외 · 고객 채널이 아니거나 내부 메모면 고객 제외 · 멘션된 사람은 mention 으로만(중복 방지).
  try {
    const { appUrl } = require('../../utils/appUrl');
    const { notifyMany } = require('../../routes/notifications');
    const biz = await Business.findByPk(conv.business_id, { attributes: ['name', 'brand_name'] });
    const wsName = biz?.brand_name || biz?.name || null;
    const { attachmentBody } = require('../outsidePreview'); const { tr, CTA } = require('../notifyCopy');
    const attachHint = (!cleaned && attachmentBody(attachKind, attachCount, 'ko')) ? { kind: attachKind, count: attachCount } : null;
    const previewBody = secret
      ? (lang) => chatSecret.secretPreview({ content: cleaned }, lang)   // 값은 원래 여기 없다 — 빈 알림 대신 «🔒 비밀값 · 설명»(FIX 6)
      : attachHint
        ? (lang) => attachmentBody(attachHint.kind, attachHint.count, lang)
        : (cleaned.length > 140 ? cleaned.slice(0, 140) + '…' : cleaned);
    const link = `${appUrl()}/talk?conv=${conv.id}`;
    // #132 — 알림 표시명은 워크스페이스 표시명 우선(계정명 노출 금지).
    const senderUser = await User.findByPk(senderId, { attributes: ['name'] });
    const { getMemberDisplayName } = require('../displayName');
    const senderDisp = await getMemberDisplayName(conv.business_id, senderId, senderUser?.name);
    const senderName = senderDisp.name || 'PlanQ';
    const convTitle = conv.title || conv.display_name;

    const mentioned = await resolveVisibleMentions(conv, cleaned, senderId);

    const participants = await ConversationParticipant.findAll({
      where: { conversation_id: conv.id, user_id: { [Op.ne]: senderId } },
      attributes: ['user_id', 'role'],
    });
    let recipientIds = participants.map((p) => p.user_id);
    if (conv.channel_type !== 'customer' || internalFlag) {
      const clientParts = participants.filter((p) => p.role === 'client').map((p) => p.user_id);
      recipientIds = recipientIds.filter((id) => !clientParts.includes(id));
    }
    recipientIds = await require('../convReadAccess').openRecipients(conv, recipientIds);   // 프로젝트에서 뺀 고객은 참여자 행이 남아도 받지 않는다
    const mentionedSet = new Set(mentioned.map(Number));
    const plainRecipients = recipientIds.filter((id) => !mentionedSet.has(id));

    if (mentioned.length > 0) {
      notifyMany({
        userIds: mentioned, businessId: conv.business_id, eventKind: 'mention',
        titleSpec: { feature: 'chat', action: 'chat_mention', subject: (lang) => convTitle || tr('대화', 'Conversation')(lang) },
        body: previewBody, link, ctaLabel: CTA.viewChat, workspaceName: wsName,
        // ★ #407 — 채팅 본문은 울타리 안에만. 메일·푸시엔 앞 40자만(2026-09-20 Irene 결정 `excerpt`).
        previewPolicy: 'excerpt',
        tag: `conv:${conv.id}`,
        entityType: 'conversation', entityId: conv.id,   // N+93 — 토스터 활성방 스킵
      }).catch((e) => console.warn('[notify mention]', e.message));
    }
    if (plainRecipients.length > 0) {
      notifyMany({
        userIds: plainRecipients, businessId: conv.business_id, eventKind: 'message',
        titleSpec: { feature: 'chat', action: 'chat_message', subject: (lang) => `${senderName} · ${convTitle || tr('대화', 'Conversation')(lang)}` },
        body: previewBody, link, ctaLabel: CTA.viewChat, workspaceName: wsName,
        previewPolicy: 'excerpt',
        tag: `conv:${conv.id}`,
        entityType: 'conversation', entityId: conv.id,
        // ★ 2026-10-08 0-H (Irene ⑤) — 채팅 메시지는 메일을 즉시 보내지 않는다(5분 안 읽으면 unreadEscalationCron 이 묶어 1통). @멘션은 즉시.
        skipChannels: ['email'],
      }).catch((e) => console.warn('[notify message]', e.message));
    }
  } catch (e) { console.warn('[notify message outer]', e.message); }

  // 비동기 번역 — 응답 후 백그라운드(LLM) + DB + 방송. 내부 메모는 직원 방으로만.
  if (conv.translation_enabled && Array.isArray(conv.translation_languages) && kind === 'text' && cleaned) {
    setImmediate(async () => {
      try {
        const { translateWithRetry } = require('../translation_service');
        const tr = await translateWithRetry(cleaned, conv.translation_languages, conv.business_id);
        console.log(`[translation] msg=${msg.id} fallback=${tr.fallback} reason=${tr.reason || '-'} hasTr=${!!tr.translations}`);
        if (!tr.fallback && tr.translations) {
          await msg.update({ translations: tr.translations, detected_language: tr.detected_language });
          if (io) {
            const room = internalFlag ? `conv:${conv.id}:staff` : `conv:${conv.id}`;
            io.to(room).emit('message:translated', { id: msg.id, conversation_id: conv.id, translations: tr.translations, detected_language: tr.detected_language });
            const updated = await Message.findByPk(msg.id, {
              include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] }],
            });
            // 새 글 방송과 같은 조건 — 고객이 들을 수 있는 방에서만 via 를 뺀다(직원만 있는 방에서 빼면 번역 직후 «… 로 보냄» 이 사라진다).
            const customerEars = conv.channel_type === 'customer' || !!conv.client_id || !!(o.via && o.via.customer);
            if (updated) io.to(room).emit('message:updated', customerEars ? withoutVia(updated.toJSON()) : updated.toJSON());
          }
        }
      } catch (e) { console.warn('[message translation]', e.message); }
    });
  }

  // 비밀 메시지는 안내방 답·Cue 자동 응답·업무 자동 추출을 타지 않는다(Fable FIX 7) — 설명 번역(위)은 허용.
  if (secret) return { msg, payload: fullJson };

  require('../supportRoom').afterMessageSoon(conv, fullJson, io);   // PlanQ 안내방이면 Cue 답 · 관리자 신호(아니면 아무 일 없음)

  // Cue 자동 응답 — customer 채널 + 비 AI + 공개 글 + **고객(외부) 발화일 때만**. 직원 발화엔 끼어들지 않는다.
  if (conv.channel_type === 'customer' && !fullJson.is_ai && !internalFlag) {
    setImmediate(async () => {
      try {
        const senderIsStaff = await BusinessMember.findOne({
          // removed_at 미필터면 해제된 옛 멤버까지 스태프로 봐서 Cue 가 영영 응답하지 않는다.
          where: { business_id: conv.business_id, user_id: fullJson.sender_id, removed_at: null },
          attributes: ['id'],
        });
        if (senderIsStaff) return;
        const cueClient = conv.client_id ? await Client.findByPk(conv.client_id, { attributes: ['id', 'user_id', 'business_id'] }) : null;
        const business = await Business.findByPk(conv.business_id);
        if (!business || !business.cue_user_id) return;
        const cueResult = await require('../cue_orchestrator').respondToMessage({ message: fullJson, conversation: conv, business, client: cueClient });
        if (!cueResult.skipped && cueResult.message) {
          const cueMsg = await Message.findByPk(cueResult.message.id, {
            include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] }],
          });
          if (io && cueMsg) {
            const payload = cueMsg.toJSON();
            serializeMessageAttachments(payload);
            await applyMemberDisplayNameOne(payload, conv.business_id, ['sender']);
            applyGuestDisplayName(payload);
            payload.ai_mode_used = cueResult.mode;
            // 운영 #368 — 승인 전 초안은 고객에게 가면 안 된다 → 직원 방.
            io.to(cueResult.mode === 'draft' ? `conv:${conv.id}:staff` : `conv:${conv.id}`).emit('message:new', payload);
          }
        }
      } catch (err) { console.warn('[cue trigger]', err.message); }
    });
  }

  // 사이클 N+27 — 자동 업무 추출 디바운스(auto_extract_enabled 대화만)
  if (conv.auto_extract_enabled && !fullJson.is_ai && kind === 'text' && !internalFlag) {
    try { require('../taskExtractorScheduler').scheduleExtract(conv.id); } catch (e) { console.warn('[auto extract schedule]', e.message); }
  }

  return { msg, payload: fullJson };
}

/** 멘션 — 화면과 같은 해석(resolveMentions) + 그 방을 볼 수 있는 사람만(사적 방 비참여자에게 제목·발췌가 나가지 않게, D3). */
async function resolveVisibleMentions(conv, content, senderId) {
  if (!content) return [];
  const { resolveMentions } = require('../mention_parser');
  const raw = await resolveMentions(content, conv.business_id, senderId);
  const { canAccessConversation } = require('../../middleware/access_scope');
  const out = [];
  for (const uid of raw) if (await canAccessConversation(uid, conv)) out.push(uid);
  return out;
}

/**
 * 이미 있는 PlanQ 파일을 글에 붙인다 — 화면 «기존 파일 붙이기»(routes/message_attachments link-existing)와 외부 AI(post_chat_message.file_ids)가 같이 쓴다
 *   (2026-12-10 · docs/AGENT_FILE_HANDOFF_DESIGN.md §2.1 — 라우트 몸통을 옮겼다, 화면 동작 불변).
 *   ★ 휴지통 파일은 붙이지 않는다(services/chatAttachmentTrash 계약의 입구, Fable 게이트 C1)
 *   ★ 붙이는 사람이 **볼 수 있는 파일만** — 못 보는 파일(남의 개인 L1 등)을 붙이면 대화방 전원·사본 경로로 퍼진다. 못 보면 «없는 파일»(존재 은닉).
 *   ★ 전부 판정한 뒤에 붙인다(하나라도 안 되면 0건).
 * @param {{ userId:number, platformRole?:string }} actor
 * @param {{ conv, msg, fileIds:number[], io?, req?, via?:object|null, clientSafe?:boolean }} o
 *   clientSafe — AI 가 고객 방에 붙일 때만: 보안등급 일반(general) 밖 파일 거절. 화면 길은 지금처럼 보지 않는다(별건 — 사람 동작 불변).
 * @returns {{ok:true,data:{attached:object[]}}|{ok:false,code,http,detail?}}
 */
async function attachExistingFiles(actor, o) {
  const { MessageAttachment, File: FileModel } = M();
  const path = require('path');
  const { conv, msg } = o;
  if (msg.sender_id !== actor.userId) return fail('forbidden', 403);
  const ids = [...new Set((o.fileIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return fail('file_id_required', 400);
  const rows = await FileModel.findAll({ where: { id: ids, business_id: conv.business_id, deleted_at: null } });
  const { canUserSeeFile } = require('../../middleware/imageViewer');
  const files = [];
  for (const id of ids) {
    const f = rows.find((r) => Number(r.id) === id);
    if (!f || !(await canUserSeeFile(actor.userId, actor.platformRole, f))) return { ...fail('file_not_found', 404), detail: { file_id: id } };
    files.push(f);
  }
  if (o.clientSafe) {
    const bad = files.filter((f) => (f.security_level || 'general') !== 'general');
    if (bad.length) return { ...fail('file_security_level_blocks_client', 403), detail: { file_ids: bad.map((f) => Number(f.id)) } };
  }
  // 드라이브 «원본 연결» 은 건너뛴다 — 다른 자리로 따라가지 않는다. 전부 연결뿐이면 0건이라고 알린다.
  const links = require('../driveLink').splitLinks(files);
  if (!links.files.length) return { ...fail('drive_link_not_allowed', 400), detail: { skipped_links: links.skipped } };
  const { serializeMessageAttachment } = require('../filePreview');
  const { isVisibleToClient } = require('../../utils/messageVisibility');
  const { logAudit } = require('../auditService');
  // file_path 를 항상 backend 루트 기준 상대경로로 정규화 — routes/files.js 는 절대경로로 저장한다(/raw·/public 의 path.join 이 깨진다).
  const backendRoot = path.join(__dirname, '..', '..');
  const attached = [];
  for (const file of links.files) {
    const relPath = path.isAbsolute(file.file_path) ? path.relative(backendRoot, file.file_path) : file.file_path;
    const created = await MessageAttachment.create({
      message_id: msg.id,
      file_name: file.file_name,
      file_path: relPath,
      file_size: file.file_size,
      mime_type: file.mime_type,
      storage_provider: file.storage_provider || 'planq',
      external_id: file.external_id || null,
      external_url: file.external_url || null,
      file_id: file.id,
    });
    // 감사 — 붙이는 순간 대화방 전원에게 열린다
    logAudit(o.req || null, {
      userId: actor.userId, action: 'message.attach_existing', targetType: 'message', targetId: msg.id, businessId: conv.business_id,
      newValue: { file_id: file.id, conversation_id: conv.id, ...(o.via ? { via: `agent:${o.via.agent}` } : {}) },
    });
    attached.push(created);
  }
  // 산 첨부가 붙었으니 «본문 없이 첨부 전부 숨김» 깃발을 다시 맞춘다(Fable 게이트 B1 — 숨긴 첨부가 있던 메시지일 때만 일이 있다)
  if (msg.meta && msg.meta.att_trashed) { await require('../chatAttachmentTrash').refreshMessageFlags([msg.id]); await msg.reload(); }
  if (o.io) {
    // ★ 2026-11-06 — 내부 메모·미승인 초안의 첨부는 직원 방으로만. `conv:<id>` 에는 고객이 있다.
    const room = isVisibleToClient(msg) ? `conv:${conv.id}` : `conv:${conv.id}:staff`;
    for (const created of attached) o.io.to(room).emit('message:attachment', { message_id: msg.id, attachment: serializeMessageAttachment(created) });
  }
  return done({ attached: attached.map((c) => serializeMessageAttachment(c)), skipped_links: links.skipped });
}

module.exports = { prepareChatPost, postChatMessage, agentPostTarget, resolveVisibleMentions, withoutVia, viaForRoom, attachExistingFiles, done };
