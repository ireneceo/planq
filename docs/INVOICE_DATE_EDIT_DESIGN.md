# 보낸 청구서 날짜 고치기 — 설계 (2026-12-01 · 방 08dbdd3b)

Irene 원문: «정기발행 청구서는 날짜 어떻게 바꿔? 잘못햇을 때?» → 선택지 가) «권고대로»
(보낸 청구서도 상세에서 회차 기한·결제 기한·발행일을 바로 고치게 · 메일 다시 안 감 · 결제·세금계산서 발행된 회차는 잠금).

## 지금 (사실)
- 편집(PUT /:businessId/:id)은 draft·canceled 만. 보낸 청구서는 취소 → 편집·재발행(→draft) → 다시 발송(메일 재발송) 뿐.
- 편집 창 «발행일» 칸(NewInvoiceModal issuedAt)은 **저장 안 됨** — payload 에 없음·PUT/POST 도 안 받음. issued_at 은
  send 순간 `new Date()` (routes/invoices.js send · PATCH status), Invoice beforeSave 훅이 비면 sent_at→created_at 로 채움.
- 상세 드로어에 발행일·결제기한 표시가 아예 없다(분할 회차 줄의 «기한 …» 만).
- 날짜를 읽는 곳:
  - `issued_at`: stats.js 발행액 집계 기준축(월 이동) · tax-data `supply_date`(세금계산서 작성일자 근거) · pdfTemplates 발행일 ·
    clientTimeline · projects 거래 탭 · export.
  - `invoice.due_date`: overdue_handler cron(`due_date < today` & 미결제 → status=overdue + 발행자에게 «독촉할까요» 알림 — 외부 발송 아님) ·
    독촉 메일 본문 · 공개 페이지(단일만 표시) · cue/insights/mailBrief.
  - `invoice_installments.due_date`: 공개 페이지 회차 기한 · 드로어. 회차 status 'overdue' 는 쓰는 곳 없음(확인).
- 채팅 청구서 카드 meta 에 날짜 없음(invoiceDelivery card_type invoice).

## 설계
### API — `PATCH /:businessId/:id/dates` (authenticateToken · checkBusinessAccess · requireMenu('qbill','write') · assertInvoiceMutationOwner)
body(모두 선택, 보낸 키만 바꿈): `{ issued_at?: 'YYYY-MM-DD', due_date?: 'YYYY-MM-DD'|null, installments?: [{ id, due_date: 'YYYY-MM-DD'|null }] }`
- 대상 상태: sent · partially_paid · overdue · paid. draft 는 편집 창으로(400 `use_edit`) · canceled 400 `invoice_closed`.
- 트랜잭션 + 청구서 행 잠금(FOR UPDATE).
- **발행일 issued_at**
  - 잠금: 세금계산서/현금영수증이 하나라도 발행됨(invoice.tax_invoice_status='issued' · cash_receipt_status='issued' ·
    회차 tax_invoice_no · cash_receipt_no 하나라도) → 409 `issued_at_locked: receipt_issued` (이미 나간 증빙의 작성일자와 어긋난다).
  - 미래 날짜 금지(오늘까지 · 워크스페이스 시간대 기준 날짜) → 400 `issued_at_future`. 최소값 없음(과거 발행분 바로잡기가 목적).
  - 저장값: 그 날짜 09:00 워크스페이스 시간대(=UTC 00:00 KST) — DATE 열이라 날짜 경계로 다른 달에 떨어지지 않게 «그 날 낮» 으로.
    → Fable 판단 요청: 날짜→시각 변환을 어느 기준으로 할지.
- **결제 기한 invoice.due_date** (단일·분할 모두 컬럼 존재)
  - status='paid' 면 잠금(의미 없음) 409 `due_locked: paid`.
  - 과거 날짜 허용(이미 지난 기한으로 바로잡기 가능).
- **회차 기한 installments[].due_date**
  - 그 청구서의 회차만(id·invoice_id 일치 아니면 400). 회차 status paid·canceled 면 409 `installment_locked`.
- **연체 상태 다시 맞추기** (same tx): invoice.status==='overdue' 이고 새 due_date 가 없거나 ≥ 오늘이면 →
  회차/부분 결제가 있으면 'partially_paid' 아니면 'sent'. 반대로 sent 인데 과거로 옮긴 경우는 cron 이 다음 날 처리(지금 바꾸지 않음 — 알림 트리거를 이 라우트에 두지 않는다).
  상태가 바뀌면 recordInvoiceStatusChange.
- 감사: `invoice.dates.change` old/new(바뀐 키만). 실시간: broadcastInvoice + inbox:refresh(기존 PATCH 와 같은 모양).
- **외부 발송 없음** — 메일·채팅·푸시 0. 공개 페이지·PDF 는 다음 열람 때 새 값.

### draft 의 «발행일» 칸 (지금 저장 안 되는 것)
- 선택 1(권고): 편집 창에서 칸을 뺀다 — draft 는 아직 발행 전이라 «발행일 = 보낸 날» 이 맞고, 바로잡기는 보낸 뒤 이 «날짜 고치기» 로.
- 선택 2: PUT 이 받아 저장하고 send 가 이미 있으면 유지. (canceled→편집→재발송 때 옛 발행일이 남는 문제 생김)
→ Fable 판단 요청.

### 화면 — 청구서 상세 드로어(발행자만)
- 머리(제목 아래, RecurringBillingNote 옆 줄)에 한 줄: «발행 2026-11-03 · 결제 기한 2026-11-30» + [날짜 고치기] 링크 버튼
  (발행자·status ∈ 대상일 때만. 고객 보기에는 줄만, 버튼 없음).
