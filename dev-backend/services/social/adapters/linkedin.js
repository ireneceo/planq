// LinkedIn 회사 페이지 어댑터 — 글 · 이미지(Images API 바이트 업로드) · 영상(Videos API 조각 업로드) → /rest/posts.
//   출처(2026-12-06 확인):
//     게시  https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api  (201 + x-restli-id 헤더 = 게시물 URN)
//     이미지 https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/images-api  (initializeUpload → uploadUrl 로 PUT)
//     영상  https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api  (initializeUpload → 조각 PUT·ETag → finalizeUpload → GET 상태 AVAILABLE)
//     본문  https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format  (예약 문자 \ 로 escape — #단어 해시태그는 살림)
//     여러 장 https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/multiimage-post-api  (content.multiImage.images[{id, altText}] · 2~20장)
//     댓글  https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/comments-api  (POST /rest/socialActions/{urn}/comments · actor = 회사)
//   공개 주소가 필요 없다(바이트를 우리가 올린다). 헤더 LinkedIn-Version(YYYYMM) · X-Restli-Protocol-Version 2.0.0.
const fs = require('fs');
const { request, SocialApiError } = require('../socialHttp');
const { HOSTS, liHeaders } = require('../socialProviders');
const { composeText, pollUntil } = require('./common');

