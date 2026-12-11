# 받은 메일 «접수 확인» 자동 회신 — 설계 (Fable design, 2026-12-11)

> 앞선 판정: `docs/MAIL_AUTOREPLY_REVIEW.md` (A) — 안전장치 11개 중 하나라도 빠지면 FAIL.
> Irene 답(2026-12-11): «나는 자동메시지 말한거야. 메일 잘 왔다고 답 하겠다. 이런 메시지 보내잖아. 보통»
> **범위 = 고정 문구 접수 확인 자동 회신 하나.** 부재중 자동응답·AI 미리 초안은 이 설계에 없다(나중 — 따로 설계).
> 상태: **DESIGN-READY** — 규모 «대»(DB·외부 발송). 구현 전 Irene 승인, 완료 때 Fable 검증 1회(kind=gate).
> file:line 은 조사 시점(HEAD `211a3ebff`) 기준 — 구현 방은 바뀐 것부터 확인한다.

---

## 0. 핵심 결정 (먼저 읽는 곳)

| # | 결정 | 이유 |
|---|---|---|
| D1 | 자동 회신은 **`email_messages` 에 outbound 행으로 남기지 않는다.** 새 표 `mail_auto_acks`(장부) 한 곳에 남기고, 스레드 화면은 그 장부를 읽어 «자동 회신» 줄을 그린다 | outbound 행을 만들면 «보낸 메일이 있다 = 답했다» 로 읽는 곳(응답 없음 cron · 재판정 · 보낸편지함 · 아는 상대 판정 · 답변 업무 · 통계 · AI 에이전트)을 **하나씩 찾아 빼야** 한다. 열거는 샌다. 행이 없으면 안전장치 10(«답했다» 가 아니다)이 **구조로** 지켜진다 |
| D2 | 장부 한 표가 **중복 키 · 상대별 빈도 · 메일함 상한 · 화면 표시 · 보낸편지함 사본 대조**를 다 한다 | 표를 나누면 판정이 갈라진다 |
| D3 | 받는 곳 = **From 주소.** 단 Return-Path 가 «비었으면(`<>`)» · «From 과 도메인이 다르면» · «Reply-To 가 From 과 다르면» **보내지 않는다** | 검토서 5번 «Return-Path(없으면 From)» 을 고친다. Return-Path 는 메일링·발송 대행·전달에서 반송 처리 주소(VERP)라 거기로 보내면 사람은 못 보고 반송 처리기만 받는다. From 만 믿으면 위조 주소로 나간다. → **둘이 맞을 때만 From 으로**, 안 맞으면 안 보냄(불확실 = 안 보냄) |
| D4 | 판정은 `services/mailAutoAck.js` **한 파일** — 순수 술어 `decide()` + 잠금 안의 `claim()`. 워크스페이스가 끈 분류 기준·발신자 규칙은 이 술어를 **끄지 못한다**(원 헤더를 직접 본다) | 분류 기준은 설정에서 끌 수 있다(`mailCriteria.offFor`). 설정 하나로 고리 방지가 풀리면 안 된다 |
| D5 | 동시성 = **메일함 행 잠금**(`SELECT … FOR UPDATE`) 안에서 «빈도·상한 확인 → 장부에 자리 잡기». 발송은 잠금 밖. **많아야 한 번**(자리 잡고 죽으면 다시 보내지 않음) | 빈도가 «최근 24시간» 이라 날짜 유니크 키로는 자정에 2통이 난다. 잠금은 상한 세기까지 같이 묶는다. 메일당 1회는 유니크 키(`inbound_message_id`) |
| D6 | 제목 `Re: 원제목`(편집 없음) · 본문 = 메일함에 저장한 **글자만**(ko 필수 · en 선택) + 고정 꼬리 한 줄 «자동 회신입니다» · 원문 인용 없음 · 서명은 그 메일함 서명 설정 그대로 | `Re:` 가 상대 메일앱에서 같은 대화로 묶인다. 인용이 없어야 스팸 본문을 되돌려 보내지 않는다. 치환 변수(이름 등)는 두지 않는다 |
| D7 | 메일함 상한 **1시간 20통 · 하루 100통**. 넘으면 그 메일함 자동 회신을 **자동으로 끄고** 알린다. 연속 3회 발송 실패도 끈다 | 넘는다는 것 자체가 이상 신호(사람으로 잘못 분류된 대량 메일) |
| D8 | 권한 = 기존 `canManageAccount` 그대로(공용 = 대표·관리자 · 개인 = 주인). 책임자는 **켜고 끄지 못하고 알림만 받는다** | 회사 이름으로 사람 없이 나가는 메일은 관리자 결정. 권한 술어를 새로 만들지 않는다 |
| D9 | «외부 발송은 확인» = **켤 때 확인창 1회**로 충족. 규칙 문장을 박제한다(§9) | 자동 발송은 «켜는 순간» 이 확인 지점이다 |
| D10 | Gmail 자체 자동응답 설정은 **읽지 않는다**(추가 권한 필요) — 안내 문구만 | 지금 연결은 IMAP/SMTP |

---

## 1. DB

### 1.1 `email_accounts` 에 더하는 칸 (7개)

| 칸 | 형 | 뜻 |
|---|---|---|
| `auto_ack_enabled` | TINYINT(1) NOT NULL DEFAULT 0 | 켜짐. **기본 꺼짐** |
| `auto_ack_body_ko` | TEXT NULL | 한국어 문구(글자만). 켜려면 필수 |
| `auto_ack_body_en` | TEXT NULL | 영어 문구(글자만). 비면 서버 기본 영어 문구 |
| `auto_ack_enabled_by` | INT NULL | 마지막으로 켠 사람(users.id) |
| `auto_ack_enabled_at` | DATETIME NULL | 켠 시각 |
| `auto_ack_off_reason` | VARCHAR(30) NULL | **자동으로 꺼진** 사유: `cap_hour` · `cap_day` · `send_fail` · `account_off`(메일함을 끄면서 같이 꺼짐 — 2026-12-11). 사람이 끄거나 다시 켜면 NULL |
| `auto_ack_off_at` | DATETIME NULL | 자동으로 꺼진 시각 |

