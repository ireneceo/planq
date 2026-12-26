// Cue 에이전트 서버 실행 — 모델·단가·상한·환산 **한 곳** (docs/cue-agent/STAGE6_DESIGN.md §2-5·§2-6·§4)
//   «잠정» 은 6-5 실측 200건 뒤 §4-6 식으로 확정한다. 다른 파일에 숫자를 다시 적지 않는다.
//   단가 출처: Anthropic 가격표 2026-12-26 확인. 1M 토큰당 USD.
'use strict';

const MODELS = {
  light: { id: 'claude-haiku-5-5', effort: 'low' },
  standard: { id: 'claude-sonnet-5-6', effort: 'medium' },
};

// long: 프롬프트(입력+캐시쓰기+캐시읽기)가 이 토큰을 넘으면 그 호출 전체가 times 배
const PRICING = {
  'claude-haiku-5-5': { input: 0.10, cacheWrite: 0.125, cacheRead: 0.01, output: 0.50, long: { over: 100000, times: 5 } },
  'claude-sonnet-5-6': { input: 2.00, cacheWrite: 2.50, cacheRead: 0.10, output: 10.00 },
};
// 모르는 모델은 가장 비싼 줄로 센다 — 적게 세면 한도·브레이크가 늦는다
const MAX_PRICE = ['input', 'cacheWrite', 'cacheRead', 'output'].reduce((m, k) => ({ ...m, [k]: Math.max(...Object.values(PRICING).map((p) => p[k] * (p.long ? p.long.times : 1))) }), {});

const LIMITS = {
  light: { turns: 12, maxTokens: 4000, inputTokens: 60000, costUsd: 0.04 },       // costUsd 잠정
  standard: { turns: 20, maxTokens: 8000, inputTokens: 120000, costUsd: 0.40 },   // costUsd 잠정
  jobTurns: 40, segments: 6, approvals: 5, sameCall: 3, sameToolErrors: 3,
  // 시험용으로만 줄인다(운영은 무시)
  segmentMs: (process.env.NODE_ENV !== 'production' && Number(process.env.CUE_AGENT_SEGMENT_MS)) || 10 * 60 * 1000,
  requestMs: 120 * 1000, sdkRetries: 2,
  memberJobsPerDay: 30, attempts: 2,
};

const KRW_PER_USD = 1500;      // AGENT_KRW_PER_USD — 5% 넘게 틀어지면 MARKUP 과 함께 다시 계산
const MARKUP = 2.75;           // 1.1 ÷ 0.40 — 부가세 뺀 순수입 대비 원가 40%
const START_RESERVE_WON = 300; // 잠정 — 새 일감을 받기 위해 남아 있어야 하는 양(실측 p95)
const JOB_MEDIAN_WON = null;   // 실측 p50 — 정해지기 전에는 «약 N건» 을 보이지 않는다(추정을 사실처럼 쓰지 않는다)
const MEMBER_DAILY_WON = 3000;

const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
const isProd = () => process.env.NODE_ENV === 'production';
/** 플랫폼 하루 브레이크(USD, 우리 키 합계) — 기존 Cue(services/aiBudget)와 따로 센다 */
const platformDaily = () => ({
  warn: num(process.env.CUE_AGENT_DAILY_USD, isProd() ? 10 : 2),
  hard: num(process.env.CUE_AGENT_DAILY_HARD_USD, isProd() ? 30 : 5),
});

/** 호출 한 번의 USD — usage 는 API 응답 모양(input_tokens 는 캐시 몫을 뺀 값) */
function costOf(model, usage) {
  const t = (k) => Math.max(0, Number(usage && usage[k]) || 0);
  const inTok = t('input_tokens'); const cw = t('cache_creation_input_tokens'); const cr = t('cache_read_input_tokens'); const out = t('output_tokens');
  const p = PRICING[model] || MAX_PRICE;
  const times = p.long && inTok + cw + cr > p.long.over ? p.long.times : 1;
  return ((inTok * p.input + cw * p.cacheWrite + cr * p.cacheRead + out * p.output) * times) / 1e6;
}
const toWon = (usd) => usd * KRW_PER_USD * MARKUP;

/** 쉬운 일은 싼 모델 — 규칙으로만 고른다(분류하려고 모델을 부르지 않는다). 서버·PC 실행이 같이 쓴다 */
function pickTier(job, materialChars) {
  if (job.instruction) return job.instruction.length <= 300 && materialChars <= 8000 ? 'light' : 'standard';
  return ['summarize', 'draft_reply'].includes(job.instruction_template) ? 'light' : 'standard';
}

module.exports = {
  pickTier, MODELS, PRICING, LIMITS, KRW_PER_USD, MARKUP, START_RESERVE_WON, JOB_MEDIAN_WON, MEMBER_DAILY_WON,
  CONSENT_VERSION: 's6-1', platformDaily, costOf, toWon,
};
