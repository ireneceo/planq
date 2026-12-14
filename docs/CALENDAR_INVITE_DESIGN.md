# 일정 Meet 링크 바로 만들기 · 고객 초대 메일/대화방 (2026-12-14)

> Irene: *"일정에서 구글링크를 만드는게 왜 일정을 먼저 생성한 다음에 되는 거야? 헷갈려 바로 안만들어져서. 그리고 공유도 초대자에게 바로 내용이랑 화상링크 가야하는데 안물어보고 안가. 이메일이나 채팅방에 보내야지."*
> 설계 판정: Fable (2026-12-14, 방 734aa3b6). 구현: [Opus].

## A. Meet 링크 — 저장 전 초안 (선택지 c)
- 버린 길: (a) Meet REST API `spaces.create` — 새 구글 권한 → 모든 연동 재연결 / (b) «링크 = 일정 먼저 저장» — 미완성 일정이 남에게 보이고 알림·동기화가 먼저 돈다.
- 새 일정 창 [Google Meet 링크 만들기] → `POST /api/calendar/invite/:biz/meeting-draft {draft_key, title, start_at, end_at}` →
  지금 권한(calendar.events)으로 구글 임시 일정 + Meet → 링크를 창에 바로 보여 줌(복사·지우기).
- **서버가 초안을 기억한다** — `ephemeral_tokens` kind `meet_draft`(payload: 소스·구글 일정 id·캘린더·링크·stale_at). 화면은 draft_id 만.
  같은 draft_key = 같은 초안(두 번 눌러도 구글 1개). 사람당 분 5·하루 50.
- 저장: `createEvent(meetingDraftId)` — 본인·같은 워크스페이스·2시간 안·1회(행 삭제가 원자 소비) → `linkMeeting` + 평소 `reconcile` 이 제목·시간을 최종값으로 고친다.
  실패(만료·재사용·연동 사라짐)는 일정은 저장하고 `meet_warning`. 나만 보기(L1/L2)면 400 + 초안 삭제.
- 버림: 창 취소·[링크 지우기]·나만 보기로 바꿈 = `DELETE …/meeting-draft/:id`(구글 일정 삭제) · 탭을 닫아 버린 것 = 30분 크론 `meetDraft.sweepStale`(2시간 지난 것). 구글 삭제 실패 → 행을 남겨 다음 회차(행 수명 26시간).
- Cue·음성이 «화상 회의로» 를 넘기면(seed.createMeeting) 연동 확인되는 대로 창이 링크를 바로 만든다. 옛 `auto_create_meeting`(AI 도구·옛 번들)은 그대로.

## B. 고객 초대 — 메일(.ics) · 프로젝트 고객 대화방
- **받는 주소 한 함수** `services/eventClientInvite.clientInviteTargets` — ① 확인된 창구 개인 링크 `contact_email` ② 계정 이메일(게스트 아님) ③ `invite_email`. 청구 담당 주소는 안 씀.
  미리보기 `POST /api/calendar/invite/:biz/preview` = 확인창 = 실제 발송. 화면은 확인한 `{client_id, email}` 을 싣고, 서버는 다시 계산해 **같은 주소에만** 보낸다(불일치 = `not_confirmed`).
- 대화방: 일정 프로젝트의 고객 방(보관 아님, client_id 가 그 고객들 중 하나이거나 비어 있음)이 **정확히 1개** + 보내는 사람이 글을 쓸 수 있을 때(`chat_actions.prepareChatPost`)만 보인다.
- 기본값: 메일 켬 · 대화방 끔(주소 없는 고객이 있고 방이 있으면 켬). 고객에게 나갈 것이 있으면 저장 때 ConfirmDialog 1회(주소·방 이름).
- 상세에서 고객 참석자를 넣으면 주소가 있을 때 묻는다: [취소] · [메일 없이 추가] · [추가하고 메일 보내기](대화방은 새 일정 창에서만).
- 메일 내용: 제목·일시(워크스페이스 시간대·받는 사람 언어)·장소·화상 주소(https 만)·한 줄 메시지·.ics(UID `event-<id>@host`, SEQUENCE). **일정 설명·다른 참석자 명단은 싣지 않는다.** 발신 `workspaceSender`.
- 계정 고객: 앱 알림은 종전(`skipChannels ['email']`) + 메일은 이 길로 한 통.
- 멤버: 앱·푸시 본문은 «화상 미팅» 표시 그대로, 메일 채널에만 화상 주소 한 줄(`notify` 의 `emailExtra`).
- 변경(시간·종일·장소·화상 주소가 실제로 바뀜 — `scheduleChanged` 에 meeting_url 추가): 상세의 «변경 알림을 보낼까요?» 창에 초대 메일을 받은 고객 주소(`mailedClientsOf`) → 동의하면 변경 메일(SEQUENCE+1). 새로 들어온 고객 = 초대 메일.
- 삭제: 초대 메일을 받은 고객이 있으면 삭제 확인 줄에 «취소 안내 보내기»(기본 켬) + 주소 → METHOD:CANCEL.
- 원장 `calendar_event_attendees.invite_mail_to/_at/_fp/_seq` — 같은 주소 × 같은 지문(시간·종일·장소·화상 주소)은 다시 안 보냄. 응답 toJSON 에서 `_to/_fp/_seq` 는 뺀다(일정 상세는 고객도 읽는다).
  대화방 글 = 일정 × 방 × 종류 × 지문당 1건(감사 행으로 판정).
