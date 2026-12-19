// 플랫폼 관리자 > SNS 발송 — 인사이트 글을 채널별 게시물로 (docs/SNS_PUBLISH_DESIGN.md, 단계 1: 외부 발송 없음).
//   마운트: /api/admin/social (routes/admin.js 가 /api/admin/* 를 이미 platform_admin 으로 막지만, 이 라우터도 스스로 막는다).
//   상태 전이는 services/social/socialTransition 한 문 · 채널 목록은 services/social/channels 한 벌.
//   단계 2(2026-12-06): 계정 연결은 routes/social_oauth.js(/api/social-oauth) · 자동 발송 cron 은 services/social/socialSender ·
//   여기는 채널별 «자동 발송 준비됨» 스위치(PUT /ready) · 시험 1건 보내기 · 연결 해제.
//   통합 자동 운영(2026-12-12, docs/SNS_AUTOPILOT_DESIGN.md §3.4·§5): 실패 게시물 [다시 보내기](retry) · [올라가 있음](resolve-sent) ·
//   나중에 연결된 채널 [순서대로 내보내기](backfill) · overview 채널별 backlog. 게시물 모양은 services/social/postView 한 벌.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily, perUserLimiter } = require('../middleware/costGuard');
const { HelpArticle, SocialAccount, SocialPost, SocialDraftSet, User, MarketingVideo } = require('../models');
const { BLOG_WHERE } = require('../services/publicContent');
const { CHANNELS, channelOf, acceptsLang } = require('../services/social/channels');
const { renderOgImage, resolveSocialFile, removeFile } = require('../services/social/cardRender');
const socialDraftSave = require('../services/social/socialDraftSave');
const cardVariants = require('../services/social/cardVariants');
const { cardPath } = require('../services/social/socialMedia');
const transition = require('../services/social/socialTransition');
const { writeAudit } = require('../services/auditService');
const socialSettings = require('../services/social/socialSettings');
const socialProviders = require('../services/social/socialProviders');
const socialTokens = require('../services/social/socialTokens');
const socialSender = require('../services/social/socialSender');
const { serializePost } = require('../services/social/postView');
const socialBackfill = require('../services/social/socialBackfill');

const router = express.Router();
router.use(authenticateToken, requireRole('platform_admin'));
// :id 가 양의 정수가 아니면 400 — Number('abc') = NaN 이 그대로 쿼리로 가 500 과 SQL 오류 문구가 응답에 나갔다(Fable 2026-12-12 비차단 ⑤).
router.param('id', (req, res, next, id) => (/^[1-9]\d{0,15}$/.test(String(id)) ? next() : errorResponse(res, 'bad_id', 400)));

// 카드 렌더는 브라우저를, 소재 만들기는 LLM 을 쓴다 — 관리자라도 연타를 막는다(costGuard)
const draftLimit = perUserDaily('social-draft', { perMin: 3, perDay: 40 });
const renderLimit = perUserLimiter('social-render', { windowMs: 60_000, max: 10 });
// 시험 1건 보내기 = 실제 외부 게시 — 분 2 · 일 10
const testSendLimit = perUserDaily('social-test-send', { perMin: 2, perDay: 10 });

/** 관리자 화면 신호 — 행 대신 id 만(받는 화면이 다시 읽는다). 관리자 전용 방이 없어 각자 user: 방으로. */
async function signal(req, payload) {
  try {
    const io = req.app.get('io');
    if (!io) return;
    const admins = await User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] });
    for (const a of admins) io.to(`user:${a.id}`).emit('social:changed', payload);
  } catch { /* 신호 실패가 저장을 실패시키지 않는다 */ }
}

const ogUrl = (a) => {
  if (!a.og_image_path) return null;
  const at = a.updatedAt ? Math.floor(new Date(a.updatedAt).getTime() / 1000) : 0;
  return `/api/insights/${encodeURIComponent(a.slug)}/og.jpg?v=${at}`;
};

