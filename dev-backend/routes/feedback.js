// 사이클 P6 — 사용자 → 운영팀 피드백 라우트
//   POST   /api/feedback              (자기 제출)
//   GET    /api/feedback/mine         (내 제출 이력)
//   GET    /api/feedback/admin        (platform_admin 전체 — 상태/카테고리 필터)
//   PATCH  /api/feedback/:id/respond  (platform_admin — 상태 변경 + 답변 · 전이는 services/feedbackStatus)
//   POST   /api/feedback/:id/ai-draft (platform_admin — 답변 AI 초안, 저장·알림 없음)
//   POST   /api/feedback/:id/seen     (보고자 — 그 스레드의 답을 읽음, 확인필요에서 빠진다)
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { FeedbackItem, User } = require('../models');
const { sequelize } = require('../config/database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');

const ALLOWED_CATS = ['bug', 'improve', 'feature', 'other'];
const { FEEDBACK_STATUSES: ALLOWED_STATUS, initialFields, nextStatusesOf } = require('../services/feedbackStatus');
const ALLOWED_PRIORITY = ['normal', 'high'];

// 안 읽은 답 = 답 글이 있고 보고자가 아직 안 읽었다. SQL 쪽은 routes/dashboard.collectFeedbackReplies.
const hasUnreadReply = (o) => !!(o.admin_response && String(o.admin_response).trim()) && !o.reply_seen_at;

// ★ 목록에는 첨부 원본을 싣지 않는다 (2026-10-21).
//   첨부는 이미지 base64 를 행 안 JSON 에 그대로 둔다(한 건 최대 수 MB). 목록이 그 칸까지 읽어 정렬하면
//   MySQL 이 «Out of sort memory» 로 500 을 내고, 화면은 그 실패를 «피드백이 없습니다» 로 보였다
//   (Irene: «플랫폼관리자의 사용자 피드백에서 리스트가 안나와» — dev 에서 첨부 큰 건 25개로 재현).
//   목록은 개수만, 원본은 한 건을 열 때(?id=) 읽는다.
//   ★ 개수도 정렬 쿼리 안에서 세지 않는다 — select 에 JSON_LENGTH(attachments) 를 두면 MySQL 이 그 칸을
//     정렬 버퍼에 같이 실어 똑같이 터진다(실측). 정렬이 끝난 id 들로 따로 센다.
const LIST_ATTRS = { exclude: ['attachments', 'ai_triage'] }; // 조사 본문은 상세(?id=)에서 — 목록은 판단(ai_triage_verdict)·시각만
// 사용자 본인 목록(/mine)에는 승인자·승인 시각을 싣지 않는다 — 운영 쪽 기록이다(Fable 판정 검증 12).
// 보고자에게 내보낼 칸 — **남길 것만 적는다**(화이트리스트, 2026-10-29). 열거식(exclude)은 새 칸(ai_triage* 같은 관리자 전용)을 그대로 흘린다.
//   첨부·승인(approved_*)·AI 조사(ai_triage*)는 빠진다. 새 칸을 보고자에게 보이려면 여기에 더한다.
const { MINE_FIELDS, pickMine, attachResponses } = require('../services/feedbackFields');
const MINE_ATTRS = MINE_FIELDS;
// 관리자 화면이 상태 셀렉트·버튼을 그릴 때 — 갈 수 있는 상태는 서버가 정한다(전이 표를 화면에 베끼지 않는다).
const withNextStatuses = (o) => ({ ...o, next_statuses: nextStatusesOf(o) });
async function withAttachmentCounts(rows) {
  const out = rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r));
  if (!out.length) return out;
  const counted = await sequelize.query(
    'SELECT id, COALESCE(JSON_LENGTH(attachments), 0) AS n FROM feedback_items WHERE id IN (:ids)',
    { replacements: { ids: out.map((o) => o.id) }, type: sequelize.QueryTypes.SELECT },
  );
  const byId = new Map(counted.map((c) => [Number(c.id), Number(c.n) || 0]));
  out.forEach((o) => { o.attachment_count = byId.get(Number(o.id)) || 0; });
  return out;
}

