// 옛 카드(v1 — 그림에 «n / total» 이 구워진 것)를 두 벌(v2)로 다시 찍기 (docs/SNS_LANG_CAROUSEL_DESIGN.md §3.1).
//   한 장으로 나가는 게시물(이미지 채널·캐러셀을 못 받는 채널·카드 1장)에 옛 카드가 있으면 «1 / 4» 가 찍힌 그림이 나간다 →
//   승인 라우트가 승인 **전에** 여기서 다시 찍는다(draft 에서만 · 전이 문 socialTransition.replaceMedia).
//   이미 승인돼 줄 서 있던 옛 행은 발송 직전 재검사가 card_rerender_needed 로 멈춘다 — cron 안에서 브라우저 렌더를 하지 않는다.
const { channelOf } = require('./channels');
const { hasLegacyCards } = require('./socialMedia');
const { renderCards } = require('./cardRender');
const T = require('./socialTransition');

/** 이 게시물은 카드 «한 장» 으로 나가는가 — 캐러셀을 받는 채널 ∧ kind carousel ∧ 2장 이상이 아니면 한 장 */
function sendsSingle(post) {
  const n = Array.isArray(post.media) ? post.media.length : 0;
  if (!n) return false;
  const ch = channelOf(post.provider) || {};
  return !(ch.carousel && post.kind === 'carousel' && n >= 2);
}

/** 한 장으로 나가는데 옛 카드라 다시 찍어야 하는가 */
function needsRerender(post) {
  return post.kind !== 'video' && sendsSingle(post) && hasLegacyCards(post);
}

/**
 * 옛 카드를 v2 로 다시 찍어 게시물 media 를 바꾼다. 필요 없으면 그대로 돌려준다.
 * @returns {{post} | {error:'card_missing'|'text_overflow', overflow?}}
 */
async function ensureVariants(post, userId) {
  if (!needsRerender(post)) return { post };
  const cards = post.media.map((m) => m && m.card).filter(Boolean);
  if (cards.length !== post.media.length) return { error: 'card_missing' };
  const r = await renderCards(cards, 'feed', { lang: post.lang || 'ko' });
  if (r.overflow) return { error: 'text_overflow', overflow: r.overflow };
  return { post: await T.replaceMedia(post.id, r.media, userId) };
}

module.exports = { sendsSingle, needsRerender, ensureVariants };
