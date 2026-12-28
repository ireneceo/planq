# 고객 안내 메일 — 설계 (2026-12-28 · Fable 설계 · DESIGN-READY)

> 요청: Irene «워크스페이스에서 공식메일 … 고객에게 공지나 안내를 공식 안내폼메일로» → 검토(`docs/CLIENT_NOTICE_MAIL_REVIEW.md`) 뒤 «권고대로 진행» = **거래 안내만, 작게**. D56(광고 안 보냄) 그대로.
> 이 문서는 설계만이다. 코드 0줄. 구현자는 여기 없는 것을 더하지 않는다(§10 «뺀 것»).
> 구현할 때 `docs/DECISIONS.md` 에 한 줄 더한다: «고객 안내 메일 = 거래 안내만 · 대표·관리자 · 수신 거부는 워크스페이스×주소 · 플랫폼 하루 상한».

## 0. 한눈에

| 항목 | 결정 |
|---|---|
| 무엇 | 대표·관리자가 자기 고객 여러 명에게 **한 사람에 한 통씩** 안내폼 메일(글 + 버튼 최대 2개) |
| 여는 곳 | Q sale 고객 탭 머리줄 [안내 메일] 하나 |
| 표 | 3개 — `client_notices` · `client_notice_recipients` · `client_notice_optouts` |
| 발송 | DB 대기줄 + 작업자 1개(3초에 1통). **두 번 보내느니 안 보낸다**(at-most-once) |
| 한도 | 회당 100명 · 워크스페이스 24시간 150통 · 요금제별 월 · 플랫폼 24시간 250통 · 전체 메일 400통이면 멈춤 |
| 버튼 | 문서(공유 링크) · 프로젝트(로그인해서 열기) · 직접 적은 https 주소 |
| 수신 거부 | 워크스페이스 × 주소. 안내 메일에만 적용. 청구·서명·초대·설문은 영향 없음 |
| 홍보 | AI 지시 + 단어 감지 시 확인 칸 필수(막지는 않음) + 감사 기록 |
| 머리글 | 자동발송 표식 3개 **유지** + `List-Unsubscribe` 2개 추가 |

## 1. 표 · 상태 · 중복 없이 이어 보내기

### 1.1 `client_notices` (안내 1건)
| 칸 | 형 | 비고 |
|---|---|---|
| id | INT PK | |
| business_id | INT NOT NULL | |
| created_by | INT NOT NULL | |
| idempotency_key | VARCHAR(64) NOT NULL **UNIQUE** | 화면이 창을 열 때 만든 UUID — 두 번 눌러도 1건(같은 키면 기존 건을 200 으로 돌려줌) |
| subject | VARCHAR(120) NOT NULL | |
| body | TEXT NOT NULL | 서식 없는 글 ≤ 3000자 |
| buttons | JSON NOT NULL | `[]` 또는 최대 2개 `{kind:'post'|'project'|'url', label, ref_id?, url?}` — **풀린 주소는 저장하지 않는다**(보낼 때 다시 만든다) · url 종류만 주소 저장 |
| lang | ENUM('ko','en') | 껍데기(푸터·거부 줄) 언어. 보낸 사람이 고름, 기본 = 워크스페이스 `default_language` |
| status | ENUM('sending','done','stopped') | 아래 1.3 |
| stop_reason | VARCHAR(40) NULL | `send_fail` · `platform_paused` · `expired` |
| recipient_count | INT | |
| promo_flag | TINYINT(1) | 단어 감지 여부(§7) |
| finished_at | DATETIME NULL | |
인덱스: `(business_id, id)`.

### 1.2 `client_notice_recipients` (받는 사람 1명 = 1줄)
| 칸 | 형 | 비고 |
|---|---|---|
| id | INT PK | |
| notice_id · business_id | INT NOT NULL | |
| client_id | INT NULL | 직접 적은 주소면 NULL |
| email | VARCHAR(254) NOT NULL | 보낸 시점 스냅샷 |
| email_norm | VARCHAR(254) NOT NULL | trim + 소문자 |
| display_name | VARCHAR(100) NULL | |
| status | ENUM('queued','sending','sent','failed','unknown','skipped') | |
| reason | VARCHAR(60) NULL | failed/skipped/unknown 사유 코드 |
| attempt | TINYINT NOT NULL DEFAULT 0 | 집을 때 +1. 최대 3 |
| claimed_at · sent_at | DATETIME NULL | |
| email_log_id | INT NULL | |
인덱스: **UNIQUE(notice_id, email_norm)** · `(status, id)` · `(business_id, created_at)` · `(email_norm, claimed_at)`.

### 1.3 `client_notice_optouts` (더 받지 않기)
`id · business_id · email_norm · source ENUM('page','one_click') · created_at · cleared_at NULL` — **UNIQUE(business_id, email_norm)**. 살아 있는 거부 = `cleared_at IS NULL`.

마이그레이션 `dev-backend/scripts/migrate-client-notices.js`(멱등 CREATE TABLE IF NOT EXISTS · 배포 슬롯 PM2 reload 전). `.claude/rules/db-schema.md` 에 3줄.

