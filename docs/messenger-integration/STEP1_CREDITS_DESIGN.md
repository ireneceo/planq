# 메신저 업무 알림 — 선택 기능 · 월 포함량 · 충전식 알림 크레딧 (설계)

> 2026-12-19 · Irene 결정(아래 «정책») → **Fable 설계·계산 판정 DESIGN-READY(조건부) — 내용은 Fable 결과 그대로 옮김** · [Opus] 정리·구현
> 숫자(포함량·묶음 가격·차감 등급·유효기간·환불)는 **Irene 확인 전 «제안값»** — 정본 `dev-backend/config/messengerRates.js` 한 곳.
> 앞 설계: `STEP1_OUTBOUND_NOTIFY_DESIGN.md`(v2 · 미읽음 안전망) · `STEP1_OUTBOUND_NOTIFY_DESIGN_v3_DRAFT.md`(알림톡 무엇으로·누구에게 · A-2a)

## 0. Irene 정책 (2026-12-19 17:19 — 원문 요지)
1. 기본 알림 = 앱 푸시·메일·앱 안 알림(무료, 기본 켜짐).
2. 카카오톡·WhatsApp 업무 알림 = 선택 기능, **기본 꺼짐**. 설정›알림에 기능은 보이게(존재를 알게), 켠 워크스페이스·번호 연결한 사람만 발송. 5분 안 읽은 중요 알림만(기존 설계 유지).
3. 유료 플랜에 월 포함량(소량) + 초과분은 충전식 «알림 크레딧». 남은 크레딧 화면 표시, 소진 시 푸시·메일로 자동 전환, 관리자 화면에 이번 달 발송 건수·비용. 무료 체험은 업무 메신저 알림 0통.
4. 결제·체험 안내(대표에게만)는 우리 비용으로 발송, 기존 A-2 유지.
5. 포함량 숫자와 크레딧 가격은 Fable 이 원가·요금제 기준으로 계산해 제안 → Irene 확인.
6. WhatsApp 결제 수단 등록은 크레딧 기능 완성·실발송 직전으로 미룸. 그 전까지 토큰·서버 설정·번호 등록 준비는 계속.
참고 사례: 클릭엔·리펀디 충전식, 채널톡/ClickUp-Twilio 고객 계정 연결, monday 자체 기능 없음.

## 원가 사실 (2026-12 웹 확인)
- 솔라피 알림톡 **13원/건**(VAT 별도, 월 1~9,999건 · solapi.com/pricing 공식 · 2025-07 9→13원).
- WhatsApp utility(Meta 2026-10-01 단가표, 3자 인용 — 확신 중간): 한국(Other) $0.0077 · 미국 $0.0034 · 인도 $0.0014 · 브라질 $0.0068 · 영국 $0.0220 · 독일 $0.0550 · 일본·인도네시아 미확인. 환율 가정 1,400원.

## 1. Fable 판정
**DESIGN-READY(조건부)** — S1(결제 없는 부분) 바로 가능. S2(충전 결제) 전에 ① 미확인 국가 단가 ② 충전 잔액 유효기간·환불 약관 확인.

## 2. 계산 (Fable)
**1크레딧 = 기준 1통**(포함량·충전분 같은 단위) · 국가별 차등 차감(단일 단가는 독일 역마진, 고가국 전면 차단은 해외 팀을 버림).

| 등급 | 대상 | 원가/통 | 차감 |
|---|---|---|---|
| T1 | 알림톡, WhatsApp 한국·미국·인도·브라질(≤$0.010) | 4.8~13원(VAT 포함 14.3) | 1 |
| T2 | WhatsApp 영국 등(≤$0.025) | ~30.8원 | 3 |
| T3 | WhatsApp 독일 등(≤$0.055) | ~77원 | 6 |
| 미확인 | 단가표에 없는 국가 | ? | **발송 안 함** — 연결 화면 «아직 지원 안 함» |

