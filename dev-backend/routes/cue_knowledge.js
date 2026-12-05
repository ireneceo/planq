// KNOWLEDGE_LOOP 축1 — Cue 지식 카드 (docs/KNOWLEDGE_LOOP_DESIGN.md · 2단계 docs/CUE_LEARNING_LOOP_2_DESIGN.md)
//   워크스페이스 카드: 조회는 멤버, 바꾸기는 대표·관리자(추가는 멤버도 — 멤버 추가분은 pending).
//   개인 카드(/mine): 본인만 · 대표도 못 본다.
//   ★ 만들기·고치기·지우기는 services/actions/cue_knowledge_actions 한 문 — 상태(active/pending)는 서버가 역할로 정한다.
//   ★ 모든 조회에 scope 술어(Fable 차단 2) — 워크스페이스 목록에 개인 카드가 섞이지 않고, 대표가 남의 개인 카드 id 로 고치지 못한다(404).
const express = require('express');
const router = express.Router();
const { CueKnowledge } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const actions = require('../services/actions/cue_knowledge_actions');
const { perUserDaily } = require('../middleware/costGuard');
const correctionLimiter = perUserDaily('cue-correction', { perMin: 10, perDay: 150, message: '요청이 너무 잦습니다. 잠시 후 다시 시도하세요.' });

const who = (req) => ({ userId: req.user.id, platformRole: req.user.platform_role || null });
const send = (res, r, created = false) => (r.ok
  ? successResponse(res, r.data, created ? 'created' : undefined, created ? 201 : 200)
  : errorResponse(res, r.code, r.http || 400));

// GET — 워크스페이스 카드 목록 (status 필터). 직원(대표·관리자·멤버)만 — 고객은 403.
router.get('/:businessId/cue-knowledge', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const bid = Number(req.params.businessId);
    const role = await actions.staffRoleOf(bid, req.user.id, req.user.platform_role);
    if (!role) return errorResponse(res, 'staff_only', 403);
    const where = { business_id: bid, scope: 'workspace' };
    if (req.query.status && ['pending', 'active', 'rejected'].includes(req.query.status)) where.status = req.query.status;
    const rows = await CueKnowledge.findAll({ where, order: [['status', 'ASC'], ['updated_at', 'DESC']], limit: 200 });
    // «틀렸어요» 카드의 질문·답 발췌는 묻는 사람의 개인 범위(개인 일정·사적 회의록)를 담을 수 있다 —
    //   대표·관리자와 그 카드를 만든 사람에게만 준다(2026-12-05 Fable 완료 검증 비차단 3).
    const admin = role === 'owner' || role === 'admin';
    const out = rows.map((r) => {
      const j = r.toJSON();
      if (!admin && Number(j.created_by) !== Number(req.user.id) && j.meta && (j.meta.question !== undefined || j.meta.answer_excerpt !== undefined)) {
        const { question, answer_excerpt, ...rest } = j.meta;
        j.meta = rest;
      }
      return j;
    });
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// ── 개인 카드 «내 Cue 기억» — /:id 경로보다 앞에 둔다 ──
router.get('/:businessId/cue-knowledge/mine', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try { return send(res, await actions.listMine(who(req), Number(req.params.businessId))); } catch (err) { next(err); }
});
router.post('/:businessId/cue-knowledge/mine', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try {
    const b = req.body || {};
    return send(res, await actions.createCard(who(req), { businessId: Number(req.params.businessId), scope: 'personal', title: b.title, body: b.body, source: 'user' }), true);
  } catch (err) { next(err); }
});
router.put('/:businessId/cue-knowledge/mine/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try { return send(res, await actions.updateMine(who(req), Number(req.params.businessId), Number(req.params.id), req.body || {})); } catch (err) { next(err); }
});
router.delete('/:businessId/cue-knowledge/mine/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try { return send(res, await actions.deleteMine(who(req), Number(req.params.businessId), Number(req.params.id))); } catch (err) { next(err); }
});

// POST /correction — Q helper(워크스페이스) 답에 «틀렸어요» + 맞는 내용 한 줄 → 워크스페이스 지식 카드
//   (2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md §3 ⑤ · Fable 차단 5). 직원(멤버 이상)만 — 고객·비멤버는 행동 계층이 403.
//   카드 본문 = 사람이 쓴 «맞는 내용» 만. 질문·답 발췌는 meta(200자)에만 남기고 프롬프트에는 싣지 않는다.
//   대표·관리자 = 바로 반영 / 멤버 = 대표·관리자 확인 뒤 반영(상태는 행동 계층이 정한다 · 감사도 그 문이 남긴다).
router.post('/:businessId/cue-knowledge/correction', authenticateToken, checkBusinessAccess, ...correctionLimiter, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions.createCard 가 남긴다
  try {
    const b = req.body || {};
    const correct = String(b.correct || '').trim();
    if (!correct) return errorResponse(res, 'correct_required', 400);
    if (correct.length > 1000) return errorResponse(res, 'too_long', 400);
    const r = await actions.createCard(who(req), {
      businessId: Number(req.params.businessId), scope: 'workspace', kind: 'custom',
      title: correct.replace(/\s+/g, ' ').slice(0, 60), body: correct, source: 'feedback',
      meta: { question: String(b.question || '').slice(0, 200), answer_excerpt: String(b.answer_excerpt || '').slice(0, 200) },
    });
    if (!r.ok) return errorResponse(res, r.code, r.http || 400);
    return successResponse(res, { card_id: r.data.card.id, status: r.data.status });
  } catch (err) { next(err); }
});

// POST — 워크스페이스 카드 추가. 대표·관리자 = 바로 반영 / 멤버 = 확인 기다림 / reply_style = 누구든 확인 기다림.
router.post('/:businessId/cue-knowledge', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try {
    const b = req.body || {};
    return send(res, await actions.createCard(who(req), { businessId: Number(req.params.businessId), scope: 'workspace', kind: b.kind, title: b.title, body: b.body, source: 'user' }), true);
  } catch (err) { next(err); }
});

// PUT — 수정 / 수락(active) / 거절(rejected). 대표·관리자. reply_style 을 켜려면 confirm_customer_facing:true(화면 확인창).
router.put('/:businessId/cue-knowledge/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try { return send(res, await actions.updateWorkspaceCard(who(req), Number(req.params.businessId), Number(req.params.id), req.body || {})); } catch (err) { next(err); }
});

// DELETE — 대표·관리자.
router.delete('/:businessId/cue-knowledge/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 cue_knowledge_actions 가 남긴다
  try { return send(res, await actions.deleteWorkspaceCard(who(req), Number(req.params.businessId), Number(req.params.id))); } catch (err) { next(err); }
});

// POST /mine/run — 채굴 수동 트리거 (대표·관리자, 검증·즉시 갱신용)
router.post('/:businessId/cue-knowledge/mine/run', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 자동 제안(pending)만 만든다 — 반영은 사람이 PUT 으로 수락할 때(감사됨)
  try {
    const role = await actions.staffRoleOf(Number(req.params.businessId), req.user.id, req.user.platform_role);
    if (role !== 'owner' && role !== 'admin') return errorResponse(res, 'admin_required', 403);
    const { mineAll } = require('../services/cueKnowledge');
    const result = await mineAll(Number(req.params.businessId));
    return successResponse(res, result);
  } catch (err) { next(err); }
});

module.exports = router;
