# 채팅방 초대 안내줄 설계 (시스템 메시지 1호)

- 2026-12-14 · [Fable 설계 판정] · 조사 HEAD `5531b37b8` · 정찰 계획 `.claude/plans/qmxmneaig.md`
- Irene 원문: «채팅방에 초대되면 초대되었다고 안내멘트 들어가야 하는데 안들어가»
- 사실 확인: 기능이 없다(버그 아님). `messages.kind='system'` 은 ENUM 자리만 있고 쓰는 코드 0곳. **DB 변경 없음.**

## 0. 한 줄 결론

사람이 **이미 있는 방에 나중에 들어오면** 대화 가운데에 회색 한 줄 «김오너님이 이디자님을 초대했어요» 가 남는다.
이 줄은 **직원에게만 보이는 기록**이고, 안읽음·배지·미리보기·정렬·알림·AI 문맥 어디에도 «메시지» 로 세지 않는다.

## 1. 판정 (a)~(e)

### (a) 어느 문에 넣나 — «만들어진 뒤에 사람이 들어오는 문» 셋

| 문 | 넣나 | 문구 |
|---|---|---|
| ① 수동 초대 `POST /:businessId/:id/participants` (프로젝트 «채팅방에도 초대» 고르기 포함) — `created` 또는 `promoted` 일 때만 | 넣음 | A님이 B님을 초대했어요 (A=B 면 «B님이 들어왔어요») |
| ② `services/project_channel.joinUsersToConversations` — 자동 참여 켜기 · 프로젝트 멤버 추가 → 자동 참여 방 · 인수인계 | 넣음. **방마다 한 줄로 묶음**(여러 명) | 행위자 있으면 «초대했어요», 없으면 «들어왔어요» |
| ③ 응대 담당 지정으로 들어옴 `services/convCare.js`(2곳) | 넣음 | «B님이 들어왔어요» (by 없음) |
| 방 만들며 넣기(`POST /`·`/direct`·`project_actions`·`ensure*Channel`·`routes/conversations.js:594` 의 생성 중 호출) | **안 넣음** — 방 생성이 맥락 | |
| 고객 온보딩·게스트 링크 | 안 넣음 — 환영 메시지가 이미 있다 | |
| Cue 넣기 · AI 사용자 · 게스트 그림자 | 안 넣음 | |
| «전체» 팀 방 동기 · PlanQ 안내방(`supportRoom`) | 안 넣음 — 명단 = 멤버십, 일괄 동기가 줄을 쏟아낸다 | |
| `promoteSpeaker`(말해서 참여자) · `routes/team_channel.js:103` | 안 넣음 — 그 사람의 글이 곧 증거 | |

- `joinParticipant` 안에 넣지 않는다(트랜잭션·생성 루프에서 불린다). **호출부가 join 결과를 보고 명시적으로** 부른다.
- ②는 생성 중 호출(594)과 구분해야 하므로 `joinUsersToConversations({ …, notice: true })` 선택 인자로 켠다(기본 꺼짐 → 594 는 그대로).
- 문 자체(`postJoinNotice`)가 한 번 더 거른다: AI·게스트 사용자 제외, 팀 «전체» 방·안내방이면 아무것도 안 함, 남은 사람이 0명이면 안 만듦.

### (b) 나가기·내보내기 — 이번엔 안 한다
Irene 요청은 초대뿐. 저장 형태(`meta.system.type`)가 `'join'` 외 값을 받을 수 있게만 둔다. 화면은 모르는 type 이면 `content` 를 그대로 보여 준다(상태값 규약).

### (c) 고객·게스트 — **안 보인다 (직원 전용)**
- `is_internal = true` 로 저장한다. 기존 가시성 술어 한 벌(`utils/messageVisibility`)이 목록·미리보기·안읽음·검색·Cue 문맥·방송·게스트·게스트 메일 알림(`guest_notify`)을 **새 분기 없이** 닫는다.
- 근거: 2026-11-24 판정 «갑자기 다른 사람이 들어와 고객이 놀라는 일이 없게» · 게스트에게 직원 이름은 `guestPartyLabels` 규칙으로만 나가는데 안내줄의 이름 스냅샷은 그 규칙을 우회한다 · «우리 쪽 사정은 고객에게 알리지 않는다».
- 나중에 고객에게 열려면 별도 설계(게스트 이름 규칙 포함). 지금 닫아 두는 쪽이 되돌리기 쉽다.

