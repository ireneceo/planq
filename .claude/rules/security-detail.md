---
paths:
  - "dev-backend/routes/**"
  - "dev-backend/services/**"
  - "dev-backend/middleware/**"
  - "dev-backend/models/**"
  - "dev-backend/mcp/**"
  - "q-note/**"
  - "scripts/health-*.js"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 보안 — 응답 비밀값·공유·참조·권한 회수 상세

### 응답에 **자격증명을 싣지 않는다** (2026-09-13 박제)

`c.toJSON()` · `successResponse(res, model)` 처럼 **모델을 통째로** 내보내는 코드는 컬럼이 늘 때마다
자동으로 새 필드를 내보낸다. 2026-09-13 실측 — `GET /api/clients/:biz`(목록·상세)가 **`invite_token`** 을
실어 보냈다. 그 토큰은 `POST /api/auth/register` 가 **"그 고객으로" 계정을 붙이는 값**이다
(`routes/auth.js:242` · `routes/invites.js:57`) — 고객 목록 **읽기 권한만** 있어도 남의 고객 초대 링크를
만들 수 있었다. 화면은 그 필드를 한 곳도 쓰지 않았다.

- **비밀 필드는 한 곳에서 내린다** — `services/clientResponse.js` 의 `CLIENT_SECRET_FIELDS` + `stripClientSecrets()`(고객 라우트 두 파일이 같이 쓴다).
  응답 지점마다 손으로 지우면 새 라우트에서 빠진다.
- **열거식은 컬럼이 늘면 샌다**(`feedback_mask_by_whitelist_not_denylist`). 그래서 **게이트에 붙였다** —
  `node scripts/health-check.js --category=secrets` 가 응답 **원문 문자열**로 판정한다(키 이름만 보면
  중첩·새 경로에서 빠져나간다). 통째로 빈 응답이 거짓 통과하지 않도록 "쓸 필드는 그대로 온다" 대조군도 같이 본다.
- **토큰·해시·시크릿을 새로 컬럼에 넣으면** 그 모델을 내보내는 라우트를 전수로 보고, 같은 계열 검사를 1건 추가한다.
- 노출된 뒤에는 **회전 여부를 데이터로 판단한다** — 2026-09-13 운영 실측은 고객 7명 중 토큰 보유 1건,
  그중 미수락 0건이어서 **살아 있는 링크가 없었다**(회전하면 이미 보낸 메일의 링크가 죽는다).

### 공유·참조는 **다섯 규칙**이다 (2026-09-27 박제 — 보안 설정 점검)

> Irene: *"개별 업무나 개별 문서마다 보안 설정한 거, 공유범위랑 제대로 구조화되서 엇나가는 문제 없는지 확인해."*
> 점검 결과·체크리스트 정본: `docs/SECURITY_SWEEP_2026-09-27.md`

1. **공유 링크 발급 = 읽기와 같은 술어** — 문서 `canReadPost` · 파일 `canAccessFileByLevel`/`canDownloadFile` · Q info
   `canAccessKbDocumentByLevel` · 업무 `canAccessTask`. `/api/share/*` 공용 경로도 `shareDenied` 로 **각 자료의 자기 공유 라우트와 같은 검사**.
2. **범위를 L1/L2 로 좁히면 이미 나간 링크를 끊는다** — `services/share_helper.shareOffPatch`(비밀번호 해시까지). 달력이 선례.
   (예외: Q note — 공유 창이 외부 링크를 별도 컨트롤·해제 버튼으로 다룬다. 생성자만 발급.)
3. **비밀번호 공유는 하위 주소(PDF·첨부·옛 다운로드·OG 미리보기)도 비밀번호를 본다** — `<a href>` 는 헤더를 못 실으므로
   비밀번호를 통과한 응답에만 서명(`shareSubQuery` → `?dl=`)을 붙이고 하위 라우트가 `verifyShareSub` 로 본다.
