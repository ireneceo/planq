// 상황판 열쇠의 게시물 쓰기 — 만들기·본문 고치기·품질 통과 보고 한 곳 (docs/SNS_MARKETING_STRATEGY.md F3-1~4).
//   열쇠가 손댈 수 있는 것: ⓐ 자기가 만든 draft·approved 글 게시물 ⓑ kind=video ∧ 아직 안 나간(draft·approved) 게시물.
//   사람이 고친 게시물(편집 기록에 사람이 있음)·남의 게시물·나간 게시물은 전부 404(있다는 것도 알리지 않는다).
//   링크·해시태그·계정·시각·상태는 서버가 정한다 — 열쇠가 보낸 그 칸은 읽지 않는다(라우트가 body 만 넘긴다).
const { Op } = require('sequelize');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const { BLOG_WHERE } = require('../publicContent');
const T = require('../social/socialTransition');
const lint = require('../social/socialLint');
const sensitive = require('../social/socialSensitive');
const { contentHash, sanitizeRubric } = require('../social/socialQuality');
const { SupplyError } = require('./supplyArticles');

const OPEN = ['draft', 'approved'];
const ATTEST_WINDOW_MS = 24 * 3_600_000;
const HUMAN_EDIT = ['edit', 'edit_unapprove'];

async function humanEdited(postId) {
  return !!(await M.SocialPostLog.count({ where: { post_id: postId, action: HUMAN_EDIT, user_id: { [Op.ne]: null } } }));
}

/** 이 열쇠가 손댈 수 있는 게시물 — 아니면 404 */
async function reachable(keyId, id) {
  const p = await M.SocialPost.findByPk(Number(id) || 0);
  if (!p || !OPEN.includes(p.status)) throw new SupplyError('not_found', 404);
  const own = p.supply_key_id === keyId && p.kind !== 'video';
  const video = p.kind === 'video' && !!p.marketing_video_id && (p.supply_key_id == null || p.supply_key_id === keyId);
  if (!own && !video) throw new SupplyError('not_found', 404);
  if (await humanEdited(p.id)) throw new SupplyError('not_found', 404);
  return p;
}

/** 응답 모양 — 숫자·정해진 값·우리 서버가 만든 글(본문은 방이 보낸 것의 정리본) */
async function view(p) {
  let issues = [];
  if (p.kind === 'video') issues = lint.videoTextIssues(p.provider, p.body || '', { lang: p.lang || 'ko' });
  else {
    const set = await M.SocialDraftSet.findOne({ where: { article_id: p.article_id, lang: p.lang || 'ko', angle: p.angle } });
    issues = (set && lint.checkPost(p, set)) || [];
  }
  const sc = sensitive.check(sensitive.textsOfPost(p));
  return {
    id: p.id, provider: p.provider, lang: p.lang || 'ko', kind: p.kind, status: p.status, article_id: p.article_id || null,
    marketing_video_id: p.marketing_video_id || null, body: p.body, first_comment: p.first_comment, link_mode: p.link_mode,
    content_sha256: contentHash(p), lint: [...new Set(issues.map((x) => x.code))], sensitive: sc.ok ? null : sc.group,
    scheduled_at: p.scheduled_at, hold: p.supply_hold || null, quality: p.quality ? p.quality.verdict : null,
  };
}

