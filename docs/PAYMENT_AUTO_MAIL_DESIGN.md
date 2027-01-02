# 결제 자동 메일 — 공휴일 쉬기 · 자동 독촉 · 다정한 문구 · «자동 메일» 관리 화면

> Irene 2027-01-01 (방 818337b3). 상태: Fable 설계 검토 REVISE(차단 7) → **7절대로 고쳐 확정**. 앞 절과 7절이 다르면 7절이 맞다.
> 정정(17:48): 기준은 «공휴일» 만. 주말은 평소처럼 보낸다. «주말에도 쉬기» 설정은 만들지 않는다.

## 0. 지금 (코드·개발 DB 실측)
- 매일 묶음 cron 은 서버 UTC 0시(= 한국 9시). 시간대별 실행은 없다.
- `recurring_invoice.billOneProject` — 청구일 == 오늘일 때만 고른다(하루 놓치면 그 달은 건너뜀). 멱등키 `proj:<id>:<YYYY-MM>` + `last_auto_invoice_at` 같은 달 검사. 마감 = 오늘 + due_days.
- `clientSubscriptionBilling` — next_billing_at <= 오늘(따라잡기 됨). 멱등키 `sub:<id>:<기간>`. 마감 = 오늘 + due_days.
- `overdue_handler` — 담당자에게 «독촉 보낼까요?» 만 묻는다(2026-07-11). 고객 발송은 `send-reminder`(사람, 6시간 쿨다운) 하나.
- 휴일: `workspace_holidays` + `businesses.holiday_country`. 개발 DB 522곳 모두 holiday_country NULL. `getWorkCalendar.holidaySet` 은 근무 요일 휴일만.
- `bankMatch.preview` 는 아무것도 저장하지 않는다(통장 내역 비저장 결정). «대조 대기» 를 알 수 있는 기록이 없다.
- «입금했어요» = 공개 청구서 버튼 → `invoices.notify_paid_at` / `invoice_installments.notify_paid_at`.
- 카드: `stripe_session_id`(청구서·회차). 외부 결제 링크(cardPayLink)는 결과가 안 온다.
- 결제 완료 시 고객에게 가는 메일은 없다(대표에게만). 증빙 발행 안내(receipt_issued)·정정(receipt_correction)은 있다.
- 메일은 모두 `Auto-Submitted` 머리글, 회신 주소는 `workspaceSender`(없을 수 있음). 개발서버는 발송 꺼짐(skipped).

## 1. 공휴일 판정 — `services/payHoliday.js`
- `isPayHoliday(biz, ymd)` / `nextSendAt(biz, ymd)` = 그날부터 첫 «공휴일 아닌 날» 09:00(워크스페이스 시간대). 주말은 안 본다.
- 나라: `holiday_country` → 없으면 `tax_country` → 없으면 시간대 Asia/Seoul 이면 KR → 그 밖은 국가 공휴일 없음.
- holiday_country 가 있으면 workspace_holidays(is_off 존중)를, 없으면 config/holidays/<CC>.json 을 직접 읽고 직접 넣은(custom) 휴일을 더한다. 근무 달력에는 영향 없음.
- 설정 «휴일엔 결제 알림 쉬기» 기본 켬.

## 2. 미루기 — 표 `auto_mail_deferrals`
(business_id, kind, ref_id, original_date, send_at, status pending/done/canceled, UNIQUE(kind, ref_id, original_date))
- kind `project_invoice`·`client_subscription`·`trial_expired`.
- 매일 cron 이 자동(auto) 정기청구를 만들려 할 때 공휴일이면 만들지 않고 한 줄 적는다. 10분 tick 이 send_at 지난 줄을 집어 **원래 날짜 기준**으로 발행한다(회차 월·제목·멱등키·마감 = 원래 날짜, 발행일 = 실제). 초안(draft_review)은 고객에게 안 나가므로 미루지 않는다.
- 마감 = 원래 날짜 + due_days. 단 발행일보다 앞서면 발행일(받자마자 지난 청구서 방지).
- 발행 직전에 프로젝트/구독 상태·모드를 다시 본다. 같은 달 검사는 원래 날짜로.
- 화면: 청구일 자리에 «다음 발송: 1월 2일 오전 9시».
- PlanQ 자체: 체험 7일 전 사전 청구·갱신 upcoming·면제 종료 예정·메신저 d7 = 창 안에서 매일 다시 보므로 공휴일이면 그날만 건너뛴다. 단 다음 발송일이 끝나는 시각 하루 안쪽이면 바로. 체험 종료(expired)는 강등은 그대로, 메일만 미룸 줄로.
- 바로 나가는 것: 갱신 last_day(D-1)·overdue(유예 7일 시작)·메신저 d1/pay_overdue·환불·결제 완료.