4. **보안등급(internal·confidential)은 밖으로 나가는 모든 문에서 막는다** — 공개 첨부 판정 `shareOpenable.isPublicFile` 은 L4 **+ general**.
   ★ 2026-12-01 (Irene «기밀은 팀 밖 어디에도 안 나감» · Fable 설계 `docs/CONFIDENTIAL_TIGHTEN_DESIGN.md`) — **고객·게스트는 앱 안에서도** 일반 밖 문서·업무·Document·파일·Q info 를 못 본다.
   술어 한 벌 `access_scope.clientLevelOpen`/`CLIENT_LEVEL_WHERE`(칸 없으면 닫힘) — 라우트에 `!== 'general'` 을 새로 쓰지 않는다. 이름 박힌 고객(업무 작성·담당·요청·컨펌)·자기 글은 예외.
   공개 링크는 열 때도 `shareOpenable.shareOpenReason` 이 등급을 본다(서명 링크 `/sign/:token` 은 제외 — 서명은 막지 않고 경고). 멤버에게는 여전히 읽기 축이 아니다.
5. **참조(첨부·연결·미팅자료·복사·brief·KB 가져오기)는 붙일 때 원본 읽기 권한, 보여줄 때 보는 사람 기준.** 제목을 복사해 두지 않는다.

- **Q info 읽기 판정은 한 벌**(`access_scope.canAccessKbDocumentByLevel`·`kbDocumentsListWhereByLevel`) — 목록·상세·검색·Cue·추천이 같은 함수.
- **Cue 가 고객 대화방에 답할 때 재료는 «그 고객에 연결된 것» 뿐** (2026-10-16, Irene *"고객은 연결된 곳만 보이는 거야"* · Fable 판정) —
  Q info 는 `access_scope.canClientReadKb`/`kbClientReadableWhere` 한 벌(scope client · client_id/client_ids · 보안등급 일반 — 전체 공개 L3/L4 워크스페이스·프로젝트 자료도 빠진다).
  지식 카드(CueKnowledge)는 내부 화면(audience internal)만. 고객에게 답할 재료는 고정 FAQ 로 넣는다. 회귀 health-check kbauth `cue_client_kb`.
- **고객은 자기 범위 Q info 를 고객 홈 «자료» 칸에서 읽기 전용으로 본다** (2026-10-23, Irene «권고대로» · Fable 설계 `docs/CLIENT_QINFO_VIEW_DESIGN.md`) —
  술어는 위 한 벌 + `vlevel L4·NULL`(나만 보기로 바뀐 고객 범위 행은 빠진다) · 모양은 `services/kbClientView` 한 벌(비밀 칸·작성자·범위 칸·첨부 없음 — 공개 링크 by-token 도 같은 칸 함수) ·
  API `routes/client_home.js` `/info`·`/info/:id`(없으면 404) · 실시간 `services/kbSignal.emitKb` 한 문(고객 범위면 연결 고객 `user:` 방에도 신호). `routes/kb.js` 의 고객 403 은 그대로.
  회귀 `--suite clientinfo` · health-check secrets «고객 홈 자료·공개 링크».
- **고객이 볼 프로젝트는 `project_clients.contact_user_id = 나` 하나로 판정한다**(프로젝트 목록·access_scope·참여자 추가 등 10곳).
  고객에 계정이 붙는 문(초대 수락)은 반드시 `services/clientOnboarding.linkClientToProjects` 를 부른다 — 2026-10-06 워크스페이스 고객
  수락이 이 값을 안 채워 **고객 화면에서 프로젝트·채팅방이 통째로 사라졌다**(프로젝트 상세는 표시용으로만 메워 «참여 중» 이라 우리 쪽에선
  안 보였다). 대화 참여자 역할은 서버가 정한다(멤버 → member, 아니면 client) — 내부 메시지 알림 제외가 `role==='client'` 로 판정한다.
  회귀: health-check `--category=clientlink` · `--suite clientlink`.
- **실시간 방송은 신호만**(`{id, business_id, project_id}`) — 행 전체를 방에 뿌리면 L1 본문·공유 토큰이 멤버 전원·프로젝트 고객에게 간다. 받는 화면은 id 로 다시 읽는다.
- **목록 범위 조건은 `Op.and` 안에** — 호출부가 `where.project_id = ?` 로 필터를 덧붙이면 최상위 키는 덮어써진다(고객 문서 목록이 그랬다).

