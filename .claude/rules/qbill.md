---
paths:
  - "dev-backend/routes/invoices.js"
  - "dev-backend/services/invoice*"
  - "dev-backend/services/receipt*"
  - "dev-backend/services/hometaxBulk.js"
  - "dev-backend/services/accountingExport.js"
  - "dev-backend/services/expenseLedger.js"
  - "dev-backend/services/bankMatch.js"
  - "dev-backend/services/purchaseImport.js"
  - "dev-backend/services/tableImport.js"
  - "dev-backend/routes/expenses.js"
  - "dev-frontend/src/pages/QBill/**"
  - "dev-frontend/src/components/QBill/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q Bill — 재무 권한

> **Invoice 재무 owner only (2026-05-10, 사이클 N+5):** PERMISSION_MATRIX §5.10. `assertInvoiceMutationOwner` 헬퍼 (`routes/invoices.js`) — 발행(send) / 결제 마킹(mark-paid·unmark-paid) / 세금계산서(mark-tax-invoice) / 삭제(invoice·installment) 5개 라우트에 적용. member 호출 시 403 `owner_only`. draft 생성·편집은 member 도 OK. **이미 나간 청구서를 다시 보내는 문**(메일 재발송·결제 독촉·고객 채팅방에 다시 올리기 `routes/invoice_chat.js`)은 발행이 아니라 qbill 쓰기면 된다(2026-12-01 — 상태를 바꾸지 않는다). `invoices.owner_user_id` 컬럼은 담당자 표시용으로만 — 권한 부여 안 함 (혼란 방지).


## 받는 쪽(고객 정보)은 **한 함수**가 정한다 (2026-10-23 박제)

> Irene: *"Q sales와 청구서 고객정보랑 제대로 동기화가 안되는 것 같아."*

- 정본 `dev-backend/services/invoiceRecipient.js` `recipientOf(invoice, client)` / `recipientEmailOf(invoice)` —
  **등록 고객이면 지금 고객 값이 먼저**(Q sale·고객 상세에서 고친 값), 청구서 `recipient_*` 는 고객에게 그 칸이 **없을 때만** 메운다.
  외부 수신(client 없음)이면 청구서 값이 전부다.
- 쓰는 곳: 상세 GET `payload.recipient`(화면은 이것을 그린다) · 발송(`invoiceDelivery.resolveRecipient`) · 재발송 · 독촉 · PDF. 공개 페이지·증빙은 원래 이 순서였다.
- 발행 창은 등록 고객의 값을 청구서에 **복사하지 않는다**(보완 칸 값만). 옛날엔 복사해 두어 고객을 고쳐도 상세가 옛 상호, 발송이 옛 주소였다.
- Q bill 목록·개요·증빙 탭·상세·발행 창은 `client:updated` 를 듣는다. 새로 고객 정보를 그리는 Q bill 화면도 같은 두 가지(함수·신호)를 쓴다.

## 입금 코드의 이름은 **회사 이름이 먼저**다 (2026-10-23 박제)

> Irene: *"회사이름이 있으면 회사이름이 쓰이게 … 주식회사나 (주) 이런거 있으면 빼게 … 번호 뒤에 직접 입금자명 표시를 바꾸고 싶으면 클릭해서 바꾸게 해. 곤란하게 만드는 일만 없으면 돼."*

- 정본 `services/receiptsDue.payerCodeOf` — 번호 + ① 그 청구서에서 직접 고친 이름(`invoices.meta.payer_label`, 20자) ② 회사 이름(사업자등록증 상호 → 회사명, `stripCorpMarks` 로 주식회사·(주)·㈜·Co., Ltd. 등 앞뒤 표기 뺌) ③ 사람 이름.
  송금은 경리 직원이 하는 일이 많다 — 담당자 개인 이름을 먼저 쓰지 않는다. 드로어·공개 페이지·메일은 서버 값을 그대로 쓴다.
