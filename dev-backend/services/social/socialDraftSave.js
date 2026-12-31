// 소재 만들기 저장 — 판 2 초안 → 카드 두 벌 렌더 → 링크 위치(link_mode) · 해시태그 → social_draft_sets 1행 + 채널별 draft 게시물
//   (docs/SNS_LANG_CAROUSEL_DESIGN.md §4.1 ⑥ · §4.6). 라우트 POST /api/admin/social/articles/:id/drafts 가 부른다.
//   ★ 본문에는 링크를 저장하지 않는다 — body 모드는 보낼 때 adapters/common.composeText 가 붙인다 · reply 는 first_comment 로 · none 은 link_url NULL.
//   ★ 해시태그는 서버가 붙인다(LLM 은 tags 만) — hashtags.articleTags · #PlanQ 강제 없음.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { SocialAccount, SocialPost, SocialDraftSet } = require('../../models');
const { channelOf, linkUrlFor } = require('./channels');
const { articleTags, fitWithTags } = require('./hashtags');
const { renderCards } = require('./cardRender');
const { draftForArticle } = require('./socialDraft');
const { hasEnArticle } = require('../seoArtifactsEn');
const { blocksToParagraphs } = require('../seoArtifacts');
const T = require('./socialTransition');

// 첫 답글 앞 문장 — 영어만. 한국어는 상담 신청 주소 한 줄만(D150 — 없는 문장을 지어내지 않는다)
const REPLY_TEXT = { en: 'Full write-up here:' };

/** 자리(provider, lang)의 active 계정 — 없으면 null(새 계정 모드 켜짐 · 답글 권한 모름으로 본다) */
async function slotAccount(provider, lang) {
  return SocialAccount.findOne({ where: { provider, lang, status: 'active' }, order: [['id', 'ASC']] });
}

/** 이 채널이 첫 답글을 달 수 있는가 — 채널이 받고(replyLink) ∧ 어댑터에 reply 가 있고 ∧ 그 자리 권한이 거절(0)이 아님 */
function canReply(provider, account) {
  const ch = channelOf(provider) || {};
  const adapter = require('./adapters')[provider];
  return !!(ch.replyLink && adapter && typeof adapter.reply === 'function' && !(account && account.reply_ok === false));
}

/**
 * 링크 위치 — §4.6 표 한 함수.
 * @param {{provider, lang, account, hasEnPage, nth}} o — nth = 그 자리에서 link_mode IN (reply, none) 이고 취소 안 된 게시물 수
 */
function linkModeFor({ provider, lang, account, hasEnPage, nth }) {
  if (lang === 'en' && !hasEnPage) return 'none';            // 영어 글이 한국어 페이지로 보내지 않는다
  if (provider === 'instagram') return 'none';               // 링크가 안 눌린다 · «프로필 링크» 문구도 없음
  if (!['threads', 'linkedin'].includes(provider)) return 'body';   // facebook·naver·kakao — 지금대로
  const newAcct = account ? account.new_account_mode !== false : true;
  const reply = canReply(provider, account);
  if (newAcct) return reply ? (nth % 3 === 2 ? 'none' : 'reply') : 'none';   // 답글·답글·없음
  if (provider === 'linkedin') return reply ? 'reply' : 'none';            // 링크드인은 본문 링크가 도달을 깎는다
  return 'body';
}

async function nthInSlot(provider, lang) {
  return SocialPost.count({ where: { provider, lang, link_mode: { [Op.in]: ['reply', 'none'] }, status: { [Op.ne]: 'canceled' }, article_id: { [Op.ne]: null } } });
}

/** 본문 + 해시태그(저장본) · 링크 칸 */
function composePost(provider, body, { slug, lang, linkMode, tags }) {
  const ch = channelOf(provider) || {};
  const link = linkMode === 'none' ? null : linkUrlFor(slug, provider, lang);
  // body 모드는 보낼 때 링크가 붙는다 — 상한 안에 들도록 그 자리를 비워 둔다
  const room = Math.max(1, (ch.maxChars || 5000) - (linkMode === 'body' && link ? link.length + 2 : 0));
  return {
    body: fitWithTags({ body, tags: articleTags(tags, provider, lang), max: room }),
    link_url: link,
    first_comment: linkMode === 'reply' && link ? [REPLY_TEXT[lang], link].filter(Boolean).join('\n') : null,
  };
}

