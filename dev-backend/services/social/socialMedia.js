// SNS 공개 미디어 주소 — 공급자(Threads·Instagram·Facebook)가 가져갈 영상·카드 이미지 (SNS 설계 §4 · DEMO_VIDEO_DESIGN §21.8 차단 3).
//   주소 = /api/social-media/<64자 hex 토큰>. 토큰 원문은 주소에만 있고 DB 에는 해시만(ephemeralStore kind social_media).
//   열리는 조건(모두): SOCIAL_PUBLISH_ENABLED=1 ∧ 토큰 살아 있음(2시간) ∧ 게시물이 sending 이거나 끝난 지 1시간 안
//                     ∧ 파일이 그 게시물 «지금» 의 판(outputs)/카드 경로 — 영상은 uploads/videos 밖 404(resolveVideoFile), 카드는 uploads/social 밖 404.
//   토큰에 경로를 적어 두지 않는다 — 열 때마다 게시물에서 다시 푼다(승인 뒤 판이 바뀌면 그 판이 아니게 된다).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ephemeral = require('../ephemeralStore');
const { SocialPost, VideoVersion } = require('../../models');
const { resolveVideoFile } = require('../video/videoUploads');
const { resolveSocialFile } = require('./cardRender');
const { publishEnabled } = require('./socialSettings');
const { appUrl } = require('../../utils/appUrl');

const KIND = 'social_media';
const TTL = 2 * 60 * 60 * 1000;
const AFTER_MS = 60 * 60 * 1000;
const MIME = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

const keyOf = (token) => ephemeral.hashSecret(KIND, token);

/**
 * 카드 한 장의 어느 본을 쓰나 — 한 함수(docs/SNS_LANG_CAROUSEL_DESIGN.md §3.1). uploads 아래 상대 경로 또는 null.
 *   v2: numbered ? 순번 본(nfile·njpg — 한 장짜리면 순번 본이 없어 기본 본) : 순번 없는 본(file·jpg).
 *   v1(옛 행 — file 에 순번이 구워져 있다): numbered 일 때만 그것 · 한 장으로 나가야 하면 null(보내지 않는다 → card_rerender_needed).
 */
function cardPath(m, { fmt = 'png', numbered = false } = {}) {
  if (!m) return null;
  const jpg = fmt === 'jpg';
  if (m.v === 2) return numbered ? ((jpg ? m.njpg : m.nfile) || (jpg ? m.jpg : m.file) || null) : ((jpg ? m.jpg : m.file) || null);
  return numbered ? ((jpg ? m.jpg : m.file) || null) : null;
}
/** 옛 카드(v1)가 섞여 있는가 */
const hasLegacyCards = (post) => Array.isArray(post.media) && post.media.some((m) => m && m.v !== 2);

/** 게시물의 미디어 1개 → 파일 절대 경로(없으면 null). ref = {type:'video'} | {type:'image', index, fmt:'jpg'|'png', numbered?:boolean} */
async function fileFor(post, ref) {
  if (ref.type === 'video') {
    const m = post.media && !Array.isArray(post.media) ? post.media : null;
    if (post.kind !== 'video' || !m || !m.version_id) return null;
    const v = await VideoVersion.findByPk(Number(m.version_id), { attributes: ['id', 'project_id', 'outputs'] });
    if (!v || (m.video_project_id && Number(v.project_id) !== Number(m.video_project_id))) return null;
    const o = (v.outputs || []).find((x) => x.aspect === (m.aspect === 'portrait' ? 'portrait' : 'landscape'));
    return o ? resolveVideoFile(o.file) : null; // uploads/videos 밖·tmp·없는 파일 = null
  }
  if (ref.type === 'image') {
    const m = Array.isArray(post.media) ? post.media[Number(ref.index) || 0] : null;
    if (!m) return null;
    const abs = resolveSocialFile(cardPath(m, { fmt: ref.fmt, numbered: !!ref.numbered }));
    return abs && fs.existsSync(abs) ? abs : null;
  }
  return null;
}

/** 보내기 직전 발급 — {url, token}. 발급 전에 파일이 있는지 본다(없으면 null). */
async function issue(post, ref) {
  if (!(await fileFor(post, ref))) return null;
  const token = crypto.randomBytes(32).toString('hex');
  await ephemeral.set(KIND, keyOf(token), { post_id: post.id, type: ref.type, index: ref.index || 0, fmt: ref.fmt || null, numbered: !!ref.numbered }, TTL);
  const base = (process.env.SOCIAL_MEDIA_BASE_URL || appUrl()).replace(/\/+$/, '');
  return { token, url: `${base}/api/social-media/${token}` };
}

function inWindow(post, now = Date.now()) {
  if (post.status === 'sending') return true;
  if (post.status === 'sent' || post.status === 'failed') {
    const t = new Date(post.sent_at || post.updatedAt || 0).getTime();
    return now - t < AFTER_MS;
  }
  return false;
}

/** 공개 라우트가 부른다 — {abs, mime} 또는 null(모든 실패 = 같은 404) */
async function resolve(token) {
  if (!publishEnabled()) return null;
  if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return null;
  const row = await ephemeral.get(KIND, keyOf(token));
  if (!row || !row.payload) return null;
  const post = await SocialPost.findByPk(Number(row.payload.post_id));
  if (!post || !inWindow(post)) return null;
  const abs = await fileFor(post, row.payload);
  if (!abs) return null;
  const mime = MIME[path.extname(abs).toLowerCase()];
  if (!mime) return null;
  return { abs, mime };
}

module.exports = { issue, resolve, fileFor, inWindow, cardPath, hasLegacyCards };
