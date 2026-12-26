---
paths:
  - "dev-backend/routes/**"
  - "dev-backend/services/**"
  - "dev-frontend/src/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 실시간 데이터 반영·채팅 알림 검증

16. **🔥 실시간 데이터 반영 — 모든 페이지 강제 (사이클 N+38 박제)** — **사용자 호소 핵심: "리프레시 없이 즉시 보여야 한다".** 다른 사용자가 데이터 추가/수정/삭제하면 본인이 그 페이지를 열고 있을 때 **즉시 자동 반영**. 페이지 mount 시 다음 4 요소 모두 구현 필수:

    **(a) socket 연결 + business room join** — `io({ auth: token })` + `s.emit('join:business', businessId)` (cross-workspace 사용자는 모든 워크스페이스 room join). 재연결 시 `s.on('connect')` 에서 자동 재 join (TodoPage.tsx:122-124 패턴).

    **(b) backend broadcast 호출** — 데이터 변경 라우트는 모두 `io.to('business:${bizId}').emit('<event>', payload)` 호출. 라우트 추가 시 같이 broadcast 강제:
       - tasks: `task:new` / `task:updated` / `task:deleted`
       - candidates: `candidate:new` / `candidate:updated` (`routes/task_workflow.js` broadcast helper 참조)
       - messages: `message:new` (routes/conversations.js)
       - posts/files/kb/invoices/events: 같은 패턴 — entity 별 event 명. 누락 시 사용자 호소 "갱신 안 됨" 반복.

    **(c) frontend listener + silentLoad 또는 setState merge** — `s.on('<event>', debouncedReload)` (250ms debounce + 250ms 합치기) 또는 즉시 `setState((prev) => merge(prev, payload))`. list 큰 페이지는 silentLoad (server fresh — memory `feedback_visibility_refresh_server_fresh.md`), list 작은 페이지는 즉시 state merge.

    **(d) visibility/focus 복귀 안전망** — `useVisibilityRefresh(silentLoad)` 훅 추가. PWA background → foreground 또는 socket 끊김 → 재연결 시 missed event 회복. 모바일 PWA 에서 시스템이 socket 끊을 때 정합.

    **(e) 같은 탭 안 안전망 (선택)** — workflow 액션 (status 변경 등) 시 `window.dispatchEvent(new CustomEvent('inbox:refresh'))` + 페이지가 `window.addEventListener('inbox:refresh', debouncedReload)`. socket broadcast 와 별개로 자체 액션 즉시 sync (TaskDetailDrawer + TodoPage N+35 패턴).

    **(f) 서버가 거절한 소켓은 다시 붙지 않는다 (2026-10-01 박제)** — socket.io v4 는 미들웨어 거절(만료 토큰)이면
       자동 재연결을 멈춘다(`active:false`). 오래 연 화면이 배포·끊김 뒤 영영 실시간 0 이었다(메일 목록 신고).
       `services/socket.ts` 가 토큰 갱신 후 직접 `connect()` 하고, 재연결마다 `window` 에 `socket:reconnected` 를 쏜다 —
       **끊긴 동안 온 broadcast 는 다시 오지 않으므로** 실시간이 중요한 화면은 그 신호에 silentLoad 를 건다(MailPage 선례).

    **검증 시나리오 — 신규 페이지 추가 시 필수 통과:**
       1. **2 브라우저 탭** (다른 사용자 시뮬레이션) — A 가 추가/수정 → B 가 그 페이지 열고 있으면 즉시 보임 (≤ 1초)
       2. **socket 끊김** — 모바일 background 5분 후 foreground → 그 동안 다른 사용자가 추가한 데이터 즉시 보임
       3. **다중 디바이스** — 같은 사용자 데스크탑 + 모바일 동시 접속. 한 쪽 액션 → 다른 쪽 즉시 반영 (`user:N` socket room)
       4. **새로고침 불필요** — F5 안 눌러도 페이지 자체가 갱신. F5 누르면 리셋 — 사용자 호소 "리프레시 안 해도" 보장

    **신규 페이지 / 라우트 추가 시 체크리스트:**
       - [ ] backend route 가 `broadcast()` 호출하는가?
       - [ ] frontend 페이지가 socket listener 등록하는가?
       - [ ] silentLoad 함수가 200~250ms debounce 되는가?
       - [ ] `useVisibilityRefresh` 등록되어 있는가?
       - [ ] 다른 탭에서 변경 시 즉시 보이는지 visual 검증했는가?

    **회귀 사례 (N+35~):**
       - 확인필요 카드 (Dashboard/TodoPage) — socket broadcast 정합인데도 silentLoad debounce 지연 → window CustomEvent 안전망 추가
       - MemoPopup → QNote sync — backend Q note 가 별도 FastAPI 라 socket.io 사용 X → window CustomEvent 패턴
       - task_workflow.js 8 라우트 broadcast 누락 (옛) → `broadcast(req, task)` 호출 강제

    **박제: 신규 모든 페이지/라우트 작성 시 이 16번 항목을 체크리스트로 사용. 누락 시 사용자 호소 회귀 반복.**

