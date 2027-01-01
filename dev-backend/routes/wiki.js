// Q위키 (Q Wiki) — 공개+로그인 read API
// ─────────────────────────────────────────────────────────
// 플랫폼 공통 도움말 콘텐츠. 격리 축은 visibility(public/authenticated) 만.
//   게스트(req.user=null) → is_published=1 AND visibility='public' 강제
//   로그인              → is_published=1 (public + authenticated)
// 설계: docs/Q_WIKI_DESIGN.md §3, §8
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const HelpCategory = require('../models/HelpCategory');
const HelpArticle = require('../models/HelpArticle');
const { searchArticleIds } = require('../services/wikiSearch');
// 앱(?app=1)에서는 요금·체험·구독 글을 뺀다 — App Store 3.1.3(f), 판정 한 곳(services/wikiAppFilter)
const { isAppRequest, hiddenInApp } = require('../services/wikiAppFilter');

// 요청 언어 — ?lang= 우선, Accept-Language fallback, 기본 ko
function reqLang(req) {
  const q = String(req.query.lang || '').toLowerCase();
  if (q === 'ko' || q === 'en') return q;
  const al = String(req.headers['accept-language'] || '').toLowerCase();
  return al.startsWith('en') ? 'en' : 'ko';
}
function pick(article, base, lang) {
  // 요청 언어 우선, 없으면 반대 언어 fallback (빈 화면 금지 — V9)
  const other = lang === 'ko' ? 'en' : 'ko';
  return article[`${base}_${lang}`] || article[`${base}_${other}`] || null;
}

function serializeCategory(c, lang) {
  return {
    id: c.id,
    slug: c.slug,
    title: pick(c, 'title', lang),
    summary: pick(c, 'summary', lang),
    title_ko: c.title_ko, title_en: c.title_en,
    summary_ko: c.summary_ko, summary_en: c.summary_en,
    icon: c.icon,
    sort_order: c.sort_order,
    article_count: c.get ? (c.getDataValue('article_count') ?? undefined) : undefined,
  };
}

function serializeArticle(a, lang, { withBody = false } = {}) {
  const out = {
    id: a.id,
    slug: a.slug,
    category_id: a.category_id,
    title: pick(a, 'title', lang),
    summary: pick(a, 'summary', lang),
    title_ko: a.title_ko, title_en: a.title_en,
    summary_ko: a.summary_ko, summary_en: a.summary_en,
    visibility: a.visibility,
    linked_route: a.linked_route,
    est_minutes: a.est_minutes,
    sort_order: a.sort_order,
    is_published: a.is_published,
    view_count: a.view_count,
    updated_at: a.updated_at,
  };
  if (a.category) {
    out.category = { id: a.category.id, slug: a.category.slug, title: pick(a.category, 'title', lang) };
  }
  if (withBody) {
    out.body = pick(a, 'body', lang);
    out.body_ko = a.body_ko;
    out.body_en = a.body_en;
  }
  return out;
}

// visibility WHERE — 게스트는 public 만
function visibilityWhere(req) {
  const w = { is_published: true };
  if (!req.user) w.visibility = 'public';
  return w;
}

// #194 — 'updates'(제품 공지) 카테고리 id 캐시. 위키 read 표면(목록·검색)에서 공지를 걸러낸다.
//   콘텐츠 원천은 help_articles 이지만 updates 는 도움말이 아니므로 위키 브라우즈에 섞이면 안 됨.
//   2026-12-06 'videos'(기능 영상 자동 글 — 블로그용)도 같은 이유로 거른다(DEMO_VIDEO_DESIGN §21.8 차단 1).
const NON_HELP_SLUGS = ['updates', 'videos'];
let _updatesCatIds; let _updatesCatAt = 0;
async function nonHelpCategoryIds() {
  if (_updatesCatIds !== undefined && Date.now() - _updatesCatAt < 300000) return _updatesCatIds;
  const cs = await HelpCategory.findAll({ where: { slug: NON_HELP_SLUGS }, attributes: ['id'] });
  _updatesCatIds = cs.map((c) => c.id); _updatesCatAt = Date.now();
  return _updatesCatIds;
}