/** 원문에 영어 페이지가 있는가(seoArtifacts 의 enOk 와 같은 술어) */
const hasEnPageOf = (article) => hasEnArticle(article, blocksToParagraphs);

/**
 * @returns {{ok:true, set, posts, draft} | {ok:false, reason, status, overflow?}}
 */
async function createFromArticle(article, { lang = 'ko', userId, supplied = null, supply = null }) {
  const L = lang === 'en' ? 'en' : 'ko';
  const { channelsFor, draftFromSupplied } = require('./socialDraft');
  const accounts = {};
  const newAccount = {};
  for (const p of channelsFor(L)) {
    accounts[p] = await slotAccount(p, L);
    newAccount[p] = accounts[p] ? accounts[p].new_account_mode !== false : true;
  }
  // supplied = 상황판이 써 온 초안(LLM 없이 같은 정리·검사) · supply = {keyId, ref} — 만든 열쇠·다시 돌려도 1벌(SNS_MARKETING_STRATEGY F3·F5)
  const d = supplied ? draftFromSupplied(article, supplied, { lang: L, newAccount }) : await draftForArticle(article, { lang: L, newAccount });
  if (!d.ok) return { ok: false, reason: d.reason, status: supplied ? 400 : 502 };
  const r = await renderCards(d.cards, 'feed', { lang: L });
  if (r.overflow) return { ok: false, reason: 'text_overflow', status: 422, overflow: r.overflow };
  const media = r.media;
  const hasEnPage = hasEnPageOf(article);

  const channelsMeta = {};
  const rows = [];
  for (const [provider, c] of Object.entries(d.channels)) {
    const ch = channelOf(provider);
    const linkMode = linkModeFor({ provider, lang: L, account: accounts[provider], hasEnPage, nth: await nthInSlot(provider, L) });
    const composed = composePost(provider, c.body, { slug: article.slug, lang: L, linkMode, tags: d.tags });
    channelsMeta[provider] = { hook_index: c.hook_index, link_mode: linkMode, new_account: !!newAccount[provider] };
    rows.push({
      article_id: article.id, account_id: null, provider, lang: L,
      kind: ch.kind === 'image' ? 'image' : (media.length > 1 ? 'carousel' : 'image'),
      body: composed.body, first_comment: composed.first_comment, link_url: composed.link_url, link_mode: linkMode,
      media: ch.kind === 'image' ? media.slice(0, 1) : media,
      ...(supply ? { supply_key_id: supply.keyId, supply_ref: `${supply.ref}:${provider}`.slice(0, 120) } : {}),
    });
  }

  const out = await sequelize.transaction(async (t) => {
    // angle = 그 글·그 언어의 최대 + 1 (세트 표와 게시물 둘 다 본다 — 옛 판 1 게시물은 세트가 없다)
    const maxPost = (await SocialPost.max('angle', { where: { article_id: article.id, lang: L }, transaction: t })) || 0;
    const maxSet = (await SocialDraftSet.max('angle', { where: { article_id: article.id, lang: L }, transaction: t })) || 0;
    const angle = Math.max(maxPost, maxSet) + 1;
    const set = await SocialDraftSet.create({
      article_id: article.id, lang: L, angle, hooks: d.hooks, channels: channelsMeta, tags: d.tags,
      self_check: d.self_check, prompt_version: d.prompt_version, created_by: userId,
    }, { transaction: t });
    const posts = await T.createDraftsIn(rows.map((x) => ({ ...x, angle })), userId, t);
    return { set, posts };
  });
  return { ok: true, ...out, draft: d };
}

module.exports = { createFromArticle, linkModeFor, composePost, canReply, hasEnPageOf, REPLY_TEXT };