// POST — 사용자 제출 (자동 메타 page_url, user_agent 수집)
//   parent_id 동봉 시 = 답변 받은 원 피드백에 대한 추가 문의(스레드 자식, #70)
// 화면이 보낸 사건 맥락을 **허용한 키만** 받는다.
//   ★ JSON 을 통째로 잘라 다시 파싱하면 깨진 JSON 이 되어 파싱이 던진다 — 필드 단위로 자른다.
//   ★ 화이트리스트인 이유: 화면이 실수로 응답 전체나 사용자 본문을 실어 보내면
//     피드백 원장에 남의 데이터가 쌓인다. 열거해서 빠뜨리는 쪽이 아니라, 남길 것만 남긴다.
// 발생 페이지 주소는 **그대로 저장하지 않는다.**
//   주소에는 사용자가 친 검색어(?q=), 공유 토큰(/public/invoices/<64자>), 초대 토큰이 들어간다.
//   그것을 원장에 남기면 플랫폼 관리자가 남의 검색어와 살아 있는 토큰을 보게 된다.
//   경로 모양은 남기고(어느 화면인지 알아야 고친다), 값만 가린다.
const SAFE_QUERY_KEYS = new Set(['tab', 'view', 'scope', 'page', 'mode', 'status']);
function sanitizePageUrl(raw) {
  if (!raw) return null;
  let u;
  try { u = new URL(String(raw), 'https://planq.kr'); } catch { return String(raw).slice(0, 200); }
  // 경로의 토큰 같은 긴 16진/난수 세그먼트는 가린다
  const path = u.pathname.split('/').map((seg) => {
    if (seg.length >= 24 && /^[A-Za-z0-9_-]+$/.test(seg)) return '<token>';
    return seg;
  }).join('/');
  const qs = [];
  for (const [k, v] of u.searchParams.entries()) {
    // 화면을 특정하는 데 필요한 키만 값을 남긴다. 나머지는 키만 남기고 값을 가린다.
    qs.push(`${k}=${SAFE_QUERY_KEYS.has(k) ? String(v).slice(0, 40) : '<hidden>'}`);
  }
  return `${path}${qs.length ? `?${qs.join('&')}` : ''}`.slice(0, 500);
}

const CTX_KEYS = ['area', 'action', 'code', 'message', 'entity_type', 'entity_id', 'status', 'detail'];
function sanitizeErrorContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const k of CTX_KEYS) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' || typeof v === 'boolean') { out[k] = v; continue; }
    const str = String(v).slice(0, 500);
    if (str) out[k] = str;
  }
  return Object.keys(out).length ? out : null;
}

