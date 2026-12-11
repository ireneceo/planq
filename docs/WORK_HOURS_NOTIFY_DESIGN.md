# 근무 시간 맞춤 알림 · 긴급 예외 — 설계 (2026-12-11 · [Fable] design)

> Irene 2026-12-11: *«근무일 설정에 맞게만 알림이 가게 하는 기능설정을 만들자. 개개인이 원하는 설정으로, 요청자가 긴급업무를 보낼 땐 알림 가기»*
> 사실 묶음: `docs/for-fable/work-hours-notify-facts.md` (코드로 다시 확인함 — `routes/notifications.js` notify 118~381행 · 두 재알림 크론 · 근태 일정 · 휴일 · 휴가)
> 판정: **DESIGN-READY** — 아래 §9 의 기본 결정은 권고대로 진행하고, Irene 이 바꾸고 싶으면 말하면 된다(전부 나중에 바꿀 수 있는 것).

## 0. 한 줄 요약

사람마다 «알림 받는 시간»(요일별 시간 + 시간대)을 켜 두면, 그 밖의 시간·휴일·휴가에는 **푸시·메일·메신저·앱 안 카드/소리를 멈추고 종(알림 목록)에만 쌓는다.**
다시 근무가 시작되면 **요약 푸시 1번 + 요약 메일 1통**으로 알려 준다. **긴급 업무요청 · 내 일정 시작 알림 · 결제/잠금 안내**는 언제든 바로 간다.
켜지 않은 사람은 지금과 한 글자도 다르지 않다.

## 1. 결정 (설계 질문 1~5)

### 1-1. 무엇이 «내 알림 시간» 의 정본인가 → **알림 전용 개인 설정(새 표), 처음 값만 근무 일정에서 가져온다**
- 근태 근무 일정(`attendance_schedules`)을 **그대로 쓰지 않는다.** 이유(코드 확인):
  ① 사람별 일정은 대표·관리자만 바꾼다(`routes/attendance_schedule.js`) — «개개인이 원하는 설정» 이 안 된다
  ② 행이 없으면 유연 근무라 시간 정보가 없다(대부분의 워크스페이스) ③ 저장이 «내일부터» 만 된다 ④ 근태 판정과 알림을 묶으면 한쪽을 바꿀 때 다른 쪽이 조용히 바뀐다.
- 대신 설정 화면을 처음 열 때 **추천값**을 채워 준다: 내 근태 고정 일정(`resolveSchedule` 이 `fixed`) → 없으면 워크스페이스 `work_hours`(`booking.workHoursOf`) → 없으면 월~금 9~18.
  «근무 일정에서 불러오기» 버튼으로 언제든 다시 채울 수 있다(자동 연동은 아님 — 저장해야 바뀐다).
- **범위 = 사람 하나에 설정 하나(모든 워크스페이스 공통).** 시간표는 사람의 생활이지 워크스페이스의 것이 아니다. 다만 **휴일·휴가는 알림이 온 워크스페이스 것**으로 본다(§1-2).
- **시간대 = 설정 행에 직접 저장**(`timezone`, IANA). `users.timezone` 은 NULL 인 사람이 많아(화면이 브라우저 시간대를 씀) 서버가 추측할 수 없다. 처음 값 = `users.timezone` → 브라우저 시간대.
- 하루에 시간대 하나(`[시작, 끝]`, 30분 단위). **끝 ≤ 시작이면 다음 날로 넘어가는 근무**(예: `[22, 6]`) — 그 근무는 «시작한 요일» 의 것이다.

### 1-2. 쉬는 날
| 무엇 | 판정 | 끌 수 있나 |
|---|---|---|
| 시간표에 없는 요일·시간 | 설정 `schedule` | — (시간표 자체) |
| 워크스페이스 휴일 | `workspaceHolidays.getWorkCalendar(biz, D, D).holidaySet` 에 D 가 있음 | `skip_holidays`(기본 켜짐) |
| 승인된 **종일** 휴가 | `leave_requests` `status='approved'` · `unit='full_day'` · D 가 기간 안 · 근태 기능 켜짐(`modules.moduleOnFor(biz,'attendance')`) | `skip_leave`(기본 켜짐) |
- D = 그 순간이 속한 근무의 «시작 날짜»(설정 시간대 기준). 반차·시간 휴가는 보지 않는다(시각 정보가 없다).
- 플랫폼 알림(`businessId` 없음)은 시간표만 본다. 휴일·휴가는 그 알림의 워크스페이스에만 적용(A 회사 휴가 중이어도 B 회사 알림은 B 기준).
- 알려진 한계(받아들임): 휴일 집합은 «워크스페이스 근무 요일에 떨어진 휴일» 만 담는다 — 내 시간표에만 있는 토요일의 공휴일은 근무로 본다.

