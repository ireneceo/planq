// 공개 영상 — 무인증 읽기 표면 하나 (docs/DEMO_VIDEO_DESIGN.md §10 · §21.8 차단 1).
//   두 조회만: ?feature=<featureCatalog key>[&variant=explainer|short]  ·  ?placement=home_hero|home_flow|about_brand
//   술어 = marketingVideo.publishedWhere 한 함수 · 모양 = publicView 화이트리스트 · 캐시 5분 · IP 분당 60.
//   쓰기 경로 없음. 관리(발행·취소)는 /api/admin/videos.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { MarketingVideo } = require('../models');
const MV = require('../services/video/marketingVideo');
const FC = require('../services/video/featureCatalog');

const router = express.Router();
const limiter = rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false });
const PLACEMENTS = ['home_hero', 'home_flow', 'about_brand'];

// audit-exempt: 무인증 읽기 전용
router.get('/', limiter, async (req, res, next) => {
  try {
    const lang = req.query.lang === 'en' ? 'en' : 'ko';
    const where = {};
    if (req.query.feature) {
      // feature=a,b (인사이트 글 관련 기능 최대 2 · 기능 페이지 여러 카드는 all=1)
      const keys = String(req.query.feature).split(',').map((k) => k.trim()).filter((k) => FC.isFeatureKey(k)).slice(0, 20);
      if (!keys.length) return res.status(400).json({ success: false, message: 'bad_feature' });
      where.feature_key = keys;
      if (req.query.variant) {
        if (!FC.isVariant(String(req.query.variant))) return res.status(400).json({ success: false, message: 'bad_variant' });
        where.variant = String(req.query.variant);
      }
    } else if (req.query.placement) {
      if (!PLACEMENTS.includes(String(req.query.placement))) return res.status(400).json({ success: false, message: 'bad_placement' });
      where.placement = String(req.query.placement);
    } else return res.status(400).json({ success: false, message: 'feature_or_placement_required' });
    const rows = await MarketingVideo.findAll({ where: MV.publishedWhere(where), order: [['sort', 'ASC'], ['published_at', 'DESC']], limit: 40 });
    res.set('Cache-Control', 'public, max-age=300');
    return res.json({ success: true, data: rows.map((r) => MV.publicView(r, lang)) });
  } catch (e) { return next(e); }
});

module.exports = router;