### 보안 점검 2차가 더한 세 규칙 (2026-10-09 박제 — 정본 `docs/SECURITY_SWEEP_2026-10-09.md`)
6. **프로젝트 방은 둘이다** — 멤버 `project:<id>` / 고객 `project:<id>:client`. 방송은 **`services/projectRoom.emitProject` 한 문**
   (고객 방에는 `CLIENT_VIEW` 에 등록된 사건만 고객용으로 — 업무는 `taskClientView`, 나머지는 신호. 모르는 사건은 고객에게 안 간다).
   `io.to(\`project:…\`)` 직접 쓰기는 가드 `--category=broadcast`(checkProjectRoom)가 막는다. 대화방은 `isVisibleToClient` 로 `conv:<id>` / `:staff` 를 고른다.
7. **권한이 줄면 실시간도 회수한다** — 멤버 내보내기 → `socketRevoke.leaveBusinessRooms` · 대화방 내보내기 → `leaveConversationIfHidden` · 역할 변경·고객 보관/삭제/프로젝트에서 빼기 → `syncRoomsToRole` · 프로젝트 연결 끊기 → `leaveHiddenConversationRooms` · 정지/탈퇴/비밀번호 재설정 → `disconnectUser`
   (소켓 인증이 계정 상태를 본다). 비밀번호 재설정은 refresh 토큰 전부 revoke.
8. **응답 비밀값은 전역 toJSON 한 곳이 내린다**(`models/index.js`) — `_enc`·`_encrypted`·비밀번호/공유 비밀번호 해시·일회용 토큰·평문 결제 비밀값.
   보유 여부가 필요하면 **원본 행(인스턴스)에서** 읽는다(toJSON 뒤 객체에는 없다).
- **공개 링크 하위 주소는 비밀번호를 주소에 싣지 않는다** — 메타 응답이 주는 서명(`download_qs` → `?dl=`)을 쓴다. 공유 비밀번호는 링크당 15분 10회.
- **지운 워크스페이스의 공개 링크는 닫힌다** — 공개 라우터마다 `router.param('token', workspaceAliveParam(...))`(하위 PDF·다운로드까지). 새 공개 라우터도 같은 줄을 붙인다.
- **«나만 보기» 는 owner/admin 에게도 닫힌다** (2026-10-09 D2, Irene «권고대로») — 문서·파일·**Q info·일정·업무** 모두 같은 선(관리 행위 중 볼 수 없는 것은 수정·삭제도 못 한다).
- **«특정 멤버»(L2 + 명단)도 명단에 없는 owner/admin 에게 닫힌다** (2026-12-15, Irene · Fable 설계 `docs/ADMIN_VISIBILITY_DESIGN.md`) — 5개 자료 같은 선, 목록·상세·쓰기·실시간·열람 요청 승인까지.
  예외 둘: 서명이 살아 있는 문서(대표·관리자 봄) · 볼 사람 0명 명단 자료(대표만 — `access_scope.adminListFallback`). 문서는 명단이 프로젝트보다 이긴다.
  대표·관리자 목록 SQL 은 `listRowsForAdminSql` 한 벌. 프로젝트·고객 대화는 계속 대표·관리자가 읽되 방 머리 칩 «대표·관리자 열람 가능» + 방 설정 명단으로 늘 보인다.
- **업무도 문서와 같은 공개 범위·보안등급이다** (2026-10-12, Irene *"문서랑 일정처럼 … 기존 기능 그대로 반영해야지"*) — `tasks.vlevel`·`target_member_ids`·`security_level`.
  ★ 고객의 이름은 **그 프로젝트에 붙어 있는 동안만** 유효하다(2026-12-25 D98 · 술어 한 벌 `services/clientTaskReach`). 이름 칸(assignee_id·request_by_user_id·created_by·task_reviewers)으로
  업무를 직접 찾는 목록이 고객에게도 열리면 `namedTaskReachWhere` 를 같이 건다. 고객에게 가는 업무 알림은 `notify()` 한 곳이 거른다(`notifyRecipient.refuse`). 검사 `dev-backend/scripts/check-client-task-reach.js`.
  업무에 이름이 박힌 사람(작성·담당·요청·컨펌)은 범위와 무관하게 본다(일정 참석자 규칙). 판정 `access_scope.canAccessTask`/`taskListWhere` 한 곳,
  값 정규화 `services/taskVisibility`, 실시간은 **`services/taskRoom.emitTask` 한 문**(L1·L2 행은 볼 수 있는 사람 개인 방에만).
  업무 제목을 내보내는 새 화면·보고서·AI 문맥은 `taskListWhere` 를 건다(보는 사람을 모르면 L3·L4 만). 설계 `docs/TASK_SECURITY_LEVEL_DESIGN.md`.
  예외: 개인 주간회고는 **대표가 본다**(보고 내용 — Irene).