### 1.4 상태 전이
```
받는 사람:  queued ─집기→ sending ─성공→ sent
                               ├─실패→ failed(reason)
                               └─10분 넘게 그대로→ (email_logs 대조) sent | failed | unknown
           queued ─집을 때 거부됨/6시간 넘음/멈춤→ skipped | failed
           failed·unknown ─[다시 보내기]→ queued (attempt<3 일 때만)
안내:      sending ─queued·sending 줄 0→ done   |  ─연속 실패 3 / 6시간 넘음→ stopped
```
화면 표시(status-values 규칙 — 모르는 값은 값 그대로 보인다): 대기 · 보내는 중 · 보냄 · 실패(사유) · **보냈는지 확인 못 함** · 제외(사유).

### 1.5 작업자 — `services/clientNoticeWorker.js`
`server.js` 에서 3초 간격 `tick()`. 요청 처리 안에서는 **한 통도 보내지 않는다**(surveyIssue 의 «20명 이하면 응답 전에 발송 · 넘으면 setImmediate» 를 베끼지 않는다). 만든 직후 `tick()` 을 한 번 깨울 뿐이다.

한 tick = 최대 1통:
1. 전용 연결에서 `SELECT GET_LOCK('planq_client_notice_send', 0)` — 못 잡으면 끝(다른 인스턴스가 보내는 중). tick 끝에 `RELEASE_LOCK`(같은 연결 — `services/loginRecordPurge.js` 방식).
2. 멈춤 판정(§2.3): 비상 정지 env · 전체 메일 400통 · 직전 집은 시각이 3초 안 → 끝.
3. 청소(매 tick, 싸다):
   - `sending` ∧ `claimed_at < now-10분` → `email_logs`(related_entity_type=`client_notice_recipient`, id, `created_at >= claimed_at`) 최신 1건으로 판정: `sent` → sent · `failed` → failed · `skipped` → 아래 5와 같은 규칙 · **없으면 `unknown`**(reason `interrupted`). 자동으로 다시 보내지 않는다.
   - `queued` ∧ 그 안내 `created_at < now-6시간` → `failed`(reason `expired`), 안내 `stopped/expired`. (오래 꺼졌다 켜진 서버가 어제 안내를 새벽에 보내지 않게.)
4. 집기: 가장 오래된 `queued` 1줄을 고르고 **조건부 UPDATE** `SET status='sending', claimed_at=NOW(), attempt=attempt+1 WHERE id=? AND status='queued'` — `affectedRows===1` 일 때만 진행. **이 한 줄이 중복 방지의 전부다**(잠금은 속도 조절용일 뿐, 없어도 두 번 안 나간다).
5. 집은 뒤 보내기 전 확인: 거부 목록에 있으면 `skipped/opted_out` · 워크스페이스 삭제·차단이면 `skipped/blocked`. 통과하면 메일을 만들어 `deliverClientNotice`(§5.4) 호출 → `sent` | `failed`(reason = `blocked_*`·`smtp`) | 개발서버 `sending_disabled` 는 **sent 로 본다**(surveyIssue 와 같은 규칙 · reason `dev_suppressed` 를 남겨 구별).
6. 연속 실패: 같은 안내에서 reason `smtp` 가 3번 연속 → 그 안내 `stopped/send_fail`, 남은 queued → `failed/stopped`, 플랫폼 관리자에게 종·푸시 1번(`notifyPlatformAdmins`, 메일 아님 — 메일이 고장난 상황이다). SMTP 오류 글에 `quota`·`5.4.5`·`4.5.3` 이 있으면 **작업자 전체를 24시간 멈춘다**(파일이 아니라 DB: 가장 최근 `stopped/send_fail` 안내의 `finished_at` 이 24시간 안이고 그 사유면 2에서 끝).
7. 그 안내에 queued·sending 이 0이면 `done` + `finished_at`.

**보냈는지 모르는 줄(`unknown`)** — SMTP 로 넘긴 뒤 기록 전에 죽은 경우뿐이다. 기계는 손대지 않는다. 화면에서 «보냈는지 확인 못 함 — 다시 보내면 두 번 받을 수 있습니다» 로 보이고, 사람이 골라 [다시 보내기] 할 수 있다(확인창에 그 문장 + 주소).

## 2. 한도

### 2.1 숫자
| 축 | 값 | 넘으면 |
|---|---|---|
| 회당 받는 사람 | 100 (체험 30) | 400 `too_many_recipients {max}` |
| 워크스페이스 24시간 | 150 | 409 `daily_quota {left}` |
| 워크스페이스 월 `client_notice_monthly` | free **0** · starter 100 · basic 300 · pro 1000 · enterprise 3000 · **체험 중이면 요금제와 무관하게 30** | 409 `quota_exceeded {limit,current}` |
| 플랫폼 24시간(안내 메일만) | 250 (env `CLIENT_NOTICE_PLATFORM_24H`) | 409 `platform_busy` — **한 통도 안 만든다** |
| 전체 메일 24시간(로그인 코드 보호) | `email_logs` status='sent' 400 (env `CLIENT_NOTICE_TOTAL_STOP`) | 작업자가 멈춘다. 6시간 안에 풀리면 이어 보내고, 아니면 1.5-3 으로 `failed/expired` |
| 같은 주소로 24시간(플랫폼 전체) | 5통 | 그 줄만 만들 때 `skipped/too_frequent` — 미리보기에 «제외» 로 보임 |
| 속도 | 3초에 1통(플랫폼 전체) | — |
| 사람당 호출 | 보내기·다시 보내기 `perUserDaily('client-notice-send',{perMin:3,perDay:20})` · AI `perUserDaily('client-notice-ai',{perMin:10,perDay:100})` + `plan.can('use_cue',{actionType:'email_compose'})` | 429 |

