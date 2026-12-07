## 커뮤니케이션 — Q talk · Q mail · 게스트 링크 채팅 · 알림/푸시

조사일 2026-12-07 · 읽기 전용(코드 Read/grep + dev DB SELECT) · HEAD 01a0634ef

**본 파일**
- 라우트: `routes/conversations.js`(1710줄) · `routes/projects.js` 1547~1760(★ 화면이 실제로 쓰는 메시지 보내기 문 `POST /api/projects/conversations/:id/messages`) · `conversation_care.js` · `conversation_forward.js` · `message_reactions.js` · `message_attachments.js` · `team_channel.js` · `support_room.js` · `guest.js`(목록) · `email_threads.js`(발송·상태 변경 부분) · `notifications.js`(notify·read) · `push.js`
- 서비스: `chatPost.js` · `convCare.js` · `messageForward.js` · `guestMessage.js` · `cue_orchestrator.js`(메시지 저장부) · `mailFollowUp.js` · `mailFollowUpCron.js` · `mailReplyTask.js`(머리말) · `emailImapCron.js`(분류·reply_needed 부분) · `emailSend.js`(deliveryFromSendResult) · `emailService.js`(EmailLog) · `push_service.js` · `unreadEscalationCron.js`(머리말) · `booking.js`(사례 B 신호만)
- 모델: Message · Conversation · ConversationParticipant · ConversationCare · MessageReaction · EmailThread · EmailMessage · EmailThreadParticipant · EmailDraft · EmailLog · Notification · PushLog · GuestLink · Task(연결 칸) · TaskCandidate(연결 칸) · CalendarEvent(booking 칸)
- 규칙: `.claude/rules/qmail.md` · `docs/QTALK_CARE_DESIGN.md` 앞부분

**조사 못 한 범위**: `email_threads.js` 의 나머지 2000줄 중 목록·검색·번역·FAQ 부분(기록과 무관해 훑기만) · `mailNotify`·`mailRead` 내부 · `support_room` 상세 · `guest_inquiry`·`guest_booking` 상세(캘린더 영역 감사와 겹침) · 운영 DB(금지).

---

## 1. 기능 목록

| 메뉴/화면 | 백엔드 |
|---|---|
| Q talk 대화 목록·상세·읽음·고정·알림 끄기·보관·삭제 | `routes/conversations.js` |
| Q talk 메시지 보내기·목록·검색 | `routes/projects.js` `/conversations/:id/messages` (화면 `dev-frontend/src/services/qtalk.ts:541`) — 옛 문 `conversations.js:1079` 도 살아 있음 |
| 메시지 수정·삭제·고정 | `conversations.js:1280/1314/1340` |
| 반응(이모지) | `message_reactions.js:74` |
| 전달 | `conversation_forward.js` → `services/messageForward.js` |
| 첨부·기존 파일 연결 | `message_attachments.js` |
| 카드(문서·서명·청구·공유·명함) | `services/chatPost.postCardMessage` (posts·signatures·share·invoice_chat·member_cards·profile_cards) |
| 응대 상태·담당(고객 문의) | `conversation_care.js` → `services/convCare.js` |
| Cue 자동답·초안·승인 | `services/cue_orchestrator.js`, `cueDrafts` |
| 팀 공지 | `team_channel.js` |
| 고객센터 방(플랫폼) | `support_room.js` → `services/supportRoom.js` |
| 게스트 링크 채팅(무인증) | `guest.js` → `services/guestMessage.js` |
| Q mail 수신(5분 cron)·분류 | `services/emailImapCron.js`·`emailTriage.js` |
| Q mail 답장·새 메일·전달 발송 | `email_threads.js:1147/1422/1512` |
| Q mail 상태 변경(스팸·확인완료·답변 불필요·담당·팔로우·라벨) | `email_threads.js` 700~2110 |
| 답장 없음 알림(cron 자정) | `services/mailFollowUpCron.js` |
| 답변 담당 → 업무 | `services/mailReplyTask.js` |
| 앱 안 알림·읽음 | `routes/notifications.js` (notify/notifyMany · `/read`) |
| 푸시 | `services/push_service.js` · `routes/push.js` |
| 미읽음 메일 에스컬레이션 | `services/unreadEscalationCron.js` |