**메일함을 끄면 자동 접수 확인도 꺼진다(사유 `account_off`). 메일함을 다시 켜도 자동으로 다시 켜지지 않는다** — 다시 켤 때는 기존 확인창을 거친다(«켜는 순간이 확인»). 사람이 끄는 문(PUT `is_active=false` · DELETE)은 `services/mailAutoAck.offWithAccount` 한 함수를 부른다(워크스페이스 영구 정리 `workspacePurge` 는 자격까지 지워 수신이 없으므로 제외)(감사 `email_account.auto_ack_auto_off` · 사람 행위라 알림 없음). 옛 어긋난 행은 `migrate-mail-auto-ack.js` 가 한 번 끈다(멱등). (2026-12-11 Fable 판정 DEFECT · Irene «권고대로»)

제목·서명 붙임 여부·상한·빈도 일수는 **칸을 두지 않는다**(D6·D7 고정값 — `services/mailAutoAck.js` 상수).

### 1.2 새 표 `mail_auto_acks` (장부)

| 칸 | 형 | 뜻 |
|---|---|---|
| `id` | BIGINT PK AI | 헤더 `X-PlanQ-Auto-Ack` 에 실리는 번호 |
| `business_id` | INT NOT NULL | 멀티테넌트 — 모든 조회에 조건 |
| `account_id` | INT NOT NULL | 메일함 |
| `thread_id` | INT NOT NULL | 스레드 |
| `inbound_message_id` | INT NOT NULL **UNIQUE** | 이 자동 회신을 부른 받은 메일(`email_messages.id`) — **메일당 1회** |
| `to_email` | VARCHAR(255) NOT NULL | 받는 곳(소문자) |
| `from_email` | VARCHAR(255) NULL | 실제 나간 우리 주소(`sendMail` 결과) |
| `subject` | VARCHAR(500) | 나간 제목 |
| `body_text` | TEXT | 나간 글(그때의 문구 사본 + 꼬리 줄) — 문구를 나중에 바꿔도 그때 나간 글이 남는다 |
| `lang` | VARCHAR(5) | `ko`/`en` |
| `status` | VARCHAR(20) NOT NULL | `claimed`(자리 잡음) → `sent` · `suppressed`(개발 서버 발송 정지) · `failed` |
| `sent_message_id` | VARCHAR(500) NULL | 우리 자동 회신의 Message-ID (보낸편지함 사본 대조) |
| `error` | VARCHAR(255) NULL | 실패 사유(주소·토큰 없이) |
| `created_at` / `sent_at` | DATETIME | 자리 잡은 시각 / 발송 결과 시각 |

인덱스: `UNIQUE(inbound_message_id)` · `(account_id, to_email, created_at)` · `(account_id, created_at)` · `(business_id, sent_message_id(191))` · `(thread_id)`.

- **빈도·상한에 세는 것**: `status IN ('claimed','sent','suppressed')`. `failed` 는 세지 않는다(상대가 못 받았다).
- **보관**: 따로 지우는 cron 없음. 스레드에 붙은 기록이다 — `email_messages` 가 지워지는 **같은 경로**(스레드 영구 삭제 · 메일함 삭제 · 워크스페이스 삭제)에서 같이 지운다(구현 방이 그 경로를 찾아 한 줄씩 더한다).
- 건너뛴 판정(보내지 않은 것)은 **DB 에 남기지 않는다** — `console.info('[mailAutoAck] skip <code> acct=<id>')` 만(주소·제목 없이).
- 마이그레이션 `dev-backend/scripts/migrate-mail-auto-ack.js` — `hasColumn` + `ALTER`, `CREATE TABLE IF NOT EXISTS`(멱등, `migrate-mail-responsible.js` 모양). `scripts/deploy-planq.sh` prod_run 줄 · `.claude/rules/db-schema.md` 기록 · 모델 `EmailAccount` 칸 + 새 모델 `MailAutoAck`.

---

## 2. 판정 — `services/mailAutoAck.js` 한 곳

### 2.1 내보내는 함수

| 함수 | 성격 | 입력 → 출력 |
|---|---|---|
| `factsFromIngest({...})` | 순수 | ingestMessage 의 지역 값 → 평문 `facts`(아래). **mailparser 원 헤더(`parsed.headers`)에서 직접** 뽑는다 |
| `decide(facts)` | **순수(DB 없음)** | `{ ok:false, code }` 또는 `{ ok:true, to, lang }` |
| `claim(facts, decision)` | DB(트랜잭션) | `{ ok:false, code }` 또는 `{ ok:true, ack }`(장부 `claimed` 행) |
| `buildOutgoing(account, facts, ack)` | 순수 | `{ to, subject, html, text, headers, inReplyTo, references, replyToAddresses }` |
| `onInbound(facts)` | 진입점 | decide → claim → 발송 → 장부 갱신 → 감사·소켓. **절대 던지지 않는다** |
| `DEFAULT_BODY` · `TAIL` · `LIMITS` | 상수 | 기본 문구 ko/en · 꼬리 줄 ko/en · `{ freshMin:30, perSenderHours:24, capHour:20, capDay:100, failStreak:3, bodyMax:2000 }` |

`facts`: `accountId, businessId, autoAckEnabled, role, isBackfill, ownCopy, spammy, isNew, inboundMessageRowId, threadId, triage, status, impersonationLevel, fromEmail, replyToEmail, returnPath('absent'|''|주소), toEmails[], ccEmails[], selfEmails[], ourAddresses(Set), ownDomains[], headers{auto-submitted, precedence, list-id, list-unsubscribe, list-post, x-autoreply, x-autorespond, x-auto-response-suppress, x-loop, x-planq-auto-ack, x-planq-notice, …ESP}, subject, bodyText, origMessageId(진짜 Message-ID 만 — 우리가 만든 `planq-imap-…` 은 null), origReferences[], arrivedAt, now`.

- `ourAddresses` = `mailReplyContext.ourAddressesOf(businessId)`(워크스페이스 전 메일함+별칭) ∪ `emailTriage.buildOwnEmailSet` 의 플랫폼 발신 주소(SMTP_FROM). `ownDomains` = `ctx.ownMatcher.domains`.
- `arrivedAt` = **메일 서버 도착 시각**(IMAP INTERNALDATE — `r.attributes.date`). 없으면 `Date` 헤더(`parsed.date`). 둘 다 없으면 null → 안 보냄. (Date 헤더는 보낸 쪽이 쓰는 값이라 뒤로 미룬다. ※ 확인 못 함: 지금 fetch 가 INTERNALDATE 를 주는지 — 구현 방이 실측)

### 2.2 `decide()` 순서와 이유 코드 — 안전장치 대조

**하나라도 걸리면 그 코드로 끝(보내지 않음). 술어가 던지면 `error` = 안 보냄(닫힌 쪽으로 실패).**