router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const { category, priority, title, body, page_url, attachments, parent_id, client_env, is_popout, error_context, kind } = req.body || {};
    if (!body || !String(body).trim()) return errorResponse(res, 'body_required', 400);

    // 추가 문의(parent_id) 검증 — 본인 소유 + 답변 받은 최상위 부모만
    let parent = null;
    if (parent_id != null) {
      parent = await FeedbackItem.findByPk(parent_id);
      if (!parent || parent.user_id !== req.user.id) return errorResponse(res, 'parent_not_found', 404);
      if (parent.parent_id) return errorResponse(res, 'cannot_nest_followup', 400); // 1단계만
      if (!parent.admin_response) return errorResponse(res, 'parent_not_answered', 400); // 답변 후에만 추가문의
    }

    // 추가 문의는 제목 생략 가능 — 본문 첫 줄 또는 부모 제목 prefix 로 자동 생성
    let finalTitle = title && String(title).trim() ? String(title).trim() : '';
    if (!finalTitle) {
      if (parent) {
        const firstLine = (String(body).trim().split('\n')[0] || '').slice(0, 60);
        finalTitle = firstLine || `추가 문의: ${parent.title}`.slice(0, 200);
      } else {
        return errorResponse(res, 'title_required', 400);
      }
    }

    // 추가 문의는 부모의 분류/워크스페이스 상속, 신규는 사용자 선택값
    const finalCategory = parent ? parent.category : (ALLOWED_CATS.includes(category) ? category : 'other');
    const finalPriority = parent ? parent.priority : (ALLOWED_PRIORITY.includes(priority) ? priority : 'normal');
    // ★ 2026-09-11 — 여태 `req.user.business_id` 를 읽었는데 인증 미들웨어는 그 필드를 싣지 않아 **항상 NULL** 이었다.
    //   화면이 보내는 워크스페이스를 받고, 멤버·활성 고객일 때만 적는다(추측하지 않는다).
    let reqBizId = null;
    const rawBiz = Number(req.body && req.body.business_id);
    if (!parent && Number.isInteger(rawBiz) && rawBiz > 0) {
      const { BusinessMember: BM, Client: CL } = require('../models');
      const okMember = await BM.findOne({ where: { user_id: req.user.id, business_id: rawBiz, removed_at: null }, attributes: ['id'] })
        || await CL.findOne({ where: { user_id: req.user.id, business_id: rawBiz, status: 'active' }, attributes: ['id'] });
      if (okMember) reqBizId = rawBiz;
    }
    const finalBizId = parent ? parent.business_id : reqBizId;
    const ua = String(req.headers['user-agent'] || '').slice(0, 500);

    // 문의/피드백 — 추가 문의는 부모를 따른다(한 스레드 안에서 종류가 바뀌면 관리가 흐려진다)
    const finalKind = parent ? (parent.kind || 'feedback') : (kind === 'inquiry' ? 'inquiry' : 'feedback');
    const item = await FeedbackItem.create({
      user_id: req.user.id,
      business_id: finalBizId,
      parent_id: parent ? parent.id : null,
      kind: finalKind,
      category: finalCategory,
      priority: finalPriority,
      title: finalTitle.slice(0, 200),
      body: String(body),
      attachments: Array.isArray(attachments) ? attachments.slice(0, 5) : null,
      page_url: sanitizePageUrl(page_url),
      user_agent: ua,
      client_env: (client_env && typeof client_env === 'object' && !Array.isArray(client_env)) ? client_env : null,
      is_popout: !!is_popout,
      // 화면이 실어 보낸 사건 맥락. 사용자가 "어디서 뭐 하다가" 를 다시 쓰지 않아도 된다.
      error_context: sanitizeErrorContext(error_context),
      // 처음 상태 — 플랫폼관리자가 쓴 최상위 건만 바로 «진행대기»(본인 승인). 나머지는 접수 → 검토중 → 승인을 거친다.
      ...initialFields({ isPlatformAdmin: require('../services/platformRole').isPlatformStaff(req), userId: req.user.id, isFollowup: !!parent }),
    });

    // 플랫폼 관리자 알림 — fan-out 비동기 (추가 문의는 스레드 맥락 표기)
    setImmediate(() => {
      const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');
      const catLabel = { bug: '버그', improve: '개선', feature: '기능 요청', other: '기타' }[finalCategory] || finalCategory;
      const prioMark = finalPriority === 'high' ? '⚠ 긴급 ' : '';
      const titlePrefix = parent ? '추가 문의' : (finalKind === 'inquiry' ? '새 문의' : '새 피드백');
      notifyPlatformAdmins({
        eventKind: 'feedback',
        title: `${prioMark}${titlePrefix} — [${catLabel}] ${item.title}`,
        body: `${req.user.email || ''} 가 ${parent ? `"${parent.title}" 에 추가 문의를` : (finalKind === 'inquiry' ? '문의를' : '피드백을')} 제출했습니다.\n\n${String(body).slice(0, 400)}${String(body).length > 400 ? '…' : ''}`,
        link: `${APP_URL}/admin/feedback?id=${parent ? parent.id : item.id}`,
        ctaLabel: '피드백 보기',
        relatedEntityId: parent ? parent.id : item.id,
      }).catch(() => null);
      // 제출자에게 접수 확인(고정 문구) — 판정·발송은 services/feedbackAck 한 곳. 실패해도 제출은 201.
      //   (설계 docs/FEEDBACK_AUTOREPLY_BOARD_DESIGN.md §1 · 후속 글·플랫폼관리자·이미 보냄·24시간 5건 넘음은 안 보낸다)
      require('../services/feedbackAck').sendFeedbackAck(item, { ioApp: req.app }).catch(() => null);
    });

    return successResponse(res, pickMine(item), 'Submitted', 201);
  } catch (err) { next(err); }
});