---

## 2. 이벤트 인벤토리

주체 구분 약어: 사람 / Cue(내부 AI) / 외부 에이전트(MCP) / cron(시스템) / 고객 / 게스트

### 2-1. Q talk 메시지

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Q talk | 메시지 보냄(사람) | 누가·언제·어느 방·내부 메모인지·답장 대상 | **정상 기록**(메시지 행 자체가 원장) | `messages` (projects.js:1598 create) | sender_id 있음 · 단 **고객/직원 구분 칸이 없다** — business_members·clients·users.is_guest 를 조인해야 함 | 해당 없음 | conversation_id → conversations.project_id·client_id · reply_to_message_id | 고객 마지막 글 vs 직원 마지막 글로 «미응답/답 기다림» 계산 가능 | 화면 문(projects.js)은 `message.create` 감사를 안 남김(옛 문 conversations.js 만 남김) — 메시지 행이 있으니 실해는 적음. 직원 메시지 시점에 «응대함» 이벤트가 따로 없다 | 메시지에 `sender_side`(customer/staff/ai/system) 를 저장 시점에 박거나 읽기 뷰 한 함수로 | dev 90일 920행 · 사람 글 텍스트 651 중 감사 짝 293(45%) · message.create 감사 864 중 571 은 대상 메시지가 이미 없음(지운 방) |
| Q talk | 고객이 보냄 | 위 + «고객 문의 열림» | **정상 기록** + convCare.onCustomerMessage 가 응대 상태를 open 으로 | `messages` + `conversation_care`(state_changed_by NULL = 자동) | 고객/게스트는 조인으로만 | care 상태는 덮어쓰기 | 같음 | 미응답 문의 판정 | 자동 재오픈은 **감사 없음**(사람 변경만 `conversation.care_state`) → 재오픈 이력이 남지 않음 | 자동 전이도 이력 행 남기기 | convCare.js:154-186 · care 5행 중 4행 state_changed_by NULL |
| Q talk | 게스트 링크로 보냄 | 위 + 링크 id | **정상 기록** | `messages.meta.guest.link_id` · guest_links.message_count·last_used_at | 그림자 사용자(users.is_guest=1) | - | 링크 → conversation_id·project_id·client_id | 고객 회신 신호 | - | - | guestMessage.js:45,89 · 90일 게스트 글 22 |
| Q talk | Cue 가 답함(자동/초안) | AI 표시·모델·근거·승인자 | **정상 기록** | `messages.is_ai=1`·ai_mode_used·ai_draft_approved_by/at · 감사 `cue.message`·`cue.draft_approve/reject/superseded`·`cue.no_reply` | is_ai + sender_id=businesses.cue_user_id | - | conversation_id | Cue 응답을 «직원 응대» 로 칠지 정책 필요 | 초안 상태가 메시지 칸 여러 개에 흩어짐 | - | 90일 is_ai 206 · draft 94 · 승인 23 · cue.message 감사 138 |
| Q talk | 카드 게시(문서·서명·청구·공유) | 카드 종류·대상 id | **정상 기록** | `messages.kind='card'`·meta | 사람 | - | meta 안 대상 id · `messages.invoice_id`(0건 사용) | 서명 요청·청구 보냄 = 진행 신호 | `messages.task_id`·`invoice_id` 칸이 있는데 **0건** — 카드 대상은 meta JSON 에만 | 카드 대상 키를 정규 칸으로 | 90일 card 63 · task_id/invoice_id 채움 0 |
| Q talk | 메시지 수정 | 수정 전후 본문·시각 | **불완전 기록** | `messages.is_edited·edited_at` + 감사 `message.edit` | 사람(본인만) | **이전 본문이 사라진다**(content 덮어쓰기, 감사에 old/new 없음) | - | 낮음 | 합의 내용(일정·금액) 수정 시 근거 소실 | 감사 old/new 에 본문 앞부분 또는 수정 이력 테이블 | conversations.js:1296,1310 · 90일 is_edited 10 · 감사 4 |
| Q talk | 메시지 삭제 | 삭제자·시각 | **정상 기록**(마스킹) | `is_deleted·deleted_at` + 감사 `message.delete` | 사람 | 원문 DB 유지 | - | - | 삭제자 칸 없음(감사에만) | - | 90일 46 · 감사 39 |
| Q talk | 반응 | 누가·무엇 | **불완전 기록** | `message_reactions` 행(취소 시 destroy) | user_id | 취소 흔적 없음 | message_id | 👍 를 «확인/동의» 신호로 쓸 수 있음 | 감사 없음·취소 이력 없음 | 자동화에 쓰려면 created_at 이력 유지 | 전체 1행(사용 거의 없음) |
| Q talk | 전달 | 원본 방·메시지 → 새 메시지 | **정상 기록**(분산) | 새 `messages.meta.forwarded` + 감사 `message.forward`(원본 id 는 감사에만) | 사람 | - | 원본 id 감사 newValue | 낮음 | 메시지만 보고는 원본 추적 불가 | - | 90일 fwd 31 · 감사 23 |
| Q talk | 읽음 | 누가 언제까지 읽었나 | **불완전 기록** | `conversation_participants.last_read_at`(커서 덮어쓰기) · 관련 알림 read_at | 사람 | 이전 값 소실(이력 없음) | conversation_id | «고객이 우리 답을 읽었나» 는 **지금 시점만** 판정 가능 | 메시지별 읽음 시각 없음 · 참여자 2889 중 last_read_at 129(4%) | 필요하면 고객 쪽 읽음만 이벤트로 | conversations.js:363-406 |
| Q talk | 고정/해제 | 누가 | 정상 기록 | pinned_at·pinned_by_user_id + 감사 message.pin/unpin | 사람 | - | - | 낮음 | - | - | 감사 10/10 |
| Q talk | 첨부·기존 파일 연결 | 파일 ↔ 메시지 | 정상 기록 | message_attachments · 감사 message.attach_existing | 사람 | - | file_id | 산출물 전달 신호 | - | - | 감사 160 |
| Q talk | 방 만들기·참여자 추가/제거·자동 참여·보관·재활성·삭제 | 방 생애 | 정상 기록 | 감사 conversation.participant_add/remove/auto_join/archive/reactivate/delete · conversations.archived_at/by | 사람 / 고객 글로 자동 재활성(reason) | 일부 old/new | project_id·client_id | 프로젝트 종료 판단 보조 | - | - | 감사 122/50/48/14/5/25 |
| 팀 공지 | 공지 작성·수정·읽은 사람 | | 정상 기록 | messages + 감사 announcement.create/edit(old/new 있음) · 읽은 사람은 last_read_at 로 계산 | 사람 | 있음 | - | 낮음 | - | - | 감사 9/4 |
| Q talk | 외부 에이전트(MCP)가 채팅 쓰기 | | **기록 불필요**(표면 없음) | registry 에 채팅 쓰기 도구 없음 | - | - | - | - | - | - | services/agent/registry.js grep |