- [날짜 고치기] → 공용 Modal 하나: 발행일(SingleDateField) · 결제 기한 · (분할이면) 회차별 기한 줄(«1 선금(미팅 후) [날짜]»).
  잠긴 칸은 비활성 + 이유 한 줄(«세금계산서가 발행돼 발행일은 바꿀 수 없어요» · «결제 완료된 회차»).
  아래 안내 한 줄: «고객에게 메일이 다시 가지 않아요. 결제 페이지·PDF 에는 바로 반영돼요.» 저장 → PATCH → 드로어 새로고침.
- 분할 회차 ⋯ 메뉴에는 넣지 않는다(한 곳에서만 고친다).
- i18n ko/en (qbill.detail.dates.*).

### 정기(프로젝트 월정액·구독) 청구서
- 같은 화면·같은 규칙. 이 청구서만 바뀐다(RecurringBillingNote showEditScope 문구가 이미 안내). 다음 회차 청구일은 기존 설정 화면.

## 검증 계획
- 실HTTP: sent 단일 — issued_at/due_date 바꿈 → 재조회 일치 · audit 1행 · 메일 발송 0(invoice.meta.email_delivery 불변·Notification 0)
- overdue → 기한 미래로 → sent 로 · 부분결제 있으면 partially_paid
- 분할 — 회차 기한 바꿈 · paid 회차 409 · 남의 회차 id 400 · 다른 워크스페이스 404
- 세금계산서 발행된 청구서 issued_at 409 · 미래 발행일 400 · draft 400 · canceled 400 · member(비소유) 403
- stats 발행액이 바뀐 달로 이동(전·후 숫자)
- 화면: 폰·태블릿·데스크탑 드로어 줄·모달 · build · guard

## Fable 설계 판정 (2026-12-01) — FIX 9건 반영 → 구현 시작
1. 발행일 저장값 = `YYYY-MM-DDT12:00:00Z`(UTC 정오) 고정. 읽는 곳(목록·PDF·통계·편집 창)이 모두 UTC 날짜로 자른다. 미래 금지는 «워크스페이스 시간대 오늘» 문자열 비교. 화면은 `split('T')[0]` 로 읽는다.
2. draft 편집 창 «발행일» 칸을 뺀다(선택 1). 결제 기한 기본값 기준은 오늘. 취소→편집→재발송은 send 가 새 발행일을 찍는다(재발행 = 새 발행일).
3. 발행일 잠금 술어 = 증빙 발행 술어 한 벌: `tax_invoice_status==='issued' || tax_invoice_external_id` · `cash_receipt_status==='issued' || cash_receipt_no` · 회차 `tax_invoice_no || cash_receipt_no`.
4. 회차 기한 잠금 = paid · canceled · 증빙 발행 회차(`tax_invoice_no || cash_receipt_no`).
5. 연체 판정 «지났나» 는 overdue_handler `isPastDue(due_date, now)` 한 술어(UTC 날짜, cron 과 같음). 되돌릴 상태 = paid_amount>0 또는 paid 회차 → partially_paid, 아니면 sent (트랜잭션 잠금 뒤 다시 읽은 값).
6. 기한을 바꾸면 meta.last_overdue_notify_at · overdue_notify_count 를 지운다(overdue_notify_off · last_reminder_at 은 둔다).
7. 상태가 바뀌면 updateInvoiceChatCards 로 기존 카드 상태만 맞춘다(새 메시지 아님).
8. 검증: 실제 달력 날짜 · issued_at null/빈값 400 · due_date '' → null · 회차 id 중복 400 · 바뀐 것 없으면 200(감사·방송 없음) · 회차 행도 같은 트랜잭션에서 잠금 · 발행일은 첫 결제일보다 뒤로 못 감(400 issued_after_payment).
9. 버튼·칸은 대표(owner)·platform_admin 만. AI 에이전트 쓰기 표면(services/agent/registry.js)에는 넣지 않는다.
- 범위 밖(보고만): send 의 `new Date()` 를 UTC 날짜로 자르므로 KST 00~09시 발송분은 발행일이 하루 전으로 보인다 — 통계 정의 변경이라 별건.

## 발송 때 발행일 (2026-12-31 · 방 908ec419 · Fable 설계 READY-WITH-FIXES) — 위 «범위 밖» 을 고침
- 발송·상태 변경·정기청구 자동 발송·모델 훅 모두 `services/invoiceIssuedAt` 으로 «워크스페이스 날짜 12:00Z» 를 저장한다. 읽는 곳은 그대로.
- 첫 결제일 비교(`issued_after_payment`)도 같은 날짜 기준. 타임라인은 실제 보낸 시각(`invoiceEventAt`), 목록은 같은 날이면 id 순.
- 통계 «오늘» 을 워크스페이스 날짜로(`services/statsPeriod`) — 안 그러면 한국 09시까지 방금 보낸 청구서가 발행액에서 빠진다. UTC 보다 느린 시간대는 UTC 날짜를 그대로 쓴다(저녁 수금이 빠지지 않게 — 구현하며 더함).
- **옛 새벽 발송분은 안 고친다.** 운영 2건(id 2·3)은 완납·세금계산서 발행 완료라 «날짜 고치기» 도 잠그는 건이고, 달이 바뀌지 않아 월별 발행액은 같다. 두 건은 목록·PDF 와 회계용 엑셀이 하루 다른 채 남는다.
- 범위 밖: 수금 등 통계 전체의 하루 경계를 한국 자정으로 바꾸는 일.