### (d) 세는 곳 — 전부 «아님»
| 항목 | 판정 |
|---|---|
| 안읽음(목록·합계·앱 아이콘·확인 필요·오늘 리뷰) | 안 셈 |
| 목록 미리보기 | 안 나옴(마지막 «진짜» 메시지 유지) |
| `last_message_at`·목록 정렬 | 안 바꿈 |
| notify·푸시·토스트·소리·미읽음 메일 에스컬레이션 | 없음 |
| 번역·`promoteSpeaker`·응대 상태(`convCare`)·Cue 초안 닫기 | 없음 — **`postChatMessage` 를 거치지 않는다** |

- **방송은 새 사건 이름 `message:system`**, 방은 `conv:<id>:staff` 하나. `message:new` 로 보내지 않는다 —
  화면 6곳(`NotificationToaster`·`useUnreadTotal` 낙관적 +1·`useInboxCount`·`ChatTyping`·`SaleInboxList`·`PopoutInboxBand`)이
  날 `message:new` 를 메시지로 센다. 옛 번들(앱·캐시)도 모르는 사건은 무시한다. `emitConvWide` 는 쓰지 않는다(목록에 바뀔 것이 없다).
- 초대받은 본인에게 «초대됨» 알림을 보낼지는 이 설계 밖(지금도 없음 · 방은 `conversation:participants` 로 목록에 나타난다).

### (e) 저장 형태
```
kind: 'system', is_internal: true, is_ai: false
sender_id: 행위자(없으면 들어온 첫 사람)          // NOT NULL
content:   완성 문장(워크스페이스 default_language, ko/en) — «김오너님이 이디자님을 초대했어요»
meta: { system: { type: 'join', via: 'invite'|'project_member'|'auto_join_on'|'care_assign'|…,
                  by: { id, name } | null, users: [{ id, name }] } }
```
- `content` 를 비우지 않는 이유: 옛 번들·내보내기·모르는 읽기 지점이 **빈 말풍선** 대신 읽을 수 있는 문장을 보게.
- `name` 은 쓰는 순간의 **워크스페이스 표시명** 스냅샷(참여자 목록 GET 과 같은 해석 — `getMemberNameMap`, 고객은 그 목록이 쓰는 이름). 기록이므로 나중에 이름이 바뀌어도 그대로.
- 화면은 `meta.system` 으로 i18n 렌더, `content` 는 폴백. `qtalk.json` ko/en:

| 키 | ko | en |
|---|---|---|
| `system.name` | `{{name}}님` | `{{name}}` |
| `system.namesMore` | `{{names}} 외 {{count}}명` | `{{names}} and {{count}} more` |
| `system.joinBy` | `{{actor}}님이 {{names}}을 초대했어요` | `{{actor}} invited {{names}}` |
| `system.joinSelf` | `{{names}}이 들어왔어요` | `{{names}} joined` |

  이름은 3명까지 `, ` 로 잇고 넘으면 `namesMore`. `by` 가 없거나 `by.id` 가 users 에 있으면 `joinSelf`.

## 2. (f) 시스템 메시지를 빼는 곳 — 한 술어

`utils/messageVisibility.js` 에 **더한다**(기존 세 판은 그대로 — «보이는가» 와 «세는가» 는 다른 질문):

```js
isSystemMessage(m)                  // 메모리 판
NOT_SYSTEM_WHERE = { kind: { [Op.ne]: 'system' } }   // kind 는 NOT NULL
notSystemSql(alias)                 // `${a}kind <> 'system'`
countedSql(alias, { client })       // (client ? clientVisibleSql : staffVisibleSql) AND notSystemSql — «세는·미리 보여 주는» 술어
```

**세는 곳 → `countedSql` 로 교체**: `routes/conversations.js` 4곳(~62·142·166·439) · `services/chatBadge.js` · `routes/dashboard.js`(~935).
`routes/today_review.js` 2곳(~204·218)은 `NOT_SYSTEM_WHERE` 추가.

**직원 쪽 읽기(내부 메모도 읽는 곳) → `NOT_SYSTEM_WHERE` 추가**:
`services/task_extractor.js`(~390 where) · `services/taskExtractorScheduler.js`(~82) · `services/agent/tools/chat.js` `STAFF_READABLE_WHERE` ·
`services/convMessageSearch.js` · `services/stats.js:401`(응답 시간 — 행위자가 «답한 직원» 으로 잡힌다) ·
`services/saleInbox.js:475·487`(«우리가 답할 차례» 판정이 뒤집힌다) · `services/event_stream.js:145` · `services/cue_task_executor.js:130`.