- **프로젝트·고객 없는 팀 대화는 참여자만** (2026-10-09 D3) — 정의 `access_scope.isPrivateConversation` 하나, 판정 `canAccessConversation`/`conversationListWhere`.
  ★ 그래서 **새 대화(사적 방)는 참여자 1명 이상을 골라야 만든다**(2026-12-14 운영 지메이트 «탁부장님 1:1» — 참여자 칸이 설정 6줄 밑이라 안 고르고 만들어 대표 혼자 방이 됐고, 상대 목록엔 끝내 안 떴다).
  참여자 칸은 이름 바로 아래(`NewChatModal`). 만들기 문(`POST /api/conversations/:biz`)은 **이 워크스페이스 활성 사람 멤버만** 넣고(남의 id 는 버림), 넣은 사람마다 `conversation:participants` 신호를 보낸다(/direct·참여자 추가와 같은 신호).
  화면은 목록에 없는 방의 `message:new` 를 받으면 목록을 다시 읽는다(신호를 놓친 창의 안전망).
  워크스페이스 전체로 알리는 대화 사건(새 메시지·반응·업무 후보)은 **`services/convBroadcast.emitConvWide` 한 문**(사적 방은 참여자 `user:` 방) — 가드 checkConvBroadcast.
  참여자 행을 **만드는** 문(핀·읽음·참여자 추가)은 반드시 술어를 먼저 본다(findOrCreate 가 곧 끼어들기다). 설계 `docs/PRIVATE_CHAT_DESIGN.md`.
- **Q talk «열어 봄» ≠ «참여»** (2026-10-15 Fable A) — 읽음·핀이 만드는 행은 `conversation_participants.is_viewer=1`(내 읽음 커서·핀만).
  모델 defaultScope 가 참여자만 보이게 해 참여자 목록·@·메시지 알림·읽음 분모·사적 방 접근권에서 빠진다. 쓰는 문은 `services/convParticipants.js` 하나
  (`touchOwnRow` viewer · `joinParticipant` 초대·생성·승격 · `promoteSpeaker` 말하면 참여자 · `removeRows`). 가드 `--category=convparticipants`.
  목록에 보이는 범위: owner/admin 은 프로젝트·고객 방 전부, **멤버(member)는 참여한 방만**(2026-11-06 Irene · Fable — `access_scope.participantOnlyScope` 한 곳, 목록·접근 같이). 운영: `migrate-conv-viewer.js`(배포 슬롯) · 옛 행 `backfill-conv-viewer.js`(dry-run 기본, 수동). 설계 `docs/QTALK_PARTICIPATION_DESIGN.md`.
- **프로젝트 대화방은 방마다 «프로젝트 멤버 자동 참여» 를 따로 정한다** (2026-11-24, Irene *"같은 프로젝트여도 채팅방에 막 다 들어가면 안돼 … 고객이나 다른 채팅방 만들면 그건 각각 필요해서 만드는 거"* · Fable 설계) —
  `conversations.project_auto_join`. 프로젝트 멤버가 되는 문(멤버 저장·방 초대·방 만들며 넣기·인수인계)은 **켜진 방에만** 넣는다(`project_channel.joinProjectMemberToChannels` 한 곳). 고객방은 어느 문이든 끔 ·
  새 고객방 처음 직원 = 만든 사람(없으면 고객을 붙인 사람) + PM (+ 0명이면 대표) — `initialCustomerRoomStaff` 한 함수. 빼기는 계속 모든 프로젝트 방에서. 고객→멤버 전환은 자동 참여 안 함.
  켜기·끄기 `PUT /api/conversations/:biz/:id/auto-join`(대표·관리자 · 켤 때 명단 확인 409) · 고객 응답엔 칸 없음. 회귀 `--suite qtalkautojoin`. 설계 `docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md`.
