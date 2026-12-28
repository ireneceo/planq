# Starter 를 1~3명이 답답하지 않게 — 설계 (2026-12-28 · 방 63bfcad7)

> Irene 요청 2026-12-28. 순서: [Opus] 사실 모으기 → [Fable] 원가·매출·한도·구조 판정 → 구현 → [Fable] 완료 검증.

## 0. 정해진 것 (Irene)
- 멤버 추가 1명 월 6,900원($7), 최대 2명(총 3명): 2명 16,800원 · 3명 23,700원. Basic·Pro 추가 단가 4,900원($5) 그대로.
- 2026-11-29 «Starter 는 혼자» 를 바꾼다. 기존 고객의 한도가 줄거나 요금이 오르면 안 된다.

## 1. 사실 — 원가 (§14 식: Cue 1회 최악 $0.007 · 녹음 분당 $0.0098 → 2027-02-13 부터 $0.0127 · 환율 1,400 · 부가세 뺀 순수입 · 카드 수수료·저장·메일 제외)
검산: 지금 Starter 44/53% → 52/62%, Basic 76/92 → 87/104, Pro 75/90 → 85/103 — 감사 문서와 일치.

| 경우 (Cue / 녹음 분) | 월 결제 지금 → 할인 끝 | 연 결제 지금 → 할인 끝 |
|---|---|---|
| 혼자 150/180 (지금) | 44 → 52% | 53 → 62% |
| 혼자 200/180 | 49 → 57% | 59 → 69% |
| 혼자 250/180 | 55 → 63% | 66 → 75% |
| **혼자 300/180 (안 ②)** | **60 → 68%** | **72 → 82%** |
| 추가 1명 몫 6,900원에 +150/+60 (안 ③) | 37 → 40% | 같음(연 = 월×12, 할인 없음) |
| 추가 1명 몫 6,900원에 +100/+60 | 29 → 33% | 같음 |
| 기본 300, 2명 (각 +150/+60) | 50 → 57% | 56 → 63% |
| 기본 300, 3명 (각 +150/+60 → 600/300) | 46 → 52% | 50 → 56% |
| Basic·Pro 추가 1명 몫 4,900원에 +150/+60 (안 ④) | 51 → 57% | 같음 |
| Basic + 1명(+150/+60) 전체 | 74 → 83% | 86 → 98% (추가 없을 때 92 → 104%) |
| 달러: 혼자 300/180 | 43 → 49% | 52 → 58% |

- 혼자 체험 14일 최악 원가: Cue 150 = $1.64 → $1.81 · Cue 300 이면 $2.69 → $2.86 (안 ⑤).
- 위에 안 든 것: Cue 에이전트(지금은 우리 회사만 켜짐)가 모두에게 켜지면 Starter 월 500원어치($0.36)가 더해진다 → 혼자 300/180 월 결제 66 → 74%.
- 개발 DB 11월 이후 실측 1회당: help $0.0048 · answer $0.0068 · ai_task_create $0.0085 · voice_capture $0.0080 · 나머지 대부분 $0.001 아래. (무게가 1인 answer·ai_task_create 가 0.007 에 가깝거나 넘는다.)
- 원가 경보는 요금의 60%·100% 에서 관리자에게 메일(D90). Pro 녹음은 «끝까지 써도 75%, 할인 끝 86%» 를 받아들인 전례가 있다.
- 운영 실제(12-23): 결제 고객 원가는 요금의 1% 안쪽. 고객에게 알려진 옛 규칙: 새 추가 상품 최악 원가 ≤ 40%(§10).
- 매출 견줌: Basic 39,000원 = 5명·고객 20·Cue 1,500·녹음 900분·5GB. Starter 3명 23,700원 = 3명·고객 10·2GB·(안대로면) Cue 600·녹음 300분.
  4명째부터는 Basic. Basic 3명 회사가 Starter 3명으로 내리면 월 15,300원 줄어든다.
- 개발 DB: Starter 결제 3·체험 29, Starter 인데 멤버 추가를 가진 곳 0(완료 검증 정정: 1곳 — 시험용 `[확인용]` 26004). 운영은 이 방에서 안 봤다(11-29 기록: 운영 Starter 멤버 추가 보유 0곳).

