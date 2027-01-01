// 플랫폼 관리자 «감정일기» 켜고 끄기 (docs/MIND_WEATHER_DESIGN.md 1절)
//   ★ 사용자 수·기록 수를 싣지 않는다 — 누가 쓰는지 짐작할 자리를 만들지 않는다.
//   ★ 감사 기록은 워크스페이스 원장이 아니라 플랫폼 기록(business_id NULL)으로 — 꺼진 회사의 활동 기록에 이 기능 이름이 보이면 안 된다.
//   GET  /            기본값 · 기본값을 따르는 워크스페이스 수(바꾸기 전에 보이는 수) · 따로 정한 곳
//   GET  /workspaces?q=   이름으로 찾기
//   PUT  /default {enabled}            PUT /workspaces/:id {state: 'on'|'off'|'follow'}
const express = require('express');
const { Op } = require('sequelize');
const { Business, MindWeatherWorkspace, PlatformSetting } = require('../models');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse, parsePagination } = require('../middleware/errorHandler');
const { writeAudit } = require('../services/auditService');
const { sequelize } = require('../config/database');

const router = express.Router();
router.use(authenticateToken, requireRole('platform_admin'));

const setting = (opts = {}) => PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['id', 'mind_weather_default'], ...opts });
const nameOf = (b) => b.brand_name || b.name;
const stateOf = (row) => (row ? (row.enabled ? 'on' : 'off') : 'follow');

async function overview() {
  const [ps, decided, alive] = await Promise.all([
    setting(), MindWeatherWorkspace.findAll({ raw: true }), Business.count({ where: { deleted_at: null } }),
  ]);
  const biz = await Business.findAll({ where: { id: decided.map((d) => d.business_id), deleted_at: null }, attributes: ['id', 'name', 'brand_name'], raw: true });
  const by = new Map(decided.map((d) => [d.business_id, d]));
  return {
    default_on: !!(ps && ps.mind_weather_default),
    following_count: alive - biz.length,
    workspaces: biz.map((b) => ({ id: b.id, name: nameOf(b), state: stateOf(by.get(b.id)) })).sort((a, b) => a.id - b.id),
  };
}

router.get('/', async (req, res, next) => {
  try { return successResponse(res, await overview()); } catch (e) { return next(e); }
});

router.get('/workspaces', async (req, res, next) => {
  try {
    const { limit, offset } = parsePagination(req, { defaultLimit: 20, maxLimit: 50 });
    const q = String(req.query.q || '').trim().slice(0, 100).replace(/[\\%_]/g, '\\$&');
    const where = { deleted_at: null, ...(q ? { [Op.or]: [{ name: { [Op.like]: `%${q}%` } }, { brand_name: { [Op.like]: `%${q}%` } }] } : {}) };
    const rows = await Business.findAll({ where, attributes: ['id', 'name', 'brand_name'], order: [['id', 'ASC']], limit, offset, raw: true });
    const decided = new Map((await MindWeatherWorkspace.findAll({ where: { business_id: rows.map((r) => r.id) }, raw: true })).map((d) => [d.business_id, d]));
    return successResponse(res, rows.map((b) => ({ id: b.id, name: nameOf(b), state: stateOf(decided.get(b.id)) })));
  } catch (e) { return next(e); }
});

router.put('/default', async (req, res, next) => {
  try {
    const enabled = req.body && req.body.enabled;
    if (typeof enabled !== 'boolean') return errorResponse(res, 'invalid_enabled', 400);
    const following = (await overview()).following_count;
    const found = await sequelize.transaction(async (t) => {
      const ps = await setting({ transaction: t, lock: t.LOCK.UPDATE });
      if (!ps) return false;
      const before = !!ps.mind_weather_default;
      if (before === enabled) return true;
      await ps.update({ mind_weather_default: enabled }, { transaction: t });
      await writeAudit({ userId: req.user.id, businessId: null, action: 'mind_weather.default', targetType: 'platform_setting', targetId: ps.id,
        oldValue: { enabled: before }, newValue: { enabled, following_count: following }, ipAddress: req.ip }, { transaction: t });
      return true;
    });
    if (!found) return errorResponse(res, 'not_found', 404);
    return successResponse(res, await overview());
  } catch (e) { return next(e); }
});

router.put('/workspaces/:id', async (req, res, next) => {
  try {
    const state = req.body && req.body.state;
    if (!['on', 'off', 'follow'].includes(state)) return errorResponse(res, 'invalid_state', 400);
    const biz = await Business.findOne({ where: { id: Number(req.params.id) || 0, deleted_at: null }, attributes: ['id', 'name', 'brand_name'] });
    if (!biz) return errorResponse(res, 'not_found', 404);
    await sequelize.transaction(async (t) => {
      const before = stateOf(await MindWeatherWorkspace.findByPk(biz.id, { transaction: t, lock: t.LOCK.UPDATE }));
      if (before === state) return;
      if (state === 'follow') await MindWeatherWorkspace.destroy({ where: { business_id: biz.id }, transaction: t });
      else await MindWeatherWorkspace.upsert({ business_id: biz.id, enabled: state === 'on', updated_by: req.user.id }, { transaction: t });
      await writeAudit({ userId: req.user.id, businessId: null, action: 'mind_weather.workspace', targetType: 'platform_workspace', targetId: biz.id,
        oldValue: { state: before }, newValue: { state }, ipAddress: req.ip }, { transaction: t });
    });
    return successResponse(res, { id: biz.id, name: nameOf(biz), state });
  } catch (e) { return next(e); }
});

module.exports = router;