충전 묶음(선례 «최악 원가 ≤ 판매가 40%», 최악 14.3원/크레딧): **300 = 12,000원/$12(35.8%)** · **1,000 = 36,000원/$36(39.7%)**. 35,000원이면 40.9% 초과. 3,000 이상 묶음 없음.
월 포함량(이월 없음 · 매월 1일 KST · 포함량 먼저 쓰고 충전분 나중): free·체험 0 · **starter 30**(최악 429원, 4.3%) · **basic 150**(2,145원, 5.5%) · **pro 400**(5,720원, 7.2%) · **enterprise 1,000**(계약 조정).
검산: ① basic 한국 5인 월 450통 = 포함 150 + 충전 300(12,000원), 충전분 원가 3,900원 32.5% ② 독일 1통 = 6크레딧 = 216원, 원가 77원 35.6%(환율 1,600원이면 40.7% → 1,500원 초과·Meta 단가 변경 때 재검토) ③ 영국 1통 = 108원, 28.5% ④ 카드 수수료 3.3% 포함 300 묶음 35.8% ⑤ 남용 최악 = 잔액 한도 안에서만 발송 → 손실 상한 = 그 달 포함량 원가(pro 5,720원) · 하루 300통·플랫폼 하루 예산은 차단기로 유지.
유효기간·환불(권고): 충전 크레딧은 마지막 충전일부터 12개월(새 충전 시 전체 연장) · 환불은 «그 묶음 전량 미사용 + 7일 이내» 전액, 그 밖은 관리자 수동.

## 3. 설계 결정 (Fable)
1. 워크스페이스 스위치 `Business.messenger_alerts_enabled`(기본 false) + 켠 사람·시각. 대표만 켠다. 켤 때 ConfirmDialog 1회(포함량·초과 시 크레딧·차등 차감). 끄기는 확인 없이.
2. 발송 술어(한 함수) = 스위치 ∧ 사용자 옵트인 ∧ 번호 확인 ∧ paidStatus 유료 ∧ 단가표에 있는 국가 ∧ 잔액 ≥ 차감량. 옵트인·조용한 시간·하루 한도 그대로.
3. 잔액 표 `messenger_credit_balances`(business_id PK): included_period, included_remaining, paid_remaining, paid_expires_at, low_notified_key, empty_notified_key.
4. 원장 표 `messenger_credit_ledger`(추가만): bucket(included/paid), delta, reason(grant_monthly/purchase/send/send_refund/expire/refund/admin_adjust), ref_type·ref_id, balance_after. UNIQUE(reason, ref_type, ref_id, bucket) 멱등. 잔액·원장 같은 트랜잭션, 가드로 Σ원장 = 잔액.
5. 월 포함량 지급 — 차감·조회 때 period 가 이번 달이 아니면 지연 지급(cron 없음). 달 중 업그레이드는 차액 추가, 다운그레이드는 다음 달부터.
6. 차감 시점 — 보내기 전 잔액 행 `FOR UPDATE` → 포함→충전 순 차감(예약) → 발송. 실패·skipped 면 `send_refund` 로 같은 칸 환원(로그당 1회, 포함분은 같은 달일 때만). 묶음 1통 = 1회 차감.
7. 단가표 `config/messengerRates.js` 단일 정본(채널·국가 → cost_krw·credits). `messenger_logs` 에 credits_charged·country, cost_krw 는 단가표 값.
8. 소진 시 — 메신저만 건너뜀(skipped `no_credit`). 푸시·메일·앱 안 알림은 원래 먼저 나가므로 변화 없음. 안내는 대표에게만 앱 안 알림 + 메일, 잔여 20% 이하 1회·0 에 1회(월·충전 단위 중복 방지). 멤버는 설정 화면 상태만.
9. 충전 결제 — `Payment.kind` 'credit', `cycle` 'once', 묶음 코드·크레딧 수. **입금 확인(paid) 순간에만** 잔액 반영(mark-paid 같은 트랜잭션, payment_id UNIQUE). 플랜 갱신·구독 기간 계산은 kind='credit' 제외(가드).
10. 환불·해지·다운그레이드 — 환불은 원장 `refund`. 무료 전환·구독 멈춤이면 포함량 0, 충전분은 보존(사용 불가), 재구독하면 다시 씀(만료일은 진행). 만료는 하루 1회 `expire`.
11. A-2a(account)·verify — 차감 없음, 잔액도 안 봄(우리 비용).
12. 화면 — 설정›알림 전원에게 기능 카드. 꺼짐: 설명 + 대표는 «켜기», 멤버는 «대표가 켜야 합니다». 켜짐: 이번 달 포함량 남은/전체, 충전 크레딧·만료일, 대표는 «충전»·이번 달 발송 수(멤버·채널별), 번호 연결 시 «이 번호는 1통 N크레딧». 플랫폼 관리자: 월별·워크스페이스별 건수·차감 크레딧·원가·크레딧 매출·원가율.

