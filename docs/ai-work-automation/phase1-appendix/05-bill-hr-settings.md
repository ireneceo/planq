## 영역 05 — 청구(Q bill)·구독/플랜 결제·급여·근태/휴가·직원·조직·권한·워크스페이스 설정

조사일 2026-12-07 · [Opus] 읽기 전용 감사 · dev DB(planq_dev_db) SELECT 만 · 로그 `/opt/planq/logs/dev-backend-error*.log` 읽기.

**조사 범위(실제로 연 파일)**
- 라우트: `routes/invoices.js`(2547줄 — 전 라우트 목록 + 감사·이력 호출 전수 grep) · `invoice_dates.js` · `invoice_attachments.js` · `invoice_cc.js` · `invoice_chat.js` · `client_subscriptions.js` · `stripeWebhook.js` · `stripeWorkspaceWebhook.js` · `plan.js`/`plan_trial.js`/`plan_refund.js`/`admin_refund.js`/`admin_billing.js`(감사 action grep) · `payroll.js`/`payroll_runs.js`/`payroll_me.js` · `leave.js` · `member_permissions.js` · `member_roles.js` · `org.js` · `businesses.js` · `invites.js`/`me_invites.js`/`join.js`/`join_admin.js` · `api_tokens.js` · `external_connections.js`
- 서비스: `auditService.js` · `billEvents.js` · `invoicePayments.js` · `invoiceDelivery.js` · `overdue_handler.js` · `recurring_invoice.js` · `clientSubscriptionBilling.js` · `contractBilling.js` · `payrollTransition.js` · `leaveTransition.js` · `billing.js`(플랜 결제) · `refund.js` · `invites.js` · `inviteExpiry.js` · `emailService.js`(recordLog)
- 모델: `BillEvent`(ENUM 확인) · 테이블 컬럼: bill_events · invoice_status_history · invoice_payments · payroll_status_history · payroll_runs · payroll_entries · attendance_events · business_plan_history · email_logs

**조사 못 한 범위**: `services/attendance*`(9개) 내부 분기 전수(감사·events 원장 숫자로만 판정) · `services/receiptIssue.js`·`cardPayLink.js` 본문 · `member_handover`·`member_cards`·`join_admin` 본문 · `admin_billing.js` 세부 · 프론트 화면. 이들은 «검증 필요» 로 둔 줄이 있다.

---

## 1. 기능 목록

| 메뉴/화면 | 백엔드 |
|---|---|
| Q bill 청구서(목록·상세·작성·복제·발송·미리보기·독촉·재발송·결제표시/취소·세금계산서/현금영수증 표시·정정·삭제·상태 변경·첨부·참조(cc)·채팅 공유·날짜 고치기·카드결제 링크) | `routes/invoices.js` 외 `invoice_*.js` |
| 고객 공개 청구서 링크(열람·PDF·입금 통보·카드결제 시작·증빙 요청) | `routes/invoices.js /public/:token/*` |
| 정기 청구(프로젝트 월 사용료) cron | `services/recurring_invoice.js` |
| 고객 정기 구독(만들기·수정·해지·즉시 청구) + cron | `routes/client_subscriptions.js` · `services/clientSubscriptionBilling.js` |
| 계약 문서 → 청구서 초안 자동 생성 | `services/contractBilling.js` |
| 연체 처리 cron(상태 overdue + 담당자 알림) | `services/overdue_handler.js` |
| 고객 카드결제 확정(워크스페이스 Stripe 웹훅) | `routes/stripeWorkspaceWebhook.js` → `invoicePayments` |
| PlanQ 플랜 구독·체험·업/다운그레이드·애드온·환불 요청/처리·면제 + 일일 cron | `routes/plan*.js` · `admin_refund.js` · `admin_billing.js` · `services/billing.js` · `refund.js` · `routes/stripeWebhook.js` |
| 급여(사람·계약·항목·회차·대장 가져오기·대조·확정·송금 할 일·지급완료·정정 회차·명세서·내 명세서) | `routes/payroll*.js` · `services/payrollTransition.js` |
| 근태(출퇴근·휴식·자동 출근/퇴근·자정 분할·정정 요청/승인·근무 일정) | `routes/attendance*.js` · `services/attendance*` |
| 휴가(종류·부여·신청·승인·반려·취소) | `routes/leave.js` · `business_leave_types.js` · `services/leaveTransition.js` |
| 멤버(초대·수락·제거·역할·기본 역할·단가·근무시간·인수인계·소유권 이전) | `routes/businesses.js` · `invites.js` · `services/memberInvite.js` · `memberHandover.js` |
| 권한(멤버별 메뉴 권한·멤버 기본 권한·직책(member_roles)·기본 청구 담당) | `routes/member_permissions.js` · `member_roles.js` · `businesses.js PUT /permissions` |
| 조직(부서·팀·멤버 배치) | `routes/org.js` |
| 워크스페이스 설정(정보·브랜드·메일·저장소·청구/계좌·법적 정보·모듈·Cue·가입 설정·가입 요청) | `routes/businesses.js` · `join*.js` · `services/joinRequests.js` |
| 외부 연결·API 토큰 | `routes/external_connections.js` · `api_tokens.js` |

---

## 2. 이벤트 인벤토리

약어 — AL=`audit_logs` · ISH=`invoice_status_history` · BE=`bill_events` · PSH=`payroll_status_history` · AE=`attendance_events` · BPH=`business_plan_history` · EL=`email_logs`. 숫자는 dev 최근 90일.

### 2-A. 청구서(Q bill)