근거: Gmail 하루 상한을 **체험 계정 500 으로 가정**(계정 종류 미확인). 지금 최고 115통 + 안내 250 = 365 < 400 < 500. 유료 Workspace(2,000)로 확인되면 env 두 개만 올린다 — 코드 숫자를 바꾸지 않는다.

### 2.2 세는 법 (한 함수 `services/clientNoticeQuota.js`)
- 월·24시간 사용량 = 그 기간에 **만든** 받는 사람 줄의 `SUM(GREATEST(attempt,1))`, `skipped` 제외. 대기 중인 줄도 센다(만드는 순간이 예약). 실패·다시 보내기도 센다(재시도로 한도를 돌아가지 않게).
- 플랫폼 250 도 같은 식(전 워크스페이스).
- `plan.can(businessId,'send_client_notice',{count})` 한 문 — `services/plan.js` 에 case 추가, `config/plans.js` 5곳에 `client_notice_monthly`. 체험 판정은 plan.js 의 `inTrial` 을 쓴다.
- 판정은 만들 때 한 트랜잭션에서: `SELECT … FOR UPDATE` 로 그 워크스페이스 `businesses` 행을 잡고 세고 넣는다(동시에 두 번 눌러 한도를 넘지 않게). 플랫폼 250 은 근사(잠그지 않는다 — 넘어도 400 이 받친다).

### 2.3 비상 정지
- env `CLIENT_NOTICE_DISABLED=1` — 만들기 503 `notice_disabled`, 작업자 멈춤(대기 줄은 6시간 뒤 `expired`).
- env `CLIENT_NOTICE_BLOCKED_WS=17,23` — 그 워크스페이스만 403 `notice_blocked`. (칸을 더하지 않는다.)

### 2.4 화면 동작
- 창을 열면 `candidates` 가 준 한도를 받는 사람 칸 아래 한 줄로: «이번 달 12 / 300통 · 오늘 150통까지». 고른 수가 남은 수를 넘으면 [다음] 비활성 + «N명 줄이세요».
- free: 머리줄 버튼은 보이되 창 대신 안내 한 줄 + 요금제 화면 링크. 회신 주소 없음: §8.
- `platform_busy`: «지금은 PlanQ 전체 발송량이 많아 보낼 수 없습니다. 내일 다시 보내 주세요.» — 추가 구매·요금제 문구를 쓰지 않는다(우리 사정이다).
- 보내는 중: 기록 목록이 3초마다 다시 읽어 «32 / 70 보냄». 창을 닫아도 계속 나간다는 문장을 보낸 직후 한 번.

## 3. 프로젝트 버튼

**여는 것 = 앱의 프로젝트 화면 `${APP_URL}/projects/p/<id>`. 로그인한 고객만 열린다. 로그인 없는 링크를 자동으로 만들지 않는다.**

| 질문 | 결정 |
|---|---|
| 조건(서버 판정) | ① 프로젝트가 이 워크스페이스 것 ∧ `status != 'closed'` ∧ 보낸 사람이 `userCanSeeProject` ② **받는 사람 전원**이 `client_id` 가 있고 ③ 각 고객이 `clientAccess.liveProjectLinks({projectId})` 에 `client_id` 로 들어 있음(= 계정이 붙어 있고 보관 아님) |
| 어기면 | 400 `project_button_recipients {not_linked:[client_id…], no_account:[client_id…], direct:[email…]}` — 조용히 빼지 않는다. 화면은 그 사람들을 이름으로 보이고 [이 사람들 빼기] / [버튼 빼기] |
| 직접 적은 주소가 섞임 | 프로젝트 버튼 불가(②). 문서·직접 주소 버튼은 가능 |
| 유출 범위 | 주소가 퍼져도 로그인 문이 막는다 → 0. 받는 사람별 열쇠가 없으므로 메일을 전달해도 열리지 않는다 |
| 계정 없는 고객에게 보이고 싶으면 | 사람이 프로젝트에서 «보기 전용 링크» 를 직접 만들어(기존 고지 그대로) **직접 주소 버튼**에 붙인다. 아래 /g/ 규칙이 받친다 |
| 프로젝트 고르기 | `candidates` 의 projects(보이는 프로젝트만). 프로젝트를 고르면 «받는 사람 채우기» 와 같은 목록을 쓰므로 «이 프로젝트 고객으로 채우기 → 버튼도 이 프로젝트» 가 한 번에 맞는다 |

**직접 주소가 우리 게스트 링크(`<APP_URL 호스트>/g/<token>`)일 때** — 서버가 `resolveGuestToken` 으로 풀어 본다: 못 풀거나 다른 워크스페이스면 400 `guest_link_invalid` · scope 가 `project_view`·`workspace` 가 아니고(= 고객 한 사람의 방이 달린 링크) 받는 사람이 2명 이상이면 400 `guest_link_personal`. 한 고객의 대화 링크를 여럿에게 뿌리는 사고를 막는다.

## 4. 문서 버튼

대상은 **문서(posts)만**. 파일·업무·청구서·일정은 1차에 없다.

