// 리퍼럴(추천) 숫자 — 로그인 전 화면(가입·요금 안내)용 사본.
//   ★ 정본은 서버 dev-backend/config/plans.js REFERRAL_POLICY 하나다. 로그인한 화면(요금제 «추천하고 할인 받기» 카드)은
//     서버 응답 policy 를 쓴다 — 이 사본은 서버를 못 부르는 공개 화면만 쓴다. 정책 숫자를 바꾸면 여기도 같이 바꾼다.
//   (공개 화면에 API 를 새로 열지 않으려고 둔 사본 — 공개 표면을 늘리지 않는다)
export const REFERRAL_PUBLIC = {
  referrer_discount_pct: 20,
  referrer_discount_months: 12,
  referrer_max_months_ahead: 36,
  invitee_bonus_months: 1,
  invitee_offer_months: 12,
  qualify_hold_days: 14,
} as const;
