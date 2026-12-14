# 고객을 추가해도 채팅방을 저절로 만들지 않는다 — 설계 판정 (2026-12-14 · Fable)

> Irene 2026-12-14: *"고객을 추가한다고 채팅방이 각각 생기면 어떻게 해? 고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로 만들면되는데. 이거 지금 상황 파악하고 포함해서 정리해."*
> 같은 날 앞서: *"프로젝트에 멤버나 고객 추가할 때 채팅방에도 할지 체크하게 … 자동 아닌 게 맞는 것 같긴 해"*

이 문서는 2026-10-07 Fable B 판정 7(«고객 채널의 축 = 프로젝트 × 고객»)을 **고친다**. 지키던 것(고객사끼리 모르게 섞이지 않는다 · 남의 청구서가 안 보인다)은 그대로 지키고, 수단을 «고객마다 방을 만든다» 에서 «**기계는 섞지 않고, 섞는 것은 사람이 이름을 보고 고른다**» 로 바꾼다.

## 0. 지금 상황 (코드·dev 실측으로 확인)

| 문 | 지금 | 근거 |
|---|---|---|
| A 워크스페이스 고객 초대 수락 | 프로젝트 없는 1:1 방 + 환영 메시지 **항상**(연결 프로젝트 방에 이미 들어갔어도 하나 더) | `services/invites.js` 344·350 → `clientOnboarding.ensureWelcomeConversation` |
| B 프로젝트 고객 초대 수락 | 프로젝트에 고객방이 있으면 **그 고객의 방을 새로 만듦**(주인 없는 빈 방이 있으면 그 방) / 없으면 A 의 1:1 방 | `invites.js` 294-312 |
| C 계정 있는 고객을 프로젝트에 추가 · 프로젝트 만들기 · 복사 | B 와 같은 함수 — 고객 채팅을 쓰는 프로젝트면 고객마다 방 | `routes/projects.js` 3388·241 · `services/actions/project_actions.js` 220 |
| D 고객 링크 발급 | 고른 고객의 방을 찾거나 만듦 | `routes/projects.js` 1337-1342 |
| E 청구서 카드 | 프로젝트×고객 방(`client_id` 이름표) → 없으면 프로젝트 없는 그 고객 방 → 없으면 카드 없음. **만들지는 않는다** | `invoiceDelivery.chatTargetFor` |

- 만드는 곳은 결국 **두 함수**: `project_channel.ensureClientChannel`(③ «없으면 새로») 와 `clientOnboarding.ensureWelcomeConversation`.
- dev 실측: 고객방 105(프로젝트 83 = 이름표 27 + 주인 없음 56 · 프로젝트 없음 22) · 고객방 2개인 프로젝트 4곳(전부 고객 2명) · 고객이 2명 이상인 프로젝트 7곳 · 고객(계정) 2명 이상이 같이 있는 방 **0**. 프로젝트 없는 22방 중 환영 메시지 한 줄뿐인 방 5.
- **«같은 고객사» 를 기계가 가를 근거가 없다.** `clients.company_name` 은 자유 입력(206행 중 51) · `biz_tax_id` 22행 · 회사를 묶는 칸 없음 · `client_contacts` 에는 계정이 없다 → 로그인하는 사람마다 client 행이 따로다. 그래서 «같은 회사 담당자 둘» 도 지금은 방이 둘 생긴다.
- **이미 있는 구멍**: 수동 초대(`POST /api/conversations/:biz/:id/participants`)는 프로젝트 고객이면 어느 고객방에든 넣을 수 있고, 청구서 카드는 방의 `client_id` 만 본다 → 이름표 방에 다른 고객을 손으로 넣으면 그 고객에게 청구서 카드가 보인다. (아래 3절이 막는다.)

## 1. 판정 — 한 줄 규칙