- **고객방은 사람이 만든다 — 고객을 붙이는 문은 방을 만들지 않는다** (2026-12-14, Irene *"고객을 추가한다고 채팅방이 각각 생기면 어떻게 해? 고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로 만들면되는데"* · Fable 설계 `docs/CUSTOMER_ROOM_CREATION_DESIGN.md` — 10-07 «프로젝트 × 고객마다 방» 을 고침) —
  고객이 붙을 때 들어갈 방 = ① 이름표 방(`client_id`) ∪ ② 사람이 골라 둔 방 `project_clients.join_conversation_id` → 둘 다 없으면 ③ 다른 고객 없고 남이 안 고른 빈 방(`findAdoptableRoom`) → 그래도 없으면 안 들어감(`createIfMissing:false`, `clientOnboarding.joinProjectCustomerChannels` 한 곳).
  **기계는 다른 고객이 있는 방에 고객을 넣지 않는다** — 공용 방은 사람이 고객 이름을 보고 고를 때만(`PUT /api/projects/:id/clients/:pcId/chat-room` · 고르기 상자 기본 꺼짐).
  환영 1:1 방은 연결 프로젝트 0 ∧ 들어간 방 0 일 때만. 예외: 고객 링크 발급은 방을 만들고 `room_created` 로 알린다.
  청구서 카드는 «그 고객만 있는 방» 에만 저절로(`invoiceDelivery.chatTargetWithReason`, 아니면 `room_shared`) — 공용 방은 다시 올리기에서 이름 확인 `shared_confirmed`(틀리면 409). 고객 역할 응답엔 방 칸 없음(`projectAccess.projectForClient`).
  `migrate-customer-channel-per-client.js`(공용 방 쪼개기)는 폐기 — 배포 슬롯에 다시 넣지 않는다. 회귀 health-check `--category=clientlink`(danglingJoinRoom).
- **멤버는 참여한 프로젝트 ∪ «전체 공개» 프로젝트만 본다** (2026-10-16, Irene *"관리자 아닌데 모든 프로젝트가 나오고 있어 … 자기가 들어가 있는 프로젝트와 그와 연결된 업무들과 일정들만 … 아니면 전체공개분만"* · Fable 설계) —
  `projects.visibility`(members 기본·기존 행도 / workspace). owner·admin·platform_admin 은 전부. 판정은 `access_scope` **한 곳**:
  `scope.visibleProjectIds`(null=제한 없음) · `canSeeProject` · `projectScopeWhere` · 쓰기 문 `userCanSeeProject` — `visibility` 칸을 다른 곳에서 직접 읽지 않는다.
  프로젝트에 달린 항목 = 이름 박힌 사람 ∨ (프로젝트 보임 ∧ 기존 vlevel). 목록·상세·업무·일정·대화·파일·문서·Q info·검색·AI 앱·Cue·소켓 `project:<id>`·만들기/옮기기가 같은 판정.
  바꾸는 것은 관리자·PM(`PUT /api/projects/:id visibility`). 배정해도 프로젝트 멤버로 자동 추가하지 않는다. 운영 `migrate-project-visibility.js`(배포 슬롯, 숨겨지는 쌍 수 출력). 설계 `docs/MEMBER_PROJECT_SCOPE_DESIGN.md`.
- **고객이 같은 계정으로 멤버가 되면 «멤버가 이긴다»** (2026-10-16, Irene *"고객이었는데 … 멤버 가입했는데 그대로 고객이야"*) — `services/clientToMember.promoteClientToMember` 한 곳
  (멤버 초대 수락이 부른다): 고객 행 보관(`archived`+`member_converted_at`, 이력 유지) · 프로젝트 고객 행 → 같은 프로젝트 멤버 · 대화 역할 client→member.
  멤버 해제는 고객으로 되돌리지 않는다. 활성 멤버를 고객으로 붙이는 문(프로젝트 고객 추가·고객 초대 수락)은 409 `already_member`. 옛 데이터 `migrate-client-to-member.js`(기본 읽기만, `--apply`).