| 기능 | 사용자 행동/시스템 동작 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 청구서 | 사람이 작성 | 생성 | **정상 기록** | AL `invoice.create`(invoices.js:952) + BE `created`(:967) | user_id | new만(번호·금액·통화) | invoice_id, (client_id·project_id는 청구서 행에 있음, 감사 new에는 없음) | 청구 업무 시작 | — | — | AL 311건, 최신 12-06 |
| 청구서 | 복제 | 생성(출처) | 정상 기록 | AL `invoice.duplicate`(:851) + BE created detail.from_invoice_id(:861) | user | new | 원본 id | — | — | — | AL 92 |
| 청구서 | **계약 문서 → 자동 초안**(contractBilling) | 자동 생성 | **정상 기록** | AL `invoice.auto_create`(contractBilling.js:250) + BE created detail.auto=true(:258) | 계약 문서 작성자 user_id + detail.auto 로 «자동» 구분 | new | from_post_id | 계약→청구 연결 근거 | 실패는 terms.auto_error + 담당자 알림만, 원장 행 없음 | 실패도 AL 행 | 자동 생성 청구서 93건 전부 BE·AL 있음 |
| 청구서 | **프로젝트 정기청구 cron**(recurring_invoice) | 자동 생성(+auto면 곧바로 sent) | **미기록** | `Invoice.create`만(recurring_invoice.js:143). AL·BE·ISH 호출 0 | 구분 불가(created_by=프로젝트 주인 등) | 없음 | invoice.project_id·idempotency_key `proj:` | 매월 청구 발생 사실·자동 발송 근거 | 생성·발송 사실이 원장에 없음. 메일 결과는 EL 만 | `invoice.auto_create`(source=recurring) + BE created/sent + ISH null→sent | dev `proj:` 청구서 1건: BE 0·AL 0 |
| 청구서 | **고객 정기구독 cron**(clientSubscriptionBilling) | 자동 생성·자동 발송 | **미기록** | `Invoice.create`(clientSubscriptionBilling.js:186)·sub.update(회차·next). AL·BE·ISH 0 | 구분 불가 | sub 전진(next_billing_at·occurrences)도 감사 없음 | idempotency_key `sub:<id>:` | 구독 회차 진행·종료(completed) 판단 | 구독 자동 종료(status completed)도 무기록 | 위와 같음 + `client_subscription.billed/completed` | dev `sub:` 청구서 7건(draft5·sent2) BE 0·AL 0 · 즉시 청구(bill_now)는 사람 행위로 AL 8건 |
| 청구서 | 내용 수정 | 수정 | 정상 기록 | AL `invoice.update`(:1436) | user | old/new(diff) | invoice | — | — | — | AL 40 |
| 청구서 | 날짜 고치기(발행·기한) | 수정 + 상태 재계산 | 정상 기록 | AL `invoice.dates.change`(invoice_dates.js:179) + ISH(:187, overdue↔sent) | user | old/new | invoice | 지연 판단 | — | — | AL 41 · ISH overdue→sent 3 |
| 청구서 | **발송**(draft→sent) | 상태 전이 + 발송 요청 | 정상 기록 | ISH(:1480) + AL `invoice.send`(:1515, 채널 요청값) + BE `sent`(:1529) | user | old draft/new sent | invoice | 발송 완료 = 업무 완료 근거 | — | — | ISH draft→sent 85 · BE sent 92 · AL 83 |
| 청구서 | **실제 전달 결과**(채팅·메일 성공/실패) | 전달 결과 이벤트 | **기록 오류** | `invoiceDelivery.js:301` 가 BE `delivered` 를 쓰지만 **BE ENUM 에 `delivered` 가 없다**(models/BillEvent.js:13-16) → INSERT 실패 «Data truncated for column 'event_type'» → logBillEvent 가 삼킴. 남는 것은 invoice.meta.chat_delivery/email_delivery(**마지막 1회로 덮어씀**) + EL(메일만) | actor 는 넘기지만 저장 안 됨 | 없음 | invoice | 발송 실패 → «다시 보내야 함» 업무 발견 | 실패 이력이 원장에 0, 재발송 시 이전 실패 증거 사라짐(코드 주석은 «이력은 billEvents delivered 에 남아 있다» 고 가정 — 틀림) | ENUM 에 `delivered` 추가(+마이그레이션) 또는 `sent` detail 로 | **dev 로그 2주치에 실패 경고 111회**, BE `delivered` 0행 |
| 청구서 | 발송 미리보기(나에게) | 기록 | 정상 기록 | AL `invoice.send_preview`(:1565) | user | — | invoice | 낮음 | — | — | AL 10 |
| 청구서 | 독촉 보내기·재발송·연체 알림 보내기 | 외부 발송 | 정상 기록 | AL `invoice.send_reminder`(:1641)·`invoice.resend`(:1723)·`invoice.overdue_notify`(:1673) + EL `payment_reminder`/`invoice` | user | — | invoice | 미수금 후속조치 근거 | BE 에는 안 남아 청구서 타임라인엔 없음 | BE `commented kind=reminder` | AL 2/20/1 |
| 청구서 | **연체 전환 cron**(sent→overdue) | 상태 전이 | **미기록** | overdue_handler.js:59 `invoice.update({status:'overdue'})` — ISH·AL·BE 없음 | — | 없음 | invoice | **지연 감지의 핵심 신호** | 언제 연체가 됐는지 원장에 없음. 담당자 알림 시각은 meta.last_overdue_notify_at 에 덮어쓰기 | ISH(changed_by NULL, note 'overdue cron') + BE overdue | **dev overdue 13건 중 13건이 ISH 에 overdue 전이 없음** · BE overdue 최신 2026-09-10 |
| 청구서 | 연체 담당자 알림(cron) | 알림 사실 | 불완전 기록 | notifications(event_kind invoice) + meta 덮어쓰기 | 시스템(actor 없음) | — | entity invoice | 대기/독촉 판단 | 몇 번 물었는지는 meta.overdue_notify_count 뿐 | AL `invoice.overdue_ask`(system) | notifications invoice 168 |
| 청구서 | 상태 직접 변경(PATCH status: sent/draft/canceled/overdue) | 전이 | 정상 기록 | ISH(:2501) + AL `invoice.status.change`(:2504) + BE(:2532 paid/canceled/overdue만) | user | old/new | invoice | 취소=업무 종료 | dev 90일 사용 0 | — | AL 0건(경로 미사용) — 코드 경로만 확인 |
| 청구서 | 삭제 | 삭제 | 불완전 기록 | AL `invoice.delete`(:2274). **ISH 는 같이 지움**(:2258) · BE 는 남아 고아 | user | old(번호 등) | invoice | — | 상태 이력이 삭제와 함께 사라짐 · BE 고아 8,348행(dev 테스트 영향 큼) | 소프트 삭제 또는 ISH 보존 | BE 8,755 중 8,348 고아 |
| 청구서 | 고객 열람(공개 링크) | 열람 | 정상 기록 | BE `viewed`(:162, 1시간 중복 제거, 내부·봇 제외) + invoices.viewed_at(첫 열람) | actor NULL = 고객 | — | invoice | «고객 확인함» 대기 판단 | — | — | BE viewed 6 |
| 청구서 | 고객 입금 통보 | 고객 행동 | 정상 기록 | BE `commented kind=payment_notified`(:387/:412) + 담당자 알림 | actor NULL | — | invoice·회차 | **수납 확인 대기 업무 발견** | AL 없음(의도 — audit-exempt 주석) | — | BE commented 7 |
| 청구서 | 고객 카드결제 시작 | 고객 행동 | 정상 기록 | BE `commented kind=stripe_checkout_started`(:486) | actor NULL | — | invoice | — | — | — | — |
| 청구서 | **카드결제 성공**(Stripe 웹훅) | 결제 확정 | 정상 기록 | invoice_payments(pg_provider stripe) + AL `invoice.installment.paid`/`invoice.paid`(트랜잭션 안 writeAudit) + ISH + BE paid_* | markedByUserId NULL + AL new.source='stripe_webhook' 로 시스템 구분 | 상태 전후(ISH) | invoice·회차 | 결제 완료 근거 | dev 에 stripe 결제 0건(실측 불가) | — | invoice_payments pg_provider 전부 NULL(100건) |
| 청구서 | **카드결제 실패/만료** | 실패 | **미기록** | stripeWorkspaceWebhook.js:35 는 성공 2종만 처리, 그 외 이벤트 무시 | — | — | — | «결제 실패 → 재안내» 업무 발견 | 실패 사실 0 | `payment_intent.payment_failed`·`checkout.session.expired` → BE `commented kind=payment_failed` | 코드 |
| 청구서 | 사람이 입금 확인(mark-paid, 회차/전체) | 수납 | 정상 기록 | invoice_payments(recorded_by) + AL `invoice.installment.paid`/`invoice.paid` + ISH + BE `paid_partial/paid_full` | user | ISH 전후 · AL new | invoice·회차 | **수납 완료** | — | — | AL installment.paid 74 · ISH sent→partially_paid 44 · BE paid_full 53 |
| 청구서 | 입금 취소(unmark-paid) | 되돌리기 | 불완전 기록 | AL `invoice.installment.unmark_paid`(:1808, 지운 결제 스냅샷)·`invoice.unmark_paid`(:1848) + ISH. **invoice_payments 행은 hard delete** · BE 없음 | user | AL 에 지운 결제 | invoice | 매출 정정 | 결제 원장에서 사라짐(감사에만) · 타임라인에 안 보임 | 결제 원장에 역분개 행 · BE `commented kind=unmark_paid` | dev 90일 사용 0 |
| 청구서 | 세금계산서/현금영수증 «발행 표시»(외부 발행을 기록) | 증빙 | 정상 기록 | AL `invoice.(installment.)mark_tax_invoice`/`mark_cash_receipt` + BE `tax_issued` | user | new(번호) | invoice·회차 | 증빙 대기 해소 | 실제 발행 실패(`tax_failed`) 경로 없음(ENUM만) | — | AL 22+17 · BE tax_issued 52 |
| 청구서 | 증빙 요청(고객)·증빙 방식·정정 필요 | 기록 | 정상 기록 | AL `invoice.receipt_request`(:613)·`receipt_issue_mode`·`receipt_correction_needed` + BE commented kind=correction | 고객=user_id NULL 가능 | old/new 일부 | invoice | 증빙 업무 발견 | — | — | AL 30/30 |
| 청구서 | 첨부·참조(cc)·지불인 표시·카드결제 링크·채팅 공유·팀 공유 | 설정 변경 | 정상 기록(묶음) | AL `invoice.attachment.*`·`cc_updated`·`payer_label`·`card_pay_link`·`chat_post`·`team_share` | user | 대부분 old/new | invoice | 낮음 | — | — | AL 5~34 |
| 청구서 | **고객 청구 환불** | 환불 | **미기록(기능 없음)** | BE ENUM `refunded`·invoice_payments.refunded_amount 존재하지만 쓰는 코드 0 | — | — | — | — | 고객에게 돌려준 돈을 남길 길이 없음(unmark-paid 만) | 기능 설계 시 같이 | grep 0 |
| 청구서 | 청구 메일(모든 경로) | 외부 발송 로그 | 불완전 기록 | EL(template invoice/payment_reminder/receipt_issued) | **initiated_by 100% NULL**(사람/cron 구분 불가) | — | **related_entity_id NULL 45/107**(invoice 템플릿) | 발송 확인 | 어떤 청구서 메일인지 못 잇는 행이 42% | 호출부 invoiceId·initiatedBy 전달 | EL 쿼리 아래 |