- 고치는 문 `PATCH /api/invoices/:biz/:id/payer-label`(qbill 쓰기, 빈 값 = 자동) · 화면 `pages/QBill/PayerCodeEditor`(이름 부분을 누르면 입력칸).
- 받는 쪽(공개 페이지·메일)에는 «번호만 그대로면 이름은 바꿔 써도 된다» 를 같이 적는다.

## 청구서 메일 참조(CC)도 **한 함수**가 정한다 (2026-12-03 박제 — Fable 설계 `docs/INVOICE_CC_DESIGN.md`)

> Irene: *"청구서 발행하는 거 보낼 때 참조인들 있어야 하면 어떻게 해?"*

- 정본 `services/invoiceRecipient.mailTargetsOf(invoice)` → `{to, cc}` — 등록 고객이면 `clients.invoice_cc_emails`(그 고객의 **모든** 청구서 메일 · 자동 정기청구·구독청구 포함), 외부 수신이면 `invoices.cc_emails`(meta 아님 — meta 는 통째로 덮인다).
- 청구서 메일 5길(발송·재발송·독촉·정기청구 cron·구독청구 cron)이 모두 이 함수. 미리보기(본인)는 cc 없음. `sendInvoiceEmail`·`sendPaymentReminderEmail` 은 `cc` 가 배열이 아니면 throw(빠뜨린 새 길이 조용히 cc 없이 나가지 않게).
- 확인 창이 본 참조를 `cc_confirmed` 로 보낸다 — 서버 값과 다르면 409 `cc_changed`(`services/invoiceCc.confirmOr409`). 재발송·독촉도 확인 창이 있다.
- 저장 `PUT /api/invoices/:biz/:id/cc`(qbill 쓰기 + 등록 고객이면 Q sale 쓰기) · `…/clients/:clientId/cc`(Q sale). 차단 주소는 저장 때 400, 발송 때는 빼고 `cc_dropped` 기록. 상한 5. 로그 `email_logs.cc_emails`.
- cc 칸은 모델 toJSON 이 내린다 — 고객 역할 응답·공개 페이지·PDF·AI 에 없다. 직원 상세에만 `recipient.cc`.
- 화면: `components/QBill/InvoiceCcLine`(청구서 상세 «받는 쪽» · Q sale 증빙 정보 같은 부품) + `InvoiceCcModal`.

## 세금계산서 «결제 전 발행»(선발행) — 표시한 건만 목록에 (2026-12-07 박제 — Fable 설계 `docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md` §6)

> Irene: *"세금계산서를 먼저 발행해야 지급할 수 있는 경우가 많아 … 결제완료 전에도 세금계산서 발행 항목으로 리스트업 되어야"* → «권고대로(B)».

- 시점 판정 `services/receiptsDue.receiptTimingOf(inv, client)` **한 곳** — 발행자 확정(meta.receipt_timing by issuer) > 고객 희망(by client) > 고객 기본값(`clients.tax_invoice_before_payment`) > 결제 후. 세금계산서 대상만(현금영수증·외화 null).
- 증빙 탭·확인 필요·프로젝트 단계가 같은 술어(`buildReceiptRows`·`taxIssueUnitsOf` — pending 에 선발행 포함). 대상 상태 sent·partially_paid·overdue. 분할은 지급기한 14일 안 미결제·미발행 회차(기한 없으면 가장 앞 1개 — 발송 때 전 회차가 sent 가 되므로 상태로 고르지 않는다). 권장일 max(발송+3, 지급기한−7) · `due_kind:'pre_payment'`(연체 수에 안 셈).
- 법 문구(법정 기한·위반·가산세) 금지 — 발행 후 7일 넘게 미입금이면 «발행 후 N일 미입금»(증빙 탭만, 대시보드엔 없음).
- 확정 문 `PATCH /:biz/:id/receipt-timing`(대표 전용 · 발행됐거나 미결제 발송 상태가 아니면 바꿀 때 409) — `routes/invoice_receipt_settings.js`(invoices.js 앞 마운트). 공개 receipt-request 의 `timing` 은 희망뿐(발행자 확정·발행됨·열린 청구서 아님이면 무시 `timing_ignored`) · 공개 응답에 고객 기본값 칸 없음 · 고객 문구는 확정이면 «먼저 발행해 드립니다», 희망뿐이면 «요청을 전달했습니다».

