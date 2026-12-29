// 플랫폼 관리자 — 광고 성과측정 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §5)
//
//   GET    /api/admin/ad-measurement/performance?from&to&attr=last|first   «광고 성과» 표 숫자(services/adPerformanceStats 한 곳)
//   GET    /api/admin/ad-measurement/campaigns                             캠페인 대장
//   POST   /api/admin/ad-measurement/campaigns                             대장 한 줄 추가
//   PUT    /api/admin/ad-measurement/campaigns/:id                         문구·랜딩·기간 고치기(키 네 칸은 고치지 않는다 — 지우고 새로)
//   DELETE /api/admin/ad-measurement/campaigns/:id
//   GET    /api/admin/ad-measurement/spend?from&to                         광고비
//   PUT    /api/admin/ad-measurement/spend                                 날짜×매체×캠페인×광고그룹 한 줄 넣기/고치기(같은 키면 덮음)
//   DELETE /api/admin/ad-measurement/spend/:id
//   POST   /api/admin/ad-measurement/keyword-import {source, text, apply}   구글 키워드 보고서 — apply 없으면 미리보기(쓰기 0)
//   GET    /api/admin/ad-measurement/settings · PUT                        판정 결정값(유지 개월·공헌이익률·목표 배수·내부 이메일 도메인)
//   GET    /api/admin/ad-measurement/pixel · PUT {pixel_id}               OpenAI(ChatGPT 광고) 측정 픽셀 ID · 상태(공지 시작·시행일 — 읽기만)
//
// ★ 플랫폼 관리자만. 응답에 사람(이메일·이름·id)을 싣지 않는다 — 숫자와 캠페인 이름만.
// ★ 키 값은 services/adChannel 과 같은 모양(소문자·[a-z0-9_-], 매체는 점 허용) — 비콘·귀속이 같은 글자로 맞춰야 묶인다.
const express = require('express');
const router = express.Router();
const { AdCampaign, AdSpend, PlatformSetting } = require('../models');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { adPerformance, settingsOf } = require('../services/adPerformanceStats');
const { invalidateRegistry } = require('../services/adTouch');

router.use('/ad-measurement', authenticateToken, requireRole('platform_admin'));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE_RE = /^[a-z0-9._-]{1,60}$/;
const KEY_RE = /^[a-z0-9_-]{1,60}$/;
const PATH_RE = /^\/[a-z0-9/_-]{0,190}$/;
const kstDate = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(t);
// 없는 날짜(2026-02-31)는 JS 가 넘겨 버린다 — 되돌려 같은지 본다(Fable 비차단 1)
const validDate = (s) => typeof s === 'string' && DATE_RE.test(s) && (() => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; })();
const lc = (v) => String(v == null ? '' : v).trim().toLowerCase();

function readKey(b, { creative = true } = {}) {
  const source = lc(b.source); const campaign = lc(b.campaign);
  const adgroup = lc(b.adgroup); const cr = lc(b.creative);
  if (!SOURCE_RE.test(source)) return { error: 'source_invalid' };
  if (!KEY_RE.test(campaign)) return { error: 'campaign_invalid' };
  if (adgroup && !KEY_RE.test(adgroup)) return { error: 'adgroup_invalid' };
  if (creative && cr && !KEY_RE.test(cr)) return { error: 'creative_invalid' };
  if (adgroup.includes('__')) return { error: 'adgroup_invalid' };   // utm_content = 광고그룹__소재 — 그룹 이름에 '__' 가 있으면 못 나눈다
  return { source, campaign, adgroup, ...(creative ? { creative: cr } : {}) };
}

// ── 광고 성과 ──
router.get('/ad-measurement/performance', async (req, res, next) => {
  try {
    const today = kstDate();
    const to = validDate(req.query.to) ? req.query.to : today;
    const from = validDate(req.query.from) ? req.query.from : kstDate(new Date(Date.now() - 29 * 86400000));
    if (from > to) return errorResponse(res, 'range_invalid', 400);
    if ((new Date(to) - new Date(from)) / 86400000 > 400) return errorResponse(res, 'range_too_long', 400);
    const attr = req.query.attr === 'first' ? 'first' : 'last';
    return successResponse(res, await adPerformance({ from, to, attr }));
  } catch (err) { next(err); }
});

