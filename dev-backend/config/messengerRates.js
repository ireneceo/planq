// 메신저 업무 알림 — 단가표·월 포함량·충전 묶음 한 곳 (설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §2 · Fable 계산)
//   ★ 숫자는 Irene 확인 전 «제안값»(2026-12-19). 바꾸면 이 파일 한 곳만 — 화면은 /api/messenger/workspace 응답을 읽는다.
//   1크레딧 = 기준 1통. 포함량·충전분 같은 단위. 나라별로 차감이 다르다(T1 1 · T2 3 · T3 6). 표에 없는 나라는 보내지 않는다.

const USD_KRW = 1400;   // 환율 가정 — 1,500원을 넘으면 T3 원가율이 40% 를 넘는다(검산 ②) → 다시 잰다

const TIER_CREDITS = { T1: 1, T2: 3, T3: 6 };

// 채널 · 국가번호(가장 긴 것부터 맞춘다) → 나라·등급·추정 원가(원/통)
//   알림톡은 한국 휴대폰만(13원, 솔라피 1만 건 미만 · 공식). WhatsApp 은 Meta 2026-10 utility 단가(3자 인용 — S3 전에 공식 표로 확정).
//   +1 은 북미 번호 묶음(미국·캐나다 — Meta «North America» 단가). 카리브 일부도 +1 이지만 미국 단가로 본다(소액).
const RATES = {
  kakao: [
    { prefix: '+82', country: 'KR', tier: 'T1', cost_krw: 13 },
  ],
  whatsapp: [
    { prefix: '+82', country: 'KR', tier: 'T1', usd: 0.0077 },
    { prefix: '+1', country: 'US', tier: 'T1', usd: 0.0034 },
    { prefix: '+91', country: 'IN', tier: 'T1', usd: 0.0014 },
    { prefix: '+55', country: 'BR', tier: 'T1', usd: 0.0068 },
    { prefix: '+44', country: 'GB', tier: 'T2', usd: 0.0220 },
    { prefix: '+49', country: 'DE', tier: 'T3', usd: 0.0550 },
  ],
};

// 월 포함량(이월 없음 · 매월 1일 KST) — 무료·체험 0(Irene 정책 3)
const PLAN_INCLUDED = { free: 0, starter: 30, basic: 150, pro: 400, enterprise: 1000 };

// 충전 묶음(S2 — 아직 팔지 않는다) — 최악 원가 14.3원/크레딧 ≤ 판매가 40%
const CREDIT_PACKS = {
  msg_300: { code: 'msg_300', credits: 300, price: { KRW: 12_000, USD: 12 } },
  msg_1000: { code: 'msg_1000', credits: 1000, price: { KRW: 36_000, USD: 36 } },
};
const PAID_VALID_MONTHS = 12;   // 마지막 충전일부터 · 새 충전이 전체를 연장
const LOW_RATIO = 0.2;          // 남은 양이 이번 달 포함량의 20% 이하 → 대표에게 1회

function rateFor(channel, e164) {
  const list = RATES[channel] || [];
  const s = String(e164 || '');
  const hit = list.filter((r) => s.startsWith(r.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!hit) return null;
  const cost = hit.cost_krw != null ? hit.cost_krw : Math.round(hit.usd * USD_KRW * 10) / 10;
  return { country: hit.country, tier: hit.tier, credits: TIER_CREDITS[hit.tier], cost_krw: Math.ceil(cost) };
}

const includedFor = (planCode) => PLAN_INCLUDED[planCode] || 0;

module.exports = { USD_KRW, TIER_CREDITS, RATES, PLAN_INCLUDED, CREDIT_PACKS, PAID_VALID_MONTHS, LOW_RATIO, rateFor, includedFor };
