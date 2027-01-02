// routes/mail_blocks.js — 메일 서버 «막힘» 안내 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   GET    /api/businesses/:businessId/email-accounts/blocks       지금 막힌 메일함 + 내가 등록하다 막힌 주소 + 허용해 달라고 알릴 우리 서버 주소
//   DELETE /api/businesses/:businessId/email-accounts/blocks/:id   내가 등록하다 막힌 주소를 목록에서 지우기(계정 줄은 못 지운다 — 풀려야 사라진다)
//   ★ email_accounts.js 보다 앞에 마운트한다(DELETE /:id 가 먼저 받지 않게 — 세그먼트 수가 달라 겹치진 않지만 notify·viewers 와 같은 자리).
const express = require('express');
const router = express.Router();
const { MailServerBlock } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const mailBlocks = require('../services/mailBlocks');

const isAdmin = async (req) => ['owner', 'admin'].includes(req.businessRole)
  || require('../services/platformRole').bypass(req.user.platform_role, req.user.id, req.params.businessId);

router.get('/:businessId/email-accounts/blocks', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const rows = await mailBlocks.listFor(Number(req.params.businessId), req.user.id, { admin: await isAdmin(req) });
    return successResponse(res, { ips: require('../services/mailEgress').egressIps(), rows });
  } catch (err) { return next(err); }
});

// audit-exempt: 본인이 등록하다 막힌 기록(본인 줄) 숨기기 — 계정·메일은 바뀌지 않는다
router.delete('/:businessId/email-accounts/blocks/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) return errorResponse(res, 'not_found', 404);
    const n = await MailServerBlock.destroy({ where: { id: req.params.id, business_id: req.params.businessId, user_id: req.user.id, email_account_id: null } });
    return n ? successResponse(res, null) : errorResponse(res, 'not_found', 404);
  } catch (err) { return next(err); }
});

module.exports = router;