서버 판정(만들기·미리보기 같은 함수 `resolveButton`):
1. `post.business_id === businessId` ∧ `deleted_at` 없음
2. `postAccess.canSharePost(req.user, post)` — 아니면 403 `post_forbidden`
3. `shareOpenable.shareOpenReason('post', post) === null`(security_level 을 꼭 읽는다) — 아니면 409 `post_not_openable {reason}` (`no_token`·`expired`·`security_blocked`·`not_published`)
4. 주소 = `${APP_URL}/public/posts/${share_token}` — 작업자가 보낼 때 다시 읽어 만든다(저장하지 않는다). 그때 3이 닫혔으면 그 줄 `failed/link_closed`.

**공유 링크 자동 발급 = 하지 않는다. 사람이 누르게 한다.** 고르기 목록에서 공유 링크가 없는 문서는 «공유 링크 없음» 으로 보이고, 고르면 그 자리에서 묻는다: «이 문서의 공유 링크를 만듭니다. 링크를 가진 사람은 누구나 이 문서를 볼 수 있습니다. [링크 만들고 넣기] [취소]» → 기존 `POST /api/posts/:id/share` 를 그대로 부른다(권한·보안등급·감사가 그 문 한 곳). 안내 메일 서버 코드는 `share_token` 을 만들지 않는다.

미리보기에 같이 보일 것: 만료일이 있으면 «이 링크는 M월 D일까지 열립니다» · 비밀번호가 걸렸으면 «비밀번호가 걸린 문서입니다 — 비밀번호는 메일에 실리지 않습니다». 보안등급(internal·confidential) 문서는 고르기 목록에서 비활성 + 이유.

## 5. 더 받지 않기

