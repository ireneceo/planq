// AI 단가표 — **한 곳**. 1M 토큰당 USD. 출처: developers.openai.com/api/docs/pricing (2026-09-03 확인)
//   원래 services/cue_orchestrator.js 안에 있었다 — 그 파일은 여기서 다시 내보내기만 한다(호출부 32곳 그대로).
//   쓰는 곳 두 갈래, 모르는 모델 처리가 다르다:
//     ① Cue 한도 원장 cue_usage(recordUsage) — 모르면 0 (옛 규칙 그대로, 고객 사용량 화면이 이 값을 믿는다)
//     ② 실비 장부 ai_usage_daily + 일일 브레이크(services/aiBudget) — 모르면 **표에서 가장 비싼 단가**
//        (브레이크는 많이 세는 쪽이 안전하다 — Fable 2026-12-05 고칠 점 ②)
//   ★ 새 모델을 llm.js PURPOSES 에 넣으면 여기에도 넣는다 — health-check «AI 단가표» 가 빠진 것을 잡는다.
const PRICING = {
  'gpt-4.1-nano': { input: 0.10, output: 0.40 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
  'gpt-4o': { input: 2.50, output: 10.00 },
  // 사업자등록증 읽기(bizreg_read, 2026-10-23) — 4o-mini 는 high 이미지를 토큰 ~33배로 세서 4.1-mini 가 더 싸고 더 정확했다(실측)
  'gpt-4.1-mini': { input: 0.40, output: 1.60, cachedInput: 0.10 },
  // Cue 답변 계열 (2026-09-03 승격). 4o-mini 대비 입력 8.3배 · 출력 16.7배.
  'gpt-5.1': { input: 1.25, output: 10.00, cachedInput: 0.125 },
  'gpt-5.2': { input: 1.75, output: 14.00, cachedInput: 0.175 },
  // gpt-4o·4o-mini·4.1·4.1-mini 종료(2027-01-14)의 공식 대체 — 2026-12-21 developers.openai.com/api/docs/pricing 확인(Standard · 짧은 문맥)
  'gpt-6-luna': { input: 0.10, output: 0.50, cachedInput: 0.01, cacheWrite: 0.125 },
  // Cue 답 비교 시험 후보(2026-12-24, docs/AI_COST_AUDIT_2026-12-05.md §17) — 같은 문서 확인. 아직 쓰는 용도 없음(env 로만 시험)
  'gpt-6.1-terra': { input: 1.00, output: 5.00, cachedInput: 0.05, cacheWrite: 1.25 },
  // 임베딩 — 출력 토큰 없음
  'text-embedding-3-small': { input: 0.02, output: 0 },
};

// 캐시 적중 입력 단가 — 표에 없으면 정가로 센다(모르는 할인을 가정하지 않는다 — 원장이 실비보다 작아지면 안 된다).
const cachedRate = (pr) => (pr.cachedInput != null ? pr.cachedInput : pr.input);

// 캐시에 «쓰는» 입력 단가 (2027-01-02 공식 안내 확인: guides/prompt-caching) — GPT-5.6 이후 모델은 1,024토큰 넘는 입력을 저절로 캐시에 적고,
//   그 몫을 입력 단가 **대신** 1.25배로 받는다(30분 보관 기준 — 우리가 쓰는 chat completions 는 이것뿐 · 더해지는 요금이 아니다).
//   그 앞 모델(gpt-5.1 등)은 쓰기 요금도, 응답의 cache_write_tokens 칸도 없다. 표에 빠졌는데 토큰이 오면 1.25배로 센다(적게 적지 않는다).
//   입력 27.2만 토큰 초과의 «긴 문맥» 단가는 넣지 않았다 — 게이트웨이 입력 상한(최대 11만 자)이 거기에 닿지 않는다.
const CACHE_WRITE_TIMES = 1.25;
const cacheWriteRate = (pr) => (pr.cacheWrite != null ? pr.cacheWrite : pr.input * CACHE_WRITE_TIMES);

const MAX_PRICE = Object.values(PRICING).reduce(
  (m, p) => ({ input: Math.max(m.input, p.input), output: Math.max(m.output, p.output) }),
  { input: 0, output: 0 },
);

/**
 * 한 번 호출의 USD.
 * @param {string} model
 * @param {number} inputTokens   입력 전체(캐시 적중분·쓰기분 포함 — OpenAI prompt_tokens 그대로)
 * @param {number} cachedTokens  그중 캐시 적중분
 * @param {number} outputTokens
 * @param {{cacheWriteTokens?:number, unknown?:'zero'|'max'}} [opts]  cacheWriteTokens = 입력 중 캐시에 쓴 몫(응답 prompt_tokens_details.cache_write_tokens)
 *   unknown: 모르는 모델 — 'zero'(한도 원장) | 'max'(실비 장부·브레이크, 기본)
 */
function costOf(model, inputTokens, cachedTokens, outputTokens, { unknown = 'max', cacheWriteTokens = 0 } = {}) {
  const inTok = Math.max(0, Number(inputTokens) || 0);
  const cached = Math.min(Math.max(0, Number(cachedTokens) || 0), inTok);
  const write = Math.min(Math.max(0, Number(cacheWriteTokens) || 0), inTok - cached);
  const outTok = Math.max(0, Number(outputTokens) || 0);
  let pr = PRICING[model];
  if (!pr) {
    if (unknown === 'zero') return 0;
    pr = MAX_PRICE;
  }
  return ((inTok - cached - write) / 1e6) * pr.input + (cached / 1e6) * cachedRate(pr) + (write / 1e6) * cacheWriteRate(pr) + (outTok / 1e6) * pr.output;
}

module.exports = { PRICING, cachedRate, cacheWriteRate, costOf, MAX_PRICE };
