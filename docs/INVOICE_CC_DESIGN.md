# 청구서 메일 참조(CC) — 설계 (2026-12-03)

> Irene 2026-12-02: *"청구서 발행하는 거 보낼 때 참조인들 있어야 하면 어떻게 해?"* → 권고(«만든다 · 구현 전 Fable 설계 1회») «권고대로».
> 상태: 초안 → Fable 설계 판정 대기

## 1. 지금 (사실)
- 받는 주소는 한 곳 — `services/invoiceRecipient.recipientEmailOf`: 세금계산서 메일 > 청구 담당 메일 > 초대 메일 > 청구서 `recipient_email`(외부 수신이면 그것만).
- 청구서 메일이 나가는 길 5개, 모두 `to` 하나:
  1. 발송 `POST /invoices/:biz/:id/send` → `invoiceDelivery.queueDelivery` → `deliverEmail` → `emailService.sendInvoiceEmail` (대표 전용)
  2. 재발송 `POST …/resend` → 같은 `queueDelivery` (qbill 쓰기)
  3. 독촉 `POST …/send-reminder` → `sendPaymentReminderEmail` 직접 (qbill 쓰기, 등록 고객만)
  4. 정기청구 cron `services/recurring_invoice.js` (자동 발행·발송, 받는 주소를 손으로 다시 계산 — invoiceRecipient 안 씀)
  5. 구독 청구 cron `services/clientSubscriptionBilling.js` (`billRecipientOf(client)`)
  (+ 미리보기 `preview` = 본인에게만 — 참조 대상 아님)
- 공용 발송 `emailService.deliverEmail`: cc 인자 없음. 가짜·예약 주소 차단 `emailBlockReason(to)`(배열·콤마 지원). 로그 `email_logs.to_email` 한 칸(STRING 255). dev 는 `EMAIL_SENDING_ENABLED=false` → 실제로 안 나가고 로그 `skipped`.
- 고객 «추가 담당자» `client_contacts`(이름·직함·부서·email…) 이미 있음. Q sale 화면에서 관리(`/api/sale/:biz/clients/:id/contacts`, qsale 메뉴 권한). 담당자 → «청구 담당으로» 버튼(`make-billing`)이 `clients.billing_contact_*` 를 덮는다(하나만).
- 발송 확인 창 `pages/QBill/InvoiceIssuerActions.tsx` `askSend` — `ConfirmDialog` 에 보낼 주소를 문구로 적는다(외부 발송 규칙). 재발송·독촉은 `InvoiceDetailDrawer.handleResend`/`handleSendReminder` — **확인 창 없이 바로 보낸다**(지금). 참조가 붙으면 받는 사람이 늘어나므로 이 둘에도 «받는 사람·참조» 확인 창을 붙일지가 묻는 것 6.

## 2. 제안 (작업 모델 초안)

### 2-1. 저장 — 참조는 **고객에** 둔다
- 새 칸 `clients.invoice_cc_emails` JSON(문자열 배열, 최대 5개, 소문자·trim·중복 제거·`emailBlockReason` 통과·받는 주소와 같으면 뺌).
  - 대안 A: `client_contacts.invoice_cc` 불리언(담당자 행에 «청구서 참조» 표시). 장점: 이름이 붙음. 단점: 담당자로 등록 안 된 주소(회계사무소 공용 주소 등)는 못 넣음 → 결국 자유 입력이 또 필요.
  - 초안 선택: **주소 배열**(자유 입력 + 담당자 고르기는 화면의 «채우기» 도우미일 뿐). 정본 하나.
- 외부 수신(client 없음) 청구서: `invoices.meta.cc_emails`(그 청구서에만).
- 정본 읽기 함수 `invoiceRecipient.ccEmailsOf(invoice, client)` 한 곳 — 등록 고객이면 `client.invoice_cc_emails`, 아니면 `invoice.meta.cc_emails`. 받는 주소(to)와 겹치면 뺀다.

### 2-2. 어디에 붙나 — 청구서 메일 5길 모두 같은 함수
- 발송·재발송·독촉·정기청구·구독청구 모두 `ccEmailsOf` 로 cc 를 싣는다. (자동 정기청구도 — 회계 담당이 매달 받아야 하는 것이 대표 사례)
- 미리보기(본인)는 cc 없음.
- 고객 알림 메일(서명·문서 공유 등)은 이번 범위 밖.

### 2-3. 공용 발송에 cc
- `deliverEmail({ …, cc })` — `cc` 배열을 `emailBlockReason` 으로 **주소마다** 걸러 막힌 것만 뺀다(하나가 막혔다고 to 까지 안 보내지 않음). nodemailer `cc` 로.
- 로그: `email_logs` 에 `cc_emails` TEXT 칸 추가(외부 발송 로그 규칙 6 — 누가 받았는지 남김). to_email 은 그대로.
- `sendInvoiceEmail` · `sendPaymentReminderEmail` 에 `cc` 인자 통과.
- 발송 결과 `meta.email_delivery` 에 `cc: [...]` 추가 · billEvents `delivered` detail 에 `email_cc`. 감사 로그에 cc.

