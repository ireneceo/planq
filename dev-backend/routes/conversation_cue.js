// routes/conversation_cue.js — 대화방별 Cue 답변 설정 (직원만) · 2026-12-09 Fable 설계 «Cue 답변 설정»
//   Irene: «채팅에서 Cue가 대답하고 안하고 설정하는 거 원래 있었는데 안보여 … 답변을 확실히 할지 말지 제대로 좀 선택하게»
//   판정은 services/cueReplyMode 한 곳(답할 때 cue_orchestrator 와 같은 함수). 화면 pages/QTalk/CueReplySetting.tsx.
//
//   GET  /api/conversations/:businessId/:id/cue   → { room_mode, workspace_mode, effective, blocked, usage }
//   PUT  /api/conversations/:businessId/:id/cue   { mode: 'inherit'|'auto'|'draft'|'off' }
//   POST /api/conversations/:businessId/:id/cue/pause|resume — 옛 문(routes/conversations.js 에서 옮김 · 이제 직원만)
//   POST /api/conversations/:businessId/:id/ai-compose { instruction?, current_draft? } → { suggestion, usage }
//        (2026-12-14 Irene «채팅할 때도 AI로 보내기 … 말 대충해도 제대로 보내지게») — 초안만 돌려준다. 저장·발송 없음.
//        직원이면 모든 방(고객·팀·안내방). 문맥 = 그 방 최근 8개 중 **고객에게도 보이는 것만**(내부 메모·미승인 Cue 초안·시스템줄·삭제 제외).
//
// 판정 순서: 방 없음·워크스페이스 다름 404 → 고객이거나 멤버 이상 아님 403 → 그 방을 못 봄 404
//   → «전체» 방 409 team_channel_locked → (GET/PUT) 고객 방 아님 409 not_customer_channel → 값 틀림 400.
const express = require('express');
const router = express.Router();
const { Conversation, Business } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { attachWorkspaceScope, canAccessConversation, isMemberOrAbove } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../middleware/audit');
const { perUserDaily } = require('../middleware/costGuard');
const { Op } = require('sequelize');
const { joinParticipant } = require('../services/convParticipants');
const { isTeamConversation } = require('../services/team_channel');
const cueReplyMode = require('../services/cueReplyMode');
// platformroom-exempt: GET/PUT 은 고객 방(channel_type 'customer')만 — 안내방(platform)·내부방은 409 not_customer_channel · ai-compose 는 직원이 쓰는 글이라 안내방도 연다

// 공통 문지기 — 통과하면 { conv } , 아니면 응답을 보내고 null
async function loadStaffConversation(req, res) {
  const businessId = Number(req.params.businessId);
  const conv = await Conversation.findOne({ where: { id: Number(req.params.id) || 0, business_id: businessId } });
  if (!conv) { errorResponse(res, 'Conversation not found', 404); return null; }
  if (req.scope?.isClient || !isMemberOrAbove(req.scope)) { errorResponse(res, 'forbidden', 403); return null; }
  if (!(await canAccessConversation(req.user.id, conv, req.scope))) { errorResponse(res, 'Conversation not found', 404); return null; }
  return conv;
}

function emitUpdated(req, conv) {
  const io = req.app.get('io');
  // 직원 전용 방 — 고객 창에는 가지 않는다(conversations.js 자동 참여 선례와 같은 방)
  if (io) io.to(`conv:${conv.id}:staff`).emit('conversation:updated', { id: conv.id, conversation_id: conv.id, business_id: conv.business_id });
}

async function addCueParticipant(conv) {
  // Cue 를 켜면 Cue 사용자를 참여자로 넣는다 — 켠 방의 참여자 목록에 Cue 가 보이게(설계 검토 5). 접근 판정은 바꾸지 않는다.
  try {
    const biz = await Business.findByPk(conv.business_id, { attributes: ['cue_user_id'] });
    if (biz?.cue_user_id) await joinParticipant(conv.id, biz.cue_user_id, 'member');
  } catch (e) { console.warn('[conversation_cue] add cue participant', e.message); }
}