### 2-2. 응대 상태 (ConversationCare)

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 응대 상태 | 사람이 open/hold/resolved 변경 | 전이 이력 | **정상 기록**(감사로) | `conversation_care`(현재값) + 감사 `conversation.care_state`(old/new) | 사람(state_changed_by) | 있음 | conversation_id(→client·project) | «해결» = 문의 끝 근거 | 별도 이력 테이블 없음 — 감사가 유일 이력 | - | convCare.js:252-262 · 감사 153 |
| 응대 상태 | 담당자 지정 | | 정상 기록 | assignee_user_id·assigned_at/by + 감사 `conversation.care_assign` | 사람 / 기본값(assigned_by NULL) | 있음 | | 담당 기준 대기열 | - | - | 감사 152 |
| 응대 상태 | 고객이 다시 쓰면 자동 open / 첫 글로 행 생성 | 자동 전이 | **불완전 기록** | 현재값만 덮어씀(state_changed_by NULL) | cron 아님·시스템 | **이전 상태 소실** | | 재문의 감지 | 감사 없음 | 자동 전이도 감사(acting=system) | convCare.js:154-186 |
| 응대 상태 | «미응답»(고객 글 뒤 직원 답 없음)·«고객 답 기다림» | 상태 | **미기록**(상태 값 없음) | 상태는 open/hold/resolved 뿐 · 첫 응답 시각·마지막 직원 답 시각 칸 없음 | - | - | - | 사례 F 핵심 | 직원이 답해도 상태가 안 바뀜(설계상 «직원 글은 상태를 안 바꾼다») | 메시지에서 파생하는 읽기 함수(마지막 고객 글 시각·마지막 직원 글 시각) 한 벌 | 설계 문서 결정표 |

