// 공개 영상 — 링크=발행 · 발행 취소 · 공개 술어 · 공개 모양 (docs/DEMO_VIDEO_DESIGN.md §10 · §20.5 · §21.3 · §21.8).
//   «공개인가» = publishedWhere() 한 함수(공개 API·JSON-LD·블로그 머리·SNS 재검사).
//   발행은 [발행] 을 누른 관리자만 — 영상 1편씩 트랜잭션(한 줄 실패가 나머지를 막지 않는다).
//   발행이 하는 일: 링크 저장 · published 전이 · marketing_videos 행 · (설명 영상) 블로그 자동 글 · SNS 채널 게시물(draft → 계정 연결된 채널만 승인).
const https = require('https');
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { VideoProject, VideoVersion, MarketingVideo, HelpArticle, HelpCategory, SocialAccount, SocialPost } = require('../../models');
const { writeAudit } = require('../auditService');
const T = require('./videoTransition');
const FC = require('./featureCatalog');
const remake = require('./remake');
const ST = require('../social/socialTransition');
const { channelOf, guideUrlFor } = require('../social/channels');
const { notifyAdmins } = require('../social/socialNotify');
const { toHashtags, stripTrailingHashtags, fitWithTags } = require('../social/hashtags');

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const BLOG_CATEGORY = 'guide-video';
const VIDEO_HELP_CATEGORY = 'videos';
// 기본 채널(차단 3) — 쇼츠 4채널 · 설명 영상 LinkedIn·Facebook
const CHANNELS_BY_VARIANT = { short: ['threads', 'instagram', 'facebook', 'linkedin'], explainer: ['linkedin', 'facebook'] };
// 설명 영상의 세로판을 Threads·Instagram 영상 자리에도 (docs/SNS_MARKETING_STRATEGY.md F1 D6) — **그 판에 세로 파일이 실제로 있을 때만**.
//   첫 4주는 리듬 엔진(socialCadence)이 쇼츠만 고른다 — 여기서는 게시물만 만든다.
const PORTRAIT_EXTRA = ['threads', 'instagram'];
/** 그 영상의 채널 목록 + 채널별 화면 비율 — 쇼츠 = 세로 · 설명 = 가로(+ 세로 파일이 있으면 threads·instagram 은 세로) */
async function channelsForPublish(p, v) {
  const base = CHANNELS_BY_VARIANT[p.variant] || CHANNELS_BY_VARIANT.explainer;
  const aspect = p.variant === 'short' ? 'portrait' : 'landscape';
  const out = base.map((provider) => ({ provider, aspect }));
  if (p.variant === 'explainer' && v && Array.isArray(v.outputs) && v.outputs.some((o) => o && o.aspect === 'portrait')) {
    const media = require('../social/socialMedia');
    const file = await media.fileFor({ kind: 'video', media: { version_id: v.id, aspect: 'portrait', video_project_id: p.id } }, { type: 'video' }).catch(() => null);
    if (file) for (const provider of PORTRAIT_EXTRA) if (!base.includes(provider)) out.push({ provider, aspect: 'portrait' });
  }
  return out;
}