- **사람 이름은 워크스페이스 표시명이다**(2026-10-23, Irene *"Q sales 고객탭 담당이 실명이 나와 … 다시는 이런 요청 안하게"*) — 응답에 사람을 실을 때
  `users.name`(계정 이름)을 그대로 내보내지 않는다. `services/displayName.applyMemberDisplayName` 으로 덮거나 `display_name` 을 같이 싣는다.
  dev 시험 워크스페이스는 표시명이 비어 있어 **화면으로는 안 보인다** — 판정은 `health-check --category=displayname`(계정 이름·표시명을 서로 다른 고유 문자열로 두고
  응답 원문으로 · 대조군 = 표시명이 실렸는가). 사람이 실리는 새 화면 API 는 `scripts/health-access.js displayname_wide` 의 목록에 한 줄 더한다.
  ★ 2026-12-03 (Irene «채팅 프로젝트 정보에 프로필 본명 … 모든 것») — `display_name` 만 같이 싣고 `name` 을 계정 이름으로 두면 `name` 을 읽는 화면에서 샌다(프로젝트 목록·멤버 목록·대화방 목록·고객 변경 이력이 그랬다). **표시명이 있으면 `name` 도 덮는다**(applyMemberDisplayName 과 같은 규칙). 넓은 훑기 `displayname_wide2`(채팅·메시지·노트·이슈·멤버·파일·고객 이력 12곳).
- **관리자는 남의 개인 메일 계정을 끄기만 한다**(공용 전환은 주인만, 2026-10-09 D4).
- **공용 메일함도 «볼 수 있는 사람» 명단 밖이면 대표·관리자에게 닫힌다** (2026-12-19 D61) — 메일·검색·알림·첨부·읽음 분모. 판정 `services/mailViewers` 한 곳(rules/qmail.md ⑬).
- **플랫폼 관리자도 들어가 있는 워크스페이스에선 그 역할만** (2026-12-19 D62) — `middleware/auth` 가 요청 동안 역할을 내린다(`services/platformRole`). 요청에 실린 워크스페이스 번호(주소·query·body)를 **전부** 보고 하나라도 멤버인 곳이면 내린다(`requestBusinessIds` — `?business_id=<남의 곳>` 한 줄로 자기 역할을 owner 로 올리던 것, Fable 게이트 FAIL 차단 1). 통과를 남기는 것은 **주소(경로)가 멤버 아닌 워크스페이스를 가리킬 때뿐**(`pathBusinessIds` — `:businessId`·`/api/businesses/:id`) — 쿼리·본문 번호만으로는 풀지 않는다(항목 주소 `/api/projects/:id/…?business_id=7` 로 관리자 전용 삭제가 열렸다, 재판정 FAIL). 그래서 **쿼리형 목록(`/api/projects?business_id=…`)에는 플랫폼 통과가 없다**(멤버 아닌 곳이면 빈 목록·403 — 다른 워크스페이스 운영은 `/api/admin`·`:businessId` 주소로). 워크스페이스 번호는 **`platformRole.strictBusinessId` 한 곳에서 엄격히**(`^[1-9]\d*$` — `6e3`·`6.5` 를 판정은 Number 로 6000, 처리부는 parseInt 로 6 으로 읽어 대표 전용 문이 열렸다, 3차 FAIL) · 주소 번호 자리에 모양이 틀린 값이 오면 내림 · `attachWorkspaceScope` 400. 플랫폼 업무 문은 `isPlatformStaff(req)`, 워크스페이스 화면은 `actsAsPlatformAdmin(user)`(역할 있으면 그 역할). 직접 비교 새로 쓰면 가드 `platformrole` 래칫.
- **멤버 초대는 수락할 때만 계정을 붙인다** (2026-10-15 Fable D1) — 멤버십을 읽는 곳은 `user_id` 로 찾고 `joined_at` 을 안 보므로,
  초대 순간 `business_members.user_id` 를 채우면 **수락 전부터 멤버**다(거절 불가·만료 뒤에도). 초대 행은 `user_id NULL` 로 만들고
  `services/invites.acceptInvite` 만 채운다. 옛 행은 `scripts/migrate-invite-prefill.js`(기본 읽기만 · `--apply` 따로).
  기존 계정에게는 앱 안에서도 알린다 — **`services/inviteNotify` 한 벌**(멤버·고객·프로젝트 고객 초대 5곳, 범위 NULL·링크 `/invite/<token>`,
  메일·재알림 메일 끔, 수락·취소 때 읽음). 알림 클릭은 `utils/notificationLink.openNotificationTarget`(앱 셸 밖 경로는 문서 이동). 회귀 `--suite invitenotify`.
