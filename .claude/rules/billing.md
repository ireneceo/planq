---
paths:
  - "dev-backend/services/billing.js"
  - "dev-backend/services/trial.js"
  - "dev-backend/services/plan*.js"
  - "dev-backend/services/admin{Billing,Discount}.js"
  - "dev-backend/services/addonBilling.js"
  - "dev-backend/services/refund*.js"
  - "dev-backend/services/stripe*"
  - "dev-backend/routes/plan*.js"
  - "dev-backend/routes/admin_billing.js"
  - "dev-backend/routes/admin_workspace_billing.js"
  - "dev-backend/routes/admin_refund.js"
  - "dev-backend/routes/auth*.js"
  - "dev-backend/routes/stripe*.js"
  - "dev-backend/config/plans.js"
  - "dev-frontend/src/pages/Settings/PlanSettings.tsx"
  - "dev-frontend/src/pages/Settings/BillingSettings.tsx"
  - "dev-frontend/src/pages/Settings/CheckoutModal.tsx"
  - "dev-frontend/src/pages/Register/**"
  - "dev-frontend/src/pages/Admin/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 체험·선결제·체험 중 환불

## 체험 선택지 — 「무료 14일」 vs 「지금 결제하고 1개월 추가」 (2026-09-23 박제)

> Irene: *"결제를 지금 하면 1달 무료가 되는 거 추가하고 … 2달 후 결제되는 거지."* ·
> *"카드 결제 자동구독이 중요한게 아니라 결제를 시키는 것이 중요한건데"*

**선불 상품이다. 자동청구(카드 정기결제)는 이 기능에 필요 없다.** 지금 1개월치를 받고
**첫 기간만 2개월**로 주면 끝이고, 2개월 뒤에는 기존 갱신 흐름(`ensureRenewalPayment`)이
그대로 청구를 만든다. 자동청구를 끌어들이면 R=1(해외 법인 정기과금·정기결제 사전고지)이 되는데
**이 요구사항은 그것을 필요로 하지 않는다** — 내가 한 번 범위를 부풀렸다가 되돌렸다.

- **기간 공식은 `services/billing.js computePeriodEnd()` 하나다.** 보너스는 `markPaymentPaid` 의
  **`wasFirst`(pending → active)일 때만** 더한다. 갱신에도 더하면 한 번 고른 사람이 영원히
  1개월씩 공짜가 된다. 라우트나 cron 이 기간을 따로 계산하기 시작하면 갈라진다.
- **개월 수의 정본은 `config/plans.js TRIAL_OPTIONS` 다.** 라우트는 **선택지 코드**만 받는다 —
  본문으로 개월 수를 받으면 `bonus_months: 12` 를 적어 1년을 가져간다. 모르는 코드는 **0**(fail-closed).
- **자격도 서버가 판정한다** — `billing.isFirstPlanPayment()`(그 워크스페이스에 `kind='plan'` ·
  `status='paid'` 결제가 0건). 안 걸면 해지 후 재결제로 무한히 1개월씩 받는다.
  화면은 `status.prepay_bonus.available` 만 본다(결제 이력을 스스로 세지 않는다).
- **결제 수단과 무관하다.** 선불이라 카드·계좌이체 둘 다 된다 — 2026-09-23 실측으로 **돈 내는 6건이
  전원 계좌이체**인데 카드 전용으로 두면 실제 고객이 아무도 못 고른다.
- **결제를 안 하면 새로 만들 게 없다** — 체험이 끝나면 무료로 내려간다(2026-11-25 — 옛 D+14 past_due → D+21 잠금은 없어졌다).
  「결제 안 하면 취소」가 그대로 성립한다.
- **문구** — 「2개월 뒤 다음 결제 · 그 전에 해지하면 추가 청구 없음」 + **이미 낸 1개월치는 환불
  대상이 아님**을 같이 적는다. 「2달 안에 취소하면 된다」만 쓰면 «돈이 안 나간다» 로 읽혀
  청약철회 7일과 부딪힌다.
- 회귀: `node scripts/e2e/run.js --suite prepay` (3폭 · 카드 가시성 · 문구 보간 · 모달이 «2개월» 을
  말하는가 · **검사기가 만든 pending 결제 원복**). 자격 없는 계정에서는 **안 보이는 것이 정답**이라
  그대로 판정한다.

> ★ **Stripe 는 «카드 1회 결제» 까지만 붙어 있다** (2026-09-23 전수 확인). `mode:'subscription'` 0건 ·
> `stripe.subscriptions`·`setupIntents`·`off_session` 0건 · webhook 은 `checkout.session.completed` 와
> `payment_intent.succeeded` 둘만 받는다. 「Stripe 카드결제 완료」(2026-07-08) 보고는 **사실**이고,
> 자동 정기청구는 로드맵상 뒤 단계다. 둘을 같은 말로 쓰지 말 것 — 「결제가 안 된다」로 읽힌다.

