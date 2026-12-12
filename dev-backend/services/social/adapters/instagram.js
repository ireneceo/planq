// Instagram 어댑터 (Instagram 로그인 · graph.instagram.com) — 컨테이너 → status_code FINISHED 폴링 → media_publish → permalink.
//   출처(2026-12-06 확인): https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/content-publishing
//     POST /{ig}/media image_url(JPEG 만)·caption | media_type=REELS·video_url · GET /{container}?fields=status_code · POST /{ig}/media_publish creation_id
//     계정당 24시간 100건(API 게시) 한도 — 우리 하루 몫(1~5)이 훨씬 낮다.
//   글만(text)은 Instagram 이 받지 않는다 → 실패(text_not_supported). 이미지는 카드의 JPEG 본(media.jpg)을 쓴다(SNS 설계 §11 비차단 4).
const { request, SocialApiError } = require('../socialHttp');
const { HOSTS, META_VER } = require('../socialProviders');
const { composeText, pollUntil } = require('./common');

async function publish({ account, post, media, accessToken, onProgress, opts = {} }) {
  if (media.type === 'text') throw new SocialApiError('text_not_supported', { step: 'compose' });
  const base = `${HOSTS.igGraph}/${META_VER}`;
  const ig = encodeURIComponent(account.external_id);
  const caption = composeText(post);
  const form = { access_token: accessToken, caption };
  if (media.type === 'video') Object.assign(form, { media_type: 'REELS', video_url: media.url });
  else Object.assign(form, { image_url: media.url });
  const c = (await request('POST', `${base}/${ig}/media`, { form, step: 'container' })).body;
  const containerId = String(c.id);
  if (onProgress) await onProgress({ step: 'container', container_id: containerId });
  await pollUntil(async () => {
    const s = (await request('GET', `${base}/${encodeURIComponent(containerId)}`, { query: { fields: 'status_code', access_token: accessToken }, step: 'status' })).body;
    if (s.status_code === 'FINISHED') return 'done';
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') return { error: `container_${s.status_code.toLowerCase()}` };
    return 'wait';
  }, { intervalMs: opts.pollMs ?? (media.type === 'video' ? 30_000 : 10_000), maxTries: opts.pollMax ?? 10, step: 'status', onTick: onProgress ? () => onProgress({ step: 'poll' }) : null });
  const p = (await request('POST', `${base}/${ig}/media_publish`, { form: { creation_id: containerId, access_token: accessToken }, step: 'publish' })).body;
  const id = String(p.id);
  let url = null;
  try { url = (await request('GET', `${base}/${encodeURIComponent(id)}`, { query: { fields: 'permalink', access_token: accessToken }, step: 'permalink' })).body.permalink || null; } catch { /* 게시는 됐다 */ }
  return { external_post_id: id, external_url: url };
}

// commitSteps — 이 호출이 성공하면 게시물이 밖에 보인다(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2)
module.exports = { publish, provider: 'instagram', supports: ['image', 'video'], imageFormat: 'jpg', commitSteps: ['publish'] };