## 3. 자동 독촉
표
- `auto_mail_settings`(business_id PK, holiday_pause=1, dunning_enabled=0, dunning_enabled_at, dunning_steps JSON [1,7,14], dunning_max=3, updated_by)
- `auto_dunning_overrides`(business_id, scope client|invoice, ref_id, mode on|off, enabled_at, updated_by, UNIQUE(scope, ref_id)) — clients/invoices 에 칸을 더하지 않아 고객 응답에 샐 길이 없다.
- `dunning_sends`(business_id, invoice_id, unit 'inv'|'inst:<id>', due_date, step, send_at, notice_at, status planned|sending|sent|held|skipped|excluded|failed|unknown, reason, actor, sent_at, UNIQUE(invoice_id, unit, due_date, step))
- `dunning_holds`(business_id, invoice_id, reason 'bank_match', until)

규칙
- 켬 판정: 청구서 > 고객 > 워크스페이스.
- 날짜: step i = 마감 + off_i. 마지막 독촉(수동 포함) M 이 있으면 max(마감+off_i, M + gap_i), gap_i = off_i − off_{i−1}(i=1 이면 off_2 − off_1, 하나뿐이면 7). 그 뒤 공휴일 미루기 → 09:00.
- 켠 시각보다 앞선 단계는 보내지 않는다(옛 연체에 한꺼번에 나가지 않게). 문구 단계는 그 기한에 실제로 나간 독촉 수 + 1(최대 3).
- 전날 알림: 청구 담당(resolveBillingRecipients)에게 워크스페이스당 한 번 «내일 독촉 N건 나갑니다» → 목록에서 [이번만 빼기]·[이 청구서는 끄기]. 알림이 나간 지 12시간이 안 됐으면 다음 발송일로.
- 보내기 직전: planned→sending 조건부 UPDATE 로 선점 → 새로 읽어 확인. 하나라도 걸리면 안 보낸다:
  지운 워크스페이스 · 켬 아님 · 상태가 sent/partially_paid/overdue 아님 · 기한이 바뀜 · 회차 paid/canceled · 단일 청구서에 입금 기록 · notify_paid_at(청구서·회차) · bank_match 보류 · Stripe 세션 open/complete 이거나 조회 실패 · 받는 주소 없음 · 마지막 독촉 뒤 고객 메일/대화에 입금 관련 말.
  끝난 이유(결제·입금 통보·취소)는 skipped, 잠깐인 이유(대조·카드 진행·답장)는 held 로 두고 다음 날 다시 본다.
- bankMatch.preview 가 제안을 낸 청구서마다 dunning_holds 7일(금액·입금자 저장 안 함). 반영되면 결제로 끝난다.
- 한 번 넘게 안 보냄: 15분 넘은 sending 은 unknown 으로 두고 다시 보내지 않는다. 메일 실패는 failed + 담당자 알림, 자동 재시도 없음.
- 기록: meta.last_reminder_at·reminder_count·last_reminder_by='auto' + bill_events + 감사.
- overdue_handler: 앞으로 나갈 자동 독촉이 있는 청구서에는 «보낼까요?» 를 묻지 않는다. 다 쓰고도 미결제면 종전대로 묻는다.
- 켤 때 ConfirmDialog 1회: 무엇이·누구에게·언제·글 전문·지금 대상 수. 켜진 동안 Q bill 에 «자동 독촉 켜짐» 표시.

## 4. 문구 — Irene 원문 그대로 (ko/en · 기한 전/후 · 1·2·3차)
빨강·연체·n일 경과 없음. 회신 주소가 없으면 «답장 주세요» 줄을 뺀다(답장이 사라지지 않게). 담당자 메시지 칸은 그대로.

## 5. «자동 메일» 화면 (Q bill 설정 · owner/admin)
- 표 `auto_mail_templates`(business_id, kind, lang, subject, heading, body, updated_by, UNIQUE) · `auto_mail_template_logs`(누가·언제·전/후).
- 고칠 수 있는 것: invoice(정기 포함) · reminder_before · dunning_1/2/3 · receipt_issued · receipt_correction. 글만 고친다 — 금액·기한 카드와 [청구서 확인하기] 버튼은 글 밖의 고정 블록이라 지울 수 없다.
- 본문은 일반 글 + 칸({client}{title}{amount}{due}{company}, 화면엔 우리말/영어 이름). 모르는 칸은 400, HTML 은 이스케이프, 제목 줄바꿈 제거, 길이 상한.
- 목록 전용(고치는 곳으로 링크): 서명 요청·상담 예약·문의 접수 확인·Q mail 접수 확인·게스트 답글 — 켜짐/꺼짐과 마지막 발송만.
- 미리보기: 서버가 실제 메일 함수로 그린 HTML(ko/en·기한 전/후), sandbox iframe. 시험 발송은 로그인한 본인 주소로만, 제목 «[시험]», 시간당 10회.
- «결제 확인» 메일은 지금 없다 → 새로 만들지 않고 증빙 안내만 싣는다.