/** 계정 — 토큰은 응답에 싣지 않는다. 보유 여부는 인스턴스(원본 행)에서 읽어 서버가 만든다(Fable 지적 15). */
function serializeAccount(a) {
  return {
    id: a.id, provider: a.provider, external_id: a.external_id, display_name: a.display_name, avatar_url: a.avatar_url,
    status: a.status, token_expires_at: a.token_expires_at, connected_at: a.connected_at, last_error: a.last_error,
    token_set: !!a.getDataValue('access_token_enc'),
    // 갱신 토큰이 있으면 token_expires_at 은 짧은 출입증 만료일 뿐 — 보낼 때 저절로 갱신된다(화면이 «연결 만료» 로 내보이지 않게 · 12-19)
    auto_refresh: !!a.getDataValue('refresh_token_enc'),
    // 2026-12-13 자리·새 계정 모드·첫 답글 권한 (SNS_LANG_CAROUSEL §2.5)
    lang: a.lang || 'ko', new_account_mode: a.new_account_mode !== false, reply_ok: a.reply_ok == null ? null : !!a.reply_ok,
  };
}

function sendTransitionError(res, e, next) {
  if (e instanceof transition.TransitionError) return errorResponse(res, e.code, e.status);
  return next(e);
}

/**
 * 자동 발송 설정 — 자리(provider × lang)마다 준비됨 · 켤 수 있는가(그 자리에 실제 1건 성공 기록) · 앱 자격 있는가 (SNS_LANG_CAROUSEL §2.5)
 *   그 채널이 받지 않는 언어(channels.langs — 유튜브 en 등)의 자리는 싣지 않는다.
 */
async function settingsView() {
  const s = await socialSettings.getSettings();
  const proven = await socialSettings.provenSlots();
  const providers = [];
  for (const p of socialProviders.AUTO_PROVIDERS) {
    for (const lang of socialSettings.LANGS) {
      if (!acceptsLang(p, lang)) continue;
      providers.push({
        provider: p, lang, ready: socialSettings.readyOf(s.ready, p, lang), can_enable: proven.has(`${p}:${lang}`),
        app_configured: socialProviders.configured(p), redirect_uri: socialProviders.redirectUri(p),
      });
    }
  }
  return { publish_enabled: socialSettings.publishEnabled(), daily_quota: s.daily_quota, providers };
}

// 채널 목록 + 연결된 계정 + 자동 발송 설정
router.get('/overview', async (req, res, next) => {
  try {
    const accounts = await SocialAccount.findAll({ order: [['provider', 'ASC'], ['id', 'ASC']] });
    const sv = await settingsView();
    // 아직 안 나간 발행 영상 게시물 수(채널 카드 «[순서대로 내보내기]») — 영상 전용 채널(유튜브)은 0
    const backlog = await socialBackfill.backlogCounts(CHANNELS.filter((c) => c.mode === 'auto' && !c.videoOnly).map((c) => c.provider));
    return successResponse(res, {
      // langs = 이 채널이 받는 언어(자리 줄) · backlog 는 ko 자리 몫(영상 계열은 ko 전용 — Irene 결정 1 = A)
      channels: CHANNELS.map((c) => ({ provider: c.provider, mode: c.mode, max_chars: c.maxChars, video_only: !!c.videoOnly, daily_quota: c.dailyQuota || null, backlog: backlog[c.provider] || 0, langs: c.langs || ['ko'] })),
      accounts: accounts.map(serializeAccount),
      publish_enabled: sv.publish_enabled,
      auto: sv,
    });
  } catch (e) { next(e); }
});

router.get('/ready', async (req, res, next) => {
  try { return successResponse(res, await settingsView()); } catch (e) { next(e); }
});

// 자리별 «자동 발송 준비됨» 켜기·끄기 {provider, lang, ready} · 계정당 하루 몫(1~5). 켜기는 그 자리에 실제 1건 성공 기록이 있어야(409 not_proven).
//   lang 생략 = ko(옛 화면 호환) · 그 채널이 받지 않는 언어 = 400 bad_lang.
router.put('/ready', async (req, res, next) => {
  try {
    const b = req.body || {};
    const r = await socialSettings.update({ provider: b.provider, lang: b.lang, ready: b.ready, daily_quota: b.daily_quota });
    await writeAudit({ userId: req.user.id, businessId: null, action: 'social.ready', targetType: 'platform_settings', targetId: null, oldValue: r.before, newValue: r.after });
    await signal(req, { settings: true });
    return successResponse(res, await settingsView());
  } catch (e) {
    if (e instanceof socialSettings.SettingsError) return errorResponse(res, e.code, e.status);
    return next(e);
  }
});