## 체험 플랜은 **가입 때 고른다** — 혼자 Starter · 팀 Basic · 큰 팀 Pro (2026-10-09 박제)

> Irene: *"처음에 혼자 쓸지 말지 선택 가능한거 아니야? 플랜마다 다른 거잖아."* (Starter 1명 체험이라 새 팀이 첫날 초대에서 막혔다)

- **새 워크스페이스의 체험 필드는 `config/plans.newTrialBusinessFields(planCode)` 하나**가 만든다(가입·구글/애플·두 번째 워크스페이스).
  모르는 값·없는 값 → **starter**(가장 좁은 쪽). 화면 기본 선택은 basic(요금제 «추천»). `plan: 'starter'`·`14 * 24 * …` 리터럴은 가드 `--category=trialplan` 이 막는다.
- **체험 중 플랜 바꾸기는 `POST /api/plan/:biz/trial-plan` 하나**(옛 start-trial 도 같은 처리기). 판정 `planEngine.canSwitchTrialPlan`(체험 중 ∧ 기간 안 ∧
  플랜 결제 0건 ∧ 면제 아님) = /status `trial_plan_switch`. 체험 종료일은 바뀌지 않는다 · 내릴 때 인원 등이 넘으면 409 `over_limit` ·
  옛 금액 사전청구는 `billing.replacePendingCheckout` 로 닫는다(cron 이 다음 날 새 플랜으로 다시 만든다).
- **체험 중 비용 캡** — 혼자(Starter) Cue 월 150(2026-12-06 50→150, 무게 도입)·녹음 60분 · 팀(Basic·Pro) Cue 300·녹음 300분(`config/plans.trialCostCaps(plan)` 한 곳). `getEffectiveLimits` 가 덮으므로 게이트가 실제로 막는다.
  화면의 사용량·남은 횟수는 `/status.effective_limits` 를 읽는다(`plan.limits` 는 정가라 캡을 모른다).
  (옛 «유예 7일엔 캡이 풀린다» 구멍은 체험 유예가 없어지며 닫혔다 — 2026-11-25)
- 이력 reason 은 ENUM 이라 `trial_start` + 메모로 남기고, 감사 `plan.trial_plan_change` 로 가른다(운영 스키마 변경 없이).

## 체험 중 결제는 **체험이 끝나기 전에 해지하면 전액 환불**한다 (2026-10-09 박제)

> Irene: *"결제를 먼저 하면 +1달 주는 거 안내해서 결제유도 하자. 체험기간은 그대로 주고 체험기간엔 환불 가능."* → A안 *"권고대로 설계해"*
> 설계 정본: `docs/TRIAL_REFUND_DESIGN.md` (Fable 설계)

- **자격은 `billing.trialRefundability` 한 함수** — «체험 중 결제» = 낸 돈의 유료 기간이 아직 시작 안 됨(`period_start == trial_ends_at` ∧ `> 기준 시각`) ∧ 그 구독이 active ∧ 체험 환불 0건(워크스페이스당 1회).
  요청·`/status.trial_refund`·관리자 처리가 같이 쓴다. 관리자 처리의 기준 시각은 **사용자가 요청한 시각**이다.
- **요청은 상태를 바꾸지 않는다**(payments 의 `refund_requested_*` 칸만 — 결제 paid·서비스 그대로). 되돌리는 문은 **`services/refund.refundPayment` 하나**:
  mode `trial` = 결제 refunded · 구독 canceled(`trial_refund`) · 워크스페이스 trialing(종료일 불변, 이미 끝났으면 past_due + 유예 7일) ·
  mode `manual` = 옛 관리자 [환불] 그대로(결제만). Stripe 카드 환불은 `via_stripe:true` 일 때만, 트랜잭션 **밖에서 먼저**(idempotencyKey).
- **환불 계좌는 `payments.refund_account_enc` 암호문** — 읽는 문은 관리자 `GET /api/admin/payments/:id/refund-account` 하나(열람 감사), 처리·취소 때 파기.
  회귀 `health-check --category=secrets`(응답 원문에 계좌번호 0).
- 운영: `scripts/migrate-trial-refund.js`(멱등, 배포 슬롯 등록 — 모델이 SELECT 하므로 코드보다 먼저). 약관 제4조에 한 줄 추가(버전은 안 올림 — 이용자에게 유리한 변경).


## 미결제 플랜 청구 = 플랜 + **현재** 애드온 (2026-11-15 박제 · Fable 설계 R1~R10)