## 청구서를 받는 사람 언어는 **한 함수**가 정한다 (2026-12-08)

- 정본 `services/invoiceLang.invoiceLangOf(invoice)` — ① 고객 계정 users.language ② 받는 주소로 가입한 계정 ③ 원화 아닌 청구서 = 영어 ④ 워크스페이스 기본 언어 ⑤ 한국어.
- 쓰는 곳: 청구서 PDF(`invoicePdf` → `invoicePdfHtml(..., { lang })`) · 청구서 메일(발송·재발송·미리보기·정기청구·구독청구) · 결제 안내(독촉) · 증빙 발행·정정 메일 · 고객 대화방 청구서 카드 대체 글 · 정기청구 제목/항목/메모(저장되는 글이라 만들 때 정한다).
- 미리보기(나에게)도 **고객이 받을 언어**로 — 받는 주소가 아니라 청구서로 판정한다.
- 한국어 메일은 종전과 바이트 단위로 같다(2026-12-08 실측 8/8). 영어판 문구 표 `emailService INVOICE_MAIL_TEXT` · 회귀 `node dev-backend/scripts/check-mail-lang.js`(청구 8종 포함 18종 × 2언어).

## 고객 채팅방 청구서 카드는 «그 고객만 있는 방» 에만 저절로 (2026-12-14)
- 판정 `services/invoiceDelivery.chatTargetWithReason` 한 곳 — 프로젝트 이름표 방 → 고객 단독 방, 그 방에 청구 고객 계정 외 고객이 있으면 `reason:'room_shared'`(메일은 나감). 발행 창·상세·find-conversation 이 같은 이유를 그린다.
- 공용 방에 올리기는 «다시 올리기» 에서 사람이 고르고 그 방 다른 고객 이름을 확인(`shared_confirmed` = 정렬된 client id) — 서버 값과 다르면 409 `room_shared`(이름 동봉). `routes/invoice_chat.js pickedRoomOf`. 자동 발행·정기청구는 고른 방을 넘기지 않는다.

## «연체인가» 는 **한 함수**가 정한다 — 분할은 회차 기한 (2026-12-19 박제)

> Irene: *"운영에 성주재단 청구가 2번 나눠졌는데 통합질이 연체로 나와. 선금은 냈다고 표시 했는데. 연체 아니고 … 결제된 걸로 나와야지."*

- 운영 실측(invoice 13): 선금(12-15 기한) 결제 완료 → «부분 결제» → 다음 날 cron 이 **청구서 전체 기한(12-02)** 만 보고 «연체» 로 바꿨다. 잔금은 «최종 검수» 회차라 기한이 없었다. 대표에게 «독촉 보낼지» 알림도 3번 갔다(고객 발송 0).
- 정본 `services/invoiceOverdue` — 단건 = 청구서 기한 · **분할 = 안 낸 회차 중 기한 지난 것이 있으면 연체**(청구서 전체 기한은 안 봄). 기한 없는 회차는 연체 아님 — 단 한 회차도 안 냈고 가장 앞 회차면 청구서 기한(옛 동작). UTC 날짜.
- 열린 상태 `openStatusOf` 한 식을 cron(연체로·**연체 풀기** 양방향, 풀 때 «독촉할까요» 스누즈 지움)·회차 결제/결제 취소·단건 결제 취소·날짜 고치기가 같이 쓴다. 다 냈는지(paid) 합계 식은 옛 것 그대로.
- 응답 `overdue_due_date`(연체를 만든 기한)·`next_due_date`(다음 낼 기한) — 목록 «N일 지남»·분할 기한 칸·고객 대시보드 «결제할 것»·결제 독촉 메일(분할이면 «결제할 금액» = 연체 회차 합, 기한 = 그 회차)이 이것을 쓴다. Cue 재무 요약은 저장된 status.
- 회차 행 status 에는 overdue 를 쓰지 않는다 — 결제 추적 화면이 회차 기한으로 «연체» 를 그린다.
- `due_date` 를 직접 비교해 연체를 새로 세지 않는다.
- 반대 방향도 있다: 청구서 전체 기한은 미래여도 회차 기한이 지났으면 연체(대표에게 «독촉할까요»). 운영에서 «연체» 가 풀리는 것은 배포 순간이 아니라 다음 연체 cron(매일 00:00 UTC) 때다.