// 연결 해제 — 토큰을 지우고 revoked(게시물은 그대로 · 그 계정 approved 는 다시 연결할 때까지 안 나간다)
router.delete('/accounts/:id', async (req, res, next) => {
  try {
    const a = await SocialAccount.findByPk(Number(req.params.id));
    if (!a) return errorResponse(res, 'not_found', 404);
    const sending = await SocialPost.count({ where: { account_id: a.id, status: 'sending' } });
    if (sending) return errorResponse(res, 'sending_in_progress', 409);
    await socialTokens.disconnect(a);
    await writeAudit({ userId: req.user.id, businessId: null, action: 'social.disconnect', targetType: 'social_account', targetId: a.id, newValue: { provider: a.provider, external_id: a.external_id } });
    await signal(req, { account_id: a.id });
    return successResponse(res, serializeAccount(a));
  } catch (e) { next(e); }
});

// 시험 1건 보내기 — 관리자가 고른 approved 게시물 1건을 지금 이 계정으로 실제 게시(준비됨 스위치를 켜기 위한 실측).
//   화면은 ConfirmDialog 에 «어느 계정으로 · 어떤 본문» 을 적는다. 점유까지 확인하고 202 — 결과는 social:changed 신호 뒤 다시 읽기.
// audit-exempt: 점유·결과 전이(socialTransition claimForSend/markSent/markFailed)가 같은 트랜잭션에서 감사를 남긴다
router.post('/accounts/:id/test-post', ...testSendLimit, async (req, res, next) => {
  try {
    const postId = Number(req.body && req.body.post_id);
    if (!postId) return errorResponse(res, 'post_id_required', 400);
    const r = await socialSender.testSend(Number(req.params.id), postId, req.user.id);
    if (!r.ok) return errorResponse(res, r.reason, ['account_inactive', 'post_not_found'].includes(r.reason) ? 404 : (r.reason === 'publish_disabled' ? 400 : 409));
    await signal(req, { post_id: postId });
    return res.status(202).json({ success: true, data: serializePost(r.post) });
  } catch (e) { next(e); }
});

// 새 계정 모드 켜기·끄기(SNS_LANG_CAROUSEL §4.6 — 팔로워 수를 API 로 안 읽고 사람이 정한다). 다음 소재부터 적용.
router.put('/accounts/:id', async (req, res, next) => {
  try {
    const b = req.body || {};
    if (typeof b.new_account_mode !== 'boolean') return errorResponse(res, 'new_account_mode_required', 400);
    const a = await SocialAccount.findByPk(Number(req.params.id));
    if (!a) return errorResponse(res, 'not_found', 404);
    const before = a.new_account_mode !== false;
    await a.update({ new_account_mode: b.new_account_mode });
    await writeAudit({ userId: req.user.id, businessId: null, action: 'social.account_mode', targetType: 'social_account', targetId: a.id, oldValue: { new_account_mode: before }, newValue: { new_account_mode: b.new_account_mode, provider: a.provider, lang: a.lang || 'ko' } });
    await signal(req, { account_id: a.id });
    return successResponse(res, serializeAccount(a));
  } catch (e) { next(e); }
});

