// YouTube 어댑터 — 서버 디스크의 mp4 를 재개 가능 업로드(resumable)로 조각 올리기 (docs/SNS_AUTOPILOT_DESIGN.md §2.4).
//   출처(2026-12-12 확인):
//     올리기  https://developers.google.com/youtube/v3/docs/videos/insert  (part=snippet,status · notifySubscribers · 호출당 1단위 · 프로젝트당 하루 100편)
//     재개형  https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
//             (POST …/upload/youtube/v3/videos?uploadType=resumable → Location = 세션 주소 · PUT Content-Range 조각 · 308 = 다음 조각 · 200/201 = 영상 자원)
//     공개 범위  https://developers.google.com/youtube/v3/revision_history  (2026-11-02 — 미검증 프로젝트도 비공개 고정이 풀림 · 실측은 올린 뒤 followUp 이 읽는다)
//   ★ 세션 주소는 그 자체가 올리기 권한 — 원장·로그에 적지 않는다(onProgress 에 step 만). 세션 host 가 구글 API 가 아니면 실패(토큰·바이트가 다른 곳으로 안 가게).
//   제목 100자 · 설명 5,000바이트 · 태그 합 500자 — 넘으면 자르지 않고 too_long(승인한 것과 나가는 것이 같아야 한다).
const fs = require('fs');
const { request, SocialApiError } = require('../socialHttp');
const { HOSTS } = require('../socialProviders');

const CHUNK = 8 * 1024 * 1024;     // 256KB 배수(문서)
const UNIT = 256 * 1024;

function isGoogleApiHost(url) {
  try {
    const h = new URL(url).host;
    return h === new URL(HOSTS.gApi).host || h.endsWith('.googleapis.com');
  } catch { return false; }
}

/** 승인 순간에 찍어 둔 제목·설명·태그(media.yt) + 본문 = 설명 — 검사만 하고 자르지 않는다 */
function composeYoutube(post) {
  const yt = (post.media && !Array.isArray(post.media) && post.media.yt) || {};
  const title = String(yt.title || '').trim();
  const description = String(post.body || '').trim();
  const tags = (Array.isArray(yt.tags) ? yt.tags : []).map((t) => String(t)).filter(Boolean);
  if (!title || !description) throw new SocialApiError('empty_body', { step: 'compose' });
  if (title.length > 100 || Buffer.byteLength(description, 'utf8') > 5000 || tags.join(',').length > 500) throw new SocialApiError('too_long', { step: 'compose' });
  const privacy = yt.privacy === 'unlisted' ? 'unlisted' : 'public';
  return { title, description, tags, privacy };
}

async function publish({ post, media, accessToken, onProgress, opts = {} }) {
  if (media.type !== 'video' || !media.file) throw new SocialApiError('video_only', { step: 'compose' });
  const c = composeYoutube(post);
  const size = fs.statSync(media.file).size;
  const auth = { Authorization: `Bearer ${accessToken}` };
  const init = await request('POST', `${HOSTS.gApi}/upload/youtube/v3/videos`, {
    query: { uploadType: 'resumable', part: 'snippet,status', notifySubscribers: 'true' },
    json: {
      snippet: { title: c.title, description: c.description, tags: c.tags, categoryId: '28', defaultLanguage: post.lang === 'en' ? 'en' : 'ko' },
      status: { privacyStatus: c.privacy, selfDeclaredMadeForKids: false, embeddable: true },
    },
    headers: { ...auth, 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size) },
    step: 'yt_init',
  });
  const session = init.headers.get('location');
  if (!session || !isGoogleApiHost(session)) throw new SocialApiError('bad_upload_session', { status: init.status, step: 'yt_init' });
  if (onProgress) await onProgress({ step: 'yt_init' });

  // 조각 크기 — 시험만 작게(256KB 배수로 내림)
  const chunk = Math.max(UNIT, Math.floor((Number(opts.chunkBytes) || CHUNK) / UNIT) * UNIT);
  const fd = fs.openSync(media.file, 'r');
  let resource = null;
  try {
    let off = 0;
    while (off < size) {
      const end = Math.min(off + chunk, size) - 1;
      const last = end === size - 1;
      const buf = Buffer.alloc(end - off + 1);
      fs.readSync(fd, buf, 0, buf.length, off);
      const r = await request('PUT', session, {
        raw: buf, headers: { ...auth, 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${off}-${end}/${size}` },
        accept: [308], timeoutMs: 120_000, step: last ? 'yt_commit' : 'yt_put',
      });
      if (onProgress) await onProgress({ step: 'yt_part' });
      if (r.status === 308) {
        // 받은 끝(Range: bytes=0-N)에서 이어 간다 — 없으면 아무것도 안 받은 것
        const m = /bytes=0-(\d+)/.exec(r.headers.get('range') || '');
        const next = m ? Number(m[1]) + 1 : 0;
        if (last && next >= size) throw new SocialApiError('no_post_id', { status: 308, step: 'yt_commit' });
        off = next;
        continue;
      }
      resource = r.body;
      break;
    }
  } finally { fs.closeSync(fd); }
  if (!resource || !resource.id) throw new SocialApiError('no_post_id', { step: 'yt_commit' });
  const id = String(resource.id);
  const portrait = post.media && post.media.aspect === 'portrait';
  return { external_post_id: id, external_url: portrait ? `https://youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` };
}

// commitSteps — 마지막 조각이 성공하면 영상이 생긴다(재시도 분류 socialRetry · §3.2)
module.exports = { publish, provider: 'youtube', supports: ['video'], needsFile: true, commitSteps: ['yt_commit'], composeYoutube, isGoogleApiHost };