### 2-B. 고객 정기 구독

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 구독 | 만들기·수정·해지·즉시 청구 | CUD | 정상 기록 | AL `client_subscription.created/updated/canceled/bill_now`(client_subscriptions.js:151/203/219/238) | user | 수정은 바뀐 키 old/new · 해지는 전후 없음 | sub id(client_id 는 감사 값에 없음) | 반복 업무 근거 | 해지 old 상태 없음 | — | AL 31/5/–/8 |
| 구독 | cron 회차 발행·다음 청구일 전진·자동 종료 | 자동 | **미기록** | clientSubscriptionBilling.js:213 sub.update | — | — | — | 구독 진행·만료 | 2-A 참조 | — | — |

### 2-C. PlanQ 플랜 구독·결제(워크스페이스가 PlanQ 에 내는 돈)

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 플랜 | 결제 요청(checkout)·업/다운그레이드 예약·해지 예약·체험 시작·체험 중 플랜 변경 | 요청 | 정상 기록 | AL `subscription.checkout`·`plan.*` | user | 일부 | business | — | — | — | AL 150/1/1/8/28 |
| 플랜 | 결제 확정(관리자 입금 확인·Stripe 웹훅) | 결제 | 정상 기록 | payments + AL `payment.paid`(billing.js:648) + BPH | changed_by/marked_by NULL = 웹훅·시스템 | BPH from/to | business·payment | — | — | — | AL 52 · payments paid 23 |
| 플랜 | 체험 만료·유예 만료 강등(cron) | 플랜 전이 | 정상 기록(이력) / 불완전(감사) | BPH reason `trial_end`(65, changed_by NULL 100%)·`expire`(3) | NULL=시스템 | from/to | business | — | AL 없음(BPH 만) | — | BPH 쿼리 |
| 플랜 | 환불 요청·취소·거절·처리 | 돈 | 정상 기록 | AL `payment.refund_requested/…_canceled/…_declined/payment.refunded/payment.canceled`(writeAudit, 트랜잭션 안) | user/admin | 금액 | payment | — | — | — | AL 36/5/5/47 |
| 플랜 | **결제 실패**(Stripe) | 실패 | **미기록** | stripeWebhook.js:33 성공 2종만 | — | — | — | 결제 재시도 안내 | payments 에 failed 상태 자체가 없음 | 실패 이벤트 수신 기록 | payments status 분포(failed 0) |
| 플랜 | 갱신 결제 대기 생성·만료 알림(cron) | 자동 | 불완전 | payments pending 행 + notifications(payment·subscription) · AL 없음 | 시스템 | — | business | — | 누가/무엇이 만들었나 AL 없음 | — | payments pending 129 |
| 플랜 | 애드온 요청·결제·취소·면제 지정 | 돈 | 정상 기록 | AL `addon_*`·`addon.*`·`business.billing_exempt` | user/admin | 일부 | business | — | `addon_canceled`·`addon.cancel` 같은 사건 두 이름 | 이름 하나로 | AL 2+2 |

