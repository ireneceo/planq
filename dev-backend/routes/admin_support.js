// PlanQ 안내방 — 플랫폼 관리자 받은편지함(2026-11-04, docs/PLANQ_GUIDE_ROOM_DESIGN.md §2).
// ★ 관리자 화면은 이 라우터만 쓴다 — 워크스페이스 대화 라우트(/api/projects/conversations…)를 부르지 않는다.
//   주소는 워크스페이스 번호로 받는다 + ?user_id=(그 사람의 안내방 — 2026-12-15 사람마다 1:1). user_id 가 없으면 대표 방
//   (신규 고객 팔로업처럼 워크스페이스 전체에 거는 말). 안내방만 열린다(다른 대화방 번호를 넣을 길이 없다).
const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse, paginatedResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const supportRoom = require('../services/supportRoom');

router.use(authenticateToken, requireRole('platform_admin'));

/** ?user_id= (또는 본문 user_id) — 없으면 null(대표 방), 이상한 값은 400. */
function userIdOf(req) {
  const raw = req.query.user_id != null ? req.query.user_id : (req.body && req.body.user_id);
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

// GET /api/admin/support/rooms?limit&offset
router.get('/support/rooms', async (req, res, next) => {
  try {
    const { rows, total, limit, offset } = await supportRoom.listRoomsForAdmin({ limit: req.query.limit, offset: req.query.offset });
    return paginatedResponse(res, rows, total, { limit, offset, page: Math.floor(offset / limit) + 1 });
  } catch (err) { next(err); }
});

// GET /api/admin/support/rooms/:businessId — 열기(없으면 만든다) · 최근 메시지 · 읽음 · 감사 support.admin_read
router.get('/support/rooms/:businessId', async (req, res, next) => {
  try {
    const biz = Number(req.params.businessId);
    if (!biz) return errorResponse(res, 'invalid_id', 400);
    const uid = userIdOf(req);
    if (Number.isNaN(uid)) return errorResponse(res, 'invalid_id', 400);
    const r = await supportRoom.openForAdmin(biz, req.user, uid);
    if (!r) return errorResponse(res, 'business_not_found', 404);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// POST /api/admin/support/rooms/:businessId/messages { content, rule_key? } — PlanQ 팀 답(푸시) · 감사 support.admin_send
// audit-exempt: services/supportRoom.postStaffMessage 가 writeAudit(support.admin_send) 를 남긴다
router.post('/support/rooms/:businessId/messages', perUserLimiter('admin-support-send', { windowMs: 60 * 1000, max: 30, message: 'too_many' }), async (req, res, next) => {
  try {
    const biz = Number(req.params.businessId);
    if (!biz) return errorResponse(res, 'invalid_id', 400);
    // rule_key(선택) — 신규 고객 팔로업 «도울 일» 초안으로 쓴 글. 규칙표에 있는 키만(아니면 400). 막지 않고 «보냄» 표시용.
    const ruleKey = req.body && req.body.rule_key != null && req.body.rule_key !== '' ? String(req.body.rule_key) : null;
    if (ruleKey && !require('../services/followupRules').RULE_KEYS.includes(ruleKey)) return errorResponse(res, 'invalid_rule', 400);
    const uid = userIdOf(req);
    if (Number.isNaN(uid)) return errorResponse(res, 'invalid_id', 400);
    const r = await supportRoom.postStaffMessage({ businessId: biz, userId: uid, adminUser: req.user, content: req.body && req.body.content, io: req.app.get('io'), ruleKey });
    if (r.error === 'content_required') return errorResponse(res, 'content_required', 400);
    if (r.error) return errorResponse(res, r.error, 404);
    return successResponse(res, r, undefined, 201);
  } catch (err) { next(err); }
});

// POST /api/admin/support/rooms/:businessId/ai-draft { instruction?, current_draft? } → { draft, language }
//   (2026-12-14 Irene «신규고객에서 메시지 보낼 때도 AI 버전») — 초안만 돌려준다. 저장·발송·읽음 처리·감사 없음(보내기는 위 /messages).
//   신규 고객 드로어와 안내방 화면이 같은 입력칸(SupportComposer)이라 둘 다 이 문을 쓴다. 한도·비용 = 관리자 답변 초안과 같은 한 벌.
const adminDraft = require('../services/adminReplyDraft');
// audit-exempt: 초안만 돌려준다(저장·발송 없음)
router.post('/support/rooms/:businessId/ai-draft', ...adminDraft.adminReplyLimit, async (req, res, next) => {
  try {
    const biz = Number(req.params.businessId);
    if (!biz) return errorResponse(res, 'invalid_id', 400);
    const { Business, Message, SupportRoom } = require('../models');
    const { summarize, FOLLOWUP_BIZ_ATTRS } = require('../services/followupSummary');
    const b = await Business.findOne({ where: { id: biz, deleted_at: null }, attributes: FOLLOWUP_BIZ_ATTRS });
    if (!b) return errorResponse(res, 'business_not_found', 404);
    const s = (await summarize([b])).get(b.id);
    // 사용 모양만 — 제목·본문·파일명 0 (admin_followup.js 원칙)
    const off = Object.entries(s.setup || {}).filter(([k, v]) => k !== 'mail_errors' && !v).map(([k]) => k);
    const usage = [
      s.stage && s.stage.current ? `onboarding step ${s.stage.current} of 5` : null,
      `members: ${s.members}`,
      s.trial_days_left != null ? `trial days left: ${s.trial_days_left}` : null,
      off.length ? `not set up yet: ${off.join(', ')}` : null,
      (s.signals || []).length ? `signals: ${s.signals.map((x) => x.key).join(', ')}` : null,
      (s.help || []).length ? `suggested help: ${s.help.map((x) => x.key).join(', ')}` : null,
    ].filter(Boolean).join('\n');
    // 안내방 최근 대화 — 읽기만(openForAdmin 은 읽음·감사를 남기므로 쓰지 않는다). 내부 메모·삭제·시스템줄 제외.
    let history = '';
    const uid = userIdOf(req);
    if (Number.isNaN(uid)) return errorResponse(res, 'invalid_id', 400);
    // 그 사람의 방(없으면 대표 방) — 읽기만, 없으면 만들지 않는다
    // 대표 방 판정은 roomForAdmin 과 한 함수(대표가 사람 멤버가 아니면 첫 대표/관리자 — Fable 비차단 2)
    const ownerUid = uid || await require('../services/supportRoom').ownerUserId(biz);
    const room = ownerUid ? await SupportRoom.findOne({ where: { business_id: biz, user_id: ownerUid }, attributes: ['conversation_id'] }) : null;
    if (room) {
      const rows = await Message.findAll({
        where: { conversation_id: room.conversation_id, is_internal: false, is_deleted: false, kind: 'text' },
        attributes: ['content', 'is_ai', 'meta'], order: [['id', 'DESC']], limit: 8,
      });
      history = rows.reverse().map((m) => {
        const who = (m.meta && m.meta.platform_staff) ? 'PlanQ team' : (m.is_ai ? 'PlanQ assistant' : 'Workspace');
        return `${who}: ${String(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 300)}`;
      }).join('\n');
    }
    const o = adminDraft.draftOpts(req.body || {});
    const r = await adminDraft.draftAdminOutreach({
      language: s.owner_lang, workspaceName: b.brand_name || b.name, usage, history,
      instruction: o.instruction, currentDraft: o.currentDraft,
    });
    if (!r.ok) return errorResponse(res, r.reason, adminDraft.REASON_STATUS[r.reason] || 503, r.reason);
    return successResponse(res, { draft: r.text, language: r.language });
  } catch (err) { next(err); }
});

module.exports = router;