## 4. 구현 단계 (Fable)
- **S1(결제 없음)** — 스위치, 잔액·원장, 포함량, 차감·환원, 단가표, 소진 안내, 설정 화면, 관리자 통계.
  완료 기준: 잔액 5에 동시 20건 → 정확히 5통·잔액 0·음수 없음 / Σ원장 = 잔액 / 실패 시 환원 1회 / 월 넘김 재지급 1회 / 체험·무료 0통 / account 차감 0 / 스위치 끄면 0통 / 다른 워크스페이스 잔액 접근 403.
- **S2(충전)** — Payment 'credit', 계좌이체 mark-paid·카드, 환불, 만료, 증빙. 완료 기준: mark-paid 2회 → 반영 1회 / pending 반영 0 / 환불 시 회수 / 플랜 갱신 금액·기간 불변 / 만료 1회. **S1+S2 뒤 Fable 완료 검증 1회**(돈·외부 발송).
- **S3(실발송)** — WhatsApp 결제 수단 등록, 실제 청구서 대비 Σcost_krw ±10% 대조.

## 5. Irene 확인 표 (Fable 권고)
| # | 확인할 것 | 권고 |
|---|---|---|
| 1 | 월 포함량 | starter 30 · basic 150 · pro 400 · enterprise 1,000 |
| 2 | 충전 묶음 | 300 = 12,000원/$12 · 1,000 = 36,000원/$36 |
| 3 | 국가별 차감 | 1/3/6 크레딧 3등급, 단가 미확인 국가는 발송 안 함 |
| 4 | 유효기간 | 마지막 충전부터 12개월(충전 시 연장), 포함량 이월 없음 |
| 5 | 환불 | 전량 미사용 + 7일 이내 전액, 그 외 수동 |
| 6 | 켜는 사람 | 대표만 |
| 7 | 해지·무료 전환 시 충전분 | 보존(사용 불가), 재구독 시 사용 |

## 6. 가정·위험 (Fable)
- 되돌리기 어려움: 한 번 판 크레딧의 단가·유효기간·환불 약관(소급 불가), 차감 등급 올리기, Payment ENUM 확장.
- 법무·세무 미확인: 유효기간·환불 약관(선불 잔액 환불 의무, 소멸시효 5년) — S2 전에 약관 문구 확인. 세금계산서 발행 시점(충전 시) 미확인.
- 단가 확신도: 솔라피 높음 · Meta 중간 · 일본·인도네시아 미확인 → S3 전 공식 rate card 로 확정.
- 가정: 환율 1,400원 · 알림톡 실패 과금 없음 · 요금제 VAT 별도 · WhatsApp «접수 후 실패» 는 webhook 없으면 환원 못 함(소액 손실 허용).
- 사용량 근거 없음(운영 0) — 출시 1개월 뒤 실측으로 재조정, 내리기 어려우니 처음엔 보수적으로.

