// Threads 어댑터 — 컨테이너 생성 → 상태 FINISHED 폴링 → threads_publish → permalink.
//   출처(2026-12-06 확인):
//     게시  https://developers.facebook.com/docs/threads/posts  (POST /{user}/threads media_type TEXT|IMAGE|VIDEO · POST /{user}/threads_publish creation_id)
//     상태  https://developers.facebook.com/docs/threads/troubleshooting  (GET /{container}?fields=status,error_message — FINISHED·IN_PROGRESS·ERROR·EXPIRED·PUBLISHED)
//     링크  https://developers.facebook.com/docs/threads/threads-media  (fields=permalink)
//     캐러셀 https://developers.facebook.com/docs/threads/posts  (낱장 is_carousel_item=true · media_type=CAROUSEL · children 쉼표 · 2~20장)
//     답글  https://developers.facebook.com/docs/threads/retrieve-and-manage-replies/create-replies  (reply_to_id · 권한 threads_manage_replies)
//   이미지·영상은 공개 주소(image_url·video_url)로 Threads 가 가져간다 → 공개 미디어 주소 필요. 본문 500자.
const { request } = require('../socialHttp');
const { HOSTS, THREADS_VER } = require('../socialProviders');
const { composeText, pollUntil } = require('./common');

/** 컨테이너 하나 만들고 FINISHED 까지 기다린다 — step 이름은 호출부가 준다(재시도 분류가 단계로 가른다) */
async function container(ctx, form, { step, statusStep, video = false }) {
  const { base, uid, accessToken, onProgress, opts } = ctx;
  const c = (await request('POST', `${base}/${uid}/threads`, { form: { access_token: accessToken, ...form }, step })).body;
  const id = String(c.id);
  if (onProgress) await onProgress({ step, container_id: id });
  await pollUntil(async () => {
    const s = (await request('GET', `${base}/${encodeURIComponent(id)}`, { query: { fields: 'status,error_message', access_token: accessToken }, step: statusStep })).body;
    if (s.status === 'FINISHED') return 'done';
    if (s.status === 'ERROR' || s.status === 'EXPIRED') return { error: `container_${s.status.toLowerCase()}${s.error_message ? `: ${s.error_message}` : ''}` };
    return 'wait';
  }, { intervalMs: opts.pollMs ?? (video ? 30_000 : 10_000), maxTries: opts.pollMax ?? 10, step: statusStep, onTick: onProgress ? () => onProgress({ step: 'poll' }) : null });
  return id;
}

async function publishContainer(ctx, containerId, step) {
  const { base, uid, accessToken } = ctx;
  return String((await request('POST', `${base}/${uid}/threads_publish`, { form: { creation_id: containerId, access_token: accessToken }, step })).body.id);
}

async function publish({ account, post, media, accessToken, onProgress, opts = {} }) {
  const ctx = { base: `${HOSTS.threadsGraph}/${THREADS_VER}`, uid: encodeURIComponent(account.external_id), accessToken, onProgress, opts };
  const text = composeText(post);
  let containerId;
  if (media.type === 'carousel') {
    // 낱장 N(순번 본) → 캐러셀 컨테이너 — 낱장마다 진행 신호(시한 판정)
    const children = [];
    for (const it of media.items) {
      children.push(await container(ctx, { media_type: 'IMAGE', image_url: it.url, is_carousel_item: 'true' }, { step: 'item', statusStep: 'item_status' }));
    }
    containerId = await container(ctx, { media_type: 'CAROUSEL', children: children.join(','), text }, { step: 'container', statusStep: 'status' });
  } else {
    const form = { text };
    if (media.type === 'video') Object.assign(form, { media_type: 'VIDEO', video_url: media.url });
    else if (media.type === 'image') Object.assign(form, { media_type: 'IMAGE', image_url: media.url });
    else form.media_type = 'TEXT';
    containerId = await container(ctx, form, { step: 'container', statusStep: 'status', video: media.type === 'video' });
  }
  const id = await publishContainer(ctx, containerId, 'publish');
  let url = null;
  try { url = (await request('GET', `${ctx.base}/${encodeURIComponent(id)}`, { query: { fields: 'permalink', access_token: accessToken }, step: 'permalink' })).body.permalink || null; } catch { /* 게시는 됐다 — 주소만 못 읽음 */ }
  return { external_post_id: id, external_url: url };
}

/** 첫 답글(링크) — 내 글에 글만 답글. 확정 단계 reply_publish (SNS_LANG_CAROUSEL §3.5) */
async function reply({ account, accessToken, parentId, text, onProgress, opts = {} }) {
  const ctx = { base: `${HOSTS.threadsGraph}/${THREADS_VER}`, uid: encodeURIComponent(account.external_id), accessToken, onProgress, opts };
  const c = await container(ctx, { media_type: 'TEXT', text, reply_to_id: parentId }, { step: 'reply_container', statusStep: 'reply_status' });
  return { external_id: await publishContainer(ctx, c, 'reply_publish') };
}

// commitSteps — 이 호출이 성공하면 게시물이 밖에 보인다(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2) · 답글은 replyCommitSteps
module.exports = { publish, reply, provider: 'threads', supports: ['text', 'image', 'video', 'carousel'], commitSteps: ['publish'], replyCommitSteps: ['reply_publish'] };