### 2-D. 급여 — 사례 C

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 급여 «계산»(정리·대조) | 회차 만들기·사람줄 생성(build)·금액칸 수정·사람줄 수정/제거·대장 가져오기·대조 결정·이전 회차 가져오기(adopt) | 계산 단계 | 정상 기록 | AL `payroll.run_create/run_build/line_update(old/new)/entry_update/entry_remove/statement_import/statement_decide/adopt` + PSH draft→reconciling(payroll_runs.js:252) | user | line_update 는 old/new · entry_update 는 **new(요청 본문)만** | run_id·entry_id·person_id | «급여 준비 중» 진행 | entry_update 전값 없음 | before 스냅샷 | AL 10~15건(10-15 한 번의 시험) |
| 급여 «확정» | confirm(잠금) | 상태 전이 | 정상 기록 | PSH(payrollTransition.js:507) + AL `payroll.run_confirm`(:352) + runs.confirmed_by/at | user | from/to | run | 완료 근거 | — | — | PSH 6행 전부 changed_by 있음 |
| **명세서 «발송»** | 확정 시 직원별 앱·푸시 알림 | 발송 사실 | 불완전 기록 | notifications(event_kind payroll, entity payroll_entry) — **메일 없음(의도)**. 감사·PSH 에 «명세서 알림 N명» 행 없음, out.notified 는 응답에만 | actor_user_id(확정자) | — | entry | 직원 확인 대기 | 알림 실패는 console.warn 만(:623) · 받을 사람 없어 건너뛴 직원(계정 미연결·내보낸 사람) 기록 없음 | AL `payroll.payslips_notified {sent, skipped}` | notifications payroll_entry 5 |
| 명세서 열람 | 직원 본인 열람·관리자 PDF | 열람 | 정상 기록 | AL `payroll.payslip_view`(payroll_me.js:61)·`payroll.payslip_pdf` + entries.payslip_viewed_at | user | — | entry | «직원이 봤다» | — | — | AL 5/2 · viewed 1/5 |
| **실제 지급** | 송금 할 일 생성(직원별) → 사람이 은행에서 송금 → 할 일 완료 → «지급완료» 버튼 | 지급 | **불완전 기록** | 송금 할 일 = tasks(entries.transfer_task_id, 할 일 상태이력은 업무 원장) · AL `payroll.transfer_tasks` · 지급완료 = PSH confirmed→paid + AL `payroll.run_paid` + runs.paid_by/at | user | from/to | run·entry→task | 지급 완료 근거 | **지급은 회차 단위 한 번**(직원별 지급 여부·지급일 칸 없음). 할 일 완료가 지급을 바꾸지 않음(의도 — 주석 :628). 실제 은행 송금 사실은 시스템 밖 | 직원별 지급 = 송금 할 일 완료 시각을 근거로 읽기(새 칸 불필요) | run 16: paid, 송금 할 일 5 |
| 정정 회차 | adjustment | 생성 | 정상 기록 | AL `payroll.adjustment_create` + PSH null→draft note 'adjusts run 16' | user | — | adjusts_run_id | — | — | — | PSH 36 |
| 사람·계약·계좌 | 사람/계약 CUD·계좌 열람 | CUD·민감 열람 | 정상 기록 | AL `payroll.person_*`·`contract_*`·`bank_account_view` | user | old/new | person·contract | — | 계좌 열람 594건(dev 시험 반복) | — | AL |
| 급여 담당자 지정 | managers_update | 권한 | 정상 기록 | AL old/new | user | 있음 | business | — | — | — | AL 6 |