### 2-4. 화면
- **발송 확인 창**(초안 발송) — 문구에 «참조: a@x, b@y» 줄을 같이 적는다(어디로 가는지 확인 = 외부 발송 규칙). 창 안에 «참조 바꾸기» 링크 → 참조 편집 창.
- **참조 편집 창**(새 작은 모달, StandardModal): 칩 입력 = `pages/QMail/RecipientInput`(Q mail 받는 사람 칸 그대로 — `suggestions` 에 그 고객의 추가 담당자·청구 담당 이메일을 넣는다) + «추가 담당자에서 고르기» 목록(이메일 있는 담당자만, 체크). 저장 = 고객의 `invoice_cc_emails` 갱신(등록 고객) / 청구서 meta(외부 수신).
  - 저장 문 `PUT /api/invoices/:biz/:id/cc` — qbill 쓰기. 등록 고객이면 고객 칸을 바꾼다(→ `client:updated` 신호 + 감사 로그). 이유: 청구서 화면에서 바꾸는 것이 자연스러움, Q sale 에 가지 않아도 됨.
- **청구서 상세 «받는 쪽»** 칸에 «참조 N명» 줄(누르면 편집 창). 재발송·독촉 확인 문구에도 참조 줄.
- **Q sale 고객 상세** «청구 담당» 옆에 «청구서 참조» 줄(같은 칸을 보여 주고 고친다) — 동기화: 같은 고객 칸 한 곳.
- ko/en i18n.

### 2-5. 검증
- dev 는 실제 발송 정지라 **nodemailer 를 붙잡는 시험**: 시험 스크립트에서 `EMAIL_SENDING_ENABLED` 를 켜고 transport 를 jsonTransport 로 바꿔 실제 `sendMail` 인자의 cc 를 잰다(5길 각각). 대조군: 참조 비우면 cc 없음 · 막힌 주소는 cc 에서 빠지고 to 는 나감 · to 와 같은 주소는 cc 에서 빠짐.
- 실호출: 저장 → 재조회 일치 · member 가 발송 403(기존) · 다른 워크스페이스 404 · 형식 불량 400.
- 화면: 3폭에서 확인 창 참조 줄·편집 창.

## 3. Fable 에 묻는 것
1. 저장 위치 — 고객 칸 주소 배열(초안) vs 담당자 행 표시 vs 청구서마다. 청구서 화면에서 바꾸면 고객 칸이 바뀌는 것(다음 청구서·정기청구까지 따라감)이 맞는가, 아니면 «이번만 / 이 고객에 저장» 을 골라야 하는가.
2. 자동 정기청구·구독청구에도 cc 를 싣는가(사람 확인 없이 외부로 나감 — 단, 주소는 사람이 미리 넣은 것).
3. 저장 문 권한 — qbill 쓰기 vs 대표 전용(발송은 대표 전용, 재발송·독촉은 qbill 쓰기). 고객 칸을 바꾸는데 qsale 권한도 봐야 하는가.
4. cc 중 일부가 막혔을 때 — 빼고 보냄(초안) vs 전체 중지.
5. 개수 상한 5 · 로그 칸 방식.
6. 재발송·독촉에 확인 창(받는 사람 + 참조 주소)을 새로 붙이는가 — 지금은 누르면 바로 나간다.

## 4. Fable 설계 판정 (2026-12-03) — DESIGN-FIX → 아래 명세로 구현
1 고객 칸 배열, 청구서 화면에서 고치면 고객 값이 바뀜(«이번만» 없음, 편집 창에 «자동 정기청구 포함 이 고객의 모든 청구서» 문구) · 2 자동 발송에도 싣는다 · 3 등록 고객 = qbill 쓰기 + Q sale 고객 쓰기, 외부 수신 = qbill 쓰기 · 4 저장 때 차단 주소 400, 발송 때 막힌 것만 빼고 `cc_dropped` 기록 · 5 상한 5, `email_logs.cc_emails` TEXT · 6 재발송·독촉에도 확인 창.
결함 반영: ① 외부 수신 cc 는 meta 가 아니라 `invoices.cc_emails` JSON(meta 통째 덮어쓰기에 지워짐) ② 미리보기(self)는 cc = [] 코드로 못박음 ③ 확인 창 TOCTOU — send/resend/reminder 가 `cc_confirmed` 받고 다르면 409 `cc_changed` ④ 청구서 메일 로그에 business_id·related_entity_id 채움 ⑤ `cc` 를 sendInvoiceEmail·sendPaymentReminderEmail 필수 인자(undefined 면 throw) ⑥ cron 2곳 to·cc 를 한 함수(`mailTargetsOf`)로 ⑦ workspacePurge 에 새 칸 · 고객 역할 응답·공개 페이지·PDF·AI 에 cc 없음 ⑧ dev skipped 로그에도 cc. 범위 밖: 증빙 발행 통지(receiptNotify) cc 없음.