- **「같은 서버에서 왔나」를 접속 IP 로만 보지 않는다** — nginx 도 127.0.0.1 에서 프록시한다. q-note 는 `X-Real-IP`/`X-Forwarded-For` 가 있으면 바깥으로 본다(`main.py _internal_gate`), Node 는 `trust proxy` 로 본 `req.ip`(`utils/internalAuth`).

- **워크스페이스 공개 표면은 한 직렬화·한 술어** (2026-11-20) — 밖으로 나가는 모양은 `services/workspacePage.publicView`/`publicPageView`/`directoryCard`(화이트리스트 — 가린 항목은 API·HTML·JSON-LD 어디에도 없다), «공개인가» 는 `isPubliclyListed`. 꺼짐·대기·내림·자격 없음·없는 주소는 **같은 404 본문**(열거 방지). 무인증 라우트 `routes/public_workspace.js` · 신고는 PlanQ 로만(`contact_inquiries kind='report'`, 랜딩 문의 폼은 report 를 못 쓴다).

**Cue 재료 = 그 사람이 화면에서 볼 수 있는 것 (2026-12-26 · D102):** 재료를 모으는 함수가 `id + business_id` 만 보면 샌다(6곳이 그랬다 — 고객 방 답에 우리 메모, 고객이 `?client=N` 으로 남의 고객, 못 보는 프로젝트 설명, 남의 개인 메모, 못 여는 방의 글, 고객에게 멤버 명단).
- 주소·인자로 온 번호는 화면과 같은 문으로 다시 본다: 프로젝트 `canAccessProject` · 고객 = 자기 번호 또는 Q sale 메뉴 · 대화 `conversationListWhere`. 방에서 온 번호(고객 방 답)는 이름·단계까지만.
- 답이 어디에 붙는지로 재료를 가른다 — 고객 방(`client_facing`)에는 우리끼리 적은 칸을 누가 물었든 싣지 않는다. 결과를 여럿이 보는 글로 저장하면 `getClientTimeline({ shared: true })`.
- **메뉴를 숨긴 멤버에게는 Cue·고객 타임라인도 그 메뉴 자료를 싣지 않는다** — `services/cueMenuGate.menuReader` 한 곳(통합 검색과 같은 원천). 재료를 모으는 새 칸을 만들면 그 화면의 메뉴 키로 같이 막는다. 예외: «내 현황» 의 본인 담당·요청받은 업무(확인 필요 화면이 메뉴와 무관하게 보여 준다) · 보고 있는 프로젝트의 진행 중 업무(프로젝트 화면 업무 탭이 메뉴를 보지 않는다 — 그 탭에 메뉴를 걸면 `getProjectSnapshot` 도 같이). 메일 첨부를 번호로 받아 AI 에 넣는 문은 파일 판정 + `mailAttachmentFiles.mailGateOk`.
- **고객 AI 요약은 두 판이다(D104)** — `clients.summary`·`summary_json` 을 직접 읽지 않는다. 읽는 문은 `saleSummary.summaryFor`(내보내기는 `teamText`) 하나. 고객 행 응답·감사에도 싣지 않는다.
- **AI 가 정리한 글은 재료보다 넓게 저장하지 않는다(D167)** — 브리프 범위는 `services/briefAudience.audienceFor` 한 곳(재료를 다 읽는 사람까지만 · 고객이 못 읽는 재료가 섞이면 보안등급 «내부»), 후속 문서는 `inheritFrom`(범위·명단·등급). 후속을 만드는 문도 원본 읽기(`canReadPost`)를 본다.
  만든 뒤 넓히는 곳은 브리프 화면(`/docs/brief/:id`)·문서 상세 — 칩·창은 `components/Docs/PostVisibility` 한 벌. 좁게 저장된 까닭은 저장 때 적은 `brief_meta.narrowed`('self'·'listed')로만 말한다(화면이 짐작하지 않는다). 회귀 `--suite briefvis`.
