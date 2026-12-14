# 채팅 «+ → 화상 미팅 만들기» (2026-12-14)

> Irene: *"채팅에서 +버튼에 화상미팅 만들기 넣어서 바로 구글화상 생성하게 하면 어때? 공용으로 할지 개인으로 할지 선택 필요없으면 디폴트 공용, 없으면 개인, 둘다면 묻기? 그래서 채팅창에 바로 일정이랑 링크 들어가게. fable이 검토해줘."*
> 설계 판정: Fable DESIGN-READY (2026-12-14, 방 71ca5955). 구현: [Opus].

## 결정
| 항목 | 결정 |
|---|---|
| «공용/개인» | Meet 을 만드는 **구글 계정** — 공용 = 팀 캘린더(BusinessCloudToken gcal) · 개인 = 내 구글 캘린더(ExternalConnection). 일정 공개 범위가 아니다 |
| 소스 규칙 | 팀만 → 팀 · 개인만 → 개인 · 둘 다 → **묻기**(창 안 라디오, 처음 = 팀, 그 뒤 = 그 사람의 지난 선택 · scopedStorage) · 없음 → 단추 막고 이유 + `/profile/integrations` |
| 서버가 «묻기» 를 지킨다 | 둘 다 쓸 수 있는데 `meet_source` 없이 오면 400 `meet_source_required` · 없는 쪽 지정 = `meet_source_unavailable` |
| 기존 길 | `calendarSync.resolveMeetSource({prefer})` — prefer 를 주면 그 소스만(조용한 폴백 없음), 안 주면 종전(개인 우선). 새 일정 창·AI 도구·예약은 그대로 |
| 입력 | 제목(기본 «{방 이름} 화상 미팅») · 시작 지금/시간 고르기 · 길이 30분/1시간/2시간 |
| 일정 | `visibility business · vlevel L3` 고정 · 분류 meeting · 방이 프로젝트 방이면 프로젝트 연결(못 보면 연결 없이) · 알림: 지금 = 없음 / 시간 고름 = 10분 전 · **참석자 0명**(방 글이 곧 초대) |
| 방 글 | 글 1건 — `chatPost.postCardMessage` calendar_event 카드 + `meta.meeting_url`(https 만)·`meeting_provider` · 본문 `[화상 미팅] 제목 · 일시 — 링크`(워크스페이스 언어·시간대) |
| 카드 화면 | `QTalk/CalendarEventBubble`(ChatPanel 에서 옮김) — meeting_url 이 있으면 카드 **밖** «참여하기» 링크 |
| 고객 방 | 메일 0통 · 창에 «고객에게 보여요» 줄 · 서버 `customer_ack:true` 없으면 400 `customer_ack_required` · 판정 `agentPostTarget(conv,{allowCustomer:true}).customer` |
| 라우트 | `GET /api/calendar/invite/:biz/chat-meeting/options?conversation_id=` · `POST /api/calendar/invite/:biz/chat-meeting` — 서비스 `services/chatMeeting.js` 한 곳. **행동 계층·AI 도구에는 없다** |
| 권한 | memberGate(고객·AI 403 · qcalendar 쓰기) → `prepareChatPost`(방 참여·같은 워크스페이스·보관 409·안내방 403) → 고객 쪽 403 · platform 방 403 |
| 순서·고아 | 판정 → 원장 선점 → Meet 초안(meetDraft, prefer) → createEvent(meetingDraftId) → Meet 이 안 붙으면 일정 삭제 + 502 → 카드(실패면 일정은 남기고 `chat_posted:false`, 같은 키로 «다시 올리기») |
| 멱등 | `ephemeral_tokens` kind `chat_meeting`, 키 `biz:user:request_key`, 30분 · `setIfAbsent`(DB 유니크) · pending → event_created → done · 같은 키: done = 같은 결과 · event_created = 올리기만 · pending = 409 `in_progress` |
| 한도·감사 | 초안과 같은 몫(사람당 분 5·하루 50) · `event.created` + `event.chat_meeting_posted` |

## 범위 밖
새 일정 창의 «둘 다면 묻기»(지금은 개인 우선 그대로) · 참석자 자동·RSVP · 이 창에서 고객 메일(.ics) · AI/Cue 길 · Zoom/Teams · 반복 미팅 ·
나만 보는 미팅(L2 Meet 금지 해제는 별도 보안 설계) · 일정 변경·삭제 뒤 카드 갱신(카드는 그 시점 사본) · 기존 «일정 첨부» 카드에 meeting_url · Meet REST API.

## 운영
`migrate-event-invite.js`(배포 슬롯, 멱등)가 ENUM 에 `chat_meeting` 을 더한다 — 코드보다 먼저.
운영에서 처음 한 번 볼 것: 팀 캘린더 계정으로 만든 Meet 에 그 계정(대표)이 없을 때 멤버·고객이 바로 들어가지는지(구글 계정 종류에 따라 호스트 수락이 필요할 수 있다 — 화면 문구가 «이 계정이 회의 호스트» 라고 알린다). dev 에는 구글 연동이 없어 실제 구글 호출은 못 쟀다(가짜로 바꿔 끼워 흐름만 잼).