**사례 C 답**: 계산(정리·대조)·확정·지급완료는 **서로 다른 action + 상태이력(PSH)으로 구분해 남는다.** 그러나 ① 명세서 «발송»은 알림 행뿐이고 감사·이력에 사건으로 남지 않으며 실패·건너뜀은 로그뿐, ② «실제 지급»은 회차 단위 버튼 한 번(직원별 지급 사실은 송금 할 일 완료로만 간접 추론), ③ 은행 송금 자체는 PlanQ 밖이라 «지급완료»는 사람의 선언이다.

### 2-E. 근태·휴가

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 근태 | 출근·휴식·퇴근(사람) | 근태 사건 | 정상 기록 | AE(source user) + AL `attendance.clock_in/…` | AE.source 로 사람/자동 구분 | at 시각 | user·attendance_day | 업무 시간·가용성 | — | — | AE user 166 · AL clock_in 429 |
| 근태 | 자동 출근(앱 포커스)·자동 퇴근·자정 분할(cron) | 자동 사건 | 정상 기록 | AE source `auto_focus`/`auto_close`/`auto_midnight` + AL `attendance.midnight_split` | source 컬럼 | — | 같음 | 같음 | AE actor_user_id 가 자동 행도 채워져 있음(NULL 0) — 주체는 source 로만 판단 | — | AE auto_focus 152·auto_close 153 · AL midnight_split 435 |
| 근태 | 정정 요청·승인·반려·철회·관리자 직접 정정 | 승인 흐름 | 정상 기록 | AL `attendance.fix_*`·`admin_fix` + AE source admin_fix(fix_reason, superseded_at) | user | 대체된 행 남김 | day | 승인 대기 업무 | — | — | AL fix_request 80 · admin_fix 45 |
| 근태 | 근무 일정 변경·추적 설정·예외 사유 | 설정 | 정상 기록(묶음) | AL `attendance.schedule_*`·`tracking_change`·`exception_*` | user | 일부 | — | — | — | — | AL |
| 근태 | 지각·결근 판정 | 파생 | 기록 불필요(파생) / 검증 필요 | `attendancePunctuality` 계산 · attendance_exceptions 1행 | — | — | — | 지연 감지 | 내부 미확인 | — | — |
| 휴가 | 종류 CUD·부여/수정/삭제 | 설정 | 정상 기록 | AL `leave_type.*`·`leave.grant*`(writeAudit) | user | grant_update old/new | — | — | — | — | AL 251/65/52/51 |
| 휴가 | 신청·승인·반려·취소 | 승인 흐름 | 불완전 기록 | AL `leave.request`(new 전체)·`approve`(new days_charged)·`reject`·`cancel`(**old/new 없음**, 반려 사유는 행의 decide_note 에만) + notifications | user | 전후 상태 없음 | leave_request | 승인 대기·부재 | 상태 이력 테이블 없음(행 최종 상태 + 감사 action 이름으로 추론) · 감사 실패는 warn 으로 삼킴 | old/new status·사유 싣기 | AL request 110·reject 81 · leave_requests 3행(시험 데이터 지워짐) |

### 2-F. 멤버·권한·역할 — 사례 E

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 권한 | 멤버별 메뉴 권한 변경 | 권한 변경 | **불완전 기록(기록 오류 포함)** | AL `member_permission.update`(member_permissions.js:104) | user | old/new level | target = **권한 행 id**(대상 사람 user_id 가 감사 값에 없음 — 권한 행을 지우면 누구 것이었는지 못 읽음) | 권한 변화 | ① **처음 정할 때(findOrCreate created) old 값이 새 값과 같게 찍힌다**(row.level 을 만든 뒤 읽음 — 실제 전값은 «기본값») ② 같은 값으로 다시 눌러도 기록 | old 를 생성 전 실효값(resolveMemberLevels)으로 · user_id 싣기 · 같으면 건너뛰기 | **459건 중 92건 old=new** |
| 권한 | 기본값으로 되돌리기 | 권한 변경 | 불완전 기록 | 같은 action(:85) — **businessId 를 안 넘김**(req 에서 추정 → params.businessId 로 채워짐) | user | old/new('default') | 권한 행 id | — | 위와 같음 | — | — |
| 권한 | 멤버 기본 권한(전원 적용) | 권한 변경 | 정상 기록 | AL `business.member_defaults.update` old/new | user | 있음 | business | — | 영향받는 사람 목록은 없음 | — | AL 64 |
| 권한 | 워크스페이스 권한 JSON(PUT /permissions) | 권한 변경 | 정상 기록(검증 필요) | AL `business.permissions_updated`(businesses.js:1575) | user | 코드상 있음(세부 미확인) | business | — | — | — | AL 25(최신 09-25) |
| 역할 | 멤버↔관리자 | 역할 변경 | **정상 기록** | AL `member_role.change` old {role,user_id}/new {role}(member_permissions.js:182 · businesses.js:1290 같은 모양) + 소켓 permissions:updated | user | 있음 | business_member | — | — | — | AL 21 |
| 역할 | 소유권 이전·기본 역할·직책(member_roles) CUD | 변경 | 정상 기록 | AL `business.transfer_ownership`·`member.default_role_change`·`member_role.create/rename/delete/reorder` | user | rename·change 는 old/new | — | — | `member_role.*` 이름이 «직책»과 «역할 변경»에 겹쳐 씀(혼동) | 이름 분리 | AL |
| 기본 청구 담당 | 지정 | 변경 | 정상 기록 | AL `business.default_billing_owner.update` old/new | user | 있음 | business | 청구 담당 라우팅 | — | — | 최신 07-10 |
| 멤버 | 초대·수락·제거·인수인계 | 멤버십 | 정상 기록 | AL `business_member.invite`·`invite.accept`·`business_member.remove`·`business_member.handover`(+`project.handover`·`client.updated`) | user | remove old | business_member | 담당 공백 감지 | 초대 만료는 파생(이벤트 없음 — 기록 불필요) · 초대 취소 경로 별도 확인 못 함 | — | AL 41/126/84/7 |
| 멤버 | 단가·근무시간 | 변경 | 정상 기록 | AL `member.rate.update`·`work_hours_change`(diff) | user | 있음 | business_member | 용량 계산 | — | — | — |
| 가입 요청 | 요청·승인·거절·철회·가입 설정·코드 회전 | 멤버십 | 정상 기록 | AL `workspace.join_*`·`business.join_settings`·`join_code_rotate` | user | 일부 | request | 승인 대기 | `business.join_settings` 571건 — 시험 반복으로 보이나 내용 미확인 | — | AL |
| 조직 | 부서·팀 CUD·멤버 배치 | 조직 변경 | **검증 필요** | AL `org.*`(org.js:103/129/145/169/193/207/243, diff 방식) | user | diff | department·team·business_member | 담당 라우팅 | **dev 원장 0건**(부서 3·팀 0, 최신 부서 06-20 — 감사 코드보다 먼저 만든 행) — 실제로 쌓이는지 못 봄 | 실호출 1회로 확인 | org 감사 0 |

