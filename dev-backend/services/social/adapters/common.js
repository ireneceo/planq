// 어댑터 공용 — 본문 짓기 · 상태 폴링. 네 어댑터가 같은 모양 publish({account, post, media, accessToken, onProgress, opts}) 를 갖는다.
//   media = { type:'text'|'image'|'video', url?(공개 미디어 주소), file?(절대 경로 — LinkedIn 바이트 업로드), mime?, size? }
//   반환 { external_post_id, external_url }. 실패는 SocialApiError(socialHttp) — tokenInvalid 면 호출부가 계정을 expired 로.
const { SocialApiError, sleep } = require('../socialHttp');
const { channelOf } = require('../channels');
const { stripTrailingHashtags } = require('../hashtags');

/**
 * 채널 본문 — 상한을 넘으면 자르지 않고 실패(승인한 것과 나가는 것이 같아야 한다). 화면 미리보기(postView.preview_text)도 이 함수.
 *   link_mode NULL(옛 행) = 링크를 본문에 넣는 채널이면 본문에 없을 때만 끝에 덧붙인다(종전 그대로).
 *   link_mode 'body' = 본문 끝 해시태그 줄 **앞**에 링크 · 'reply'·'none' = 본문에 링크 없음(SNS_LANG_CAROUSEL §4.6 — reply 는 첫 답글로 따로).
 */
function composeText(post) {
  const ch = channelOf(post.provider) || {};
  let text = String(post.body || '').trim();
  if (post.link_mode == null) {
    if (ch.linkInBody && post.link_url && !text.includes(post.link_url)) text = `${text}\n\n${post.link_url}`.trim();
  } else if (post.link_mode === 'body' && post.link_url && !text.includes(post.link_url)) {
    const base = stripTrailingHashtags(text);
    const tags = text.slice(base.length).trim();
    text = [base, post.link_url, tags].filter(Boolean).join('\n\n');
  }
  if (!text) throw new SocialApiError('empty_body', { step: 'compose' });
  if (ch.maxChars && text.length > ch.maxChars) throw new SocialApiError('too_long', { step: 'compose' });
  return text;
}

/**
 * 컨테이너·업로드 상태 폴링. check() → 'done' | 'wait' | {error}. 문서 권고: 1분에 한 번 · 5분 이내(Threads·IG).
 */
async function pollUntil(check, { intervalMs = 30_000, maxTries = 10, step = 'poll', onTick } = {}) {
  for (let i = 0; i < maxTries; i += 1) {
    const r = await check();
    if (r === 'done') return true;
    if (r && r.error) throw new SocialApiError(String(r.error).slice(0, 300), { step });
    if (onTick) await onTick(i + 1);
    await sleep(intervalMs);
  }
  throw new SocialApiError('processing_timeout', { step });
}

module.exports = { composeText, pollUntil };