/** watch · youtu.be · shorts · embed 네 형태 → 11자 id. 아니면 null */
function parseYoutubeId(input) {
  const s = String(input || '').trim();
  if (ID_RE.test(s)) return s;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = /^\/(shorts|embed|live)\/([^/?#]+)/.exec(u.pathname); if (m) id = m[2]; }
  }
  return id && ID_RE.test(id) ? id : null;
}

const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
const shortUrl = (id) => `https://youtu.be/${id}`;
const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const embedUrl = (id) => `https://www.youtube-nocookie.com/embed/${id}`;

/** 유튜브 oEmbed — 200 = 공개/일부공개({ok, title}) · 401/403/404 = 비공개·없음(gone) · 그 밖 = 확인 못 함(retry). 트랜잭션 밖에서. */
function oembedCheck(id) {
  return new Promise((resolve) => {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`;
    const req = https.get(url, { timeout: 5000 }, (res) => {
      let buf = '';
      res.on('data', (d) => { if (buf.length < 20000) buf += d; });
      res.on('end', () => {
        if (res.statusCode === 200) { try { const j = JSON.parse(buf); return resolve({ ok: true, title: String(j.title || '').slice(0, 300) }); } catch { return resolve({ ok: true, title: '' }); } }
        if ([400, 401, 403, 404].includes(res.statusCode)) return resolve({ ok: false, why: 'gone' });
        return resolve({ ok: false, why: 'retry' });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, why: 'retry' }); });
    req.on('error', () => resolve({ ok: false, why: 'retry' }));
  });
}

/** «공개인가» 한 함수 */
function publishedWhere(extra = {}) { return { published: true, published_at: { [Op.ne]: null }, ...extra }; }

/** 밖으로 나가는 모양(화이트리스트) */
function publicView(m, lang = 'ko') {
  const en = lang === 'en';
  return {
    id: m.id,
    youtube_video_id: m.youtube_video_id,
    title: (en && m.title_en) || m.title_ko,
    summary: (en && m.summary_en) || m.summary_ko || null,
    aspect: m.aspect,
    variant: m.variant || null,
    feature_key: m.feature_key || null,
    duration_seconds: m.duration_seconds || null,
    published_at: m.published_at,
    thumbnail_url: thumbUrl(m.youtube_video_id),
    embed_url: embedUrl(m.youtube_video_id),
  };
}

/** VideoObject JSON-LD — seoArtifacts·블로그 같이 */
function videoJsonLd(m, lang = 'ko') {
  const v = publicView(m, lang);
  const o = { '@context': 'https://schema.org', '@type': 'VideoObject', name: v.title, description: v.summary || v.title, thumbnailUrl: [v.thumbnail_url], uploadDate: new Date(m.published_at).toISOString(), embedUrl: v.embed_url, contentUrl: watchUrl(m.youtube_video_id) };
  if (m.duration_seconds) o.duration = `PT${Math.round(m.duration_seconds)}S`;
  return o;
}

function outputsSeconds(v, aspect) {
  const o = v && Array.isArray(v.outputs) ? v.outputs.find((x) => x.aspect === aspect) || v.outputs[0] : null;
  return o && o.seconds ? Math.round(o.seconds) : null;
}

/** 발행 확인 창 미리보기 — 줄마다 id·제목 경고·중복·채널 */
async function previewPublish(items) {
  const rows = [];
  // 영상 계열은 ko 자리만(SNS_LANG_CAROUSEL §2.1 — 영어 계정은 글 채널만)
  const accounts = await SocialAccount.findAll({ where: { status: 'active', lang: 'ko' }, attributes: ['provider', 'display_name'] });
  const connected = new Set(accounts.map((a) => a.provider));
  for (const it of items) {
    const row = { project_id: Number(it.project_id) || null, youtube_url: String(it.youtube_url || '').slice(0, 300) };
    const p = row.project_id ? await VideoProject.findByPk(row.project_id) : null;
    if (!p) { rows.push({ ...row, ok: false, error: 'not_found' }); continue; }
    row.title = p.title;
    if (p.status !== 'awaiting_link') { rows.push({ ...row, ok: false, error: `status_${p.status}` }); continue; }
    const id = parseYoutubeId(row.youtube_url);
    if (!id) { rows.push({ ...row, ok: false, error: 'bad_link' }); continue; }
    row.youtube_video_id = id;
    const dup = await MarketingVideo.findOne({ where: { youtube_video_id: id } });
    const dupP = await VideoProject.findOne({ where: { youtube_video_id: id, id: { [Op.ne]: p.id } } });
    if (dup || dupP) { rows.push({ ...row, ok: false, error: 'duplicate_link' }); continue; }
    const oe = await oembedCheck(id);
    if (!oe.ok) { rows.push({ ...row, ok: false, error: oe.why === 'gone' ? 'link_check_failed' : 'link_check_retry' }); continue; }
    row.oembed_title = oe.title;
    const metaTitle = p.youtube_meta && p.youtube_meta.title;
    row.title_mismatch = !!oe.title && oe.title !== p.title && oe.title !== metaTitle;
    const chans = (CHANNELS_BY_VARIANT[p.variant] || CHANNELS_BY_VARIANT.explainer);
    row.channels = chans.map((c) => ({ provider: c, connected: connected.has(c) }));
    row.blog_post = p.variant === 'explainer' && !!p.feature_key;
    const rep = await remake.replacement(p);
    if (rep) {
      if (rep.problem) { rows.push({ ...row, ok: false, error: rep.problem }); continue; }
      Object.assign(row, { replaces: { project_id: rep.old.id, title: rep.old.title }, channels: [], blog_post: false });   // 교체판 — SNS·새 글 없음(§22-E)
    }
    row.ok = true;
    rows.push(row);
  }
  return { rows, connected: [...connected] };
}

// 채널별 해시태그 수(SNS_AUTOPILOT §4) — 인스타그램은 링크를 누를 수 없어 링크 없이
const HASHTAG_COUNT = { linkedin: 3, facebook: 2, threads: 1, instagram: 5 };
// 영상 게시물 첫 답글(link_mode reply) — 링크 = 그 영상 유튜브 주소(SNS_LANG_CAROUSEL §4.7)
const VIDEO_REPLY_TEXT = '영상은 여기에서도 볼 수 있어요.';
// 링크가 그 기능 도움말일 때(§3.8-4 — 유튜브로 보내면 가입 귀속이 끊긴다)
const VIDEO_GUIDE_REPLY_TEXT = '사용법과 영상을 여기에 정리했어요.';
/**
 * 채널 본문 — 메타 SNS 글(끝 해시태그 걷어냄) + 서버 해시태그 (+ 링크). 넘치면 해시태그 → 본문 끝 순으로 버린다(링크 자리는 남긴다).
 *   linkMode 없음(옛 메타 copy_v≠2 · 옛 호출) = 종전 그대로 — 본문에 유튜브 링크 · link_mode NULL.
 *   linkMode 있음(copy_v 2 메타 — §4.6·§4.7) = 본문에 링크를 저장하지 않는다:
 *     body  → link_url 만(보낼 때 composeText 가 본문과 해시태그 사이에 붙인다 — 자리는 여기서 남겨 둔다)
 *     reply → link_url + first_comment(«영상은 여기에서도 볼 수 있어요.\n<유튜브>») · none → 링크 없음
 *     threads 해시태그는 #PlanQ 고정을 빼고 주제 태그 1개(지시 4-4).
 */
function snsBody(provider, meta, youtubeId, variant, { linkMode, featureKey } = {}) {
  const raw = meta && meta.sns && meta.sns[provider];
  if (!raw) return null;
  const ch = channelOf(provider);
  // 링크 = 그 기능 도움말 + utm(F5 S1) · 기능 목록 밖 영상은 종전대로 유튜브 주소
  const guide = featureKey ? guideUrlFor(featureKey, provider, { medium: 'social' }) : null;
  const link = guide || (variant === 'short' ? `https://youtube.com/shorts/${youtubeId}` : watchUrl(youtubeId));
  const replyText = guide ? VIDEO_GUIDE_REPLY_TEXT : VIDEO_REPLY_TEXT;
  const body = stripTrailingHashtags(raw);
  const max = (ch && ch.maxChars) || 500;
  if (linkMode === undefined) {
    const tags = toHashtags(meta.tags).slice(0, HASHTAG_COUNT[provider] || 0);
    if (provider === 'instagram' || !ch) return { body: fitWithTags({ body, tags, max }), link_url: null };   // 인스타그램은 링크를 누를 수 없다
    return { body: fitWithTags({ body, link, tags, max }), link_url: link };
  }
  const tags = toHashtags(meta.tags, { brand: provider !== 'threads' }).slice(0, HASHTAG_COUNT[provider] || 0);
  if (linkMode === 'body' && ch) {
    // 링크 자리까지 재서 맞춘 뒤 링크 줄만 뺀다(보낼 때 같은 자리에 다시 들어간다 — 상한을 넘지 않게)
    const fitted = fitWithTags({ body, link, tags, max });
    return { body: fitted.replace(`\n\n${link}`, '').replace(link, '').trim(), link_url: link, link_mode: 'body', first_comment: null };
  }
  if (linkMode === 'reply') return { body: fitWithTags({ body, tags, max }), link_url: link, link_mode: 'reply', first_comment: `${replyText}\n${link}` };
  return { body: fitWithTags({ body, tags, max }), link_url: null, link_mode: 'none', first_comment: null };
}

/** 영상 게시물 링크 위치 — §4.6 표 한 함수(linkModeFor)에 «그 자리의 영상 게시물 중 reply·none 수» 를 넣는다 */
async function videoLinkMode(provider, account, t) {
  const nth = await SocialPost.count({ where: { provider, lang: 'ko', marketing_video_id: { [Op.ne]: null }, link_mode: { [Op.in]: ['reply', 'none'] }, status: { [Op.ne]: 'canceled' } }, transaction: t });
  return require('../social/socialDraftSave').linkModeFor({ provider, lang: 'ko', account: account || null, hasEnPage: true, nth });
}

async function ensureVideoCategory(t) {
  const c = await HelpCategory.findOne({ where: { slug: VIDEO_HELP_CATEGORY }, transaction: t });
  if (!c) throw Object.assign(new Error('x'), { code: 'videos_category_missing', status: 500 });   // migrate-marketing-videos 먼저
  return c;
}

/** 설명 영상 → 블로그 자동 글(영상 1편 = 글 1편). 이미 있으면 다시 공개 */
async function upsertBlogPost(p, mv, meta, t) {
  const f = FC.byKey[p.feature_key];
  if (!f) return null;
  const cat = await ensureVideoCategory(t);
  const slug = `video-${p.feature_key}`;
  const summaryKo = (meta && meta.summary_ko) || mv.title_ko;
  const summaryEn = (meta && meta.summary_en) || null;
  // 본문 = 요약 + 유튜브 설명(주소 줄 뺀) — featureCatalog.brief 는 대본용 지시문 말투라 싣지 않는다
  const descLines = String((meta && meta.description) || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^https?:\/\//.test(l) && l !== summaryKo);
  const bodyKo = [{ type: 'text', text: summaryKo }, ...(descLines.length ? [{ type: 'text', text: descLines.join('\n') }] : [])];
  const bodyEn = summaryEn ? [{ type: 'text', text: summaryEn }] : null;
  const fields = {
    category_id: cat.id, title_ko: mv.title_ko.slice(0, 160), title_en: (mv.title_en || f.en).slice(0, 160),
    summary_ko: summaryKo.slice(0, 400), summary_en: summaryEn ? summaryEn.slice(0, 400) : null,
    body_ko: bodyKo, body_en: bodyEn, visibility: 'public', is_published: true,
    blog_category: BLOG_CATEGORY, blog_published_at: mv.published_at, marketing_video_id: mv.id, feature_keys: [p.feature_key],
  };
  const had = await HelpArticle.findOne({ where: { slug }, transaction: t });
  if (had) { await had.update(fields, { transaction: t }); return had; }
  return HelpArticle.create({ slug, ...fields }, { transaction: t });
}

/**
 * 교체 발행(§22-E) — 공개된 행의 유튜브 id 만 바꾼다. published_at·자리·제목·블로그 글은 그대로, SNS 게시물은 만들지 않는다.
 *   옛 요청은 보관(발행 취소 아님 — 공개가 끊기지 않는다). 옛 유튜브 영상은 그대로 남는다(이미 나간 글의 링크).
 */
async function replaceIn({ p, rep, youtube_video_id, ytPost, seconds, now }, userId, t) {
  if (rep.problem) throw Object.assign(new Error('x'), { code: rep.problem, status: 409 });
  const { old, mv } = rep;
  const oldYoutube = mv.youtube_video_id;
  await mv.update({ youtube_video_id, video_project_id: p.id, duration_seconds: seconds, prev_youtube_video_id: oldYoutube, replaced_at: now }, { transaction: t });
  await T.move(old, 'archived', { reason: 'replaced', userId }, t);
  await T.move(p, 'published', { reason: 'replace', userId, patch: { youtube_url: watchUrl(youtube_video_id), youtube_video_id } }, t);
  if (ytPost && ytPost.status === 'sent' && ytPost.external_post_id === youtube_video_id) {
    await ST.noteFollowUp(ytPost.id, 'done', `replaced:${mv.id}`, { patch: { marketing_video_id: mv.id }, t });
  }
  await writeAudit({ userId, businessId: null, action: 'video.replace', targetType: 'marketing_video', targetId: mv.id, oldValue: { youtube_video_id: oldYoutube, video_project_id: old.id }, newValue: { youtube_video_id, video_project_id: p.id } }, { transaction: t });
  // 옛 영상을 채널에서 어떻게 둘지는 사람이 정한다(유튜브 고치기 권한 없음) — 바로 여는 주소를 알린다
  t.afterCommit(() => notifyAdmins('[영상] 새 영상으로 바꿨습니다', `«${mv.title_ko}» — 도움말·랜딩·블로그가 새 영상을 보여 줍니다. 옛 영상은 유튜브에 그대로 있습니다: https://studio.youtube.com/video/${oldYoutube}/edit`));
  return { project_id: p.id, marketing_video_id: mv.id, youtube_video_id, replaced: { project_id: old.id, youtube_video_id: oldYoutube }, blog_slug: null, sns: [] };
}

/** 한 편 발행 — 트랜잭션 하나. 미리보기와 같은 검사를 잠금 안에서 다시 한다. */
async function publishOne({ project_id, youtube_video_id }, userId) {
  return sequelize.transaction(async (t) => {
    const p = await T.lockProject(project_id, t);
    if (p.status !== 'awaiting_link') throw Object.assign(new Error('x'), { code: `status_${p.status}`, status: 409 });
    if (await MarketingVideo.findOne({ where: { youtube_video_id }, transaction: t, lock: t.LOCK.UPDATE })) throw Object.assign(new Error('x'), { code: 'duplicate_link', status: 409 });
    // 유튜브 자동 올리기와의 충돌(SNS_AUTOPILOT §2.6) — 올리는 중이면 409 · 아직 안 올렸으면 취소 · 올렸고 같은 id 면 «발행됨» 으로
    const ytPost = await SocialPost.findOne({ where: { video_project_id: p.id, provider: 'youtube' }, order: [['angle', 'DESC']], transaction: t, lock: t.LOCK.UPDATE });
    if (ytPost && ytPost.status === 'sending') throw Object.assign(new Error('x'), { code: 'youtube_uploading', status: 409 });
    if (ytPost && ['draft', 'approved', 'scheduled'].includes(ytPost.status)) await ST.cancelYoutubeUpload(ytPost, userId, t);
    const v = p.approved_version_id ? await VideoVersion.findByPk(p.approved_version_id, { transaction: t }) : null;
    const meta = p.youtube_meta || {};
    const f = p.feature_key ? FC.byKey[p.feature_key] : null;
    const aspect = p.variant === 'short' ? 'portrait' : 'landscape';
    const now = new Date();
    const rep = await remake.replacement(p, { t, lock: true });
    if (rep) return replaceIn({ p, rep, youtube_video_id, ytPost, seconds: outputsSeconds(v, aspect), now }, userId, t);
    const fields = {
      title_ko: String((f ? `${f.ko}${p.variant === 'short' ? ' (쇼츠)' : ''}` : p.title) || p.title).slice(0, 200),
      title_en: meta.title_en || (f ? f.en : null),
      summary_ko: meta.summary_ko || null, summary_en: meta.summary_en || null,
      youtube_video_id, aspect, feature_key: p.feature_key || null, variant: p.variant || null,
      video_project_id: p.id, published: true, published_at: now, duration_seconds: outputsSeconds(v, aspect), created_by: userId,
    };
    // 발행 취소 뒤 다시 발행하면 같은 행을 다시 쓴다(video_project_id UNIQUE) — 자리는 취소 때 비웠다
    const prev = await MarketingVideo.findOne({ where: { video_project_id: p.id }, transaction: t, lock: t.LOCK.UPDATE });
    const mv = prev ? await prev.update(fields, { transaction: t }) : await MarketingVideo.create({ ...fields, placement: null }, { transaction: t });
    // SNS 게시물 각도 — 같은 영상의 앞 발행 게시물(취소됨·보낸 것)은 기록으로 두고 새 각도로 만든다(UNIQUE mv·provider·angle)
    const lastAngle = prev ? (await SocialPost.max('angle', { where: { marketing_video_id: mv.id }, transaction: t })) || 0 : 0;
    await T.move(p, 'published', { reason: 'link', userId, patch: { youtube_url: watchUrl(youtube_video_id), youtube_video_id } }, t);
    const blog = p.variant === 'explainer' && f ? await upsertBlogPost(p, mv, meta, t) : null;
    // SNS — 채널마다 draft · 계정이 연결된 채널만 발행 의사로 승인(본문 검사 통과 시)
    const accounts = await SocialAccount.findAll({ where: { status: 'active', lang: 'ko' }, transaction: t });
    const accOf = Object.fromEntries(accounts.map((a) => [a.provider, a]));
    const rows = [];
    // 글 판 2 메타(copy_v 2)만 링크 위치를 적는다(§4.7) — 옛 메타는 종전대로(본문 링크 · link_mode NULL)
    const v2 = meta.copy_v === 2;
    for (const { provider: prov, aspect: chAspect } of await channelsForPublish(p, v)) {
      const linkMode = v2 ? await videoLinkMode(prov, accOf[prov], t) : undefined;
      const b = snsBody(prov, meta, youtube_video_id, p.variant, { linkMode, featureKey: p.feature_key || null });
      rows.push({
        article_id: null, marketing_video_id: mv.id, account_id: accOf[prov] ? accOf[prov].id : null, provider: prov, lang: 'ko', angle: lastAngle + 1, kind: 'video',
        body: b ? b.body : '', link_url: b ? b.link_url : null,
        ...(v2 && b ? { link_mode: b.link_mode, first_comment: b.first_comment } : {}),
        media: { aspect: chAspect, video_project_id: p.id, version_id: p.approved_version_id },
      });
    }
    const posts = await ST.createDraftsIn(rows, userId, t);
    const sns = [];
    for (const post of posts) {
      if (!accOf[post.provider]) { sns.push({ provider: post.provider, status: 'draft', reason: 'not_connected' }); continue; }
      const r = await ST.approveByPublishIntent(post.id, userId, youtube_video_id, t);
      sns.push({ provider: post.provider, status: r.ok ? 'approved' : 'draft', reason: r.ok ? null : r.reason });
    }
    if (ytPost && ytPost.status === 'sent' && ytPost.external_post_id === youtube_video_id) {
      await ST.noteFollowUp(ytPost.id, 'done', `published:${mv.id}`, { patch: { marketing_video_id: mv.id }, t });
    }
    await writeAudit({ userId, businessId: null, action: 'video.publish', targetType: 'video_project', targetId: p.id, newValue: { youtube_video_id, marketing_video_id: mv.id, blog_article_id: blog ? blog.id : null, sns } }, { transaction: t });
    return { project_id: p.id, marketing_video_id: mv.id, youtube_video_id, blog_slug: blog ? blog.slug : null, sns };
  });
}

/** 발행 취소 시 같은 트랜잭션 안에서 — 공개 내림 · 링크·자리 놓기 · 블로그 글 비공개 · 미발송 SNS 취소(sent 는 그대로) */
async function unpublishInTx(projectId, userId, t) {
  const mv = await MarketingVideo.findOne({ where: { video_project_id: projectId }, transaction: t, lock: t.LOCK.UPDATE });
  if (!mv) return null;
  const youtubeId = mv.youtube_video_id;
  // 링크·자리를 놓는다 — 같은 링크를 다른 요청에, 이 요청은 새 링크로 다시 발행할 수 있게(Fable 완료 검증 차단 2)
  await mv.update({ published: false, youtube_video_id: null, placement: null }, { transaction: t });
  await HelpArticle.update({ is_published: false, blog_published_at: null }, { where: { marketing_video_id: mv.id }, transaction: t });
  const canceled = await ST.cancelForVideo(mv.id, userId, t);
  return { marketing_video_id: mv.id, youtube_video_id: youtubeId, canceled };
}

module.exports = { parseYoutubeId, oembedCheck, publishedWhere, publicView, videoJsonLd, previewPublish, publishOne, unpublishInTx, snsBody, videoLinkMode, VIDEO_REPLY_TEXT, VIDEO_GUIDE_REPLY_TEXT, CHANNELS_BY_VARIANT, channelsForPublish, thumbUrl, embedUrl, watchUrl };
