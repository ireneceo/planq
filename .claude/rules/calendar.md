---
paths:
  - "dev-backend/routes/calendar*.js"
  - "dev-backend/routes/booking_admin.js"
  - "dev-backend/routes/guest_booking.js"
  - "dev-backend/routes/personal_calendar.js"
  - "dev-backend/routes/customer_entry.js"
  - "dev-backend/services/booking.js"
  - "dev-backend/services/calendar*"
  - "dev-backend/services/event*"
  - "dev-backend/services/actions/event_actions.js"
  - "dev-frontend/src/pages/QCalendar/**"
  - "dev-frontend/src/components/Calendar/**"
  - "dev-frontend/src/pages/ClientHome/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 캘린더·상담 예약

**상담 예약 (2026-09-25, 고객 창구 P2):** `calendar_events.booking_status` ENUM('requested','proposed','confirmed','declined','canceled') **NULL**
(NULL = 보통 일정 · 끝남은 값이 아니라 `confirmed && end_at < now` 파생). 새 표 없음 — 설정은 `permissions.customer_entry.booking`,
받는 시간은 `businesses.work_hours`(모양 `{mon:[9,18],…,sat:null}` — `services/booking.js serializeWorkHours` 한 곳이 정하고 PUT /settings 가 400 으로 막는다).
- **상태를 바꾸는 문은 `services/booking.js` 하나다** — 감사·실시간·팀 알림·고객 메일(.ics)·영업 단계가 전이 함수 안에 있다.
  일반 일정 수정(PUT)은 예약의 시간·참석자·공개범위를, 삭제는 살아 있는 예약을 **409 `booking_use_actions`** 로 막는다.
- **고객은 일정을 «만들지» 않는다** — 신청은 `created_by = 담당 멤버`(고객 담당 → 설정 담당 → 오너) · vlevel L1 행이다.
  Meet 은 담당 멤버 **본인** 구글 연동으로만(워크스페이스 토큰 = 오너 캘린더에 고객 이름이 올라간다).
- 무인증 표면 `routes/guest_booking.js` — **창구의 확인된 개인 링크만**(공유 링크 403). 슬롯 응답은 시각 배열·길이·시간대뿐.
- 한 건 = 한 버킷: 신청은 확인필요 `type:'booking'`(담당 멤버)만 센다 — `collectEvents`·saleBucket ①③ 에서 뺀다.
- 확인창의 받는 주소와 실제 발송 주소는 **같은 함수**(`recipientLinkOf`). 운영: `migrate-calendar-booking-status.js`(멱등, 배포 슬롯 등록).
- **신원은 둘, 함수는 하나** — 게스트 링크 방문자(`guestActor`)와 로그인 고객(`accountActor`, Client.user_id = 나, P3 `/home`)이
  같은 전이 함수를 부른다. «내 문의» 축은 client_id 라 어느 입구로 신청했든 같은 건이 보인다. 받는 사람은 `recipientOf`
  (확인된 창구 링크 → 없으면 계정 이메일). 계정 고객 앱 알림은 `skipChannels:['email']` — `notify()` 는 기본으로 메일까지 태워 **두 통**이 됐다.
- 회귀: `--suite bookingapi`(서버) · `--suite booking`(화면 3폭) · `--suite clienthome`(로그인 고객 홈).

> **캘린더 «누가 보나» 는 `attendedEventIds` 한 원천이다 (2026-09-21).** 초대받은 참석자는 공개 범위와 무관하게 본다.
> 목록(`calendarListWhere`)·상세·RSVP·확인필요가 같은 함수를 쓴다. 고객 참석자는 **`client_id` 로 저장**되므로
> `user_id` 로만 찾으면 영영 안 보인다(실제로 그랬다). ★ `sequelize.literal` 안의 컬럼은 **표 이름을 붙인다** —
> include 가 늘면(9/17 File·Post JOIN) 같은 이름 컬럼이 생겨 `ambiguous` 500 이 된다. owner/admin 은 다른 분기라
> 멀쩡해 보여서 멤버 전원이 4일간 캘린더를 못 열었다.
>