dev 실측: conversation_care 5행 모두 open(나머지는 시험 정리로 지워짐 — 감사는 153건인데 현재 행 5).

### 2-3. Q mail

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 수신 | 메일 받음(5분 cron) | 메시지·발신·분류 근거 | **정상 기록** | `email_messages`(direction inbound) · `email_threads.triage·triage_criterion·reply_needed(_reason,_at)` | cron · from_email | 분류는 현재값만 | thread.client_id·project_id(자동 매칭 mailLink) | 새 요청 발견·고객 회신 감지 | 분류·reply_needed 자동 전이 이력 없음(사람 변경만 감사) | - | 90일 inbound 5532(+스팸 314) · 최신 12-07 04:09 |
| 발송 | 답장·새 메일·전달(PlanQ 에서) | 보낸 사람·수신자·성공/실패 | **정상 기록**(성공·거부·꺼짐) | `email_messages` outbound · sent_by_user_id · `delivery_status`(sent/failed/suppressed) · delivery_error | 사람 | - | thread_id(→client·project·reply_task_id) | 회신 완료 근거 · 답장 없음 계산 | ★ **SMTP 예외(로그인 실패 535 등)로 던지면 행을 안 만들고 502 만 돌려준다 — 실패가 어디에도 안 남음**(콘솔 로그뿐) | 실패도 outbound 행(failed) 또는 감사로 | email_threads.js:1263-1271 · outbound delivery: sent 246·delivered 5·suppressed 24·failed 2 |
| 발송 | 업체 메일 프로그램(Gmail 등)에서 직접 보낸 답 | 우리가 답했다는 사실 | **불완전 기록** | 보낸편지함 동기화로 outbound 행(source_folder='sent') · `ownCopy` 면 reply_needed 해제 | **보낸 사람 모름** — sent_by_user_id 채움 246 중 3 | - | thread | 회신 여부는 판정 가능(방향) · 누가 했는지는 못 앎 | mailReplyTask 는 주소로 멤버를 찾아 보완(viaImapCopy) | 발신 주소 → 멤버 매핑 결과를 행에 저장 | emailImapCron.js:1043,1097,1111-1121 · source_folder sent 233 |
| 회신 여부 | 스레드에 우리 답이 있나 | | **정상 기록**(파생) | `email_threads.last_message_direction`·`last_inbound_message_id`·reply_needed_reason='replied' | - | - | - | 완료 근거 | - | - | reason replied 145 |
| 답장 없음 | 우리가 보냈는데 고객 회신 없음 | 상태·알림 | **정상 기록**(판정은 계산, 알림은 notify) | 판정 `services/mailFollowUp.followUpState` (마지막 outbound · 실제 발송됨 · 내부끼리 아님 · 문턱 `follow_up_days` 기본 3일) · 알림 `notifications.event_kind='mail_followup'`(문턱 넘는 날 1회) | cron(자정) | - | entity_type email_thread | **사례 F 그대로 사용 가능** | 알림 1회 외 상태 저장 없음(매번 계산) · 받는 사람은 sent_by_user_id 없으면 계정 주인 | - | 현재 판정 대상 185 스레드(PlanQ 발송 기록 있는 것 11) · 알림 90일 3건 |
| 상태 | 답변 필요로/불필요/확인완료/스팸/스팸 아님/확인 권장 | 전이 | **정상 기록**(사람) | 감사 mail.mark_reply_needed / dismiss_reply / mark_handled / mark_spam / mark_not_spam / mark_review / bulk_* (old/new) | 사람 | 있음 | thread | 대기·완료 | 자동 전이(cron 재분류 retriage 1884건 등)는 이유 칸만 | - | 감사 9/1/131/2/13/12 |
| 담당 | 답변 담당 지정 → 업무 생성 | 업무 연결 | **정상 기록** | 감사 `mail.assign` · `email_threads.reply_task_id` · tasks.created_via='mail_reply'·email_thread_id | 사람 | 있음 | task ↔ thread 양방향 | 답장 보내면 업무 자동 완료(담당자=보낸 사람일 때) | 남이 답하면 댓글만 | - | 감사 306 · mail_reply 업무 90일 3(완료 1) |
| 팔로우·라벨·스레드 병합 | | | 정상 기록 | 감사 mail.thread_update / mail_label.* / mail.thread_merge(_undo) | 사람 | 있음 | | 낮음 | - | - | 감사 12/35/19 |
| 읽음 | 사람별 읽음 | | 불완전(커서) | `email_thread_participants.last_read_message_id·last_read_at·marked_unread` | 사람 | 덮어쓰기 | | 낮음 | 이력 없음 | - | 참여 182 중 174 |
| 초안 | 사람/외부 에이전트가 초안 | | 정상 기록 | `email_drafts`(user_id) · 에이전트는 agent 감사(execute.js audit) | 사람/에이전트 구분은 감사로만 | - | thread_id | 낮음 | 초안 행에 «에이전트가 씀» 표시 없음 | - | drafts 27 |
| 시스템 메일 | 알림·초대·서명 요청 메일 | 성공/실패/건너뜀 | **정상 기록** | `email_logs`(status·template·related_entity·business_id·initiated_by) | 시스템/사람 | - | related_entity_type/id | 발송 실패 감지 | dev 는 발송 꺼짐이라 대부분 skipped · business_id 빈 칸 많음(플랫폼 알림) | - | 90일 sent 52 · skipped 62380(notify:feedback 41138) · failed 0 |
| 메일↔업무 후보 | 스레드에서 업무 추출 | | 정상 기록 | `task_candidates.email_thread_id·source_email_message_ids` · 감사 task_candidate.reject | Cue/cron | - | thread | 신규 업무 발견 | - | - | 메일 후보 3(최신 12-07) |

