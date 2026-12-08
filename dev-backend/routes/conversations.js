const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Conversation, ConversationParticipant, Message, User, Client, Business, Project, ProjectMember, BusinessMember } = require('../models');
const { sequelize } = require('../config/database');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { attachWorkspaceScope, conversationListWhere, canAccessConversation, isMemberOrAbove, getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { serializeMessageAttachments } = require('../services/filePreview');
const { maskDeletedMessages } = require('../utils/deletedMessage');
const { CLIENT_VISIBLE_MESSAGE_WHERE, clientVisibleSql, isVisibleToClient, NOT_REJECTED_DRAFT_WHERE, staffVisibleSql } = require('../utils/messageVisibility');
const { createAuditLog } = require('../middleware/audit');
const { touchOwnRow, ownRows, mutedConversationIds, joinParticipant, promoteSpeaker, removeRows, countOthers } = require('../services/convParticipants');
const cueOrchestrator = require('../services/cue_orchestrator');
const kbService = require('../services/kb_service');
const { applyMemberDisplayName, applyMemberDisplayNameOne, getMemberNameMap, applyGuestDisplayName } = require('../services/displayName');

// 워크스페이스 관리 판정 — owner·admin·platform_admin 한 함수(0-E E-1, middleware/access_scope)
const { isWorkspaceAdminReq, isPlatformConversation } = require('../middleware/access_scope');
const { isTeamConversation } = require('../services/team_channel');
const { appUrl } = require('../utils/appUrl');
const isAdmin = isWorkspaceAdminReq;

// ─────────────────────────────────────────────────────────
// 사이드바 전역 unread — 사용자의 모든 가입 워크스페이스 합산.
// 사용자 호소 (2026-05-26): "다른 워크스페이스에 메시지 와도 사이드바에서 안 보임"
// 응답: { total: 43, by_business: { 6: 35, 7: 8, 3: 0 } }
// 라우트 정의 순서 — `/:businessId` 보다 먼저 (Express 순서 매칭, feedback_express_route_order.md)
// ─────────────────────────────────────────────────────────
router.get('/me/unread-total-all', authenticateToken, async (req, res, next) => {
  try {
    const uid = req.user.id;
    // 1) 사용자가 접근 가능한 모든 워크스페이스 — 4 경로 합집합
    //    (a) BusinessMember row
    //    (b) clients.user_id (Client 가입형)
    //    (c) clients.invite_email = user.email (이메일 초대형)
    //    (d) project_members → projects.business_id (멤버 아닌데 프로젝트 참여)
    const [bizRows] = await sequelize.query(
      `SELECT business_id FROM business_members WHERE user_id = :uid
       UNION
       SELECT business_id FROM clients WHERE user_id = :uid
       UNION
       SELECT business_id FROM clients WHERE invite_email = (SELECT email FROM users WHERE id = :uid)
       UNION
       SELECT DISTINCT p.business_id FROM project_members pm
         INNER JOIN projects p ON p.id = pm.project_id
        WHERE pm.user_id = :uid`,
      { replacements: { uid } }
    );
    const bizIds = bizRows.map(r => r.business_id).filter(Boolean);
    if (bizIds.length === 0) return successResponse(res, { total: 0, by_business: {} });

    // 2) 각 워크스페이스마다 conversationListWhere(권한 필터) 적용 → conv id 수집
    const byBiz = {};
    let total = 0;
    for (const bizId of bizIds) {
      // scope 인자 생략 → getUserScope() 자동 호출 (BusinessMember 자동 인식)
      const baseWhere = await conversationListWhere(uid, bizId);
      if (!baseWhere) continue;
      // 고객에게 안 보이는 글(내부 메모·미승인 초안·삭제)은 **세지도 않는다** —
      //   안 그러면 뱃지에 2가 뜨는데 열면 1건이라 "어디 있는지 모를 안읽음" 이 된다.
      const viewerScope = await getUserScope(uid, bizId).catch(() => null);
      const visSql = viewerScope?.isClient
        ? `AND ${clientVisibleSql('m')}`
        : `AND ${staffVisibleSql('m')}`;
      const convs = await Conversation.findAll({
        where: { ...baseWhere, status: 'active', archived_at: null },
        attributes: ['id'],
      });
      const convIds = convs.map(c => c.id);
      if (convIds.length === 0) { byBiz[bizId] = 0; continue; }
      // 안 읽음 = "내가 참여한 대화방의 새 메시지". 참여하지 않은 방(오너라서 보이기만 하는 방)까지
      // LEFT JOIN 으로 세면 last_read_at 이 없어 그 방의 모든 과거 메시지가 안 읽음으로 잡힌다
      // → 배지는 35 인데 채팅 리스트엔 표시가 없어 "어느 방을 봐야 하는지" 알 수 없었다. INNER JOIN 으로 고정.
      const [rows] = await sequelize.query(
        `SELECT COUNT(m.id) AS cnt
           FROM messages m
           INNER JOIN conversation_participants cp /* own-row: viewer 포함 — 내 읽음 커서로 내 안읽음을 센다 */
             ON cp.conversation_id = m.conversation_id AND cp.user_id = :uid
          WHERE m.conversation_id IN (:cids)
            AND m.sender_id != :uid
            ${visSql}
            AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
            AND cp.muted_at IS NULL /* 알림 끈 방은 합계에서 뺀다(docs/QTALK_MUTE_DESIGN.md §3-4) */`,
        { replacements: { uid, cids: convIds } }
      );
      const cnt = Number(rows[0]?.cnt || 0);
      byBiz[bizId] = cnt;
      total += cnt;
    }
    return successResponse(res, { total, by_business: byBiz });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// 내가 알림을 끈 대화방 id — 화면 토스트·소리 거르기용(docs/QTALK_MUTE_DESIGN.md §3-2).
//   내 행만 읽는다(접근 판정 불필요). ★ `/:businessId` 보다 먼저 선언 — 아니면 'me' 가 워크스페이스 id 로 잡힌다.
// ─────────────────────────────────────────────────────────
router.get('/me/muted', authenticateToken, async (req, res, next) => {
  try {
    return successResponse(res, { ids: await mutedConversationIds(req.user.id) });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// List conversations — client 면 자기 참여 대화방만
// ─────────────────────────────────────────────────────────
router.get('/:businessId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const baseWhere = await conversationListWhere(req.user.id, Number(req.params.businessId), req.scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    // 사이클 N+50 — SaaS readiness 상한. 후속 pin/unread 보정이 in-memory 라서 정식 pagination 응답 X.
    // 대신 last_message_at DESC 상한 1000 (max 2000) 으로 unbounded 차단. 운영 워크스페이스 conv 1000 미만 가정.
    const rawLimit = Number(req.query.limit);
    const safeLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 2000) : 1000;
    const conversations = await Conversation.findAll({
      where: { ...baseWhere, status: 'active', archived_at: null },
      include: [
        { model: Client, attributes: ['id', 'display_name', 'company_name'] },
        {
          model: ConversationParticipant,
          as: 'participants',
          include: [{ model: User, attributes: ['id', 'name', 'email', 'avatar_url', 'is_ai'] }]
        }
      ],
      order: [['last_message_at', 'DESC']],
      limit: safeLimit,
    });
    // 사용자 본인의 pinned_at + last_read_at 부착 (응답 sort 용 + unread 계산).
    // ConversationParticipant 의 두 필드는 사용자별 — 같은 conv 라도 사람마다 핀/읽음 상태가 다름.
    //   ★ viewer(열어 보기만 한) 행도 내 핀·읽음 커서다 — 그래서 unscoped 인 ownRows.
    const myParts = await ownRows(req.user.id, conversations.map(c => c.id), ['conversation_id', 'pinned_at', 'last_read_at', 'muted_at']);
    const pinMap = new Map(myParts.map(p => [p.conversation_id, p.pinned_at]));
    const muteMap = new Map(myParts.map(p => [p.conversation_id, p.muted_at]));
    // 진입 시점 '여기까지 읽음' 구분선용 — markRead 전 last_read_at (frontend 가 진입 시 freeze).
    const lastReadMap = new Map(myParts.map(p => [p.conversation_id, p.last_read_at]));

    // unread_count — 단일 SQL 로 일괄 집계 (N+1 방지).
    // 본인이 보낸 메시지는 제외, last_read_at 이후 메시지만, 삭제 메시지 제외.
    let unreadMap = new Map();
    // 고객에게 안 보이는 글은 세지도, 미리 보여주지도 않는다 (utils/messageVisibility 한 술어).
    //   실측 회귀: 고객 목록 미리보기에 **내부 메모 본문**이 그대로 나갔다.
    const listVisSql = req.scope?.isClient
      ? `AND ${clientVisibleSql('m')}`
      : `AND ${staffVisibleSql('m')}`;
    const convIds = conversations.map(c => c.id);
    if (convIds.length > 0) {
      const [rows] = await sequelize.query(
        `SELECT m.conversation_id AS cid, COUNT(m.id) AS cnt
           FROM messages m
           INNER JOIN conversation_participants cp /* own-row: viewer 포함 — 내 읽음 커서로 내 안읽음을 센다 */
             ON cp.conversation_id = m.conversation_id AND cp.user_id = :uid
          WHERE m.conversation_id IN (:cids)
            AND m.sender_id != :uid
            ${listVisSql}
            AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
          GROUP BY m.conversation_id`,
        { replacements: { uid: req.user.id, cids: convIds } }
      );
      unreadMap = new Map(rows.map(r => [r.cid, Number(r.cnt)]));
    }

    // 사이클 N+15-D — WhatsApp 패턴 last_message preview.
    // 채팅 리스트에서 채팅방 이름 아래 한 줄로 마지막 대화 표시 → 사용자가 어떤 대화인지 즉시 인식.
    let lastMsgMap = new Map();
    // 미리보기도 같은 술어 — 고객에게 '마지막 메시지' 는 **고객이 볼 수 있는 마지막 메시지**다.
    const previewVisSql = req.scope?.isClient
      ? `AND ${clientVisibleSql('msg')}`
      : `AND ${staffVisibleSql('msg')}`;
    if (convIds.length > 0) {
      // 워크스페이스 표시명 우선 — BusinessMember.name → users.name fallback.
      // 같은 conv 리스트는 단일 business_id 안이라 bm JOIN 1회로 충분.
      const [lastRows] = await sequelize.query(
        `SELECT m1.conversation_id AS cid, m1.content, m1.sender_id, m1.kind, m1.is_ai,
                m1.created_at,
                -- 게스트는 **메시지에 박제된 이름**이 원천이다. 여기서 u.name 만 보면
                --   방 안에서는 "홍길동", 좌측 목록에서는 "게스트" 로 **같은 사람이 두 이름**이 된다
                --   (Fable 실측 2026-09-02). 서버 헬퍼(applyGuestDisplayName)와 같은 술어:
                --   is_guest = 1 이고 meta.guest.name 이 있으면 그 값.
                --   ★ 이 주석 안에 백틱을 쓰면 바깥 템플릿 문자열이 끊긴다 (memory feedback_styled_comment_backtick).
                -- ★ JSON_TYPE 으로 본다. meta 에 name:null 이 들어 있으면
                --   JSON_UNQUOTE(JSON_EXTRACT(...)) 가 **문자열 'null'** 을 돌려주고
                --   IS NOT NULL 검사를 통과한다 → 미리보기에 "null" 이 이름으로 떴다(실측).
                CASE WHEN u.is_guest = 1
                       AND JSON_TYPE(JSON_EXTRACT(m1.meta, '$.guest.name')) = 'STRING'
                     THEN JSON_UNQUOTE(JSON_EXTRACT(m1.meta, '$.guest.name'))
                     ELSE COALESCE(NULLIF(bm.name, ''), u.name) END AS sender_name,
                CASE WHEN u.is_guest = 1 THEN NULL
                     ELSE COALESCE(bm.name_localized, u.name_localized) END AS sender_name_localized,
                (SELECT COUNT(*) FROM message_attachments ma WHERE ma.message_id = m1.id AND ma.deleted_at IS NULL) AS att_count
           FROM messages m1
           INNER JOIN (
             -- ★ MAX(id). created_at 으로 잡으면 **같은 초에 쓴 메시지가 여럿일 때 동점**이 나서
             --   방마다 여러 행이 돌아오고, 마지막에 순회된 행이 미리보기가 된다 —
             --   즉 최신이 아닌 글이 목록에 뜬다(실측). id 는 단조 증가라 동점이 없다.
             SELECT conversation_id, MAX(id) AS mid
             FROM messages msg
             WHERE msg.conversation_id IN (:cids)
               ${previewVisSql}
             GROUP BY msg.conversation_id
           ) latest ON m1.id = latest.mid
           LEFT JOIN users u ON u.id = m1.sender_id
           LEFT JOIN business_members bm ON bm.user_id = m1.sender_id AND bm.business_id = :bizId`,
        { replacements: { cids: convIds, bizId: Number(req.params.businessId) } }
      );
      for (const r of lastRows) {
        let preview = (r.content || '').trim();
        if (!preview) {
          if (r.kind === 'card') preview = '[카드]';
          else if (Number(r.att_count) > 0) preview = Number(r.att_count) === 1 ? '[첨부 1개]' : `[첨부 ${r.att_count}개]`;
        }
        // 200자 cap — 응답 크기 보호
        if (preview.length > 200) preview = preview.slice(0, 200);
        // sender_name_localized: COALESCE 결과는 driver 에 따라 string 또는 이미 파싱된 object — 양쪽 호환.
        let nameLocalized = null;
        if (r.sender_name_localized) {
          if (typeof r.sender_name_localized === 'object') {
            nameLocalized = r.sender_name_localized;
          } else {
            try { nameLocalized = JSON.parse(r.sender_name_localized); } catch { /* not JSON */ }
          }
        }
        lastMsgMap.set(r.cid, {
          content: preview,
          sender_id: r.sender_id,
          sender_name: r.sender_name || null,
          sender_name_localized: nameLocalized,
          is_ai: !!r.is_ai,
          created_at: r.created_at,
        });
      }
    }

    // 응대 상태·담당 — **직원에게만** 싣는다. 고객 응답에는 키 자체가 없다(services/convCare · docs/QTALK_CARE_DESIGN.md).
    const careMap = req.scope?.isClient ? null : await require('../services/convCare').careFor(convIds, Number(req.params.businessId));
    const teamConvId = (await Business.findByPk(Number(req.params.businessId), { attributes: ['team_conversation_id'] }))?.team_conversation_id || null;
    const enriched = conversations.map(c => {
      const obj = c.toJSON();
      obj.is_team = !!teamConvId && Number(c.id) === Number(teamConvId);   // «전체» 방(services/team_channel) — 화면이 이름 번역·맨 위
      obj.my_pinned_at = pinMap.get(c.id) || null;
      obj.my_muted_at = muteMap.get(c.id) || null;
      obj.my_last_read_at = lastReadMap.get(c.id) || null;
      obj.unread_count = unreadMap.get(c.id) || 0;
      obj.last_message_preview = lastMsgMap.get(c.id) || null;
      if (careMap) obj.care = careMap.get(c.id) || null;
      if (req.scope?.isClient) delete obj.project_auto_join;   // 고객 응답에는 싣지 않는다(Fable 판정 1)
      return obj;
    });
    // 참여자 이름 = 워크스페이스 표시명(2026-12-03 — 대화방 목록 참여자가 계정 실명으로 나갔다 · health-check displayname_wide2)
    const allParts = enriched.flatMap((o) => (Array.isArray(o.participants) ? o.participants : []));
    if (allParts.length) await applyMemberDisplayName(allParts, Number(req.params.businessId), ['User']);
    // 정렬: 핀 우선 (pinned_at NOT NULL DESC), 그 안에서 last_message_at DESC
    enriched.sort((a, b) => {
      const ap = a.my_pinned_at ? 1 : 0;
      const bp = b.my_pinned_at ? 1 : 0;
      if (ap !== bp) return bp - ap; // 핀이 위로
      if (!!a.is_team !== !!b.is_team) return a.is_team ? -1 : 1;   // 그다음 «전체» 방
      const al = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
      const bl = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
      return bl - al;
    });
    successResponse(res, enriched);
  } catch (error) { next(error); }
});

// ─────────────────────────────────────────────────────────
// Pin / Unpin (사용자별 즐겨찾기)
// ─────────────────────────────────────────────────────────
//   POST   /api/conversations/:businessId/:id/pin    — 핀
//   DELETE /api/conversations/:businessId/:id/pin    — 핀 해제
//   참여자가 아니어도 멤버 이상이면 핀 가능 (해당 사용자의 ConversationParticipant 자동 생성).
router.post('/:businessId/:id/pin', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const convId = Number(req.params.id);
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    // ★ 핀은 참여자 행을 **만든다**(findOrCreate) — 검사가 없으면 비참여자가 사적 대화방을 id 로 핀해
    //   참여자가 되어 규칙을 우회한다(2026-10-09 D3). 읽음 처리(/read)와 같은 술어를 먼저 본다.
    if (!(await canAccessConversation(req.user.id, conv))) return errorResponse(res, 'conversation_not_found', 404);
    // 참여자가 아니면 «보는 중» 행에 핀만 담는다 — 핀했다고 참여자가 되지 않는다(2026-10-15 Fable A).
    const part = await touchOwnRow(convId, req.user.id, { pinned_at: new Date() });
    // 다중 디바이스 동기화 — 같은 user 의 모든 socket 에 핀 상태 broadcast
    const io = req.app.get('io');
    if (io) io.to(`user:${req.user.id}`).emit('conversation:pin', { conversation_id: convId, pinned_at: part.pinned_at });
    return successResponse(res, { pinned_at: part.pinned_at });
  } catch (err) { next(err); }
});
router.delete('/:businessId/:id/pin', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const convId = Number(req.params.id);
    const [part] = await ownRows(req.user.id, [convId]);   // viewer 행의 핀도 푼다
    if (part && part.pinned_at) {
      await part.update({ pinned_at: null });
    }
    // 다중 디바이스 동기화 — 같은 user 의 모든 socket 에 핀 해제 broadcast
    const io = req.app.get('io');
    if (io) io.to(`user:${req.user.id}`).emit('conversation:pin', { conversation_id: convId, pinned_at: null });
    return successResponse(res, { pinned_at: null });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// 대화방 알림 끄기/켜기 (사람별) — docs/QTALK_MUTE_DESIGN.md §3-2 (Fable DESIGN-READY)
//   PUT /api/conversations/:businessId/:id/mute  { muted: true|false }
//   보통 메시지 알림만 막는다(@멘션·담당 배정은 그대로) — 판정은 routes/notifications.js notify() 한 곳.
//   ★ 판정 먼저, 행은 나중 — 끄기는 «보는 중» 행을 **만든다**(touchOwnRow). 검사 없이 만들면 비참여자가 사적 방에
//     행을 심는다(핀과 같은 구멍, 2026-10-09 D3). 접근 불가·없는 방은 둘 다 404(방이 있는지조차 알리지 않는다).
//   고객도 쓴다 → checkBusinessAccess(멤버 전용) 대신 /read 와 같은 attachWorkspaceScope.
// ─────────────────────────────────────────────────────────
// audit-exempt: 개인 표시 상태(핀·읽음과 같다) — 내용·공개 범위·다른 사람 무변경
router.put('/:businessId/:id/mute', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const convId = Number(req.params.id);
    const { muted } = req.body || {};
    if (typeof muted !== 'boolean') return errorResponse(res, 'muted_boolean_required', 400);
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'conversation_not_found', 404);
    let mutedAt = null;
    if (muted) {
      const [prev] = await ownRows(req.user.id, [convId], ['id', 'muted_at']);
      const row = (prev && prev.muted_at) ? prev : await touchOwnRow(convId, req.user.id, { muted_at: new Date(Math.floor(Date.now() / 1000) * 1000) });   // 초 단위 — DB(DATETIME)와 같은 값을 돌려준다
      mutedAt = row.muted_at;
      // 끄기 직전에 생긴 이 방의 내 안읽음 «보통 메시지» 알림 — 5분 뒤 재알림 메일(unreadEscalationCron)이 나가지 않게 막는다.
      //   멘션은 그대로 둔다(끈 방에서도 오는 것과 같은 규칙).
      try {
        const { Notification } = require('../models');
        await Notification.update(
          { email_escalated_at: new Date() },
          { where: {
            user_id: req.user.id, event_kind: 'message', read_at: null, email_escalated_at: null,
            entity_type: { [Op.in]: ['conversation', 'Conversation'] }, entity_id: convId,
          } },
        );
      } catch (e) { console.warn('[conv mute escalate-off]', e.message); }
    } else {
      // 켜기는 행을 만들지 않는다 — 없으면 원래 켜져 있는 것이다.
      const [row] = await ownRows(req.user.id, [convId], ['id', 'muted_at']);
      if (row && row.muted_at) await row.update({ muted_at: null });
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('conversation:mute', { conversation_id: convId, business_id: businessId, muted_at: mutedAt });
      io.to(`user:${req.user.id}`).emit('inbox:refresh', { reason: 'conversation_mute', conversation_id: convId });
    }
    return successResponse(res, { muted_at: mutedAt });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// Read 처리 — 대화방 진입 시 last_read_at = NOW()
//   PUT /api/conversations/:businessId/:id/read
//   참여자가 아니어도 워크스페이스 멤버 이상이면 자동으로 ConversationParticipant 생성
//   (핀과 동일 — 핀 안 한 채팅도 읽으면 unread 카운터 0 으로 정확하게 유지)
// ─────────────────────────────────────────────────────────
// ★ `checkBusinessAccess`(memberOnly) 를 쓰면 **고객은 자기 대화방도 읽음 처리를 못 한다** —
//   `business_members` 행이 없기 때문이다. 그러면 숫자 뱃지가 영영 안 사라진다
//   (2026-09-02 운영 재현: Client 계정이 대화를 열어도 `/read` 403).
//   접근 판정은 `canAccessConversation` 이 한다 — 참여자면 통과, 아니면 403.
router.put('/:businessId/:id/read', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const convId = Number(req.params.id);
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // ★ 열어 본 것은 참여가 아니다(2026-10-15 Fable A) — 참여자가 아니면 «보는 중»(is_viewer) 행에
    //   읽음 커서만 담는다. 예전엔 여기서 role member 참여자를 만들어 초대 안 한 사람이 참여자 목록·@·알림에 들어갔다.
    // 읽음 숫자는 «이번에 새로 읽은 구간» 만 올린다 — 이전 커서를 같이 실어야 같은 사람이 머무는 동안
    //   markRead 가 반복돼도 이미 센 메시지에 또 +1 하지 않는다. viewer 는 분모에 없으니 방송하지 않는다.
    const [prevRow] = await ownRows(req.user.id, [convId], ['last_read_at', 'is_viewer']);
    const prevLastReadAt = prevRow ? prevRow.last_read_at : null;
    // 칸이 초 단위(MySQL 반올림)라 다음 정각 초로 올려 둔다 — 방송한 값 = 저장된 값(다음 방송의 prev)이 되고,
    //   같은 초에 반올림돼 «읽은 시각보다 늦게» 찍힌 메시지가 안 읽음으로 남지 않는다.
    const part = await touchOwnRow(convId, req.user.id, { last_read_at: new Date(Math.ceil(Date.now() / 1000) * 1000) });
    // 대화 진입 = 그 대화 관련 미읽음 알림도 읽은 것 → Notification.read_at 마킹.
    //   목적: 미읽음 이메일 에스컬레이션(unreadEscalationCron)이 자리에 있는 사용자에게 안 가게.
    //   (push 못 받아도 사용자가 대화를 직접 열어 봤으면 에스컬레이션 불필요)
    let notifRead = 0;
    try {
      const { Notification } = require('../models');
      [notifRead] = await Notification.update(
        { read_at: new Date() },
        { where: {
            user_id: req.user.id, read_at: null,
            event_kind: { [Op.in]: ['message', 'mention', 'comment_mention'] },
            entity_type: 'conversation', entity_id: convId,
        } },
      );
    } catch (e) { /* best-effort — 읽음 처리 실패가 대화 진입을 막지 않음 */ }
    // 같은 사람의 다른 기기(데스크탑 앱·다른 탭)에도 «내가 읽었다» — 안 읽음 숫자·종 숫자를 바로 맞춘다.
    //   2026-11-18 Irene «모바일에서 확인했는데 데스크탑앱은 확인 안 된 걸로». 아래 conversation:read 는
    //   그 대화방을 연 소켓(conv:<id>)에만 가고 «남이 읽음» 숫자용이라, 다른 기기의 내 숫자는 창을 다시 볼 때까지 그대로였다.
    //   신호만 싣는다(대화 id·워크스페이스·시각) — 받는 쪽이 자기 숫자를 0 으로 두거나 다시 센다.
    const ioSelf = req.app.get('io');
    if (ioSelf) {
      ioSelf.to(`user:${req.user.id}`).emit('conversation:self-read', {
        conversation_id: convId, business_id: businessId, last_read_at: part.last_read_at,
      });
      if (notifRead > 0) ioSelf.to(`user:${req.user.id}`).emit('notification:read', { conversation_id: convId });
    }
    // 사이클 N+15-C — 같은 conv room 의 다른 참여자에게 "이 user 가 읽었음" broadcast.
    // 발송자는 자기 메시지의 read_by_count 를 실시간 +1.
    const io = req.app.get('io');
    if (io && !part.is_viewer) {
      io.to(`conv:${convId}`).emit('conversation:read', {
        conversation_id: convId,
        user_id: req.user.id,
        last_read_at: part.last_read_at,
        prev_last_read_at: prevLastReadAt,
      });
    }
    return successResponse(res, { last_read_at: part.last_read_at });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// 사이드바용 — 워크스페이스 전체 대화방의 토탈 unread 카운트.
//   GET /api/conversations/:businessId/unread-total
//   응답: { total: 12, by_conversation: { 1: 3, 5: 9 } }
// ─────────────────────────────────────────────────────────
router.get('/:businessId/unread-total', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const baseWhere = await conversationListWhere(req.user.id, Number(req.params.businessId), req.scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    const conversations = await Conversation.findAll({
      where: { ...baseWhere, status: 'active', archived_at: null },
      attributes: ['id'],
    });
    const convIds = conversations.map(c => c.id);
    if (convIds.length === 0) return successResponse(res, { total: 0, by_conversation: {} });
    // 고객에게 안 보이는 글(내부 메모·미승인 초안·삭제)은 **세지 않는다** — 목록·상세와 한 술어.
    //   안 그러면 뱃지 2인데 열면 1건이라 "찾을 수 없는 안읽음" 이 남는다 (실측 회귀).
    const totVisSql = req.scope?.isClient
      ? `AND ${clientVisibleSql('m')}`
      : `AND ${staffVisibleSql('m')}`;
    const [rows] = await sequelize.query(
      `SELECT m.conversation_id AS cid, COUNT(m.id) AS cnt, MAX(cp.muted_at IS NOT NULL) AS muted
         FROM messages m
         LEFT JOIN conversation_participants cp /* own-row: viewer 포함 — 내 읽음 커서 */
           ON cp.conversation_id = m.conversation_id AND cp.user_id = :uid
        WHERE m.conversation_id IN (:cids)
          AND m.sender_id != :uid
          ${totVisSql}
          AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
        GROUP BY m.conversation_id`,
      { replacements: { uid: req.user.id, cids: convIds } }
    );
    const byConv = {};
    let total = 0;
    // 알림 끈 방은 total 에서만 뺀다 — 방별 숫자(by_conversation)는 그대로(docs/QTALK_MUTE_DESIGN.md §3-4)
    rows.forEach(r => { byConv[r.cid] = Number(r.cnt); if (!Number(r.muted)) total += Number(r.cnt); });
    return successResponse(res, { total, by_conversation: byConv });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// Create conversation
// ─────────────────────────────────────────────────────────
router.post('/:businessId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const {
      title, client_id, participant_ids, participant_user_ids,
      project_id, channel_type,
      auto_extract_enabled, translation_enabled, translation_languages,
      project_auto_join,
    } = req.body;

    const business = await Business.findByPk(req.params.businessId);
    if (!business) return errorResponse(res, 'Workspace not found', 404);

    // 플랜 쿼터 — 대화방 수 한도
    const planCan = await require('../services/plan').can(req.params.businessId, 'create_conversation');
    if (!planCan.ok) {
      // ★ 거절 이유는 **한도만이 아니다** — 구독 비활성(subscription_inactive)도 여기로 온다. 여태 이유를 안 보고
      //   "대화방 수 한도 초과 (최대 undefined개)" 를 말했다(limit 이 없는 거절이라 undefined). 이유→문구는
      //   형제 라우트(projects·voice)와 같은 buildQuotaError 한 곳이다. 상태 코드는 기존 403 을 유지한다.
      return res.status(403).json(require('../services/plan').buildQuotaError(planCan, req.params.businessId));
    }

    // project_id 가 있으면 해당 프로젝트가 같은 워크스페이스인지 검증
    if (project_id) {
      const proj = await Project.findOne({ where: { id: project_id, business_id: req.params.businessId } });
      if (!proj) return errorResponse(res, 'invalid_project', 400);
      // 볼 수 없는 프로젝트에 방을 붙이지 않는다(2026-10-16 프로젝트 가시성)
      const { getUserScope, canSeeProject } = require('../middleware/access_scope');
      if (!canSeeProject(await getUserScope(req.user.id, Number(req.params.businessId), req.user.platform_role), proj.id)) {
        return errorResponse(res, 'not_project_member', 403);
      }
    }

    // channel_type 정책:
    //  - 명시되면 그 값 ('customer' | 'internal' | 'direct' — direct 는 일반 대화)
    //  - 없고 client_id 있으면 'customer'
    //  - 없고 project_id 있으면 'internal'
    //  - 그 외 'direct' (프로젝트 없는 일반 대화)
    let finalChannel = channel_type;
    if (!finalChannel) {
      if (client_id) finalChannel = 'customer';
      else if (project_id) finalChannel = 'internal';
      else finalChannel = 'direct';
    }
    // DB ENUM 이 direct 를 모를 수 있으므로 fallback: direct → internal
    const allowed = ['customer', 'internal', 'direct'];
    if (!allowed.includes(finalChannel)) finalChannel = 'internal';

    // 채팅 설정 (NewChatModal 에서 결정 — 사용자 명시 우선, 안 주면 채널 종류로 디폴트)
    let finalAutoExtract = typeof auto_extract_enabled === 'boolean'
      ? auto_extract_enabled
      : (finalChannel === 'customer');
    let finalTranslationEnabled = false;
    let finalTranslationLanguages = null;
    if (translation_enabled === true && Array.isArray(translation_languages)) {
      const { validateLanguages } = require('../services/translation_service');
      const v = validateLanguages(translation_languages);
      if (!v.ok) return errorResponse(res, `translation_languages_${v.reason}`, 400);
      finalTranslationEnabled = true;
      finalTranslationLanguages = v.normalized;
    }

    // «프로젝트 멤버 모두 자동 참여» — 프로젝트 내부 방 + 프로젝트 멤버 관리 권한(대표·관리자·플랫폼 관리자)일 때만 켠다.
    //   아니면 조용히 끔(화면도 그 사람에게는 체크를 안 보인다). 고객방은 언제나 끔(2026-11-24 Fable 판정 3·5).
    let finalAutoJoin = false;
    if (project_auto_join === true && project_id && finalChannel === 'internal') {
      const { role: pRole } = await require('../services/projectAccess').loadProjectOrForbidden(Number(project_id), req.user.id);
      finalAutoJoin = require('../services/projectAccess').canManageProjectMembers(req.user, pRole);
    }

    const conversation = await Conversation.create({
      business_id: req.params.businessId,
      project_id: project_id || null,
      project_auto_join: finalAutoJoin,
      title: title?.trim() || '새 대화',
      client_id: client_id || null,
      channel_type: finalChannel === 'direct' ? 'internal' : finalChannel,
      cue_enabled: finalChannel === 'customer',
      auto_extract_enabled: finalAutoExtract,
      translation_enabled: finalTranslationEnabled,
      translation_languages: finalTranslationLanguages,
    });

    await joinParticipant(conversation.id, req.user.id, 'owner');

    if (finalChannel === 'customer' && business.cue_user_id) {
      await joinParticipant(conversation.id, business.cue_user_id, 'member');
    }

    // ★ 고객을 참여자로 넣는다 (운영 신고 2026-08-21: "고객을 넣어서 만들었는데도 고객이 안 들어와 있어").
    //   여태 client_id 를 conversations 행에만 기록하고 conversation_participants 에는 넣지 않았다.
    //   그래서 고객은 그 대화를 열 수도, @ 로 부를 수도 없었다 — 고객 채널인데 고객이 없는 방.
    //   실호출 확인(dev 2026-08-21): client_id 를 주고 만든 대화의 참여자가 owner 1명뿐이었다.
    //   초대를 아직 수락하지 않은 고객(user_id 없음)은 계정이 없으므로 건너뛴다
    //   (참여자 패널의 pending_clients 안내와 같은 규칙).
    if (client_id) {
      const cli = await Client.findOne({
        where: { id: client_id, business_id: req.params.businessId },   // 멀티테넌트 — 타 워크스페이스 고객 차단
        attributes: ['id', 'user_id'],
      });
      if (cli && cli.user_id && cli.user_id !== req.user.id) {
        await joinParticipant(conversation.id, cli.user_id, 'client');
      }
    }

    // participant_user_ids 우선, 없으면 participant_ids 호환
    const rawParticipants = Array.isArray(participant_user_ids)
      ? participant_user_ids
      : (Array.isArray(participant_ids) ? participant_ids : []);
    const uniq = [...new Set(rawParticipants.filter(Boolean))];
    for (const pid of uniq) {
      if (pid === req.user.id) continue;
      if (pid === business.cue_user_id) continue;
      await joinParticipant(conversation.id, pid, 'member');
    }
    // ★ 프로젝트 방을 만들며 넣은 멤버도 «참여자 추가» 와 같은 규칙으로 프로젝트 멤버가 된다(2026-11-16 운영 #473).
    //   여태 이 문만 빠져 있어, 대표가 «For Develop» 방을 만들며 넣은 멤버가 대화는 보이는데 프로젝트는 못 봐
    //   작업대가 not_project_member 로 막혔다. 판정은 syncProjectMember 한 함수(대표·관리자만 · 아니면 채팅에만).
    if (conversation.project_id && uniq.length) {
      const bms = await BusinessMember.findAll({
        where: { business_id: Number(req.params.businessId), user_id: uniq.map(Number).filter(Boolean) },
      });
      for (const bm of bms) {
        if (Number(bm.user_id) === Number(req.user.id) || Number(bm.user_id) === Number(business.cue_user_id)) continue;
        await syncProjectMember(req, conversation, bm);
      }
    }

    // 자동 참여로 만든 방 — 지금 프로젝트 멤버도 그 자리에서 들어간다(켜는 순간 = 들어가는 순간, Fable 판정 2)
    if (finalAutoJoin) {
      const pms = await ProjectMember.findAll({ where: { project_id: conversation.project_id }, attributes: ['user_id'] });
      await require('../services/project_channel').joinUsersToConversations({
        convIds: [conversation.id], businessId: Number(req.params.businessId), userIds: pms.map((m) => m.user_id),
        actorUserId: req.user.id, via: 'auto_join_on', io: req.app.get('io'),
      });
    }

    await createAuditLog({
      user_id: req.user.id, business_id: req.params.businessId,
      action: 'create', entity_type: 'conversation', entity_id: conversation.id,
      new_value: { title: conversation.title, project_id: conversation.project_id, channel_type: finalChannel, project_auto_join: finalAutoJoin },
    });

    successResponse(res, conversation, 'Conversation created', 201);
  } catch (error) { next(error); }
});

// ─────────────────────────────────────────────────────────
// 1:1 대화 — 있으면 그 방, 없으면 만든다 (2026-11-16 Irene «아이디 클릭하면 … 1:1 메시지 보내기»)
//   «둘만의 방» = 이 워크스페이스의 프로젝트·고객 없는 팀 대화(사적 방 — isPrivateConversation)이고 보관 안 됐고
//   참여자(viewer 제외, Cue 제외)가 정확히 나와 상대 둘. 누를 때마다 새 방이 생기지 않게 찾는 쪽이 먼저다.
//   멤버끼리만(owner·admin·member, 정지·내보냄 제외) — 고객은 기존 고객 대화방으로 만난다.
//   새로 만들 때만 대화방 수 한도(create_conversation)를 본다 — 있는 방을 여는 것은 한도와 무관.
// ─────────────────────────────────────────────────────────
router.post('/:businessId/direct', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  // audit-exempt: 새로 만들 때의 감사는 아래 openDirect 가 남긴다(있는 방을 찾아 여는 것은 쓰기가 아니다)
  try {
    const businessId = Number(req.params.businessId);
    const me = Number(req.user.id);
    const target = Number(req.body?.user_id);
    if (!target) return errorResponse(res, 'user_id required', 400);
    if (target === me) return errorResponse(res, 'self_direct', 400);
    const PEOPLE = ['owner', 'admin', 'member'];
    const [mine, theirs] = await Promise.all([
      BusinessMember.findOne({ where: { business_id: businessId, user_id: me, removed_at: null }, attributes: ['role'] }),
      BusinessMember.findOne({ where: { business_id: businessId, user_id: target, removed_at: null }, attributes: ['role', 'user_id'] }),
    ]);
    if (!mine || !PEOPLE.includes(mine.role)) return errorResponse(res, 'members_only', 403);
    if (!theirs || !PEOPLE.includes(theirs.role)) return errorResponse(res, 'user_not_in_workspace', 403);
    const targetUser = await User.findByPk(target, { attributes: ['id', 'name', 'is_ai', 'status'] });
    if (!targetUser || targetUser.is_ai) return errorResponse(res, 'user_not_in_workspace', 403);
    if (targetUser.status && targetUser.status !== 'active') return errorResponse(res, 'user_inactive', 409);
    // 같은 두 사람의 동시 요청은 줄을 세운다(한 프로세스 안) — 빠르게 두 번 누르면 방이 둘 생겼다(Fable 비차단 1)
    const lockKey = `${businessId}:${Math.min(me, target)}:${Math.max(me, target)}`;
    const prev = directLocks.get(lockKey) || Promise.resolve();
    let release;
    const myTurn = new Promise((r) => { release = r; });
    const chain = prev.then(() => myTurn);
    directLocks.set(lockKey, chain);
    await prev;
    try {
      return await openDirect(req, res, { businessId, me, target, targetUser });
    } finally {
      release();
      if (directLocks.get(lockKey) === chain) directLocks.delete(lockKey);
    }
  } catch (error) { next(error); }
});

// 둘만의 방 찾기·만들기 본체 — 위 라우트가 같은 두 사람 요청을 줄 세운 뒤 부른다
async function openDirect(req, res, { businessId, me, target, targetUser }) {
  {
    const business = await Business.findByPk(businessId, { attributes: ['id', 'cue_user_id'] });
    // 둘만의 방 찾기 — 참여자 행(viewer 제외)에서 나·상대가 모두 있고 다른 사람(Cue 제외)이 없는 사적 방
    const [rows] = await sequelize.query(
      `SELECT c.id FROM conversations c
         JOIN conversation_participants p ON p.conversation_id = c.id AND p.is_viewer = 0
        WHERE c.business_id = :biz AND c.project_id IS NULL AND c.client_id IS NULL
          AND c.channel_type = 'internal' AND c.archived_at IS NULL
          AND (:cue IS NULL OR p.user_id <> :cue)
        GROUP BY c.id
       HAVING COUNT(DISTINCT p.user_id) = 2
          AND SUM(p.user_id = :me) > 0 AND SUM(p.user_id = :target) > 0
        ORDER BY MAX(c.last_message_at) DESC, c.id DESC
        LIMIT 1`,
      { replacements: { biz: businessId, me, target, cue: business?.cue_user_id || null } },
    );
    if (rows.length) {
      const found = await Conversation.findByPk(rows[0].id);
      return successResponse(res, { ...found.toJSON(), reused: true });
    }

    const planCan = await require('../services/plan').can(businessId, 'create_conversation');
    if (!planCan.ok) return res.status(403).json(require('../services/plan').buildQuotaError(planCan, businessId));
    const names = await getMemberNameMap(businessId, [me, target]);
    const meUser = await User.findByPk(me, { attributes: ['name'] });
    const nameOf = (uid, fallback) => names.get(uid)?.name || fallback || '';
    const title = [nameOf(me, meUser?.name), nameOf(target, targetUser.name)].filter(Boolean).join(' · ') || '1:1';
    const conversation = await sequelize.transaction(async (t) => {
      const conv = await Conversation.create({
        business_id: businessId, project_id: null, client_id: null, title,
        channel_type: 'internal', cue_enabled: false, auto_extract_enabled: false,
      }, { transaction: t });
      await joinParticipant(conv.id, me, 'owner', { transaction: t });
      await joinParticipant(conv.id, target, 'member', { transaction: t });
      return conv;
    });
    await createAuditLog({
      user_id: me, business_id: businessId,
      action: 'create', entity_type: 'conversation', entity_id: conversation.id,
      new_value: { title, channel_type: 'direct', direct_with: target },
    });
    emitParticipantsChanged(req, conversation.id, target);
    emitParticipantsChanged(req, conversation.id, me);
    return successResponse(res, { ...conversation.toJSON(), reused: false }, 'Conversation created', 201);
  }
}
const directLocks = new Map();

// 참여자 명단이 바뀌었다는 **신호만** 보낸다(행 없음) — 같은 방을 열어 둔 사람의 @ 후보·참여자 목록과
//   추가·제거된 본인의 대화 목록이 새로고침 없이 따라오게. 받는 화면이 id 로 다시 읽는다.
function emitParticipantsChanged(req, conversationId, userId) {
  const io = req.app.get('io');
  if (!io) return;
  const payload = { conversation_id: conversationId };
  io.to(`conv:${conversationId}`).to(`conv:${conversationId}:staff`).to(`user:${userId}`).emit('conversation:participants', payload);
}

// 프로젝트 대화방에 워크스페이스 멤버를 넣으면 **프로젝트 멤버로도** 넣는다(2026-11-16 Irene «서로 연결된 건데 각각 따로 초대»).
//   권한은 프로젝트 멤버 관리와 **같은 함수**(services/projectAccess.canManageProjectMembers — 대표·관리자·플랫폼 관리자).
//   그 밖의 사람이 넣으면 채팅에만 들어가고 화면이 «프로젝트 멤버 추가는 대표·관리자만» 을 알린다 — 채팅 초대가
//   프로젝트 가시성(참여 멤버만 보는 프로젝트)을 넓히는 뒷문이 되지 않게.
//   들어가면 그 프로젝트의 다른 대화방에도 참여자로(PUT /members 와 같은 joinProjectMemberToChannels).
//   돌려주는 것: { project_member: 'added' | 'already' | 'not_allowed' } — 프로젝트 방이 아니거나 고객이면 {}.
async function syncProjectMember(req, conv, bm) {
  if (!conv.project_id || !bm || bm.removed_at || !['owner', 'admin', 'member'].includes(bm.role)) return {};
  const userId = Number(bm.user_id);
  try {
    const exists = await ProjectMember.findOne({ where: { project_id: conv.project_id, user_id: userId }, attributes: ['id'] });
    if (exists) return { project_member: 'already' };
    // routes/projects.js PUT /:id/members 와 글자까지 같은 판정(같은 함수 · 같은 조건)
    const { project, role, error } = await require('../services/projectAccess').loadProjectOrForbidden(Number(conv.project_id), req.user.id);
    if (error || !project || Number(project.business_id) !== Number(conv.business_id)) return {};
    if (!require('../services/projectAccess').canManageProjectMembers(req.user, role)) return { project_member: 'not_allowed' };
    await sequelize.transaction(async (t) => {
      await ProjectMember.create({
        project_id: project.id, user_id: userId, role: null, role_order: 0,
        is_pm: userId === project.owner_user_id,
      }, { transaction: t });
      await require('../services/auditService').writeAudit({
        userId: req.user.id, businessId: project.business_id, action: 'project.members.add',
        targetType: 'project', targetId: project.id, ipAddress: req.ip,
        newValue: { user_id: userId, via: 'conversation', conversation_id: conv.id },
      }, { transaction: t });
    });
    const io = req.app.get('io');
    // «자동 참여» 켜진 방에만(2026-11-24 Fable 판정 3) — 몇 개에 들어갔는지 화면이 말한다
    const joinedRooms = await require('../services/project_channel').joinProjectMemberToChannels({
      projectId: project.id, businessId: project.business_id, userIds: [userId], actorUserId: req.user.id,
      via: 'project_member', io, exceptConversationId: conv.id,
    });
    if (io) {
      const payload = { id: project.id, business_id: project.business_id };
      require('../services/projectRoom').emitBusinessForProject(io, project.business_id, project.id, 'project:updated', payload).catch(() => {});
      require('../services/projectRoom').emitProject(io, project.id, 'project:updated', payload);
    }
    return { project_member: 'added', joined_rooms: joinedRooms.length };
  } catch (e) {
    if (e?.name === 'SequelizeUniqueConstraintError') return { project_member: 'already' };
    console.warn('[conversations.participants] project member sync', e.message);
    return {};
  }
}

// «프로젝트 멤버 자동 참여» 켜기·끄기 (2026-11-24 docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md · Fable 판정 10).
//   권한 = 프로젝트 멤버 관리와 같은 술어(canManageProjectMembers — 대표·관리자·플랫폼 관리자, PM 아님).
//   켜기: 지금 프로젝트 사람 멤버 중 이 방 참여자가 아닌 사람이 **그 자리에서** 들어간다. 화면이 확인창에서 본 명단(expect_user_ids)과
//     서버가 계산한 명단이 다르면 409 auto_join_changed + 새 명단(아무도 안 들어감). dry_run:true 면 명단만 돌려준다.
//   끄기: 아무도 나가지 않는다. 전체 방·안내방·프로젝트 없는 방은 409.
router.put('/:businessId/:id/auto-join', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'Conversation not found', 404);
    if (!(await canAccessConversation(req.user.id, conv))) return errorResponse(res, 'Conversation not found', 404);
    if (!conv.project_id || isPlatformConversation(conv) || await isTeamConversation(conv)) return errorResponse(res, 'not_project_room', 409);
    const pa = require('../services/projectAccess');
    const { project, role, error } = await pa.loadProjectOrForbidden(Number(conv.project_id), req.user.id);
    if (error || !project || Number(project.business_id) !== businessId) return errorResponse(res, 'forbidden', 403);
    if (!pa.canManageProjectMembers(req.user, role)) return errorResponse(res, 'auto_join_forbidden', 403);
    if (typeof req.body?.on !== 'boolean') return errorResponse(res, 'on_must_be_boolean', 400);   // "true" 문자열이 조용히 «끄기» 가 되지 않게
    const on = req.body.on;
    const pc = require('../services/project_channel');
    // 들어갈 사람 = 지금 프로젝트 사람 멤버(활성) − 이 방 참여자(보는 중은 참여자가 아니므로 들어갈 사람에 든다)
    const pms = await ProjectMember.findAll({ where: { project_id: project.id }, attributes: ['user_id'] });
    const staff = await pc.humanMemberIds(businessId, pms.map((m) => m.user_id));
    const inRoom = new Set((await ConversationParticipant.findAll({ where: { conversation_id: conv.id }, attributes: ['user_id'] })).map((r) => Number(r.user_id)));
    const toJoin = on ? staff.filter((uid) => !inRoom.has(uid)).sort((a, b) => a - b) : [];
    const people = async () => {
      if (!toJoin.length) return [];
      const rows = await User.findAll({ where: { id: toJoin }, attributes: ['id', 'name'] });
      const nm = await getMemberNameMap(businessId, toJoin);   // 워크스페이스 표시명이 이긴다
      return rows.map((u) => ({ user_id: u.id, name: nm.get(u.id)?.name || u.name }));
    };
    if (req.body?.dry_run === true) {
      return successResponse(res, { on, will_join: await people(), channel_type: conv.channel_type });
    }
    if (on) {
      const expect = Array.isArray(req.body?.expect_user_ids) ? [...new Set(req.body.expect_user_ids.map(Number).filter(Boolean))].sort((a, b) => a - b) : null;
      if (!expect || expect.join(',') !== toJoin.join(',')) {
        return res.status(409).json({ success: false, message: 'auto_join_changed', data: { will_join: await people() } });
      }
    }
    const before = !!conv.project_auto_join;
    if (before !== on) await conv.update({ project_auto_join: on });
    const joined = on ? await pc.joinUsersToConversations({
      convIds: [conv.id], businessId, userIds: toJoin, actorUserId: req.user.id, via: 'auto_join_on', io: req.app.get('io'),
    }) : [];
    if (before !== on || toJoin.length) {
      require('../services/auditService').logAudit(req, {
        action: 'conversation.auto_join', targetType: 'conversation', targetId: conv.id, businessId,
        oldValue: { project_auto_join: before }, newValue: { project_auto_join: on, joined_user_ids: joined.length ? toJoin : [] },
      });
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${conv.id}:staff`).emit('conversation:updated', { id: conv.id, conversation_id: conv.id, business_id: businessId });
      if (joined.length) io.to(`conv:${conv.id}:staff`).emit('conversation:participants', { conversation_id: conv.id });
    }
    return successResponse(res, { id: conv.id, project_auto_join: on, joined_user_ids: joined.length ? toJoin : [] });
  } catch (error) { next(error); }
});

// 참여자 개별 추가/제거
router.post('/:businessId/:id/participants', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const { user_id } = req.body;
    if (!user_id) return errorResponse(res, 'user_id required', 400);
    const businessId = Number(req.params.businessId);
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'Conversation not found', 404);
    // ★ 부르는 사람이 이 방을 볼 수 있어야 사람을 넣을 수 있다 — 사적 대화방은 참여자만 보므로,
    //   이 검사가 없으면 비참여 멤버(owner 포함)가 **자기를 넣어** 규칙을 우회한다(2026-10-09 D3, Fable 설계).
    if (!(await canAccessConversation(req.user.id, conv))) return errorResponse(res, 'Conversation not found', 404);
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방 참여자 = 활성 멤버(services/team_channel)
    // 추가 대상 user 가 같은 워크스페이스 멤버 또는 프로젝트 고객이어야 함 (타 워크스페이스 유저 유입 차단)
    const isWorkspaceMember = await BusinessMember.findOne({ where: { user_id, business_id: businessId } });
    let allowed = !!isWorkspaceMember;
    if (!allowed && conv.project_id) {
      const { ProjectClient } = require('../models');
      const pc = await ProjectClient.findOne({ where: { project_id: conv.project_id, contact_user_id: user_id } });
      allowed = !!pc;
    }
    if (!allowed) return errorResponse(res, 'user_not_in_workspace', 403);
    // PlanQ 안내방엔 워크스페이스 사람 멤버만(고객·게스트 0 — 설계 §1). 위 판정은 멤버십 행만 봐서 removed_at·role 을 모른다.
    if (isPlatformConversation(conv) && (isWorkspaceMember.removed_at || !['owner', 'admin', 'member'].includes(isWorkspaceMember.role))) {
      return errorResponse(res, 'platform_room', 409);
    }
    // 참여자면 그대로. «보는 중»(열어 보기만 한) 행이면 아래 joinParticipant 가 참여자로 **올린다** —
    //   예전엔 행이 있으면 그대로 돌려줘서 viewer 를 초대할 길이 없었다(Fable 판정 3).
    const exists = await ConversationParticipant.findOne({ where: { conversation_id: conv.id, user_id } });
    if (exists) return successResponse(res, { ...exists.toJSON(), ...(await syncProjectMember(req, conv, isWorkspaceMember)) });
    // ★ 역할은 **서버가 정한다** — 워크스페이스 멤버면 member, 아니면(프로젝트 고객) client.
    //   여태 요청 본문의 role 을 그대로 썼고 없으면 'member' 였다 → 고객이 member 로 들어가
    //   내부 메시지 알림 제외(role==='client' 판정)에서 빠질 수 있었다(운영 실측 1건, 2026-10-06).
    const { row: created } = await joinParticipant(conv.id, Number(user_id), isWorkspaceMember ? 'member' : 'client');
    // 감사 — 대화 접근권을 준다(AUDIT_GAPS 1순위). 이미 있던 참여자는 위에서 반환돼 여기 안 온다.
    require('../services/auditService').logAudit(req, {
      action: 'conversation.participant_add', targetType: 'conversation', targetId: conv.id, businessId,
      newValue: { user_id: Number(user_id), role: created.role },
    });
    emitParticipantsChanged(req, conv.id, Number(user_id));
    const sync = await syncProjectMember(req, conv, isWorkspaceMember);
    successResponse(res, { ...created.toJSON(), ...sync }, 'Participant added', 201);
  } catch (error) { next(error); }
});
// 권한: 본인이 나가는 경우(셀프 제거) 또는 owner/platform_admin 만.
// 다른 멤버가 타인을 임의 제거하는 것은 협업 파괴 → 차단.
router.delete('/:businessId/:id/participants/:userId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!conv) return errorResponse(res, 'Conversation not found', 404);
    const targetUserId = Number(req.params.userId);
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방 참여자 = 활성 멤버(services/team_channel)
    const isSelfLeave = targetUserId === req.user.id;
    const isOwner = isWorkspaceAdminReq(req);   // owner·admin·platform_admin (0-E)
    if (!isSelfLeave && !isOwner) {
      return errorResponse(res, 'self_or_admin_only', 403);
    }
    // viewer 행까지 지운다 — 내보내면 핀·읽음 커서도 리셋. 다시 열면 «보는 중» 으로만 돌아온다.
    const removed = await removeRows({ conversation_id: conv.id, user_id: targetUserId });
    // 사적 대화방에서 빠진 사람은 열어 둔 소켓도 그 방에서 뺀다 — 안 빼면 연결이 끊길 때까지 새 메시지를 받는다(D3).
    if (removed && await require('../middleware/access_scope').isPrivateConversation(conv)) {
      const io = req.app.get('io');
      if (io) io.in(`user:${targetUserId}`).socketsLeave([`conv:${conv.id}`, `conv:${conv.id}:staff`]);
    }
    if (removed) emitParticipantsChanged(req, conv.id, targetUserId);
    // 내보낸 사람이 이 방 응대 담당이면 비운다(+방송) — 참여자 아닌 담당은 알림을 못 받는다(services/convCare).
    if (removed) await require('../services/convCare').clearAssignee(conv.business_id, targetUserId, { conversationId: conv.id, io: req.app.get('io'), actorUserId: req.user.id, req });
    if (removed) require('../services/auditService').logAudit(req, {
      action: 'conversation.participant_remove', targetType: 'conversation', targetId: conv.id, businessId: conv.business_id,
      oldValue: { user_id: targetUserId }, newValue: { self_leave: isSelfLeave },
    });
    successResponse(res, { removed: true });
  } catch (error) { next(error); }
});

// 참여자 패널 데이터 — 현재 참여자 + 추가 후보(멤버/고객) + 미수락 초대고객(안내).
// 채팅 설정 모달이 prop 의존(빈 목록 오표시) 대신 이걸 fetch. 프로젝트 대화면 고객도 후보·참여자로.
// 참여자 목록도 같은 이유로 열어 준다 — 고객 화면이 "누가 이 대화에 있는지" 를 못 그렸다.
//   내보내는 것은 이름·역할뿐이고, 접근 판정은 canAccessConversation 이 한다.
router.get('/:businessId/:id/participants', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'Conversation not found', 404);
    // memberOnly 를 뗐으므로 **접근 판정을 여기서 명시적으로** 한다.
    //   미들웨어가 막아 주던 것을 떼면서 검사를 안 옮기면 그 자리가 곧 구멍이다.
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 고객에게는 이메일을 내보내지 않는다 — 이름·역할이면 화면이 그려진다.
    const showEmail = isMemberOrAbove(req.scope);
    const parts = await ConversationParticipant.findAll({
      where: { conversation_id: conv.id },
      include: [{ model: User, attributes: showEmail ? ['id', 'name', 'email', 'is_ai'] : ['id', 'name', 'is_ai'] }],
    });
    const partRows = parts.map(p => p.toJSON());
    await applyMemberDisplayName(partRows, businessId, ['User']);
    const participants = partRows.map(p => ({
      user_id: p.user_id, role: p.role,
      name: p.User?.name || `user ${p.user_id}`, email: p.User?.email || '', is_ai: !!p.User?.is_ai,
    }));
    const partUserIds = new Set(participants.map(p => p.user_id));

    // 멤버 후보 (AI·이미 참여자 제외)
    //   ★ 고객에게는 **아예 내보내지 않는다.** 이건 "이 대화에 누구를 더 넣을까" 목록이고
    //     고객은 사람을 추가할 수 없다. 그런데 여기에 워크스페이스 **전 직원의 이메일**이
    //     실려 나갔다 (2026-09-02 고객 계정 재현에서 발견 — 참여자 이메일은 막았는데
    //     이 블록이 그대로였다). 한쪽만 막는 것은 막은 게 아니다.
    let member_candidates = [];
    if (showEmail) {
      const members = await BusinessMember.findAll({
        where: { business_id: businessId, removed_at: null },
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }],
      });
      const memberRows = members.map(m => m.toJSON());
      await applyMemberDisplayName(memberRows, businessId, ['user']);
      member_candidates = memberRows
        .filter(m => m.role !== 'ai' && m.user && !partUserIds.has(m.user_id))
        .map(m => ({ user_id: m.user_id, name: m.user.name, email: m.user.email }));
    }

    // 고객 후보 — 프로젝트 대화만. 수락(contact_user_id 有)=추가 가능, 미수락=안내.
    const client_candidates = [];
    const pending_clients = [];
    // 고객 후보도 같은 이유로 고객에게는 안 보낸다 — 다른 고객의 이름·이메일이다.
    if (showEmail && conv.project_id) {
      const { ProjectClient } = require('../models');
      const pcs = await ProjectClient.findAll({
        where: { project_id: conv.project_id },
        attributes: ['contact_user_id', 'contact_name', 'contact_email'],
      });
      for (const pc of pcs) {
        if (pc.contact_user_id) {
          if (!partUserIds.has(pc.contact_user_id)) {
            client_candidates.push({ user_id: pc.contact_user_id, name: pc.contact_name || '고객', email: pc.contact_email || '' });
          }
        } else {
          pending_clients.push({ name: pc.contact_name || '고객', email: pc.contact_email || '' });
        }
      }
    }

    return successResponse(res, { participants, member_candidates, client_candidates, pending_clients });
  } catch (error) { next(error); }
});
ProjectMember; // silence unused import (future: project member pre-selection)

// ─────────────────────────────────────────────────────────
// 보관함 — 보관된 채팅 목록 (workspace admin only).
// 라우트 순서 주의: `/:businessId/archived` (literal) 가 `/:businessId/:id` (param)
// 보다 먼저 정의되어야 Express 가 archived 를 :id 로 잘못 매칭하지 않음.
// ─────────────────────────────────────────────────────────
router.get('/:businessId/archived', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertWorkspaceAdmin(req, businessId))) {
      return errorResponse(res, 'workspace_owner_required', 403);
    }
    // 사이클 N+50 — pagination. archived 누적 가능 (수년 운영) — 보수적 100 / max 500
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 100, maxLimit: 500 });
    // 보관함도 같은 방들이다 — 사적 대화방은 참여자 것만(2026-10-09 D3, 목록 술어 그대로).
    const listWhere = await conversationListWhere(req.user.id, businessId);
    const { rows, count } = await Conversation.findAndCountAll({
      where: { [Op.and]: [listWhere || { id: -1 }, { business_id: businessId, archived_at: { [Op.ne]: null } }] },
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'archivedBy', attributes: ['id', 'name', 'email'], required: false },
      ],
      order: [['archived_at', 'DESC']],
      limit, offset,
      distinct: true,
    });
    return paginatedResponse(res, rows.map(c => c.toJSON()), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// Get conversation detail + messages
// ─────────────────────────────────────────────────────────
router.get('/:businessId/:id', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    // 고객이면 **가져오기 전에** 거른다 — post-filter 는 limit 200 slot 을 삭제·내부 메모에
    //   먹혀 고객 화면이 비는 원인이었다 (projects.js 목록과 같은 술어·같은 이유).
    const msgWhereForViewer = req.scope?.isClient ? { ...CLIENT_VISIBLE_MESSAGE_WHERE } : { ...NOT_REJECTED_DRAFT_WHERE };  // 직원: 거절한 Cue 초안 뺌
    const conversation = await Conversation.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'summary', 'summary_updated_at', 'assigned_member_id'] },
        { model: ConversationParticipant, as: 'participants', include: [{ model: User, attributes: ['id', 'name', 'email', 'avatar_url', 'is_ai'] }] },
        {
          model: Message,
          as: 'messages',
          // ★ 삭제 메시지도 **가져온다**. 운영 정책은 삭제 = 마스킹이고
          //   (CLAUDE.md "메시지 삭제: 마스킹 … UI에서 '삭제된 메시지'"),
          //   프론트도 그 자리를 그릴 준비가 돼 있다(ChatPanel `DeletedPlaceholder`).
          //   그런데 여기서 걸러 버려서 **새로고침하면 통째로 사라졌다**
          //   (Irene: "삭제해도 삭제된게 남잖아. 웹에서는 삭제하니 왜 다 날라가? 아예?").
          //   지운 사람이 취소선을 보고 "지워졌구나" 를 확인할 수 있어야 한다.
          //   ★ 본문·첨부는 아래에서 **서버가 비운다** — 원문이 화면까지 갈 이유는 없다.
          //   게스트(`routes/guest.js`)는 계속 제외한다. 고객에게는 자리도 보이면 안 된다.
          ...(msgWhereForViewer ? { where: msgWhereForViewer } : {}),
          required: false,
          include: [
            // is_guest — 화면이 "게스트" 뱃지를 그릴 근거. 그림자 User 의 name 은 고객 표시명이라
            //   이것이 없으면 **링크를 받은 제3자가 쓴 글이 고객 본인 글과 구별되지 않는다** (#259).
            { model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'avatar_url', 'is_ai', 'is_guest'] },
            { model: require('../models').MessageAttachment, as: 'attachments', required: false },
            // #138 — 리액션 동봉 (메시지당 별도 호출하면 N+1)
            { model: require('../models').MessageReaction, as: 'reactions', required: false, attributes: ['id', 'user_id', 'emoji'] },
          ],
          // 최신 200개를 가져온다 (DESC). 옛 'ASC limit 200' 은 200+ 대화에서 '가장 오래된 200개' 만
          // 반환해 최근 메시지가 사라지던 버그. 표시용 ASC 정렬은 아래에서 복원.
          // 같은 초에 생긴 메시지(전달 묶음)는 id 로 순서를 잇는다.
          order: [['created_at', 'DESC'], ['id', 'DESC']],
          limit: 200
        }
      ]
    });
    if (!conversation) return errorResponse(res, 'Conversation not found', 404);

    // Client: 자기 참여 대화방만 통과
    if (!(await canAccessConversation(req.user.id, conversation, req.scope))) {
      return errorResponse(res, 'forbidden', 403);
    }

    // Client 역할은 is_internal + 미승인 Draft 필터링 (PERMISSION_MATRIX §7)
    // DESC 로 가져온 최신 200개를 화면 표시용 시간순(ASC)으로 복원
    //   (Client 필터는 위 include where 로 이미 쿼리에서 적용됐다)
    const messages = (conversation.messages || []).slice().reverse();

    const result = conversation.toJSON();
    if (req.scope?.isClient) delete result.project_auto_join;   // 고객 응답에는 싣지 않는다(Fable 판정 1)
    // toJSON 직후 — 워크스페이스 표시명을 sender · participants.User 양쪽에 일관 적용
    result.messages = await applyMemberDisplayName(
      messages.map(m => (m.toJSON ? m.toJSON() : m)),
      Number(req.params.businessId),
      ['sender']
    );
    // 게스트 표시명 — 메시지마다 박제된 값으로 (services/displayName.applyGuestDisplayName).
    applyGuestDisplayName(result.messages);
    // 첨부 미리보기 URL — 서버가 계산해 내려준다. 프론트가 `/:id/raw`(무인증 순차 id) 를 쓰던 것이
    //   타 워크스페이스 채팅 이미지 열람 경로였다. 규칙은 services/filePreview 단일 원천.
    // 삭제된 메시지는 **자리만** 남긴다 — 화이트리스트 (utils/deletedMessage).
    //   표시명을 다 적용한 뒤에 부른다: 게스트 이름이 meta 에서 오기 때문 (그 함수 주석 참조).
    maskDeletedMessages(result.messages);
    serializeMessageAttachments(result.messages);
    // 원본 휴지통으로 숨긴 첨부 — 직원에게만 이름 없는 개수(Fable 설계 qmxee0csz 1). 고객 응답엔 키 없음.
    if (!req.scope?.isClient) await require('../services/chatAttachmentTrash').attachRemovedCounts(result.messages);
    if (Array.isArray(result.participants)) {
      // participants[i].User 로 nested 됨 → path 'User'
      await applyMemberDisplayName(result.participants, Number(req.params.businessId), ['User']);
    }
    // 응대 상태·담당 + 이 대화의 진행 중 업무 수 — **직원에게만**(고객 응답엔 키 없음 · services/convCare).
    if (!req.scope?.isClient) {
      const convCare = require('../services/convCare');
      result.care = await convCare.careOne(conversation);
      result.open_task_count = await convCare.openTaskCount(conversation, req.user.id, req.scope);
    }
    successResponse(res, result);
  } catch (error) { next(error); }
});

// ─────────────────────────────────────────────────────────
// Send message (사람이 작성)
// ─────────────────────────────────────────────────────────
router.post('/:businessId/:id/messages', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { content, is_internal } = req.body;
    // 첨부만 있는 메시지 허용 (빈 content OK — 첨부는 이후 link 단계에서 추가됨)
    const cleanedContent = content ? String(content) : '';

    const conversation = await Conversation.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }
    });
    if (!conversation) return errorResponse(res, 'Conversation not found', 404);

    // Client: 자기 참여 대화방만 작성 가능 (PERMISSION_MATRIX §5.3)
    if (!(await canAccessConversation(req.user.id, conversation, req.scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // PlanQ 안내방에 PlanQ 팀은 관리자 받은편지함(/api/admin/support)으로만 쓴다(routes/projects.js 메시지 라우트와 같은 줄).
    if (await require('../services/supportRoom').staffWriteBlocked(conversation, req.user.id)) return errorResponse(res, 'use_admin_support', 403);
    // Client 는 internal 메모 작성 금지
    const internalFlag = req.scope?.isClient ? false : !!is_internal;

    // 운영 #240 (Fable 판정) — 보관된 대화에 쓰기.
    //   고객은 절대 막지 않는다 — 쓰는 순간 **자동 재개**되어 목록으로 돌아온다.
    //   (막으면 그 글이 어느 목록에도 안 뜨는 조용한 유실이 되거나, 고객을 차단하게 된다.)
    //   직원은 409 로 막는다 — '보관' 라벨이 붙은 방에 내부 잡담이 계속 쌓이면 아카이브가 무의미해진다.
    {
      const { decideArchivedWrite, unarchivePatch } = require('../services/conversationLifecycle');
      const d = decideArchivedWrite(conversation, { isClient: !!req.scope?.isClient });
      if (d.action === 'block') return errorResponse(res, d.message, 409, d.code);
      if (d.action === 'reactivate') {
        await conversation.update(unarchivePatch());
        try {
          const { logAudit } = require('../services/auditService');
          logAudit(req, {
            action: 'conversation.reactivate', targetType: 'conversation', targetId: conversation.id,
            businessId: Number(req.params.businessId),
            newValue: { reason: 'client_message', status: 'active' },
          });
        } catch (e) { console.warn('[conv reactivate audit]', e.message); }
        // §16 실시간 — 목록으로 돌아온 사실을 열려 있는 화면들이 즉시 알아야 한다.
        try {
          const io = req.app.get('io') || global.__planqIo;
          if (io) io.to(`business:${req.params.businessId}`).emit('conversation:updated', { id: conversation.id, status: 'active' });
        } catch (e) { console.warn('[conv reactivate emit]', e.message); }
      }
    }

    const msg = await Message.create({
      conversation_id: conversation.id,
      sender_id: req.user.id,
      content: cleanedContent,
      kind: 'text',
      is_ai: false,
      is_internal: internalFlag
    });

    await conversation.update({ last_message_at: new Date() });
    // 열어 보기만 하던 사람이 말하면 참여자다(Fable A) — 알림 팬아웃(아래 참여자 조회)보다 먼저.
    await promoteSpeaker(conversation.id, req.user.id, { io: req.app.get('io') });
    // 응대 상태 — 고객 글이면 해결·보류 → open, 첫 글이면 행을 만든다(services/convCare · docs/QTALK_CARE_DESIGN.md). best-effort.
    if (req.scope?.isClient) await require('../services/convCare').onCustomerMessage(conversation, { io: req.app.get('io'), isClient: true });
    else if (!internalFlag && conversation.channel_type === 'customer') await require('../services/cueDrafts').supersedePendingDrafts(conversation, { beforeMessageId: msg.id, cause: 'staff_reply', io: req.app.get('io') });   // 직원 공개 답 → 대기 Cue 초안 닫기(내부 메모는 답이 아니다)

    // Socket.IO broadcast — 채팅 페이지 실시간 반영 + 우측 상단 in-app 토스터 트리거.
    // (projects.js 의 메시지 라우트와 동일 패턴. NotificationToaster 의 'message:new' 핸들러가 받음.)
    const fullMsg = await Message.findByPk(msg.id, {
      include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized'] }],
    });
    let emitMsg = null;
    if (fullMsg) {
      emitMsg = fullMsg.toJSON();
      serializeMessageAttachments(emitMsg);
      await applyMemberDisplayNameOne(emitMsg, Number(req.params.businessId), ['sender']);
      applyGuestDisplayName(emitMsg);
      // 읽음 표시 분모 — 보내자마자 «0명 읽음» (projects.js 메시지 라우트와 같다)
      emitMsg.other_count = await countOthers(conversation.id, req.user.id);
      emitMsg.read_by_count = 0;
    }
    const io = req.app.get('io');
    if (io && emitMsg) {
      // N+71 fix — conv room (활성 대화방 본 사람) + business room (Q Talk 안 다른 conv 보고 있는 사람)
      // 사용자 호소: "Q Talk 안에 있으면 리스트 unread 실시간 반영 안 됨"
      //
      // ★ `conv:<id>` 에는 **고객이 같이 있다**. 목록·안읽음·상세를 전부 막아 놓고도
      //   여기로 쏘면 **가장 먼저 도착하는 문이 열려 있는 것**이다 — 내부 메모 본문이
      //   고객 브라우저까지 갔다(Fable 실측 2026-09-02: 고객 소켓이 is_internal 메시지 수신).
      //   화면에서 거르는 것은 방어가 아니다. 페이로드를 보내지 않는다.
      //   `business:<id>` 는 BusinessMember 만 auto-join 하므로(server.js:129-135) 직원 전용이고,
      //   `conv:<id>:staff` 도 멤버일 때만 들어간다(server.js:242) — Cue 초안이 이미 쓰는 패턴.
      const visible = isVisibleToClient(emitMsg);
      io.to(visible ? `conv:${conversation.id}` : `conv:${conversation.id}:staff`).emit('message:new', emitMsg);
      // 워크스페이스 전체 알림 — 사적 대화방은 참여자에게만(services/convBroadcast, 2026-10-09 D3)
      require('../services/convBroadcast').emitConvWide(io, conversation, 'message:new', emitMsg).catch(() => {});
    }

    await createAuditLog({
      userId: req.user.id,
      businessId: req.params.businessId,
      action: 'message.create',
      targetType: 'Message',
      targetId: msg.id
    });

    // 멘션 + 새 메시지 알림 fan-out
    // - 멘션된 사용자 → eventKind='mention' (강조 + 매트릭스 별도 토글)
    // - 그 외 참여자 (sender 제외) → eventKind='message' (일반 새 메시지)
    // - is_internal=true 메시지는 client 제외
    try {
      const { resolveMentions } = require('../services/mention_parser');
      const { notifyMany } = require('./notifications');
      const biz = await Business.findByPk(req.params.businessId, { attributes: ['name', 'brand_name'] });
      const wsName = biz?.brand_name || biz?.name || null;
      const previewBody = String(content).length > 140 ? String(content).slice(0, 140) + '…' : String(content);
      const link = `${appUrl()}/talk?conv=${conversation.id}`;
      // #132 — 알림 표시명은 워크스페이스 표시명(BusinessMember.name) 우선. 계정명(User.name) 노출 금지.
      const sender = await User.findByPk(req.user.id, { attributes: ['name'] });
      const { getMemberDisplayName } = require('../services/displayName');
      const senderDisp = await getMemberDisplayName(Number(req.params.businessId), req.user.id, sender?.name);
      const senderName = senderDisp.name || 'PlanQ';
      const convTitle = conversation.title || '대화';

      const mentionedRaw = await resolveMentions(content, req.params.businessId, req.user.id);
      // 멘션도 그 방을 볼 수 있는 사람에게만 — 사적 대화방에서 비참여자를 부르면 제목·발췌가 알림으로 나간다(2026-10-09 D3).
      const { canAccessConversation: _canConv } = require('../middleware/access_scope');
      const mentioned = [];
      for (const uid of mentionedRaw) if (await _canConv(uid, conversation)) mentioned.push(uid);

      // 참여자 수집 — sender 제외, internal 이면 client 제외
      const participants = await ConversationParticipant.findAll({
        where: { conversation_id: conversation.id, user_id: { [Op.ne]: req.user.id } },
        attributes: ['user_id', 'role'],
      });
      let plainRecipients = participants.map(p => p.user_id);
      if (internalFlag) {
        const clientParts = participants.filter(p => p.role === 'client').map(p => p.user_id);
        plainRecipients = plainRecipients.filter(id => !clientParts.includes(id));
      }
      // 멘션된 사용자는 'mention' 으로 가니까 'message' 에서 빼서 중복 알림 방지
      const mentionedSet = new Set(mentioned);
      const messageRecipients = plainRecipients.filter(id => !mentionedSet.has(id));

      if (mentioned.length > 0) {
        notifyMany({
          userIds: mentioned, businessId: Number(req.params.businessId), eventKind: 'mention',
          // ★ #407 이후 울타리 밖으로 나가는 것은 **제목뿐**이다. 그래서 제목이 «누가» 를 담아야 한다
          //   — 여태 방 이름만 있어 메일·푸시에서 «누가 멘션했는지» 를 알 수 없었다(Fable 12차 비차단).
          //    와 같은 모양으로 맞춘다.
          titleSpec: { feature: 'chat', action: 'chat_mention', subject: `${senderName} · ${convTitle}` },
          body: previewBody, link, ctaLabel: '대화 보기', workspaceName: wsName,
          // ★ #407 — 채팅 본문은 **우리 울타리 안에만** 남긴다. 메일·푸시로는
          //   «PlanQ 에서 확인하세요» 만 나간다(제목·링크는 그대로라 도달성 무변화).
          //   2026-09-20 — Irene 결정으로 **앞 40자만** 내보낸다(`excerpt`). 통째로 가리면
          //   «새 메시지를 확인하세요» 만 떠서 알림이 쓸모를 잃는다(모바일 신고).
          //   긴 내용·붙여넣은 값은 여전히 나가지 않는다.
          previewPolicy: 'excerpt',
          tag: `conv:${conversation.id}`,
          // N+93 — entity 전달: 토스터가 contextKey 'conv:X' 로 활성방 스킵 (#8a). 옛 코드는 entity 누락 → 보고있는 방에도 토스터.
          entityType: 'conversation', entityId: conversation.id,
        }).catch((e) => console.warn('[notify mention msg]', e.message));
      }
      if (messageRecipients.length > 0) {
        notifyMany({
          userIds: messageRecipients, businessId: Number(req.params.businessId), eventKind: 'message',
          titleSpec: { feature: 'chat', action: 'chat_message', subject: `${senderName} · ${convTitle}` },
          body: previewBody, link, ctaLabel: '대화 보기', workspaceName: wsName,
          // ★ #407 — 채팅 본문은 **우리 울타리 안에만** 남긴다. 메일·푸시로는
          //   «PlanQ 에서 확인하세요» 만 나간다(제목·링크는 그대로라 도달성 무변화).
          //   2026-09-20 — Irene 결정으로 **앞 40자만** 내보낸다(`excerpt`). 통째로 가리면
          //   «새 메시지를 확인하세요» 만 떠서 알림이 쓸모를 잃는다(모바일 신고).
          //   긴 내용·붙여넣은 값은 여전히 나가지 않는다.
          previewPolicy: 'excerpt',
          tag: `conv:${conversation.id}`,
          entityType: 'conversation', entityId: conversation.id,
          // ★ 2026-10-08 0-H (Irene ⑤) — 채팅 메시지는 메일을 즉시 보내지 않는다(routes/projects.js 메시지 문과 같은 계약).
          //   5분 안 읽으면 unreadEscalationCron 이 묶어 1통. 이 문만 빠져 있어 1건 = 참여자 수만큼 메일이었다
          //   (dev 30일 notify:message 111건 — 2026-11-12 20~30명 점검). @멘션은 즉시 그대로.
          skipChannels: ['email'],
        }).catch((e) => console.warn('[notify message msg]', e.message));
      }
    } catch (e) { console.warn('[notify msg outer]', e.message); }

    // Cue 자동 응답 트리거 (비동기 백그라운드)
    // 조건: 내부 메모가 아니고, 메시지를 보낸 사람이 관리자/멤버(사람)이면 Cue 는 스킵
    //       (Cue 는 오직 고객 메시지에만 자동 응답)
    // 단, 현재 테스트에서는 사람의 메시지도 Cue 에게 전달해볼 수 있도록 trigger 엔드포인트 분리.

    // PlanQ 안내방 — Cue(Q helper 두뇌) 답 · 관리자 받은편지함 신호. 안내방이 아니면 바로 돌아온다(services/supportRoom).
    if (emitMsg) require('../services/supportRoom').afterMessageSoon(conversation, emitMsg, io);

    // 응답도 sender enriched payload 사용 — socket emit 과 동일 (워크스페이스 표시명 포함)
    successResponse(res, emitMsg || msg, 'Message sent', 201);
  } catch (error) { next(error); }
});

// ─────────────────────────────────────────────────────────
// 사이클 N+16-E — 메시지 수정 / 삭제 / 핀 (Slack 패턴)
//
// 권한:
//   - edit: 본인 메시지만 (sender_id === user.id). AI 메시지 / 시스템 메시지 / 카드 메시지 수정 불가.
//   - delete (soft): 본인 + workspace owner + platform admin. CLAUDE.md 운영 정책 그대로.
//   - pin: workspace owner / platform admin / project owner. 채널에 최대 50개 권장.
// ─────────────────────────────────────────────────────────
router.put('/:businessId/:id/messages/:msgId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId, msgId } = req.params;
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    const msg = await Message.findOne({ where: { id: msgId, conversation_id: conv.id } });
    if (!msg) return errorResponse(res, 'message_not_found', 404);
    if (msg.is_deleted) return errorResponse(res, 'message_deleted', 400);
    if (msg.is_ai || msg.kind !== 'text') return errorResponse(res, 'cannot_edit_non_text', 400);
    if (Number(msg.sender_id) !== Number(req.user.id)) return errorResponse(res, 'only_sender_can_edit', 403);

    const content = String(req.body?.content || '').trim();
    if (!content) return errorResponse(res, 'empty_content', 400);
    await msg.update({ content, is_edited: true, edited_at: new Date() });
    // 원본 휴지통으로 숨긴 첨부만 있던 메시지에 본문이 생기면 «고객에게 숨김» 깃발을 다시 맞춘다(Fable 게이트 B1)
    if (msg.meta && msg.meta.att_trashed) { await require('../services/chatAttachmentTrash').refreshMessageFlags([msg.id]); await msg.reload(); }

    const fullMsg = await Message.findByPk(msg.id, {
      include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized'] }],
    });
    const payload = fullMsg.toJSON();
    await applyMemberDisplayNameOne(payload, Number(businessId), ['sender']);
    applyGuestDisplayName(payload);
    const io = req.app.get('io');
    // 편집도 같은 규칙 — 내부 메모를 고치면 그 본문이 다시 나간다.
    if (io) {
      const room = isVisibleToClient(payload) ? `conv:${conv.id}` : `conv:${conv.id}:staff`;
      io.to(room).emit('message:updated', payload);
    }
    await createAuditLog({ userId: req.user.id, businessId, action: 'message.edit', targetType: 'Message', targetId: msg.id });
    return successResponse(res, payload);
  } catch (err) { next(err); }
});

router.delete('/:businessId/:id/messages/:msgId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId, msgId } = req.params;
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    const msg = await Message.findOne({ where: { id: msgId, conversation_id: conv.id } });
    if (!msg) return errorResponse(res, 'message_not_found', 404);
    if (msg.is_deleted) return successResponse(res, { id: msg.id, is_deleted: true });

    // 권한: 본인 OR workspace owner OR platform admin
    const isSender = Number(msg.sender_id) === Number(req.user.id);
    const isOwner = isWorkspaceAdminReq(req);   // owner·admin·platform_admin (0-E)
    if (!isSender && !isOwner) return errorResponse(res, 'forbidden_delete', 403);

    // 마스킹 (CLAUDE.md 운영 정책): is_deleted=true, content/첨부 DB 유지. UI 가 '삭제된 메시지' 처리.
    await msg.update({ is_deleted: true, deleted_at: new Date(), pinned_at: null });

    const io = req.app.get('io');
    if (io) io.to(`conv:${conv.id}`).emit('message:deleted', { id: msg.id, conversation_id: conv.id });
    await createAuditLog({ userId: req.user.id, businessId, action: 'message.delete', targetType: 'Message', targetId: msg.id });
    return successResponse(res, { id: msg.id, is_deleted: true });
  } catch (err) { next(err); }
});

router.post('/:businessId/:id/messages/:msgId/pin', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId, msgId } = req.params;
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    // 권한: owner / admin / project owner (project_id 있으면)
    const isOwner = isWorkspaceAdminReq(req);   // owner·admin·platform_admin (0-E)
    let isProjectOwner = false;
    if (!isOwner && conv.project_id) {
      const { ProjectMember } = require('../models');
      const pm = await ProjectMember.findOne({ where: { project_id: conv.project_id, user_id: req.user.id, role: 'owner' } });
      isProjectOwner = !!pm;
    }
    if (!isOwner && !isProjectOwner) return errorResponse(res, 'forbidden_pin', 403);

    const msg = await Message.findOne({ where: { id: msgId, conversation_id: conv.id } });
    if (!msg) return errorResponse(res, 'message_not_found', 404);
    if (msg.is_deleted) return errorResponse(res, 'message_deleted', 400);
    if (msg.pinned_at) return successResponse(res, { id: msg.id, pinned_at: msg.pinned_at });

    await msg.update({ pinned_at: new Date(), pinned_by_user_id: req.user.id });

    const io = req.app.get('io');
    // 핀도 같은 분기 — 지금 payload 는 id·시각뿐이라 무해하지만, 필드가 늘면 그때 샌다.
    //   "지금은 안전하다" 로 예외를 두면 다음 사람이 필드를 추가할 때 아무도 여기를 안 본다.
    if (io) {
      const room = isVisibleToClient(msg) ? `conv:${conv.id}` : `conv:${conv.id}:staff`;
      io.to(room).emit('message:pinned', { id: msg.id, conversation_id: conv.id, pinned_at: msg.pinned_at });
    }
    await createAuditLog({ userId: req.user.id, businessId, action: 'message.pin', targetType: 'Message', targetId: msg.id });
    return successResponse(res, { id: msg.id, pinned_at: msg.pinned_at });
  } catch (err) { next(err); }
});

router.delete('/:businessId/:id/messages/:msgId/pin', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId, msgId } = req.params;
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);

    const isOwner = isWorkspaceAdminReq(req);   // owner·admin·platform_admin (0-E)
    let isProjectOwner = false;
    if (!isOwner && conv.project_id) {
      const { ProjectMember } = require('../models');
      const pm = await ProjectMember.findOne({ where: { project_id: conv.project_id, user_id: req.user.id, role: 'owner' } });
      isProjectOwner = !!pm;
    }
    if (!isOwner && !isProjectOwner) return errorResponse(res, 'forbidden_pin', 403);

    const msg = await Message.findOne({ where: { id: msgId, conversation_id: conv.id } });
    if (!msg) return errorResponse(res, 'message_not_found', 404);
    if (!msg.pinned_at) return successResponse(res, { id: msg.id, pinned_at: null });

    await msg.update({ pinned_at: null, pinned_by_user_id: null });

    const io = req.app.get('io');
    // 고정과 같은 방 고르기 — 고객에게 안 보이는 메시지면 직원 방에만
    if (io) io.to(isVisibleToClient(msg) ? `conv:${conv.id}` : `conv:${conv.id}:staff`).emit('message:unpinned', { id: msg.id, conversation_id: conv.id });
    await createAuditLog({ userId: req.user.id, businessId, action: 'message.unpin', targetType: 'Message', targetId: msg.id });
    return successResponse(res, { id: msg.id, pinned_at: null });
  } catch (err) { next(err); }
});

// 핀 메시지 목록 (헤더 아래 공지 영역용 — 메시지 본문 + 첨부 같이)
router.get('/:businessId/:id/pinned', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { businessId, id: convId } = req.params;
    const conv = await Conversation.findOne({ where: { id: convId, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (!(await canAccessConversation(req.user.id, conv, req.scope))) return errorResponse(res, 'forbidden', 403);
    const { MessageAttachment } = require('../models');
    const list = await Message.findAll({
      // 고객이면 목록·상세와 같은 술어(utils/messageVisibility) — 내부 메모·미승인 초안·직원 전용 카드를 고정해도 고객에게 안 간다
      //   (2026-11-25 Fable 완료 검증 실측: 이 길만 술어 밖이라 고정한 «멤버 정보» 카드 자리·id 가 고객에게 나갔다)
      where: { conversation_id: conv.id, pinned_at: { [Op.ne]: null }, is_deleted: false, ...(req.scope?.isClient ? CLIENT_VISIBLE_MESSAGE_WHERE : {}) },
      include: [
        // is_guest — 없으면 applyGuestDisplayName 이 **조용히 아무것도 안 한다**(no-op).
        //   오류 없이 "게스트" 로 떨어지고 뱃지 근거도 사라진다 (Fable 실측 2026-09-02).
        { model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest'] },
        // file_path·storage_provider·external_id 는 미리보기 토큰 계산에 필요하다 —
        //   serializeMessageAttachments 가 응답에서 다시 제거한다(저장 경로를 내보내지 않는다).
        { model: MessageAttachment, as: 'attachments', attributes: ['id', 'file_name', 'file_size', 'mime_type', 'file_id', 'file_path', 'storage_provider', 'external_id'], required: false },
      ],
      order: [['pinned_at', 'DESC']],
      limit: 50,
    });
    const payload = list.map(m => m.toJSON());
    serializeMessageAttachments(payload);
    await applyMemberDisplayName(payload, Number(businessId), ['sender']);
    applyGuestDisplayName(payload);
    return successResponse(res, payload);
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────────────────
// 대화별 Cue 일시정지/재개
// ─────────────────────────────────────────────────────────
router.post('/:businessId/:id/cue/pause', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const conversation = await Conversation.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }
    });
    if (!conversation) return errorResponse(res, 'Conversation not found', 404);
    // 볼 수 있는 방에서만 — 사적 대화방은 참여자만(2026-10-09 D3).
    if (!(await canAccessConversation(req.user.id, conversation))) return errorResponse(res, 'Conversation not found', 404);
    await conversation.update({ cue_enabled: false });
    await createAuditLog({
      userId: req.user.id,
      businessId: req.params.businessId,
      action: 'cue.pause',
      targetType: 'Conversation',
      targetId: conversation.id
    });
    successResponse(res, { cue_enabled: false });
  } catch (err) { next(err); }
});

router.post('/:businessId/:id/cue/resume', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const conversation = await Conversation.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }
    });
    if (!conversation) return errorResponse(res, 'Conversation not found', 404);
    // 볼 수 있는 방에서만 — 사적 대화방은 참여자만(2026-10-09 D3).
    if (!(await canAccessConversation(req.user.id, conversation))) return errorResponse(res, 'Conversation not found', 404);
    if (await isTeamConversation(conversation)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방은 Cue 끔(참여자 = 사람 멤버만 · Fable 검증 비차단 1)
    // Cue 를 켜면 Cue 사용자를 참여자로 넣는다 — 켠 방의 참여자 목록에 Cue 가 보이게(설계 검토 5).
    //   ★ 접근 판정은 바꾸지 않는다: Cue(ai 역할)는 canAccessConversation 의 멤버가 아니고, 자동응답은
    //     고객 채널·고객 발화 전용이라 사적 방에서 답하는 경로는 원래 없다(Fable 완료 검증 2026-10-09 비차단 1).
    try {
      const biz = await Business.findByPk(conversation.business_id, { attributes: ['cue_user_id'] });
      if (biz?.cue_user_id) {
        await joinParticipant(conversation.id, biz.cue_user_id, 'member');
      }
    } catch (e) { console.warn('[cue/resume] add cue participant', e.message); }
    await conversation.update({ cue_enabled: true });
    await createAuditLog({
      userId: req.user.id,
      businessId: req.params.businessId,
      action: 'cue.resume',
      targetType: 'Conversation',
      targetId: conversation.id
    });
    successResponse(res, { cue_enabled: true });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/conversations/:businessId/:id/archive — 채팅방 soft delete
// 정책: archived_at NOT NULL → list/검색에서 제외 (메시지/참가자 row 보존).
// 권한: workspace owner OR (project_id 있으면) 프로젝트 owner OR platform_admin. client 차단.
// ============================================
router.post('/:businessId/:id/archive', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    // PlanQ 안내방은 워크스페이스가 보관·삭제하지 않는다(PlanQ 팀과의 기록 — 설계 §1).
    if (isPlatformConversation(conv)) return errorResponse(res, 'platform_room', 409);
    if (conv.archived_at) return errorResponse(res, 'already_archived', 400);
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방 참여자 = 활성 멤버(services/team_channel)

    const wsMember = await BusinessMember.findOne({
      where: { user_id: req.user.id, business_id: businessId, removed_at: null },
      attributes: ['role'],
    });
    const isWorkspaceOwner = ['owner', 'admin'].includes(wsMember?.role);   // 관리자 포함 (0-E)
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';

    let isProjectOwner = false;
    if (conv.project_id) {
      const pm = await ProjectMember.findOne({
        where: { project_id: conv.project_id, user_id: req.user.id },
        attributes: ['role'],
      });
      isProjectOwner = pm?.role === 'owner';
    }

    if (!isPlatformAdmin && !isWorkspaceOwner && !isProjectOwner) {
      return errorResponse(res, 'workspace_owner_or_project_owner_required', 403);
    }

    // #240 — 두 축을 함께. archived_at 만 세우면 활성 목록(status:'active' 필터)에는 계속 남는다.
    const { archivePatch } = require('../services/conversationLifecycle');
    await conv.update(archivePatch(req.user.id));
    require('../services/auditService').logAudit(req, {
      action: 'conversation.archive',
      targetType: 'conversation',
      targetId: conv.id,
      oldValue: { archived_at: null },
      newValue: { archived_at: conv.archived_at, archived_by_user_id: req.user.id, project_id: conv.project_id },
    });
    return successResponse(res, conv.toJSON());
  } catch (err) { next(err); }
});

// ============================================
// 보관함 — 보관된 채팅방 관리 (사이클 N+10)
// ============================================
// 권한: workspace owner OR platform_admin (member·client 차단).
//   archive 라우트와 일관 — 보관/복원/영구삭제는 모두 관리자 권한.

async function assertWorkspaceAdmin(req, businessId) {
  const wsMember = await BusinessMember.findOne({
    where: { user_id: req.user.id, business_id: businessId, removed_at: null },
    attributes: ['role'],
  });
  const isWorkspaceOwner = ['owner', 'admin'].includes(wsMember?.role);   // 관리자 포함 (0-E)
  const isPlatformAdmin = req.user.platform_role === 'platform_admin';
  return isPlatformAdmin || isWorkspaceOwner;
}

// 보관함 GET /:businessId/archived 는 라우트 순서 충돌 방지를 위해 파일 상단 (`/:businessId/:id` 정의 직전) 으로 이동됨.

// POST /api/conversations/:businessId/:id/unarchive — 보관 해제 (복원)
router.post('/:businessId/:id/unarchive', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertWorkspaceAdmin(req, businessId))) {
      return errorResponse(res, 'workspace_owner_required', 403);
    }
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    // #240 — 두 축 중 하나라도 서 있으면 보관으로 본다(옛 데이터는 status 만 세팅돼 있다).
    const { isArchived, unarchivePatch } = require('../services/conversationLifecycle');
    if (!isArchived(conv)) return errorResponse(res, 'not_archived', 400);
    const oldArchivedAt = conv.archived_at;
    // ★ status 도 함께 되돌린다. 여태 archived_at 만 지워서 status='archived' 가 잔류했고,
    //   그러면 보관함에서는 사라지는데 활성 목록에도 안 나오는 림보가 됐다.
    await conv.update(unarchivePatch());
    require('../services/auditService').logAudit(req, {
      action: 'conversation.unarchive',
      targetType: 'conversation',
      targetId: conv.id,
      oldValue: { archived_at: oldArchivedAt },
      newValue: { archived_at: null },
    });
    return successResponse(res, conv.toJSON());
  } catch (err) { next(err); }
});

// DELETE /api/conversations/:businessId/:id — 영구 삭제 (보관함 안에서만)
//   안전핀: archived_at NOT NULL 인 conv 만 삭제 가능. 활성 conv 직접 삭제 차단.
//   30년차 정책: 활성 채팅을 직접 hard delete 하면 메시지·파일·업무까지 연쇄 손실 위험 → 보관 단계 강제.
//   삭제 후 메시지·첨부 row 는 DB FK ON DELETE CASCADE 또는 별도 cleanup cron 으로 처리.
router.delete('/:businessId/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertWorkspaceAdmin(req, businessId))) {
      return errorResponse(res, 'workspace_owner_required', 403);
    }
    const conv = await Conversation.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!conv) return errorResponse(res, 'conversation_not_found', 404);
    if (isPlatformConversation(conv)) return errorResponse(res, 'platform_room', 409);
    if (await isTeamConversation(conv)) return errorResponse(res, 'team_channel_locked', 409);   // «전체» 방 참여자 = 활성 멤버(services/team_channel)
    if (!conv.archived_at) return errorResponse(res, 'must_archive_first', 400);
    const snapshot = { id: conv.id, name: conv.name, project_id: conv.project_id, archived_at: conv.archived_at };

    // 사이클 N+14 hotfix — child rows 명시 cascade 삭제 (FK DELETE_RULE='NO ACTION' 회피).
    // conversations 참조 FK 중 NO ACTION 인 것: conversation_participants, messages, task_candidates.
    // messages 참조 FK 중 NO ACTION 인 것: message_attachments.
    // 순서: message_attachments → messages → conversation_participants → task_candidates → conversation
    const convId = conv.id;

    // 비용폭탄 재게이트(2026-07-03) — 하드삭제 시 자체(planq) 신규업로드 첨부의 물리파일 제거 +
    //   워크스페이스 쿼터 반환. (직전엔 row 만 DELETE 하고 물리파일·bytes_used 는 안 건드려,
    //   채팅 첨부 업로드→대화삭제 반복 시 usage 가 단조증가해 워크스페이스 전체 업로드가 잠기던 구멍.)
    //   link-existing(file_id 有)은 File 이 쿼터/물리파일을 소유 → 제외(double-decrement 방지).
    //   신규업로드는 uuid 파일명이라 물리파일 단독 소유 → 안전하게 unlink+감소.
    const fsMod = require('fs');
    const pathMod = require('path');
    const MessageAttachmentModel = require('../models').MessageAttachment;
    const _msgRows = await Message.findAll({ attributes: ['id'], where: { conversation_id: convId }, raw: true });
    const _msgIds = _msgRows.map((m) => m.id);
    let planqAttachments = [];
    if (_msgIds.length) {
      planqAttachments = await MessageAttachmentModel.findAll({
        attributes: ['file_path', 'file_size'],
        where: { message_id: _msgIds, storage_provider: 'planq', file_id: null },
        raw: true,
      });
    }

    // 대기 후보가 있으면 받을 사람을 지우기 전에 잡아 둔다 — 지운 뒤 숫자가 새로고침 없이 빠지게(services/candidateSignal · 2-C R7)
    const candRemoval = await require('../services/candidateSignal').prepareConvRemoval(conv);
    const t = await sequelize.transaction();
    try {
      const MessageAttachment = require('../models').MessageAttachment;
      const TaskCandidate = require('../models').TaskCandidate;
      // 1. message_attachments — messages.conversation_id 기반 IN 절
      //    ★ 원본 휴지통으로 숨긴 첨부(deleted_at)도 같이 지운다 — 원시 SQL 이라 defaultScope 를 안 탄다(의도).
      await sequelize.query(
        `DELETE ma FROM message_attachments ma
         INNER JOIN messages m ON ma.message_id = m.id
         WHERE m.conversation_id = :cid`,
        { replacements: { cid: convId }, transaction: t }
      );
      // 1-b. message_reactions (#138) — FK CASCADE 가 있어도 명시 삭제 (FK 없이 만들어진 환경 대비 이중 방어).
      //   여기 빠지면 대화를 지울 때마다 삭제된 메시지를 가리키는 고아 리액션이 영구 누적된다.
      await sequelize.query(
        `DELETE mr FROM message_reactions mr
         INNER JOIN messages m ON mr.message_id = m.id
         WHERE m.conversation_id = :cid`,
        { replacements: { cid: convId }, transaction: t }
      );
      // 2. messages
      await Message.destroy({ where: { conversation_id: convId }, transaction: t });
      //    Cue 초안 고침 기록(학습 재료 — 원문이 들어 있다)도 대화와 같이 지운다(2026-12-05 · Fable 차단 6)
      await require('../models').CueCorrection.destroy({ where: { conversation_id: convId }, transaction: t });
      // 3. conversation_participants
      await removeRows({ conversation_id: convId }, { transaction: t });   // viewer 행까지(FK)
      // 4. task_candidates
      await TaskCandidate.destroy({ where: { conversation_id: convId }, transaction: t });
      // 5. 남은 참조 정리 — 이게 없어서 **삭제가 400(ERR_FK) 로 조용히 막혔다**(2026-09-04).
      //    conversations 를 참조하는 테이블은 7개인데 여기서 정리하던 것은 3개뿐이었다.
      //    운영 실측: 게스트링크가 붙은 방 1개 · 업무가 붙은 방 3개가 삭제 불가 상태였다.
      //
      //    성격이 갈린다 —
      //    ① guest_links 는 **이 대화방에 들어오는 열쇠**다. 방이 사라지면 의미가 없고
      //       컬럼도 NOT NULL 이라 지운다. 자식(kind='personal', parent_link_id 자기참조)을
      //       먼저 지워야 자기참조 FK 에 걸리지 않는다.
      //    ② tasks·posts·documents 는 **각자 사는 것**이다. 대화방에서 만들어졌을 뿐이라
      //       같이 지우면 사용자의 업무·문서가 대화방 정리 한 번에 사라진다. 연결만 끊는다.
      const { GuestLink, Task, Post, Document } = require('../models');
      await GuestLink.destroy({ where: { conversation_id: convId, kind: 'personal' }, transaction: t });
      await GuestLink.destroy({ where: { conversation_id: convId }, transaction: t });
      for (const M of [Task, Post, Document]) {
        if (!M) continue;
        await M.update({ conversation_id: null }, { where: { conversation_id: convId }, transaction: t });
      }
      // 6. conversation 본체
      await conv.destroy({ transaction: t });
      await t.commit();
    } catch (e) {
      await t.rollback();
      throw e;
    }

    candRemoval.flush(req.app.get('io'));

    // 물리 파일 제거 + 쿼터 반환 — 반드시 트랜잭션 commit "후"에 실행.
    //   releasePlanqUpload 는 자체 트랜잭션(BusinessStorageUsage FOR UPDATE)을 열어 self-deadlock 회피.
    if (planqAttachments.length) {
      let releasedBytes = 0;
      let releasedCount = 0;
      // 전달(services/messageForward)은 같은 저장 파일을 다른 방의 첨부 행이 가리키게 한다 — 남은 행이 있으면 파일·쿼터를 그대로 둔다.
      const seenPaths = new Set();
      for (const a of planqAttachments) {
        if (!a.file_path || seenPaths.has(a.file_path)) continue;
        seenPaths.add(a.file_path);
        if (await MessageAttachmentModel.count({ where: { file_path: a.file_path } })) continue;
        const abs = pathMod.isAbsolute(a.file_path) ? a.file_path : pathMod.join(__dirname, '..', a.file_path);
        try { if (fsMod.existsSync(abs)) fsMod.unlinkSync(abs); } catch (_) { /* ignore */ }
        releasedBytes += Number(a.file_size || 0);
        releasedCount += 1;
      }
      if (releasedCount) await require('../services/storageUsage')
        .releasePlanqUpload(businessId, releasedBytes, releasedCount)
        .catch((e) => console.warn('[conversations] usage release failed', e.message));
    }

    require('../services/auditService').logAudit(req, {
      action: 'conversation.delete',
      targetType: 'conversation',
      targetId: snapshot.id,
      oldValue: snapshot,
      newValue: null,
    });
    return successResponse(res, { id: snapshot.id, deleted: true });
  } catch (err) { next(err); }
});

module.exports = router;
