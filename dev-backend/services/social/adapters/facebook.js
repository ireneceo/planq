// Facebook 페이지 어댑터 — 글(feed) · 사진(photos, url) · 영상(videos, file_url). 페이지 토큰으로 게시.
//   출처(2026-12-06 확인):
//     글     https://developers.facebook.com/docs/pages-api/posts  (POST /{page}/feed message·link)
//     사진   https://developers.facebook.com/docs/graph-api/reference/page/photos/  (url · caption — message 는 폐기 · 반환 id, post_id)
//     영상   https://developers.facebook.com/docs/graph-api/reference/page/videos/  (graph-video 호스트 · file_url «Accessible URL of a video file» · description · title)
//   영상은 Facebook 이 공개 주소에서 가져가 비동기로 처리한다 — 응답 id 를 받으면 게시 요청 성공으로 본다(처리 실패는 페이지에서 보임).
const { request } = require('../socialHttp');
const { HOSTS, META_VER } = require('../socialProviders');
const { composeText } = require('./common');

async function publish({ account, post, media, accessToken, onProgress }) {
  const page = encodeURIComponent(account.external_id);
  const text = composeText(post);
  if (media.type === 'video') {
    const r = (await request('POST', `${HOSTS.fbVideo}/${META_VER}/${page}/videos`, { form: { access_token: accessToken, file_url: media.url, description: text }, timeoutMs: 120_000, step: 'video' })).body;
    if (onProgress) await onProgress({ step: 'video', container_id: String(r.id) });
    return { external_post_id: String(r.id), external_url: `https://www.facebook.com/${account.external_id}/videos/${r.id}` };
  }
  if (media.type === 'image') {
    const r = (await request('POST', `${HOSTS.fbGraph}/${META_VER}/${page}/photos`, { form: { access_token: accessToken, url: media.url, caption: text }, step: 'photo' })).body;
    const pid = String(r.post_id || r.id);
    return { external_post_id: pid, external_url: `https://www.facebook.com/${pid}` };
  }
  const r = (await request('POST', `${HOSTS.fbGraph}/${META_VER}/${page}/feed`, { form: { access_token: accessToken, message: text, link: post.link_url || undefined }, step: 'feed' })).body;
  return { external_post_id: String(r.id), external_url: `https://www.facebook.com/${r.id}` };
}

// commitSteps — 호출 하나가 곧 게시(재시도 분류 socialRetry · SNS_AUTOPILOT §3.2)
module.exports = { publish, provider: 'facebook', supports: ['text', 'image', 'video'], commitSteps: ['video', 'photo', 'feed'] };