### 2-4. 알림·푸시

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|
| 앱 안 알림 | 알림 생성·읽음 | | 정상 기록 | `notifications`(event_kind·actor_user_id·entity_type/id·read_at·email_escalated_at) | actor 칸 | entity | «알림을 봤나» | ★ **채팅 메시지 알림(화면 문 projects.js)은 actorUserId 를 안 넘겨 actor 가 빈다** — message 1367 중 actor 204 · mail 2202 중 0 | notifyMany 호출에 actorUserId 추가 | projects.js:1684-1712 · chatPost.js:103 은 넘김 |
| 푸시 | 발송 결과 | 성공/만료/실패/건너뜀 | **불완전 기록** | `push_logs`(user_id·status·status_code·category·payload_title) | - | **알림 id·업무 키 없음** · notify 경유 푸시는 category 도 NULL | 푸시 실패 감지 정도 | 알림 행과 못 잇는다 | category=eventKind · notification_id 저장 | 90일 skipped 57763 · sent 1791 · expired 23 · category NULL 대부분 · notifications.js:361 |
| 푸시 | 기기 도달 확인(ack) | | **미기록**(콘솔 로그만) | routes/push.js:315 console.log | - | - | - | - | 필요 없으면 기록 불필요 | |
| 미읽음 에스컬레이션 | N분 안 읽은 알림 → 메일 1회 | | 정상 기록 | notifications.email_escalated_at + email_logs template unread_escalation | cron | | | - | - | escalated message 1090 · email_logs 2044 |

