// 단체 서명 — «안 한 사람에게 다시 알리기» 한 번에 (2026-12-11 docs/SIGN_GROUP_DESIGN.md §3-4)
//   POST /api/posts/:id/signatures/remind-all
//   · 권한: 취소·재알림과 같은 술어(signatureList.canManageRows) — 회차 행 전부를 넘긴다(회차 닫기와 같은 모양)
//   · 대상: 지금 회차의 받는 쪽(them) ∧ sent/viewed ∧ 24시간 안에 알리지 않은 행. 보내는 쪽(us) 미서명은 앱 알림
//   · 메일 하루 한도(signatureMailQuota) 를 넘으면 한 통도 보내지 않는다(429)
//   · 행마다 개별 재알림과 같은 메일·감사(signature.reminder). 서명 링크(토큰)는 감사·응답에 싣지 않는다.
const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { createAuditLog } = require('../middleware/audit');
const { appUrl } = require('../utils/appUrl');

const router = express.Router();
const COOLDOWN_MS = 24 * 3600 * 1000;
const limiter = perUserLimiter('sign-remind-all', { windowMs: 60 * 1000, max: 2 });

router.post('/posts/:id/signatures/remind-all', authenticateToken, limiter, async (req, res, next) => {
  try {
    const { Post, SignatureRequest } = require('../models');
    const { assertMember, notifyUsSigners } = require('../services/signatureCore');
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) return errorResponse(res, 'forbidden', 403);
    const rows = await SignatureRequest.findAll({ where: require('../services/signedDocument').signRoundWhere('post', post.id), order: [['id', 'ASC']] });
    if (!rows.length) return errorResponse(res, 'no_signatures', 400);
    if (!(await require('../services/signatureList').canManageRows(req.user, post, rows))) return errorResponse(res, 'forbidden', 403);

    const now = Date.now();
    const pendingThem = rows.filter((r) => r.party !== 'us' && (r.status === 'sent' || r.status === 'viewed') && new Date(r.expires_at).getTime() > now);
    const due = pendingThem.filter((r) => !r.last_reminder_at || now - new Date(r.last_reminder_at).getTime() >= COOLDOWN_MS);
    const usPending = rows.filter((r) => r.party === 'us' && r.status === 'pending');
    if (due.length) {
      const q = await require('../services/signatureMailQuota').check(post.business_id, req.user.id, due.length);
      if (!q.ok) return res.status(429).json({ success: false, message: 'signature_mail_daily_limit', remaining: q.remaining, max: q.max });
    }

    const { sendSignatureRequestEmail } = require('../services/emailService');
    const { mailSummary, signatureMailFailureAudit } = require('../services/signatureMailResult');
    const mail = mailSummary();
    const sender = await require('../services/displayName').getMemberDisplayNameByUser(post.business_id, req.user.id);
    const wsSender = await require('../services/workspaceSender').loadWorkspaceSender(post.business_id);
    for (const sr of due) {
      const signUrl = `${appUrl()}/sign/${sr.token}`;
      const mailRes = await sendSignatureRequestEmail({
        to: sr.signer_email, docTitle: post.title || '문서', senderName: sender?.name || '', ...wsSender,
        signerName: sr.signer_name, message: sr.note, signUrl, expiresAt: sr.expires_at,
        businessId: sr.business_id, relatedEntityId: sr.id, initiatedBy: req.user.id,
      }).catch((e) => ({ status: 'failed', error: e.message }));
      signatureMailFailureAudit(req, sr, mailRes, 'reminder');
      if (mail.add(sr.signer_email, mailRes) === 'failed') continue;   // 못 나간 것은 «알림» 으로 세지 않는다(24시간 쉬지 않고 바로 다시 보낼 수 있게)
      await sr.update({ reminder_count: sr.reminder_count + 1, last_reminder_at: new Date() });
      createAuditLog({ userId: req.user.id, businessId: sr.business_id, action: 'signature.reminder', targetType: 'SignatureRequest', targetId: sr.id,
        newValue: { signer_email: sr.signer_email, entity_type: sr.entity_type, entity_id: sr.entity_id, reminder_count: sr.reminder_count, bulk: true } });
      if (!process.env.SMTP_HOST) console.log(`[DEV-SIGN-REMIND] ${sr.signer_email} ${signUrl}`);
    }
    if (usPending.length) {
      const business = await require('../models').Business.findByPk(post.business_id, { attributes: ['name', 'brand_name'] });
      notifyUsSigners(usPending, { post, docTitle: post.title, senderName: sender?.name || '', business, actorUserId: req.user.id });
    }
    const io = req.app.get('io');
    if (io && due.length) io.to(`business:${post.business_id}`).emit('inbox:refresh', { reason: 'signature_reminded', entity_type: 'post', entity_id: post.id });
    return successResponse(res, { sent: mail.value().sent, mail: mail.value(), skipped_recent: pendingThem.length - due.length, in_app: usPending.length });
  } catch (err) { next(err); }
});

module.exports = router;
