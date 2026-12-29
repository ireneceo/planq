// 검색광고 판정 — 키워드(유지/멈춤 후보/자료 부족)와 2주 시험(3·7·14일) (2026-12-29 · Fable 설계 docs/ads/GOOGLE_SEARCH_2W_DESIGN.md §8).
//   순수 함수 — DB 를 읽지 않는다. 숫자를 바꾸려면 Fable calc 다시. 집행(끄기·늘리기)은 사람이 광고 화면에서 한다 — 여기는 권고만.
const KEYWORD = { min_visitors: 20, bounce_over: 70 };
const TRIAL = {
  min_arrival: 70,                                  // 3일 — 클릭 대비 도착률(%)
  stop7_spend: 140000, stop7_cta_rate: 5,           // 7일 — 이만큼 쓰고 전환 0 ∧ 버튼 누름이 방문의 5% 미만
  grow_conversions: 3, grow_calls: 1, grow_cost: 70000,
  stop14_clicks: 100, stop14_cost: 140000,
};

/** @param {{visitors:number, engaged:number, conversions:number}} k 순방문(visit)·머문 사람·전환한 사람 */
function keywordVerdict(k) {
  if (k.conversions >= 1) return 'keep';
  const bounce = k.visitors ? (1 - k.engaged / k.visitors) * 100 : 0;
  return k.visitors >= KEYWORD.min_visitors && bounce > KEYWORD.bounce_over ? 'stop' : 'insufficient';
}

/** @param {{day:number, spend:number, clicks:number, visits:number, visitors:number, cta:number, conversions:number, calls:number}} c day = 시작일을 1 로 센 날 */
function trialVerdict(c) {
  const arrival = c.clicks ? (c.visits / c.clicks) * 100 : null;
  const cost = c.conversions ? c.spend / c.conversions : null;
  if (c.day >= 14) {
    if (cost != null) {
      if (c.conversions >= TRIAL.grow_conversions && c.calls >= TRIAL.grow_calls && cost <= TRIAL.grow_cost) return { code: 'grow', arrival, cost };
      if (cost > TRIAL.stop14_cost) return { code: 'stop', arrival, cost };
      return { code: 'repeat_once', arrival, cost };
    }
    return { code: c.clicks >= TRIAL.stop14_clicks ? 'stop' : 'not_enough_search', arrival, cost };
  }
  if (c.day >= 7 && c.spend >= TRIAL.stop7_spend && c.conversions === 0
    && c.visitors > 0 && (c.cta / c.visitors) * 100 < TRIAL.stop7_cta_rate) return { code: 'stop', arrival, cost };
  if (c.day >= 3 && arrival != null && c.clicks >= 10 && arrival < TRIAL.min_arrival) return { code: 'check_arrival', arrival, cost };
  return { code: 'continue', arrival, cost };
}

module.exports = { keywordVerdict, trialVerdict, KEYWORD, TRIAL };