/** 글 게시물 만들기 — 글은 공개된 인사이트 글 또는 이 열쇠가 쓴 초안. ref 가 같으면 이미 만든 것을 돌려준다 */
async function createForArticle(keyId, articleId, { lang = 'ko', draft, ref }) {
  const L = lang === 'en' ? 'en' : 'ko';
  const r = String(ref || '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 80);
  if (!r) throw new SupplyError('ref_required');
  const fullRef = `${keyId}:${r}`;
  const had = await M.SocialPost.findAll({ where: { supply_ref: { [Op.like]: `${fullRef}:%` } } });
  if (had.length) {
    if (had.some((p) => p.supply_key_id !== keyId)) throw new SupplyError('not_found', 404);
    return { posts: await Promise.all(had.map(view)), created: false };
  }
  const id = Number(articleId) || 0;
  let article = await M.HelpArticle.findOne({ where: { ...BLOG_WHERE, id } });
  if (!article) article = await M.HelpArticle.findOne({ where: { id, supply_key_id: keyId, is_published: false } });
  if (!article) throw new SupplyError('not_found', 404);
  if (!draft || typeof draft !== 'object') throw new SupplyError('draft_required');
  const { createFromArticle } = require('../social/socialDraftSave');
  const out = await createFromArticle(article, { lang: L, userId: null, supplied: draft, supply: { keyId, ref: fullRef } });
  if (!out.ok) throw new SupplyError(out.reason || 'draft_failed', out.status || 400);
  return { posts: await Promise.all(out.posts.map(view)), created: true };
}

/** 본문 고치기 — body 만. 해시태그는 서버 규칙으로 다시 붙는다. 고치면 품질·자리가 풀린다(editContent) */
async function patch(keyId, id, { body }) {
  const p = await reachable(keyId, id);
  if (typeof body !== 'string' || !body.trim()) throw new SupplyError('body_required');
  let next = body.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 5000);
  if (p.kind !== 'video' && p.article_id) {
    const set = await M.SocialDraftSet.findOne({ where: { article_id: p.article_id, lang: p.lang || 'ko', angle: p.angle } });
    const article = await M.HelpArticle.findByPk(p.article_id, { attributes: ['slug'] });
    const { composePost } = require('../social/socialDraftSave');
    const { stripTrailingHashtags } = require('../social/hashtags');
    next = composePost(p.provider, stripTrailingHashtags(next), { slug: article && article.slug, lang: p.lang || 'ko', linkMode: p.link_mode, tags: (set && set.tags) || [] }).body;
  }
  await T.editContent(p.id, { body: next }, null);
  await M.SocialPost.update({ supply_hold: null }, { where: { id: p.id, supply_hold: { [Op.ne]: 'skipped_by_admin' } } });
  return view(await M.SocialPost.findByPk(p.id));
}

/**
 * 품질 통과 보고 — 같은 열쇠가 24시간 안에 연 실행을 가리키고, 서버 지문을 그대로 되돌려야 받는다.
 *   민감 낱말에 걸리면 기록은 남기되 보류(supply_hold).
 */
async function attest(keyId, id, { run_id, content_sha256, verdict, rubric, by }, now = new Date()) {
  const p = await reachable(keyId, id);
  const run = await M.ContentRun.findOne({ where: { id: Number(run_id) || 0, key_id: keyId } });
  if (!run || now - new Date(run.started_at) > ATTEST_WINDOW_MS || new Date(run.started_at) > now) throw new SupplyError('bad_run', 409);
  if (!['pass', 'fail'].includes(verdict)) throw new SupplyError('bad_verdict');
  // 행 잠금 안에서 지문을 다시 재고 적는다(사이에 고쳐졌으면 409)
  const hold = await sequelize.transaction(async (t) => {
    const row = await M.SocialPost.findByPk(p.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || !OPEN.includes(row.status)) throw new SupplyError('not_found', 404);
    const h = contentHash(row);
    if (!content_sha256 || content_sha256 !== h) throw new SupplyError('stale_content', 409);
    const quality = { verdict, content_sha256: h, key_id: keyId, run_id: run.id, by: by === 'fable' ? 'fable' : 'board', rubric: sanitizeRubric(rubric), at: now.toISOString() };
    const sc = sensitive.check(sensitive.textsOfPost(row));
    const hd = sc.ok ? (row.supply_hold === 'skipped_by_admin' ? row.supply_hold : null) : sc.hold;
    await row.update({ quality, supply_hold: hd }, { transaction: t });
    return hd;
  });
  return { id: p.id, quality: verdict, hold };
}

module.exports = { reachable, view, createForArticle, patch, attest, ATTEST_WINDOW_MS };