**사례 E 답**: 역할 변경(`member_role.change`)은 old/new 모두 정상으로 남는다. 메뉴 권한 변경(`member_permission.update`)도 성공은 남지만 **첫 지정 때 old 가 틀리게 찍히고(dev 459건 중 92건 old=new), 대상 사람 id 가 감사 값에 없다** → 「누구의 권한이 무엇에서 무엇으로」 를 원장만으로 정확히 재구성할 수 없다. 실패(403·400)는 기록 안 됨(권한 부족 시도는 남지 않음).

### 2-G. 워크스페이스 설정·연결

| 기능 | 행동 | 필요 이벤트 | 상태 | 위치 | 주체 | 전후값 | 연결 | 활용 | 문제 | 개선 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 설정 | 정보·브랜드·메일·저장소·법적 정보·리포트·주간 확정·모듈 켜기 | 설정 | 정상 기록(묶음) | AL `business.update`·`workspace.brand_update`·`business.mail_settings_update`·`storage_change`·`workspace.legal_update`·`report_settings_update`·`weekly_finalize_update`·`module_toggle` | user | 대부분 diff | business | 낮음 | — | — | AL |
| 설정 | **청구 설정(입금 계좌·기본 통화·정기청구 모드/청구일·장기 연체 기준일)** PUT /billing | 돈 관련 설정 | **미기록** | businesses.js:547~686 — 카드 수취인·Stripe 키만 감사(:664/:671), **입금 계좌 번호·예금주·정기청구 모드·연체 기준 변경은 감사 0** | — | 없음 | business | 정기청구가 auto→draft 로 바뀐 이유 추적 | 고객이 돈을 보낼 계좌가 바뀌어도 원장에 없음 | AL `business.billing_settings.update`(계좌는 끝 4자리만) | 코드 |
| 설정 | Cue 모드·일시정지 | 설정 | 정상 기록 | AL `cue.*`(businesses.js:1170) | user | new | — | — | — | — | — |
| 설정 | 내 프로필(워크스페이스 표시명 등) | 개인 | 검증 필요 | businesses.js:1629 감사 호출 없음 | — | — | — | — | 표시명 변경 이력 없음 | — | 코드 |
| 워크스페이스 | 만들기·삭제·복구·영구정리 | 생명주기 | 정상 기록 | AL `workspace.create`·`business.delete/restore/purge` | user/시스템(purge) | — | business | — | — | — | AL 185/157/148/34 |
| 연결 | 외부 캘린더·메일 연결/해제·동기 설정 · API 토큰 발급/폐기 | 연결 | 정상 기록 | AL `external_connection.*`·`email_account.disconnect`·`api_token.create/revoke` | user | 일부 | — | — | — | — | AL 1~5 |

---

## 3. dev DB 실측 요약 (쿼리 그대로)

DB 접속: `cd /opt/planq/dev-backend && MYSQL_PWD=… mysql -u planq_admin planq_dev_db -e "…"`

```sql
-- (1) 감사 action 분포 90일
SELECT action, COUNT(*) n, MAX(created_at) last FROM audit_logs
 WHERE created_at>=NOW()-INTERVAL 90 DAY
   AND action REGEXP '^(invoice|bill|subscription|client_subscription|payment|receipt|refund|plan|payroll|attendance|leave|member|org|department|team|business|invite|join|api_token|external|permission|role|workspace|contract|stripe|addon|trial)'
 GROUP BY action;
```
주요 결과: invoice.create 311(12-06) · invoice.send 83(12-03) · invoice.installment.paid 74 · invoice.paid 9 · invoice.auto_create 96 · invoice.delete 194 · invoice.status.change **0** · invoice.unmark_paid **0** · client_subscription.created 31 / updated 5 / bill_now 8 · payment.paid 52 · payment.refunded 47 · payroll.* 각 2~15 (전부 10-15 하루) · payroll.bank_account_view 594 · attendance.clock_in 429 · attendance.midnight_split 435 · leave.request 110 · leave.reject 81 · member_permission.update 459 · member_role.change 21 · business_member.remove 84 · invite.accept 126 · org.* **0**.

```sql
-- (2) 원장 테이블 규모
SELECT 't', COUNT(*), SUM(created_at>=NOW()-INTERVAL 90 DAY), MAX(created_at) FROM <t>;
```
| 테이블 | 전체 | 90일 | 최신 |
|---|---|---|---|
| invoice_status_history | 185 | 170 | 12-03 |
| bill_events | 8,755 | 8,698 | 12-07 |
| payroll_status_history | 6 | 6 | 10-15 |
| attendance_events | 485 | 472 | 12-06 |
| invoice_payments | 100 | 87 | 12-01 |
| invoices | 241 | 204 | 12-06 |
| client_subscriptions | 6 | 5 | 12-07 |
| payroll_runs / entries | 2 / 6 | | 10-15 |
| leave_requests | 3 | 3 | 11-17 |
| business_plan_history | 250 | 230 | 12-06 |
| payments | 193 | 170 | 12-07 |
| receipt_corrections | 0 | | — |
| attendance_fix_requests | 2 | | 11-20 |

