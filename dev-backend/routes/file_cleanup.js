// routes/file_cleanup.js — 오래된 파일 한 번에 정리 (2026-12-15 · 설계 docs/LIMIT_HELP_DESIGN.md §2·§5)
//   GET  /api/files/:businessId/cleanup-preview?before=YYYY-MM-DD[&keep_chat=1]   미리보기(숫자·큰 순 20개·연결/증빙 제외 수·채팅 영향)
//   POST /api/files/:businessId/cleanup  {before, expected_count, keep_chat}        한 묶음(500개) 휴지통으로 → {moved, remaining, freed_bytes}
// 대표만(플랫폼 관리자 대리 권한 없음 — Fable 7). 판정·후보는 services/fileCleanup 한 곳.
// ★ files.js 의 `/:businessId/:id` 계열보다 **먼저** 마운트한다(server.js — file_trash·file_usage 와 같은 자리).
const express = require('express');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const fileCleanup = require('../services/fileCleanup');

const router = express.Router();

async function ownerScope(req, res) {
  // 플랫폼 역할을 넘기지 않는다 — 대표로서 읽을 수 있는 파일만 후보(남의 «나만 보기» 제외).
  // 판정은 scope.isOwner(멤버 역할 owner ∨ businesses.owner_id) — req.businessRole 은 플랫폼 관리자에게도 'owner' 라 쓰지 않는다(Fable 완료 검증 1).
  const scope = await getUserScope(req.user.id, Number(req.params.businessId));
  if (!scope || !scope.isOwner) { errorResponse(res, 'owner_only', 403); return null; }
  return scope;
}

function sendErr(res, e, next) {
  if (e instanceof fileCleanup.CleanupError) {
    return res.status(e.status).json({ success: false, code: e.code, message: e.code, ...e.extra });
  }
  return next(e);
}

router.get('/:businessId/cleanup-preview', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const scope = await ownerScope(req, res);
    if (!scope) return undefined;
    const data = await fileCleanup.preview(scope, String(req.query.before || ''), { keepChat: req.query.keep_chat === '1' });
    return successResponse(res, data);
  } catch (e) { return sendErr(res, e, next); }
});

router.post('/:businessId/cleanup', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사(file.cleanup_by_age)는 services/fileCleanup.runBatch 가 묶음마다 남긴다(실제 옮긴 id·반환량을 아는 곳)
  try {
    const scope = await ownerScope(req, res);
    if (!scope) return undefined;
    const b = req.body || {};
    const data = await fileCleanup.runBatch(req, scope, String(b.before || ''), {
      expectedCount: Number(b.expected_count), keepChat: !!b.keep_chat,
    });
    return successResponse(res, data);
  } catch (e) { return sendErr(res, e, next); }
});

module.exports = router;