**방은 사람이 만든다. 고객이 들어오는 문은 방을 만들지 않는다. 기계가 고객을 들이는 방은 «다른 고객이 없는 방» 뿐이고, 다른 고객이 있는 방에 들이는 것은 사람이 그 방의 고객 이름을 보고 고를 때뿐이다.**

- «통합 관리» 의 모양 = 프로젝트의 고객방 **하나**(주인 없는 방, 지금도 프로젝트 만들 때·Q talk 에서 사람이 만든다)에 고객을 **골라 넣는다**. 1:1 은 Q talk «새 대화방»(고객 지정)으로 — 이미 있는 문.
- 고객사 간 노출(B7) 막는 법: 같은 회사 판정을 **기계가 하지 않는다**(근거 없음). 대신 ① 자동 문은 다른 고객이 있는 방에 절대 안 넣는다 ② 사람이 넣을 때 그 방에 있는 고객 이름을 보여 준다 ③ 돈 정보(청구서 카드)는 «그 고객만 있는 방» 에만 저절로 간다.
- 고객마다 저절로 방 만들기 선택지(옛 동작)를 설정으로 남기지 않는다 — 필요하면 사람이 만든다.

## 2. 문마다 (정해 줄 것 1)

고객(계정)이 프로젝트에 붙을 때 **들어갈 방 = 아래 합집합, 새로 만들지 않는다** — `clientOnboarding.joinProjectCustomerChannels` 한 함수:

1. **이름표 방** — 그 프로젝트에서 `client_id = 이 고객` 인 방(옛 방·링크로 만든 방). 지금과 같다.
2. **사람이 골라 둔 방** — `project_clients.join_conversation_id`(새 칸). 같은 프로젝트의 살아 있는 고객방일 때만.
3. **빈 방 넘겨받기** — 1·2 가 없을 때, 주인 없는 고객방에 다른 고객(게스트 제외)이 없고 **다른 고객이 골라 둔 방도 아니면** 그 방(지금의 «주인 없는 방 가져오기» 그대로, `client_id` 도 지금처럼 찍는다).
4. 그래도 없으면 **아무 방에도 안 들어간다.** (지금은 여기서 새 방.)

| 문 | 판정 |
|---|---|
| **A** 워크스페이스 고객 초대 수락 | 연결 프로젝트는 위 규칙. **환영 1:1 방은 «들어간 방이 0개 ∧ 연결 프로젝트 0개» 일 때만** 만든다(프로젝트 없는 고객은 그 방이 유일한 창구 — 고객은 스스로 방을 못 만든다). 연결 프로젝트가 있으면 만들지 않는다 |
| **B** 프로젝트 고객 초대 수락 | 위 규칙. **새 방 없음 · 환영 1:1 방 폴백 삭제** |
| **C** 고객 추가 · 프로젝트 만들기 · 복사 | 위 규칙. 새 방 없음(`ensureClientChannel(..., { createIfMissing:false })`) |
| **D** 고객 링크 발급 | **그대로**(없으면 그 고객 방을 만든다) — 사람이 고객을 골라 누르는 행위이고, 링크는 주소를 가진 누구나 그 방을 읽으므로 공용 방에 걸면 오히려 노출이 커진다. 새로 만들었으면 응답 `room_created:true` → 화면에 «링크용 채팅방 «이름» 을 만들었습니다» 한 줄 |
| **E** 청구서 카드 | 3절 |

결과: 고객이 하나인 프로젝트는 지금처럼 클릭 없이 그 방에 들어간다(3번). 둘째 고객부터는 저절로 방이 생기지 않고, 추가한 사람이 고른다(5절).

## 3. 청구서 카드(E) · 고객 링크(D)

