// SNS 공급자 호출 한 벌 — 시간 제한 · JSON 해석 · 오류 분류 (docs/SNS_PUBLISH_DESIGN.md §3 · §11 비차단 5).
//   ★ 응답·오류 문구에 토큰을 싣지 않는다 — 주소의 access_token 쿼리는 지우고, 오류 본문은 짧게 자른다(로그·error_message 로 간다).
//   tokenInvalid = 계정을 expired 로 돌릴 오류(Meta code 190 · LinkedIn 401). 그 밖은 게시물만 failed.

class SocialApiError extends Error {
  constructor(message, { status = 0, code = null, tokenInvalid = false, step = null, retryAfter = null, providerError = null } = {}) {
    super(message);
    this.status = status; this.code = code; this.tokenInvalid = tokenInvalid; this.step = step;
    // retryAfter = 429 응답의 Retry-After(초) · providerError = OAuth 오류 문자열(구글 invalid_grant 등) — 자동 재시도·토큰 무효 판정용(SNS_AUTOPILOT §3.3·§2.1)
    this.retryAfter = retryAfter; this.providerError = providerError;
  }
}

// upload_id = 유튜브 올리기 세션 주소의 열쇠(그 자체가 올리기 권한 — SNS_AUTOPILOT §2.4)
const SECRET_KEYS = /(access_token|input_token|client_secret|fb_exchange_token|refresh_token|code|upload_id)=([^&\s"]+)/gi;
/** 문구에서 비밀값을 지운다 — 주소·오류 본문 모두 이 함수를 거쳐 기록한다. */
function scrub(s) { return String(s || '').replace(SECRET_KEYS, '$1=***').replace(/Bearer\s+[A-Za-z0-9._\-~+/=]+/g, 'Bearer ***').slice(0, 400); }

function classify(status, body) {
  const err = body && body.error;
  const metaCode = err && typeof err === 'object' ? err.code : null;
  const msg = (err && typeof err === 'object' ? (err.error_user_msg || err.message) : null)
    || (body && (body.message || body.error_description || (typeof body.error === 'string' ? body.error : null)))
    || `http_${status}`;
  // Meta: 190 = 토큰 무효·만료 (https://developers.facebook.com/docs/graph-api/guides/error-handling)
  // LinkedIn: 401 = 토큰 없음/만료 (https://learn.microsoft.com/en-us/linkedin/shared/api-guide/concepts/error-handling)
  const tokenInvalid = metaCode === 190 || status === 401;
  return { code: metaCode, message: scrub(msg), tokenInvalid };
}

/**
 * 요청 한 번. form(객체)이면 x-www-form-urlencoded, json 이면 JSON, raw(Buffer)면 그대로.
 * @returns {{status, body, headers}} — 2xx(+ accept 에 적은 상태) 아니면 SocialApiError 를 던진다.
 *   accept: 2xx 밖이어도 받아들일 상태(유튜브 조각 올리기의 308) — 안 주면 지금과 같다.
 */
async function request(method, url, { query, form, json, raw, headers = {}, timeoutMs = 30_000, step = null, accept = null } = {}) {
  const u = new URL(url);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  const h = { ...headers };
  let body;
  if (form) { body = new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (json) { body = JSON.stringify(json); h['Content-Type'] = 'application/json'; }
  else if (raw) { body = raw; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(u, { method, headers: h, body, signal: ctrl.signal, redirect: 'manual' });
  } catch (e) {
    throw new SocialApiError(e.name === 'AbortError' ? 'timeout' : scrub(`network: ${e.message}`), { step });
  } finally { clearTimeout(timer); }
  const text = await res.text().catch(() => '');
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  if ((res.status < 200 || res.status >= 300) && !(Array.isArray(accept) && accept.includes(res.status))) {
    const c = classify(res.status, parsed || { message: text.slice(0, 200) });
    const ra = Number(res.headers.get('retry-after'));
    throw new SocialApiError(c.message, {
      status: res.status, code: c.code, tokenInvalid: c.tokenInvalid, step,
      retryAfter: res.status === 429 && Number.isFinite(ra) && ra > 0 ? ra : null,
      // OAuth 오류 문자열(구글 invalid_grant 등) · 없으면 구글 API 오류 이유(errors[0].reason — quotaExceeded·uploadLimitExceeded 등)
      providerError: parsed && typeof parsed.error === 'string' ? parsed.error.slice(0, 80)
        : (parsed && parsed.error && Array.isArray(parsed.error.errors) && parsed.error.errors[0] && typeof parsed.error.errors[0].reason === 'string'
          ? parsed.error.errors[0].reason.slice(0, 80) : null),
    });
  }
  return { status: res.status, body: parsed, headers: res.headers };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { request, SocialApiError, scrub, sleep };
