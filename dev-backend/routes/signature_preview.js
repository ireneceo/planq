// routes/signature_preview.js — 서명 요청 «미리보기» (2026-12-29)
//   POST /api/posts/:id/signature-preview  body: { signers, viewer, kind, note, expires_in_days }
//   읽기 전용(본문이 길고 서명자 이메일이 실려 주소가 아니라 body 로 받는다). 그림은 services/signaturePreview 한 곳.
//   권한은 요청 생성(POST /posts/:id/signatures)·공개 범위(GET signature-scope)와 같은 문 — 보낼 수 있는 사람만 미리 본다.
const express = require('express');
const router = express.Router();
const { Post } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { assertMember, canEditPostFn } = require('../services/signatureCore');
const { bypass } = require('../services/platformRole');
const { MAX_SIGNERS } = require('../services/signatureRound');

router.post('/posts/:id/signature-preview', authenticateToken, async (req, res, next) => { // audit-exempt: 읽기 전용 — 아무것도 저장·발송하지 않는다
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, await bypass(req.user.platform_role, req.user.id, post.business_id)))
      || !(await canEditPostFn()(req.user.id, post, req.user.platform_role))) return errorResponse(res, 'forbidden', 403);
    const b = req.body || {};
    const signers = (Array.isArray(b.signers) ? b.signers : []).filter((s) => s && typeof s === 'object').slice(0, MAX_SIGNERS);
    return successResponse(res, await require('../services/signaturePreview').buildSignaturePreview({
      post, req, signers,
      viewer: Number.isInteger(b.viewer) ? b.viewer : 0,
      kind: b.kind === 'confirm' ? 'confirm' : 'sign',
      note: b.note ? String(b.note).slice(0, 1000) : null,
      expiresInDays: Math.min(Math.max(Number(b.expires_in_days) || 14, 1), 90),
    }));
  } catch (err) { next(err); }
});

module.exports = router;