- **문서 «특정 멤버» 는 프로젝트 문서에서도 명단이 이긴다**(2027-01-02, 파일과 같은 규칙) — `PUT /posts/:id/visibility` 는 `project_id` 를 명시할 때만 명단을 비운다. 명단을 버리면 «적용» 한 번에 프로젝트 전체로 열린다. 그 프로젝트 고객·게스트 목록도 닫힌다(`canAccessPost`·`postListWhere`·`guest_project`).
- **쓰기 문이 받는 프로젝트 번호는 `services/projectGate.findVisibleProject`** — 못 보는 프로젝트와 없는 프로젝트를 같은 404 `project_not_found` 로. 회사 소속(`business_id`)만 보면 번호를 찍어 숨은 프로젝트에 넣을 수 있다. 고객 상세·AI 도구에 프로젝트 이름을 실을 때는 `canSeeProject` 로 거른다.
- **새 쓰기 문·수정 문은 `projectGate.canUseProject(회사, 받은 번호, 사람, 지금 번호)`**(D172 · 2027-01-02) — 수정은 지금 저장된 번호를 꼭 넘긴다(편집 화면은 안 바꾼 값도 같이 보내서, 못 보게 된 프로젝트에 남은 자기 글을 못 고치게 된다). 표·폴더·영역을 먼저 만드는 문은 **만들기 전에** 부른다. 갈래가 나뉘는 수정(반복 일정 «이 회차만»)은 갈라지기 전에 부른다.
  폴더가 곧 소속이라 못 보는 프로젝트의 폴더도 «없는 폴더» 다(목록·올리기·옮기기·이름·순서·삭제). 청구서만 옛 답(400 `project_not_in_workspace`)을 숨은 번호·없는 번호에 똑같이 쓴다. Q note 는 내부 문 `/api/internal/project-visible/:프로젝트/:회사/:사람`.
- **제목으로 찾아 덮어쓰는 문(`/kb/documents/batch`)은 그 사람이 볼 수 있는 것만 «이미 있음»** — 못 보는 같은 제목은 없는 것이라 새로 만든다. 덮어써도 공개 범위·프로젝트·고객은 그대로 둔다. 원본 번호(`source_*_id`)도 읽을 수 있을 때만 잇는다.
- 회귀(D167·D172) `node dev-backend/scripts/check-permission-gaps3.js`(82장면 · 실제 라우트 · AI 호출 0 · 양성 대조 `ROOT=<옛 dev-backend>`). 시험 워크스페이스 6 을 같이 쓰는 아래 셋은 **동시에 돌리지 않는다**(메뉴 권한을 서로 바꿔 헛빨강).
- 회귀 `node dev-backend/scripts/check-cue-scope.js` · `check-cue-scope-menus.js` · `check-sale-summary-scope.js`(셋 다 AI 호출 0).
- **워크스페이스 Cue·AI 는 직원만(D124 · 2026-12-28)** — 서버 술어 `services/cueWorkspaceAccess.workspaceUsable`(고객 제외), 거절은 403 `cue_staff_only`. **범위를 못 정했으면 null 로 두고 넘어가지 말고 거절한다** — 한도 확인을 건너뛴 채 AI 를 부른다. 화면은 `hooks/useWorkspaceCue`(`useWorkspaceCue`·`useIsClientHere`) 한 곳으로 숨긴다. AI 단추·AI 라우트를 새로 만들면 둘 다 건다. 회귀 `--suite clienthome`.