// GET /mine — 내 제출 이력 (자기 추적) — #70 스레드 그룹핑
//   최상위 피드백(parent_id=null) 배열, 각 항목에 replies[](추가 문의, 시간순) + last_activity_at 동봉.
//   하위호환: 각 부모 row 는 기존 필드 그대로 + replies 만 추가 (드로어 myhistory 는 replies 무시하고 동작).
router.get('/mine', authenticateToken, async (req, res, next) => {
  try {
    const rows = await FeedbackItem.findAll({
      where: { user_id: req.user.id },
      attributes: MINE_ATTRS, // 이 목록을 그리는 화면(개인 > 문의·피드백·도움말 내역)은 첨부를 안 쓴다
      order: [['created_at', 'ASC']],
      limit: 400,
    });

    const byId = {};
    const parents = [];
    const objs = rows.map((r) => r.toJSON());
    // 보낸 답 기록 — 두 번째 답이 첫 답을 덮지 않게 전부 싣는다(2026-12-15). 글과 시각만.
    await attachResponses(objs);
    objs.forEach((o) => { o.replies = []; byId[o.id] = o; });
    rows.forEach((r) => {
      const o = byId[r.id];
      if (r.parent_id && byId[r.parent_id]) byId[r.parent_id].replies.push(o);
      else parents.push(o); // parent_id 없음 또는 부모 유실 → 최상위 취급
    });

    // 스레드 최근 활동 시각 = 부모/자식 생성·답변 중 가장 늦은 것
    const ts = (o) => {
      let m = new Date(o.created_at).getTime();
      if (o.responded_at) m = Math.max(m, new Date(o.responded_at).getTime());
      return m;
    };
    parents.forEach((p) => {
      let last = ts(p);
      p.replies.forEach((c) => { last = Math.max(last, ts(c)); });
      p.last_activity_at = new Date(last).toISOString();
      // 스레드 마지막 항목이 미답변이면 대기 중 (추가문의 후 답변 전 등)
      const lastItem = p.replies.length ? p.replies[p.replies.length - 1] : p;
      p.awaiting_reply = !lastItem.admin_response;
      // 안 읽은 답 — 확인필요 수집기(routes/dashboard.collectFeedbackReplies)와 같은 술어
      p.unread_reply = [p, ...p.replies].some(hasUnreadReply);
    });
    parents.sort((a, b) => new Date(b.last_activity_at) - new Date(a.last_activity_at));

    return successResponse(res, parents.slice(0, 50));
  } catch (err) { next(err); }
});