**일정 분류는 워크스페이스가 만든다 (2026-11-27, Irene «일정 등록할 때 분류를 커스텀 … 직접 넣고 삭제 바꾸고 다 되게» · Fable 설계 `docs/CALENDAR_CATEGORIES_DESIGN.md`)** —
정본 `calendar_events.category_id` → `calendar_categories`. 옛 `category` ENUM 은 거울(시스템 code / 커스텀 'other') — 롤백·옛 번들 호환이라 지우지 않는다.
- **분류를 해석·검사하는 문은 `services/calendarCategories` 하나** — 화면 POST/PUT·반복 분리·행동 계층(`event_actions`)·예약(`resolveByCode('meeting')`)·AI 도구·내보내기·공개 공유가 같은 함수. `CATEGORY_SET` 같은 고정 목록을 다시 두지 않는다.
- 응답 일정에는 `category_ref {id,code,name,color,is_active}` 를 `attachCategory` 가 붙인다(business 당 1회 조회, JOIN 안 함). 라벨은 화면 `calendarCategories.categoryLabel`(이름 → 없으면 기본 번역), 색은 `getEventColors`(일정 색 > 프로젝트 색 > 분류 색 > 기본 팔레트).
- 권한: 추가 = 멤버 누구나 · 이름·색·켜고 끄기·순서·삭제 = 대표/관리자(`canManage`) · 고객 403. 기본 5개는 삭제 불가(끄기만) · «기타» 는 끌 수도 없다. 커스텀 삭제 = 그 일정들을 «기타» 로 옮기고 지운다(한 트랜잭션).
- 꺼진 분류는 새로 고를 수 없다(400 `category_inactive`) — 지금 값 유지는 통과. AI 도구 `category` = 이름 또는 code(모르는 이름·꺼진 분류는 거절 + `available_categories`), 분류를 만들거나 지우는 도구는 없다.
- 화면: `QCalendar/CategoryPicker`(새 일정 창·상세 같이 · «＋ 분류» · 대표에게 «관리») + `CategoryManager`(공용 `DictManageModal`). 실시간 `calendar_category:updated`(신호만).

**Meet 링크는 저장 전에 만든다 · 고객 초대는 메일(.ics)·대화방으로 (2026-12-14, Irene «구글링크 … 바로 안만들어져서 헷갈려 … 초대자에게 바로 내용이랑 화상링크 가야» · Fable 설계 `docs/CALENDAR_INVITE_DESIGN.md`)** —
- Meet 초안 `services/meetDraft`(ephemeral `meet_draft` · 서버가 구글 일정 id 를 기억 · 저장 때 `meetingDraftId` 1회 소비 · 버림 = DELETE/30분 청소). 화면이 보낸 구글 id 를 믿지 않는다.
- 고객 받는 주소·대화방은 `services/eventClientInvite` 한 곳(미리보기 = 확인창 = 발송). 발송은 **라우트(사람 화면)만** 부른다 — 행동 계층·AI 도구에 넣지 않는다. 원장 `calendar_event_attendees.invite_mail_*`(응답에서 주소·지문은 뺀다).

**채팅 «+ → 화상 미팅» = `services/chatMeeting` 한 곳 (2026-12-14, Irene «채팅에서 +버튼에 화상미팅 … 공용/개인 … 둘다면 묻기» · Fable 설계 `docs/CHAT_MEETING_DESIGN.md`)** —
Meet 계정은 하나면 그것 · 둘 다면 사람이 고른다(서버 `meet_source_required`) — `resolveMeetSource({prefer})` 는 prefer 를 주면 그 소스만, 안 주면 종전(개인 우선). 일정 L3 · 참석자 0 · 방에 카드 1건(`meta.meeting_url`) · 고객 방은 `customer_ack` · 원장 ephemeral `chat_meeting`(중복 클릭). 행동 계층·AI 도구에 넣지 않는다.