// 계정 고르기(SNS_LANG_CAROUSEL §2.3) — OAuth 콜백에서 후보가 2개 이상이면 /admin/social?pick=<토큰> 으로 돌아온다.
//   GET = 이름·사진·외부 id 만(토큰 없음) · POST {external_id} = 1회 소비 → connectToSlot(자리 규칙 lang_conflict·slot_taken).
//   시작한 관리자 본인만(남의 토큰·만료·이미 쓴 토큰 = 같은 404).
router.get('/connect-pick/:token', async (req, res, next) => {
  try {
    const r = await require('../services/social/socialPick').peek(String(req.params.token), req.user.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    return successResponse(res, r);
  } catch (e) { next(e); }
});
// audit-exempt: 아래에서 writeAudit(social.connect)
router.post('/connect-pick/:token', async (req, res, next) => {
  try {
    const externalId = String((req.body && req.body.external_id) || '').slice(0, 120);
    if (!externalId) return errorResponse(res, 'external_id_required', 400);
    const r = await require('../services/social/socialPick').take(String(req.params.token), req.user.id, externalId);
    if (!r) return errorResponse(res, 'not_found', 404);
    if (r.error) return errorResponse(res, r.error, 400);
    const a = await socialTokens.connectToSlot(r.provider, r.lang, r.account, req.user.id);
    await writeAudit({ userId: req.user.id, businessId: null, action: 'social.connect', targetType: 'social_account', targetId: a.id, newValue: { provider: r.provider, lang: r.lang, external_id: a.external_id, display_name: a.display_name, picked: true } });
    await signal(req, { account_id: a.id });
    return successResponse(res, serializeAccount(a));
  } catch (e) {
    if (e instanceof socialTokens.SlotError) return errorResponse(res, e.code, e.status);
    if (e && e.code === 'encryption_key_required') return errorResponse(res, e.code, 400);
    return next(e);
  }
});

router.get('/accounts', async (req, res, next) => {
  try {
    const accounts = await SocialAccount.findAll({ order: [['provider', 'ASC'], ['id', 'ASC']] });
    return successResponse(res, accounts.map(serializeAccount));
  } catch (e) { next(e); }
});

// 대상 글 = 랜딩 /insights 와 같은 술어(BLOG_WHERE — how-to 제외, Fable 지적 11)
router.get('/articles', async (req, res, next) => {
  try {
    // 영상 자동 글(marketing_video_id)은 빼다 — 그 영상의 SNS 게시물은 «영상» 칸이 다룬다(DEMO_VIDEO_DESIGN §21.8 비차단 5)
    const where = { ...BLOG_WHERE, marketing_video_id: null };
    if (req.query.category && req.query.category !== 'all') where.blog_category = String(req.query.category).slice(0, 40);
    const rows = await HelpArticle.findAll({
      where,
      attributes: ['id', 'slug', 'title_ko', 'summary_ko', 'blog_category', 'blog_published_at', 'og_image_path', 'updatedAt'],
      order: [['blog_published_at', 'DESC']],
      limit: 500,
    });
    const ids = rows.map((r) => r.id);
    const counts = ids.length ? await SocialPost.findAll({
      where: { article_id: { [Op.in]: ids } },
      attributes: ['article_id', 'status', [SocialPost.sequelize.fn('COUNT', SocialPost.sequelize.col('id')), 'n']],
      group: ['article_id', 'status'],
      raw: true,
    }) : [];
    const byArticle = {};
    for (const c of counts) {
      byArticle[c.article_id] = byArticle[c.article_id] || {};
      byArticle[c.article_id][c.status] = Number(c.n);
    }
    return successResponse(res, rows.map((a) => ({
      id: a.id, slug: a.slug, title_ko: a.title_ko, summary_ko: a.summary_ko, blog_category: a.blog_category,
      published_at: a.blog_published_at, og_image_url: ogUrl(a), post_counts: byArticle[a.id] || {},
    })));
  } catch (e) { next(e); }
});

/** 소재 세트(판 2) — 훅 5개·채널별 선택·자기검토 결과 */
function serializeSet(x) {
  return { id: x.id, lang: x.lang, angle: x.angle, hooks: x.hooks || [], channels: x.channels || {}, tags: x.tags || [], self_check: x.self_check || null, prompt_version: x.prompt_version, created_at: x.createdAt };
}

async function loadTarget(id) {
  return HelpArticle.findOne({ where: { ...BLOG_WHERE, id: Number(id) || 0 } });
}

router.get('/articles/:id', async (req, res, next) => {
  try {
    const a = await loadTarget(req.params.id);
    if (!a) return errorResponse(res, 'not_found', 404);
    const posts = await SocialPost.findAll({ where: { article_id: a.id }, order: [['angle', 'DESC'], ['id', 'ASC']] });
    const sets = await SocialDraftSet.findAll({ where: { article_id: a.id }, order: [['angle', 'DESC']] });
    const setOf = (p) => sets.find((x) => x.lang === (p.lang || 'ko') && x.angle === p.angle) || null;
    return successResponse(res, {
      article: {
        id: a.id, slug: a.slug, title_ko: a.title_ko, summary_ko: a.summary_ko, blog_category: a.blog_category,
        published_at: a.blog_published_at, og_image_url: ogUrl(a), has_en_page: socialDraftSave.hasEnPageOf(a),
      },
      sets: sets.map(serializeSet),
      posts: posts.map((p) => serializePost(p, { set: setOf(p) })),
    });
  } catch (e) { next(e); }
});

// 글 링크 미리보기 이미지 만들기(다시 만들기) — 새 파일을 쓴 뒤 옛 파일을 지운다
router.post('/articles/:id/og-image', renderLimit, async (req, res, next) => {
  try {
    const a = await loadTarget(req.params.id);
    if (!a) return errorResponse(res, 'not_found', 404);
    const r = await renderOgImage({ slug: a.slug, title: a.title_ko, summary: a.summary_ko, tag: '인사이트' });
    if (r.overflow) return res.status(422).json({ success: false, message: 'text_overflow', data: { overflow: r.overflow } });
    const old = a.og_image_path;
    await a.update({ og_image_path: r.path });
    if (old && old !== r.path) await removeFile(old);
    await writeAudit({ userId: req.user.id, businessId: null, action: 'social.og_image', targetType: 'help_article', targetId: a.id, newValue: { path: r.path } });
    await signal(req, { article_id: a.id });
    return successResponse(res, { og_image_url: ogUrl(a) });
  } catch (e) { next(e); }
});

// 소재 만들기 — 판 2(SNS_LANG_CAROUSEL §4): 훅 5개 + 채널 본문 + 카드 4장(두 벌) + 자기검토 → 세트 1행 + 채널별 draft. 언어 하나씩(body.lang · 없으면 ko).
//   같은 글·같은 언어를 다시 만들면 angle 이 하나 늘어난다(옛 것은 그대로).
// audit-exempt: 만든 게시물마다 socialTransition.createDraftsIn 이 같은 트랜잭션에서 social.create 감사를 남긴다
router.post('/articles/:id/drafts', ...draftLimit, async (req, res, next) => {
  try {
    const lang = (req.body && req.body.lang) || 'ko';
    if (!['ko', 'en'].includes(lang)) return errorResponse(res, 'bad_lang', 400);
    const a = await loadTarget(req.params.id);
    if (!a) return errorResponse(res, 'not_found', 404);
    const r = await socialDraftSave.createFromArticle(a, { lang, userId: req.user.id });
    if (!r.ok) {
      if (r.overflow) return res.status(422).json({ success: false, message: 'text_overflow', data: { overflow: r.overflow } });
      return errorResponse(res, r.reason, r.status || 502);
    }
    await signal(req, { article_id: a.id });
    return successResponse(res, { set: serializeSet(r.set), hooks: r.set.hooks, angle: r.set.angle, lang, posts: r.posts.map((p) => serializePost(p, { set: r.set })) });
  } catch (e) { next(e); }
});

// 공개 영상의 SNS 게시물 — 링크=발행이 만든 kind=video (DEMO_VIDEO_DESIGN §20.5). 계정 연결 전에는 여기서 사람이 승인·직접 올리고 [게시함 표시].
router.get('/videos', async (req, res, next) => {
  try {
    const vids = await MarketingVideo.findAll({ order: [['published_at', 'DESC']], limit: 200 });
    const posts = vids.length ? await SocialPost.findAll({ where: { marketing_video_id: vids.map((v) => v.id) }, order: [['id', 'ASC']] }) : [];
    const by = {};
    for (const p of posts) (by[p.marketing_video_id] = by[p.marketing_video_id] || []).push(serializePost(p));
    return successResponse(res, vids.map((v) => ({
      id: v.id, title_ko: v.title_ko, youtube_video_id: v.youtube_video_id, variant: v.variant, aspect: v.aspect, feature_key: v.feature_key,
      published: v.published, published_at: v.published_at, thumbnail_url: `https://i.ytimg.com/vi/${v.youtube_video_id}/hqdefault.jpg`,
      posts: by[v.id] || [],
    })));
  } catch (e) { next(e); }
});

// 본문·첫 댓글 수정(자동저장) — 승인된 것을 고치면 초안으로 돌아간다
//   link_mode(body·reply·none) 를 바꾸면 링크·첫 답글 글은 서버가 다시 짓는다(SNS_LANG_CAROUSEL §4.6 — 화면이 보낸 링크를 쓰지 않는다)
// audit-exempt: socialTransition.editContent 가 같은 트랜잭션에서 social.edit 감사를 남긴다
router.patch('/posts/:id', async (req, res, next) => {
  try {
    const b = { ...(req.body || {}) };
    delete b.link_url;
    let link = null;
    if (b.link_mode !== undefined) {
      const cur = await SocialPost.findByPk(Number(req.params.id), { attributes: ['id', 'article_id', 'provider', 'lang'] });
      if (!cur) return errorResponse(res, 'not_found', 404);
      const art = cur.article_id ? await HelpArticle.findByPk(cur.article_id) : null;
      if (!art) return errorResponse(res, 'not_article_post', 400);
      const lang = cur.lang || 'ko';
      const target = lang === 'en' && !socialDraftSave.hasEnPageOf(art) ? null : 'ok';
      const c = target && b.link_mode !== 'none' ? socialDraftSave.composePost(cur.provider, '', { slug: art.slug, lang, linkMode: b.link_mode, tags: [] }) : { link_url: null, first_comment: null };
      link = { link_mode: b.link_mode, link_url: c.link_url, first_comment: c.first_comment };
      delete b.link_mode;
      delete b.first_comment;
    }
    const post = await transition.editContent(Number(req.params.id), b, req.user.id, { link });
    await signal(req, { article_id: post.article_id });
    const set = post.article_id ? await SocialDraftSet.findOne({ where: { article_id: post.article_id, lang: post.lang || 'ko', angle: post.angle } }) : null;
    return successResponse(res, serializePost(post, { set }));
  } catch (e) { return sendTransitionError(res, e, next); }
});

/** 승인 — 한 장으로 나가는 옛 카드(순번이 구워진 v1)면 승인 전에 두 벌로 다시 찍는다(SNS_LANG_CAROUSEL §3.1) */
async function approveWithCards(id, userId) {
  const post = await SocialPost.findByPk(id);
  if (post && post.status === 'draft' && cardVariants.needsRerender(post)) {
    const r = await cardVariants.ensureVariants(post, userId);
    if (r.error) throw new transition.TransitionError(`card_rerender_${r.error}`, 422);
  }
  return transition.approve(id, userId);
}

/** [다시 보내기] — 옛 카드라 한 장으로 못 나간(card_rerender_needed) 행은 승인과 같은 길로 다시 찍은 뒤 줄 세운다(안 그러면 같은 이유로 또 실패하는 고리) */
async function requeueWithCards(id, userId) {
  const post = await SocialPost.findByPk(id);
  if (post && post.status === 'failed' && cardVariants.needsRerender(post)) {
    const r = await cardVariants.ensureVariants(post, userId);
    if (r.error) throw new transition.TransitionError(`card_rerender_${r.error}`, 422);
  }
  return transition.requeueFailed(id, userId);
}

const ACTIONS = {
  approve: (id, req) => approveWithCards(id, req.user.id),
  'mark-posted': (id, req) => transition.markPosted(id, req.user.id, req.body && req.body.external_url),
  cancel: (id, req) => transition.cancel(id, req.user.id),
  restore: (id, req) => transition.restore(id, req.user.id),
};
// audit-exempt: 전이 함수(socialTransition)가 같은 트랜잭션에서 social.<행위> 감사를 남긴다
router.post('/posts/:id/:action(approve|mark-posted|cancel|restore)', async (req, res, next) => {
  try {
    const post = await ACTIONS[req.params.action](Number(req.params.id), req);
    await signal(req, { article_id: post.article_id });
    return successResponse(res, serializePost(post));
  } catch (e) { return sendTransitionError(res, e, next); }
});

// 실패 게시물을 사람이 푼다(SNS_AUTOPILOT §3.4) — retry: failed → approved(다시 줄 세움) · resolve-sent: failed → sent(«올라가 있었다», external_url 필수)
//   «결과 확인 안 됨»(error_message 가 result_unknown 으로 시작)의 [다시 보내기]는 화면이 «두 번 게시» 경고 확인 창을 먼저 띄운다.
// audit-exempt: socialTransition.requeueFailed / resolveSent 가 같은 트랜잭션에서 social.requeue / social.resolve_sent 감사를 남긴다
router.post('/posts/:id/retry', async (req, res, next) => {
  try {
    const post = await requeueWithCards(Number(req.params.id), req.user.id);
    await signal(req, { post_id: post.id, article_id: post.article_id, video_project_id: post.video_project_id || null });
    return successResponse(res, serializePost(post));
  } catch (e) { return sendTransitionError(res, e, next); }
});
// 첫 답글 다시 달기(SNS_LANG_CAROUSEL §3.5) — failed → pending(시도 0) 뒤 곧바로 한 번. 본문은 다시 안 나간다.
//   «결과 확인 안 됨»(reply_unknown)이면 화면이 «두 번 달릴 수 있음» 확인 창을 먼저 띄운다. 외부 발송이라 발송 켜짐일 때만.
// audit-exempt: socialTransition.requeueReply(noteReply) 가 같은 트랜잭션에서 social.reply_requeue 감사를 남긴다
router.post('/posts/:id/reply-retry', async (req, res, next) => {
  try {
    if (!require('../services/social/socialSettings').publishEnabled()) return errorResponse(res, 'publish_disabled', 409);
    const post = await transition.requeueReply(Number(req.params.id), req.user.id);
    setImmediate(() => { require('../services/social/socialReply').run(post).catch(() => {}); });
    await signal(req, { post_id: post.id, article_id: post.article_id, video_project_id: post.video_project_id || null });
    return successResponse(res, serializePost(post));
  } catch (e) { return sendTransitionError(res, e, next); }
});
// audit-exempt: socialTransition.resolveSent 가 같은 트랜잭션에서 social.resolve_sent 감사를 남긴다
router.post('/posts/:id/resolve-sent', async (req, res, next) => {
  try {
    const post = await transition.resolveSent(Number(req.params.id), req.user.id, req.body && req.body.external_url);
    await signal(req, { post_id: post.id, article_id: post.article_id, video_project_id: post.video_project_id || null });
    return successResponse(res, serializePost(post));
  } catch (e) { return sendTransitionError(res, e, next); }
});

// 나중에 연결된 채널 — 쌓인 발행 영상 게시물을 순서대로 승인(SNS_AUTOPILOT §5). ?dry=1 = 세기만(확인 창 문구).
//   active 계정이 정확히 1개여야(409 not_connected / many_accounts). 본문 검사에 걸린 것은 draft 로 남기고 사유를 돌려준다.
// audit-exempt: socialBackfill.backfill 이 social.backfill 감사 + 게시물마다 approve_by_link 전이 감사
router.post('/backfill', async (req, res, next) => {
  try {
    const provider = String((req.body && req.body.provider) || '');
    const r = await socialBackfill.backfill(provider, req.user.id, { dry: req.query.dry === '1' });
    if (req.query.dry !== '1') await signal(req, { backfill: provider });
    return successResponse(res, r);
  } catch (e) {
    if (e instanceof socialBackfill.BackfillError) return errorResponse(res, e.code, e.status);
    return next(e);
  }
});

// 카드 이미지 — 관리자 화면 미리보기·내려받기(반자동 채널). 공개 주소가 아니다(단계 2 의 공개 미디어 주소와 별개).
router.get('/posts/:id/media/:idx', async (req, res, next) => {
  try {
    const post = await SocialPost.findByPk(Number(req.params.id));
    const m = post && Array.isArray(post.media) ? post.media[Number(req.params.idx)] : null;
    if (!m) return errorResponse(res, 'not_found', 404);
    // 기본 = 순번 없는 본 · ?numbered=1 = 순번 본(SNS_LANG_CAROUSEL §3.1). 옛 카드(v1)는 한 벌뿐이라 그것.
    const fmt = req.query.format === 'jpg' && m.jpg ? 'jpg' : 'png';
    const rel = cardPath(m, { fmt, numbered: req.query.numbered === '1' }) || (fmt === 'jpg' ? m.jpg : m.file);
    const abs = resolveSocialFile(rel);
    if (!abs || !fs.existsSync(abs)) return errorResponse(res, 'not_found', 404);
    res.set('Cache-Control', 'private, max-age=300');
    if (req.query.download) {
      const art = await HelpArticle.findByPk(post.article_id, { attributes: ['slug'] });
      const name = `${(art && art.slug) || 'card'}-${post.provider}-${Number(req.params.idx) + 1}${path.extname(abs)}`;
      return res.download(abs, name);
    }
    return res.sendFile(abs);
  } catch (e) { next(e); }
});

module.exports = router;
