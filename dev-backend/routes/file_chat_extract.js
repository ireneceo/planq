// routes/file_chat_extract.js — 대화 내보내기 파일(카카오톡·WhatsApp)에서 업무 후보 찾기 (2026-12-17)
//   GET  /api/files/:businessId/:id/chat-export    파일을 읽어 대화인지·기간·참여자만 알려 준다(LLM 없음)
//   POST /api/files/:businessId/:id/chat-extract   body {me_name?, since?, until?} → 후보 만들기
//   설계 docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 차단 6 — 문턱:
//     직원(고객·게스트 아님) · 그 파일을 읽을 수 있음(canAccessFileByLevel) · 업무 쓰기(requireMenu qtask write) ·
//     plan.can('use_cue') · 사람당 분·일 한도 · 사용량 한도 · 보안등급 «일반» 만(내부·기밀 대화는 AI 로 보내지 않는다) ·
//     워크스페이스는 파일의 것(:businessId 와 다르면 404). 결과 신호는 뽑은 사람 user: 방에만(candidateSignal).
//   ★ files.js 의 /:businessId/:id 계열보다 앞에 마운트(라우트 순서 함정).
const express = require('express');
const { File } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { getUserScope, canAccessFileByLevel, isMemberOrAbove } = require('../middleware/access_scope');
const { requireMenu } = require('../middleware/menu_permission');
const { perUserDaily } = require('../middleware/costGuard');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const chatFile = require('../services/chatFileExtract');

const router = express.Router();

async function loadFileFor(req) {
  const businessId = Number(req.params.businessId);
  const file = await File.findOne({ where: { id: Number(req.params.id) || 0, business_id: businessId, deleted_at: null } });
  if (!file) return { err: [404, 'not_found'] };
  const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
  if (!scope || !isMemberOrAbove(scope)) return { err: [404, 'not_found'] };   // 고객·게스트·비소속
  if (!(await canAccessFileByLevel(req.user.id, file, scope))) return { err: [404, 'not_found'] };   // 존재 은닉
  if (!chatFile.isChatFileCandidateType(file)) return { err: [400, 'unsupported_file'] };
  if ((file.security_level || 'general') !== 'general') return { err: [403, 'security_level_blocked'] };
  return { file, businessId };
}

function parseDate(v, endOfDay) {
  if (!v) return null;
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(`${s}T${endOfDay ? '23:59:59' : '00:00:00'}`);
  return isNaN(d.getTime()) ? undefined : d;
}

router.get('/:businessId/:id/chat-export', authenticateToken, checkBusinessAccess, requireMenu('qtask', 'write'), async (req, res, next) => {
  try {
    const r = await loadFileFor(req);
    if (r.err) return errorResponse(res, r.err[1], r.err[0]);
    const pv = await chatFile.previewChatFile(r.file);
    if (!pv.ok) return successResponse(res, { ok: false, reason: pv.reason });
    successResponse(res, { ok: true, ...pv.summary, max_messages: chatFile.BATCH * chatFile.MAX_BATCHES });
  } catch (e) { next(e); }
});

router.post('/:businessId/:id/chat-extract', authenticateToken, checkBusinessAccess, requireMenu('qtask', 'write'),
  ...perUserDaily('chat-file-extract', { perMin: 3, perDay: 30 }),
  async (req, res, next) => {
    try {
      const r = await loadFileFor(req);
      if (r.err) return errorResponse(res, r.err[1], r.err[0]);
      const since = parseDate(req.body?.since, false);
      const until = parseDate(req.body?.until, true);
      if (since === undefined || until === undefined) return errorResponse(res, 'invalid_date', 400);
      if (since && until && since > until) return errorResponse(res, 'invalid_range', 400);
      const planEngine = require('../services/plan');
      const planCan = await planEngine.can(r.businessId, 'use_cue', { actions: 1, actionType: 'task_extract' });
      if (!planCan.ok) return res.status(422).json(planEngine.buildQuotaError(planCan, r.businessId));
      const meName = req.body?.me_name ? String(req.body.me_name).slice(0, 100) : null;
      const out = await chatFile.extractChatFileCandidates({ file: r.file, userId: req.user.id, businessId: r.businessId, meName, since, until });
      if (out.reason === 'in_progress') return errorResponse(res, 'in_progress', 409);
      require('../services/auditService').createAuditLog({
        action: 'file.chat_extract', targetType: 'file', targetId: r.file.id, businessId: r.businessId, userId: req.user.id,
        newValue: { created: out.candidates.length, scanned: out.scanned || 0, new_lines: out.new_lines || 0, reason: out.reason || null },
      });
      successResponse(res, out);
    } catch (e) { next(e); }
  });

module.exports = router;