## 2. 사실 — 코드
**추가 구매** `config/plans.ADDONS.member` { price_monthly, unit 1, field addon_members, available_in [basic, pro] }.
- 가격을 읽는 곳: `services/addonBilling` renewalAddonLines(갱신·미결제 동기화·/status recurring_charge·원가 경보·첫 결제가 모두 `billing.buildRenewalLines(sub, biz)` 로 이것을 부름) · quoteAddon · requestAddonOnce / `routes/plan.js` GET addons 카탈로그 / `plans.trialSummaryForPrompt` / `services/brochure/content.js` / 화면 `AddonSection.tsx`(카탈로그 값) / 가드 `scripts/lib/guard-plan-copy.js` · `scripts/health-money.js`.
- 해지 `cancelAddon` 과 환불 `refund.refundPayment(manual)` 은 금액을 다시 계산하지 않는다(결제 행의 금액·`revokeUnitsInTx` 로 수량만) .
- 수량 상한은 지금 어디에도 없다(1~100 자름). 신청·관리자 `/addons/apply`(field+delta) 둘 다. 관리자 apply 는 플랜이 그 추가 구매를 파는지도 안 본다.
- **해지할 때 쓰고 있는 인원을 보지 않는다** — 2명 사서 초대·수락 뒤 해지하면 3명이 그대로 쓴다(한도만 1명 · 새 초대만 막힘). Basic·Pro 에도 지금 있는 구멍.
- AI 몫을 `addon_cue_actions`·`addon_qnote_minutes` 칸에 적으면 갱신 때 그 칸의 상품(cue_200·qnote_10h)으로 따로 청구된다 → 몫은 칸에 적지 않고 `plan.getEffectiveLimits` 에서 `addon_members × 몫` 으로 계산해야 한다.
- `getEffectiveLimits` 는 플랜과 무관하게 addon_* 를 더한다. 유료 → 무료로 내려갈 때(`billing.downgradeToFree`·`trial.expireTrialToFree`·환불)도 addon_members 가 남아 있으면 무료 한도 1 + N 이 된다(지금 있는 동작).
**체험** 체험 중 추가 구매는 거절(D84). 체험 캡(혼자 Cue 150·녹음 60분)이 덮은 다음 addon 을 더한다.
**플랜 바꾸기**
- 올리기 = 새 체크아웃(`billing.createPendingSubscription` — 그때의 addon_* 를 새 플랜 청구에 그대로 더함) → `markPaymentPaid` 가 플랜을 바꾸고 옛 구독 replaced. **새 기간은 «지금» 부터이고 옛 플랜의 남은 날은 환불·이월하지 않는다(현재 정책).** Starter+2명이 Basic 으로 가면 지금 코드로는 39,000 + 2×(단가) 가 되고 7명 한도가 된다.
- 내리기 = `routes/plan.js /change` 가 기간 말 예약(scheduled_plan). 막는 것은 «그 플랜에서 못 사는 추가 구매를 가졌나»(unavailableAddonFields → 409) 뿐, **쓰고 있는 인원은 서버가 안 본다**(화면 경고만). 기간 끝에 `ensureRenewalPayment` 가 예약 플랜의 pending 구독·청구를 만들고 입금되면 바뀐다. 미리 청구(D57)는 예약이 있으면 만들지 않는다.
- member 를 Starter 에서도 팔게 되면 Basic(추가 멤버 보유) → Starter 가 저 409 를 지나친다. Basic 5명 안에서 2~3명 쓰던 곳은 추가 구매가 0 이라 Starter 로 가면 한도 1명인데 2~3명이 남는다.
- 체험 중 전환 `plan_trial` 은 usageExceedsPlan 로 409 + 못 사는 칸 비움. 관리자 수동 변경 `admin.js PUT /businesses/:id/plan` 은 아무것도 안 본다.
**한도 세기**
- 프로젝트: active·paused 만 센다. 만들기 두 문(project_actions·복제)은 can('create_project') 를 지난다. **끝난 프로젝트 다시 열기(PUT status closed→active)는 한도를 안 본다.** 다시 열면 그 프로젝트의 보관된 대화방이 모두 돌아온다.
- 대화방: getUsage 와 can('create_conversation') 둘 다 보관한 방까지 센다(플랫폼 안내방만 뺌). 보관 판정은 `conversationLifecycle.isArchived`(status='archived' 또는 archived_at) 두 축. 다시 열기(unarchive, 대표·관리자)는 한도를 안 본다. **고객이 보관된 방에 쓰면 저절로 다시 열린다**(#240 — 고객은 절대 막지 않는다).
- can('create_conversation') 를 지나는 문은 새 대화·1:1 둘뿐. 프로젝트 만들 때 딸린 방·프로젝트 고객방·고객 온보딩·게스트 링크·전체 팀방은 한도를 안 본다(지금 동작).
- 무료 대화방 5 · 프로젝트 2. Starter 대화방 20 · 프로젝트 10. `usageExceedsPlan` 도 getUsage 값을 쓴다.

## 3. 물을 것 (Irene 이 Fable 에게 맡긴 것)
① Starter 프로젝트·대화방 무제한 ② Cue 150→300, 녹음 180 유지 ③ 추가 1명마다 Cue +150·녹음 +60 ④ Basic·Pro 추가에도 AI 몫 ⑤ 혼자 체험 Cue 150 유지.
그리고 구조: 단가·상한·몫을 둘 자리 · 상한 판정 · 올릴 때 추가 인원과 이미 낸 추가분의 남은 기간 · 내릴 때 3명 넘음과 단가 안내 · 한도 다시 열기 · 해지 때 쓰는 인원.

---

## 4. Fable 설계 판정 (2026-12-28 · 원문 그대로)

## Starter 1~3명 — Fable 설계·원가 판정 (2026-12-28)

읽기만 했다(파일·DB 변경 0, 다른 에이전트 호출 0). 운영 DB는 보지 않았다 — 운영 숫자가 필요한 곳은 «배포 전 확인»으로 적었다.

**결론: Irene 이 준 숫자는 전부 그대로 구현 가능하다.** ④는 «주지 않는다», ⑤는 «150 유지»로 판정했다. Irene 에게 물을 숫자는 없다.

---

### 0. 원가 검산 — `docs/STARTER_TEAM_DESIGN.md` §1 표와 일치

식: Cue 1회 $0.007 · 녹음 분당 $0.0098(2027-02-13부터 $0.0127) · 환율 1,400 · 순수입 = 요금 ÷ 1.1 · 연 결제 = 연 요금 ÷ 12.

| 경우 | 원가(지금 → 할인 끝) | 순수입(월 결제 / 연 결제) | 월 결제 | 연 결제 |
|---|---|---|---|---|
| 혼자 150/180 (지금) | 3,940 → 4,670원 | 9,000 / 7,500 | 44 → 52% | 53 → 62% |
| **혼자 300/180 (②)** | 5,410 → 6,140원 | 9,000 / 7,500 | **60 → 68%** | **72 → 82%** |
| 추가 1명 몫만 (6,900원에 +150/+60) | 2,293 → 2,537원 | 6,273 | 37 → 40% | 같음 |
| 2명 450/240 (16,800원) | 7,703 → 8,677원 | 15,273 / 13,773 | 50 → 57% | 56 → 63% |
| 3명 600/300 (23,700원) | 9,996 → 11,214원 | 21,545 / 20,045 | 46 → 52% | 50 → 56% |
| Basic·Pro 추가 1명에 같은 몫 (④) | 2,293 → 2,537원 | 4,455 | 51 → 57% | 같음 |
| 달러 혼자 300/180 ($9 / 연 $90) | $3.86 → $4.39 | $9 / $7.5 | 43 → 49% | 52 → 58% |

- **40% 규칙**(§10 원문: 최악 원가 ≤ 40% × 원화 가격 ÷ 1,400 — 분모는 부가세 포함 가격): 추가 1명 몫은 33.2% → 36.8%로 통과한다. 표의 40.4%는 부가세를 뺀 분모라 규칙과 다른 자다.
- **표에 없는 위험 하나**: 무게 1인 기능의 실측 원가가 $0.007을 넘는다(ai_task_create $0.0085). 300회를 전부 그 기능에 쓰면 혼자 월 결제 67 → 75%, 연 결제 80 → 90%. 원가 경보(60·100%)와 2027-03-15 무게 재계산(D90)이 있어 막지 않는다. 그 재계산에 이 수치를 넣는다.
- Cue 에이전트를 모두에게 켜면 혼자 300/180 연 결제·할인 끝이 82 → 약 89%가 된다. 켜는 결정 때 Starter 몫(500원)을 다시 본다.

---

### A. ①~⑤ 판정

| 안 | 판정 | 숫자 |
|---|---|---|
| ① 프로젝트·대화방 무제한 | **그대로** | `projects_max`·`conversations_max` = Infinity |
| ② Cue 150→300, 녹음 180 유지 | **그대로** | 300 / 180 |
| ③ 추가 1명마다 Cue +150·녹음 +60 | **그대로** | 2명 450/240 · 3명 600/300 |
| ④ Basic·Pro 추가에도 AI 몫 | **주지 않는다** | 0 |
| ⑤ 혼자 체험 Cue 150 유지 | **유지** | 체험 150 / 60분 |

- **① 근거**: 외부 원가가 0이다. 유료의 차이는 인원·고객 수·저장·AI로 남는다(Starter 3명: 고객 10·2GB·600회·300분 / Basic: 5명·20·5GB·1,500회·900분). 무료(프로젝트 2·대화방 5)와의 차이는 더 뚜렷해진다.
  - 매출 위험: «프로젝트가 10개 넘어서» Basic 을 쓰는 1인 고객이 내려오면 곳당 월 29,100원이 준다. 운영 결제 고객이 2곳(12-23)이라 실제 노출은 작다.
- **② 근거**: 끝까지 써도 Basic(76 → 87% / 92 → 104%)·Pro(75 → 86%, D90에서 받아들인 선)보다 낮다. Starter 가 여전히 마진이 가장 좋다.
- **③ 근거**: 40% 규칙을 통과하고, 인원이 늘수록 워크스페이스 전체 원가율이 내려간다(60 → 50 → 46%). 1인당 Cue 는 3명일 때 200회라 Basic 3명(500회)보다 적어 Basic 을 갉아먹지 않는다.
- **④ 근거**: 요금은 그대로인데 원가만 는다(매출 0 증가). 4,900원 기준 51 → 57%로 40% 규칙도 넘는다. Basic 연 결제는 이미 104%다. Basic 6명째도 1인당 250회로 Starter 3명(200회)보다 많다. 안 줘도 기존 고객 한도는 줄지 않는다. 문구는 «Starter 추가 인원 6,900원에는 AI 몫이 포함»으로 단가 차이를 설명한다.
- **⑤ 근거**: 체험은 돈을 안 낸 상태다(개발 DB 기준 체험 29 : 결제 3). 300으로 올리면 14일 최악 원가가 $1.64 → $2.69(할인 끝 $1.81 → $2.86)로 늘고, «결제하면 300회»라는 결제 이유가 사라진다. `TRIAL_COST_CAPS_BY_PLAN.starter` 는 그대로 두고, 주석 «정가 한도와 같은 값»만 고친다.
- **Basic 에서 내려올 위험(Irene 이 정한 가격의 결과)**: 2~3명인 Basic 회사가 Starter 3명으로 내리면 월 15,300원(39,000 → 23,700)이 준다. 4명째는 Starter 에서 못 사므로 11-29에 막으려던 «Starter+4명 29,500 < Basic» 은 생기지 않는다.

---

### B. 구조 결정

#### B1. 단가·상한·AI 몫의 자리 — `config/plans.js` `ADDONS.member` 하나

```js
member: {
  code, field: 'addon_members', unit: 1,
  price_monthly: { KRW: 4_900, USD: 5 },      // 기본(Basic·Pro)
  available_in: ['starter', 'basic', 'pro'],
  plan_terms: {
    starter: {
      price_monthly: { KRW: 6_900, USD: 7 },
      max_units: 2,
      ai_per_unit: { cue_actions_monthly: 150, qnote_minutes_monthly: 60 },
      cancel_needs_free_seat: true,
    },
  },
}
```

같은 파일에 함수 셋을 두고 내보낸다. 새 상품·새 칸은 만들지 않는다.

- `addonUnitPrice(addon, planCode, currency)` — plan_terms 가 있으면 그 값, 없으면 `price_monthly`.
- `addonMaxUnits(addon, planCode)` — 없으면 null(상한 없음).
- `memberSeatAi(planCode, units)` — `{ cue, qnote }`. starter 만 `min(units, 2) × 몫`, 나머지는 0.

**`price_monthly` 를 직접 읽는 곳을 모두 `addonUnitPrice` 로 바꾼다:**

- `addonBilling.renewalAddonLines` · `quoteAddon` · `requestAddonOnce`
- `routes/plan.js` GET addons 카탈로그 — 응답에 그 플랜의 `price_monthly`·`max_units`·`remaining_units`·`ai_per_unit` 를 싣는다. 화면은 이 값만 읽는다.
- `plans.trialSummaryForPrompt` — 플랜별 단가 문구를 생성한다.
- `services/brochure/content.js` `addon.member`
- `scripts/lib/guard-plan-copy.js` · `scripts/health-money.js`

가드를 추가한다: `config/plans.js` 밖에서 추가 구매의 `price_monthly[` 를 읽으면 실패.

#### B2. 청구 줄의 인원 수 — 한 함수

`addonBilling.renewalAddonLines(biz, cycle, currency, { planCode, memberSeatsUsed })`. `buildRenewalLines` 가 `sub.plan_code` 를 넘긴다. **단가는 «청구서의 플랜»으로 정한다**(`biz.plan` 이 아니다).

| 청구서 플랜 | 지금 플랜 | 멤버 줄 수량 |
|---|---|---|
| starter | starter | `min(addon_members, 2)` × 6,900 |
| starter | starter 아님 | `clamp(쓰는 자리 − 1, 0, 2)` × 6,900. 쓰는 자리가 3을 넘으면 청구서를 만들지 않는다 |
| basic·pro | starter | 0 (줄 없음) |
| 그 밖 | 그 밖 | 지금과 같다(`addon_members` × 4,900) |

- «쓰는 자리»는 `plan.can('add_member')` 와 같은 집합이다(제거·AI 제외, 안 끝난 초대 포함). `services/plan.js` 에 `countMemberSeats(businessId, { transaction })` 하나로 빼고 getUsage·게이트도 그것을 쓴다.
- 둘째 줄 경우에 `memberSeatsUsed` 가 안 넘어오면 **던진다**(조용히 0 금지).
- 넘기는 곳: `createPendingSubscription` · `ensureRenewalPayment` · `pendingPlanSync.syncPendingPlanAmount`. 셋 다 `sub.plan_code === 'starter' && biz.plan !== 'starter'` 일 때 트랜잭션 안에서 센다.
- 기존 불변식 «얼지 않은 미결제 청구 = buildRenewalLines(그 구독, 현재 biz)»는 그대로 성립한다.

#### B3. AI 몫 계산 — `plan.getEffectiveLimits` 한 곳

체험 캡을 덮은 뒤, `addOrSkip` 앞에서:

- `plan.code === 'starter'` ∧ `subscription_status !== 'trialing'` 이면 `memberSeatAi('starter', addon_members)` 를 Cue·녹음에 더한다.
- `plan` 은 `getBusinessPlan` 이 준 유효 플랜이다(만료 → free, 면제 → 면제 플랜).
- `addon_cue_actions`·`addon_qnote_minutes` 칸에는 **쓰지 않는다**(쓰면 갱신 때 cue_200·qnote_10h 로 또 청구된다).
- 플랜이 Starter 가 아니게 되는 순간 몫은 저절로 0이다. 따로 정리할 것이 없다.

#### B4. 상한 판정

- **신청** `requestAddonOnce`(biz 잠금 뒤)·`quoteAddon`: `addon_members + qty > max_units` 면 409 `addon_max_exceeded { max, current }`. 이미 산 수를 합쳐 본다.
- **플랜이 바뀌는 미결제 청구가 있을 때**(미결제 청구의 플랜 ≠ 지금 플랜이고 한쪽이 starter): 멤버 추가 신청은 409 `plan_change_pending`. 단가가 두 개라 접을 금액을 정할 수 없다. 해지는 허용한다.
- **관리자 수동 적용** `services/adminBilling.setAddonUnits`(2026-12-28, 옛 `routes/plan.js addons/apply` 대신): `addon_members` 이고 유효 플랜이 starter 면 결과값이 2를 넘을 때 400 `addon_max_exceeded`. 관리자도 못 넘긴다(넘기면 갱신 청구가 Basic 보다 비싸진다). 다른 칸·다른 플랜은 지금 그대로다.
- **해지** `cancelAddon`(member ∧ starter): `쓰는 자리 > 1 + (addon_members − qty)` 면 409 `members_in_use`. 멤버·초대를 먼저 내보내야 한다. 이게 없으면 일할 며칠치만 내고 초대한 뒤 해지해서 9,900원으로 3명이 쓴다. 관리자 환불 회수(`revokeUnitsInTx`)는 막지 않는다.

#### B5. 올리기 (Starter → Basic·Pro)

- **청구 금액**: 멤버 줄이 없다(B2). Starter+2명 → Basic 월 39,000 / 연 390,000. 다른 추가 구매(고객·저장)는 지금처럼 따라간다.
- **인원 칸 정리 시점**: `markPaymentPaid` 에서 `fromPlan === 'starter' && sub.plan_code !== 'starter'` 이면 같은 트랜잭션에서 `addon_members = 0`. 감사 new_value 에 `addon_members_before` 를 남긴다.
- **입금 전 상태**: 워크스페이스는 Starter 그대로다(인원 3·AI 몫 유지). 미결제 Basic 청구에는 멤버 줄이 없다. 그사이 Starter 갱신이 오면 지금 코드대로 처리된다.
- **이미 낸 추가분의 남은 기간**: 플랜 본체와 같은 현행 정책 — 새 기간은 «지금»부터, **환불·이월 없음**. 추가 인원만 따로 정산하면 플랜 9,900원과 규칙이 갈린다. 올리기 확인 창에 «지금 요금제와 추가 인원의 남은 기간은 환불·이월되지 않습니다»를 ko/en 으로 넣는다.
- 이미 발행된 미결제 좌석 일할 청구는 그대로 남는다(쓴 기간의 값).

#### B6. 내리기 (Basic·Pro → Starter)

- **예약** `routes/plan.js /change`(to starter): 쓰는 자리가 3을 넘으면 409 `over_limit { key: 'members', used, limit: 3 }`. 3 이하면 예약한다. `unavailableAddonFields` 는 member 를 더 막지 않는다.
- **미리 알림**: `GET /:businessId/change/preview?to_plan=starter` 를 새로 둔다. 응답 `{ members_used, member_units, unit_price, monthly_total, yearly_total, blocked }`. 화면은 이 값으로 «Starter 는 2명째부터 1명당 월 6,900원 · 지금 3명 → 월 23,700원» 확인 창을 띄운다. 화면이 금액을 계산하지 않는다.
- **2~3명 회사**: 따로 사게 하지 않는다. 기간 끝 `ensureRenewalPayment` 가 B2 둘째 줄로 좌석을 실어 한 장으로 청구한다(3명 = 9,900 + 13,800).
- **예약과 전환 사이 인원 변화**: 청구서를 만들 때 쓰는 자리가 3을 넘으면 예약을 지우고(`scheduled_plan = null`) 지금 플랜으로 갱신 청구한다. 대표에게 종·메일 1회 + 감사 `plan.downgrade_canceled_over_limit`.
- **전환 확정** `markPaymentPaid`: `sub.plan_code === 'starter' && fromPlan !== 'starter'` 이면 `addon_members` = 그 결제 `line_items` 의 member 줄 수량(없으면 0). **낸 만큼 받는다.**
- **남는 틈(받아들임)**: 청구서 생성 뒤 입금 전에 멤버를 더 들이면 전환 뒤 한도 초과 상태가 된다. 새 초대만 막힌다. (완료 검증 정정: «최대 1명» 이 아니라 옛 요금제 한도까지 — Basic 이면 5명 — 들어올 수 있다. 커밋 전부터 있던 틈.) 멤버 문마다 금액 맞추기를 거는 것은 범위 밖이다.
- **체크아웃으로 바로 Starter 를 살 때**(팀 체험·무료·Basic 에서): 같은 규칙이다. `createPendingSubscription` 이 쓰는 자리 3 초과면 409 `over_limit`, 아니면 좌석을 실어 청구한다. 예: Basic 체험 3명 → Starter 23,700.

#### B7. 체험·해지·환불·무료

- **체험 중 Starter 는 혼자**다. 체험 플랜을 starter 로 바꿀 때 `addon_members = 0`(지금 동작 유지), `usageExceedsPlan(target starter)` 의 멤버 한도는 1(addon 을 더하지 않는다). 체험 환불(`refund` mode trial)로 trialing 에 돌아가는 Starter 도 `addon_members = 0`.
- **Starter 에서 무료로**(`downgradeToFree`·`cancelToFreeInTx`·`trial.expireTrialToFree`, fromPlan 이 starter 일 때): `addon_members = 0`. 안 그러면 한 달 23,700원 내고 무료 3명이 된다.
- 늦은 입금으로 Starter 가 되살아나면 B2 둘째 줄 + B6 확정 규칙으로 낸 좌석이 돌아온다.
- **Basic·Pro 에서 무료로 갈 때 남는 추가 인원은 건드리지 않는다**(지금 동작 · E).
- 해지·환불 금액은 결제 행 금액 그대로다(재계산 없음).

#### B8. 관리자 수동 플랜 변경 — `admin.js PUT /businesses/:id/plan`

한 트랜잭션(잠금 순서 미결제 청구 → biz)에서 처리하고 `syncPendingPlanAmount` 를 부른다.

- starter → 다른 플랜: `addon_members = 0`
- 다른 플랜 → starter: `clamp(쓰는 자리 − 1, 0, 2)`
- 그 밖: 그대로
- 감사에 전·후 값을 남긴다.

#### B9. 대화방 세기와 다시 열기

- **세는 술어 하나**: `conversationLifecycle.countedWhere(businessId)` = 안내방 제외 ∧ `status = 'active'` ∧ `archived_at IS NULL`(`isArchived` 의 여집합). `plan.getUsage` 와 `can('create_conversation')` 이 같이 쓴다.
- **보관 풀기**(`POST …/unarchive`): `can('create_conversation')` 를 먼저 보고, 막히면 한도 응답(`buildQuotaError`).
- **고객이 보관된 방에 써서 저절로 열리는 것**은 막지 않는다(#240). 한도를 넘긴 채 열리고 새로 만들기만 막힌다.
- **끝난 프로젝트 다시 열기**(`PUT status closed → active·paused`): `can('create_project')` 를 본다. 딸린 대화방이 돌아오는 것은 대화방 한도로 막지 않는다(프로젝트에 딸린 방은 만들 때도 한도를 안 본다).
- Starter 는 무제한이라 실제로 걸리는 것은 무료(프로젝트 2·대화방 5)뿐이다.

---

### C. 불변식과 검산 사례

#### 불변식
1. Starter 의 `addon_members` 는 0·1·2뿐이다. 신청·관리자 적용·관리자 플랜 변경·전환 확정 어느 문으로도 3이 안 된다.
2. `subscription_status = 'trialing'` 인 Starter 는 `addon_members = 0`, Cue 150·녹음 60분·멤버 1.
3. Starter(결제) 유효 한도 = 멤버 1+n · Cue 300+150n · 녹음 180+60n (n = addon_members), 여기에 기존 충전·옛 추가 구매를 더한다. `addon_cue_actions`·`addon_qnote_minutes` 칸은 이 일로 한 글자도 안 바뀐다.
4. 멤버 줄 단가는 청구서 플랜으로 정한다: starter 6,900/$7, basic·pro 4,900/$5. 한 청구서에 member 줄은 최대 1개다.
5. Starter → Basic·Pro 청구서에는 member 줄이 0개이고, 확정 뒤 `addon_members = 0`.
6. 다른 플랜 → Starter 확정 뒤 `addon_members` = 낸 member 줄 수량.
7. 얼지 않은 미결제 플랜 청구 금액 = `buildRenewalLines(그 구독, 현재 biz)` 합(기존 불변식 유지).
8. Basic·Pro·무료·Enterprise 의 한도표와 추가 단가는 변경 전과 같다(`toPublicJson` 대조: starter 의 cue·projects·conversations 세 값만 다르다).
9. 대화방 수는 `getUsage` 와 게이트가 같은 술어로 센다(보관 제외).

#### 검산 표 (원화, 부가세 포함 청구액)

| # | 경우 | 기대값 |
|---|---|---|
| 1 | Starter 월 갱신, 0·1·2명 추가 | 9,900 · 16,800 · 23,700 |
| 2 | Starter 연 갱신, 0·1·2명 추가 | 99,000 · 181,800 · 264,600 |
| 3 | 달러 월 / 연, 0·1·2명 추가 | $9·$16·$23 / $90·$174·$258 |
| 4 | 월 구독 15일 남음, 1명 신청 (일할) | 3,450 · 한도 즉시 2명 · Cue 450 · 녹음 240 |
| 5 | 월 구독 30일 남음, 2명 신청 | 13,800 |
| 6 | 연 구독 200일 남음, 1명 신청 | 46,000 (6,900 × 200/30) |
| 7 | 2명 보유 중 1명 더 신청 | 409 `addon_max_exceeded` · 청구 0건 · 칸 불변 |
| 8 | 1명 보유 중 2명 신청 | 409 (합 3) |
| 9 | 관리자 apply +3 (Starter) | 400 · 칸 불변 |
| 10 | Starter 체험 중 신청 | 400 `addon_trial_blocked` (기존) |
| 11 | Starter 2명 추가·3명 사용 중 1명 해지 | 409 `members_in_use` |
| 12 | 멤버 1명 내보낸 뒤 1명 해지 | 성공 · 한도 2명 · Cue 450 · 미결제 청구 23,700 → 16,800 |
| 13 | Starter+2명 → Basic 월 체크아웃 | 39,000 (member 줄 없음) · 입금 전 3명·Cue 600 유지 |
| 14 | 13 입금 확정 | plan basic · addon_members 0 · 멤버 5 · Cue 1,500 · 녹음 900 |
| 15 | Starter+2명+고객 10 → Basic | 41,900 |
| 16 | Starter+2명 → Pro 월 / Basic 연 | 79,000 / 390,000 |
| 17 | Basic 3명 사용 → Starter 예약 미리보기 | member_units 2 · monthly_total 23,700 |
| 18 | 17의 기간 끝 청구서 → 입금 | 23,700 → plan starter · addon_members 2 · Cue 600 |
| 19 | Basic 2명 / 1명 → Starter 청구서 | 16,800 / 9,900 |
| 20 | Basic 4명 → Starter 예약 | 409 `over_limit` (members 4 / 3) |
| 21 | 예약 뒤 4명이 된 채 기간 끝 | 예약 지워짐 · Basic 39,000 청구 · 안내 1회 |
| 22 | Basic 체험 3명 → Starter 첫 결제 (설문 20%) | 23,700 − 1,980 = 21,720 |
| 23 | Starter+2명 + 추천 할인 20% 갱신 | 7,920 + 13,800 = 21,720 |
| 24 | Basic+1명 갱신 / Pro+1명 갱신 | 43,900 / 83,900 (변경 전과 같다) · Cue 1,500 / 3,000 그대로 |
| 25 | Starter+2명 → 미결제로 무료 전환 | addon_members 0 · 멤버 1 · Cue 30 |
| 26 | Starter 결제, 프로젝트 11개째·대화방 21개째 | 둘 다 성공 |
| 27 | 무료: 진행 4 + 보관 10 → 새 대화 | 성공 (변경 전에는 거절) |
| 28 | 무료: 진행 5 → 새 대화 / 보관 풀기 | 둘 다 한도 거절 |
| 29 | 무료: 진행 5 + 고객이 보관방에 글 | 열린다(6) · 그 뒤 새 대화 거절 |
| 30 | 무료: 진행 프로젝트 2 + 끝난 것 다시 열기 | `projects_quota_exceeded` |
| 31 | 초대·수락: Starter 1명 추가 뒤 초대 → 수락 → 둘째 초대 | 수락 성공 · 둘째 초대 `members_quota_exceeded` (2/2) |
| 32 | 원가 경보: Starter+2명 순수입 | (23,700 ÷ 1.1) ÷ 1,400 = $15.39 |

- **양성 대조**: `plan_terms.starter` 를 지우고 1·4·7번을 돌리면 16,800 → 14,800 등으로 뒤집혀야 한다.
- 기존 회귀도 그대로 통과해야 한다: `health-check --category=money`(money-5 칸 중복) · `check-usage-topup` · `check-margin-alert` · `--suite prepay` · `--suite tenant`.
- **배포 전 확인(운영 읽기)**: `plan = 'starter'`(면제 플랜 포함) ∧ `addon_members > 0` 이 0곳이어야 한다. 1곳이라도 있으면 그 고객은 4,900 → 6,900으로 오르므로 배포를 멈추고 Irene 에게 묻는다. 11-29 기록은 0곳이지만 이 판정에서 다시 확인하지 못했다.

---

### D. 기존 고객에게 불리해지는 경우

- **요금 인상: 없음.** 조건은 위 배포 전 확인이 0곳인 것이다.
- **한도 축소: 없음.** Starter 는 Cue·프로젝트·대화방이 늘고, Basic·Pro·무료 한도표는 그대로다.
- **조여지는 동작 둘**(한도·요금은 아니다):
  1. 무료에서 보관 풀기·끝난 프로젝트 다시 열기가 한도를 본다. 대신 보관한 방을 안 세므로 새로 만들 여유는 는다.
  2. Starter 에서 쓰는 중인 좌석은 해지할 수 없다. 새 상품이라 기존 보유자가 없다.
- **유리해지지만 알려야 할 것**: Starter → Basic 으로 올릴 때 남은 기간이 환불·이월되지 않는 현행 정책이 추가 인원에도 적용된다. 확인 창에 적는다.

---

### E. 이번 범위에 넣지 않는 것

- Basic·Pro 의 «쓰는 중인 추가 인원 해지»·«무료로 내려갈 때 남는 추가 인원» 구멍 — 기존 고객 동작이 바뀌므로 따로 결정한다. 작업기록 «다음 할 일»에 남긴다.
- 올리기 때 남은 기간 일할 차감·크레딧 — 새 돈 계산이라 별도 설계다.
- Basic ↔ Pro 사이 추가 인원 이월 방식, 내릴 때 고객 수·저장 초과를 서버가 막는 것.
- 한도를 넘은 멤버를 내보내거나 읽기 전용으로 만드는 것.
- Cue 에이전트 사용량(원)의 좌석 몫, Cue 무게·단가 재계산(2027-01-31·03-15 일정 그대로).
- 혼자 체험 한도·기간, 무료 한도 숫자, Starter 고객 수·저장 한도.
- 새 DB 칸·새 추가 상품·`reason` ENUM 추가(전부 불필요).
- 프로젝트에 딸린 방·고객 온보딩 방이 대화방 한도를 안 보는 지금 동작.

---

### 문구·기록 (구현자가 같이 고칠 곳)

- **`docs/DECISIONS.md` 새 항목**: «Starter 는 1~3명 — 추가 1명 6,900원(최대 2명, AI 몫 Cue 150·녹음 60분 포함) · Cue 300 · 프로젝트·대화방 무제한 · Basic·Pro 추가 인원에는 AI 몫 없음 · 혼자 체험 150 유지». 2026-11-29 «Starter 는 혼자»(D 번호 없이 `config/plans.js` 주석에만 있다)를 바꿨다고 적고, 그 주석도 고친다.
- **`.claude/rules/billing.md`**: B2 표와 B5·B6 확정 규칙을 «추가 구매는 칸 하나에 파는 것 하나» 절 아래에 박제한다.
- **ko/en 문구**: 요금표(Starter 대상 줄 — «1~3명» 은 D134 로 뺌·Cue 300·무제한·추가 인원 줄), 자주 묻는 질문, 한도 창(Starter 에서 멤버 한도에 걸리면 3명 미만은 «1명 추가 6,900원», 3명이면 «Basic»), 추가 구매 화면(남은 수·AI 몫·상한 사유), 올리기·내리기 확인 창, 도움말(위키), Cue 요금 안내(`planSummaryForPrompt`·`trialSummaryForPrompt` 생성값), 소개서(`brochure/content.js`).
- 체험 고르기의 «혼자(Starter)» 문구는 그대로 둔다(체험은 혼자).

VERDICT: DESIGN-READY

## 5. 구현하며 더한 것 (2026-12-28 · Opus — 완료 검증에서 함께 볼 것)
1. **바꾸려다 만 청구 취소** `POST /api/plan/:biz/change/cancel`(`services/planChangeCancel.js`, 화면 «바꾸지 않기») — 설계의 409 `plan_change_pending` 이 막다른 길이었다.
   업그레이드 창은 여는 순간 청구서를 만들고 고객이 닫을 길이 없어서, 한 번 열어 본 Starter 고객은 멤버를 추가할 수 없었다. 닫는 일은 기존 `replacePendingCheckout` 그대로.
2. **결제 창이 다른 요금제의 미결제 청구를 다시 열던 것** — 베이직 청구가 남은 채 «프로» 를 누르면 «프로 · 39,000원» 으로 보였다(전부터). 같은 요금제·주기일 때만 다시 연다. 입금 통보한 건은 그대로.
3. 관리자 요금제 변경(`PUT /api/admin/businesses/:id/plan`)도 추가 인원·미결제 청구를 같은 트랜잭션에서 맞춘다.

## 6. 완료 검증 (2026-12-28 · Fable) — PASS, 막는 지적 0
**배포 전 운영 읽기 3가지** — ① `plan='starter'`(면제 플랜 포함) ∧ `addon_members>0` = 0곳 ② `scheduled_plan='starter'` 인 곳의 인원(2명 이상이면 약속한 9,900원보다 오른다)
③ Starter 가 아닌 곳의 미결제 Starter 청구 중 쓰는 자리 2명 이상. 하나라도 있으면 배포 전에 Irene 에게 묻는다.
**남긴 것(모두 «덜 받는» 쪽 · 새로 생긴 것 아님)** — 체험 환불 뒤 다시 결제하면 2~3명이 9,900원 · 전환 청구를 만든 뒤 입금 전에 들어온 사람 · 관리자 손으로 체험 중 Starter 에 추가 가능 · 관리자가 4명 쓰는 Basic 을 Starter 로 바꿀 때 경고 없음.
**운영 읽기 결과(2026-12-28 · Irene 실행)** — ① 0곳 ② 0곳 ③ 17건 모두 1명. 요금이 오르는 기존 고객 없음.