// ── 캠페인 대장 ── (플랫폼 표 — business_id 없음, 플랫폼 관리자 전용)
router.get('/ad-measurement/campaigns', async (req, res, next) => {
  try {
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows, count } = await AdCampaign.findAndCountAll({
      attributes: ['id', 'source', 'campaign', 'adgroup', 'creative', 'copy_summary', 'landing_path', 'starts_on', 'ends_on', 'created_at'],
      order: [['source', 'ASC'], ['campaign', 'ASC'], ['adgroup', 'ASC'], ['creative', 'ASC']], limit, offset,
    });
    return paginatedResponse(res, rows, count, { limit, page, offset });
  } catch (err) { next(err); }
});

function readCampaignBody(b) {
  const copy = b.copy_summary == null ? null : String(b.copy_summary).trim().slice(0, 300) || null;
  const lp = b.landing_path == null || b.landing_path === '' ? null : lc(b.landing_path);
  if (lp && !PATH_RE.test(lp)) return { error: 'landing_path_invalid' };
  const s = b.starts_on || null; const e = b.ends_on || null;
  if ((s && !validDate(s)) || (e && !validDate(e)) || (s && e && s > e)) return { error: 'dates_invalid' };
  return { copy_summary: copy, landing_path: lp, starts_on: s, ends_on: e };
}

router.post('/ad-measurement/campaigns', async (req, res, next) => {
  try {
    const b = req.body || {};
    const key = readKey(b);
    if (key.error) return errorResponse(res, key.error, 400);
    const rest = readCampaignBody(b);
    if (rest.error) return errorResponse(res, rest.error, 400);
    const exists = await AdCampaign.findOne({ where: key, attributes: ['id'] });
    if (exists) return errorResponse(res, 'campaign_exists', 409);
    const row = await AdCampaign.create({ ...key, ...rest, created_by: req.user.id });
    invalidateRegistry();
    logAudit(req, { action: 'admin.ad_campaign_create', targetType: 'ad_campaign', targetId: row.id, businessId: null, newValue: { ...key, ...rest } });
    return successResponse(res, row, 'created', 201);
  } catch (err) { next(err); }
});

router.put('/ad-measurement/campaigns/:id', async (req, res, next) => {
  try {
    const row = await AdCampaign.findByPk(Number(req.params.id));
    if (!row) return errorResponse(res, 'not_found', 404);
    const rest = readCampaignBody(req.body || {});
    if (rest.error) return errorResponse(res, rest.error, 400);
    const old = { copy_summary: row.copy_summary, landing_path: row.landing_path, starts_on: row.starts_on, ends_on: row.ends_on };
    await row.update(rest);
    logAudit(req, { action: 'admin.ad_campaign_update', targetType: 'ad_campaign', targetId: row.id, businessId: null, oldValue: old, newValue: rest });
    return successResponse(res, row);
  } catch (err) { next(err); }
});

router.delete('/ad-measurement/campaigns/:id', async (req, res, next) => {
  try {
    const row = await AdCampaign.findByPk(Number(req.params.id));
    if (!row) return errorResponse(res, 'not_found', 404);
    const old = row.toJSON();
    await row.destroy();
    invalidateRegistry();
    logAudit(req, { action: 'admin.ad_campaign_delete', targetType: 'ad_campaign', targetId: old.id, businessId: null, oldValue: old });
    return successResponse(res, { id: old.id });
  } catch (err) { next(err); }
});