16-P. **공개(무인증) 페이지도 다시 읽는다 — 소켓을 못 쓰므로 방식이 다르다 (2026-09-13 박제)**

> Irene: *"문서를 수정했는데도 링크에서 이전 내용으로 나와. 수정한 내용 실시간으로 반영되게 해줘."*

**서버가 신선하다고 화면이 신선한 것이 아니다.** 2026-09-13 실측 — `/api/posts/public/:token` 은
`no-store` 였고 OG 도 DB 직독이었다. 그런데 **공개 페이지 12종이 전부 mount 때 한 번 읽고 끝**이라,
링크를 열어 둔 채 원본을 고치면 보는 사람은 새로고침 전까지 옛 내용을 봤다.

- 공개 라우트는 **socket.io 가 JWT 를 요구해서 16번의 (a)(b)(c) 를 그대로 쓸 수 없다.**
  대신 **`hooks/usePublicRevalidate`** 한 벌 — 탭 복귀(`visibilitychange` + `focus` **둘 다**) 재조회 +
  보이는 동안만 60초 폴링. **숨으면 멈춘다**(공개 라우트는 인증이 없어 rate-limit 만이 방어선이다).
- **`silent` 재조회는 화면을 되돌리지 않는다.** 로딩 스피너·에러 화면·비밀번호 잠금 화면으로 떨어지면
  갱신이 아니라 고장으로 읽힌다. 실패는 삼키되 **보고 있던 내용은 그대로 둔다**(410 만료만 예외 — 그건 알려야 한다).
- **입력 중에는 끈다(`enabled: false`).** 갱신이 끼어들면 사용자가 쓰던 것이 사라진다:
  서명은 `phase === 'review'` 일 때만(OTP·캔버스 단계에서 `reload` 가 phase 를 다시 계산하면
  **그리던 서명이 날아간다**) · 청구서는 모달 열림 중 정지.
- **비밀번호로 연 페이지는 같은 자격으로 다시 읽는다** — `pwRef` 에 성공한 비밀번호를 남기고,
  401 에는 `if (silent) return`. 안 그러면 **갱신이 곧 잠금**이 된다.
- 새 공개 페이지를 만들면 이 훅을 붙인다. 검증은 "링크를 연 채 DB 로 원본을 바꾸고 탭 복귀" —
  **수정 직후엔 그대로(음성 대조군) → 복귀 후 바뀜** 둘 다 잰다.

## 검증 시나리오 — 채팅·알림 (사이클 N+12 박제)

채팅·알림 영역 (Q Talk, NotificationToaster, push, socket) 기능 추가/수정 시 **아래 4 시나리오 모두 검증**. 활성 시나리오 하나만 통과시키면 회귀가 운영까지 도달함 (N+11 → N+12 회귀 실사례).

1. **활성 conv 외 conv 메시지** → 사이드바 토탈 unread +1 + 좌측 리스트 conv row unread +1 + (활성 tab 이면) NotificationToaster 토스터 + ping 사운드
2. **background → foreground 복귀** → 백그라운드 동안 다른 conv 에 도착한 메시지로 사이드바·리스트 unread 갱신 (활성 conv 의 messages 만 복원 ≠ 검증 완료)
3. **OS push 실제 도착** (in-app 토스터와 분리) → 데스크탑·모바일 둘 다 background tab. 다른 user 가 메시지 → 두 디바이스 모두 OS notification + PushLog status='sent'. test push (디바이스 알림 테스트) 통과 ≠ 실제 채팅 push 도착 보장
4. **다중 디바이스 동기화** → 같은 user 데스크탑 + 모바일 동시 접속. 한 쪽에서 conv 읽음/핀 → 다른 쪽 자동 반영 (`user:N` socket room broadcast)

박제: `feedback_chat_notification_verification.md`.

---