/** little 형식 — 예약 문자 | { } @ [ ] ( ) < > \ * _ ~ 와 해시태그가 아닌 # 를 escape */
function littleEscape(s) {
  return String(s).replace(/[\\|{}@[\]()<>*_~]/g, (c) => `\\${c}`).replace(/#(?![\p{L}\p{N}_])/gu, '\\#');
}

// 업로드 주소에 Bearer 를 붙이는 것은 LinkedIn 주소일 때만(토큰이 다른 곳으로 새지 않게)
function isLinkedInHost(url) {
  try {
    const h = new URL(url).host;
    return h.endsWith('.linkedin.com') || h === 'linkedin.com' || [HOSTS.liWww, HOSTS.liApi].some((b) => new URL(b).host === h);
  } catch { return false; }
}

async function putBytes(url, buf, accessToken, step) {
  const headers = { 'Content-Type': 'application/octet-stream' };
  if (isLinkedInHost(url)) headers.Authorization = `Bearer ${accessToken}`;
  const r = await request('PUT', url, { raw: buf, headers, timeoutMs: 120_000, step });
  return r.headers.get('etag');
}

async function createPost(accessToken, payload) {
  const r = await request('POST', `${HOSTS.liApi}/rest/posts`, { json: payload, headers: liHeaders(accessToken), step: 'post' });
  const urn = r.headers.get('x-restli-id');
  if (!urn) throw new SocialApiError('no_post_id', { status: r.status, step: 'post' });
  return { external_post_id: urn, external_url: `https://www.linkedin.com/feed/update/${urn}/` };
}

async function uploadImage(owner, file, accessToken) {
  const init = (await request('POST', `${HOSTS.liApi}/rest/images`, { query: { action: 'initializeUpload' }, json: { initializeUploadRequest: { owner } }, headers: liHeaders(accessToken), step: 'image_init' })).body.value;
  await putBytes(init.uploadUrl, fs.readFileSync(file), accessToken, 'image_put');
  return init.image;
}

/** 첫 댓글(링크) — 회사 이름으로 내 글에. 확정 단계 comment (SNS_LANG_CAROUSEL §3.5) */
async function reply({ account, accessToken, parentId, text }) {
  const owner = `urn:li:organization:${account.external_id}`;
  const r = await request('POST', `${HOSTS.liApi}/rest/socialActions/${encodeURIComponent(parentId)}/comments`, {
    // 댓글 message.text 는 평문(Text) — 게시물 commentary(little 문법)와 달리 이스케이프하지 않는다(했더니 주소가 utm\_source… 로 나갔다)
    json: { actor: owner, object: parentId, message: { text } }, headers: liHeaders(accessToken), step: 'comment',
  });
  const id = r.headers.get('x-restli-id') || (r.body && (r.body.commentUrn || r.body.id)) || null;
  if (!id) throw new SocialApiError('no_comment_id', { status: r.status, step: 'comment' });
  return { external_id: String(id) };
}

async function publish({ account, post, media, accessToken, onProgress, title, opts = {} }) {
  const owner = `urn:li:organization:${account.external_id}`;
  const base = {
    author: owner, commentary: littleEscape(composeText(post)), visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
  };
  if (media.type === 'carousel') {
    // 낱장마다 Images API 로 올리고(순번 본) 한 게시물로 — altText = 카드 제목(120자)
    const images = [];
    for (const it of media.items) {
      const id = await uploadImage(owner, it.file, accessToken);
      images.push({ id, altText: String(it.alt || '').slice(0, 120) });
      if (onProgress) await onProgress({ step: 'item', container_id: id });
    }
    return createPost(accessToken, { ...base, content: { multiImage: { images } } });
  }
  if (media.type === 'image') {
    const init = (await request('POST', `${HOSTS.liApi}/rest/images`, { query: { action: 'initializeUpload' }, json: { initializeUploadRequest: { owner } }, headers: liHeaders(accessToken), step: 'image_init' })).body.value;
    await putBytes(init.uploadUrl, fs.readFileSync(media.file), accessToken, 'image_put');
    if (onProgress) await onProgress({ step: 'image', container_id: init.image });
    return createPost(accessToken, { ...base, content: { media: { id: init.image } } });
  }
  if (media.type === 'video') {
    const size = fs.statSync(media.file).size;
    const init = (await request('POST', `${HOSTS.liApi}/rest/videos`, { query: { action: 'initializeUpload' }, json: { initializeUploadRequest: { owner, fileSizeBytes: size, uploadCaptions: false, uploadThumbnail: false } }, headers: liHeaders(accessToken), step: 'video_init' })).body.value;
    if (onProgress) await onProgress({ step: 'video_init', container_id: init.video });
    const fd = fs.openSync(media.file, 'r');
    const etags = [];
    try {
      for (const ins of init.uploadInstructions || []) {
        const len = Number(ins.lastByte) - Number(ins.firstByte) + 1;
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, Number(ins.firstByte));
        const etag = await putBytes(ins.uploadUrl, buf, accessToken, 'video_put');
        if (!etag) throw new SocialApiError('no_etag', { step: 'video_put' });
        etags.push(etag.replace(/^"|"$/g, ''));
        if (onProgress) await onProgress({ step: 'video_part' });
      }
    } finally { fs.closeSync(fd); }
    await request('POST', `${HOSTS.liApi}/rest/videos`, { query: { action: 'finalizeUpload' }, json: { finalizeUploadRequest: { video: init.video, uploadToken: init.uploadToken || '', uploadedPartIds: etags } }, headers: liHeaders(accessToken), step: 'video_finalize' });
    await pollUntil(async () => {
      const v = (await request('GET', `${HOSTS.liApi}/rest/videos/${encodeURIComponent(init.video)}`, { headers: liHeaders(accessToken), step: 'video_status' })).body;
      if (v.status === 'AVAILABLE') return 'done';
      if (v.status === 'PROCESSING_FAILED') return { error: `video_processing_failed${v.processingFailureReason ? `: ${v.processingFailureReason}` : ''}` };
      return 'wait';
    }, { intervalMs: opts.pollMs ?? 30_000, maxTries: opts.pollMax ?? 10, step: 'video_status', onTick: onProgress ? () => onProgress({ step: 'poll' }) : null });
    return createPost(accessToken, { ...base, content: { media: { id: init.video, title: String(title || 'PlanQ').slice(0, 200) } } });
  }
  return createPost(accessToken, base);
}

// commitSteps — 이 호출이 성공하면 게시물이 밖에 보인다(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2)
module.exports = { publish, reply, provider: 'linkedin', supports: ['text', 'image', 'video', 'carousel'], needsFile: true, littleEscape, commitSteps: ['post'], replyCommitSteps: ['comment'] };