// ── 광고비 ──
router.get('/ad-measurement/spend', async (req, res, next) => {
  try {
    const { Op } = require('sequelize');
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const where = {};
    if (validDate(req.query.from) || validDate(req.query.to)) {
      where.spend_date = {};
      if (validDate(req.query.from)) where.spend_date[Op.gte] = req.query.from;
      if (validDate(req.query.to)) where.spend_date[Op.lte] = req.query.to;
    }
    const { rows, count } = await AdSpend.findAndCountAll({
      where,
      attributes: ['id', 'spend_date', 'source', 'campaign', 'adgroup', 'amount_krw', 'impressions', 'clicks', 'platform_conversions', 'note', 'updated_at'],
      order: [['spend_date', 'DESC'], ['source', 'ASC'], ['campaign', 'ASC'], ['adgroup', 'ASC']], limit, offset,
    });
    return paginatedResponse(res, rows, count, { limit, page, offset });
  } catch (err) { next(err); }
});

const intOrNull = (v, max) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : undefined;
};

router.put('/ad-measurement/spend', async (req, res, next) => {
  try {
    const b = req.body || {};
    if (!validDate(b.spend_date) || b.spend_date > kstDate()) return errorResponse(res, 'spend_date_invalid', 400);
    const key = readKey(b, { creative: false });
    if (key.error) return errorResponse(res, key.error, 400);
    const amount = intOrNull(b.amount_krw, 1e10);
    const clicks = intOrNull(b.clicks, 1e8);
    const impressions = intOrNull(b.impressions, 1e9);
    const conv = intOrNull(b.platform_conversions, 1e7);
    if (amount === undefined || amount === null) return errorResponse(res, 'amount_invalid', 400);
    if (clicks === undefined) return errorResponse(res, 'clicks_invalid', 400);
    if (impressions === undefined) return errorResponse(res, 'impressions_invalid', 400);
    if (conv === undefined) return errorResponse(res, 'conversions_invalid', 400);
    const note = b.note == null ? null : String(b.note).trim().slice(0, 300) || null;
    const where = { spend_date: b.spend_date, ...key };
    // 보고서를 올린 날에 캠페인 전체 금액을 또 적으면 같은 돈이 두 번 더해진다(services/adKeywordImport 머리말과 짝)
    if (!key.adgroup) {
      const { AdKeywordStat } = require('../models');
      if (await AdKeywordStat.count({ where: { stat_date: b.spend_date, source: key.source, campaign: key.campaign } })) return errorResponse(res, 'spend_overlap', 409);
    }
    const prev = await AdSpend.findOne({ where });
    const val = { amount_krw: amount, impressions, clicks, platform_conversions: conv, note, updated_by: req.user.id };
    let row;
    if (prev) {
      const old = { amount_krw: prev.amount_krw, impressions: prev.impressions, clicks: prev.clicks, platform_conversions: prev.platform_conversions, note: prev.note };
      row = await prev.update(val);
      logAudit(req, { action: 'admin.ad_spend_update', targetType: 'ad_spend', targetId: row.id, businessId: null, oldValue: { ...where, ...old }, newValue: { ...where, ...val } });
    } else {
      row = await AdSpend.create({ ...where, ...val });
      logAudit(req, { action: 'admin.ad_spend_create', targetType: 'ad_spend', targetId: row.id, businessId: null, newValue: { ...where, ...val } });
    }
    return successResponse(res, row);
  } catch (err) { next(err); }
});

router.delete('/ad-measurement/spend/:id', async (req, res, next) => {
  try {
    const row = await AdSpend.findByPk(Number(req.params.id));
    if (!row) return errorResponse(res, 'not_found', 404);
    const old = row.toJSON();
    await row.destroy();
    logAudit(req, { action: 'admin.ad_spend_delete', targetType: 'ad_spend', targetId: old.id, businessId: null, oldValue: old });
    return successResponse(res, { id: old.id });
  } catch (err) { next(err); }
});

