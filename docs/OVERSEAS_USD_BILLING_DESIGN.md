# 해외 고객 USD 카드 구독 — 설계 (2026-12-08)

> Irene «권고대로»(외국인 사용성 점검 ① — 돈 쪽만 Fable 설계 1회). 점검 `docs/FOREIGN_USER_AUDIT_2026-12-08.md` P0 1~3.
> [Fable] 설계 판정 **DESIGN-READY** · [Opus] 정리. 구현 뒤 Fable 완료 검증 1회(금액·공개 가격).

## 확인한 사실
- `routes/plan.js:393` 본문 `currency` 를 검증 없이 받음 — 지금도 API 로 USD 를 보내면 $39 «계좌이체» 결제 건 + 한국어 입금 메일이 생긴다.
- 원화 가격은 부가세 포함가(`ko/plan.json:105`), 플랫폼 결제에 부가세 줄 없음.
- 애드온·리퍼럴·반올림은 이미 통화를 받음(`addonBilling.js`·`referral.discountLine`·`money.js` USD 2자리). Stripe 최소단위 변환도 같은 표.
- `billing.js:644` 플랜 변경 사유를 `KRW 가격 < sub.price` 로 가름 → USD 구독이면 틀림.
- `businesses.country` 칸 없음. `PLATFORM_BILLING_SPEC.md` §5(Irene 결정 #12) = «사업자 소재지 기준».
- 확인 못 함: Stripe 카드 환불 코드 경로 · 운영 Stripe 계정 USD 수취.

## 1. 누가 USD 인가 — 워크스페이스 «청구 국가» (화면 언어 아님)
- 새 칸 `businesses.billing_country` (2글자, NULL 가능). `KR` → KRW, 그 외 → USD.
- 한 함수 `services/billingCurrency.js resolveBilling(businessId)` → `{ currency, country, locked, methods }`:
  1. 살아 있는 구독(active·past_due·grace) 또는 입금 통보된 대기 결제가 있으면 그 통화로 **잠금**(locked).
  2. 없고 billing_country 있으면 그 나라.
  3. 둘 다 없으면 제안값(default_language=ko 또는 서울 시간대면 KR) — 결제창에서 나라를 고른다.
- 체크아웃은 본문 `currency` 를 **무시**, 잠기지 않았을 때만 `billing_country` 를 받는다. 잠긴 뒤 바꾸면 409 `currency_locked`.
- 기존 KRW 구독 그대로(백필 없음). 갱신·업그레이드·애드온은 구독 통화. 애드온 `|| 'KRW'` 폴백(`addonBilling.js:85,128`) → resolveBilling.

## 2. 통화별 결제 수단 (같은 함수의 methods)
- KRW: 계좌이체 + (Stripe 켜짐이면) 카드. USD: 카드만.
- USD 인데 Stripe 꺼짐 → 체크아웃 409 `usd_card_unavailable`(결제 건·메일 0), 화면은 달러 가격 + «Contact us».
- USD 결제 건에 notify-paid → 400. USD 는 입금 안내 메일 없음. 관리자 수동 확정(mark-paid)은 남김.
- `/api/plan/bank-info` 에 `currency`·`methods`·`locked` — 화면은 이것만 본다.

## 3. 세금
- USD: 표시가 = 청구액, 부가세 줄 없음(0%) «Prices in USD. No VAT added.» · KRW: 지금처럼 부가세 포함가.
- 세금계산서·사업자번호 칸은 KRW 일 때만. 서버도 USD 면 `tax_invoice` 버림.

## 4. 엮이는 것
- 리퍼럴 20% 그대로(Basic $39 → −$7.80 = $31.20). 보너스 개월 통화 무관.
- 애드온 USD 값 `config/plans.js`, 일할 소수 2자리.
- 업그레이드 = 지금처럼 새 기간 전액. `billing.js:644` 같은 통화 월가끼리 비교.
- 환불 = 결제 통화·수단 그대로. USD 카드 환불 코드 없으면 «관리자가 Stripe 에서 환불 후 기록».
- 메일·영수증 언어 = 받는 사람 `User.language`. 금액 표기 흩어진 곳(`billing.js:677,1061,1067`·`refundRequest.js:8`·`plan.js:560`) → `formatMoney(amount, currency, lang)` 하나. `planLine` name_ko 고정 → 언어.

## 5. 구현 순서
1. 서버: 마이그레이션(멱등) · billingCurrency.js · plan.js(checkout·notify-paid·bank-info·status) · billing.js(메일 분기·644) · addonBilling.js
2. 화면: PlanSettings(통화 토글·«USD 참고용» 삭제 → 서버 통화) · CheckoutModal(나라 선택·USD 카드만·세금계산서 숨김·`:66,109` KRW 고정 제거) · services/plan.ts · plan.json ko/en
3. 메일·영수증 ko/en(결제 메일·영수증 HTML `billing.js:1056~`)
4. 영어 랜딩 $ 가격·구조화 데이터 통화 — 운영 Stripe 확인 뒤

## 증명할 사례 (실호출 · DB 재조회 · Stripe 세션 unit_amount·currency)
| 입력 | 기대 |
|---|---|
| US · Basic 월 | 39.00 USD · unit 3900 usd |
| US · Pro 연 | 790.00 · unit 79000 |
| US · Basic 월 + 리퍼럴 | 39 / −7.80 = 31.20 · unit 3120 |
| US · Starter 월 + $5 애드온 2 | 19.00 |
| US · Starter 연 + $5 애드온 2 | 90 + 120 = 210.00 |
| US · $5 애드온 1, 30일 중 15일 남음 | 2.50 |
| KR · Basic 월(회귀) | 39,000 KRW |
| KR 인데 본문 currency USD | 39,000 KRW |
| 본문 JPY | 영향 없음 |
| KRW 구독 살아 있는데 billing_country=US | 409, 갱신 KRW |
| USD · Stripe 꺼짐 | 409, 결제 건 +0, 메일 0 |
| USD 결제 건 notify-paid | 400 |
| USD + tax_invoice | tax_invoice_requested=false |
| 웹훅 금액·통화 불일치 | 확정 안 됨 |
화면 3폭: 영어+US 에서 ₩·원·계좌·사업자번호 0건 / 한국어+KR 은 전과 같음. 가드 prepay·tenant·guard-invariants.

## 6. Irene 결정 (법·세무) — Fable 권고
1. USD 판매 주체·세금: 말레이시아 법인 0%·영수증 그 이름으로 되는가(말레이시아 거주 고객 서비스세, 한국 거주자가 해외 고르는 경우). 권고: 운영 켜기 전 세무사 1회 확인, 개발은 0% 진행.
2. 운영 Stripe: 카드 스위치 켤지·계정 USD 수취(정산 통화·환전 수수료). 권고: 켠다, 계정 확인 먼저.
3. 가격 차이 $39 vs ₩39,000 — 나라는 본인이 고름. 권고: 그대로 감수, 카드 발급국 검사는 나중.
4. USD 해외 송금 — 권고: 기본 안 내놓고 문의로만.
