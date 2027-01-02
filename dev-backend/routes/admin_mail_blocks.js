// routes/admin_mail_blocks.js — 플랫폼 관리자 «막힌 메일 서버» 목록 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   GET /api/admin/mail-blocks?state=open|resolved&limit=&page=   읽기만. 메일 내용·비밀번호는 없다.
const express = require('express');
const { Op } = require('sequelize');
const { Business, MailServerBlock, EmailAccount } = require('../models');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticateToken, requireRole('platform_admin'));

router.get('/', async (req, res, next) => {
  try {
    const resolved = req.query.state === 'resolved';
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const { count, rows } = await MailServerBlock.findAndCountAll({
      // 모든 회사를 보는 플랫폼 관리자 문(위 requireRole) — business_id 로 좁히지 않는 것이 맞다
      where: { resolved_at: resolved ? { [Op.ne]: null } : null },
      order: resolved ? [['resolved_at', 'DESC'], ['id', 'DESC']] : [['last_tried_at', 'DESC'], ['id', 'DESC']],
      limit, offset: (page - 1) * limit,
    });
    const biz = new Map((await Business.findAll({ where: { id: rows.map((r) => r.business_id) }, attributes: ['id', 'name', 'brand_name'], raw: true })).map((b) => [b.id, b.brand_name || b.name]));
    const on = new Map((await EmailAccount.findAll({ where: { id: rows.map((r) => r.email_account_id).filter(Boolean) }, attributes: ['id', 'is_active'], raw: true })).map((a) => [a.id, !!a.is_active]));
    return res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id, business_id: r.business_id, business_name: biz.get(r.business_id) || null, email: r.email, scope: r.scope,
        stage: !r.email_account_id ? 'registering' : on.get(r.email_account_id) ? 'connected' : 'off',   // 등록하다 막힘 · 쓰던 계정 · 꺼 둔 계정
        imap_host: r.imap_host, imap_port: r.imap_port, smtp_host: r.smtp_host, smtp_port: r.smtp_port,
        imap_blocked: !!r.imap_blocked, smtp_blocked: !!r.smtp_blocked,
        first_detected_at: r.first_detected_at, last_tried_at: r.last_tried_at, notified_at: r.notified_at, resolved_at: r.resolved_at,
      })),
      pagination: { page, limit, total: count, has_more: page * limit < count },
    });
  } catch (err) { return next(err); }
});

module.exports = router;