> Irene: *"멤버를 추가해도 결제금액이 같아."* — 유예 중 갱신 청구(베이직 39,000)가 애드온 추가 **전에** 만들어져 멱등 재사용됐고,
> 애드온은 따로 «일할» 청구가 됐는데 기간 끝이 이미 지나 **1일치(163원)** 로 잡혔다. 그 청구는 화면 어디에도 안 보였다.

- **불변식**: 얼지 않은 pending 플랜 결제의 금액 = `billing.buildRenewalLines(그 구독, 현재 biz)` 합. 맞추는 문은 **`services/pendingPlanSync.syncPendingPlanAmount` 하나**.
- **애드온을 바꾸는 4문이 같은 트랜잭션에서 부른다** — 신청(`requestAddon`)·해지(`cancelAddon`)·환불 회수(`refund.refundPayment`)·관리자 `services/adminBilling.setAddonUnits`(2026-12-28 — 옛 `/addons/apply` 는 없앴다).
  새로 `addon_*` 를 쓰는 문을 만들면 같이 부른다. 첫 체크아웃(`createPendingSubscription`)도 같은 내역 함수로 만든다.
- **얼었다** = `notify_paid_at`(입금했어요) 또는 `stripe_session_id`(카드 결제창, 트랜잭션 전 `releaseStripeSession` 이 만료 시도). 얼면 금액을 안 바꾼다.
- **신청 청구 = A(지금 기간 일할) + B(다음 기간)** 독립: A 는 active 구독 기간이 돌 때만(연간 상한 12개월·구독 통화) · B 는 pending 에 접기 /
  pending 없으면 다음 청구가 포함 / 얼었고 A 없으면 한 기간 전액 별도. **유예엔 일할 없음. 체험 중에는 신청 자체를 거절한다**(`addon_trial_blocked` · D84 2026-12-23 — 옛 «체험 중 무료» 폐지. 체험 때 이미 늘려 둔 몫은 회수하지 않고 첫 결제부터 포함).
- 잠금 순서 pay → biz(markPaymentPaid 와 같다). 금액이 바뀌면 커밋 뒤 새 금액 입금 안내(인증 메일만).
- 화면: `/status.pending_payment.line_items` 로 카드에 내역 · 신청 문구는 `mode`(folded·prorated·separate·next_bill).
- 옛 청구: `scripts/backfill-pending-addon-sync.js`(dry-run 기본, 배포 슬롯 `--apply`) — 유예·체험 중 애드온 일할 청구는 `folded_into_plan` 으로 닫는다.


## 무료 플랜 · 30일 팀 체험 · 체험 끝은 «무료로» (2026-11-25 박제)

> Irene: *"우리도 무료로 사용하기가 필요한 것 같아"* → 마케팅·세일즈 의견 → ① *"권고대로 진행해 줘"* (설계·판정 `docs/FREE_PLAN_PROPOSAL_2026-11-25.md` · Fable 2회)

- **무료 = 혼자 + 작은 규모** — 멤버 1 · 입장한 고객 3 · 진행 중 프로젝트 2 · Cue 20 · Q Note 60분. 1곳당 월 외부 원가 상한 약 600원. 숫자는 `config/plans.js` free 한 곳.
  올리기는 쉽고 내리기는 어렵다 — 내리는 변경은 Irene 결정. 클로바 300분에 맞추지 않는다. «평생 무료» 를 약속하지 않는다(요금표 `pricingPage.freeNote`).
- **체험 기간은 혼자 14 · 팀 30** — `TRIAL_DAYS_BY_PLAN`. 새 생성 지점은 `newTrialBusinessFields` 만(가드 trialplan 그대로).
- **체험 끝 = `services/trial.expireTrialToFree` 한 함수** — 잠그지 않는다. 사전청구 구독 canceled(`trial_expired_no_payment`) · 이력 `trial_end`(from = 체험 플랜) ·
  active 구독이 있으면 무료로 안 내리고 active 로 맞춘다. 늦은 입금은 `subscriptionConfirmability` 가 무료에서도 되살린다(plan_mismatch 예외 = 무료).
  옛 잠금 행은 `scripts/migrate-locked-trial-to-free.js`(배포 슬롯 · 다른 이유의 canceled 는 안 건드림 · 메일 없음).
- **팀 체험은 무료에서 한 번** — 판정 `planEngine.teamTrialAvailability` 한 곳(`/status.team_trial` · `POST trial-plan` 무료 분기 · 화면 LimitReachedDialog·PlanSettings 는 이 값만 본다).
  «썼나» 는 플랜 이력(`trial_start` → basic/pro 또는 `trial_end` ← basic/pro)으로 읽는다 — 이력을 남기지 않는 새 체험 경로를 만들면 같이 남긴다.