**새 일정 기본 등록처 = 사람 × 워크스페이스 설정 한 곳 (2026-12-14, Irene «큐에게 묻거나 직접 등록할 때 기본적으로 어디에 등록할지 내가 선택 … 구글캘린더에 역으로 넣는게 제대로 되는지» · Fable 설계 `docs/CALENDAR_DEFAULT_DEST_DESIGN.md` 끝 «Fable 판정» 14건)** —
- 저장 `business_members.calendar_prefs` JSON `{v,visibility:team|private,gcal_workspace,gcal_personal}` · NULL = 안 정함(화면 = 팀·둘 다 켬 / AI = 나만 — 종전 그대로). 해석·검사는 `services/calendarPrefs` 하나(`normalize`·`effective`·`resolveCreateVisibility`·`gcalReport`).
- **AI 새 일정의 공개 범위는 `resolveCreateVisibility` 한 곳** — 미리보기·실행·Cue 카드(`cue_tools.proposeOne`)가 같은 함수. 이번에 사용자가 말한 값(team/private)이 설정보다 먼저(`visibility_source` user_request/user_default/builtin). 화상회의 승격(normalizeCall)은 그 앞.
- 나만 보기는 팀 구글로 안 간다(#126) — 설정에서 private 이면 `gcal_workspace` 를 false 로 정규화, 화면은 스위치 잠금.
- 바꾸는 문은 화면 `PUT /api/calendar/by-business/:biz/prefs` 하나(자기 행만 · 고객·AI 403 · 감사 `calendar.prefs_update`). AI 도구로 설정을 바꾸는 길은 만들지 않는다. 라우트는 `/:id` 보다 앞.
- **구글에 올라갔는지는 결과가 말한다** — `event_actions` create/update 가 `gcalReport`(링크 행 기준 `synced_to` · 고정 이유 코드 `not_synced_reason`) → 화면 POST `gcal_sync` · AI 도구 `google_calendar`. 이메일·토큰·오류 원문은 싣지 않는다. 화면은 연결 고장(push_failed·scope_missing·sync_disabled·partial)만 한 줄로(`QCalendar/gcalSyncText`).
- 새 일정 창은 설정을 시작값으로(사람이 먼저 만진 칸은 덮지 않음) · «나만 + 내 구글 없음» 은 저장 전에 경고(`CalendarDefaultHint`). 설정 카드 `components/Calendar/CalendarDefaultSection`(내 업무 환경 `#calendar-default`).
- 운영 점검(읽기 전용) `dev-backend/scripts/gcal-sync-audit.sql`. 운영 `migrate-calendar-prefs.js`(배포 슬롯 · 코드보다 먼저).

**개인 구글 백필·실패 재시도 = `services/calendarPersonalBackfill` 한 곳 (2026-12-15 · 운영 «구글 어디에도 없는» 5건 · Fable 원인·설계 DESIGN-READY · `docs/CALENDAR_DEFAULT_DEST_DESIGN.md` 2단계)** —
옛 «개인은 백필 안 함 · 비대칭은 의도» 를 뒤집었다(본인이 만든 · 본인이 켠 체크 · 본인이 연결한 캘린더 = 연동 계약 이행).
- **묘비 `calendar_events.gcal_personal_removed_at`** = «개인 사본이 회수됐다 — 자동으로는 다시 올리지 않는다». 적는 곳: 구글에서 지워짐(역동기화 cancelled · update 404/410) · **개인 연결 해제**(`tombstoneConnectionLinks` — revoke 뒤라 구글 사본이 남아, 안 찍으면 재연결 백필이 통째로 중복) · 권한이 없어 못 지운 채 링크만 걷힘(`removeAt` false). 개인 링크를 걷는 새 길을 만들면 묘비를 같이. 있으면 `resolveTargets` 가 개인 목적지를 빼므로 백필·청소·팀 백필·예약 전이 어느 길도 되살리지 않는다. 지우는 곳은 **사람이 저장하는 길(화면 PUT · `event_actions` update)의 `clearPersonalTombstone` 뿐**. 새 «저장» 길을 만들면 reconcile 앞에 같은 한 줄.
- 방아쇠 ① 개인 google_calendar 연결 콜백 · 동기화 끔→켬(`triggerAfterConnect`, 응답 안 막음, 100건) ② 역동기화 크론 15분 `sweep`(전체 20 · 사람당 10 · 같은 일정 프로세스당 3회 · 실패 뒤 6시간 쉼). 청소는 권한·토큰 오류 연결만 건너뛰고(일시 오류 표시는 재시도 대상), 청소 중 실패는 권한·토큰 계열만 연결에 적는다(`reconcile({authOnlyErrors})`).
- push 규칙은 `reconcile` 한 벌(actor 안 넘김 — created_by 본인 연결만). 올리기 직전 행을 다시 읽어 체크 끔·묘비·삭제·이미 링크면 건너뛴다 · 청소에서 목적지 없는 일정은 쉼만 적는다(차례를 막지 않게). 배포 전 운영 후보 수 `scripts/gcal-personal-backfill-preview.sql`. 링크 unique 충돌(동시 저장)이면 진 쪽이 방금 넣은 구글 사본을 지운다.
- 증거 감사: `calendar.gcal_personal_backfill` · `calendar.gcal_push_failed` · `calendar.gcal_link_dropped`(코드·목적지만 — 제목·원문·이메일 없음). 운영 점검 `gcal-sync-audit.sql` ⑤⑥. 신호 `calendar:sync-changed` 는 `user:<id>` 에만(건수만).
- 운영 `migrate-calendar-personal-tombstone.js`(배포 슬롯 · 코드보다 먼저). PM2 1개 전제(inFlight·재시도 기록이 메모리).
