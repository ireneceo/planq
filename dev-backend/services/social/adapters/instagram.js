// Instagram 어댑터 (비즈니스용 Facebook 로그인 · graph.facebook.com — 페이지 토큰 · SNS_LANG_CAROUSEL §1.1) — 컨테이너 → status_code FINISHED 폴링 → media_publish → permalink.
//   출처(2026-12-06 확인): https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/content-publishing
//     POST /{ig}/media image_url(JPEG 만)·caption | media_type=REELS·video_url · GET /{container}?fields=status_code · POST /{ig}/media_publish creation_id
//     계정당 24시간 100건(API 게시) 한도 — 우리 하루 몫(1~5)이 훨씬 낮다.
//     캐러셀: 낱장 is_carousel_item=true(JPEG) → media_type=CAROUSEL · children 쉼표 · caption 은 캐러셀 컨테이너에(최대 10장).
//   글만(text)은 Instagram 이 받지 않는다 → 실패(text_not_supported). 이미지는 카드의 JPEG 본(media.jpg)을 쓴다(SNS 설계 §11 비차단 4).
const { request, SocialApiError } = require('../socialHttp');
const { HOSTS, META_VER } = require('../socialProviders');
const { composeText, pollUntil } = require('./common');

const MAX_CAROUSEL = 10;   // 문서: 캐러셀 최대 10장

async function container(ctx, form, { step, statusStep, video = false }) {
  const { base, ig, accessToken, onProgress, opts } = ctx;
  const c = (await request('POST', `${base}/${ig}/media`, { form: { access_token: accessToken, ...form }, step })).body;
  const id = String(c.id);
  if (onProgress) await onProgress({ step, container_id: id });
  await pollUntil(async () => {
    const s = (await request('GET', `${base}/${encodeURIComponent(id)}`, { query: { fields: 'status_code', access_token: accessToken }, step: statusStep })).body;
    if (s.status_code === 'FINISHED') return 'done';
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') return { error: `container_${s.status_code.toLowerCase()}` };
    return 'wait';
  }, { intervalMs: opts.pollMs ?? (video ? 30_000 : 10_000), maxTries: opts.pollMax ?? 10, step: statusStep, onTick: onProgress ? () => onProgress({ step: 'poll' }) : null });
  return id;
}

async function publish({ account, post, media, accessToken, onProgress, opts = {} }) {
  if (media.type === 'text') throw new SocialApiError('text_not_supported', { step: 'compose' });
  const ctx = { base: `${HOSTS.fbGraph}/${META_VER}`, ig: encodeURIComponent(account.external_id), accessToken, onProgress, opts };
  const caption = composeText(post);
  let containerId;
  let mediaCount = null;
  if (media.type === 'carousel') {
    const children = [];
    const items = media.items.slice(0, MAX_CAROUSEL);
    mediaCount = items.length;
    for (const it of items) children.push(await container(ctx, { image_url: it.url, is_carousel_item: 'true' }, { step: 'item', statusStep: 'item_status' }));
    containerId = await container(ctx, { media_type: 'CAROUSEL', children: children.join(','), caption }, { step: 'container', statusStep: 'status' });
  } else if (media.type === 'video') {
    containerId = await container(ctx, { caption, media_type: 'REELS', video_url: media.url }, { step: 'container', statusStep: 'status', video: true });
  } else {
    containerId = await container(ctx, { caption, image_url: media.url }, { step: 'container', statusStep: 'status' });
  }
  const p = (await request('POST', `${ctx.base}/${ctx.ig}/media_publish`, { form: { creation_id: containerId, access_token: accessToken }, step: 'publish' })).body;
  const id = String(p.id);
  let url = null;
  try { url = (await request('GET', `${ctx.base}/${encodeURIComponent(id)}`, { query: { fields: 'permalink', access_token: accessToken }, step: 'permalink' })).body.permalink || null; } catch { /* 게시는 됐다 */ }
  // media_count = 실제로 나간 장수(캐러셀은 최대 10장 — 원장 sent_media_count 가 이 값을 적는다)
  return { external_post_id: id, external_url: url, ...(mediaCount != null ? { media_count: mediaCount } : {}) };
}

// commitSteps — 이 호출이 성공하면 게시물이 밖에 보인다(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2) · 첫 댓글 링크는 달지 않는다(눌리지 않음 — §4.6)
module.exports = { publish, provider: 'instagram', supports: ['image', 'video', 'carousel'], imageFormat: 'jpg', commitSteps: ['publish'] };