## 7. 구현 기록 (S1 · [Opus] · 2026-12-19)
- 숫자 한 곳 `dev-backend/config/messengerRates.js`(제안값 — Irene 확인 전): 단가표(카카오 한국 13원 · WhatsApp KR/US/IN/BR T1 · GB T2 · DE T3 · 그 밖 = 보내지 않음) · 월 포함량 · 충전 묶음(S2 전엔 안 팖) · 12개월 · 20%.
- 표: `messenger_credit_balances` · `messenger_credit_ledger` · `businesses.messenger_alerts_enabled(_by·_at)` · `messenger_logs.country·credits_charged·credit_ref` — `scripts/migrate-messenger.js`(멱등, 배포 슬롯 기존).
- 잔액·원장 문 `services/messenger/credits.js` 하나: `reserve`(잠금 → 포함→충전 순) · `refund`(ref 당 1회 · 지난 달 포함분 제외) · `status`(지연 지급·달 중 올림 차액·충전분 만료) · `adjust`(관리자 손 조정, ref 멱등 — 화면은 S2).
  **어긋난 점 1**: 잔액 행 생성(INSERT IGNORE)을 트랜잭션 **밖**으로 뺐다 — 안에 두면 중복 키 공유 잠금 → FOR UPDATE 승격에서 동시 차감끼리 교착(동시 20건 시험이 잡음).
- 발송 술어(escalation): 유료 → **워크스페이스 켜짐(`ws_off`)** → **단가표 나라(`unsupported_country`)** → 조용한 시간·근무시간·예산·하루 한도 → **차감(`no_credit`)** → 보냄 → 못 보내면 환원. 원가·나라·크레딧은 `send.deliver` 가 단가표로 기록(보낸 것만 크레딧).
- 소진·20% 안내: 대표에게 앱 안 알림(eventKind subscription — 메일은 그 사람 설정대로, 메신저로는 안 감 `suppressEscalation`) · 키 = 그 달(같은 달 1회).
  **어긋난 점 2**: 안내 키를 «달» 하나로 둠 — 충전(S2) 때 키를 비워 다시 울리게 한다(S2 몫).
- 화면: 설정 › 알림 › 메신저 칸 맨 위 `MessengerWorkspaceCard`(모두에게 보임 · 대표 스위치 + 켤 때 확인 창 · 멤버 «대표가 켜야» · 체험·무료 안내 · 포함량·크레딧 · 대표만 이 달 발송 수(채널·멤버별, 표시명) · 내 번호 1통 N크레딧 · 소켓 `messenger:workspace` + 화면 복귀 재조회).
  플랫폼 관리자 › 사용 통계 › «메신저 알림» 탭(이 달·지난 달 · 종류별·워크스페이스별 건수·크레딧·원가 · 켠 곳 수 · 크레딧 매출 0(S2 전)).
- API: `GET/PUT /api/messenger/workspace/:biz`(checkBusinessAccess · PUT 은 실제 대표만 — 플랫폼 관리자 통과 아님 · 감사 `messenger.workspace_toggle`) · `GET /api/admin/usage-stats/messenger`.
- 검사: health-check external «메신저 크레딧 Σ원장 = 잔액 · 음수 0»(양성 대조 — 잔액만 +1 하면 FAIL 확인).
- 자체 검증(2026-12-19): 크레딧 서비스 19/19(동시 20건 → 5건·잔액 0 · Σ원장 = 잔액 5곳 · 환원 1회 · 올림 차액 · 내림 다음 달 · 달 넘김 1회 · 지난 달 환원 없음 · 만료) · 발송 경로 8/8(스위치 꺼짐 0통·원장 0 · 켜짐 1통 1크레딧 KR 13원 · 받는 쪽 실패 → 같은 ref 환원 · 결제·체험 안내 차감 0) · API 12/12(대표·멤버·다른 워크스페이스 403·플랫폼 관리자 PUT 403·잘못된 값 400·감사·관리자 통계·대표 403).
- 남은 것: **S2(충전 결제)** — 약관(유효기간·환불)·세금계산서 시점 확인 뒤 · S1+S2 뒤 Fable 완료 검증 1회. **S3** — WhatsApp 결제 수단 등록·실청구 대조.