// ─── GET /categories — 발행 article 있는 카테고리만 ───
router.get('/categories', optionalAuth, async (req, res, next) => {
  try {
    const lang = reqLang(req);
    const articleWhere = visibilityWhere(req);
    // 발행(+게스트는 public) article 이 1건 이상 있는 카테고리만 노출
    // #194 — 'updates'(제품 공지/체인지로그) 카테고리는 도움말이 아니므로 위키 목록에서 제외.
    const inApp = isAppRequest(req);
    const cats = await HelpCategory.findAll({
      where: { slug: { [Op.notIn]: NON_HELP_SLUGS } },
      include: [{
        // 앱이면 거를 글 본문까지 읽어 센다(앱에서 0건이 되는 분류는 빠진다)
        model: HelpArticle, as: 'articles',
        attributes: inApp ? ['id', 'title_ko', 'title_en', 'summary_ko', 'summary_en', 'body_ko', 'body_en'] : ['id'],
        where: articleWhere, required: true,
      }],
      order: [['sort_order', 'ASC'], ['id', 'ASC']],
    });
    // 카운트 채우기 (include 가 1:N 이라 distinct 처리)
    const seen = new Map();
    for (const c of cats) {
      if (!seen.has(c.id)) seen.set(c.id, { cat: c, count: 0 });
      seen.get(c.id).count += (c.articles ? c.articles.filter((a) => !inApp || !hiddenInApp(a)).length : 0);
    }
    const data = [...seen.values()].filter(({ count }) => count > 0).map(({ cat, count }) => ({
      ...serializeCategory(cat, lang),
      article_count: count,
    }));
    return successResponse(res, data);
  } catch (err) { next(err); }
});