| 순 | 코드 | 걸리는 사실 | 안전장치 |
|---|---|---|---|
| 1 | `global_off` | env `MAIL_AUTO_ACK_DISABLED=1` (전 워크스페이스 비상 정지) | — |
| 2 | `off` | `!autoAckEnabled` | — |
| 3 | `not_inbox` | `role !== 'inbox'` (보낸편지함·스팸함·추가 폴더) | 8 |
| 4 | `backfill` | `isBackfill` (첫 연결·수동 가져오기). 재판정(`retriageStored`)은 `ingestMessage` 를 안 지나므로 **구조상 호출 자체가 없다** | 8 |
| 5 | `own_copy` / `spam` | `ownCopy` / `spammy`(업체 스팸·사칭 격리) | 1 |
| 6 | `not_first` | `!isNew` — 새 스레드의 첫 메일만 | 7 |
| 7 | `stale` | `arrivedAt` 없음 · `now - arrivedAt > 30분` · `arrivedAt > now + 5분` | 8 |
| 8 | `not_human` | `triage !== 'human'` 또는 `status ∉ {open}` (2026-12-11 완료 검증에서 `uncertain` 제외 — 아래) | 1 |
| 9 | `impersonation` | 사칭 신호가 하나라도 있음(경고 단계 포함) | 1 |
| 10 | `bounce` | `emailTriage.isBounce(fromEmail, subject)` | 1 |
| 11 | `auto_headers` | `Auto-Submitted` 가 있고 `no` 가 아님 · `X-Autoreply` · `X-Autorespond` · `X-Auto-Response-Suppress` · `X-Loop` · **`X-PlanQ-Auto-Ack`** · `X-PlanQ-Notice` · ESP 헤더(`emailTriage.isAutomated(headers, fromEmail, ourAddresses)` 재사용 + 빠진 헤더는 직접) | 2 |
| 12 | `bulk_headers` | `Precedence` ∈ bulk/junk/list/auto_reply · `List-Id`/`List-Unsubscribe`/`List-Post` (`marketingCriterion` 재사용 + 직접) | 2 |
| 13 | `auto_ack_in` | `emailTriage.isAutoAck(headers, subject, bodyText, { useBody:false })` — 상대의 자동응답 제목 | 1·2 |
| 14 | `no_sender` / `sender_address` | `fromEmail` 없음·형식 불량 / `isAutomatedSenderAddress`(noreply·mailer-daemon·postmaster·notifications 류) | 3 |
| 15 | `our_address` | `fromEmail` ∈ `ourAddresses` · 도메인 ∈ `ownDomains` (우리끼리·메일함끼리·플랫폼 발신) | 3 |
| 16 | `not_direct` | `toEmails ∪ ccEmails` 에 **이 메일함 주소(`selfEmails` — 본주소+별칭)** 가 없음(숨은참조·메일링·전달) | 4 |
| 17 | `return_path_null` | `returnPath === ''`(`<>`) | 2 |
| 18 | `return_path_mismatch` | Return-Path 가 있고, 그 도메인이 From 도메인과 «같지도 · 한쪽이 다른 쪽의 하위 도메인도 아님» | 5(D3) |
| 19 | `reply_to_differs` | Reply-To 가 있고 주소가 From 과 다름(문의 폼·대행 발송 — 남이 적어 넣은 주소로 나가는 것을 막는다) | 5(D3) |
| — | **통과** | `{ ok:true, to: fromEmail, lang }` — Return-Path 헤더가 **아예 없으면**(`absent`, 일부 업체) 17·18 은 건너뛴다(나머지 문은 그대로) | |

- 8번 `uncertain` 을 통과시키는 이유: PlanQ 의 «확인 권장» 은 **답이 필요한지**가 불확실한 것이지 사람인지가 불확실한 것이 아니다. 접수 확인은 답 필요 여부와 무관하다. 검토서의 «불확실하면 안 보냄» 은 **판정 재료가 없을 때**(헤더 못 읽음·시각 없음·주소 불일치·술어 오류)로 지킨다. → **완료 검증 때 마른 실행 숫자(§10.3)로 다시 본다**: `uncertain` 으로 나갈 뻔한 것 중 자동·광고가 섞여 있으면 `open` 만으로 좁힌다(이 한 줄만 바꾸면 되게 상수로).
  - **2026-12-11 완료 검증 결정: `open` 만.** 개발 30일 실데이터(시험 행 제외) 21통 중 `uncertain` 14통, 그중 12통이 서비스 공지·홍보(홈택스 세금계산서 3 · 인증번호/서비스 안내 2 · 항공 공지 2 · 박람회·보증상품 홍보 등). 대가 = 요청·물음 없는 사람 첫 메일(«자료 보냅니다» 류)은 접수 확인을 못 받는다.
- 11~15 는 `tr`(분류 결과)을 믿지 않고 **원 헤더·주소로 다시** 본다 — 꺼진 분류 기준(`off`)·발신자 규칙(`applyRules`)이 «사람» 으로 올려도 여기서 걸린다(D4).
- 같은 메일이 워크스페이스의 두 메일함에 왔을 때: `ingestMessage` :805 의 message_id 중복 검사가 워크스페이스 단위라 두 번째 메일함은 `'dup'` 으로 끝난다 → 자동 회신도 1통(이미 구조가 막는다 — 검증 항목에 넣는다).

### 2.3 `claim()` — 잠금 안에서 (안전장치 6·8)

한 트랜잭션:
1. `SELECT id, auto_ack_enabled FROM email_accounts WHERE id=? AND business_id=? FOR UPDATE` → 꺼졌으면 `off_race`.
2. 같은 상대: `mail_auto_acks` 에 `account_id=? AND to_email=? AND created_at > now-24h AND status IN (claimed,sent,suppressed)` 가 있으면 `freq`.
3. 상한: 같은 조건으로 `account_id` 의 최근 60분 ≥ 20 → `cap_hour` · 최근 24시간 ≥ 100 → `cap_day`. **이때 같은 트랜잭션에서** `auto_ack_enabled=0, auto_ack_off_reason=<코드>, auto_ack_off_at=now` 로 끈다 → 커밋 뒤 §4 알림.
4. `INSERT mail_auto_acks (… status='claimed')` — `inbound_message_id` 유니크 충돌이면 `dup_claim`.
5. 커밋. 발송은 **커밋 뒤, 잠금 밖**.