## 홈택스 일괄발급 파일·회계용 엑셀 (2026-12-28 · `docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md` · D111)
- **PlanQ 는 발행하지 않는다** — 홈택스 양식(59칸, 6줄 머리글, 100건) 엑셀을 만들고, 대표가 홈택스에 올려 발급한 뒤 승인번호를 적는다. 화면·소개서에 «자동 발행» 이라고 쓰지 않는다.
- 무엇을 발행할지·공급가·세액은 **증빙 큐와 한 원천**(`receiptsDue` 의 행), 품목 나눔은 `services/taxBreakdown`(발행 내역 창과 같은 함수). 파일 쪽에 새 판정·새 계산식을 만들지 않는다.
- **두 번 발행을 막는 것은 셋이 같이**다(홈택스는 중복을 안 막는다): `tax_invoice_exports.open_key` UNIQUE · 총액↔회차 겹침 제외(`loadUnits` 의 `overlaps`, 청구서 행을 잠그고 다시 읽음) · 파일에 담긴 동안 발행 방식 변경 잠금(`hasOpenLine` → 409 `in_hometax_file`). 발행 방식을 바꾸는 문을 새로 만들면 `hasOpenLine` 을 부른다.
- **운영에서는 우리 회사(대표가 플랫폼 관리자)에만 열려 있다** — `hometaxBulk.isOpenFor`, 서버가 403 `hometax_not_open`. 홈택스 실제 올리기 확인 뒤 `OPEN_TO_ALL = true`.
- 풀기(«올리지 않았어요») 때만 NULL. 다시 받은 파일에는 «번호 대기» 줄만 들어간다 — 발행됨·달라짐·풀린 줄을 다시 넣지 않는다.
- 상태(번호 대기·발행됨·달라짐·풀림)는 저장하지 않고 파생(`hometaxBulk.listBatches`). 청구서와 외래 키로 묶지 않는다 — 청구서를 지워도 «올리지 마세요» 를 알려야 한다.
- 번호 저장은 기존 `mark-tax-invoice` 를 줄마다(`notify_customer:false` — 홈택스가 고객에게 직접 메일). 6문 전부 대표 전용.
- 엑셀은 `services/xlsxWriter`(archiver, 쓰기 전용). exceljs 는 딸려 오는 unzipper 가 높음 등급 취약이라 쓰지 않는다. DATEONLY 는 `dateOnlyOf` 를 거친다.
- 고치면 `node scripts/check-hometax-bulk.js`(검산 15사례 + 실호출, 개발 DB, 끝에 지움). 양식이 바뀌면 `services/hometax/form-normal.json` 을 공식 파일에서 다시 뽑는다.

## 비용·매입 가져오기·통장 입금 대조 (2026-12-28 · `docs/EXPENSE_BANK_MATCH_DESIGN.md` · D119~D121)
- **비용을 세는 식은 `services/expenseLedger` 한 곳** — 개요·수익성·재무 탭이 같은 함수를 쓴다. 통계 쪽에 새 합계 식을 만들지 않는다. 금액은 부가세 포함, `counted=false` 는 세지 않는다.
- 비용·고정비·가져오기·통장 대조 문은 전부 대표 전용(`utils/moneyOwner.moneyOwnerOnly`). 카테고리별 지출(통계 `/stats/finance`)은 대표가 아니면 `hideExpenseDetail` 로 비운다(화면·PDF 둘 다, 메일 보고서는 항상).
- **통장 내역은 어디에도 저장·기록하지 않는다** — 표는 multipart 로만 받는다(JSON 본문이면 공용 글자 검사가 앞부분을 로그에 남긴다). 붙여 넣는 칸에 초안 저장을 붙이지 않는다.
- 입금 확정은 손으로 [결제 완료]와 같은 길(`services/invoicePayments`)만. 같은 입금 줄은 `invoice_payments.bank_ref` 로 두 번 반영을 막는다. 전액일 때만 — 부분 입금은 «금액 다름».
- «확실» 만 미리 고른다. 후보·묶음은 사람이 고른다.
- 홈택스에서 가져온 줄의 금액·날짜·거래처는 못 고친다. 은행·홈택스 칸 이름은 실물로 확인하지 못했다 — 칸 맞추기 화면을 빼지 않는다.
- 고치면 `node scripts/check-expense-bank.js`(검산 + 실호출) · `node scripts/e2e/run.js --suite expensebank`(3폭).