// POST /:id/seen — 보고자가 그 스레드를 열었다 → 스레드(최상위 + 추가 문의)의 답을 읽음으로.
//   본인 것만(남의 id 는 404 — 있는지조차 말하지 않는다). 최상위가 아니면 그 부모 스레드로 본다.
router.post('/:id/seen', authenticateToken, async (req, res, next) => {
  // audit-exempt: 본인이 받은 답을 읽었다는 표시뿐 — 내용·권한·상태를 바꾸지 않는다(메시지 읽음과 같다)
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'not_found', 404);
    const item = await FeedbackItem.findByPk(id, { attributes: ['id', 'user_id', 'parent_id'] });
    if (!item || item.user_id !== req.user.id) return errorResponse(res, 'not_found', 404);
    const rootId = item.parent_id || item.id;
    const [updated] = await FeedbackItem.update({ reply_seen_at: new Date() }, {
      where: {
        user_id: req.user.id,
        [Op.or]: [{ id: rootId }, { parent_id: rootId }],
        admin_response: { [Op.ne]: null },
        reply_seen_at: null,
      },
    });
    // 그 스레드의 종 알림(접수 확인·단계 바뀜·답변)도 읽은 것 — 대화방을 열면 채팅 알림이 읽음이 되는 것과 같다
    //   (2026-12-16 운영 #480: 피드백 글을 열어 봐도 종 숫자 8 이 그대로였다). 링크로 찾는다 — 단계 알림은 entity 칸이 비어 있다.
    let notifRead = 0;
    try {
      const { Notification } = require('../models');
      const ids = (await FeedbackItem.findAll({
        where: { user_id: req.user.id, [Op.or]: [{ id: rootId }, { parent_id: rootId }] }, attributes: ['id'],
      })).map((r) => r.id);
      [notifRead] = await Notification.update({ read_at: new Date() }, {
        where: {
          user_id: req.user.id, read_at: null, event_kind: { [Op.in]: ['feedback', 'planq_support'] },   // feedback = 2026-12-31 전에 만든 행
          link: { [Op.in]: ids.map((x) => `/me/feedback?item=${x}`) },
        },
      });
      const io = req.app.get('io');
      if (io && notifRead > 0) io.to(`user:${req.user.id}`).emit('notification:read', { feedback_id: rootId });
    } catch (e) { /* best-effort — 알림 읽음 실패가 답 읽음 표시를 막지 않는다 */ }
    return successResponse(res, { updated, notifications_read: notifRead });
  } catch (err) { next(err); }
});

// GET /admin — platform_admin 전체 (상태/카테고리 필터)
router.get('/admin', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const where = {};
    // ?id= — 알림·확인필요 링크로 한 건을 열 때. 화면은 그 건의 상태를 몰라 다른 탭을 보고 있을 수 있다.
    if (/^\d+$/.test(String(req.query.id || ''))) {
      const one = await FeedbackItem.findByPk(Number(req.query.id), {
        include: [
          { model: User, as: 'user', attributes: ['id', 'name', 'email'] },
          { model: User, as: 'responder', attributes: ['id', 'name'] },
        ],
      });
      return successResponse(res, one ? [withNextStatuses(one.toJSON())] : []);
    }
    if (req.query.status && ALLOWED_STATUS.includes(req.query.status)) where.status = req.query.status;
    if (req.query.category && ALLOWED_CATS.includes(req.query.category)) where.category = req.query.category;
    if (req.query.kind === 'inquiry' || req.query.kind === 'feedback') where.kind = req.query.kind;
    if (req.query.q) {
      const q = String(req.query.q).slice(0, 80);
      where[Op.or] = [
        { title: { [Op.like]: `%${q}%` } },
        { body: { [Op.like]: `%${q}%` } },
      ];
    }
    const items = await FeedbackItem.findAll({
      where,
      attributes: LIST_ATTRS,
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'email'] },
        { model: User, as: 'responder', attributes: ['id', 'name'] },
      ],
      order: [['created_at', 'DESC']],
      limit: 200,
    });
    return successResponse(res, (await withAttachmentCounts(items)).map(withNextStatuses));
  } catch (err) { next(err); }
});

// GET /admin/:id/thread — 관리자 상세의 대화 (2026-12-15, Irene «답변한게 … 입력란에만 남아»)
//   그 건이 속한 스레드(최상위 + 추가 문의) 전부를 시간순으로 — 고객 글마다 보낸 답 기록(보낸 사람·시각·함께 바뀐 단계) +
//   고객이 읽었는지(reply_seen_at). 화면은 보낸 답을 이것으로 그리고, 입력칸은 늘 «새 답» 칸이다.
router.get('/admin/:id/thread', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'not_found', 404);
    const item = await FeedbackItem.findByPk(id, { attributes: ['id', 'parent_id'] });
    if (!item) return errorResponse(res, 'not_found', 404);
    const rootId = item.parent_id || item.id;
    const rows = await FeedbackItem.findAll({
      where: { [Op.or]: [{ id: rootId }, { parent_id: rootId }] },
      attributes: ['id', 'parent_id', 'title', 'body', 'status', 'admin_response', 'responded_at', 'reply_seen_at', 'created_at'],
      order: [['created_at', 'ASC'], ['id', 'ASC']],
    });
    const objs = rows.map((r) => r.toJSON());
    await attachResponses(objs, { full: true });
    return successResponse(res, { root_id: rootId, items: objs });
  } catch (err) { next(err); }
});