- **사람 손(시작 안내 30분)은 팀 체험에만** — `onboardingCall.availability` `solo_trial`. 무료·혼자 체험은 도움말로(Irene 시간 보호).
- 2단계(PlanQ 표시·초과 자료 읽기 전용·휴대폰 인증·메일 상한·원가 총상한 등)는 설계 문서 §8 «아직 안 한 것».

## 추천(리퍼럴) — 추천한 곳 1년 20% · 새 곳 첫 결제 1개월 더 (2026-12-08 박제)

> Irene: *"친구는 쓰고 있는 사람이잖아. 그냥 앞으로 1년 20% 하고, 신규 가입자 한달 무료. 이렇게 하자."* · 정본 `docs/REFERRAL_PROPOSAL_2026-12-08.md` §6

- **숫자는 `config/plans.js REFERRAL_POLICY` 한 곳** — 화면은 `/api/plan/:biz/referral` 의 `policy` 를 그대로 쓴다(따로 적지 않는다).
- **할인은 청구 줄이다, 크레딧이 아니다** — `businesses.referral_discount_until` 이 남았으면 `billing.buildRenewalLines` 가 `kind:'referral_discount'`(음수) 줄을 넣는다.
  그 칸을 바꾸는 문은 `services/referral.grantReward` 하나(pay → biz 잠금 · `syncPendingPlanAmount` · 감사 `referral.rewarded`). 칸을 직접 고치면 미결제 청구 금액이 갈라진다.
- **새 곳의 1개월은 `bonus_months` 의 기존 길** — `createPendingSubscription` 에서 `max(선결제 보너스, 추천 1)`(겹치지 않음). 자격은 `referral.inviteeOffer` 한 함수(요금제 카드·첫 체크아웃 생성이 같이 본다).
- **귀속은 워크스페이스를 만드는 문 하나**(`workspaceCreate` → `attributeNewWorkspace`) — 새 고객(다른 워크스페이스 0)만 · 직원·같은 사업자번호 거절.
- **보상 시점은 매일 cron `referral.processDue`** — 두 번째 월 결제(연간 = 첫 결제) + 14일. 환불이면 되돌리고, 입금자 같으면 held(관리자 판단). **요금제가 싸든 비싸든 같은 처리다**(Irene 2026-12-08 «같은 프로세스로 가. 왜 다르게?» — 한때 넣었던 싼 플랜 보류 `lower_plan` 은 뺐다. 옛 dev 행 표시용 문구만 남김).
- 줄 종류(`kind`)를 늘리면 **세 곳**(요금제 `renderChargeLines` · `PaymentHistory` · 영수증 PDF `billing.js` lineRows)을 같이 고친다 — 모르는 kind 가 «애드온»·«플랜» 으로 떨어진다(영수증이 할인 줄을 «플랜» 으로 찍었다 — Fable 완료 검증 B2).
- **조건은 «서로 다른 유료 기간»** — 첫 유료 기간 시작 + 27일 뒤에 시작하는 기간의 결제(건수로 세면 같은 날 두 번 결제로 채워진다 · B1). 지급 시각 = 그 결제 + 14일과 그 기간 시작 중 늦은 쪽.
- **되돌리는 문은 `referral.revokeReward` 하나**(관리자 [지급 취소] — 같은 잠금·동기화·감사 `referral.revoked`). 이미 할인이 실린 미결제 청구는 기간이 끝나도 할인을 유지한다(`keepReferralDiscount`) — 지급 취소로 칸이 비면 빠진다.

## 추가 구매는 칸 하나에 파는 것 하나 (2026-12-15 · Cue 200회 묶음 · Fable 설계 B)
- `config/plans.ADDONS` 를 도는 곳(갱신 청구 `renewalAddonLines`·살 수 없는 칸·카탈로그·프롬프트)은 **Business 칸 하나에 추가 구매 하나**를 전제한다 — 같은 칸에 둘을 두면 갱신 때 같은 몫이 두 번 청구된다.
- 단위를 바꿀 때는 새 칸을 만들지 말고 다시 센다(Cue 1,000회 → 200회×5). 옛 코드는 `LEGACY_ADDONS` — `getAddon` 은 둘 다(옛 결제·환불·해지·영수증), 신청·미리보기는 `getSellableAddon`(옛 코드 400).
- 검사 `health-check --category=money` money-5(칸 중복 · Cue 줄 = cue_200×5 · 옛 코드 읽기만).