```sql
-- (3) bill_events 종류
SELECT event_type, COUNT(*), MAX(created_at), SUM(actor_user_id IS NULL) FROM bill_events GROUP BY 1;
-- created 8486 · sent 92 · paid_full 53(시스템 10) · tax_issued 52 · paid_partial 47 · canceled 9(최신 09-10) · commented 7(전부 actor NULL) · viewed 6 · overdue 3(최신 09-10)
-- delivered 0 (ENUM 에 없음)
SELECT COUNT(*) FROM bill_events b LEFT JOIN invoices i ON i.id=b.entity_id WHERE b.entity_type='invoice' AND i.id IS NULL;   -- 8348 (고아)

-- (4) 전달 결과 기록 실패 (로그)
grep -h "\[billEvent\]" /opt/planq/logs/dev-backend-*.log   -- 111회 «invoice delivered Data truncated for column 'event_type'» (11-24~12-07 로그)

-- (5) invoice_status_history 전이
SELECT from_status,to_status,COUNT(*),SUM(changed_by IS NULL) FROM invoice_status_history GROUP BY 1,2;
-- draft→sent 85 · sent→partially_paid 44 · partially_paid→paid 30 · sent→paid 11 · paid→canceled 8 · overdue→sent 3 · overdue→partially_paid 2 · sent→overdue 1(07-20) · 시스템(NULL) 0

-- (6) 연체인데 이력 없음
SELECT COUNT(*) FROM invoices i WHERE status='overdue'
  AND NOT EXISTS (SELECT 1 FROM invoice_status_history h WHERE h.invoice_id=i.id AND h.to_status='overdue');   -- 13 / 13

-- (7) 자동 청구서의 원장 유무
SELECT LEFT(idempotency_key,10), status, COUNT(*),
  SUM(NOT EXISTS(SELECT 1 FROM bill_events b WHERE b.entity_type='invoice' AND b.entity_id=i.id)) no_ev,
  SUM(NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.target_type='invoice' AND a.target_id=i.id)) no_audit
 FROM invoices i WHERE idempotency_key IS NOT NULL GROUP BY 1,2;
-- sub:… draft 5/5/5 · sub:… sent 1/1/1 ×2 · proj:… draft 1/1/1  → 정기·구독 자동 청구서 8건 전부 원장 0
-- post-terms(계약) 93건 → 원장 0 누락 없음

-- (8) 발송됐는데 상태이력이 하나도 없는 청구서
SELECT status, COUNT(*) FROM invoices i WHERE sent_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM invoice_status_history h WHERE h.invoice_id=i.id) GROUP BY 1;
-- canceled 4 · paid 9 · sent 7 · overdue 3

-- (9) 메일 로그 연결
SELECT template, SUM(related_entity_id IS NULL), SUM(initiated_by IS NULL), COUNT(*) FROM email_logs
 WHERE template IN ('invoice','payment_reminder','receipt_issued') GROUP BY 1;
-- invoice 45/107/107 · payment_reminder 8/16/16 · receipt_issued 2/30/30
SELECT status, COUNT(*) FROM email_logs GROUP BY 1;   -- sent 683 · failed 1 · skipped 64336 (dev 는 발송 꺼짐)

-- (10) 권한 감사 old=new
SELECT SUM(JSON_EXTRACT(old_value,'$.level')=JSON_EXTRACT(new_value,'$.level')), COUNT(*)
  FROM audit_logs WHERE action='member_permission.update' AND created_at>=NOW()-INTERVAL 90 DAY;   -- 92 / 459

-- (11) 급여 상태 이력·지급
SELECT * FROM payroll_status_history;   -- run16 null→draft→reconciling→confirmed→paid · run18 null→draft→confirmed (전부 changed_by 16)
SELECT id,status,(entries),(payslip_viewed),(transfer_tasks) FROM payroll_runs r;   -- 16 paid 5/1/5 · 18 confirmed 1/0/1

-- (12) 근태 사건 출처
SELECT kind, source, COUNT(*), SUM(actor_user_id IS NULL) FROM attendance_events GROUP BY 1,2;
-- clock_in auto_focus 152 · clock_out auto_close 153 · user 출퇴근·휴식 166 · admin_fix 12 · auto_midnight 2 · actor NULL 0

-- (13) 플랜 이력
SELECT reason, COUNT(*), SUM(changed_by IS NULL) FROM business_plan_history GROUP BY 1;
-- trial_start 93(4) · trial_end 65(65) · downgrade 45(0) · refund 24 · admin_adjust 14(12) · upgrade 6 · expire 3(3)
SELECT status, COUNT(*) FROM payments GROUP BY 1;   -- paid 23 · canceled 10 · pending 129 · refunded 31 (failed 없음)

-- (14) 조직
SELECT (SELECT COUNT(*) FROM departments),(SELECT COUNT(*) FROM teams),(SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'org.%');   -- 3 · 0 · 0
```

주의: dev 수치는 e2e 시험이 만들고 지운 행이 섞여 있다(청구서 삭제 194·워크스페이스 삭제 157 등). «쌓이는가» 판정에는 쓰고 «업무량» 으로 읽지 않는다.

---

## 4. 문제점 상위 5