async function statePayload(conv) {
  const business = await Business.findByPk(conv.business_id, { attributes: ['id', 'cue_mode', 'cue_paused'] });
  const usage = await require('../services/cue_orchestrator').checkUsageLimit(conv.business_id, { automatic: true }).catch(() => null);
  const unlimited = usage && usage.limit >= Number.MAX_SAFE_INTEGER;
  return {
    room_mode: cueReplyMode.roomChoice(conv),
    workspace_mode: cueReplyMode.normalizeWorkspaceMode(business?.cue_mode),
    workspace_paused: !!business?.cue_paused,
    effective: cueReplyMode.resolveCueReplyMode(business || {}, conv),
    blocked: cueReplyMode.blockedReason(business || {}, conv, usage),
    usage: usage ? { total: usage.total, limit: unlimited ? null : usage.limit } : null,
  };
}

router.get('/:businessId/:id/cue', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const conv = await loadStaffConversation(req, res);
    if (!conv) return;
    if (conv.channel_type !== 'customer') return errorResponse(res, 'not_customer_channel', 409, 'not_customer_channel');
    return successResponse(res, await statePayload(conv));
  } catch (err) { next(err); }
});

router.put('/:businessId/:id/cue', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const conv = await loadStaffConversation(req, res);
    if (!conv) return;
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409, 'team_channel_locked');
    if (conv.channel_type !== 'customer') return errorResponse(res, 'not_customer_channel', 409, 'not_customer_channel');
    const mode = req.body?.mode;
    if (!cueReplyMode.ROOM_CHOICES.includes(mode)) return errorResponse(res, 'invalid_mode', 400, 'invalid_mode');
    const before = cueReplyMode.roomChoice(conv);
    if (before !== mode) {
      if (mode === 'off') {
        await conv.update({ cue_enabled: false });   // 방 값(cue_reply_mode)은 그대로 둔다 — 옛 /cue/resume 으로 켜면 그 값으로 돌아온다(화면 4택은 켤 때 값을 새로 정함)
      } else {
        if (!conv.cue_enabled) await addCueParticipant(conv);
        await conv.update({ cue_enabled: true, cue_reply_mode: mode === 'inherit' ? null : mode });
      }
      await createAuditLog({
        userId: req.user.id, businessId: conv.business_id, action: 'cue.room_mode_change',
        targetType: 'Conversation', targetId: conv.id,
        oldValue: { mode: before }, newValue: { mode },
      });
      emitUpdated(req, conv);
    }
    return successResponse(res, await statePayload(conv));
  } catch (err) { next(err); }
});

// 옛 문 — 끄기/켜기(켜기 = 방 값 그대로 · 고객은 403)
// deadroute-exempt: 옛 문 — 화면은 PUT …/cue 를 쓴다. 외부·옛 번들 호출을 위해 남기고 직원만으로 막았다(Fable 설계 D)
router.post('/:businessId/:id/cue/pause', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const conv = await loadStaffConversation(req, res);
    if (!conv) return;
    await conv.update({ cue_enabled: false });
    await createAuditLog({ userId: req.user.id, businessId: conv.business_id, action: 'cue.pause', targetType: 'Conversation', targetId: conv.id });
    emitUpdated(req, conv);
    successResponse(res, { cue_enabled: false });
  } catch (err) { next(err); }
});

// deadroute-exempt: 옛 문 — 화면은 PUT …/cue 를 쓴다. 외부·옛 번들 호출을 위해 남기고 직원만으로 막았다(Fable 설계 D)
router.post('/:businessId/:id/cue/resume', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const conv = await loadStaffConversation(req, res);
    if (!conv) return;
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방은 Cue 끔(Fable 검증 비차단 1)
    await addCueParticipant(conv);
    await conv.update({ cue_enabled: true });
    await createAuditLog({ userId: req.user.id, businessId: conv.business_id, action: 'cue.resume', targetType: 'Conversation', targetId: conv.id });
    emitUpdated(req, conv);
    successResponse(res, { cue_enabled: true });
  } catch (err) { next(err); }
});