## 가입 설문 — 답하면 첫 결제 1개월분 20% (2026-12-15 · Irene «답하면 첫달 20% 할인» → «권고대로» · Fable 설계 DESIGN-FIX 반영 `docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md` §9)
- **숫자는 `config/plans.js SIGNUP_SURVEY_POLICY` 한 곳**(20% · 90일 · 7일 전 알림). 판정·금액은 `services/signupSurvey` 한 곳 — 화면은 `GET /api/plan/:biz/signup-survey` 만 본다.
- **할인은 청구 줄이다** — `kind:'survey_discount'`(음수) = 첫 플랜 결제의 **1개월 정가** × 20%(연간이어도 1개월치). `buildRenewalLines(…, { surveyOffer })` 가 넣고, 자격 `offerForInvoice` = 기한 안 ∧ `isFirstPlanPayment`.
  기한은 **청구서를 만든 시각** 기준 — `pendingPlanSync` 는 그 결제의 `created_at` 으로 다시 판정한다(기한이 지나도 이미 만든 청구의 할인은 유지).
- **겹침** — 보너스 달(선결제·추천 중 하나, 최대 1)과는 겹친다 · % 할인끼리는 겹치지 않는다(추천한 곳 20% 줄이 있으면 설문 줄은 안 넣는다).
- **자격** — 대표만 · 워크스페이스당 1번 · 면제·이미 결제·새 고객 아님(다른 워크스페이스를 가졌던 사람, 지운 것 포함)이면 답은 받고 할인은 없다(`offer_skip_reason`).
- 줄 종류를 읽는 세 곳(요금제 `renderChargeLines` · `PaymentHistory` · 영수증 PDF lineRows)에 `survey_discount` 가 들어가 있다. 앱(네이티브) 안에서는 할인 문구를 싣지 않는다.
- 효과 판정(8주 응답률 ≥60% · 모호한 답 ≤20% · 6개월 첫 결제 수 전후 비교)이 나쁘면 할인만 걷고 설문은 남긴다 — 관리자 > 가입 설문(`/admin/signup-surveys`).

## 갱신도 기간 끝 전에 미리 청구한다 — 자동 결제는 아니다 (2026-12-17 · D57 · Irene «Fable 체크해» → Fable 판정 A · `docs/RENEWAL_EARLY_BILL_DESIGN.md`)
> 지메이트(ws21): 첫 달을 카드로 냈는데 기간 끝까지 다음 청구가 없었고, 끝난 뒤에야 계좌 안내만 갔다 — «구독처럼 안 이어진다».
- **한 곳 `services/renewalEarly.js`** — cron 0단계 `runEarlyStep`: active ∧ `now < 기간 끝 ≤ now + N일`(월간 7 · 연간 14, `RENEWAL_EARLY_DAYS`) → `billing.ensureRenewalPayment(s, { early:true })`.
  미리 내면 `resolvePeriodStart` 가 옛 기간 끝에서 잇는다(날짜 손실 0 · 보너스 0). 멱등 = 그 구독의 pending 재사용. 1~4단계는 안전망으로 그대로.
- **예약 플랜 변경이 걸리면 미리 청구하지 않는다**(`scheduled_change_deferred`) — 새 pending 구독은 기간 끝이 없어 «지금» 시작 + 옛 active 를 즉시 replaced → 낸 기간이 잘린다.
  안내만 1회(`renewal_scheduled_change`). 미리 청구 뒤 다운그레이드를 예약하면 `closeEarlyRenewalForSchedule` 가 그 청구를 닫는다(입금 통보·카드 결제 중이면 409 `renewal_payment_in_progress`).
  «결제됨·시작 전» 상태로 없애려면 별도 설계.
- **단계는 `renewalEarly.stageOf` 한 함수** — upcoming(기간 안) · overdue(past_due·grace) · first. `/status.pending_payment.stage·due_at`(billing.findPayablePending 이 싣는다) · 메일 문구 · 배너 `renewal_due`(중립색·대표만·«연체» 낱말 없음)가 같은 값.
- **안내 셋, 멱등 키 = 결제 번호** — 메일 template `plan_renewal_<stage>`(EmailLog) · 앱 `renewal_<stage>`(Notification): upcoming(청구 생성) · last_day(D-1) · overdue(past_due→grace 때 — 미리 청구가 있으면 4단계가 안 만들어 연체 메일이 0통이 되던 빈틈).
  연체 안내는 막 넘어간 구독(48시간)만 · 기간 끝난 뒤 만든 청구의 옛 안내(`plan_request`)가 이미 갔으면 메일 다시 안 보냄. 문구에 «자동으로 결제되지 않습니다» · 권유 문장 없음(D56).
- 회귀(실호출 28개, 이 날 시험): D-8 0·D-7 1·재실행 1 · 미리 결제 기간 이음 · 연체 메일 1통 · 예약 0+안내 1 · 예약 시 닫힘·409 · 애드온 A+B · 면제 0 · 양성 대조(창 0일 → 0).

## 한도에 걸린 AI 는 그 자리에서 승인하고 이어 쓴다 (2026-12-23 박제 · D83 · Fable 설계)