1. **청구서 «전달 결과» 이벤트가 매번 조용히 버려진다(기록 오류)** — `invoiceDelivery.js:301` 이 `bill_events.event_type='delivered'` 를 쓰지만 ENUM 에 없다. dev 로그 111회 실패, 0행 저장. 채팅·메일 발송 **실패 이력이 원장에 하나도 없고**, 화면 상태(meta)는 재발송 때 덮어쓴다. 코드 주석은 이력이 남는다고 믿고 있다.
2. **cron 이 만든 상태 변화가 원장에 없다** — 연체 전환(overdue 13/13 이력 없음), 프로젝트 정기청구·고객 구독 자동 청구서 생성과 자동 발송(8/8 원장 0), 구독 회차 전진·자동 종료. 사람이 한 같은 일은 모두 남는데 «시스템이 한 일» 만 빠진다 → 자동화 엔진이 가장 믿어야 할 «언제 연체됐나·언제 자동으로 나갔나» 가 없다.
3. **결제 실패를 받지 않는다** — 고객 카드결제(워크스페이스 웹훅)·PlanQ 플랜 결제 둘 다 성공 이벤트만 처리, 실패·세션 만료는 무시. payments 에 failed 상태가 없다.
4. **권한 변경 감사의 전값 오류·대상 누락** — `member_permission.update` 첫 지정 때 old=new(92/459), 감사 값에 대상 사람 id 없음(권한 행 id 만). 휴가 승인·반려·취소도 전후 상태·사유가 감사에 없다.
5. **돈 관련 설정 변경 무기록 + 메일 로그 연결 끊김** — PUT /billing(입금 계좌·정기청구 auto/draft 모드·청구일·연체 기준) 감사 0. email_logs 는 initiated_by 100% NULL(사람/cron 구분 불가), 청구서 메일 42% 가 어떤 청구서인지 id 없음. 청구서 삭제 시 상태이력도 같이 지워진다.

## 5. 자동화에 바로 쓸 수 있는 데이터
- 청구서 수동 흐름: 생성(BE created·AL) → 발송(ISH draft→sent·BE sent) → 고객 열람(BE viewed, 고객 = actor NULL) → 입금 통보(BE commented payment_notified) → 수납(invoice_payments + ISH + BE paid_*) → 증빙 표시(BE tax_issued). «다음 할 일» 추론에 충분(단 cron 경로 제외).
- 계약 → 청구 자동 초안(AL invoice.auto_create + BE detail.auto) — 출처·자동 표시가 있다.
- 급여 단계(PSH draft→reconciling→confirmed→paid) + 송금 할 일(entries.transfer_task_id) + 명세서 열람(payslip_viewed_at).
- 근태 사건(attendance_events, source 로 사람/자동 구분) · 근태 정정 승인 흐름 · 휴가 신청/결정 알림(notifications leave_request).
- 플랜 이력(business_plan_history, changed_by NULL = 시스템) · 플랜 결제·환불 감사(트랜잭션 안 writeAudit).
- 역할 변경(member_role.change old/new) · 멤버 초대/수락/제거/인수인계.

## 6. 추가 수집 필요 데이터
- bill_events `delivered`(채널별 성공/실패·사유) — ENUM 추가만으로 이미 계산된 값이 저장된다.
- cron 전이: ISH(changed_by NULL·note)·BE `overdue`·`created/sent(auto)`·AL `invoice.auto_create(source=recurring|subscription)`·구독 `billed/completed`.
- 결제 실패/만료 이벤트(고객 청구·플랜).
- 권한 감사에 target user_id + 정확한 전값(실효 레벨) · 휴가 결정 old/new status·사유.
- 명세서 알림 결과 1행(sent/skipped 수) · 직원별 지급 시각(송금 할 일 완료 시각을 묶어 읽기).
- email_logs.initiated_by·related_entity_id 채우기 · PUT /billing 감사.

## 7. 개선 우선순위 · 난이도 · 위험

| 우선 | 항목 | 난이도 | 위험 |
|---|---|---|---|
| 높 | BE ENUM 에 `delivered` 추가(또는 `sent` detail 로 이전) | 낮음(ENUM 끝 append 마이그레이션) | 낮음 — 운영 ENUM 변경은 배포 슬롯 마이그레이션 필요 |
| 높 | 연체 cron·정기/구독 자동 청구에 ISH·BE·AL(시스템 주체) 기록 | 중(3 서비스, 공용 기록 함수 하나로) | 중 — 청구 엔진은 «되돌리기 어려운 것» 목록(Fable gate 대상) |
| 높 | 결제 실패 웹훅 수신 기록 | 중 | 중 — 공개 웹훅 표면(서명 검증 유지) |
| 중 | 권한 감사 old 값·user_id 정정 / 휴가 결정 old·new | 낮음 | 낮음(권한 미들웨어 자체는 안 건드림) |
| 중 | PUT /billing 감사(계좌는 끝 4자리) | 낮음 | 낮음 — 비밀값 마스킹 확인 |
| 중 | email_logs initiated_by·related_entity_id 전달 | 낮음~중(호출부 다수) | 낮음 |
| 낮 | 청구서 삭제 시 ISH 보존(또는 소프트 삭제)·BE 고아 정리 정책 | 중 | 중 — 보관/삭제 정책(Fable 대상) |
| 낮 | 고객 청구 환불 기능(BE refunded·refunded_amount 이미 준비) | 높음(신규 기능) | 높음 — 돈 |

---

## 8. 검증 못 한 항목과 이유
- **Stripe 카드결제 성공 경로(고객 청구·플랜)** — dev 에 pg_provider=stripe 결제 0건. 코드 경로(트랜잭션 안 writeAudit + ISH + BE)만 확인.
- **청구서 상태 직접 변경·입금 취소(unmark-paid)** — dev 90일 사용 0. 코드 경로만.
- **조직(부서·팀·배치) 감사** — dev 원장 0건(팀 0·부서는 감사 코드 이전 행). 실호출 없이 «쌓인다» 판정 불가.
- **근태 서비스 9개 내부**(지각 판정·자동 퇴근 경계) — 원장 숫자로만 판정, 분기 전수 미확인.
- **business.permissions_updated 의 old/new 모양·join_settings 571건의 내용** — 행 내용 미열람(개인정보 회피 + 시간).
- **초대 취소·거절 경로** — 라우트 위치를 못 찾음(만료는 파생 규칙이라 이벤트 불필요로 판단).
- **receiptIssue·cardPayLink·member_handover·admin_billing 세부** — action grep 결과만 사용.
- **email_logs 의 related_entity_id 없는 청구서 메일 45건이 어느 호출부인지** — emailService 호출부 전수 대조 안 함(정기·구독 cron 경로 의심, 미확정).