---

## 3. dev DB 실측 (그대로 친 쿼리)

```sql
-- 메시지
SELECT COUNT(*), SUM(created_at>=NOW()-INTERVAL 90 DAY), MAX(created_at) FROM messages;            -- 1067 / 920 / 2026-12-07 03:33
SELECT kind,is_ai,is_internal,COUNT(*) FROM messages WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY 1,2,3;
  -- text 사람 공개 627 · text 내부메모 24 · text Cue 206 · card 63
-- 보낸 쪽 분포(90일, 조인 판정)
  -- 대표 321 · 멤버 233 · 고객 76 · 게스트 22 · Cue 206 · ai 역할 멤버 3 · 판정 불가 17(플랫폼 안내방 등)
SELECT SUM(is_edited),SUM(is_deleted),SUM(reply_to_message_id IS NOT NULL),SUM(task_id IS NOT NULL),SUM(invoice_id IS NOT NULL) ...
  -- 수정 10 · 삭제 46 · 답장 11 · task_id 0 · invoice_id 0 · 전달 31 · Cue 초안 94 · 승인 23
-- 감사 대비
  -- message.create 감사 864(90일) 중 571 은 메시지가 이미 없음 · 사람 텍스트 651 중 감사 짝 293
-- 방
SELECT channel_type,status,COUNT(*),SUM(project_id IS NOT NULL),SUM(client_id IS NOT NULL) FROM conversations GROUP BY 1,2;
  -- internal 198(프로젝트 76) · customer 95(프로젝트 74·고객 41) · platform 97
SELECT state,COUNT(*) FROM conversation_care GROUP BY state;  -- open 5 (state_changed_by NULL 4)
SELECT COUNT(*) FROM message_reactions;  -- 1
SELECT COUNT(*),SUM(last_read_at IS NOT NULL) FROM conversation_participants; -- 2889 / 129
-- 메일
SELECT direction,source_folder,COUNT(*),SUM(created_at>=NOW()-INTERVAL 90 DAY),MAX(sent_at) FROM email_messages GROUP BY 1,2;
  -- inbound inbox 11376(90일 5532) · inbound spam 314 · outbound sent 233 · outbound inbox 44
SELECT delivery_status,COUNT(*),SUM(sent_by_user_id IS NOT NULL) FROM email_messages WHERE direction='outbound' GROUP BY 1;
  -- sent 246(보낸 사람 3) · delivered 5 · suppressed 24 · failed 2
SELECT status,triage,COUNT(*),SUM(reply_needed),SUM(client_id IS NOT NULL),SUM(project_id IS NOT NULL),SUM(reply_task_id IS NOT NULL) FROM email_threads GROUP BY 1,2;
  -- 9,396 스레드 · 고객 연결 20 · 프로젝트 연결 9 · reply_task 2 · 답변 필요 180
SELECT COUNT(*) FROM email_threads WHERE last_message_direction='outbound' AND status NOT IN('archived','spam') AND last_message_at<NOW()-INTERVAL 3 DAY; -- 185
SELECT status,COUNT(*) FROM email_logs WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY 1; -- sent 52 · skipped 62380 (dev 발송 꺼짐)
-- 알림·푸시 (90일)
SELECT event_kind,COUNT(*),SUM(read_at IS NOT NULL),SUM(actor_user_id IS NOT NULL),SUM(entity_type IS NOT NULL) FROM notifications ... GROUP BY 1;
  -- feedback 40610 · mail 2202(actor 0) · task 1532 · message 1367(읽음 432·actor 204) · mention 17 · mail_followup 3
SELECT status,category,COUNT(*) FROM push_logs WHERE created_at>=NOW()-INTERVAL 90 DAY GROUP BY 1,2;
  -- skipped/NULL 57763 · sent/NULL 1791 · skipped/message 143 · expired 23
-- 업무 연결
SELECT COUNT(*),SUM(conversation_id IS NOT NULL),SUM(email_thread_id IS NOT NULL) FROM tasks; -- 636 / 6 / 3
SELECT COUNT(*) FROM messages WHERE task_id IS NOT NULL; -- 0
SELECT conv,mail,status,COUNT(*) FROM task_candidates ... -- 대화 출처 12 · 메일 출처 3 (pending 6)
-- 감사 action (90일, 이 영역): guest_link.create 941 · message.create 864 · guest_link.revoke 483 · mail.assign 306 ·
--   message.attach_existing 160 · conversation.care_state 153 · care_assign 152 · cue.message 138 · mail.mark_handled 131 ·
--   conversation.participant_add 122 · message.delete 39 · message.forward 23 · message.edit 4 · booking.confirm 402(캘린더)
```
(dev 는 시험 데이터가 대부분 — 비율은 «기록이 되느냐» 확인용, 실사용 분포 아님.)

