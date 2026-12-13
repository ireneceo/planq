// 카드 미디어 고르기 + 캐러셀 실패 → 순번 없는 1장 대체 (docs/SNS_LANG_CAROUSEL_DESIGN.md §3.2·§3.4).
//   여러 장 = kind carousel ∧ 어댑터 supports 'carousel' ∧ 카드 ≥ 2 → 순번 본 N장 + 대체용 순번 없는 0번.
//   그 밖(이미지 채널·facebook) → 순번 없는 0번 1장. 옛 v1 카드(순번이 구워짐)를 1장으로 보내야 하면 card_rerender_needed(승인 때 다시 그린다).
//   대체는 분류가 'final'(공급자가 거절했고 밖에 아무것도 안 생겼다) ∧ 토큰 정상 ∧ 본문 문제 아님일 때만. 'unknown'·'retry' 에서는 절대 안 한다(두 번 게시).
const media = require('./socialMedia');
const retry = require('./socialRetry');
const T = require('./socialTransition');

const cards = (post) => (Array.isArray(post.media) ? post.media : []);
const altOf = (m) => {
  const c = (m && m.card) || {};
  return String(c.headline || c.title || c.caption || '').slice(0, 120);
};

/** 카드 i 하나 → {url?, file} | {fail} */
async function one(post, adapter, i, numbered, fmt) {
  const file = await media.fileFor(post, { type: 'image', index: i, fmt, numbered });
  if (!file) return { fail: numbered || media.cardPath(cards(post)[i], { fmt, numbered: true }) == null ? (fmt === 'jpg' ? 'jpg_missing' : 'media_missing') : 'card_rerender_needed' };
  if (adapter.needsFile) return { file };
  const issued = await media.issue(post, { type: 'image', index: i, fmt, numbered });
  return issued ? { url: issued.url, file } : { fail: 'media_missing' };
}

/** 이미지·캐러셀 게시물의 미디어 — {type:'carousel', items, single} | {type:'image', url?, file} | {fail} */
async function buildCardMedia(post, adapter) {
  const list = cards(post);
  const fmt = adapter.imageFormat === 'jpg' ? 'jpg' : 'png';
  const many = post.kind === 'carousel' && list.length >= 2 && Array.isArray(adapter.supports) && adapter.supports.includes('carousel');
  // 1장으로 나갈 것 — 순번 없는 본. v1(옛 카드)은 순번 없는 본이 없다 → card_rerender_needed
  const singleRef = list[0] && media.cardPath(list[0], { fmt, numbered: false });
  if (!many) {
    if (list[0] && list[0].v !== 2 && !singleRef) return { fail: 'card_rerender_needed' };
    const s = await one(post, adapter, 0, false, fmt);
    return s.fail ? s : { type: 'image', ...s };
  }
  const items = [];
  for (let i = 0; i < list.length; i += 1) {
    const it = await one(post, adapter, i, true, fmt);
    if (it.fail) return it;
    items.push({ ...it, alt: altOf(list[i]) });
  }
  // 대체용 1장 — 없으면(옛 카드) 대체 없이 캐러셀만
  let single = null;
  if (singleRef) { const s = await one(post, adapter, 0, false, fmt); if (!s.fail) single = s; }
  return { type: 'carousel', items, single };
}

/**
 * 어댑터 publish 를 부르고, 캐러셀이 «확실히 거절» 됐을 때만 순번 없는 1장으로 한 번 더.
 * @returns {{r, mediaCount}} — r = 어댑터 반환. 대체 발송이 또 실패하면 그 오류를 던진다(평소 분류).
 */
async function publishWithFallback(adapter, args) {
  const m = args.media;
  if (!m || m.type !== 'carousel') {
    const r = await adapter.publish(args);
    return { r, mediaCount: m && m.type === 'image' ? 1 : (m && m.type === 'video' ? 1 : 0) };
  }
  try {
    const r = await adapter.publish(args);
    // 어댑터가 장수를 잘랐으면(인스타그램 10장) 그 수 — 원장엔 실제로 나간 장수
    return { r, mediaCount: r && Number.isInteger(r.media_count) ? r.media_count : m.items.length };
  } catch (e) {
    const kind = retry.classify(e, adapter);
    if (kind !== 'final' || (e && e.tokenInvalid) || (e && e.step === 'compose') || !m.single) throw e;
    await T.noteEvent(args.post.id, 'carousel_fallback', `${e.step ? `${e.step}: ` : ''}${e.message || 'error'}`.slice(0, 300));
    const r = await adapter.publish({ ...args, media: { type: 'image', ...m.single } });
    return { r, mediaCount: 1 };
  }
}

module.exports = { buildCardMedia, publishWithFallback };