- 감사: `event.invite_mailed`·`event.change_mailed`·`event.cancel_mailed`·`event.invite_chat_posted`(+ `event.meet_draft_create`). 한도: 사람당 1시간 30통 · 일정당 고객 20명.
- **AI 길에서는 고객 메일·대화방 글이 나가지 않는다** — 발송은 라우트(사람 화면)만 부른다. 행동 계층(createEvent·updateEvent·addMeeting)은 부르지 않는다. 상담 예약(booking_status) 일정은 0건(booking.js 가 맡음). 거절한 참석자 제외.

## C. 범위 밖
Meet REST API·새 권한 · 구글 `sendUpdates:'none'` 유지 · 고객 아닌 외부 주소 직접 입력 · 메일 RSVP · 문자·카톡 · 임박 알림 고객 메일 · 멤버 초대 확인창(queue 19) · 잠금화면에 주소 싣기.
남긴 것(Fable 완료 검증 비차단 · 2026-12-14):
- 상세에서 화상 주소만 바꾸면(재발급·직접 고침) 변경 메일을 묻지 않는다 — 묻는 곳은 시간·종일·장소. 다음 시간·장소 변경 때 새 주소가 같이 간다.
- 반복 일정: .ics 에 RRULE 이 없어 고객 캘린더에는 첫 회차만 들어간다 · 회차 단위(이 일정만/이후) 수정·삭제는 고객 메일 0건(덜 보내는 쪽). 회차 분리 행은 원장을 옮기지 않는다(UID 가 달라 취소가 맞지 않는다).
- 고객 메일은 저장 응답 안에서 차례로 보낸다(최대 20통) · 시간당 30통 한도는 감사 행으로 세어 동시 요청에는 느슨하다.
- Meet 초안 고아 경로(버리기 실패 뒤 같은 키로 다시 만들기 · 소비 뒤 일정 만들기 실패 · 저장 실패 뒤 창 닫기)는 2시간 청소(30분 주기)에 기댄다.
- 고객을 뺐다가 다시 넣으면 원장이 없어져 같은 UID 로 SEQUENCE 0 초대가 다시 나간다(일부 캘린더 앱은 갱신으로 안 볼 수 있다).
- 운영에서 처음 한 번 볼 것: 구글 연동 계정으로 «Meet 만들기 → 저장 → 구글 일정 1개 · 지우기 → 0개» · 실제 .ics 메일이 Gmail·Outlook 에서 어떻게 보이는지(dev 는 메일 발송 꺼짐).

Fable 완료 검증 1차 FAIL(차단 2) 고침: ① 참석자 수정이 원장을 지우던 것 — 남는 고객 행으로 옮긴다(`routes/calendar.js` 참석자 교체) ② 상세에서 고객을 넣을 때 «초대 메일을 보낼까요?»(받는 주소 적힘 · `QCalendar/ClientInviteAsk`). 함께: 대화방은 확인창의 방 id 와 같을 때만(`room_id`) · .ics·대화방 화상 주소도 https 만 · .ics 홀로 있는 \r 제거.
Fable 재검증 2차 FAIL(차단 1) 고침: «오늘 할 일» 화면(TodoPage)에서 삭제할 때 취소 안내 선택·범위를 버리던 것 — 그대로 넘긴다. 함께: 받은 적 없는 고객은 «못 보냄» 으로 세지 않음 · 결과 문구 «일정 메일».

## 운영
마이그레이션 `dev-backend/scripts/migrate-event-invite.js`(멱등 · 배포 슬롯 등록 — PM2 reload 전). 롤백 = 코드만.