- **체험 중 추가 구매 판정은 `addonBilling.trialBlocksAddon(biz)` 하나**(신청·승인·목록 `trial_blocked` 가 같이 쓴다). 체험 중에 플랜을 결제하면 active 가 되어 풀린다. 새 신청 문을 만들면 이 함수를 지난다.
- 보일 버튼은 서버 `services/limitApproval.js` `state()` 만 정한다(승인 가능·무료·체험·면제·우리 장애). 화면은 공용 `components/Common/LimitApproveAction.tsx` 하나 — 새 한도 화면도 이것을 붙인다.
- 승인은 확인창에서 본 quote 를 같이 보내고, 그사이 달라졌으면 409 `quote_changed`. 확인창은 공용 `components/Common/TopupDialog.tsx` 하나(설정 «충전» 카드·한도 창·녹음 띠·메일 링크가 모두 이 창). 메일 링크 `?approve=<묶음>` 은 창까지만 연다.
- (매달 추가) 연간 구독의 «월 N» 은 `quote.monthly_amount` 다 — `next_period_addon_amount` 는 1년치.
- 알림은 `services/usageLimitNotice.js` — 단계(80·100)·한도값마다 한 번(`usage_limit_notices` UNIQUE), 받는 사람은 대표·관리자. 종·푸시는 승인·결제를 말하지 않는 문구, 승인 안내는 메일에만.

## 원가 경보 · 무거운 일의 횟수 (2026-12-24 · D90)
- 프로젝트 전체 일정 = Cue 8회. «이 요청이 그 모드인가» 는 `aiTaskPlanner.usesProjectPlan` **하나** — 사전 한도 검사·처리·기록이 같이 읽는다. 무게가 1보다 큰 일이 막히면 응답 `needed` 로 «8회 필요 · 5회 남음» 을 말한다.
- 결제 고객의 월 원가 ÷ 순수입(부가세 제외)이 60%·100% 를 넘으면 `services/marginAlert` 가 플랫폼 관리자에게 **메일만**, 달·단계마다 1번. 단가·환율은 `config/plans.js MARGIN_POLICY` 한 곳(할인이 끝나는 날짜로 갈린다). 고객에게 알리거나 막지 않는다.
- 회귀 `cd dev-backend && node scripts/check-margin-alert.js`(13) · `node scripts/check-project-plan-cue.js`(4 · 실제 AI 2번).

## 필요한 만큼 한 번 충전 — 녹음 5시간 · Cue 200회 (2026-12-24 · D90 ④ · 설계 docs/AI_USAGE_CONTROL_DESIGN.md A)
- 상품 `config/plans.TOPUPS`(매달 추가 `ADDONS` 와 다른 목록), 잔액·권장 수량·신청·월 정산은 **`services/usageTopup.js` 한 곳**. 화면은 `quote`·`topups` 값만 읽는다. 옛 매달형 `qnote_10h`·`cue_200` 은 `sellable:false`(보유분은 해지까지 청구·적용).
- 이번 달 한도 = 기본 한도 + 남은 충전분(`plan.getEffectiveLimits` 가 더함). 그달 기본 몫을 먼저 쓰고 **달이 바뀔 때** 넘친 만큼만 만료 빠른 것부터 뺀다(`usage_topup_months` 한 줄을 잡은 쪽만). 기한은 산 달의 다음 달 말일.
- 충전분은 그 **결제가 pending·paid 일 때만** 한도에 든다 — 취소·환불은 어느 문으로 하든 저절로 닫힌다. 보상성 환불만 `keep_after_refund`.
- 입금 전에 열리므로 미결제 충전이 있으면 새 충전 거절(`topup_unpaid`) · 종류마다 한 달 4묶음(`topup_month_limit`) · 무료·체험·면제 거절.
- **동시 신청은 이름 잠금만으로 못 막는다** — 이름 잠금은 커밋보다 먼저 풀린다. 잠근 뒤 미결제 행을 `FOR UPDATE` 로 읽어 앞 신청의 커밋을 기다린다(실측: 셋 눌러 청구서 둘).
- 회귀 `cd dev-backend && node scripts/check-usage-topup.js`(32).