**손대지 않아도 닫히는 곳**(`is_internal=false`·고객 술어·`kind='text'`·`kind='card'` 를 이미 봄 — 검증에서 확인만):
`cue_context` · `cue_orchestrator`(195·246·437) · `followupSummary` · `supportRoom` · `adoptionStages` · `guest.js` · `guest_notify` · `invoicePayments` · 파일 목록들.
> 2026-12-14 Fable 완료 검증 FAIL 1 정정: `clientTimeline`(고객 타임라인 — `routes/clients.js`·`routes/sale.js`)은 내부 메모를 일부러 보여 주는 직원 읽기라 **닫히지 않는다** → `NOT_SYSTEM_WHERE` 를 걸었다(직원 쪽 읽기 목록으로 옮김).

**쓰기 API 거절 — `isSystemMessage(msg)` 면 409 `system_message`**:
편집 `PUT …/messages/:msgId` · 삭제 `DELETE` · 고정 `POST …/pin` (`routes/conversations.js`) · 반응(`routes/message_reactions.js`) ·
첨부 붙이기(`routes/message_attachments.js` 105·196) · 답장 대상(`services/messageReply.resolveReplyTo` — 없는 것으로) ·
전달(`services/messageForward.js:79` — 섞여 있으면 거절) · 업무 원본(`task_actions` `sourceMessageId` → null) · `routes/sale_save.js:29`.
(편집·삭제가 특히 중요 — sender 가 행위자라 «내 글» 판정을 통과한다.)

**가드** `scripts/guard-invariants.js --category=systemmsg` (새로):
① `kind: 'system'` 으로 만드는 곳은 `services/convSystemMessage.js` 뿐 ② `staffVisibleSql(`·`clientVisibleSql(` 를 `utils/messageVisibility.js`·마이그레이션 스크립트 밖에서 직접 부르면 실패(→ `countedSql`).
양성 대조: 한 곳을 되돌려 가드가 빨개지는지 확인.

## 3. 화면

