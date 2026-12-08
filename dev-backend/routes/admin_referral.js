// 플랫폼 관리자 — 리퍼럴(추천) 목록·보류 승인·무효 (2026-12-08 · docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//   마운트는 routes/admin.js — `/api/admin` + `authenticateToken + requireRole('platform_admin')` 게이트를 물려받는다.
//
//   GET  /api/admin/referrals?status=   목록(추천한 곳·받은 곳 이름 · 상태 · 보류 사유)
//   POST /api/admin/referrals/:id/approve  held·qualifying → 추천한 곳 20% 시작(services/referral.grantReward 한 문)
//   POST /api/admin/referrals/:id/void     무효(사유)
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Referral, Business } = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { writeAudit } = require('../services/auditService');

const STATUSES = ['signed_up', 'qualifying', 'rewarded', 'held', 'void'];

router.get('/referrals', async (req, res, next) => {
  try {
    const where = {};
    if (STATUSES.includes(req.query.status)) where.status = req.query.status;
    // platform_admin 전용 전 워크스페이스 목록 — 행마다 referrer/invitee business_id 를 싣는다(admin 라우터 게이트 안)
    const rows = await Referral.findAll({ where, order: [['id', 'DESC']], limit: 300 });
    const ids = [...new Set(rows.flatMap((r) => [r.referrer_business_id, r.invitee_business_id]))];
    const bizs = ids.length ? await Business.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'name', 'brand_name', 'plan', 'deleted_at', 'referral_discount_until'] }) : [];
    const byId = new Map(bizs.map((b) => [b.id, b]));
    const view = (id) => { const b = byId.get(id); return b ? { id: b.id, name: b.brand_name || b.name, plan: b.plan, deleted: !!b.deleted_at, referral_discount_until: b.referral_discount_until } : { id, name: null }; };
    const counts = {};
    for (const s of STATUSES) counts[s] = await Referral.count({ where: { status: s } });
    return successResponse(res, {
      counts,
      rows: rows.map((r) => ({
        id: r.id, status: r.status, source: r.source,
        referrer: view(r.referrer_business_id), invitee: view(r.invitee_business_id),
        qualify_at: r.qualify_at, rewarded_at: r.rewarded_at, reward_until: r.reward_until,
        hold_reason: r.hold_reason, void_reason: r.void_reason, created_at: r.created_at,
      })),
    });
  } catch (e) { return next(e); }
});

// audit-exempt: 감사는 services/referral.grantReward 안에서 같은 트랜잭션으로(referral.rewarded)
router.post('/referrals/:id/approve', async (req, res, next) => {
  try {
    const g = await require('../services/referral').grantReward(Number(req.params.id), { decidedBy: req.user.id });
    if (!g.granted) return errorResponse(res, g.reason || 'not_grantable', 409);
    return successResponse(res, g);
  } catch (e) { return e.statusCode ? errorResponse(res, e.message, e.statusCode) : next(e); }
});

// 지급 취소 — 부정·환불을 알게 됐을 때. 감사는 services/referral.revokeReward 안에서 같은 트랜잭션으로(referral.revoked)
// audit-exempt: 감사는 services/referral.revokeReward 안
router.post('/referrals/:id/revoke', async (req, res, next) => {
  try {
    const g = await require('../services/referral').revokeReward(Number(req.params.id), { decidedBy: req.user.id, reason: String((req.body && req.body.reason) || 'admin').slice(0, 40) });
    if (!g.revoked) return errorResponse(res, g.reason || 'not_revocable', 409);
    return successResponse(res, g);
  } catch (e) { return e.statusCode ? errorResponse(res, e.message, e.statusCode) : next(e); }
});

router.post('/referrals/:id/void', async (req, res, next) => {
  try {
    const r = await Referral.findByPk(Number(req.params.id));
    if (!r) return errorResponse(res, 'referral_not_found', 404);
    if (r.status === 'rewarded' || r.status === 'void') return errorResponse(res, `status_${r.status}`, 409);
    const reason = String((req.body && req.body.reason) || 'admin').slice(0, 40);
    const old = r.status;
    await r.update({ status: 'void', void_reason: reason, decided_by: req.user.id });
    await writeAudit({ userId: req.user.id, businessId: r.referrer_business_id, action: 'referral.voided', targetType: 'referral', targetId: r.id, oldValue: { status: old }, newValue: { status: 'void', reason } });
    return successResponse(res, { id: r.id, status: 'void' });
  } catch (e) { return next(e); }
});

module.exports = router;