## 고객이 보는 «받은 청구서» 는 따로 짠 모양이다 (2026-12-28 박제 — `docs/CLIENT_SCREEN_FIT_DESIGN.md` · D130)

- 탭은 `CLIENT_TABS`(청구서 · 세금계산서·영수증) 둘. 직원용 탭·열·표시(결제 추적·고객 열·열람 여부·발행기한)를 새로 만들면 고객 분기를 같이 본다.
- 말은 `*Client` 키(statusClient·summaryClient·progressClient·partiesClient) — 보낸 쪽 말(발송·수금·미수금)을 고객에게 쓰지 않는다.
- 고객에게 나가는 목록·상세 응답은 `services/invoiceClientView.invoiceForViewer` 를 거친다. `meta` 는 남길 것만 남긴다 — 고객 화면이 새 meta 값을 읽어야 하면 `META_KEEP` 에 더한다.

## 결제일·증빙 날짜는 **한국 날짜** 다 (2026-12-29)

- 서버가 주는 시각(`paid_at`·증빙 `issued_at`·`due_at`)을 화면에서 `split('T')[0]` 로 자르지 않는다 — 한국 00~09시 입금이 하루 이르게 나온다. 화면은 `utils/receiptDay`(`kstDay`·`kstToday`·`kstDaysUntil`), 서버는 `dateStrInTz(…, 'Asia/Seoul')`(홈택스 파일·회계용 엑셀과 같은 기준).
- 발행기한(`receiptsDue.taxInvoiceDueDate`)도 한국 날짜로 달을 가르고 그날 23:59:59 한국 시각에 끝난다. 11월 1일 새벽 입금이 10월 결제가 되면 기한이 한 달 어긋난다.
- 날짜만 있는 칸(`due_date`·`written_at`)은 그대로 쓴다. **청구서 발행일(`invoices.issued_at`)은 예외** — 목록·PDF·통계가 모두 UTC 날짜로 읽는 계약이다(`docs/INVOICE_DATE_EDIT_DESIGN.md` 판단 1). 한 화면만 바꾸지 않는다.
  저장은 **워크스페이스 날짜의 UTC 정오** 다(2026-12-31) — 만드는 곳은 `services/invoiceIssuedAt` 하나. `issued_at: new Date()` 를 쓰지 않는다(한국 새벽 발송분이 하루 이르게 나온다). 실제 보낸 시각은 `sent_at`, 시간순 나열은 `invoiceEventAt`. 이미 있는 값은 고쳐 쓰지 않는다. 검산 `node dev-backend/scripts/checks/issued-day.js`.
- 통계의 «오늘» 은 `services/statsPeriod.statsToday`(워크스페이스 날짜와 UTC 날짜 중 늦은 것). 기간 경계 자체는 아직 UTC 하루다.
- 검산 `node dev-backend/scripts/checks/receipt-day-kst.js`.

## 한국 증빙은 «회사 나라 + 고객 나라» 로 가른다 (2026-12-30 박제 — `docs/TAX_COUNTRY_DESIGN.md` · D149)

