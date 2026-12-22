// 상황판 콘텐츠 공급 문 — 기계 열쇠 전용 (docs/SNS_MARKETING_STRATEGY.md §3.4 · Fable 판정 F1 D1 · F3).
//   인증 = services/content/machineKeys.authenticate(Bearer 64hex · sha256 · IP · 같은 401) + 끝점마다 범위(requireScope).
//   ★ 열쇠로 못 하는 것(F3-8 ⓓ): 설정 바꾸기·준비됨·계정·발송·다시 보내기·유튜브 올리기·삭제·공개 범위·남의 게시물 — 그런 끝점이 여기 없다
//     (관리자 문 /api/admin/* 은 JWT 만 받으므로 열쇠는 401). 열쇠가 보낸 link_url·account_id·scheduled_at·status 는 읽지 않는다.
//   읽기 문은 숫자·정해진 값만(F3-7). 쓰기는 감사 content.* + key_id.
//   ★ 공개(무인증) 표면이 아니다 — 열쇠 없이는 전부 401.
const express = require('express');
const { Op } = require('sequelize');
const M = require('../models');
const { BLOG_WHERE } = require('../services/publicContent');
const keys = require('../services/content/machineKeys');
const contentSettings = require('../services/content/contentSettings');
const articles = require('../services/content/supplyArticles');
const posts = require('../services/content/supplyPosts');
const plan = require('../services/content/supplyPlan');
const metrics = require('../services/content/supplyMetrics');
const { planFeatures, onlySet } = require('../services/video/planFeatures');
const { planRemake } = require('../services/video/remake');
const { signal } = require('../services/social/socialNotify');
const FC = require('../services/video/featureCatalog');

const router = express.Router();
router.use(keys.authenticate);
const scope = keys.requireScope;

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
function fail(res, e) {
  if (e && e.status && e.code) return res.status(e.status).json({ success: false, message: e.code });
  console.error('[content-supply]', e && e.message);
  return res.status(500).json({ success: false, message: 'server_error' });
}
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

// ── 읽기 ────────────────────────────────────────────────────────────────
router.get('/settings', scope('supply:read'), async (req, res) => {
  try {
    const s = await contentSettings.get();
    return ok(res, {
      plan: s.plan, cadence: { enabled: s.cadence.enabled, started_on: s.cadence.started_on, slots: s.cadence.slots, ramp: s.cadence.ramp },
      ramp_until: contentSettings.rampUntil(s), auto_approve: s.auto_approve.enabled, article_auto_publish: s.article_auto_publish.enabled,
      weekly_cap: s.weekly_cap.per_account, run_request_at: s.run_request.at, stopped_at: s.stopped.at, server_time: new Date().toISOString(),
    });
  } catch (e) { return fail(res, e); }
});

router.get('/inventory', scope('supply:read'), async (req, res) => {
  try {
    const vids = await M.MarketingVideo.findAll({ where: { published: true }, attributes: ['id', 'video_project_id'] });
    const projects = await M.VideoProject.findAll({ where: { id: vids.map((v) => v.video_project_id) }, attributes: ['id', 'feature_key', 'variant'] });
    const pById = new Map(projects.map((p) => [p.id, p]));
    const vposts = await M.SocialPost.findAll({ where: { kind: 'video', marketing_video_id: vids.map((v) => v.id), status: ['draft', 'approved'] }, attributes: ['id', 'marketing_video_id', 'provider', 'status', 'quality', 'supply_hold', 'scheduled_at'] });
    const arts = await M.HelpArticle.findAll({ where: BLOG_WHERE, attributes: ['id', 'slug', 'blog_published_at'], order: [['blog_published_at', 'DESC']], limit: 200 });
    const mine = await M.HelpArticle.findAll({ where: { supply_key_id: req.machineKey.id }, attributes: ['id', 'slug', 'is_published', 'supply_meta', 'title_ko', 'title_en', 'summary_ko', 'summary_en', 'body_ko', 'body_en'] });
    const aposts = await M.SocialPost.findAll({ where: { kind: { [Op.ne]: 'video' }, supply_key_id: req.machineKey.id, status: ['draft', 'approved'] }, attributes: ['id', 'article_id', 'provider', 'lang', 'status', 'quality', 'supply_hold', 'scheduled_at'] });
    const postRow = (p) => ({ id: p.id, provider: p.provider, lang: p.lang || 'ko', status: p.status, quality: p.quality ? p.quality.verdict : null, hold: p.supply_hold || null, scheduled_at: p.scheduled_at });
    return ok(res, {
      videos: vids.map((v) => {
        const pr = pById.get(v.video_project_id);
        return { marketing_video_id: v.id, feature_key: pr && FC.isFeatureKey(pr.feature_key) ? pr.feature_key : null, variant: pr && FC.isVariant(pr.variant) ? pr.variant : null, posts: vposts.filter((p) => p.marketing_video_id === v.id).map(postRow) };
      }),
      insights: arts.map((a) => ({ id: a.id, slug: a.slug, published_at: a.blog_published_at })),
      my_articles: mine.map(articles.view),
      my_posts: aposts.map((p) => ({ ...postRow(p), article_id: p.article_id })),
    });
  } catch (e) { return fail(res, e); }
});