- 같은 상대의 두 통이 동시에 들어와도 1번 잠금이 줄을 세워 두 번째는 2에서 `freq`.
- `claimed` 로 남은 행(자리 잡고 프로세스가 죽음)은 **다시 보내지 않는다** — 세는 데는 들어간다. 화면에는 «자동 회신 — 발송 확인 못 함» 으로 보인다.

---

## 3. 호출 지점 · 순서

`services/emailImapCron.js` `ingestMessage` — `notifyInboundMail` 블록 뒤, `return 'new'` 바로 앞(지금 :1144 블록 다음):

```js
// 접수 확인 자동 회신 — 판정·기록·발송 전부 services/mailAutoAck. 수신을 막지 않는다(기다리지 않음 · 던지지 않음).
if (role === 'inbox' && !isBackfill && !ownCopy && !spammy && isNew && account.auto_ack_enabled) {
  try {
    const facts = require('./mailAutoAck').factsFromIngest({ /* 지역 값 */ });
    setImmediate(() => { require('./mailAutoAck').onInbound(facts).catch((e) => console.warn('[mailAutoAck]', e.message)); });
  } catch (e) { console.warn('[mailAutoAck] facts', e.message); }
}
```

- 바깥 `if` 는 **지름길일 뿐**이다 — 같은 조건을 `decide()` 가 다시 본다(바깥 조건이 지워져도 안전).
- `tr` 이 분류 try 블록 안의 지역 값이다 → `triage`·`status` 는 **스레드에 실제로 저장된 값**(`triageFields.triage / .status`)에서 넘긴다. 분류가 실패해 값이 없으면 `not_human`.
- 기다리지 않는다(`setImmediate`): SMTP 가 느리거나 죽어도 IMAP 수집·알림은 그대로. 프로세스가 그 사이 죽으면 그 한 통은 안 나간다(많아야 한 번).
- `ctx.account.auto_ack_enabled` 는 수집 시작 때 읽은 값 — 그 사이 꺼졌어도 `claim()` 1번이 잠금 안에서 다시 읽는다.

### `onInbound(facts)` 흐름
1. `decide` → 실패면 skip 로그 후 끝.
2. `claim` → 실패면 끝(`cap_*` 면 §4 알림).
3. 메일함 행 다시 읽기(문구·서명) → `buildOutgoing` → `emailSend.sendMail(account, {...})`.
4. 결과: `suppressed` → 장부 `suppressed` · 정상 → `sent`(+ `sent_message_id`, `from_email`, `sent_at`) · 예외 → `failed`(+ `error`) 그리고 그 메일함의 **마지막 3행이 모두 `failed`** 면 `send_fail` 로 자동 꺼짐 + §4 알림.
5. `auditService.writeAudit({ action:'mail.auto_ack_sent', targetType:'email_thread', targetId: threadId, businessId, userId:null, newValue:{ ack_id, to_email, status, lang } })` (실패는 `mail.auto_ack_failed`).
6. 소켓: 그 스레드를 다시 읽으라는 **신호만**(내용 없음) — `mail:new` 와 같은 방 규칙(개인 메일함 = `user:<주인>` · 공용 = `business:<id>`), 이벤트 `mail:auto_ack` `{ thread_id, business_id }`.

**건드리지 않는 것(안전장치 10)** — `onInbound` 는 `email_threads`·`email_messages` 를 **한 칸도 쓰지 않는다**: `reply_needed`·`reply_needed_reason`·`status`·`last_message_direction`·`last_message_at`·`message_count`·`unread_count` 그대로. `mail_actions.sendReply`·`mailSenderRules.onReplySent`·`mailReplyTask.onReplySent` 를 부르지 않는다. 알림(`notifyInboundMail`)·배지·답변 업무도 그대로.

---

## 4. 자동 꺼짐 알림

- 받는 사람: **공용 메일함** = 책임자(`responsible_user_id`)가 있으면 그 사람 + 켠 사람(`auto_ack_enabled_by`) · 책임자가 없으면 대표·관리자 전원. **개인 메일함** = 주인. (활성 멤버만 — `mailResponsible.activeMemberIds`)
- 길: 기존 알림 함수(메일 새 글 알림이 쓰는 그 notify 한 벌) — 인앱 종 + 푸시. 메일 알림은 보내지 않는다(메일 문제를 메일로 알리지 않는다).
- 문구 ko/en: «{메일함} 자동 접수 확인이 꺼졌습니다 — {사유}. 설정에서 확인하세요» / "Auto-acknowledgement for {mailbox} was turned off — {reason}." 사유: `cap_hour` «1시간에 20통을 넘었습니다» · `cap_day` «하루 100통을 넘었습니다» · `send_fail` «연속 3번 보내지 못했습니다». 누르면 설정 › 메일함.
- 감사: `email_account.auto_ack_auto_off` (`oldValue:{enabled:true}`, `newValue:{enabled:false, reason}`).
- 다시 켜는 것은 사람만(권한자) — 자동으로 다시 켜지지 않는다.

---

## 5. 발송

### 5.1 `services/emailSend.js sendMail` — `headers` 통과
- 인자에 `headers = null` 추가, `transport.sendMail({... , ...(safeHeaders ? { headers: safeHeaders } : {}) })`.
- **허용 목록만 통과**(같은 파일 상수 `AUTO_HEADER_ALLOW`): `Auto-Submitted` · `Precedence` · `X-Auto-Response-Suppress` · `X-PlanQ-Auto-Ack`. 그 밖의 키는 버린다(나중에 사용자 입력이 헤더로 새는 길을 만들지 않는다). 값에 줄바꿈이 있으면 버린다.
- 다른 호출부는 `headers` 를 주지 않으므로 동작 불변.

### 5.2 `buildOutgoing` 이 만드는 편지