---

## 4. 답할 것 (a)~(e)

**(a) 메시지** — `messages` 행 자체가 원장이다(보냄·카드·Cue·게스트 모두 한 테이블). 수정은 `is_edited/edited_at` 만 남고 **이전 본문은 사라진다**. 삭제는 마스킹(원문 유지)+감사. 반응은 행 생성/삭제뿐(이력 없음). 전달은 새 메시지 `meta.forwarded` + 원본 id 는 감사에만. 읽음은 **참여자별 커서(last_read_at) 하나를 덮어쓴다** — 메시지별 읽음 시각·이력 없음. 보낸 쪽 구분: Cue 는 `is_ai=1`(+cue_user_id)로 바로 갈리고, 고객/직원은 **메시지에 칸이 없어** business_members·clients·users.is_guest 조인으로만 가른다(90일 17행은 판정 불가).

**(b) 메일** — 발송 결과는 `email_messages.delivery_status`(sent/failed/suppressed)로 남지만 **SMTP 예외 실패는 행이 안 생겨 기록 0**. 회신 여부는 `last_message_direction`·`reply_needed_reason='replied'` 로 판정 가능. «답 기다림» 은 `mailFollowUp.followUpState` 가 이미 결정론적으로 계산(마지막 outbound · 실제 발송됨 · 내부끼리 아님 · 대화별 문턱) + 문턱 넘는 날 `mail_followup` 알림 1회. 외부 메일 프로그램에서 보낸 답은 방향은 남지만 **보낸 사람이 거의 비어 있다**(246 중 3). 연결 키: `email_threads.client_id`·`project_id`(mailLink 자동 매칭, 주인 하나일 때만) · `reply_task_id` · tasks.`email_thread_id`/`source_email_message_id` · task_candidates.`email_thread_id`.

**(c) 응대 상태** — `conversation_care` 방당 1행: open/hold/resolved + 담당자. 사람 변경은 감사(old/new)로 이력, **고객 글로 인한 자동 재오픈은 이력 없음**. «미응답»·«고객 답 기다림» 상태는 **없다**(직원 답이 상태를 안 바꾸는 설계).

**(d) 업무 연결** — tasks 에 `conversation_id`·`source_message_id`·`email_thread_id`·`source_email_message_id` 칸이 있다. 메일은 답변 담당 업무(`mail_reply`)로 양방향 연결 + 답장 시 자동 완료가 **이미 동작**. 채팅은 칸만 있고 거의 안 채워진다(636 중 6, messages.task_id 0). 메시지 본문에서 업무를 참조하는 구조 칸은 없음(카드 meta 뿐). 추출은 task_candidates 로 대화·메일 둘 다 된다.

**(e) 사례 신호**
- B(상담 일정 확정 → 일정 조율 업무 완료): 예약 창구를 썼다면 `booking.confirm` 감사 + `calendar_events.booking_status`·`task_id` 가 쓸 만한 신호(캘린더 영역). **채팅·메일 본문으로 날짜를 합의한 경우는 구조 신호가 없다** — 메시지 텍스트를 Cue/추출기가 읽어야 함. 보조: care `resolved`, 메일 스레드 답장 후 고객 회신.
- F(고객 답변 대기): 메일은 `followUpState=awaiting_reply` 를 그대로 쓸 수 있다. 채팅은 «마지막 공개 메시지가 직원/Cue 쪽 + 이후 고객 글 없음 + N일» 을 메시지에서 계산해야 함(저장된 상태 없음). 고객 읽음 여부는 `conversation_participants.last_read_at`(현재값만)로 «읽고 답 안 함/안 읽음» 구분 가능.