router.get('/metrics', scope('metrics:read'), async (req, res) => {
  try { return ok(res, await metrics.summary({ weeks: Math.min(12, Math.max(1, Number(req.query.weeks) || 4)) })); } catch (e) { return fail(res, e); }
});

// ── 계획·실행 기록 ────────────────────────────────────────────────────────
// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/runs', async (req, res) => {
  try {
    const kind = ['plan', 'attest', 'report'].includes(req.body && req.body.kind) ? req.body.kind : null;
    const need = { plan: 'plan:write', attest: 'quality:attest', report: 'report:write' }[kind];
    if (!kind) return res.status(400).json({ success: false, message: 'bad_kind' });
    if (!req.machineKey.scopes.includes(need)) return res.status(403).json({ success: false, message: 'scope' });
    const run = await M.ContentRun.create({ kind, key_id: req.machineKey.id, started_at: new Date() });
    await keys.audit(req, 'content.run_start', 'content_run', run.id, { kind });
    signal({ content: 'run' });
    return ok(res, { id: run.id, kind, started_at: run.started_at }, 201);
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/runs/:id/finish', async (req, res) => {
  try {
    const run = await M.ContentRun.findOne({ where: { id: Number(req.params.id) || 0, key_id: req.machineKey.id } });
    if (!run) return res.status(404).json({ success: false, message: 'not_found' });
    if (run.finished_at) return ok(res, { id: run.id, unchanged: true });
    const counts = {};
    const c = req.body && typeof req.body.counts === 'object' ? req.body.counts : {};
    for (const [k, v] of Object.entries(c).slice(0, 20)) if (/^[a-z_]{1,30}$/.test(k) && num(v) != null) counts[k] = num(v);
    await run.update({ finished_at: new Date(), ok: req.body && req.body.ok === true, counts, message: req.body && req.body.message ? String(req.body.message).replace(/[<>]/g, '').slice(0, 300) : null });
    await keys.audit(req, 'content.run_finish', 'content_run', run.id, { ok: run.ok, counts });
    signal({ content: 'run' });
    return ok(res, { id: run.id });
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/plan', scope('plan:write'), async (req, res) => {
  try {
    const { row, items } = await plan.save(req.machineKey.id, req.body || {});
    await keys.audit(req, 'content.plan', 'content_plan', row.id, { week_start: row.week_start, items: items.length });
    signal({ content: 'plan' });
    return ok(res, { id: row.id, week_start: row.week_start, items: items.length });
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/video-plan', scope('plan:write'), async (req, res) => {
  try {
    // 다시 만들기(§22-C) — 개발서버가 새로 만든 완성본의 표(rev)를 넘긴다. 공개된 영상만 · dry = 판정만(쓰기 0). 유튜브 올리기는 여전히 사람 화면에서만.
    if (req.body && req.body.remake !== undefined) {
      const dry = req.body.dry === true;
      const out = await planRemake({ items: req.body.remake, requirePublished: true, keyId: req.machineKey.id, dry });
      if (!dry && out.added) await keys.audit(req, 'content.video_remake', 'video_project', null, { added: out.added });
      return ok(res, { dry, ...out });
    }
    const only = onlySet(req.body && req.body.only);
    if (!only || !only.size) return res.status(400).json({ success: false, message: 'bad_only' });
    const out = await planFeatures({ only, keyId: req.machineKey.id, max: 4 });
    await keys.audit(req, 'content.video_plan', 'video_project', null, { added: out.added });
    return ok(res, { added: out.added, missing_scenes: out.missing_scenes });
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/reports', scope('report:write'), async (req, res) => {
  try {
    const counts = {};
    const c = req.body && typeof req.body.counts === 'object' ? req.body.counts : {};
    for (const [k, v] of Object.entries(c).slice(0, 30)) if (/^[a-z_]{1,30}$/.test(k) && num(v) != null) counts[k] = num(v);
    const now = new Date();
    const run = await M.ContentRun.create({ kind: 'report', key_id: req.machineKey.id, started_at: now, finished_at: now, ok: true, counts });
    await keys.audit(req, 'content.report', 'content_run', run.id, { counts });
    return ok(res, { id: run.id }, 201);
  } catch (e) { return fail(res, e); }
});

// ── 글 ──────────────────────────────────────────────────────────────────
// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/articles', scope('drafts:write'), async (req, res) => {
  try {
    const { article, created } = await articles.create(req.machineKey.id, req.body || {});
    if (created) await keys.audit(req, 'content.article_create', 'help_article', article.id, { slug: article.slug });
    return ok(res, articles.view(article), created ? 201 : 200);
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.patch('/articles/:id', scope('drafts:write'), async (req, res) => {
  try {
    const a = await articles.edit(req.machineKey.id, req.params.id, req.body || {});
    await keys.audit(req, 'content.article_edit', 'help_article', a.id, { content_sha256: articles.articleHash(a) });
    return ok(res, articles.view(a));
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/articles/:id/publish-intent', scope('drafts:write'), async (req, res) => {
  try {
    const r = await articles.publishIntent(req.machineKey.id, req.params.id, req.body || {});
    await keys.audit(req, 'content.article_intent', 'help_article', r.article.id, { hold: r.hold });
    return ok(res, articles.view(r.article));
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/articles/:id/posts', scope('drafts:write'), async (req, res) => {
  try {
    const b = req.body || {};
    const r = await posts.createForArticle(req.machineKey.id, req.params.id, { lang: b.lang, draft: b.draft, ref: b.ref });
    if (r.created) await keys.audit(req, 'content.posts_create', 'help_article', Number(req.params.id), { posts: r.posts.map((p) => p.id) });
    signal({ content: 'posts' });
    return ok(res, r.posts, r.created ? 201 : 200);
  } catch (e) { return fail(res, e); }
});

// ── 게시물 ──────────────────────────────────────────────────────────────
// 게시물 하나 읽기 — 품질 검사 전에 본문·지문을 본다(영상 게시물은 열쇠가 만들지 않아 다른 길로는 못 읽는다).
//   닿는 범위 = 고치기·품질 기록과 같은 문(supplyPosts.reachable — 이 열쇠 글 게시물 · 영상 게시물 · 사람이 고친 것 제외)
router.get('/posts/:id', scope('supply:read'), async (req, res) => {
  try {
    const p = await posts.reachable(req.machineKey.id, req.params.id);
    return ok(res, await posts.view(p));
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.patch('/posts/:id', scope('drafts:write'), async (req, res) => {
  try {
    const v = await posts.patch(req.machineKey.id, req.params.id, { body: req.body && req.body.body });
    await keys.audit(req, 'content.post_edit', 'social_post', v.id, { content_sha256: v.content_sha256 });
    signal({ id: v.id });
    return ok(res, v);
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.audit(writeAudit · 행위자 = 열쇠 key_id)가 남긴다
router.post('/posts/:id/attest', scope('quality:attest'), async (req, res) => {
  try {
    const b = req.body || {};
    const r = await posts.attest(req.machineKey.id, req.params.id, { run_id: b.run_id, content_sha256: b.content_sha256, verdict: b.verdict, rubric: b.rubric, by: b.by });
    await keys.audit(req, 'content.attest', 'social_post', r.id, { verdict: r.quality, hold: r.hold, run_id: num(b.run_id) });
    signal({ id: r.id });
    return ok(res, r);
  } catch (e) { return fail(res, e); }
});

module.exports = router;