### 1-3. 근무 밖에 온 알림 — **종에만 쌓고, 근무 시작 때 한 번 알린다**
| 채널 | 근무 밖 | 근무 시작 때 |
|---|---|---|
| 종(알림 행 `notifications`) | **그대로 만든다**(안 읽음 숫자도 오른다) | — |
| 앱 안 카드·소리·데스크탑 앱 OS 알림 | 멈춤(소켓 `notification:new` 에 `quiet:true`) | — |
| 푸시 | 안 보냄(`PushLog` skipped `quiet_hours`) | **요약 푸시 1번**(사람×워크스페이스) |
| 메일(즉시) · 5분 뒤 재알림 메일 | 안 보냄 | **요약 메일 1통**(사람×워크스페이스, 최대 10건 + 전체 건수) |
| 메신저(카카오·WhatsApp, 유료) | **버린다**(기존 규칙 B3 «큐 없음» 그대로) | 없음 |
- 그 사이 사용자가 앱을 열어 읽은 알림은 요약에서 빠진다. 다 읽었으면 아무것도 안 보낸다.
- **9시에 쏟아지지 않는다**: 재알림 크론 둘은 잡아 둔 행(`held_at`)을 건드리지 않고, 푸는 일은 새 크론 한 곳이 «묶어서 한 번» 만 한다(§4).
- 메신저의 고정 «밤 10시~아침 8시»(`messenger_settings.quiet_on`)는 **그대로 둔다 · 합치지 않는다.** 둘 중 하나라도 막으면 안 보낸다(유료 채널 전용 스위치라 뜻이 다르다).
- 알려진 한계(받아들임): 그 종류의 «종» 을 꺼 둔 사람은 행이 안 생기므로 근무 밖 메일·푸시는 요약 없이 버려진다.

### 1-4. 근무 밖에도 바로 가는 것 (통과 목록 — 서버 한 곳 `notifyWorkHours.passReason`)
| 통과 | 판정 | 기록(`offhours_pass`) |
|---|---|---|
| **긴급 업무요청** | `notify({ urgent:true })` — 지금 호출부는 `services/urgentTaskNotify.js` 하나(술어 `isUrgentUnacked` 그대로: 긴급 + 요청 업무 + 미확인 · 전이에만 · 10분 중복 방지) | `urgent` |
| 내 일정 시작 알림 | `calendarReminderCron` 의 `notifyMany` 에 `bypassQuiet:'reminder'` (그 시각에 잡힌 일정은 나중에 알리면 쓸모가 없다) | `reminder` |
| 결제·구독·체험 종료 | `eventKind ∈ {payment, subscription, trial}` (설정 화면에서도 끌 수 없는 종류) | `always` |
| 워크스페이스 잠금 안내 | 호출부에 `bypassQuiet:'always'` — **구현 전 grep 으로 잠금 안내 호출부를 찾아 그곳에만** 붙인다(`system` 종류 전체를 통과시키지 않는다 — 메일 동기화 실패 등이 섞여 있다) | `always` |
- **통과하지 않는 것**: 채팅 메시지·@멘션·댓글 멘션·일정 초대/변경·서명·청구서·초대·휴가·급여·플랫폼 관리자 알림(문의·가입·피드백·크래시). 채팅에는 «긴급» 표시가 없다 — 급하면 긴급 업무요청으로 보낸다(화면 안내 문구에 적는다).
- **notify 를 거치지 않는 메일은 원래 대상이 아니다**(그대로 간다): 인증번호·비밀번호 재설정·서명 OTP·고객에게 가는 청구서/서명 요청 메일·관리자 `[운영]` 장애 메일(`emailOnly`).
- **받는 사람이 긴급을 끌 수는 없다.** Irene 원문이 «긴급은 간다» 이고 2026-10-15 «무조건 보게» 와 같은 선이다.
- **남용 가드**: ① 기존 3종(요청 업무만·미확인만·전이에만 + 10분 중복 방지) ② 요청자 화면에 «상대는 지금 근무 시간 밖 — 긴급이라 바로 알림이 갑니다» 를 보여 준다(§6-2) ③ 근무 밖에 통과한 긴급을 행에 기록(`offhours_pass='urgent'` + `actor_user_id`)해 나중에 숫자로 본다.
  **횟수 상한은 두지 않는다** — 조용히 삼킨 긴급은 «보냈는데 안 갔다» 가 되어 더 나쁘다. 남용이 숫자로 보이면 그때 상한을 설계한다.