| 항목 | 결정 |
|---|---|
| 범위 | **워크스페이스 × 주소**(email_norm). 고객 행이 아니라 주소 — 직접 적은 주소도 같다 |
| 영향 | **안내 메일만.** 청구·독촉·증빙·서명·초대·문서 공유·상담 예약·설문은 이 표를 읽지 않는다. `clients.survey_opt_out_at` 은 계속 안 쓴다(건드리지 않는다) |
| 열쇠 | 저장하지 않는 파생값: `b64url(recipient_id) + '.' + HMAC_SHA256(key, 'unsub:'+recipient_id+':'+email_norm)` 앞 32 hex. key = `HMAC(GUEST_LINK_SECRET, 'client-notice-unsub-v1')`. 시크릿이 없으면 **만들기 500 `notice_secret_missing`**(거부 링크 없는 메일은 안 나간다). 만료 없음 |
| 메일 본문 | 본문 맨 아래 한 줄(새 모듈이 그린다 — `emailFooter` 는 안 고친다): «{워크스페이스}의 안내 메일을 더 받지 않으려면 [여기]» → `${APP_URL}/notice/stop/<token>` |
| 스캐너의 GET 자동 클릭 | **GET 은 아무것도 바꾸지 않는다.** 화면이 뜨고 [더 받지 않기] 단추를 눌러야 POST |
| 머리글 | `List-Unsubscribe: <${APP_URL}/api/notice-optout/<token>/one-click>` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`(RFC 8058 — POST 만 받는다). mailto 는 안 넣는다(noreply) |
| 해제 | **받는 사람만** — 같은 화면의 [다시 받기](같은 열쇠 POST). 워크스페이스 직원은 풀 수 없다(풀 수 있으면 거부가 아니다) |
| 직원 화면 | 받는 사람 고르기에서 그 고객 줄 비활성 + «수신 거부». 직접 적은 주소가 거부 목록이면 400 `recipient_opted_out {emails}`(화면이 빼라고 안내) |
| 대기 중 거부 | 작업자가 집은 뒤 다시 본다(1.5-5) → `skipped/opted_out` |

### 5.1 무인증 API — `routes/client_notice_public.js` (마운트 `/api/notice-optout`)
| | 동작 |
|---|---|
| `GET /:token` | `{ workspace_name, email_masked, stopped: bool }` — 다른 것 없음. `no-store` |
| `POST /:token` `{action:'stop'|'resume'}` | optouts upsert(`cleared_at` NULL / NOW). 멱등 |
| `POST /:token/one-click` | 본문 무시, stop 과 같음. 200 빈 응답 |
- 열쇠가 틀림·받는 사람 줄 없음·워크스페이스 삭제(`deleted_at`) → **전부 같은 404 `not_found`**. HMAC 비교는 `crypto.timingSafeEqual`.
- 한도: IP 당 분 20 · 시간 100(`express-rate-limit`, guest_subscribe 방식).
- 감사: AuditLog 가 아니라 표 자체가 원장(`source`·시각). 주소 원문을 로그에 찍지 않는다.

### 5.2 화면 `/notice/stop/:token` (로그인 밖 · `pages/Public/NoticeStopPage.tsx`)
워크스페이스 이름 · 가린 주소 · 단추 하나([더 받지 않기] ↔ [다시 받기]) · 결과 한 줄. ko/en(브라우저 언어). 입력이 없는 화면이라 `usePublicRevalidate` 는 붙이지 않는다. `noindex`.

### 5.3 머리글 — 자동발송 표식을 사람이 쓴 안내에도 붙이는가 → **붙인다**
`Auto-Submitted: auto-generated` · `X-Auto-Response-Suppress: All` · `X-PlanQ-Notice: client_notice` 그대로.
- 한 번에 여럿에게 가는 메일이다 — 부재중 자동응답 수십 통이 회신 주소로 몰리는 것을 막는다.
- 받는 쪽이 PlanQ Q mail 이면 «답변 필요» 로 오르지 않고 PlanQ 알림으로 분류된다 — 발신 주소가 noreply@planq.kr 인 메일에 맞는 분류다.
- `humanReply`(표식 빼기)는 1:1 직접 회신 전용으로 남긴다. 넓히지 않는다. 사람이 답장하는 길은 Reply-To 다.

### 5.4 `emailService.js` 에 더하는 것 — 이것뿐
`deliverEmail` 의 `internal` 에 `listUnsubscribeUrl`(문자열) 하나를 더 받아 위 두 머리글만 추가하고, `deliverClientNotice(opts, url)` 를 export(`{status,error}` 반환, template 고정 `client_notice`). 임의 머리글을 받는 인자를 열지 않는다. HTML 은 새 파일 `services/clientNoticeMail.js` 가 `emailWrap`·`escapeHtml` 로 만든다(`ctaButton`·`fallbackLink` 를 쓰려면 export 2개 추가).

## 6. 피싱·스팸 악용 막기

| 장치 | 내용 |
|---|---|
| 누가 | 대표·관리자만(§8). 유료·체험 워크스페이스만(free 0) |
| 직접 주소 입력 | **유료(체험 아님)만.** 체험 = 등록된 고객에게만 → 400 `direct_not_allowed`. 화면은 체험이면 주소 붙여넣기 칸을 그리지 않고 이유 한 줄 |
| 주소 검증 | `clientContact.cleanEmail` + `emailBlockReason`(만들 때 미리 — 막힐 주소는 400 `invalid_email`) |
| 직접 주소(URL) 규칙 `services/clientNoticeUrl.js` | `new URL` 로 풀고: `https:` 만 · 사용자정보(`user@`) 없음 · 포트 없음(또는 443) · 호스트에 점 있음 · IP 글자·`localhost` 거절 · 길이 ≤ 500 · 제어문자·공백 없음 → 아니면 400 `button_url_invalid` |
| 버튼 문구 | ≤ 30자 · 주소처럼 보이면 거절(`/^https?:|www\.|\.[a-z]{2,}(\/|$)/i`) 400 `button_label_looks_like_url` — 문구로 다른 주소인 척 못 하게 |
| 가는 곳 표시 | 직접 주소 버튼 바로 아래 메일에 **호스트를 글자로**: «연결: example.com» (punycode 는 풀지 않고 그대로 — `xn--` 가 보이는 쪽이 정직하다). 문서·프로젝트 버튼은 «{워크스페이스} 문서 / 프로젝트» |
| 본문 | 글자만. `escapeHtml` + `white-space:pre-wrap`. HTML·이미지·첨부 없음. 우리가 주소를 링크로 바꾸지 않는다 |
| 제목 | ≤ 120자 · 제어문자 제거 · 접두어 없음 · `[PlanQ]`·`PlanQ` 로 시작하면 400 `subject_reserved`(플랫폼 공지인 척 방지) |
| 보낸 사람 | `workspaceSender` 그대로(이름 = 워크스페이스, 주소 noreply). 푸터 «{워크스페이스}에서 보낸 메일 · PlanQ 로 발송» 그대로 |
| 양 | §2 전부 + 같은 주소 5통 |
| 끄기 | §2.3 env 두 개 |
| 못 막는 것(적어 둔다) | 반송(bounce)은 noreply 함으로 가서 우리가 모른다 · 유료 워크스페이스가 작정하고 속이는 글. 후자는 감사 기록(§8)과 워크스페이스 차단으로 사후 대응 |

## 7. 홍보 문구

막지 않고 **걸러서 확인받는다.**
1. **안내**: 내용 단계 위에 한 줄 «일정·변경·이용 방법 같은 안내만 보낼 수 있습니다. 할인·이벤트·구매 권유는 넣을 수 없습니다.» (ko/en)
2. **AI 지시**: 권유·혜택·기한 압박·가격 제안 문장을 쓰지 않는다. 지시가 홍보를 요구하면 그 부분을 빼고 쓰고 응답에 `promo_removed:true` → 화면 «홍보 문장은 빼고 썼습니다».
3. **기계 감지**(`services/clientNoticePromo.js` — 서버 한 곳, 화면에 목록을 두지 않는다): 제목+본문+버튼 문구에서 단어 목록(할인·특가·쿠폰·프로모션·이벤트·무료 증정·사은품·% 할인·선착순·지금 구매·sale·discount·coupon·promo·% off·limited time·buy now)을 찾는다 → `preview` 응답 `promo:{flag, words}`.
   - flag 면 확인창에 노란 상자 «이 단어가 들어 있습니다: … 홍보·권유 메일은 보낼 수 없습니다» + **체크 칸 필수** «홍보가 아닌 거래 안내입니다». 서버도 다시 계산해 `promo_ack !== true` 면 400 `promo_ack_required`.
   - flag 아니면 체크 칸을 그리지 않는다(늘 있는 칸은 아무도 안 읽는다).
   - 감사 기록에 `promo_flag`·`promo_words` 를 남긴다.
4. 단어 목록을 바꾸는 것은 판정 조건 변경 — Fable `decision` 으로.

막지 않는 까닭: «행사 일정 변경», «할인 기간 종료 안내» 같은 거래 안내가 걸린다. 법 해석(KISA 안내서 원문)은 **여전히 확인 못 함** — D56 을 지키는 한 이 설계는 원문과 무관하게 선다.

## 8. 권한 · 감사 · 회신 주소 · 언어

- **권한**: `authenticateToken` + `checkBusinessAccess` + `requireMenu('qsale','write')` + **역할 owner·admin**(`platformRole` 규칙대로 — 직접 비교를 새로 쓰지 않고 기존 대표·관리자 술어). 멤버·고객 403. 화면 버튼도 같은 조건일 때만 그린다(`/me` 의 역할). AI 앱(`services/agent/registry.js`)에는 **넣지 않는다**.
- **볼 수 있는 고객**: 대표·관리자는 워크스페이스 고객 전부(보관 제외) — `survey_manage` candidates 와 같은 식. 그 코드를 `services/recipientCandidates.js` 로 빼서 설문·안내가 같이 쓴다. `resolveRecipients` 도 `services/recipientResolve.js` 로 옮겨 같이 쓴다(surveyIssue 는 re-export — 두 벌 금지).
- **감사**: `client_notice.send`(notice_id · 받는 사람 수 · 직접 주소 수 · 버튼 종류 · promo_flag/words) · `client_notice.resend`(수). 주소 목록·본문은 감사에 싣지 않는다(표에 있다). EmailLog: template `client_notice` · related `client_notice_recipient`/줄 id · initiated_by.
- **회신 주소**: `workspaceSender(biz).replyTo` 가 없으면 **보낼 수 없다** — 409 `reply_to_required`. 화면은 창 맨 위에 «고객이 답장할 주소가 없습니다. [회신 주소 설정]» 을 보이고 [다음] 비활성. (없이 나가면 푸터가 «발신 전용» 이 되고 고객 답장이 사라진다.)
- **언어**: 안내 1건 = 언어 하나(`lang`). 본문은 쓴 그대로이므로 받는 사람마다 껍데기 언어를 바꾸지 않는다(영어 틀에 한글 본문이 된다). 창에 한국어/English 고르기, AI 도 그 언어로. 거부 화면만 브라우저 언어.

## 9. API (인증) — `routes/client_notices.js`, 마운트 `/api/client-notices`

공통 미들웨어 = §8. 검증은 **한 함수 `clientNotice.validateDraft(req.user, businessId, body)`** — preview·만들기가 같이 부른다(미리보기에서 통과한 것이 보내기에서 떨어지지 않게).

| 메서드·경로 | 본문 → 응답 |
|---|---|
| `GET /:businessId/candidates?project_id=` | `{clients:[{id,name,company,email,has_account,opted_out}], projects:[{id,name}], quota:{month_limit,month_used,day_left,per_send_max,platform_ok}, direct_allowed, sender:{from_name,reply_to}, blocked:null|'free'|'reply_to'|'disabled'}` |
| `POST /:businessId/ai-draft` | `{instruction≤1000, lang, current?:{subject,body}}` → `{subject, body, button_label?, promo_removed}` — 저장 없음 |
| `POST /:businessId/preview` | 만들기와 같은 본문 → `{html, subject, recipients:[{email,name,client_id}], excluded:[{email,reason}], buttons:[{label,kind,shows}], promo:{flag,words}, notes:[…]}` — `html` 은 **작업자가 쓰는 것과 같은 함수**로 만든 실제 메일(거부 열쇠 자리만 견본) |
| `POST /:businessId` | `{idempotency_key, subject, body, lang, buttons, client_ids, emails, promo_ack}` → 201 `{notice}` (같은 키 재요청 200) |
| `GET /:businessId` | 보낸 기록(최신 먼저, `parsePagination` 기본 50) `{id,subject,status,stop_reason,created_at,created_by_name,counts:{total,sent,failed,unknown,skipped,queued}}` |
| `GET /:businessId/:id` | 위 + `body,buttons,lang,recipients:[{id,email,display_name,status,reason,sent_at}]` |
| `POST /:businessId/:id/resend` | `{recipient_ids?}` — 없으면 `failed` 전부. `unknown` 은 **id 로 고른 것만**. `attempt<3` · 한도·거부·회신 주소 다시 판정 → 줄을 `queued` 로 |

AI: `cue_orchestrator.generateEmailComposeDraft` 를 **고치지 않고** 옆에 `generateClientNoticeDraft` 를 둔다(같은 골격·`ctx` 필수 — `{businessId,userId}` · 제목/본문/버튼 문구를 JSON 으로 · §7-2 지시 · 맺음 이름·서명 없음 · 모르는 값은 «( )»). 주소·사람 이름은 프롬프트에 넣지 않는다.

오류 code 는 전부 영어 code — 화면이 i18n(`clientNotice` 네임스페이스 새로, ko/en, `i18n.ts` ns 등록)으로 그린다.

## 10. 화면

- **여는 곳**: `SalePage.tsx` 고객 탭 머리줄, [고객 추가] 왼쪽에 [안내 메일](`HeaderCta` 보조 모양 · 폰은 아이콘만 · `data-testid="sale-notice-mail"`). 대표·관리자만.
- **창** `components/ClientNotice/ClientNoticeModal.tsx`(기존 큰 모달 껍데기 — `ui-overlays.md`·`ui-components.md` 를 먼저 읽고 `SurveySendModal` 의 받는 사람 고르기 조각을 **공용으로 빼서** 같이 쓴다). 탭 2개: **새 안내** / **보낸 기록**.
- 새 안내 3단계:
  1. 받는 사람 — 고객 목록(검색·전체 선택·«프로젝트 고객으로 채우기») + (유료만) 주소 붙여넣기. 주소 없는 고객·수신 거부 고객은 비활성 + 이유. 아래 한도 줄.
  2. 내용 — «AI 에게 부탁»(한 줄 입력 → 제목·본문·버튼 문구 채움, 다시 부탁하면 지금 글을 고침) · 제목 · 본문 · 버튼 [+ 추가](문서 / 프로젝트 / 직접 주소) 최대 2 · 언어. 입력 초안은 `ui-forms.md` 의 기존 초안 장치로(서버 저장 없음).
  3. 미리보기 — 실제 메일 HTML(iframe `sandbox`, 스크립트 없음) + **보낼 주소 전부**(접지 않는 목록, 100명이어도 스크롤로 전부) + 제외된 사람과 이유 + §4·§7 안내. [보내기] → `ConfirmDialog`: «N명에게 한 통씩 보냅니다 — a@…, b@… 외 N-2명(위 목록 전부)» + (flag 면) 체크 칸. D4 충족: 주소는 3단계 목록이 전부 보이고 확인창은 수와 앞 주소를 다시 적는다.
- 보낸 기록: 줄을 누르면 받는 사람별 상태 · [실패만 다시 보내기](확인창에 주소) · `unknown` 은 줄마다 따로.
- 3폭(폰·태블릿·데스크탑). alert/toast.success/confirm 금지 그대로.

## 11. 1차에서 뺀 것 (만들지 않는다)

예약 발송 · 안내문 저장/양식 · 첨부 · 이미지·서식 글 · 열람·클릭 추적 · 받는 사람 이름 넣기(개인화) · 참조/숨은참조 · 엑셀 주소 올리기 · 프로젝트 화면에서 여는 문 · 파일·업무·청구서·일정 버튼 · 로그인 없는 프로젝트 링크 자동 발급 · 공유 링크 자동 발급 · 연결된 Q mail 계정으로 보내기 · 멤버 발송 · AI 앱(외부) 도구 · 설문 수신 거부 연결 · 직원이 거부를 푸는 길 · 반송 처리 · 야간 금지(거래 안내라 두지 않는다) · 소켓 실시간(3초 다시 읽기로 족하다) · 받는 사람별 언어.

## 12. 구현 뒤 자체 검증 (`dev-backend/scripts/check-client-notice.js` — 시험 ws 6 · 만든 것은 지운다 · AI 호출 0)

개발서버는 발송이 꺼져 있다 → `email_logs` skipped 행 + 만든 HTML + 줄 상태로 판정한다. 실제 도착은 «확인 못 함» 으로 보고한다.

**발송·중복**
1. 고객 3명(주소 없는 1명 포함) → 400 `client_no_email`; 2명으로 → 줄 2 · email_logs 2 · 서로의 주소가 HTML·머리글에 없음.
2. 같은 `idempotency_key` 두 번(동시 `Promise.all`) → 안내 1건 · 줄 수 그대로.
3. **대조군(중복)**: `tick()` 을 동시에 5번 → 한 줄당 email_logs 1건. 집기 UPDATE 의 `AND status='queued'` 를 뺀 사본으로 돌리면 2건 이상이 되는지(검사가 살아 있음을 증명).
4. 줄을 `sending`·`claimed_at=15분 전` 으로 박고 tick → 로그 없음 = `unknown`(다시 안 나감) / `sent` 로그 심어 둠 = `sent` / tick 10번 더 돌려도 email_logs 증가 0.
5. 안내 `created_at` 7시간 전 + queued → `failed/expired` · `stopped`.
6. 보내는 함수를 3번 연속 던지게(주입) → `stopped/send_fail` · 남은 줄 `failed/stopped` · 그 뒤 tick 발송 0.
7. `unknown`·`failed` 다시 보내기 → queued → sent · attempt 3 뒤 409.

**한도**
8. 월 한도 = 사용량+1 로 맞추고 2명 → 409 `quota_exceeded`, 줄 0. 1명은 201.
9. 체험 워크스페이스: 31명 400 · 직접 주소 400 `direct_not_allowed`. free: 403/409 + 줄 0.
10. env 플랫폼 상한을 1 로 → 2명 409 `platform_busy`, **줄 0**(부분 발송 없음). 전체 400 상한을 0 으로 → tick 발송 0, 줄 queued 유지.
11. 같은 주소 6번째 → `skipped/too_frequent`.

**권한·격리**
12. member 403 · client 403 · 다른 워크스페이스 고객 id 400 `client_not_in_workspace` · 남의 `:businessId` 403 · 남의 안내 `:id` 404.
13. 응답 원문에 거부 열쇠·`share_token` 문자열 없음(목록·상세·preview 의 JSON 부분).

**버튼**
14. 주소 규칙 표: `javascript:` · `http://` · `https://user@x.com` · `https://127.0.0.1` · `https://x.com:8443` · 501자 → 전부 400; `https://example.com/a?b=c` 통과. 문구 `www.bank.com` 400.
15. HTML: 버튼 `href` 가 이스케이프됨(`"><img` 넣어 보고 태그가 안 생김) · 직접 주소 아래 호스트 글자 있음 · 본문에 `<b>` 넣으면 글자로 나옴.
16. 문서: 보안등급 internal 409 `security_blocked` · 공유 링크 없음 409 `no_token`(**그리고 `share_token` 이 여전히 NULL** — 자동 발급 안 함) · 못 읽는 L1 문서 403 · 만든 뒤 등급을 올리고 tick → `failed/link_closed`.
17. 프로젝트: 그 프로젝트 고객 아님 / 계정 없음 / 직접 주소 섞임 → 400 과 각 목록 · 전원 연결이면 href = `/projects/p/<id>` · 닫힌 프로젝트 400.
18. `/g/` 링크: 고객 방 링크 + 2명 400 `guest_link_personal` · 1명 통과 · `project_view` 통과 · 다른 워크스페이스 것 400.