- `chatTargetFor` 에 **«그 고객만 있는 방» 조건**을 더한다: 후보(프로젝트 이름표 방 → 프로젝트 없는 그 고객 방) 중 `hasClientParticipant(conv, { exceptUserIds:[고객 계정] })` 가 거짓인 방만. 아니면 null(= 지금의 «보낼 방 없음», 메일은 그대로 나간다). 표시(`find-conversation`)·배달·다시 올리기·정기청구 cron 이 같은 함수라 같이 닫힌다. 이유를 구분해 화면에 한 줄: `reason: 'room_shared'` → «이 고객의 방에 다른 고객이 있어 채팅 카드는 보내지 않습니다».
- **공용 방에 올리는 것은 사람이 고를 때만** — «고객 채팅방에 다시 올리기»(`routes/invoice_chat.js`, qbill 쓰기)에 `conversation_id` 선택을 더한다: 청구 프로젝트의 살아 있는 고객방 ∧ 청구 고객 계정이 참여자. 다른 고객이 있으면 `shared_confirmed:[그 방 고객 client_id…]` 가 서버 값과 같아야 통과, 다르면 409 `room_shared`(이름 목록 동봉 — cc_confirmed 와 같은 모양). 확인 창 문구에 그 고객 이름을 적는다. 자동 발행·cron 은 이 길을 못 쓴다.
- 고객 링크: 2절 D. 고객 링크 목록(`?client_id=`)은 지금처럼 이름표 방 기준.

## 4. 이미 만들어진 방

**건드리지 않는다 — 합치기·지우기·옮기기 없음.** 메시지 이동은 되돌릴 수 없고 옛 방에는 링크·청구서 카드가 걸려 있다. 옛 이름표 방은 1번 규칙으로 계속 그 고객의 방이다. 합치고 싶으면 사람이 공용 방에 고객을 넣고 남는 방을 보관한다(이미 있는 기능).
- `scripts/migrate-customer-channel-per-client.js`(10-07 일회용 — 공용 방 고객을 고객별 방으로 **쪼갠다**)는 **다시 돌리지 않는다.** 파일 머리에 «폐기 · 실행 금지» 를 적고 첫 줄에서 종료하게 한다(배포 슬롯에 없음 확인됨).

## 5. 화면 (정해 줄 것 5)

판정은 서버가 내린다 — 프로젝트 상세 `projectClients[]` 에 `chat_rooms:[{id,title}]`(실제 참여 중인 고객방 — 참여자 행 기준) · `chat_room_on_accept:{id,title}|null`(골라 둔 방 → 없으면 이름표 방 → 없으면 넘겨받을 빈 방). 화면은 `conv.client_id` 로 스스로 맞추지 않는다(공용 방에서는 틀린다).

**고객 줄 `ClientChatState`**

| 상태 | ko | en |
|---|---|---|
| 방에 있음(여럿이면 쉼표) | 채팅방: {{name}} | Chat: {{name}} |
| 수락 대기 · 들어갈 방 있음 | 채팅방: {{name}} · 수락하면 들어갑니다 | Chat: {{name}} · joins on accept |
| 방 없음 | 채팅방 없음 + 버튼 **[채팅방 정하기]** | No chat room + **[Choose a chat room]** |

옛 문구 «고객 링크를 보내거나 Q talk 에서 고객 채팅을 만들면 이 고객이 들어갑니다» 는 지운다(더는 사실이 아니다). 직접 관리 고객은 지금처럼 안 그린다.

**고객용 고르기 상자** — `ProjectChatInvitePicker` 에 고객 모드(같은 부품). 고객을 추가한 직후(들어간 방이 없고 고객방이 1개 이상일 때)와 [채팅방 정하기] 에서 뜬다.
- 줄 = 그 프로젝트의 살아 있는 고객방만. 각 줄에 **이미 있는 고객 이름**(수락 대기 포함) — «고객: Kate, Aidan(수락 대기)» / «고객 없음».
- 기본값: **전부 꺼짐.** 한 방만 고른다(라디오).
- 다른 고객이 있는 방을 고르면 힌트: «이 방의 고객끼리 서로의 대화·파일을 보게 됩니다.» / "Customers in this room will see each other's messages and files."
- 고객방이 0개면 줄 대신 **[고객 채팅방 만들기]**(기존 `POST /api/conversations/:biz` `project_id`+`channel_type:'customer'`) → 만든 방이 골라진다.
- 제목 «{{name}}님이 들어갈 채팅방» / "Chat room for {{name}}" · 버튼 [정하기]/[Set] · [건너뛰기]/[Skip]. 계정 있는 고객이면 바로 들어가고, 수락 대기면 «수락하면 들어갑니다».
- 멤버용 상자는 그대로.