## 6. 검증
날짜를 주입해 미루기(1/1·설 연휴·토요일 공휴일)·회차 월/멱등키/마감 유지 · 독촉 D+1/7/14 · 결제/입금통보/취소/대조/카드 진행 즉시 멈춤 · 동시 tick 2개에서 1통 · 권한 403·격리 · 로컬 SMTP 받는 통으로 실제 발송 · 3폭 화면.

## 7. Fable 설계 검토 반영 (2027-01-02) — 이 절이 정본
- **B1** `send_at` 은 후보 고르기용. 선점 뒤 마지막 독촉을 새로 읽어 날짜를 다시 계산하고, 아직이면 planned 로 되돌려 send_at 만 고친다.
- **B2** 외부 카드 결제 링크(`card_pay_url`)가 붙은 청구서·회차는 자동 독촉 대상이 아니다(결과가 우리에게 안 온다). 종전처럼 사람에게 묻는다.
- **B3** 전날 알림은 «공휴일 아닌 날» 에만 나가고, 독촉은 **알림 다음 «공휴일 아닌 날»** 09:00. 연휴 뒤면 첫날 알림 → 둘째 날 발송(연휴 중 입금을 확인할 하루). 알림 받는 사람이 0명이면 보내지 않는다.
- **B4** «보낼까요?» 를 묻지 않는 것은 planned 이고 send_at 이 미래인 줄이 있을 때뿐. held 3일 초과·skipped·failed·unknown·excluded 는 종전대로 묻는다. held 가 되면 담당자에게 이유를 알린다.
- **B5** 낱말 판정 없음. 마지막 독촉(없으면 기한) 뒤 그 고객의 사람 메일·대화가 하나라도 오면 held(`customer_reply`) + [계속 보내기]. 자동 회신은 헤더로 뺀다. 한계: 연결 안 된 메일함으로 간 답장은 못 본다 — 켤 때 창에 적는다.
- **B6** 미룬 발행은 `last_auto_invoice_at` = 원래 날짜. PlanQ 자체 안내는 «생성까지 통째로» 그날을 건너뛴다. 날짜는 워크스페이스 현지 날짜.
- **B7** 세 단계(워크스페이스·고객·청구서) 모두 켤 때 확인창(받는 주소·참조·언제·글 전문). 켜진 채 독촉 글을 고치면 저장할 때 «다음 발송부터 이 글로» 를 보인다.
- meta 는 행 잠금 안에서 읽고 쓴다(`services/invoiceReminderMark`) — 수동·자동·묻기 셋 다. `status==='sent'` 일 때만 횟수를 올린다.
- 발송 창 현지 09~18시. 밖이면 다음 «공휴일 아닌 날» 09:00. 7일 넘게 묵은 미룸 줄은 보내지 않고 담당자에게 알린다.
- 최대 횟수는 **그 기한에 나간 독촉 전부**(수동 포함)를 센다. 기한을 고치면 새로 센다.
- 결제 취소로 다시 열린 청구서는 자동 재개 없이 사람에게 묻는다 — `autoDunning.stopAfterUnpaid` 가 결제 취소와 같은 트랜잭션에서 그 청구서만 «끄기» 로 둔다. 사람이 다시 켠다.
- 권한: 워크스페이스 기본값·문구 = owner/admin. 고객별·청구서별 켬/끔·빼기·계속 보내기 = 수동 독촉과 같은 qbill 쓰기.
- 지운 워크스페이스는 안 보낸다(워크스페이스 단위 Q bill 스위치는 아직 없다 — 생기면 여기서도 거른다). 무료로 내려간 곳은 수동 독촉과 같이 계속 쓴다.
- 공휴일 데이터가 없는 해면 로그 + 플랫폼 관리자 메일(연 1회).
- 분할 청구서: `invoiceOverdue.openDueUnits` 그대로, 회차 단위. 앞 회차를 냈어도 기한 지난 다음 회차는 독촉한다(보고에 명시).
- 6절에 더함: 수동 직후 자동 0통 · 외부 링크 0통 · 연휴 뒤 첫날 0/둘째 날 1 · 담당 0명 0통 · 부재중은 보류 안 함 · 달 넘긴 미룸 뒤 다음 달 발행 · 체험 D-7 공휴일 안내 1통 · skipped 면 횟수 안 오름 · held 3일 뒤 다시 물음.