| 항목 | 값 |
|---|---|
| 받는 곳 | `decision.to`(= From 주소) **한 명**. cc·bcc 없음 |
| 보내는 주소 | `sendMail` 의 기존 규칙 그대로 — `replyToAddresses` 에 받은 메일의 to/cc 를 넘겨 **받은 그 주소(별칭)** 로 답한다(`resolveSender ②`). `fromAliasId` 없음 |
| 제목 | 사람 답장이 쓰는 **같은 제목 만들기 함수**로 `Re: 원제목`(이미 `Re:` 면 겹치지 않게). 원제목이 비면 그 함수의 빈 제목 처리 그대로 |
| 본문 | 언어 = `emailBodyClean.detectLang(받은 본문, 'ko', 받은 제목)`. `en` 이면 `auto_ack_body_en`(비면 `DEFAULT_BODY.en`), 아니면 `auto_ack_body_ko`. **글자만** — HTML 이스케이프 후 줄바꿈→`<br>`. 뒤에 빈 줄 + 꼬리 줄(`TAIL`, 편집 불가). 원문 인용 없음(`quote:null`), 첨부 없음 |
| 서명 | `signature: true` — 그 메일함 서명 설정(켜짐/꺼짐·별칭 서명·영문 서명) 그대로. `langHtml`·`langSubject` 는 **받은 메일 기준 언어**가 서명 언어와 같게 넘긴다 |
| 스레딩 | `inReplyTo = origMessageId` · `references = [...origReferences, origMessageId]`. 원 Message-ID 가 없던 메일이면 둘 다 생략 |
| 헤더 | `Auto-Submitted: auto-replied` · `Precedence: auto_reply` · `X-Auto-Response-Suppress: All` · `X-PlanQ-Auto-Ack: <장부 id>` |
| `senderUserId` | null (사람이 보낸 것이 아니다) |

- `Precedence: auto_reply` 는 쓴다 — 상대 자동응답기·메일링 소프트웨어가 이 값을 보고 답하지 않는다(검토서 5번 그대로). `bulk` 가 아니라 스팸 점수에 불리하지 않다.
- 상대가 이 자동 회신에 답하면: In-Reply-To(우리 자동 회신 id)는 DB 에 없지만 References 에 원 메일 id 가 있어 `findOrCreateThread`(:86, References 전부 대조)가 **같은 스레드**로 붙인다 → `isNew=false` → 다시 자동 회신 없음.

### 5.3 기본 문구 (서버 상수 `DEFAULT_BODY` · 화면 미리 채움도 같은 값을 API 로 받는다)
- ko: «안녕하세요.↵보내 주신 메일 잘 받았습니다. 내용을 확인한 뒤 답변드리겠습니다.↵감사합니다.»
- en: "Hello,↵Thank you for your email. We have received it and will get back to you after reviewing it.↵Thank you."
- 꼬리 ko: «※ 이 메일은 접수를 알리는 자동 회신입니다.» · en: "This is an automated acknowledgement of receipt."

---

## 6. 보낸편지함 사본 (안전장치 10 의 뒷문)

SMTP 로 보내면 업체(Gmail·네이버)가 보낸편지함에 사본을 둔다. 보낸편지함 동기화가 그것을 `role='sent'` → `ownCopy` 로 읽으면 스레드를 `reply_needed:false · 'replied'` 로 만든다(:1043) — **막아야 한다.** `ingestMessage` 의 message_id 중복 검사(:805) **바로 뒤**에 한 문:

```js
if (role !== 'inbox' && await require('./mailAutoAck').isOwnAckCopy({ account, parsed, messageId, toEmails })) return 'dup';
```

`isOwnAckCopy` — 셋 중 하나면 참(같은 워크스페이스 장부만 본다):
1. 헤더 `X-PlanQ-Auto-Ack` 가 있고 그 id 의 장부 행이 `business_id`·`account_id` 일치 (업체가 Message-ID 를 바꿔도 다른 헤더는 남는다 — **주 판정**)
2. `messageId` = 장부 `sent_message_id` (Gmail — Message-ID 유지)
3. 폴백: 같은 메일함 장부에 `to_email` = 첫 받는 사람 · `subject` 같음 · `sent_at` ±2분 (`isPlanqSentTwin` 과 같은 모양 — 헤더를 지우는 업체 대비)

- `role !== 'inbox'` 로만 본다 — 받은편지함에서 이 헤더는 «남의 자동 회신» 일 수 있고 그건 §2 의 11번이 다룬다. 바깥 사람은 우리 보낸편지함에 메일을 넣을 수 없으므로 헤더 위조로 수집을 빠뜨릴 길이 없다.
- 결과: 자동 회신은 PlanQ 의 보낸편지함·스레드 메시지 목록·건수에 **행으로 나타나지 않는다**(업체 보낸편지함에는 있다). 화면 표시는 §8.2.

---

## 7. API · 권한

### 7.1 설정 — 기존 `PUT /api/businesses/:biz/email-accounts/:id` (routes/email_accounts.js:226)
- 받는 값: `auto_ack_enabled`(boolean) · `auto_ack_body_ko` · `auto_ack_body_en`. `notify_scope` 패턴 그대로, 권한 `canManageAccount`(D8) — 책임자·일반 멤버는 403.
- 검증: 문구는 글자만(태그·제어문자 제거, 앞뒤 공백 정리) · 각 2,000자 이하. **켜는 요청**(`false→true`)은 저장될 `body_ko` 가 비면 400(`auto_ack_body_required`). 메일함이 보내기 불가 상태(SMTP 미설정·연결 끊김 — 기존 판정)면 400.
- 켤 때: `enabled_by = req.user.id` · `enabled_at = now` · `off_reason/off_at = NULL`. 끌 때: `off_reason/off_at = NULL`.
- 감사: 기존 `email_account.update` 에 old/new(`auto_ack_enabled`, 문구는 **바뀌었는지와 길이만**).
- `serializeAccount` 화이트리스트에 더한다: `auto_ack: { enabled, body_ko, body_en, default_body_ko, default_body_en, tail_ko, tail_en, enabled_by_name, enabled_at, off_reason, off_at, sent_24h }` (`sent_24h` = 장부 최근 24시간 `sent+suppressed` 수). 관리 권한이 없는 사람에게는 `{ enabled }` 만.

### 7.2 스레드 상세 — 기존 스레드 상세 응답에 `auto_acks` 배열
- 그 스레드를 볼 수 있는 사람에게만(스레드 접근 판정 그대로, `business_id` 조건). 항목: `id, inbound_message_id, to_email, from_email, status, lang, body_text, created_at, sent_at`.
- 고객(Client)·게스트 표면, AI 에이전트(MCP) 응답에는 **넣지 않는다**(표면 변화 없음).

### 7.3 새 라우트 없음 · 공개 라우트 없음.

---

## 8. 화면 (텍스트 와이어) — i18n 네임스페이스 `qmail`, 키 `autoAck.*` (ko/en 동시)

### 8.1 설정 › 메일함 — 새 섹션 `MailAutoAckSection` (`EmailAccountSettings.tsx` :297-355 의 메일함별 섹션들 사이, 서명 섹션 위)