// ── 채팅 AI 작성·다듬기 ──────────────────────────────────
// 한도 = 메일 AI 와 같은 값, 다른 이름(서로의 몫을 먹지 않게). 사용량은 워크스페이스 Cue(cue_usage 'chat_compose').
const chatAiLimiter = perUserDaily('chat-ai-draft', { perMin: 10, perDay: 200 });

async function recentContextLines(conv, me) {
  const { Message, BusinessMember, Business: Biz } = require('../models');
  const { CLIENT_VISIBLE_MESSAGE_WHERE } = require('../utils/messageVisibility');
  const rows = await Message.findAll({
    where: { conversation_id: conv.id, kind: 'text', ...CLIENT_VISIBLE_MESSAGE_WHERE },
    attributes: ['id', 'sender_id', 'content', 'is_ai'],
    order: [['id', 'DESC']], limit: 8,
  });
  if (!rows.length) return [];
  const staffIds = new Set((await BusinessMember.findAll({
    where: { business_id: conv.business_id, user_id: { [Op.ne]: null } }, attributes: ['user_id', 'role'],
  })).map((m) => Number(m.user_id)));
  const biz = await Biz.findByPk(conv.business_id, { attributes: ['cue_user_id'] });
  // 이름은 싣지 않는다(계정 이름 노출·표시명 규칙을 피함) — 역할만: 나 / 우리 팀 / 상대 / Cue
  const label = (m) => {
    const sid = Number(m.sender_id);
    if (m.is_ai || (biz?.cue_user_id && sid === Number(biz.cue_user_id))) return 'Cue (AI)';
    if (sid === Number(me)) return 'Me';
    if (conv.channel_type === 'platform') return staffIds.has(sid) ? 'My team' : 'PlanQ support';
    if (conv.channel_type === 'customer') return staffIds.has(sid) ? 'My team' : 'Customer';
    return 'Teammate';
  };
  return rows.reverse()
    .map((m) => ({ who: label(m), text: String(m.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) }))
    .filter((x) => x.text)
    .map((x) => `${x.who}: ${x.text}`);
}

router.post('/:businessId/:id/ai-compose', // audit-exempt: 초안만 돌려준다(저장·발송 없음 · 사용량은 cue_usage)
  authenticateToken, attachWorkspaceScope(), ...chatAiLimiter, async (req, res, next) => {
    try {
      const conv = await loadStaffConversation(req, res);
      if (!conv) return;
      const instruction = String((req.body || {}).instruction || '').trim().slice(0, 1000);
      const currentDraft = String((req.body || {}).current_draft || '').trim().slice(0, 2000) || null;
      // 지시 없이 초안만 있으면 «다듬기» — 채팅은 대충 쓴 걸 고치는 게 주 용도. 둘 다 없으면 쓸 근거가 없다.
      if (!instruction && !currentDraft) return errorResponse(res, 'instruction_required', 400, 'instruction_required');
      const biz = await Business.findByPk(conv.business_id, { attributes: ['id', 'name', 'brand_name', 'default_language'] });
      const { detectLang } = require('../services/emailBodyClean');
      const recentLines = await recentContextLines(conv, req.user.id);
      const language = detectLang(currentDraft || instruction, biz?.default_language || 'ko');
      const audience = conv.channel_type === 'customer' ? 'customer' : (conv.channel_type === 'platform' ? 'platform' : 'team');
      const out = await require('../services/cue_orchestrator').generateChatComposeDraft(conv.business_id, {
        businessName: (biz && (biz.brand_name || biz.name)) || null,
        instruction, currentDraft, recentLines, audience, language,
      });
      if (out.error === 'usage_limit_exceeded') return errorResponse(res, 'cue_usage_limit_exceeded', 429, 'cue_usage_limit_exceeded');
      if (out.error === 'llm_unavailable') return errorResponse(res, 'ai_unavailable', 503, 'ai_unavailable');
      if (out.error) return errorResponse(res, 'ai_empty', 502, 'ai_empty');
      return successResponse(res, { suggestion: out.content, usage: out.usage ? { total: out.usage.total, limit: out.usage.limit >= Number.MAX_SAFE_INTEGER ? null : out.usage.limit } : null });
    } catch (err) { next(err); }
  });

module.exports = router;