**수신 거부**
19. `GET /api/notice-optout/<token>` 10번 → optouts 0줄(**스캐너 대조군**). POST stop → 1줄 · candidates `opted_out:true` · 그 주소 만들기 400 · 대기 중이던 줄 tick → `skipped/opted_out`. resume → 다시 보내짐.
20. one-click POST → 거부됨. 열쇠 한 글자 바꿈·없는 줄·삭제된 워크스페이스 → **본문까지 같은 404**.
21. 거부 뒤에도 그 고객에게 설문 보내기(`POST /api/surveys/…/issues`)는 그대로 201 — 다른 메일에 영향 없음.
22. 메일 머리글(보내는 함수에 넘긴 값을 가로채 확인): `List-Unsubscribe`·`List-Unsubscribe-Post`·`Auto-Submitted`·`X-PlanQ-Notice: client_notice` 있음 · Reply-To = 워크스페이스 회신 주소. 다른 템플릿(설문) 메일에는 `List-Unsubscribe` **없음**.

**홍보·회신**
23. 본문 «30% 할인» → preview `promo.flag` · ack 없이 400 · ack 로 201 · 감사에 words. 평범한 글은 flag false(대조군).
24. 회신 주소 비움 → 409 `reply_to_required`.

**화면**(`scripts/e2e` 새 suite `clientnotice`, 3폭, `timeout -k`)
25. 버튼이 owner 에게 보이고 member 에게 없음 · 창 3단계 진행 · 미리보기 목록의 주소 수 = 고른 수(`elementFromPoint` 로 실제 보임) · 확인창에 주소 글자 · 보낸 기록 숫자 = DB.
26. `/notice/stop/<token>` 3폭 · 단추 누르기 전 DB 0 → 누른 뒤 1.