```
자동 접수 확인                                   [ 켜짐 ●━ ]   ← 권한 없으면 스위치 비활성 + «대표·관리자만 바꿀 수 있습니다»
처음 메일을 보낸 분에게 «잘 받았습니다» 를 자동으로 답합니다.

[!] 한도를 넘어 자동으로 꺼졌습니다 — 1시간에 20통을 넘었습니다 (12/11 14:02)   ← off_reason 있을 때만
    받은 메일을 확인한 뒤 다시 켜 주세요.

보내는 글 (한국어) *                                   0 / 2000
┌──────────────────────────────────────────────┐
│ 안녕하세요.                                    │  ← 비어 있으면 기본 문구를 미리 채움
│ 보내 주신 메일 잘 받았습니다. …                  │
└──────────────────────────────────────────────┘
보내는 글 (영어 · 선택)                                0 / 2000
┌──────────────────────────────────────────────┐
│ (비우면 기본 영어 문구가 나갑니다)                │  ← placeholder = default_body_en
└──────────────────────────────────────────────┘
글 끝에 «※ 이 메일은 접수를 알리는 자동 회신입니다.» 와 이 메일함 서명이 붙습니다.
                                                        [ 저장 ]   ← 켜져 있으면 옆에 «저장하면 다음 메일부터 이 글이 나갑니다»

▸ 이런 메일에는 보내지 않습니다
  · 광고·뉴스레터·자동 발송 메일, 반송 메일, 스팸
  · 이미 주고받는 대화의 다음 메일(새 대화의 첫 메일에만 보냅니다)
  · 같은 분에게 24시간 안에 이미 보낸 경우
  · 이 메일함이 받는 사람·참조에 없는 메일(숨은참조·메일링)
  · 우리 워크스페이스 주소끼리 주고받는 메일
  · 처음 연결할 때 가져오는 옛 메일
ⓘ 자동 회신은 «답변» 으로 치지 않습니다 — 답변 필요·응답 없음 알림은 그대로입니다.
ⓘ Gmail·네이버 등 메일 서비스에 자동응답(부재중)을 따로 켜 두었다면 상대가 두 통을 받을 수 있습니다. 한쪽만 켜 주세요.
최근 24시간 3통 보냄 · 켠 사람 김오너 · 12/11 10:30               ← enabled 일 때
```

- 문구 저장은 이 섹션의 [저장] 단추(기존 서명 섹션과 같은 저장 방식). 스위치는 즉시 저장이되 **켤 때만 확인창**:

```
ConfirmDialog
제목: 자동 접수 확인을 켤까요?
본문: help@acme.co.kr 로 처음 메일을 보낸 분에게, 사람이 확인하기 전에 아래 글이 자동으로 나갑니다.
      ─────
      (보낼 한국어 글 전문)
      ─────
      광고·자동 발송 메일과 같은 분의 24시간 내 두 번째 메일에는 보내지 않습니다.
단추: [취소] [켜기]
```
  en: "Turn on auto-acknowledgement?" / "People who email help@acme.co.kr for the first time will automatically receive the message below before anyone reviews it." / [Cancel] [Turn on]
- 한국어 글이 비었으면 스위치 **비활성 + 이유** «보내는 글을 먼저 저장해 주세요». 저장 안 한 편집이 있으면 확인창은 **저장된 글**을 보여 주고 스위치는 «먼저 저장해 주세요» 로 비활성.
- 끄기는 확인 없이 즉시(한 번에 끄기 — 안전장치 9).
- 메일함 카드 머리(접혀 있어도 보이는 줄)에 배지 **«자동 접수 확인 켜짐»**(켜졌을 때 상시) · 자동으로 꺼졌으면 경고색 «자동 접수 확인 꺼짐 — 확인 필요».
- 개발 서버 안내: 응답에 발송 정지 표시가 있으면 «이 서버는 실제로 보내지 않습니다(기록만)» 한 줄(기존에 같은 안내가 있으면 그것을 쓴다).

### 8.2 Q mail 화면
- **메일함 이름이 그려지는 곳**(메일함 고르는 목록)에 켜진 메일함 옆 작은 표시 «자동» + 툴팁 «자동 접수 확인 켜짐» — 누르면 설정 › 그 메일함. (자리는 구현 방이 찾는다 — 새 줄·새 밴드를 만들지 않는다)
- **스레드 안**: `auto_acks[i].inbound_message_id` 인 받은 메일 **바로 아래**에 메시지 말풍선이 아닌 얇은 한 줄:

```
↩ 자동 접수 확인을 보냈습니다 · hong@customer.com · 12/11 14:02      [보낸 글 보기 ▾]
```
  - 펼치면 `body_text`(글자 그대로).
  - 상태별: `suppressed` «자동 접수 확인 (개발 서버 — 실제로 보내지 않음)» · `failed` «자동 접수 확인을 보내지 못했습니다» · `claimed` «자동 접수 확인 — 발송 확인 못 함» · **모르는 값은 값 그대로 보인다**(`.claude/rules/status-values.md`).
  - en: "Auto-acknowledgement sent · {to} · {time}" / "Show message" / "Auto-acknowledgement (dev server — not actually sent)" / "Auto-acknowledgement could not be sent" / "Auto-acknowledgement — delivery not confirmed".
- 스레드 목록·배지·«답변 필요»·보낸편지함·건수는 **바뀌지 않는다.**
- 구현 전 Read: `.claude/rules/qmail.md` · `ui-components.md` · `ui-forms.md` · `ui-overlays.md`(확인창) — 기존 섹션·배지·확인창 부품을 쓴다.

---

## 9. 박제할 규칙 문장 (구현 커밋에 같이)

1. `/opt/planq/CLAUDE.md` «외부 발송은 **확인을 받는다**» 절 끝에:
   > **사람 없이 규칙으로 나가는 자동 발송(접수 확인 자동 회신)은 «켜는 순간» 이 확인이다** — 켤 때 `ConfirmDialog` 1회, 문구에 «어느 메일함 주소로 온 메일에 · 누구에게(처음 보낸 사람) · 어떤 글이» 나가는지 전문을 적는다. 켜진 뒤 메일마다 묻지 않는다. 켜져 있는 동안은 그 메일함에 «켜짐» 을 상시 표시하고 확인 없이 한 번에 끌 수 있어야 한다. 새 자동 발송을 만들 때도 같다(2026-12-11 · `docs/MAIL_AUTOACK_DESIGN.md`).