### 1-5. 기본값 = **꺼짐**
행이 없거나 `enabled=0` 이면 notify·크론·화면 모두 지금 동작 그대로(추가 조회는 PK 한 번). 기존 사용자 데이터 이전 없음.

## 2. 데이터 모델

### 2-1. 새 표 `notification_work_hours` (모델 `NotificationWorkHours`, `underscored`, timestamps)
| 칸 | 형 | 뜻 |
|---|---|---|
| `user_id` | INT PK, FK users, ON DELETE CASCADE | 사람당 한 행 |
| `enabled` | BOOLEAN NOT NULL DEFAULT 0 | 기능 켬 |
| `timezone` | VARCHAR(64) NOT NULL | IANA(`Intl.DateTimeFormat` 로 검증) |
| `schedule` | JSON NOT NULL | `{mon:[9,18],…,sun:null}` — 근태와 같은 키·30분 단위. `null`=쉬는 날. 끝≤시작 = 다음 날까지(같으면 거절) |
| `skip_holidays` | BOOLEAN NOT NULL DEFAULT 1 | 워크스페이스 휴일엔 안 받기 |
| `skip_leave` | BOOLEAN NOT NULL DEFAULT 1 | 승인된 종일 휴가엔 안 받기 |

검증(`notifyWorkHours.normalize`): 요일 키 7개 · 값은 `null` 또는 `[a,b]`(0~24, 0.5 단위, a≠b) · **근무 요일 1개 이상**(전부 `null` 이면 400 `no_working_day` — 영영 안 풀리는 설정 방지) · `booking.normalizeWorkHours` 는 a<b 만 받으므로 **쓰지 않고 따로 둔다.**

### 2-2. `notifications` 에 칸 4개 (전부 NULL 허용 — 기존 행 영향 없음)
| 칸 | 형 | 뜻 |
|---|---|---|
| `held_at` | DATETIME NULL | 근무 밖이라 잡아 둔 시각. NULL = 잡지 않음 |
| `released_at` | DATETIME NULL | 근무 시작에 푼 시각(요약 발송 여부와 무관하게 1회) |
| `held_mail` | BOOLEAN NOT NULL DEFAULT 0 | 잡을 때 «원래 바로 나갔을 메일» 이 있었나 |
| `offhours_pass` | VARCHAR(16) NULL | 근무 밖인데 통과한 사유(`urgent`·`reminder`·`always`) |
인덱스 `idx_held_pending (released_at, held_at)`.

### 2-3. 마이그레이션
`dev-backend/scripts/migrate-work-hours-notify.js` — 표 `CREATE TABLE IF NOT EXISTS`, 칸·인덱스는 `information_schema` 로 있는지 보고 없을 때만 `ALTER`(두 번 돌려도 같은 결과). 데이터 백필 없음. 배포 스크립트(`scripts/deploy-planq.sh`) 슬롯에 등록. `.claude/rules/db-schema.md` 에 한 줄.

## 3. 서버 — 판정 한 곳 `services/notifyWorkHours.js`

```
loadSetting(userId)                       → 행 | null            (PK 1회 · 캐시 없음)
normalize(body)                           → 검증된 값 | throw {code}
suggest(userId, businessId)               → { schedule, timezone, source:'attendance'|'workspace'|'default' }
offState(setting, businessId, at=new Date()) → { off:false } | { off:true, reason:'hours'|'holiday'|'leave' }
isOffNow(userId, businessId)              → loadSetting + offState (설정 없음·꺼짐 = { off:false })
passReason({ eventKind, urgent, bypassQuiet }) → 'urgent'|'reminder'|'always'|null
gate({ userId, businessId, eventKind, urgent, bypassQuiet }) → { held:boolean, pass:string|null }
```
`offState` 순서(설정 시간대의 벽시계 — `Intl` 로 날짜·요일·분):
1. 오늘 요일 칸 `[s,e]`: e>s 면 `s ≤ 지금 < e` → 근무(D=오늘). e≤s(넘김)면 `지금 ≥ s` → 근무(D=오늘).
2. 어제 요일 칸이 넘김이고 `지금 < e` → 근무(D=어제).
3. 어느 것도 아니면 `off: hours`.
4. 근무 구간 안이면 D 로 휴일(`skip_holidays` ∧ businessId) → `off: holiday`, 휴가(`skip_leave` ∧ businessId ∧ 근태 켜짐) → `off: leave`.
`gate` = 설정 없음/꺼짐 → `{held:false, pass:null}` · 근무 중 → 같음 · 근무 밖 + `passReason` 있음 → `{held:false, pass}` · 근무 밖 + 없음 → `{held:true}`.
**오류는 보내는 쪽으로**(대화방 끄기와 같은 원칙 — 편의 기능이 알림을 삼키면 더 나쁘다): 예외면 `{held:false, pass:null}` + `console.warn`.