## 6. 서버 — 새 문 하나 · 새 칸 하나

- **칸** `project_clients.join_conversation_id BIGINT NULL` — 수락 대기 고객이 수락하면 들어갈 방. 방이 지워지거나 보관되면 무시(읽을 때 검사).
- **문** `PUT /api/projects/:id/clients/:pcId/chat-room { conversation_id | null }` — 프로젝트 쓰기 권한(고객 추가와 같은 술어) ∧ `canAccessConversation` ∧ 방이 같은 프로젝트·`customer`·보관 아님. 칸을 쓰고, 계정이 있으면 그 자리에서 `joinParticipant(role 'client')`(멤버 계정이면 409 `already_member` — 기존 규칙). 감사 `project.client_chat_room` · 신호 `conversation:participants` · `project_client:updated`. 방에서 **빼는** 일은 Q talk 의 기존 내보내기.
- 수동 초대 문(`/participants`)은 그대로 둔다(이미 프로젝트 고객을 넣을 수 있다 — 고객용 상자는 위 새 문만 쓴다).

## 7. 되돌리기 어려운 점 · 운영 (정해 줄 것 6)

- 운영 DB: **칸 1개 추가뿐**(멱등 `scripts/migrate-project-client-join-room.js`, 배포 슬롯 · 코드보다 먼저). 데이터 백필·방 변경 **없음**. 롤백 = 코드 되돌리기(칸은 남겨도 무해).
- 되돌릴 수 없는 것은 «고객이 다른 고객의 대화를 한 번 본 것» 하나 — 그래서 기본값 꺼짐 + 이름 표시 + 청구서 카드는 따로 잠금.
- 줄어드는 것: 둘째 고객부터는 사람이 고르기 전까지 채팅방이 없다(고객은 프로젝트·업무·문서는 본다). 초대 수락 알림(`notifyInviterOnAccept`)이 이미 초대한 사람에게 간다 — 들어간 방이 0개면 그 알림 글에 «채팅방 미정» 을 덧붙인다.
- 이 변경은 공용 기준 `gate` 대상(고객 가시성·청구서 배달) — 구현 뒤 `/fable-검증` 1회.

## 8. 구현 순서 · 파일

1. `models/ProjectClient.js` + `scripts/migrate-project-client-join-room.js` + `.claude/rules/db-schema.md` 한 줄.
2. `services/project_channel.js` — `ensureClientChannel` 넘겨받기 조건에 «다른 고객이 골라 둔 방 아님» · 새 `roomCustomers(convId)`(참여 고객 + 골라 둔 수락 대기 — 상자·409 가 같이 씀) · 머리말 주석을 이 문서로 교체.
3. `services/clientOnboarding.js` — `joinProjectCustomerChannels` 를 2절 규칙으로(`createIfMissing:false` + 골라 둔 방) · `ensureWelcomeConversation` 호출 조건은 `services/invites.js`(A: 방 0 ∧ 프로젝트 0 / B: 폴백 삭제).
4. `routes/projects.js` — 새 PUT 문(파일이 크면 `routes/project_client_chat.js` 로 따로, projects.js 앞 마운트) · 상세 응답 `chat_rooms`·`chat_room_on_accept` · D 응답 `room_created`.
5. `services/invoiceDelivery.js` `chatTargetFor`(+이유) · `routes/invoices.js` find-conversation 에 `reason` · `routes/invoice_chat.js` 방 고르기 + `shared_confirmed`.
6. 화면 — `pages/QProject/ProjectChatInvitePicker.tsx`(고객 모드·`ClientChatState`) · `QProjectDetailPage.tsx`(고객 추가 뒤 띄우기) · 고객 링크 창 한 줄 · 청구서 «보낼 방» 표시·다시 올리기 창 · i18n `qproject`·`qbill` ko/en.
7. 검사 고치기(설계가 바뀌면 검사도) — `dev-backend/scripts/lib/clientLinkChecks.js`: `notJoined`(이제 정상 상태)·`crossClient`(사람이 고른 공용 방이 걸린다) **삭제**, 대신 `danglingJoinRoom`(골라 둔 방이 다른 프로젝트·고객방 아님) · `canary-client-project-link` 기대값 · `.claude/rules/security-detail.md`·`qbill.md`·`project_channel` 관련 줄 · `docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md` 에 이 문서 링크.
8. `migrate-customer-channel-per-client.js` 폐기 표시.