// GET /admin/counts — 상태별 카운트 (탭 뱃지용)
router.get('/admin/counts', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const counts = {};
    for (const status of ALLOWED_STATUS) counts[status] = 0;
    const rows = await FeedbackItem.findAll({ attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'n']], group: ['status'], raw: true });
    rows.forEach((r) => { if (r.status in counts) counts[r.status] = Number(r.n) || 0; });
    counts.total = Object.values(counts).reduce((a, b) => a + b, 0);
    return successResponse(res, counts);
  } catch (err) { next(err); }
});

// POST /:id/ai-draft — 답변 AI 초안 (2026-10-29 Irene «피드백이랑 문의 다»)
//   초안만 돌려준다. 저장·상태·보고자 알림은 지금처럼 PATCH /:id/respond 를 사람이 눌러야 일어난다.
const { draftAdminReply, REASON_STATUS, adminReplyLimit, draftOpts } = require('../services/adminReplyDraft');
router.post('/:id/ai-draft', authenticateToken, requireRole('platform_admin'), ...adminReplyLimit, async (req, res, next) => {
  // audit-exempt: 초안을 돌려줄 뿐 저장하지 않는다
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'not_found', 404);
    const item = await FeedbackItem.findByPk(id, {
      attributes: { exclude: ['attachments'] },
      include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
    });
    if (!item) return errorResponse(res, 'not_found', 404);
    // 같은 스레드(최상위 + 추가 문의) 중 이 건보다 앞선 것 — 최근 6개 × 800자
    const rootId = item.parent_id || item.id;
    const prev = await FeedbackItem.findAll({
      where: { [Op.or]: [{ id: rootId }, { parent_id: rootId }], id: { [Op.lt]: item.id } },
      attributes: ['id', 'title', 'body', 'admin_response'],
      order: [['id', 'DESC']], limit: 6,
    });
    const thread = prev.reverse().map((r) => [
      `THEM: ${String(r.body || '').slice(0, 800)}`,
      r.admin_response ? `US: ${String(r.admin_response).slice(0, 800)}` : '',
    ].filter(Boolean).join('\n')).join('\n');
    const tri = item.ai_triage && typeof item.ai_triage === 'object' ? item.ai_triage : null;
    const notes = tri ? [`verdict: ${item.ai_triage_verdict || ''}`, tri.summary && `summary: ${tri.summary}`, tri.fix && `plan: ${tri.fix}`].filter(Boolean).join('\n') : '';
    const r = await draftAdminReply({
      source: 'feedback', subject: item.title, body: item.body, thread, notes,
      recipientName: item.user?.name, ...draftOpts(req.body),
    });
    if (!r.ok) return errorResponse(res, r.reason, REASON_STATUS[r.reason] || 503, r.reason);
    return successResponse(res, { draft: r.text, language: r.language });
  } catch (err) { next(err); }
});

// PATCH /:id/respond — 상태 변경 + 답변 작성
router.patch('/:id/respond', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const { status, admin_response } = req.body || {};
    const item = await FeedbackItem.findByPk(req.params.id);
    if (!item) return errorResponse(res, 'not_found', 404);
    // 저장 + 보고자 알림 — services/feedbackRespond 한 곳(개발완료 회신 스크립트와 같은 함수).
    //   알림은 응답을 막지 않는다(옛 setImmediate 와 같은 동작).
    //   상태 전이가 규칙 밖이면(접수→진행대기 등) 아무것도 안 바꾸고 409 + 코드(services/feedbackStatus).
    const { respondToFeedback } = require('../services/feedbackRespond');
    try {
      await respondToFeedback(item, { status, admin_response, actorUserId: req.user.id, ioApp: req.app });
    } catch (e) {
      if (e && e.code && e.status) return errorResponse(res, e.code, e.status, e.code);
      throw e;
    }

    return successResponse(res, withNextStatuses(item.toJSON()), 'Updated');
  } catch (err) { next(err); }
});

module.exports = router;