- 회사 = `businesses.tax_country`(사업자등록을 한 나라 · NULL = 한국 기준). 구독 결제 나라(`billing_country`)·통화로 대신 판정하지 않는다. 고객 = `clients.country`(KR 이 아니면 해외).
- 판정은 `services/receiptCountry` 한 곳(`receiptKindOf` 가 먼저 부른다): 막히면 **이미 발행한 것만** 남고, 안 막히면 옛 식 그대로.
- `receiptKindOf`·`taxIssueUnitsOf`·`receiptTimingOf`·`receiptIssueModeOf` 를 부르는 새 경로는 먼저 **`attachSellerCountry(청구서)`**. 빠뜨리면 로그에 `[receipt] seller country not attached` 가 뜬다. `toJSON` 사본에는 따라가지 않는다. 회차는 `tax_invoice_no`·`cash_receipt_no` 둘 다 싣는다.
- 증빙 의향(`receipt_type`)을 저장하는 새 문은 `storableReceiptType` 을 거친다(화면 값을 믿지 않는다).
- 나라를 바꾸면 지난 청구서 판정까지 바뀐다 — `receiptCountryChange.changeBlock`(홈택스 파일에 담긴 건 409 · 빠지고 오르는 건수 확인) 없이 저장하지 않는다.
- 고치면 `node scripts/check-receipt-country.js` · `node scripts/check-hometax-bulk.js`.

## 자동 결제 메일 — 공휴일 쉬기·자동 독촉·글 고치기 (2027-01-02 · `docs/PAYMENT_AUTO_MAIL_DESIGN.md` · D171)
- **쉬는 날 판정은 `services/payHoliday` 한 곳** — 공휴일만(주말 아님). 고객·워크스페이스에 저절로 나가는 새 결제 메일을 만들면 `deferIfHoliday`(줄로 미룸) 또는 `restsUnlessUrgent`(내일 cron 이 다시 봄) 중 하나를 거친다. 하루 안에 끝나는 안내와 사람이 누른 발송은 미루지 않는다. 회차·멱등키·마감일은 원래 날짜로 만든다.
- **독촉을 보내는 문은 `services/invoiceReminderSend.deliverReminder` 하나**(수동·자동 공통 — 금액은 `overdueAmount`, 글은 `autoMailCopy`, 기록은 청구서 meta + `dunning_sends`). `invoices.meta` 는 행을 잠그는 `changeMeta` 로만 고친다(통째로 덮으면 동시에 쓴 기록이 사라진다).
- **멈춤 조건은 `autoDunningRules.blockOf` 한 곳**(결제·부분 입금·입금 알림·통장 대조 후보·카드 결제 중·고객 답장·주소 없음). 조건을 줄이거나 바꾸는 것은 Fable. 확인하지 못하면 보내지 않는다.
- 자동이 맡은 청구서는 연체 cron 이 «독촉할까요» 를 묻지 않는다(`willHandle`) — 멈췄거나 실패하면 다시 묻는다.
- **결제 완료를 취소하는 문은 `autoDunning.stopAfterUnpaid` 를 같은 트랜잭션에서 부른다** — 그 청구서만 «끄기». 빠지면 이미 낸 고객에게 독촉이 저절로 되살아난다(Fable 1차 FAIL).
- 켜는 문 셋(워크스페이스·고객·청구서)은 모두 `confirmed` 없으면 409 `confirm_required`. 끄기는 묻지 않는다.
- **고친 글은 제목·큰 줄·본문·맺음말뿐** — 금액·기한·번호·버튼은 메일 틀이 그려 지울 수 없다. 고객에게 나가는 자동 메일을 새로 만들면 `autoMailList` 목록에 한 줄 더한다.
- 독촉 글에 «연체»·«N일 경과»·빨간색을 쓰지 않는다(Irene 01-01).
- 설정 칸은 대표·관리자 — 관리자에게는 청구 설정 화면에 «자동 메일» 칸만 보인다(계좌·카드·세금은 대표 고정). 멤버는 전날 알림이 여는 `/bills?tab=invoices&reminders=1` 에서 뺀다.
- 검사 `node dev-backend/scripts/checks/auto-dunning.js`(`--mutate=block` 은 빨강이어야 함) · `checks/planq-holiday-notice.js` · `check-mail-lang.js` · `--suite automail`(3폭).
