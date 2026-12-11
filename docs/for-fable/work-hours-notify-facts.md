# 근무시간 맞춤 알림 · 긴급 예외 — Fable 설계용 사실 묶음 (2026-12-11, [Opus] 조사)

## Irene 원문 (2026-12-11)
> «근무일 설정에 맞게만 알림이 가게 하는 기능설정을 만들자. 개개인이 원하는 설정으로, 요청자가 긴급업무를 보낼 땐 알림 가기»

## 이미 있는 것 (코드 실측)
1. **알림 한 문** `dev-backend/routes/notifications.js` `notify()`(118행~) — 인앱 행(Notification) · 메일 · 푸시 셋을 한 함수가 보낸다. `notifyMany` 는 notify 를 1인씩 부름. 호출부 112곳(종류별: system 19 · task 14 · payment 11 · feedback 11 · message 7 · invoice/tax_invoice 12 · event 6 · …).
   - 이미 있는 거르기 순서: 삭제된 워크스페이스 → 멤버 아님 → 게스트 그림자 → 대화방 끄기(muted, message 만) → AI 계정 → 메뉴 숨김(notifyMenuGate) → 채널별 `isAllowed(user,biz,kind,channel)`(NotificationPref 행, 없으면 켜짐).
   - 푸시: 보고 있는 대화방이면 생략(PushLog skipped viewer_active). 인앱 행은 소켓 `notification:new` 로 앱 안 토스트(NotificationToaster).
   - `urgent:true` 인자 — 푸시 payload urgent(sw.js 닫을 때까지 남김·iOS time-sensitive·Android 최고 우선)·소켓 빨간 띠.
   - `suppressEscalation` — 행에 email_escalated_at/messenger_escalated_at 을 미리 찍어 재알림 크론이 안 집게 함.
   - 푸시를 notify 밖에서 직접 보내는 곳: `routes/push.js:328`(시험 푸시) 하나뿐.
2. **긴급 업무요청 알림** `services/urgentTaskNotify.js` (2026-10-15 Irene «긴급으로 선택한 업무요청은 … 무조건 보게»)
   - 술어: `tasks.priority_level='urgent'` + 요청 업무(request_by ≠ assignee) + 미확인(request_ack_at 없음, status not_started/waiting/in_progress).
   - 전이에만: 긴급으로 생성 / 미확인 요청을 긴급으로 올림 / 미확인 긴급의 담당자 변경. 받는 사람 = 담당자. 10분 안 같은 업무·사람 중복 안 보냄. eventKind='task', urgent:true.
   - 긴급은 **업무(task)에만** 있다. 채팅 메시지에는 긴급 표시가 없다(grep 0).
3. **사람별 알림 설정** `NotificationPref`(user × business(NULL=전역) × event_kind 22종 × channel inbox/chat/email/push/kakao/whatsapp). 화면 `dev-frontend/src/pages/Settings/NotificationSettings.tsx`(744줄 — 푸시 켜기·주간리뷰·매트릭스·메신저·메일 계정별 섹션). 서비스 `services/notificationPrefs.js`.
   - 끌 수 없는 것: 결제·체험 종료·워크스페이스 잠금(화면 문구 notifications.alwaysOnNote).
4. **재알림 크론 둘**
   - `services/unreadEscalationCron.js` — 안 읽은 알림 5분 뒤 메일 1통(푸시 조용한 실패 안전망), 24시간 지난 건 버림, email_escalated_at 으로 1회.
   - `services/messenger/escalation.js` — 안 읽은 알림 N분 뒤 카카오/WhatsApp(유료, 기본 꺼짐). **이미 고정 조용한 시간 22~8시**(워크스페이스 tz 기준 `inQuiet`) — 이 시간엔 보내지 않고 «때 놓친 건 버린다(큐 없음, B3)».
5. **근무 일정(근태)** `attendance_schedules` + `services/attendanceSchedule.js`
   - 워크스페이스 기본 행(user_id NULL) + 사람별 행(inherit/flex/fixed), effective_from 이력. `schedule` = `{mon:[9,18],…}` 0.5h 단위, 없는 요일 = 쉬는 날. `resolveSchedule(biz,user,date)` → {mode, source, row(hours = 요일별 [시작분,끝분]|null)}.
   - **행이 없으면 유연 근무(flex)** — 시간대 정보가 없다. dev 실측: 행 1개(워크스페이스 fixed 1). 대부분 워크스페이스는 근무 시간이 정해져 있지 않다.
   - 멤버별 «출퇴근 안 함»(11-24) 있음. 근태 판정용이고 `businesses.work_hours`(예약·공개 영업시간·Cue)와 **섞지 않는다**(설계 D1).
6. **근무일·휴일** `services/workspaceHolidays.js` — `getWorkCalendar(biz, from, to)` · `isWorkday(d, cal)` · `workWeekdaysOf(biz)`. 국가 공휴일(businesses.holiday_country, NULL=안 씀) + 직접 추가 휴일. 휴가(approved leave_requests)는 `memberCapacity.getLeaveDaysInRange`.
7. **시간대** businesses.timezone(기본 Asia/Seoul) · users.timezone(NULL 이면 화면이 브라우저 tz).
8. **기기 쪽**: 웹/PWA 푸시(sw.js) · 네이티브 앱 APNs/FCM · 데스크탑 앱(Electron) 알림 · 앱 안 토스트(소켓). 서버에서 막을 수 있는 건 «푸시 보내기·메일 보내기·메신저 보내기». 앱을 켜고 보고 있으면 소켓 토스트는 별개.
9. 일정 알림 `services/calendarReminderCron.js`(회의 N분 전) — 본인 일정 알림. 근무 밖 회의 알림을 막을지 판단 필요.

## 열린 설계 질문 (작업 모델이 정하지 않음)
- 무엇을 «근무 시간» 의 정본으로 하나: (a) 근태 근무 일정 재사용 (b) 알림 전용 개인 «알림 받는 시간» 새 설정 (c) (b) 기본값을 (a)에서 가져오기. 근태 일정이 없는(유연) 대다수는?
- 근무 밖에 온 알림: 버림 / 인앱 행만 남기고 푸시·메일·메신저만 막음 / 근무 시작 때 «밀린 알림 요약» 한 번(새 크론·큐).
- 휴일·휴가·주말을 같이 막나(Irene «근무일 설정»). 휴가 중인 사람.
- 긴급 예외 범위: 지금 «긴급 업무요청» 한 종류만? 채팅 @멘션·일정 초대·서명 등은? 요청자가 남용하면(긴급 남발)? — 받는 사람이 «긴급도 근무 밖엔 안 받음» 을 고를 수 있나.
- 끌 수 없는 알림(결제·잠금)·보안 메일은 그대로 통과.
- 재알림 크론(메일 5분·메신저)이 근무 밖에 쌓인 행을 근무 시작에 한꺼번에 보내지 않게.
- 메신저의 고정 22~8시와 새 설정의 관계(하나로 합칠지).
- 기본값: 기능 켜기 전에는 지금 동작 그대로(아무것도 안 바뀜)여야 하는지.
- 화면 위치: 설정 > 알림(NotificationSettings) 안 섹션 vs 별도. 요청자 쪽 화면(업무 만들 때 «상대는 지금 근무 밖 — 긴급으로 보내면 알림 감» 안내)이 필요한지.
- 멀티 워크스페이스: 한 사람이 여러 워크스페이스 — 설정은 사람 전역 / 워크스페이스별.
