// SNS 발송 실패 분류 — 자동으로 다시 보내도 되는가 (docs/SNS_AUTOPILOT_DESIGN.md §3.1~3.3).
//   원칙: «밖에 보이는 것을 아무것도 만들지 않았다» 가 증명되는 실패만 자동 재시도. 증명이 안 되면 사람이 채널에서 확인한다.
//   두 번 게시되는 것이 한 번 늦는 것보다 나쁘다 — 애매하면 'unknown'(안전한 쪽).
//   어댑터마다 확정 단계(그 호출이 성공하면 게시물이 밖에 보이는 호출)를 commitSteps 로 내보낸다.
const { SocialApiError } = require('./socialHttp');

const MAX_ATTEMPTS = 3;
// 1번째 10분 · 2번째 1시간 · 3번째 6시간 (attempt_count 0·1·2 에서 예약할 때)
const DELAYS_MS = [10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
const RETRY_AFTER_CAP_MS = 24 * 60 * 60_000;

// 확정 앞 단계에서 «일시적» 으로 보는 실패 문구(폴링이 낸 것)
// 할당량·업로드 한도 거절(유튜브 403·400 — uploadLimitExceeded 는 400 으로 온다) — 공급자가 거절했으니 아무것도 안 만들어졌다 · 한도는 시간이 지나면 풀린다 → 재시도(최소 6시간 간격)
//   Fable 완료 검증 비차단 4: 이것을 final 로 두면 본인 확인 전 채널의 한도 3건으로 채널이 자동으로 꺼진다.
const QUOTA_REASONS = new Set(['quotaExceeded', 'uploadLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded']);
const QUOTA_RETRY_AFTER_S = 6 * 60 * 60;

const TRANSIENT_MESSAGES = /^(timeout|network:|processing_timeout|container_error|container_expired)/;

function isTransient(err) {
  const st = Number(err.status) || 0;
  if (st === 429 || st >= 500) return true;
  return st === 0 && TRANSIENT_MESSAGES.test(String(err.message || ''));
}

/**
 * @param {Error} err — 보내기 중 던져진 오류
 * @param {{commitSteps?: string[]}} adapter
 * @returns {'retry'|'final'|'unknown'}
 */
function classify(err, adapter) {
  if (!err) return 'unknown';
  if (err.tokenInvalid) return 'final';
  // 우리 코드 오류·어느 단계인지 모름 — 확정 호출이 나갔는지 알 수 없다
  if (!(err instanceof SocialApiError) || !err.step) return 'unknown';
  if (err.step === 'compose') return 'final';
  // 유튜브는 한도 이유를 403(quotaExceeded) 뿐 아니라 400(uploadLimitExceeded — 채널 업로드 횟수)으로도 보낸다(2026-12-19 운영 실측 #17·#18 final)
  if ((Number(err.status) === 403 || Number(err.status) === 400) && QUOTA_REASONS.has(err.providerError)) {
    if (!(Number(err.retryAfter) > 0)) err.retryAfter = QUOTA_RETRY_AFTER_S;
    return 'retry';
  }
  const commit = !!(adapter && Array.isArray(adapter.commitSteps) && adapter.commitSteps.includes(err.step));
  if (!commit) return isTransient(err) ? 'retry' : 'final';
  const st = Number(err.status) || 0;
  // 확정 단계에서 4xx 응답을 «받았다» = 공급자가 거절했다(안 만들어졌다)
  if (st === 429) return 'retry';
  if (st >= 400 && st < 500) return 'final';
  // 네트워크·timeout·5xx(받았는지 모른다) · no_post_id
  return 'unknown';
}

/** 다음 시도 시각 — attemptCount = 지금까지 예약한 횟수(0부터). 429 의 Retry-After 가 더 길면 그것(상한 24시간). */
function nextAttemptAt(attemptCount, err, now = new Date()) {
  let ms = DELAYS_MS[Math.min(attemptCount, DELAYS_MS.length - 1)];
  const ra = err && Number(err.retryAfter);
  if (ra > 0) ms = Math.max(ms, Math.min(ra * 1000, RETRY_AFTER_CAP_MS));
  return new Date(now.getTime() + ms);
}

module.exports = { classify, nextAttemptAt, MAX_ATTEMPTS, DELAYS_MS };