## 9. 검증 항목 (실호출 · 새 회귀 `--suite customerroom`)

1. 고객방 1개·고객 0명 프로젝트에 계정 고객 추가 → 그 방에 들어감, **방 수 불변**.
2. 같은 프로젝트에 둘째 고객(계정) 추가 → 방 수 불변 · 어느 방에도 안 들어감 · 응답 `chat_rooms:[]`.
3. 둘째 고객 수락 대기 → 초대 수락 → 방 수 불변 · 환영 1:1 방 **안 생김**.
4. 수락 대기 고객에 방을 골라 둠 → 수락 → 그 방에 role `client` 로. 고른 방을 보관하면 수락해도 안 들어감.
5. 고객방 0개 프로젝트 고객 수락 → 방 0(옛: 환영 방 1).
6. 워크스페이스 고객 수락: 연결 프로젝트 없음 → 환영 방 1 / 연결 프로젝트 있음 → 환영 방 0.
7. 빈 방을 A 고객이 골라 둔 상태에서 B 고객이 자동으로 들어오지 않는다(넘겨받기 조건).
8. 옛 이름표 방이 있는 고객은 지금처럼 그 방에 들어간다(회귀).
9. 청구서: 그 고객만 있는 방 → 카드 감 / 이름표 방에 다른 고객을 넣은 뒤 → 카드 안 감 + `reason:'room_shared'` + 메일은 감 · find-conversation 과 실제 배달 일치 · 정기청구 cron 길도 같음.
10. 다시 올리기: 공용 방 + `shared_confirmed` 없음/틀림 → 409 · 맞음 → 그 방에 카드 · 청구 고객이 없는 방·다른 프로젝트 방 → 400.
11. 새 PUT 문: 남의 프로젝트 방·내부 방·보관 방 400 · 멤버(권한 없음)·고객 역할 403 · 다른 워크스페이스 404 · 감사 1행.
12. 고객 링크 발급: 방이 없던 고객 → 방 1개 생김 + `room_created` / 두 번째 발급 → 불변.
13. 고객 역할 응답에 `join_conversation_id`·다른 고객 이름이 실리지 않는다(프로젝트 상세를 고객 계정으로).
14. 화면 3폭(폰·태블릿·데스크탑): 고객 줄 세 상태 · 상자의 고객 이름 줄 · 기본 꺼짐 · 0개일 때 [고객 채팅방 만들기].
15. `health-check --category=clientlink` · `--suite clientlink`·`qtalkautojoin`·`tenant` 초록, 양성 대조: 3번에서 `createIfMissing` 을 되살리면 `customerroom` 이 빨강.

## 10. 작업 모델이 정해도 되는 것

문구 다듬기 · 상자 배치 · 새 라우트 파일 나누기. **바꾸면 안 되는 것**: 2절 규칙 4줄 · 기본값 꺼짐 · 3절 «그 고객만 있는 방» 조건 · 4절 옛 방 불변.

VERDICT: DESIGN-READY
