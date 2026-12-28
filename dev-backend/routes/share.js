// 통합 공유 — entity 무관 발송 라우트 (사이클 N+4 5차)
//
// POST /api/share/email
//   body: { entity_type, entity_id, to, message? }
//   entity_type ∈ ['task', 'file', 'kb_document', 'calendar_event']
//   to: string | string[] (이메일)
//   share_token 자동 발급 (없으면).
//   응답: { share_url, results: [{ to, sent }] }

const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { Task, File, KbDocument, CalendarEvent, Business, User, Conversation } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { getUserScope, isMemberOrAbove } = require('../middleware/access_scope');
const { applyShareUpdate } = require('../services/share_helper');
const { blocksExternalShare } = require('../services/securityLevel');
const { sendEntityShareEmail } = require('../services/emailService');
const { appUrl } = require('../utils/appUrl');
const APP_URL = appUrl();

const ENTITY_CONFIG = {
  task: {
    model: Task,
    titleField: 'title',
    publicPath: 'tasks',
    cardLabel: '업무',
    cardType: 'task',
    extraMeta: (e) => ({ task_id: e.id, status: e.status, due_date: e.due_date }),
  },
  file: {
    model: File,
    titleField: 'file_name',
    publicPath: 'files',
    cardLabel: '파일',
    cardType: 'file',
    extraMeta: (e) => ({ file_id: e.id, mime_type: e.mime_type, file_size: Number(e.file_size || 0) }),
  },
  kb_document: {
    model: KbDocument,
    titleField: 'title',
    publicPath: 'kb',
    cardLabel: '대화 자료',
    cardType: 'kb_document',
    extraMeta: (e) => ({ kb_id: e.id, source_type: e.source_type }),
  },
  calendar_event: {
    model: CalendarEvent,
    titleField: 'title',
    publicPath: 'calendar',
    cardLabel: '일정',
    cardType: 'calendar_event',
    extraMeta: (e) => ({ event_id: e.id, start_at: e.start_at, end_at: e.end_at }),
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 이 사람이 이 자료를 **밖으로 내보낼 수 있나** — 각 자료의 자기 공유 라우트와 **같은 검사**를 여기서도 한다.
 *   2026-09-27 점검: 이 공용 경로는 «멤버인가» 만 봐서, 자기 라우트가 막는 것(남의 «나만 보기» 파일·Q info,
 *   L1/L2 일정, 외부 공유 금지 첨부가 붙은 업무)을 이메일·채팅으로 우회해 링크를 뽑을 수 있었다.
 * @returns {null | { status: number, code: string }}
 */
async function shareDenied(entityType, entity, req, scope) {
  const as = require('../middleware/access_scope');
  const uid = req.user.id;
  if (entityType === 'task') {
    if (!(await as.canAccessTask(uid, entity, scope))) return { status: 403, code: 'forbidden' };
    if (scope.isClient && entity.created_by !== uid && entity.assignee_id !== uid) return { status: 403, code: 'forbidden' };
    if (await require('../services/taskPublicShare').shareBlockedBy(entity)) return { status: 403, code: 'security_level_blocks_share' };
    return null;
  }
  if (entityType === 'file') {
    // 열람 요청 승인만으로 읽는 사람은 밖으로 못 낸다(access_scope.canShareFile — 승인 = 읽기 전용)
    if (!(await as.canShareFile(scope, uid, entity))) return { status: 403, code: 'forbidden' };
    return null;
  }
  if (entityType === 'kb_document') {
    if (!(await as.canAccessKbDocumentByLevel(uid, entity, scope))) return { status: 403, code: 'forbidden' };
    return null;
  }
  if (entityType === 'calendar_event') {
    if (!isMemberOrAbove(scope) && entity.created_by !== uid) return { status: 403, code: 'forbidden' };
    // #104 — 달력 자기 공유 라우트와 같은 규칙: 나만보기(L1)·팀 비공개(L2) 일정은 공개 링크 금지.
    if (entity.vlevel === 'L1' || entity.vlevel === 'L2' || entity.visibility === 'personal') return { status: 403, code: 'cannot_share_private_event' };
    return null;
  }
  return { status: 400, code: 'unsupported_entity_type' };
}

// 비용폭탄 H2 — 공유 메일 발송 per-user rate-limit (수신자 캡과 함께 무제한 발송 루프 차단).
const shareEmailLimiter = require('../middleware/costGuard').perUserDaily('share-email', { perMin: 10, perDay: 100, message: '공유 메일 발송이 너무 잦습니다. 잠시 후 다시 시도하세요.' });
router.post('/email', authenticateToken, ...shareEmailLimiter, async (req, res, next) => {
  try {
    const { entity_type, entity_id, to, message } = req.body || {};
    const cfg = ENTITY_CONFIG[entity_type];
    if (!cfg) return errorResponse(res, 'unsupported_entity_type', 400);
    if (!entity_id) return errorResponse(res, 'entity_id_required', 400);

    const recipients = Array.isArray(to)
      ? to
      : (typeof to === 'string' ? to.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean) : []);
    if (recipients.length === 0) return errorResponse(res, 'to_required', 400);
    // 비용폭탄 H2 — 요청당 수신자 수 캡 (단일 요청이 수천 통 발송하는 루프 차단).
    if (recipients.length > 20) return errorResponse(res, 'too_many_recipients', 400);
    for (const e of recipients) {
      if (!EMAIL_RE.test(e)) return errorResponse(res, `invalid_email:${e}`, 400);
    }

    const entity = await cfg.model.findByPk(entity_id, {
      include: [{ model: Business, attributes: ['id', 'name', 'brand_name'], required: false }],
    });
    if (!entity) return errorResponse(res, 'not_found', 404);
    // soft-delete 체크 (file 만 deleted_at 컬럼)
    if (entity_type === 'file' && entity.deleted_at) return errorResponse(res, 'not_found', 404);
    // D4 #62 — 보안등급 게이트: 일반 외 자료(file/kb_document) 외부 공유 차단
    if (blocksExternalShare(entity)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }

    const scope = await getUserScope(req.user.id, entity.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope) && entity.created_by !== req.user.id && entity.uploader_id !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }
    {
      const denied = await shareDenied(entity_type, entity, req, scope);
      if (denied) return errorResponse(res, denied.code, denied.status, denied.code);
    }

    // share_token 자동 발급 (없으면)
    const r = await applyShareUpdate(entity, {});
    const shareUrl = `${APP_URL}/public/${cfg.publicPath}/${r.token}`;
    const sender = await User.findByPk(req.user.id, { attributes: ['name'] });
    // 공유 이메일 발신자명 = 워크스페이스 표시명 우선(계정명 노출 금지, #132 계열)
    const { getMemberDisplayName } = require('../services/displayName');
    const senderDisp = await getMemberDisplayName(entity.business_id, req.user.id, sender?.name);
    const wsSender = await require('../services/workspaceSender').loadWorkspaceSender(entity.business_id);
    const entityTitle = String(entity[cfg.titleField] || '');

    const results = [];
    for (const email of recipients) {
      const ok = await sendEntityShareEmail({
        to: email,
        entityType: entity_type,
        entityTitle,
        senderName: senderDisp.name || '',
        ...wsSender,
        message: message ? String(message).slice(0, 1000) : null,
        shareUrl,
        hasPassword: !!entity.share_password_hash,
        businessId: entity.business_id ?? null,
      });
      results.push({ to: email, sent: ok });
    }
    require('../services/auditService').logAudit(req, { action: 'share.email', targetType: String(entity_type), targetId: entity.id, businessId: entity.business_id ?? null,
      newValue: { recipients: results.map((x) => x.to), sent: results.filter((x) => x.sent).length } }); // 감사 — 외부 발송(토큰 미기록)
    return successResponse(res, { share_url: shareUrl, share_token: r.token, results, mail_disabled: require('../services/emailService').mailSendingOff() });
  } catch (err) { next(err); }
});

