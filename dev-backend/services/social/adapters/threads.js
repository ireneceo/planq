// Threads 어댑터 — 컨테이너 생성 → 상태 FINISHED 폴링 → threads_publish → permalink.
//   출처(2026-12-06 확인):
//     게시  https://developers.facebook.com/docs/threads/posts  (POST /{user}/threads media_type TEXT|IMAGE|VIDEO · POST /{user}/threads_publish creation_id)
//     상태  https://developers.facebook.com/docs/threads/troubleshooting  (GET /{container}?fields=status,error_message — FINISHED·IN_PROGRESS·ERROR·EXPIRED·PUBLISHED)
//     링크  https://developers.facebook.com/docs/threads/threads-media  (fields=permalink)
//   이미지·영상은 공개 주소(image_url·video_url)로 Threads 가 가져간다 → 공개 미디어 주소 필요. 본문 500자.
const { request } = require('../socialHttp');
const { HOSTS, THREADS_VER } = require('../socialProviders');
const { composeText, pollUntil } = require('./common');

async function publish({ account, post, media, accessToken, onProgress, opts = {} }) {
  const base = `${HOSTS.threadsGraph}/${THREADS_VER}`;
  const uid = encodeURIComponent(account.external_id);
  const text = composeText(post);
  const form = { access_token: accessToken, text };
  if (media.type === 'video') Object.assign(form, { media_type: 'VIDEO', video_url: media.url });
  else if (media.type === 'image') Object.assign(form, { media_type: 'IMAGE', image_url: media.url });
  else form.media_type = 'TEXT';
  const c = (await request('POST', `${base}/${uid}/threads`, { form, step: 'container' })).body;
  const containerId = String(c.id);
  if (onProgress) await onProgress({ step: 'container', container_id: containerId });
  await pollUntil(async () => {
    const s = (await request('GET', `${base}/${encodeURIComponent(containerId)}`, { query: { fields: 'status,error_message', access_token: accessToken }, step: 'status' })).body;
    if (s.status === 'FINISHED') return 'done';
    if (s.status === 'ERROR' || s.status === 'EXPIRED') return { error: `container_${s.status.toLowerCase()}${s.error_message ? `: ${s.error_message}` : ''}` };
    return 'wait';
  }, { intervalMs: opts.pollMs ?? (media.type === 'video' ? 30_000 : 10_000), maxTries: opts.pollMax ?? 10, step: 'status', onTick: onProgress ? () => onProgress({ step: 'poll' }) : null });
  const p = (await request('POST', `${base}/${uid}/threads_publish`, { form: { creation_id: containerId, access_token: accessToken }, step: 'publish' })).body;
  const id = String(p.id);
  let url = null;
  try { url = (await request('GET', `${base}/${encodeURIComponent(id)}`, { query: { fields: 'permalink', access_token: accessToken }, step: 'permalink' })).body.permalink || null; } catch { /* 게시는 됐다 — 주소만 못 읽음 */ }
  return { external_post_id: id, external_url: url };
}

// commitSteps — 이 호출이 성공하면 게시물이 밖에 보인다(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2)
module.exports = { publish, provider: 'threads', supports: ['text', 'image', 'video'], commitSteps: ['publish'] };