---

## 5. 정리

**문제점 상위 5**
1. **메일 발송 예외 실패 미기록** — `email_threads.js:1263-1271` SMTP 예외면 502 만, 행·감사 0. 외부 발송 실패를 자동화가 못 본다.
2. **채팅 «누가 말했나(고객/직원)» 칸 없음** — 미응답·답 기다림을 매번 조인으로 계산해야 하고 퇴사 멤버·플랫폼 방은 판정 불가.
3. **응대 상태 자동 전이·메일 자동 분류 전이 이력 없음** — 사람 변경만 감사. «언제 다시 열렸나» 를 알 수 없다.
4. **메시지 수정 시 이전 본문 소실** — 합의 문장을 고치면 근거가 사라짐.
5. **알림/푸시 연결 약함** — 채팅 알림 actor 공백(화면 문 projects.js), push_logs 에 category·알림 id 없음.

**자동화에 바로 쓸 데이터**: messages(방·보낸 사람·시각·내부 여부·Cue 표시) · conversation_care(현재 상태·담당) · email_messages(방향·delivery_status·sent_at) · email_threads(reply_needed·last_message_direction·client/project·reply_task_id) · `mailFollowUp.followUpState` · mailReplyTask(답장=업무 완료) · task_candidates(대화·메일 출처) · notifications.read_at.

**추가 수집 필요**: 메시지 보낸 쪽(sender_side) · 발송 실패 행 · care/메일 자동 전이 이력 · 외부 발송 답장의 보낸 멤버 · 채팅 «마지막 직원 답 시각/첫 응답 시각» 파생값 · 메시지 수정 전 본문(감사 old).

| 개선 | 우선순위 | 난이도 | 위험 |
|---|---|---|---|
| 발송 예외도 outbound failed 행/감사로 | 높 | 낮(한 곳) | 낮 — 외부 발송 경로라 Fable gate 대상 여부 확인 |
| 채팅 미응답/답 기다림 파생 함수 한 벌(저장 X) | 높 | 중 | 낮(읽기만) |
| 메시지 sender_side 저장 | 중 | 중(백필 필요) | 중 — 운영 DB 백필 |
| care 자동 전이 감사 | 중 | 낮 | 낮 |
| 메시지 수정 old 본문 감사 | 중 | 낮 | 개인정보 — 마스킹 규칙(maskDeletedMessages) 과 충돌 검토 필요 |
| 채팅 알림 actorUserId · push category/notification_id | 낮 | 낮 | 낮 |

**개인정보·권한 메모**: 응대 상태는 고객에게 안 나가게 설계됨(직원 방송만). 메시지 수정 이력을 남기면 삭제 마스킹 화이트리스트와 같이 다뤄야 한다. push ack 는 무인증이라 DB 기록 시 남용 주의.

---

## 6. 검증 못 한 항목
- 운영 DB 분포(금지) — dev 는 시험 데이터·발송 꺼짐(email_logs 대부분 skipped)이라 실제 실패율 모름.
- `mailNotify`·`mailRead`·`mailRetriage` 내부 이력 기록 여부 — 머리말·grep 만.
- 옛 메시지 문 `conversations.js:1079` 를 아직 쓰는 화면이 있는지(화면 qtalk.ts 는 projects.js 문만 씀) — 시험 스크립트가 쓰는 것으로 추정(감사 571건이 지워진 메시지 대상).
- 외부 에이전트 초안 감사 action 이름 — `agent/execute.js` audit 함수 내부 미확인.
- support_room(플랫폼 고객센터) 상세·guest_inquiry 경로 — 감사 support.admin_read/send 존재만 확인.