## 시스템 안내줄(kind='system') — 보이지만 세지 않는다 (2026-12-14 · Irene «채팅방에 초대되면 … 안내멘트» · Fable 설계 `docs/CHAT_JOIN_NOTICE_DESIGN.md`)
- 만드는 문은 **`services/convSystemMessage.postJoinNotice` 하나**(가드 `--category=systemmsg`). 넣는 곳: 수동 초대 · `project_channel.joinUsersToConversations({notice:true})`(자동 참여 켜기·프로젝트 멤버 추가·인수인계 — 방마다 한 줄로 묶음) · 응대 담당 지정. 방 만들며 넣기·«전체» 방·안내방·AI·게스트·말해서 참여자는 넣지 않는다.
- 직원 전용(`is_internal=1` — 고객·게스트 술어가 닫는다) · 방송은 **`message:system` 을 `conv:<id>:staff` 에만**(message:new 아님 → 토스트·안읽음·목록 미리보기·소리 0) · `last_message_at`·notify 안 건드림.
- **안읽음·미리보기 SQL 은 `utils/messageVisibility.countedSql`** 한 벌(staff/clientVisibleSql 직접 호출은 가드가 막는다). 직원 쪽 읽기(업무 추출·AI 도구·검색·응답 통계·상담 «답할 차례»·Cue 문맥·고객 타임라인)는 `kind <> 'system'`. 편집·삭제·고정·반응·첨부·답장 대상은 409/없음.
- 화면 `pages/QTalk/chatLines.tsx` `SystemLineRow`(meta.system → i18n `qtalk:system.*`, 모르는 type 은 body).

## Cue 대화 기록 동기화 (2026-12-14 · `docs/CUE_HISTORY_SYNC_DESIGN.md`)
- 저장은 `/api/cue/help` 끝 한 곳 → `user:N` 방에 `cue:history_changed`(번호만 — 본문은 싣지 않는다) → 받은 기기가 HTTP 로 다시 읽는다. 창 복귀(visibilitychange)·`socket:reconnected` 도 다시 읽기.
- 흘려 받는 중 온 신호는 끝난 뒤 처리(`pendingSignalRef`) — 받는 중 덮으면 쓰던 답이 사라진다. 보낸 기기 자신은 turn_id 로 건너뛴다.
- 회귀 `--suite cuehistory` ③(폰 두 대 · 새로고침 없이 ≤10초).

### Cue 업무 목록·지금 상태 (2026-12-26 P1-A · `docs/CUSTOMER_AI_OUTCOME_PLAN.md` 6장)
- 업무 여러 개는 `create_task_list` 하나로 받고 서버가 «부탁받은 개수»(`cueTaskCount` — 사용자 말에서 먼저 센다)와 대조한다 — 다르면 한 번만 다시, 그래도 모자라면 카드가 «N개 중 k개». 프롬프트 문구를 늘려 막지 않는다. 한 곳 `services/cueTaskList.js`.
- 이 도구와 `note_schedule_request` 는 앱 안 Cue 전용(레지스트리에 넣지 않는다 — 외부 AI 앱에 없음). 음성은 종전 `create_task` 여러 번.
- **만든 업무 번호는 서버가 적는다**(`confirmCard` — 턴 행 잠금 · `created_ids`·`result.task_ids`). 화면이 보낸 번호를 믿지 않는다. 옛 묶음 기록은 첫 번호와 개수뿐이라 상태를 지어내지 않는다.
- 대화를 읽는 새 응답을 만들면 `attachTasks` 를 같이 부른다 — 읽을 때마다 `taskListWhere` 로 다시 거르고, 못 보는 업무는 카드에서도 제목을 지운다.
- 새 목록이 저장되면 앞 초안은 닫힌다(`superseded`) — 둘 다 살아 있으면 같은 업무를 두 번 만든다.
- 예약 요청 기록(`cue.schedule_request`)은 종류·날짜만(원문·사람 없음), 같은 회사·종류 하루 1건. 세기 `node dev-backend/scripts/cue-schedule-requests.js`.
- 회귀 `node dev-backend/scripts/check-cue-task-list.js`(AI 0회) · `--suite cuetasks` · 진짜 AI `node dev-backend/scripts/cue-quality/task-count.js`(60회 ≈ $0.8).


## Cue 넘김 — 직원 전용 표시 (2026-12-16 · Fable 원인 판정 `docs/CUE_SILENCE_CAUSE_2026-12-15.md` 2·3번)
- Cue 가 답하지 않고 넘긴(handoff) 고객 글 아래 직원에게만 «Cue 가 답하지 않고 넘김 — 사유». 원천 = 감사 `cue.no_reply` 하나 — **Message 행을 만들지 않는다**(안읽음·미리보기·고객 응답 0).
- 한 곳 `services/cueHandoff.js`: 붙이기 `attachCueHandoffs`(직원 판정은 `isStaffScope` — «고객 아님» 으로 가르지 않는다) · 신호 `emitCueHandoff` → `conv:<id>:staff` 의 `cue:handoff`(번호·사유만). 메시지를 읽는 새 길을 만들면 이 함수를 같이 부른다.
- 사유는 고정 목록 `HANDOFF_REASONS`(no_source·needs_person_action·needs_promise·sensitive·unparsed·llm_failed — Fable 확정). 목록을 바꾸는 것은 판정 조건 변경 → Fable. 화면 `pages/QTalk/CueHandoffNote.tsx` 는 목록 밖을 «기타» 로 보인다. none 은 표시하지 않는다. 고객에게 «넘겼습니다» 안내는 보내지 않는다(12-15 Irene A).