2. `.claude/rules/qmail.md` 에 «자동 접수 확인 계약» 절: 판정은 `services/mailAutoAck.js` 한 곳 · 기록은 `mail_auto_acks` 한 표(**`email_messages` outbound 행을 만들지 않는다**) · 스레드/메시지를 쓰지 않는다 · 보낸편지함 사본은 `isOwnAckCopy` 가 건너뛴다 · 분류 기준을 꺼도 안전장치는 안 꺼진다 · **판정 조건(§2.2 표·`LIMITS`)을 바꾸는 것은 Fable `design`/`decision`**.
3. `.claude/rules/ops-backend.md`(외부 발송) 에 한 줄: 자동 회신 상한·자동 꺼짐·비상 정지 env `MAIL_AUTO_ACK_DISABLED`.
4. `.claude/rules/db-schema.md` 에 칸 7개 + 표.

---

## 10. 검증

### 10.1 개발 서버에서 «보내지 않고» 끝까지 보는 법
- dev 는 `EMAIL_SENDING_ENABLED=false` → `sendMail` 이 `suppressed` 를 돌려준다(:298) → 장부 `status='suppressed'`. **판정·자리 잡기·빈도·상한·자동 꺼짐·감사·화면 표시는 운영과 같은 길**을 탄다(발송 한 줄만 빠진다).
- 검사 스크립트 `dev-backend/scripts/checks/mail-auto-ack.js`(남긴다 — 양성 대조군 포함) — 시험 워크스페이스(ws 6)의 `[확인용]` 메일함에서 **`ingestMessage` 를 직접 불러**(원문 MIME 을 만들어 넣음 — IMAP 없이) 아래 표를 숫자로 낸다. 실데이터·실메일함 위에 만들지 않는다.
- 나가는 편지의 실제 헤더: `buildOutgoing` 결과를 nodemailer `streamTransport` 로 원문 MIME 으로 굽고(**발송 없음**) mailparser 로 다시 읽어 `Auto-Submitted`·`Precedence`·`X-Auto-Response-Suppress`·`X-PlanQ-Auto-Ack`·`In-Reply-To`·`References`·받는 곳 1명·cc 없음을 대조. `sendMail` 의 `headers` 허용 목록은 따로 단위 대조(허용 밖 키·줄바꿈 값이 버려지는지).
- **확인 못 하는 것(dev)**: 실제 SMTP 로 나간 편지가 Gmail·네이버·Outlook 에서 어떻게 보이는지, 업체 보낸편지함 사본이 어떤 헤더로 돌아오는지. → 운영 반영 뒤 **Irene 지시가 있을 때** 시험 메일함 한 곳에서 실제 1통(외부 발송이라 방이 스스로 하지 않는다).

### 10.2 대조군 (기대 = 장부 행 수 · 전부 `reply_needed`/`status`/`last_message_direction`/`message_count` 불변 대조 포함)

| # | 넣는 메일 | 기대 |
|---|---|---|
| P1 | 꺼진 메일함 + 사람 첫 메일 | 0 (`off`) |
| P2 | 켠 메일함 + 사람 첫 메일(To=메일함, 방금 도착) | **1** (`suppressed`) · 스레드 `reply_needed` 등 **그대로** · 감사 1 · 상세 `auto_acks` 1 |
| N1 | 같은 상대 두 번째 새 스레드(24시간 안) | 0 (`freq`) |
| N2 | 같은 스레드의 두 번째 메일 | 0 (`not_first`) |
| N3 | `isBackfill=true` 로 사람 메일 50통 | **0** (`backfill`) |
| N4 | `Auto-Submitted: auto-replied` | 0 (`auto_headers`) |
| N5 | `Precedence: bulk` / `List-Unsubscribe` | 0 (`bulk_headers`) |
| N6 | From `noreply@…` / `mailer-daemon@…` | 0 (`sender_address`/`bounce`) |
| N7 | From = 같은 워크스페이스 다른 메일함·별칭 | 0 (`our_address`) |
| N8 | 메일함 주소가 To/Cc 에 없음(숨은참조) | 0 (`not_direct`) |
| N9 | `Return-Path: <>` / Return-Path 도메인 ≠ From 도메인 / Reply-To ≠ From | 0 (각 코드) |
| N10 | 도착 시각 2시간 전 | 0 (`stale`) |
| N11 | `role='sent'`·`role='spam'` 으로 넣음 | 0 |
| N12 | **고리**: 우리 자동 회신(§5.2 헤더 그대로)을 다른 켠 메일함에 받은 메일로 넣음 | 0 (`auto_headers`) — 두 메일함 서로 켜고 왕복 시도 → 총 1통에서 멈춤 |
| N13 | 같은 상대 두 통을 **동시에**(Promise.all) | 1 |
| N14 | 같은 받은 메일로 `onInbound` 두 번 | 1 (`dup_claim`) |
| N15 | 상한: 서로 다른 상대 21통 | 20통 + 메일함 `auto_ack_enabled=0`·`off_reason='cap_hour'` + 알림 1 + 감사 1 |
| N16 | 보낸편지함 사본: 장부 행이 있는 자동 회신을 `role='sent'` 로(① 헤더 있음 ② Message-ID 만 같음 ③ 둘 다 없고 제목·받는 곳·시각만) | 셋 다 `'dup'` · 스레드 `reply_needed` **그대로** |
| N17 | 분류 기준을 설정에서 끄고/발신자 규칙으로 «사람» 을 강제한 광고 메일 | 0 |
| N18 | 같은 메일이 두 메일함에 도착 | 1 |
| N19 | 자동 회신 뒤 1일 지남 → 응답 없음 cron(`mailFollowUpCron`) 마른 실행 | 그 스레드는 후보 **아님**(outbound 아님) |
| N20 | 상대가 자동 회신에 답함(In-Reply-To=자동 회신 id, References 에 원 메일) | 같은 스레드 · 0통 |
| N21 | 다른 워크스페이스 사람이 PUT 으로 켜기 · 책임자(관리자 아님)가 켜기 | 403 · 403 |

**양성 대조군(검사기가 눈을 뜨고 있는지)**: `decide` 에서 문 하나(예: 11번)를 임시로 빼면 N4·N12 가 빨강으로 뒤집히는지 스크립트 옵션(`--mutate=<코드>`)으로 문마다 확인한다. 뒤집히지 않는 문이 있으면 그 대조군은 그 문을 재지 않는 것이다.

### 10.3 마른 실행(읽기 전용) — 운영 반영 전
`dev-backend/scripts/checks/mail-auto-ack-dryrun.sql|js` — 최근 30일 받은 메일(스레드 첫 메일·inbox)에 `decide()` 를 저장된 값(`triage_headers`·주소·분류)으로 돌려 **«켰다면 나갔을 통수» 와 코드별 분포**, 나갈 뻔한 것의 표본 20건(보낸 주소 도메인·제목 앞 30자)을 낸다. dev DB 먼저, 운영은 /개발시작의 읽기 전용 길로 Irene 지시 때. `uncertain` 통과(§2.2 8번)가 옳은지 이 숫자로 판정한다.