## 8. 구현 기록 (S2 충전 결제 · [Opus] · 2026-12-19)
- **숫자 확정** — Irene 12-19 «권고대로»(§5 표 1~7 그대로). `config/messengerRates.js` 값 불변.
- 마이그레이션 `scripts/migrate-messenger.js` 끝: `payments.kind` ENUM 끝에 `'credit'` · `payments.cycle` ENUM 끝에 `'once'`(멱등 · 배포 슬롯 기존 · 코드보다 먼저).
- 주문·착지·자격 한 곳 `services/messenger/creditPurchase.js`:
  - `createOrder` — 실제 대표만(`isRealOwner` — 켜기와 같은 술어) · 유료 플랜만(체험·무료 409) · 결제 면제 409 · 통화 = 이 워크스페이스 청구 통화(`addonCurrencyContext`) ·
    열린 주문 하나(새 주문이 얼지 않은 옛 주문을 `credit_reorder` 로 닫음 · 입금 통보·카드 결제창이 걸린 주문이 있으면 409 `credit_order_in_progress`, 카드 창은 먼저 닫아 본다) ·
    Payment(kind credit · cycle once · subscription_id NULL · `addon_code`=묶음 코드 · `line_items[0]={kind:'credit', code, credits}`) · 감사 `messenger_credit.order`.
  - `markCreditPaid` — 결제 행 FOR UPDATE → 잔액 행(credits.`grantPurchaseInTx`) · 원장 `purchase`(ref payment id) — UNIQUE + 먼저 세기로 1회 ·
    적립 전 `roll`(만료된 옛 충전분을 먼저 닫아 새 만료일이 죽은 잔액을 되살리지 않게) · 만료일 = 지금 + 12개월(전체 연장) · 소진·20% 안내 키 비움(§7 어긋난 점 2 해소) ·
    is_revenue 찍음 · 감사 `messenger_credit.paid` · 커밋 뒤 대표 앱 안 알림(메일 끔) + 플랫폼 관리자 알림 + 소켓 `messenger:workspace`.
  - `refundability` — 결제 7일 안 ∧ 충전분 잔액 ≥ 그 묶음(= 하나도 안 씀). 고객 환불 요청(`plan_refund`)은 이 자격일 때만 받고(사유 불필요), 아니면 409(`credit_refund_window_passed`·`credit_already_used`) — 그 밖은 문의 → 관리자 판단.
- **종류별 착지 한 곳** `services/paymentLanding.markPaidByKind` — 관리자 입금 확인(`admin_billing`)·Stripe 웹훅이 같이 쓴다(plan·addon·credit · 모르는 kind 는 던진다).
- 환불 `services/refund.refundPayment` manual: credit 이면 `clawbackPurchaseInTx`(그 결제 몫 중 남은 만큼만 · 원장 `refund` 1회 · 잠금 pay → biz → 잔액) · trial 모드는 409 · `keepSubscription`(보상성)이면 크레딧 그대로.
- 결제 길: 계좌이체 = 기존 `notify-paid`(크레딧 주문은 대표만 · 관리자 알림 링크 = 결제 이력) · 카드 = 기존 `stripe-checkout`(대표만 · 돌아오는 곳 설정 › 알림 · 상품명 «messenger alert credits» · metadata kind `saas_credit`).
- 줄 종류 세 곳: 영수증 PDF(«알림 크레딧» 줄 · 기간 줄 없음 · 주기 «1회») · `PaymentHistory`(«메신저 알림 크레딧 N») · 요금제 카드(`renderChargeLines` 는 플랜 미결제만 그려 credit 줄이 오지 않음).
- 관리자: 확인 필요 «입금 통보»(결제 이력 칸) · 결제 이력 태그 «알림 크레딧»·신청 출처·환불 확인 문구(남은 만큼 거둠) · 사용 통계 «메신저 알림» 충전 매출(이 달 입금 확인 · 매출만 · 원화/달러).
- 화면: `pages/Settings/MessengerTopup.tsx`(대표만 — [크레딧 충전] → 묶음 고르기 → 확인 창(크레딧·금액·12개월·7일 환불 규칙) → 결제 대기 칸(계좌 안내 · 입금자명 · [입금했어요] · [카드로 결제] · [신청 취소]) · 입금 확인 중 · 카드 복귀 안내).
- 검사: health-check external «알림 크레딧 충전 결제 ↔ 원장 짝» — paid/refunded = purchase 1줄 · pending/canceled = 0줄 · 양성 대조(대기 결제에 purchase 줄 심기 → FAIL 확인 → 지우면 PASS).
- 자체 검증(2026-12-19, 실 API 47/47): 대표만(멤버 주문·통보 403) · 없는 묶음 400 · 주문 = 적립 0 · 새 주문이 옛 주문 닫음 · 통보 뒤 새 주문·취소 409 · 관리자 확인필요 링크 ·
  입금 확인 2번(+서비스 재호출) → 적립 1회·원장 1줄·만료 ≈ 365일 · 구독 행·미결제 플랜 청구·워크스페이스 플랜·/status 결제 대기 불변 · 영수증 PDF 200 · 결제 이력·관리자 목록·매출 ·
  환불 요청 → 관리자 환불 → 잔액 복귀·원장 refund 1줄·두 번째 alreadyRefunded · 웹훅 길 착지 1회 · 1 쓰면 자격 없음(요청 409) · 8일 지나면 자격 없음 · trial 환불 거절 ·
  만료 2번 읽어도 expire 1줄 · 만료 뒤 충전이 옛 잔액을 되살리지 않음 · 통보 전 대표 취소 · Σ원장 = 잔액.