### 3-1. `notify()` 에 넣는 자리 (`routes/notifications.js`)
- 인자 추가: `bypassQuiet`(문자열) — `notify`·`notifyMany` 둘 다(그대로 전달).
- **자리 = 메뉴 숨김 판정(`notifyMenuGate.menuSkip`, 지금 237행) 바로 뒤 · 인앱 행을 만들기 전.** 그 앞의 거르기(삭제된 워크스페이스·멤버 아님·게스트·대화방 끄기·AI)는 그대로 먼저 돈다.
  ```
  const wh = await notifyWorkHours.gate({ userId, businessId, eventKind, urgent, bypassQuiet });
  ```
- 잡는 경우(`wh.held`):
  - 인앱 행: `held_at: now` · `held_mail: (!skip.has('email') && await isAllowed(…,'email'))` · **`messenger_escalated_at: now`**(메신저는 버린다 — 9시에 메신저가 나가지 않게 만들 때 못 박는다). `email_escalated_at` 은 `suppressEscalation` 규칙 그대로.
  - 소켓 `notification:new` payload 에 `quiet: true`.
  - 메일 분기·푸시 분기는 건너뛴다. 푸시가 켜져 있던 사람이면 `PushLog` 한 줄(`status:'skipped'`, `error_message:'quiet_hours'`). 결과 `{ inbox, email:{skipped:'quiet_hours'}, push:{skipped:'quiet_hours'}, held:true }`.
- 통과한 경우(`wh.pass`): 행에 `offhours_pass: wh.pass` 만 적고 나머지는 지금 그대로.
- `calendarReminderCron.js` 의 `notifyMany` 에 `bypassQuiet:'reminder'` 한 줄. `urgentTaskNotify.js` 는 **고치지 않는다**(`urgent:true` 가 곧 통과).