// POST /api/share/chat
//   body: { entity_type, entity_id, conversation_id, message? }
//   대화방에 카드 메시지 전송. share_token 자동 발급.
//   응답: { share_url, share_token, message: { id } }
router.post('/chat', authenticateToken, async (req, res, next) => {
  try {
    const { entity_type, entity_id, conversation_id, message } = req.body || {};
    const cfg = ENTITY_CONFIG[entity_type];
    if (!cfg) return errorResponse(res, 'unsupported_entity_type', 400);
    if (!entity_id) return errorResponse(res, 'entity_id_required', 400);
    const convId = Number(conversation_id || 0);
    if (!convId) return errorResponse(res, 'conversation_id_required', 400);

    const entity = await cfg.model.findByPk(entity_id);
    if (!entity) return errorResponse(res, 'not_found', 404);
    if (entity_type === 'file' && entity.deleted_at) return errorResponse(res, 'not_found', 404);
    // D4 #62 — 보안등급 게이트: 일반 외 자료 채팅 공유 차단 (옛 /chat 누락 갭 보완)
    if (blocksExternalShare(entity)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }

    const scope = await getUserScope(req.user.id, entity.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope) && entity.created_by !== req.user.id && entity.uploader_id !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }
    {
      const denied = await shareDenied(entity_type, entity, req, scope);
      if (denied) return errorResponse(res, denied.code, denied.status, denied.code);
    }

    // 대화방은 같은 워크스페이스여야 함
    const conv = await Conversation.findOne({ where: { id: convId, business_id: entity.business_id } });
    if (!conv) return errorResponse(res, 'invalid_conversation_id', 400);
    // 내가 들어갈 수 있는 대화방에만 카드를 꽂는다(같은 워크스페이스라도).
    if (!(await require('../middleware/access_scope').canAccessConversation(req.user.id, conv, scope))) {
      return errorResponse(res, 'forbidden', 403);
    }

    // share_token 자동 발급
    const r = await applyShareUpdate(entity, {});
    const shareUrl = `${APP_URL}/public/${cfg.publicPath}/${r.token}`;
    const entityTitle = String(entity[cfg.titleField] || '');
    const userMessage = message ? String(message).slice(0, 1000) : '';
    const fallbackContent = userMessage
      ? `[${cfg.cardLabel}] ${entityTitle} — ${userMessage}`
      : `[${cfg.cardLabel}] ${entityTitle}`;

    // 카드 쓰기는 services/chatPost 한 문 — 방송·알림까지(2026-10-08 0-H, 옛: Message.create 만).
    const msg = await require('../services/chatPost').postCardMessage({
      conv, senderId: req.user.id, content: fallbackContent, io: req.app.get('io'),
      meta: {
        card_type: cfg.cardType,
        share_token: r.token,
        share_url: shareUrl,
        title: entityTitle,
        note: userMessage || null,
        has_password: !!entity.share_password_hash,
        ...cfg.extraMeta(entity),
      },
    });

    return successResponse(res, {
      share_url: shareUrl,
      share_token: r.token,
      message: { id: msg.id, conversation_id: conv.id },
    });
  } catch (err) { next(err); }
});

// GET /api/share/conversations?business_id=N
//   ShareModal 의 채팅방 탭에서 사용 — 워크스페이스의 대화방 목록.
//   카드 발송 가능한 대화방만 (참여중인 멤버).
router.get('/conversations', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id || 0);
    if (!businessId) return errorResponse(res, 'business_id_required', 400);

    const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    if (!isMemberOrAbove(scope)) return errorResponse(res, 'forbidden', 403);

    // 고를 수 있는 방 = 볼 수 있는 방 — 대화방 목록과 같은 술어(사적 대화방은 참여자만, 2026-10-09 D3).
    const listWhere = await require('../middleware/access_scope').conversationListWhere(req.user.id, businessId, scope);
    if (!listWhere) return successResponse(res, []);
    const convs = await Conversation.findAll({
      where: { [Op.and]: [listWhere, { business_id: businessId, archived_at: null }] },
      attributes: ['id', 'title', 'last_message_at'],
      order: [['last_message_at', 'DESC']],
      limit: 50,
    });
    return successResponse(res, convs.map(c => ({
      id: c.id,
      title: c.title || `#${c.id}`,
      last_message_at: c.last_message_at,
    })));
  } catch (err) { next(err); }
});

module.exports = router;