- **아직 안 한 것**: 세금계산서 정보 입력은 충전 화면에 없음(관리자 입금 확인 때 넣을 수 있음) · 약관에 «알림 크레딧 유효기간·환불» 문구 — 법무 미확인(구매 확인 창에는 적었다) · S3(WhatsApp 결제 수단·실청구 대조).

### 8-1. Fable 완료 검증(S1+S2) FAIL → 고침 (2026-12-19 · [Opus])
Fable 실호출 54항목 중 51 통과(적립·회수·멱등·격리 맞음). 차단 3 · 비차단 5 를 고쳤다.
- **B1 교착** — 주문이 업체 행 → 결제 순으로 잠가 기존 결제 → 업체 경로(입금 확인·애드온)와 엇갈렸다(재현). 업체 행 잠금을 없애고 이름 잠금 `GET_LOCK('planq_credit_order_<biz>')` 로 주문을 한 줄로 세운다(행 잠금 순서에 안 낀다). 재현 시험: #32 를 잡은 채 주문 + 업체 6 잠금 → 교착 0 · 주문 200.
- **B2 요청 뒤 쓴 크레딧까지 전액 환불** — `refund.refundPayment` 가 처리 시점에 다시 본다: 이 충전분 < 묶음 크레딧(=일부 씀)이면 409 `credit_partially_used`(남은 수 동봉) · 관리자가 알고 넘길 때(`allow_credit_partial`)만 남은 만큼 회수하고 처리. 잠근 뒤에도 한 번 더 본다. 관리자 목록에 `refund_credits_left` · 확인 창·처리 창이 «N 중 M 을 이미 썼습니다(남은 K) … 약관상 전액 환불 대상 아님» 한 문장(`components/Admin/creditRefundText`). 응답에 `credits_removed`.
- **B3 약관 확인 전 판매** — **판매 스위치** `MESSENGER_CREDIT_SALES=1`(서버 .env, 기본 꺼짐). 꺼져 있으면 화면 «충전 준비 중» · 주문 409 `credit_sales_closed`. 산 크레딧·입금 확인·환불은 그대로. 개발 서버만 켰다. **운영에서 켜는 것 = 약관 조항 + Irene 확인 + 실발송 준비(S3) 뒤.**
- 비차단: ① pack `__proto__` 500 → 자기 키만(400) ② 발송 회차에서 원장 오류가 다른 알림을 버리던 것 → `skip('credit_error')` ③ 만료 뒤 만료일이 남아 다음 만료 원장이 겹치던 것 → 만료 때 비움 · 닫힌 충전분에 발송 환원 안 함 · 손 조정 적립에 만료일 ④ UI 래칫 +1 → 점은 aspect-ratio ⑤ 크레딧 환불 요청 관리자 알림 문구를 크레딧용으로.
- 자체 검증: 실호출 꺼짐 3/3 · 켜짐 20/22(실패 2는 시험 스크립트 쪽 — 환불 계좌 안 넣음·포함량을 SQL 로 직접 0) · health-check external 9/9 · 가드 95/96 · build 0 error · 브라우저 3폭.