### 3-2. 재알림 크론 둘
- `unreadEscalationCron.js`: 후보 조회에 `held_at: null` 추가. 묶음(사람×워크스페이스)마다 `isOffNow` 가 근무 밖이면 **보내지 않고 그 행들을 `held_at=now, held_mail=1, messenger_escalated_at=COALESCE(…, now)` 로 넘긴다**(17:58 에 온 알림이 18:03 에 메일로 나가지 않게). `email_escalated_at` 은 찍지 않는다 — 푸는 크론이 맡는다.
  부담 줄이기: 회차 시작에 `enabled=1` 인 user_id 집합을 한 번 읽고, 그 집합에 없는 사람은 `isOffNow` 를 부르지 않는다.
  메일 항목 만드는 부분(본문 가리기 규칙)은 `toMailItems(rows)` 로 빼서 export — 푸는 크론이 **같은 함수**를 쓴다(두 벌 금지 · #407 본문 유출 규칙).
- `messenger/escalation.js`: `quiet_hours` 판정 바로 옆에 `isOffNow(userId, businessId)` 가 근무 밖이면 `skip('work_hours')`. (잡힌 행은 만들 때 이미 `messenger_escalated_at` 이 찍혀 후보가 아니다 — 이 줄은 «만들 땐 근무 중, 지연 중에 퇴근» 용.)

### 3-3. 푸는 크론 `services/notifyWorkHoursRelease.js` (1분, `server.js` 에서 init)
1. 후보: `held_at IS NOT NULL AND released_at IS NULL` 인 (사람 × 워크스페이스) 묶음을 먼저 뽑고, 근무 중인 묶음의 행만 읽는다. ★ 2026-12-11 Fable 완료 검증 FAIL(차단 1)로 고침 — 처음 문구 «오래된 행 500개» 는 쉬는 사람들의 행이 상한을 채우면 다른 사람 요약을 영영 막았다(회귀 `scripts/check-work-hours-release.js`).
2. 묶음마다 `isOffNow` — 아직 근무 밖이면 다음 회차. (설정을 끄면 다음 회차에 바로 풀린다.)
3. 풀 때 **먼저 잡는다**: 행마다 `UPDATE … SET released_at=now WHERE id=? AND released_at IS NULL`, 바뀐 행만 내 것(이중 발송 방지 — 메신저 크론 B2 와 같은 방식).
4. 보내지 않고 닫는 경우: 지운 워크스페이스(`workspaceAlive.filterAliveRows`) · 더는 그 워크스페이스 사람이 아님(`notifyRecipient.isWorkspaceRecipient`) · 게스트/AI/비활성 계정 → `email_escalated_at` 만 찍고 끝.
5. 안 읽은 행(`read_at IS NULL`)만으로:
   - **요약 푸시 1번** — 그중 `isAllowed(kind,'push')` 인 행이 1건 이상일 때. `sendPushToUser(userId, { title, body, link: withWorkspace('/notifications', businessId), tag: 'offhours-digest:<biz|0>' })`.
     제목(수신자 언어 `notifyTitle.recipientLang`): ko `쉬는 동안 온 알림 N건` / en `N notifications while you were away` · 본문 = 워크스페이스 이름(없으면 `PlanQ`). **사람이 쓴 글(알림 본문)은 싣지 않는다.**
   - **요약 메일 1통** — 대상 행 = `email_escalated_at IS NULL`(잡기 전 값) ∧ `isAllowed(kind,'email')` ∧ ( `held_mail=1` ∨ ( `kind ∈ ESCALATE_KINDS` ∧ `isAllowed('push_fallback','email')` ) ). `sendUnreadNotificationEmail` + `toMailItems` 재사용(최대 10건 + `count`).
6. 묶음의 모든 행에 `email_escalated_at = COALESCE(email_escalated_at, now)` — 5분 재알림 크론이 다시 집지 않게.
7. 파일 머리에 `// cronalive-exempt:` 가 아니라 실제로 `filterAliveRows` 를 쓴다(가드 `--category=cronalive`).
로그: 회차마다 `{ groups, pushes, emails, released }` 한 줄(0 이면 생략).

## 4. API (`routes/notification_work_hours.js` — `server.js` 에서 `/api/notifications/work-hours` 로, 기존 `/api/notifications` 마운트 **앞**)
`routes/notifications.js` 는 499줄이라 더 키우지 않는다.

| 메서드·경로 | 누가 | 요청 → 응답 |
|---|---|---|
| `GET /` `?business_id=` | 본인(`authenticateToken`) | `{ setting: {enabled,timezone,schedule,skip_holidays,skip_leave} \| null, suggested: {schedule,timezone,source}, now: {off, reason} }` — `business_id` 가 있으면 `assertWorkspaceAccess` 후 그 워크스페이스 기준 휴일·휴가까지 |
| `PUT /` | 본인 | body 위 5칸 전부 → 검증 → upsert → 같은 모양 응답. 실패 code: `invalid_timezone`·`invalid_schedule`·`no_working_day`(400). 소켓 `user:<id>` 에 `work-hours:changed`(다른 기기 갱신). `// audit-exempt: 본인 알림 수신 설정` |
| `GET /status` `?business_id=&user_ids=1,2` | 그 워크스페이스 **직원**(owner·admin·member — 고객 403) | `[{ user_id, off_now }]` — 최대 50명 · 그 워크스페이스 활성 멤버만 답하고 나머지는 빠뜨림 · **시간표·사유는 내보내지 않는다**(불리언만) |

PUT 은 `costGuard.perUserLimiter`(분당 30) — 자동저장이 연타해도 안전하게.

## 5. 화면

### 5-1. 설정 > 알림 — 새 섹션 `pages/Settings/WorkHoursNotifySection.tsx`
`NotificationSettings.tsx`(744줄)에 직접 쓰지 않고 따로 파일. 위치 = `PushSection` 바로 아래, «알림 받기» 표 위. 고치기 전 `.claude/rules/ui-forms.md`·`ui-components.md`·`ui-layout.md` 를 Read.
```
[ 근무 시간에만 알림 받기 ]                                   ( 토글 )
 근무 시간 밖·휴일·휴가에는 푸시·메일·메신저를 보내지 않고 알림 목록에만 쌓습니다.
 근무가 시작되면 한 번에 모아 알려 드립니다.
 ── 켰을 때만 ─────────────────────────────────────────────
 지금: ● 알림 받는 시간  /  ○ 쉬는 시간 (근무 시간 밖 | 휴일 | 휴가)
 시간대  [ Asia/Seoul ▾ ]
 월 [✓] 09:00 ~ 18:00        ← 요일 7줄. 끝이 시작보다 이르면 «다음 날» 표시
 …  일 [ ] 쉬는 날
 [ 근무 일정에서 불러오기 ]
 [✓] 워크스페이스 휴일에는 받지 않기      [✓] 승인된 휴가(종일)에는 받지 않기
 ⓘ 긴급 업무요청·내 일정 시작 알림·결제 안내는 근무 시간 밖에도 바로 옵니다.
 ⓘ 메신저(카카오톡·WhatsApp) 알림도 이 시간을 따릅니다.
```
- 요일별 시간 입력은 근태 근무 일정 화면의 요일·시간 입력을 **찾아서 재사용**(없으면 30분 단위 Select 두 개). 시간대 선택도 프로필의 기존 것 재사용.
- 저장 = 자동저장(디바운스) + 저장 상태 표시(`ui-forms` 규칙). 토글 끄면 시간표는 남겨 둔다.
- 처음 켤 때 설정이 없으면 `suggested` 로 채워 **바로 저장하지 않고** 보여 준 뒤 첫 변경/확인에 저장(토글 켜는 순간 저장은 함 — 그 값이 추천값).
- 로딩·실패(다시 시도)·검증 실패 문구. 폰·태블릿·데스크탑 3폭.

### 5-2. 요청자 쪽 안내 — `components/QTask/AssigneeOffHoursHint.tsx`
- 쓰는 곳: `TaskCreateForm.tsx`(담당자 선택 아래) · `TaskDetailDrawer.tsx`(담당자/중요도 근처). 담당자가 나 자신이면 안 그린다.
- `GET …/status` 로 `off_now` 가 참일 때만 한 줄:
  - 보통: `qtask:offHours.normal` · 긴급 선택 시: `qtask:offHours.urgent`(강조색 — 기존 긴급 색 토큰).
- 대화 상자·차단 없음(안내만). 담당자·중요도가 바뀔 때만 다시 묻는다(연타 금지).

### 5-3. 앱 안 카드·소리 — `hooks/useQuietNow.ts` + `NotificationToaster.tsx`
- `useQuietNow(businessId)`: `GET /work-hours` 의 `now.off` 를 들고 있다가 5분마다 · 창 복귀(`visibilitychange`) · 소켓 `work-hours:changed`·`socket:reconnected` 때 다시 읽는다. 설정 없음/꺼짐이면 요청은 처음 한 번 + 변경 신호 때만.
- 토스터: ① `notification:new` 의 `quiet:true` → 카드·소리·데스크탑 OS 알림 없음(종 숫자는 `useNotifications` 가 그대로 올린다) ② 원시 사건(`message:new`·`task:*`)이 만드는 카드는 `useQuietNow` 가 근무 밖이면 띄우지 않는다 ③ `urgent:true` 는 언제나 띄운다.
- ★ 토스터는 크롬(MainLayout 아래)이다 — react-router 훅을 새로 쓰지 않는다(`useChromeLocation` 규칙).

## 6. i18n (ko / en)

`settings.json` → `notifications.workHours.*`
| 키 | ko | en |
|---|---|---|
| `title` | 근무 시간에만 알림 받기 | Notify me only during work hours |
| `desc` | 근무 시간 밖·휴일·휴가에는 푸시·메일·메신저를 보내지 않고 알림 목록에만 쌓습니다. 근무가 시작되면 한 번에 모아 알려 드립니다. | Outside your work hours, on holidays and on leave, we hold push, email and messenger alerts and keep them in your notification list. You get one summary when work starts. |
| `nowOn` | 지금: 알림 받는 시간 | Now: receiving notifications |
| `nowOff` | 지금: 쉬는 시간 ({{reason}}) | Now: off ({{reason}}) |
| `reasonHours` / `reasonHoliday` / `reasonLeave` | 근무 시간 밖 / 휴일 / 휴가 | outside work hours / holiday / on leave |
| `timezone` | 시간대 | Time zone |
| `dayOff` | 쉬는 날 | Day off |
| `nextDay` | 다음 날 | next day |
| `loadFromSchedule` | 근무 일정에서 불러오기 | Load from work schedule |
| `skipHolidays` | 워크스페이스 휴일에는 받지 않기 | Don't notify on workspace holidays |
| `skipLeave` | 승인된 휴가(종일)에는 받지 않기 | Don't notify on approved full-day leave |
| `passNote` | 긴급 업무요청·내 일정 시작 알림·결제 안내는 근무 시간 밖에도 바로 옵니다. 급한 일은 긴급 업무요청으로 받게 됩니다. | Urgent task requests, reminders for your own events and billing notices still arrive right away. |
| `messengerNote` | 메신저(카카오톡·WhatsApp) 알림도 이 시간을 따릅니다. 근무 밖에 온 것은 메신저로는 다시 보내지 않습니다. | Messenger (KakaoTalk, WhatsApp) alerts follow these hours too. Ones that arrive off hours are not re-sent by messenger. |
| `errNoWorkingDay` | 알림 받는 요일을 하루 이상 골라 주세요. | Choose at least one day to receive notifications. |
| `errInvalidSchedule` | 시작과 끝 시간을 확인해 주세요. | Check the start and end times. |
| `errInvalidTimezone` | 시간대를 다시 골라 주세요. | Choose a time zone again. |
| `loadFailed` | 설정을 불러오지 못했습니다. | Couldn't load this setting. |

`qtask.json` → `offHours.*`
| 키 | ko | en |
|---|---|---|
| `normal` | {{name}} 님은 지금 근무 시간이 아닙니다. 알림은 다음 근무가 시작될 때 전달됩니다. | {{name}} is off work now. They'll be notified when their next work hours start. |
| `urgent` | {{name}} 님은 지금 근무 시간이 아니지만, 긴급이라 바로 알림이 갑니다. | {{name}} is off work now, but urgent requests notify them right away. |

서버 문구(요약 푸시 제목 2개)는 §3-3 — 서버에서 수신자 언어로 만든다. 새 실패 code 는 영어 code 라 `errorLocale` 표에 넣을 것 없음.

## 7. 구현 순서 (작업 모델)
1. 마이그레이션 + 모델 2곳(`NotificationWorkHours` 새로 · `Notification` 칸 4개) → dev DB 적용.
2. `services/notifyWorkHours.js` + 단위 검사 스크립트 `dev-backend/scripts/check-work-hours-notify.js`(순수 판정 — §8-A).
3. `notify()` 관문 + `calendarReminderCron` 한 줄 + 잠금 안내 호출부 표시.
4. 재알림 크론 둘 수정 + 푸는 크론.
5. API 라우트 → 6. 설정 섹션 → 7. 요청자 안내 → 8. 토스터.
9. 검증(§8) → **Fable 완료 검증**(§8-D).
설계에 없는 것(채팅 긴급 표시·긴급 상한·워크스페이스별 시간표·대표가 팀원 설정 보기)은 넣지 않는다.

## 8. 검증 계획

### A. 판정 함수 — `check-work-hours-notify.js` (DB 없이 `offState` 에 시각을 넣어)
| # | 사례 | 기대 |
|---|---|---|
| 1 | 월 `[9,18]` · 월 08:59 / 09:00 / 17:59 / 18:00 | off / on / on / off (경계: 시작 포함·끝 제외) |
| 2 | 금 `[22,6]`(넘김) · 금 21:59 / 금 22:00 / 토 05:59 / 토 06:00 (토 `null`) | off / on / on / off |
| 3 | 시간대: `Asia/Seoul` 월 `[9,18]` 설정에 UTC 일 23:59 / 월 00:00(= 서울 월 08:59 / 09:00) | off / on |
| 4 | 시간대 `America/New_York` — 서머타임 바뀌는 날 09:00 현지 | on (벽시계 기준) |
| 5 | 휴일 D(근무 요일) + `skip_holidays` 1 / 0 | off(holiday) / on |
| 6 | 넘김 근무의 휴일: 금 `[22,6]`, 토가 휴일·금은 아님 · 토 03:00 | on (D=금) |
| 7 | 종일 휴가 D + `skip_leave` 1 / 0 · 반차 | off(leave) / on / on |
| 8 | 근태 기능 꺼진 워크스페이스의 승인 휴가 | on |
| 9 | 설정 없음 · `enabled=0` · `businessId` 없음 + 휴일 | 전부 `off:false` / 시간표만 |
| 10 | `normalize`: 전부 null · `[9,9]` · `[9,24.5]` · `[9.25,18]` · 틀린 시간대 | 전부 거절(code 일치) |
| 11 | **양성 대조**: 판정을 «항상 on» 으로 바꾸면 1·2·5·7 이 빨강이 되는지 | FAIL 로 뒤집힘 |

### B. 실제 호출 (포트 3003 · 시험 계정 ws 6 — `member`·`member2`·`owner`) — 설정은 «지금이 근무 밖이 되게» 시간표를 잡아서 만든다
| # | 할 일 | 확인(DB·로그 숫자로) |
|---|---|---|
| 1 | **꺼짐 회귀**: 설정 없는 상태에서 업무 배정 | 행 `held_at NULL` · `PushLog` sent/시도 · 메일 로그 — 기능 넣기 전과 같음 |
| 2 | PUT 저장 → GET 재조회 | 값 일치 · `now.off=true` · 다른 계정 GET 은 자기 것만 |
| 3 | 근무 밖에 **보통** 업무 배정 | 행 생김(`held_at` 있음·`messenger_escalated_at` 있음) · `PushLog` `skipped quiet_hours` 1 · 메일 로그 0 · 소켓 payload `quiet:true` |
| 4 | 6분 기다림 | `email_escalated_at` 여전히 NULL · 재알림 메일 0 (크론이 안 집음) |
| 5 | 근무 밖에 **긴급** 요청 생성 | 행 `held_at NULL`·`offhours_pass='urgent'` · `PushLog` 가 skipped 아님 · payload `urgent:true` |
| 6 | 보통 요청(잡힘) → 긴급으로 올림(전이) | 새 긴급 알림 통과 · 10분 안 다시 토글은 중복 없음 |
| 7 | 채팅 @멘션 · 일정 초대 | 둘 다 잡힘 |
| 8 | 일정 시작 알림(`calendarReminderCron` 한 회차 직접 실행) | 통과 · `offhours_pass='reminder'` |
| 9 | **풀기**: 시간표를 «지금 근무 중» 으로 바꾸고 푸는 크론 1회 | 요약 푸시 `PushLog` **1건**(잡힌 3건이어도) · 요약 메일 **1통** · 모든 행 `released_at`·`email_escalated_at` 있음 · 크론 한 번 더 → 추가 발송 0 · 6분 뒤 재알림 메일 0 |
| 10 | 풀기 전에 전부 읽음 처리 | 발송 0 · `released_at` 만 찍힘 |
| 11 | 메일을 종류별로 끈 사람 / `push_fallback` 끈 사람 | 요약 메일 대상에서 빠짐(§3-3 술어) |
| 12 | 17:58 사례: 근무 중에 알림 → 3분 안에 근무 밖으로 설정 변경 → 재알림 크론 | 메일 0 · 행이 `held_at` 으로 넘어감 |
| 13 | 메신저 크론(키 없는 dev 는 `runOnce` 의 건너뛰기 기록으로) | `skip_reason='work_hours'` 또는 후보 0 |
| 14 | `/status`: 직원 200(불리언만 — 응답 원문에 `schedule`·`reason` 없음) · 고객 403 · 남의 워크스페이스 403 · 다른 워크스페이스 사람 id 는 빠짐 | 그대로 |
| 15 | 멀티 워크스페이스: ws 6 만 휴일인 날 ws 7 알림 | ws 6 잡힘 · ws 7 통과 |
| 16 | 관문 오류 주입(설정 행 schedule 을 깨진 JSON 으로) | 알림이 **나간다**(fail-open) + warn 로그 |

### C. 화면 (실브라우저 · 폰·태블릿·데스크탑)
설정 섹션 저장→새로고침 유지 · 넘김 근무 «다음 날» 표시 · 요청자 안내 문구 두 가지 · 근무 밖에 카드/소리 안 뜨고 종 숫자만 오름 · 긴급은 빨간 카드가 뜸 · en 전환 · `guard-invariants`(i18n·parity·duproute·cronalive·wsscope) · `health-check` · `npm run build`.

### D. Fable 완료 검증 — **필요하다 (`gate`)**
알림 한 문(`notify`)·외부 발송 트리거·재알림 크론은 PlanQ 의 «되돌리기 어려운 것» 이다(잘못 잡으면 알림이 조용히 사라지고, 잘못 풀면 9시에 쏟아진다 — 둘 다 화면으로는 안 보인다).
구현·자체 검증 뒤 `/fable-검증` 1회로 묶어 올린다. 넘길 것: 이 문서 · 커밋 범위 · §8-A/B 결과 숫자 · 꺼짐 회귀(B-1) 증거 · 통과 목록 호출부 grep 결과(잠금 안내 포함) · `offhours_pass`/`held_at` 행 표본. 통과 전 운영 배포 없음.

## 9. Irene 이 바꾸고 싶으면 말할 것 (기본은 권고대로 진행 — 전부 나중에 바꿀 수 있다)
| # | 지금 정한 것 | 다른 선택 | 바꾸면 |
|---|---|---|---|
| 1 | 근무 밖 알림은 근무 시작에 **요약 푸시 1 + 메일 1** | 요약 없이 종에만 | 크론 한 줄 끔 — 놓치는 사람이 생긴다 |
| 2 | 통과: 긴급 업무요청 · 내 일정 시작 · 결제/잠금 | @멘션도 통과 | 조용한 시간의 뜻이 약해진다(멘션이 제일 잦다) |
| 3 | 받는 사람은 긴급을 끌 수 없음 · 횟수 상한 없음 | «긴급도 안 받기» 스위치 / 하루 N회 상한 | 긴급이 안 갈 수 있게 된다 — 원문과 반대라 넣지 않았다 |
| 4 | 시간표는 사람당 하나(모든 워크스페이스 공통) | 워크스페이스별 시간표 | 표 키에 워크스페이스 추가 · 화면 복잡 |
| 5 | 근태 일정과 자동 연동 안 함(처음 값·불러오기만) | 회사 일정이 바뀌면 자동으로 따라감 | 대표가 바꾼 일정이 개인 알림을 조용히 바꾼다 |