// ── 구글 키워드 보고서 올리기 ── 규칙은 services/adKeywordImport 머리말. 미리보기와 적용이 같은 함수라 «본 숫자 = 들어간 숫자».
router.post('/ad-measurement/keyword-import', async (req, res, next) => {
  const { parseReport, planImport, applyImport, assertNoWholeCampaignSpend, ImportError } = require('../services/adKeywordImport');
  try {
    const b = req.body || {};
    const source = lc(b.source);
    if (source !== 'google') return errorResponse(res, 'source_invalid', 400);
    if (typeof b.text !== 'string' || !b.text.trim()) return errorResponse(res, 'import_empty', 400);
    if (b.text.length > 1024 * 1024) return errorResponse(res, 'import_too_many', 400);
    const { AdKeyword } = require('../models');
    const kwRows = await AdKeyword.findAll({ raw: true });
    const plan = planImport(parseReport(b.text), kwRows, source, kstDate());
    await assertNoWholeCampaignSpend(plan, source);
    if (b.apply === true) {
      await applyImport(plan, source, req.user.id);
      logAudit(req, { action: 'admin.ad_keyword_import', targetType: 'ad_keyword_stats', targetId: null, businessId: null, newValue: { source, ...plan.summary } });
    }
    return successResponse(res, { applied: b.apply === true, summary: plan.summary, groups: plan.groups.map((g) => ({ ...g, cost: Math.round(g.cost) })) });
  } catch (err) {
    if (err instanceof ImportError) return res.status(400).json({ success: false, message: err.code, detail: err.detail });
    return next(err);
  }
});

// ── 판정 결정값 ──
router.get('/ad-measurement/settings', async (req, res, next) => {
  try {
    const row = await PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['id', 'ad_measurement_settings'] });
    return successResponse(res, settingsOf(row ? row.ad_measurement_settings : null));
  } catch (err) { next(err); }
});

router.put('/ad-measurement/settings', async (req, res, next) => {
  try {
    const b = req.body || {};
    const next1 = settingsOf(b);
    // 받은 칸이 모양이 아니면 조용히 기본값으로 바꾸지 않고 거절한다(돈 판정 문턱이다)
    if (b.contribution_margin != null && b.contribution_margin !== '' && next1.contribution_margin == null) return errorResponse(res, 'margin_invalid', 400);
    if (b.retention_months != null && Number(b.retention_months) !== next1.retention_months) return errorResponse(res, 'retention_invalid', 400);
    if (b.target_multiple != null && Number(b.target_multiple) !== next1.target_multiple) return errorResponse(res, 'multiple_invalid', 400);
    const row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
    if (!row) return errorResponse(res, 'not_found', 404);
    const old = settingsOf(row.ad_measurement_settings);
    await row.update({ ad_measurement_settings: next1, updated_by_user_id: req.user.id });
    logAudit(req, { action: 'admin.ad_measurement_settings', targetType: 'platform_settings', targetId: row.id, businessId: null, oldValue: old, newValue: next1 });
    return successResponse(res, next1);
  } catch (err) { next(err); }
});

// ── OpenAI 측정 픽셀 (2026-12-20 · §7 B1) — 켜짐 판정은 services/openaiPixel 한 곳.
//   ★ 공지 시작 시각은 여기서 바꾸지 않는다(앞당기면 «시행 7일 전 공지» 가 깨진다) — 배포가 한 번 적는다.
const openaiPixel = require('../services/openaiPixel');
router.get('/ad-measurement/pixel', async (req, res, next) => {
  try {
    const row = await PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['id', 'openai_pixel_id', 'openai_pixel_notice_at'] });
    return successResponse(res, openaiPixel.pixelState(row));
  } catch (err) { next(err); }
});

router.put('/ad-measurement/pixel', async (req, res, next) => {
  try {
    const raw = String((req.body || {}).pixel_id ?? '').trim();
    const id = raw ? openaiPixel.validPixelId(raw) : null;
    if (raw && !id) return errorResponse(res, 'pixel_id_invalid', 400);
    const row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
    if (!row) return errorResponse(res, 'not_found', 404);
    const old = row.openai_pixel_id || null;
    await row.update({ openai_pixel_id: id, updated_by_user_id: req.user.id });
    logAudit(req, { action: 'admin.openai_pixel', targetType: 'platform_settings', targetId: row.id, businessId: null, oldValue: { pixel_id: old }, newValue: { pixel_id: id } });
    return successResponse(res, openaiPixel.pixelState(row));
  } catch (err) { next(err); }
});

module.exports = router;