- **안 낸 충전 닫기는 `usageTopup.cancelUnpaid` 하나** (2026-12-25) — 대표·관리자는 «하나도 안 썼고 입금 통보 전» 만(쓴 뒤 취소가 되면 공짜), 플랫폼 관리자는 미입금이면 언제나.
- **멤버별 사용량은 `services/memberUsage` 한 곳** (2026-12-25 · D90 ⑤) — 한도 원장은 `cue_usage` 그대로, `cue_usage_member` 는 «누가» 만 나눈다(사람 없는 일 = user 0). 월 합계만 내고 날짜·제목·금액·순위는 응답에 넣지 않는다. 검사 `check-member-usage.js` · `e2e/member-usage-canary.js`.
- **멤버별 월 한도는 `services/memberLimit.check` 하나 · 문은 둘** (2026-12-25 · D90 ⑥) — `plan.can(use_cue·use_qnote)` 와 `cue_orchestrator.checkUsageLimit`(메일·번역·추출 등)이 같은 함수를 부른다. 새 AI 기능은 둘 중 하나만 지나면 걸린다.
  사람이 시키지 않은 일은 `automatic: true` 로 부르고 **기록도** `recordUsage(..., { automatic: true })` — 요청 문맥(ALS)이 뒷일까지 이어져, 안 적으면 마지막에 말한 사람 몫이 된다.
  워크스페이스 한도가 먼저 · 행 없음/NULL = 제한 없음 · 0 = 끔 · 대표·Cue(role ai)에는 못 건다 · 관리자도 자기 한도는 스스로 못 바꾼다. 막힌 응답에는 `X-Planq-Member-Cap` 표지가 붙고 화면은 `utils/limitSignal` 이 «내 한도» 창을 띄운다(충전·플랜을 말하지 않는다). 검사 `check-member-limits.js` · `e2e/member-limits-canary.js`.

## 관리자가 고르는 종료일은 «그 날 끝까지» 다 (2026-12-27)

> Irene: *"플랫폼관리자가 체험 면제관리할 때 시간이 뭐야? 왜 시간? 9시야?"*

날짜만 받은 값을 `new Date('YYYY-MM-DD')` 로 저장하면 UTC 0시 = 한국 **아침 9시**에 끝난다. 체험·유료 만료·면제 종료일은
`utils/datetime.untilInTz(값, 워크스페이스 시간대)` 로 그 날 23:59:59 를 저장하고, 화면은 `pages/Admin/untilDay` 로 날짜만 보인다.

## Starter 멤버 추가 — 단가·상한은 «청구서의 요금제» 로 정한다 (2026-12-28 박제 · D115 · Fable 설계 · `docs/STARTER_TEAM_DESIGN.md`)

> Irene: «Starter 요금제를 1~3명이 답답하지 않게» — 1명 월 6,900원($7), 최대 2명(총 3명). Basic 4,900원($5) · Pro 3,900원($4 — 2026-12-28 D116).
>
> **D116** — 요금제가 바뀌는 청구서(Starter·Basic·Pro 어느 방향이든)는 `memberSeats.unitsForSeats` 로 **쓰는 자리 − 새 요금제 기본 인원** 만 싣는다. 산 수(`addon_members`)를 그대로 옮기지 않는다.
> 같은 요금제 갱신만 산 수 그대로. 결제 확정은 청구서에 실린 수와 그때 쓰는 자리 중 큰 쪽(입금 전에 들어온 사람은 다음 갱신부터 청구). 바꾸는 청구서가 결제 전이면 멤버 추가 409 `plan_change_pending`. 검사 `dev-backend/scripts/check-starter-seats.js`.

- **숫자는 `config/plans.js ADDONS.member.plan_terms` 한 곳**(단가·상한·AI 몫). 읽는 문은 `addonUnitPrice`·`addonMaxUnits`·`memberSeatAi` 뿐 —
  `price_monthly[통화]` 를 직접 읽으면 Starter 가 4,900원으로 청구된다(가드 plancopy 의 `directAddonPrice` 가 막는다).
  같은 칸(`addon_members`)을 쓰는 상품을 새로 만들지 않는다 — 두 번 청구된다.
- **청구서의 인원 수는 `services/memberSeats.invoiceMemberUnits` 하나** — 요금제가 바뀌는 청구서는 **쓰는 자리**(초대 포함)로 다시 세고,
  같은 요금제 갱신은 산 수(D116). 바뀌는데 `memberSeatsUsed` 를 안 넘기면 던진다(조용히 0 금지).
- **확정 때 `addon_members`** — 요금제가 바뀌면 그 청구서에 실린 수(낸 만큼) · Starter → 무료 = 0. 남은 기간은 환불·이월하지 않고 결제 전에 알린다.
- **AI 몫은 `plan.getEffectiveLimits` 가 계산한다** — `addon_cue_actions`·`addon_qnote_minutes` 칸에 쓰지 않는다(쓰면 갱신 때 Cue 줄이 또 청구된다). 체험 중 0.
- **막는 것** — 상한 넘는 신청·미리보기 409 `addon_max_exceeded`(이미 산 수 포함) · 관리자 수동 적용 400 · 쓰는 자리 해지 409 `members_in_use` ·
  다른 요금제로 바꾸는 미결제 청구가 있으면 멤버 추가 409 `plan_change_pending` · 3명 넘게 Starter 로 409 `over_limit`.
  예약한 뒤 4명이 되면 예약을 지우고 지금 요금제로 청구하며 대표에게 한 번 알린다(`cancelStarterSchedule`).