// ─── GET /articles — 목록·검색 (pagination 표준) ───
router.get('/articles', optionalAuth, async (req, res, next) => {
  try {
    const lang = reqLang(req);
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const where = visibilityWhere(req);

    // 카테고리 필터 (slug 또는 id)
    if (req.query.category) {
      const cv = String(req.query.category);
      let catId = /^\d+$/.test(cv) ? Number(cv) : null;
      if (catId === null) {
        const cat = await HelpCategory.findOne({ where: { slug: cv }, attributes: ['id'] });
        catId = cat ? cat.id : -1;
      }
      where.category_id = catId;
    } else {
      // 카테고리 필터가 없으면 updates(제품 공지)는 위키 목록에서 제외 (#194)
      const upIds = await nonHelpCategoryIds();
      if (upIds.length) where.category_id = { [Op.notIn]: upIds };
    }

    const q = String(req.query.q || '').trim();
    if (q) {
      // 하이브리드 검색 → id 순서 보존
      const ids = await searchArticleIds(q, { onlyPublic: !req.user, limit: 50 });
      if (!ids.length) return paginatedResponse(res, [], 0, { limit, page, offset });
      where.id = { [Op.in]: ids };
      const all = await HelpArticle.findAll({
        where,
        include: [{ model: HelpCategory, as: 'category', attributes: ['id', 'slug', 'title_ko', 'title_en'] }],
      });
      // 검색 점수 순서대로 재정렬
      const orderMap = new Map(ids.map((id, i) => [id, i]));
      all.sort((x, y) => (orderMap.get(x.id) ?? 999) - (orderMap.get(y.id) ?? 999));
      const shown = isAppRequest(req) ? all.filter((a) => !hiddenInApp(a)) : all;
      const total = shown.length;
      const pageRows = shown.slice(offset, offset + limit);
      return paginatedResponse(res, pageRows.map((a) => serializeArticle(a, lang)), total, { limit, page, offset });
    }

    // 일반 목록 — 앱이면 다 읽어 거른 뒤 자른다(거른 뒤 수가 pagination 과 맞게)
    if (isAppRequest(req)) {
      const all = (await HelpArticle.findAll({
        where,
        include: [{ model: HelpCategory, as: 'category', attributes: ['id', 'slug', 'title_ko', 'title_en'] }],
        order: [['sort_order', 'ASC'], ['id', 'ASC']],
      })).filter((a) => !hiddenInApp(a));
      return paginatedResponse(res, all.slice(offset, offset + limit).map((a) => serializeArticle(a, lang)), all.length, { limit, page, offset });
    }
    const { rows, count } = await HelpArticle.findAndCountAll({
      where,
      include: [{ model: HelpCategory, as: 'category', attributes: ['id', 'slug', 'title_ko', 'title_en'] }],
      order: [['sort_order', 'ASC'], ['id', 'ASC']],
      limit, offset, distinct: true,
    });
    return paginatedResponse(res, rows.map((a) => serializeArticle(a, lang)), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// ─── GET /context — 현재 화면 linked_route 매칭 article (드로어 "이 화면에서") ───
// 구체 라우트가 /articles/:slug 보다 먼저 정의되어야 함 (Express 매칭 순서)
router.get('/context', authenticateToken, async (req, res, next) => {
  try {
    const lang = reqLang(req);
    const path = String(req.query.path || '').trim();
    if (!path) return successResponse(res, []);
    // path 정규화 — 쿼리스트링 제거, 가장 구체적 prefix 매칭
    const cleanPath = path.split('?')[0].replace(/\/+$/, '') || '/';
    const arts = await HelpArticle.findAll({
      where: { is_published: true, linked_route: { [Op.ne]: null } },
      include: [{ model: HelpCategory, as: 'category', attributes: ['id', 'slug', 'title_ko', 'title_en'] }],
      order: [['sort_order', 'ASC']],
    });
    const inApp = isAppRequest(req);
    const matched = arts
      .filter((a) => !inApp || !hiddenInApp(a))
      .filter((a) => {
        const lr = String(a.linked_route || '').replace(/\/+$/, '');
        if (!lr) return false;
        return cleanPath === lr || cleanPath.startsWith(lr + '/');
      })
      // 가장 긴(구체적) linked_route 우선
      .sort((x, y) => (y.linked_route || '').length - (x.linked_route || '').length)
      .slice(0, 5);
    return successResponse(res, matched.map((a) => serializeArticle(a, lang)));
  } catch (err) { next(err); }
});

// ─── GET /articles/:slug — 상세 + view_count++ ───
router.get('/articles/:slug', optionalAuth, async (req, res, next) => {
  try {
    const lang = reqLang(req);
    const article = await HelpArticle.findOne({
      where: { slug: req.params.slug },
      include: [{ model: HelpCategory, as: 'category', attributes: ['id', 'slug', 'title_ko', 'title_en'] }],
    });
    // 앱에서는 요금·체험 글을 «없음» 으로 답한다(웹 주소로 열면 그대로 보인다)
    if (!article || !article.is_published || (isAppRequest(req) && hiddenInApp(article))) {
      return errorResponse(res, 'article_not_found', 404, 'not_found');
    }
    // 게스트는 public 만 (격리 — V2)
    if (!req.user && article.visibility !== 'public') {
      return errorResponse(res, 'login_required', 401, 'auth_required');
    }
    // view_count++ (조회 통계, 비차단)
    HelpArticle.increment('view_count', { by: 1, where: { id: article.id } }).catch(() => {});

    // 같은 카테고리 관련 article (최대 5)
    const relatedWhere = { category_id: article.category_id, id: { [Op.ne]: article.id }, ...visibilityWhere(req) };
    const related = await HelpArticle.findAll({
      where: relatedWhere, order: [['sort_order', 'ASC']], limit: 5,
    });

    const data = serializeArticle(article, lang, { withBody: true });
    data.related = related.filter((a) => !isAppRequest(req) || !hiddenInApp(a)).map((a) => serializeArticle(a, lang));

    // 캐시 — article 은 거의 불변 (§8). ETag = updated_at 해시.
    res.set('Cache-Control', 'public, max-age=300');
    return successResponse(res, data);
  } catch (err) { next(err); }
});

// ─── GET /image/:fileId — 위키 스크린샷 이미지 서빙 (공개) ───
// IDOR 방지: 발행된 help_article body 의 image 블록에 file_id 가 실제 참조될 때만 서빙.
const fs = require('fs');
const path = require('path');
const File = require('../models/File');
router.get('/image/:fileId', async (req, res, next) => {
  try {
    const fid = Number(req.params.fileId);
    if (!Number.isInteger(fid) || fid <= 0) return res.status(400).end();
    // ★ 정확 매치(0-C C-5) — 예전 `LIKE '%"file_id":12%'` 는 `"file_id":123` 에도 참이라 무인증으로 file 12 를 내줬다.
    //   body 는 블록 배열(JSON) — 후보 객체가 원소 하나에 **포함**되면 참(caption 등 다른 키가 더 있어도 매치).
    //   fid 는 위에서 양의 정수로 검증했다(리터럴에 넣어도 안전).
    const { sequelize } = require('../config/database');
    const referenced = await HelpArticle.findOne({
      where: {
        is_published: true,
        [Op.or]: [
          sequelize.literal(`JSON_CONTAINS(body_ko, JSON_OBJECT('type','image','file_id', ${fid}))`),
          sequelize.literal(`JSON_CONTAINS(body_en, JSON_OBJECT('type','image','file_id', ${fid}))`),
        ],
      },
      attributes: ['id'],
    });
    if (!referenced) return res.status(404).end();
    const file = await File.findOne({ where: { id: fid, deleted_at: null } });
    if (!file || !file.file_path || !fs.existsSync(file.file_path)) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=86400');
    await require('../services/imageInline').applyInlineHeaders(res, file, { abs: path.resolve(file.file_path) });
    return res.sendFile(path.resolve(file.file_path));
  } catch (err) { next(err); }
});

module.exports = router;