**가드**: `npm run build` · `guard-invariants`(i18n·parity·duproute·aiowner·platformrole) · `health-check --category=secrets` · `--suite tenant` · 기존 설문 회귀(공용으로 뺀 `recipientResolve` 가 설문을 안 깼는지).

## 13. 완료 검증에서 Fable 이 볼 것 (`/fable-검증` · 외부 발송 + 무인증 주소 + 새 표)

1. 집기 UPDATE 가 실제로 조건부이고, 보내는 호출이 그 뒤에만 있는가 — 요청 처리 경로에 발송 호출 0.
2. `unknown` 을 기계가 다시 큐에 넣는 길이 없는가(grep `status: 'queued'` 쓰는 곳 = 만들기·resend 둘뿐).
3. 전체 400 멈춤이 **로그인 코드 발송과 같은 `email_logs`** 를 세는가, 플랫폼 상한에서 부분 발송이 없는가.
4. 무인증 3개 주소: GET 무변경 · 같은 404 · 응답 키 3개 · 열쇠 비교 방식.
5. `emailService.js` diff 가 §5.4 범위인가(임의 머리글 인자 없음 · 다른 템플릿 머리글 불변).
6. 버튼 주소가 저장값이 아니라 보낼 때 다시 풀리는가 · `share_token`·게스트 링크를 이 기능이 만들지 않는가.
7. preview 와 만들기가 같은 `validateDraft` 인가 · preview HTML 과 실제 HTML 이 같은 함수인가.
8. 설문 코드가 공용 함수로 옮겨진 뒤 동작이 같은가(두 벌 0).
9. §12 의 대조군 3개(중복·스캐너 GET·홍보 평문)가 실제로 뒤집히는가.
10. §11 에 없는 것이 더 들어오지 않았는가.

## 14. 구현 순서 (한 방에 다 못 하면 단계로)
① 마이그레이션·모델 3 + 공용 빼기(recipientResolve/Candidates, 설문 회귀) → ② 검증·한도·메일 만들기·작업자·API + check 스크립트 → ③ 무인증 거부 3주소 + 화면 → ④ 창·기록 화면·i18n·e2e → `/fable-검증`. 운영 반영 전 Irene 이 정할 것 없음. **운영에서 확인할 사실 1개**(막지 않음): 발송 Gmail 계정이 유료 Workspace 인지 — 맞으면 env 상한을 올릴 수 있다.