- **바꾸려다 만 청구는 고객이 직접 닫는다** — `services/planChangeCancel`(`POST /change/cancel`, 화면 «바꾸지 않기»). 업그레이드 창은 여는 순간 청구서를 만들어,
  닫는 길이 없으면 Starter 는 멤버 추가가 막힌다. 갱신·예약 내리기·입금 통보한 청구는 못 닫는다. 결제 창은 **같은 요금제·주기**의 미결제 건만 다시 연다(«프로» 창에 베이직 금액이 떴다).
- **화면은 금액을 계산하지 않는다** — `GET /api/plan/:biz/change/preview`(청구서와 같은 내역 함수)를 `PlanChangeNote` 가 보인다.
- **대화방 한도 = 열려 있는 방만**(`conversationLifecycle.countedWhere` — 사용량 표시·게이트 같은 술어). 보관 풀기와 끝난 프로젝트 다시 열기는
  한도를 확인하고, **고객이 써서 저절로 열리는 것은 막지 않는다**(#240).
- **인원 안내(D134)** — 대상 줄에 인원 범위 금지 · 멤버 칸은 기본 인원만 · 상한은 추가 단가 옆 한 번. 상한을 넘게 고르면 수량을 자르지 말고 신청을 막고 `useStarterFullCopy` 문장 + «Basic 요금제 보기»(비교표로 이동 — 결제 창은 여는 순간 청구서가 생겨 바로 열지 않는다). «더 저렴» 금지(가드 plancopy).
- 검사 `cd dev-backend && node scripts/check-starter-seats.js` — 기대 금액을 손으로 적었다. 요금을 바꾸면 같이 고친다.

## 관리자 할인 · 관리자 추가 옵션 (2026-12-28 박제 · D122·D123 · Fable 설계 · `docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md`)

> Irene: *"요금설정에서 플랫폼관리자가 옵션들은 추가를 못해 … 할인적용 기능이 없어. 얼마나 몇% 할인 같은 것도 면제처럼 적용해야지."*

- **계산은 `services/adminDiscount.discountLine` 한 곳**, 붙이는 곳은 `billing.buildRenewalLines` 하나. 칸(`FIELDS`)을 안 읽고 부르면 던진다 — `attributes` 를 고르는 새 조회는 `...adminDiscount.FIELDS` 를 펼친다.
- 플랜 + 매달 옵션 합에서 깎는다. 상한 90%(`config/plans.ADMIN_DISCOUNT_POLICY`) — 0원은 «결제 면제». 일할·충전 청구엔 안 붙는다. 금액형은 월 금액(연 결제 ×12)이고 저장한 통화의 청구서에만.
- 추천·설문 할인과 **겹치지 않고 큰 쪽 하나**(같으면 관리자 할인). 종료일은 «청구서를 만드는 시각» 으로 본다 — 이미 할인된 미결제 청구는 날짜가 지나도 유지, 관리자가 풀면 정가로.
- 쓰는 문은 `services/adminBilling` 의 `setDiscount`·`setAddonUnits` 둘뿐. 저장과 미결제 청구 맞추기가 한 트랜잭션, 입금 통보된 청구는 그대로.
- 관리자가 넣은 옵션은 **한도 즉시 · 돈은 다음 정기 청구부터**(일할 없음). 상한·판매 요금제는 고객과 같다. 쓰는 양 아래로는 못 줄인다(409 `in_use`).
- 사유(`admin_discount_note`)는 고객 응답에 싣지 않는다(`models/index.js` 직렬화 제외).
- 검사 `cd dev-backend && node scripts/check-admin-discount.js`(기대 금액을 손으로 적음) · `run.js --suite admindiscount`.

**플랜 비교표 (2026-12-28 · Irene «4개가 찌그러지게 표시 … 아래로 내려가면 보기 힘든 건 맞는데»):** `pages/Settings/PlanCompareTable.tsx` 한 곳. 어느 폭에서도 플랜을 **옆으로 나란히** 둔다 — 좁으면 쌓지 말고 항목 이름을 한 번만 쓴다(칸 폭 1000 이상 카드 · 560~999 왼쪽 이름 칸 · 560 미만 이름 띠). 기준은 화면이 아니라 표가 놓인 칸(`@container plancmp`) · DOM 한 벌 + subgrid. 항목을 더하려면 `rows` 배열에 한 줄. 회귀 `--suite plancompare`(`PC_VPS=390 PC_LANG=en`).