- 모양: `ChatPanel.tsx` `UnreadDivider` 와 같은 뼈대의 가운데 한 줄 — 글자 회색(#94A3B8)·0.75rem·선 없음. 아바타·이름·시간·툴바·선택·반응·읽음 표시 없음. `data-testid="chat-system-line"` + `data-msg-id`.
- `pages/QTalk/systemLine.ts`(새) — `systemLineText(t, system, fallbackBody)`. 모르는 type → `fallbackBody`.
- `ChatPanel.tsx` 메시지 map: `m.system` 이면 이 줄만 그리고 끝.
  - 묶기: 안내줄 앞뒤는 연속(`isContinuation`)이 아니다 · 다음이 안내줄이면 읽음 표시를 숨기지 않는다.
  - `unreadDividerBeforeId`(~276): 안내줄은 건너뛴다(«여기까지 읽음» 이 안내줄만 가리키지 않게).
  - 여러 개 선택(전달) 대상에서 제외.
- `QTalkPage.tsx`: `apiMessageToMock` 에 `system` 싣기(`forwardable:false`) · `on('message:system')` — 그 대화 본문이 로드돼 있으면 id 중복 없이 붙이기만(목록·안읽음·미리보기 안 건드림).
- `types.ts`·`qtalkApi` 타입에 `kind:'system'`·`system`. `apiMessageToMock`/`ChatPanel` 을 쓰는 다른 화면(프로젝트 대화 탭·팝아웃)이 있으면 같은 길로 따라오는지 확인.
- `LeftPanel.tsx`·`GuestChatPanel.tsx`·고객 화면: 변경 없음(서버가 안 준다).
- 옛 번들: 새로 열면 행위자의 내부 메모 말풍선 «김오너님이 이디자님을 초대했어요» 로 보인다 — 받아들인다.

## 4. 구현 순서와 파일

1. `utils/messageVisibility.js` — 2절의 넷 추가(기존 판 불변).
2. `services/convSystemMessage.js`(새) — `postJoinNotice({ conv, actorUserId, joinedUserIds, via, io })`:
   거르기(1-a) → 이름 스냅샷 → `Message.create` → 직렬화(목록 GET 행과 같은 모양, sender 표시명) → `io.to('conv:<id>:staff').emit('message:system', row)`.
   **커밋 뒤에** 부르고 try/catch(안내 실패가 참여를 막지 않는다). `last_message_at` 안 건드림.
3. 문 연결 — `routes/conversations.js` POST participants(감사 기록 뒤) · `services/project_channel.joinUsersToConversations`(`notice` 인자, 방별 묶음) 와 그 호출부(자동 참여 켜기 798 · `joinProjectMemberToChannels` 는 켬 · 594 는 끔) · `services/convCare.js` 2곳.
4. 세는 곳·직원 읽기·쓰기 거절(2절) + 가드 `systemmsg`.
5. 화면(3절) + `qtalk.json` ko/en.
6. (따로 커밋, 동작 불변) `services/clientOnboarding.js:73·91`·`services/guest_link.js:605` 유령 칸 `message_type` 제거.
7. 영역 규칙 박제: `.claude/rules/realtime.md` 에 «시스템 메시지 = `convSystemMessage` 한 문 · `message:system` · 세는 술어 `countedSql`» 세 줄.

## 5. (g) 검증

**실 HTTP(포트 3003, 시험 워크스페이스 6, `[확인용]` 방)**
1. owner 가 member2 초대 → 201 · `kind='system'` 1행 · `is_internal=1` · `meta.system.users=[member2]` · `by=owner` · 방의 `last_message_at` 불변.
2. 같은 사람 다시 초대 → 새 행 0(경계). «보는 중» 이던 사람 초대 → 1행(promoted).
3. member1(기존 참여자)·member2(초대받은 사람): 목록 `unread_count`·`/unread-total`·`/me/unread-total-all`·`chatUnreadForBadge`·dashboard 확인 필요 — 전부 **증가 0**. 목록 미리보기 = 초대 전 마지막 글.
4. 직원 `GET …/messages` 에 안내줄 있음 · client 계정 `GET` 에 없음 · 게스트 `GET /api/guest/:token/messages` 에 없음 · 고객 방에서 초대해도 게스트 메일 0통.
5. 자동 참여 켜기(3명) → **1행**에 users 3명. 프로젝트 멤버 추가 → 자동 참여 방마다 1행. 방 새로 만들기·DM·Cue 켜기·«전체» 방 동기 → 0행.
6. 거절: 안내줄에 편집·삭제·고정·반응·답장·전달·첨부 → 409/무시. 검색어 «초대» → 안내줄 안 나옴. AI 도구 `get_chat_messages`·업무 추출 입력에 없음.
7. 소켓: `conv:<id>:staff` 에 `message:system` 1회 · `message:new` 0회 · 고객 소켓(`conv:<id>`) 0회.

**화면(폰·태블릿·데스크탑 3폭, 실브라우저)**
- 초대 직후 새로고침 없이 가운데 줄(초대한 창 + 다른 창의 기존 참여자) · 새로고침 뒤에도 같은 자리.
- 줄이 **실제로 그려지는가**(조상 클리핑·`elementFromPoint`·스크린샷), 좌우 치우침 없음, 긴 이름·4명 이상 줄바꿈.
- 줄에 마우스/길게 눌러도 툴바 없음 · 앞뒤 말풍선 묶음·읽음 표시 정상 · «여기까지 읽음» 이 안내줄 앞에 안 붙음.
- 토스트·소리·사이드바 숫자 변화 0. en 전환 시 영어 문구.

**양성 대조(검사가 진짜 재는지)**
- `countedSql` 한 곳을 `staffVisibleSql` 로 되돌리면 3번이 +1 로 실패하는가.
- `is_internal` 을 false 로 만든 행이 4번(고객·게스트)에서 잡히는가.
- 가드 `systemmsg` 가 다른 파일의 `kind:'system'` 생성을 막는가.

**가드·빌드** `node scripts/guard-invariants.js`(전체) · `health-check` · `e2e --suite tenant` · `npm run build`.
**완료 검증** 가시성 술어 파일과 안읽음 6곳을 건드리므로 구현 뒤 `/fable-검증` 1회(자체 검증 숫자 첨부).

## 6. Irene 에게 묻지 않고 정한 것 (나중에 바꿀 수 있음)
- 고객·게스트에게는 안 보임 · 나가기/내보내기 안내는 안 함 · 초대받은 사람 개인 알림은 안 건드림.

VERDICT: DESIGN-READY