## 대화방 소켓 입장·회수 — 문 하나씩 (2026-12-23 · Fable 원인 판정)
- 입장 판정은 `services/conversationRoomJoin.requestJoin` 한 곳 — 창 하나가 목록의 방 200여 개를 한꺼번에 부르므로 **묶어서 한 번** 판정한다. 방마다 따로 조회하면 DB 연결이 약 1초 꽉 차 그동안 모든 화면이 같이 기다린다(메일 초안 «3초 넘게 안 뜸» 이 세 번 돌아온 원인).
- 대화방에서 소켓을 빼는 것은 `services/socketRevoke.leaveConversationRooms` 로만(회수 번호를 올린다 — 안 올리면 판정 중이던 입장이 회수 뒤에 들어간다). 가드 `--category=broadcast`. **권한 행을 커밋한 뒤** 부른다.
- **뺄지는 «방 종류» 가 아니라 «이제 못 보는가» 로 정한다**(2026-12-24 Fable) — 대화방 내보내기 `leaveConversationIfHidden`(판정 = 입장과 같은 `canAccessConversation` · 실패하면 뺀다), 역할 변경 두 문(PUT·PATCH `…/role`) `syncRoomsToRole`(못 보는 대화방·숨은 프로젝트 방). 옛 «사적 방일 때만» 은 2026-11-06 뒤로 프로젝트·고객 방 내부 메모를 새게 했다.
- **고객 보관·해제·삭제·프로젝트에서 빼기** → `syncRoomsToRole`(대화방 + `project:<id>:client`) · **프로젝트 연결 끊기** → `leaveHiddenConversationRooms`(든 사람 전부 다시 판정)(2026-12-24). 연결 직후 고객 자동 입장(server.js `autoJoinUserBusinesses`)도 참여자 행만 보고 들이지 않고 `requestJoin` 을 거친다 — 참여자 행은 보관·삭제 뒤에도 남아 새로고침하면 되돌아왔다.
- **프로젝트에 걸린 방은 «지금 그 프로젝트의 고객» 일 때만 고객에게 열린다**(2026-12-24 Fable) — 목록(`conversationListWhere`)·접근·실시간(`canAccessConversation`)·글 읽기(`convReadDenied`)가 같은 선(`scope.projectClientProjectIds`). 참여자 행·고객 행이 남아 있어도 프로젝트에서 뺐으면 닫힌다. 한쪽만 고치지 않는다. **고객 채널(customer)이 아닌 프로젝트 방**은 참여자로 들어 있어도 넷 다 닫힌다. 다시 넣는 문(`POST /projects/:id/clients`)은 `rejoinWanted` 를 부른다. 해당자 세기 `dev-backend/scripts/client-access-gap.sql`(읽기 전용).
- **새 글 알림도 «지금 그 방을 볼 수 있는 사람» 에게만**(2026-12-24 Fable) — 참여자 행으로 받는 사람을 모으는 문(`chat_actions` 글 · `chatPost` 카드·전달 · `invoiceDelivery` 청구서 카드)은 `notifyMany` 앞에서 `services/convReadAccess.openRecipients` 를 부른다(멤버는 통과, 멤버가 아니면 `canAccessConversation`). 방 글을 참여자에게 알리는 새 문도 같이 부른다.
- **고객 보관 = 접근 끊김**(D97) — 연결 줄(`project_clients`)은 남기고 `services/clientAccess.liveProjectLinks` 가 뺀다. 고객에게 프로젝트를 열거나 실시간을 보내는 새 자리는 `contact_user_id` 를 직접 읽지 말고 이 함수를 부른다(HTTP·소켓·업무 실시간이 같이 쓴다).
- 화면은 방 신청을 한 번만 보낸다 → 회수한 방은 다시 초대·승격 때 서버가 `conversationRoomJoin.rejoinWanted` 로 다시 **판정**해 들인다. 참여자를 넣는 새 문을 만들면 같이 부른다.
- 검사 `cd dev-backend && node scripts/check-conv-room-join.js`(옛 판정과 같은지 + 회수 경쟁 + 실제 서버 소켓으로 내보냄·강등·재초대·고객 보관/삭제·연결 끊기 · 시험 ws 6 에 만들고 지운다).