### 10.4 화면 자체 검증
폰·태블릿·데스크탑 세 폭에서 설정 섹션·확인창·스레드 «자동 회신» 줄이 **보이는지**(조상 클리핑·`elementFromPoint`·스크린샷) · ko/en 전환 · `guard-invariants --category=i18n`·`parity` · `npm run build` EXIT 0.

---

## 11. Fable 완료 검증(kind=gate) 때 볼 것

1. 설계 밖 변경 0 — `git diff` 범위가 §12 파일 목록 안인가. `email_threads`/`email_messages` 를 쓰는 줄이 `mailAutoAck.js` 에 **없는가**(grep).
2. 안전장치 11개 ↔ §2.2 코드 ↔ §10.2 대조군이 1:1 로 닫혔는가. 문마다 `--mutate` 양성 대조 결과.
3. 고리(N12) · 일괄 수집 0통(N3) · 같은 상대 2통째 0통(N1) · 동시 도착(N13) 숫자.
4. `reply_needed`·응답 없음 cron·배지 불변(P2·N16·N19) — 값 비교로.
5. 보낸편지함 사본 세 갈래(N16) — 특히 ③ 폴백이 **사람이 보낸 진짜 메일**을 `'dup'` 으로 삼키지 않는지(같은 제목·같은 받는 사람·2분 안의 사람 답장은 장부에 행이 없으면 안 걸린다 — 반례 1건).
6. `sendMail` 헤더 허용 목록 — 기존 호출부 동작 불변, 허용 밖 키 차단.
7. 받는 곳 판정(D3) 반례: 구글 그룹·발송 대행(VERP)·문의 폼(Reply-To) 원문 3종이 0통인가.
8. 권한(N21)·멀티테넌트(`business_id` 조건이 장부 모든 조회에) · 감사 로그 3종 · 관리 권한 없는 사람 응답에 문구가 안 실리는가.
9. 마른 실행 숫자(§10.3)와 `uncertain` 판단.
10. 마이그레이션 멱등(두 번 실행) · 배포 슬롯 · 운영 `.env` 에 `MAIL_AUTO_ACK_DISABLED` 가 필요 없는 기본값(미설정 = 동작, 메일함은 전부 기본 꺼짐)인가.
11. 규칙 문장 4곳(§9)이 실제로 들어갔는가.

---

## 12. 작업 순서 (구현 방 — Irene 승인 뒤)

1. **DB**: `scripts/migrate-mail-auto-ack.js` → 모델 `EmailAccount` 칸 · `MailAutoAck` · 배포 슬롯 · `db-schema.md`.
2. **발송 통로**: `emailSend.sendMail` `headers`(허용 목록) + 단위 대조.
3. **판정·기록**: `services/mailAutoAck.js`(`factsFromIngest`·`decide`·`claim`·`buildOutgoing`·`onInbound`·`isOwnAckCopy`·상수) — 이 시점에 `scripts/checks/mail-auto-ack.js` 의 순수 술어 대조군부터.
4. **연결**: `emailImapCron.ingestMessage` 두 곳(§3 호출 · §6 사본 문) + 장부 정리(스레드·메일함·워크스페이스 삭제 경로).
5. **알림·감사**: 자동 꺼짐 알림(기존 notify) · 감사 3종.
6. **API**: PUT 칸·검증·직렬화(§7.1) · 스레드 상세 `auto_acks`(§7.2).
7. **화면**: `MailAutoAckSection` · 메일함 카드 배지 · Q mail 메일함 표시 · 스레드 한 줄 · i18n ko/en.
8. **규칙 박제**(§9) — 같은 커밋 묶음.
9. **자체 검증**: §10.2 전부 + `--mutate` + §10.3 dev 마른 실행 + §10.4 + `health-check`·`guard-invariants`·`e2e --suite tenant`·`npm run build`.
10. **`/fable-검증`**(gate 1회 — §11 을 사실로 넘긴다) → PASS 뒤 «운영 반영: 다음 배포 때».

커밋은 1~2 / 3~5 / 6 / 7 / 8 로 나눠도 되지만 **3·4 는 한 커밋**(판정 없이 호출만, 또는 사본 문 없이 발송만 있는 상태를 남기지 않는다).

## 13. 확인 못 한 것 (구현 방이 실측 — 결과가 다르면 설계로 되돌린다)
- IMAP fetch 가 INTERNALDATE(`r.attributes.date`)를 주는지 — 안 주면 `arrivedAt` 은 Date 헤더뿐이고, 그 경우 `stale` 창을 그대로 둘지 Fable 에 한 번 묻지 말고 **Date 헤더 + «수집 시각과 2시간 넘게 차이 나면 안 보냄»** 으로 간다(이미 정한 대체).
- `email_messages` 가 지워지는 경로(스레드 영구 삭제·메일함 삭제·워크스페이스 삭제)의 정확한 자리.
- 사람 답장의 «Re: 제목» 만드는 함수 이름 · 기존 notify 함수 이름 · Q mail 메일함 목록이 그려지는 컴포넌트.
- 업체별 보낸편지함 사본이 `X-PlanQ-Auto-Ack` 를 지키는지(운영 실발송 1통 때).
- 운영에서 «사람 첫 메일» 의 `open`/`uncertain` 비율(§10.3).

## 14. 나중 (이 설계에 없음)
- 부재중 자동응답(기간·종료일) · AI 미리 초안 — `docs/MAIL_AUTOREPLY_REVIEW.md` 에 판정만 있다. 따로 설계.

## 설계에 없는 것은 더하지 않는다
문구 치환 변수(이름·접수 번호) · 제목 편집 · HTML 문구·첨부 · 업무 시간대별 문구 · 상대별 예외 목록 · 워크스페이스 일괄 켜기 · 상한·빈도 설정 화면 · 자동 다시 켜기 · 고객 포털/게스트/AI 에이전트 표면 · Gmail 설정 읽기 · 자동 회신을 `email_messages` 에 넣는 것 — **전부 이번 범위가 아니다.** 필요해 보이면 구현하지 말고 보고에 한 줄로 남긴다. §2.2 표와 `LIMITS` 값은 구현 방이 바꾸지 않는다.
