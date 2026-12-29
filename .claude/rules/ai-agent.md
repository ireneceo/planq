---
paths:
  - "dev-backend/mcp/**"
  - "dev-backend/services/agent/**"
  - "dev-backend/services/agent_oauth/**"
  - "dev-backend/routes/agent_oauth.js"
  - "dev-backend/services/actions/**"
  - "dev-frontend/src/pages/Connect/**"
  - "docs/AI_AGENT_INTEGRATION_DESIGN.md"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# AI 에이전트(ChatGPT·Claude) 연동

## AI 에이전트(ChatGPT·Claude) 연동은 **토큰이 범위다** (2026-10-02 박제 — #439 milestone 1)

> Irene #439·#440: *"ChatGPT 가 PlanQ 의 데이터를 조회하거나 실제 데이터를 생성·수정할 수 있도록 … 기존 권한 그대로."*
> 설계 정본: `docs/AI_AGENT_INTEGRATION_DESIGN.md`

- **표면**: MCP 프로세스(`mcp/server.js`, :3005)의 `/agent/*` — `/agent/mcp`(도구) · `/agent/{authorize,token,register,revoke}`(OAuth 2.1, SDK 핸들러를 직접 마운트 — SDK 라우터는 최상위 `/register` 를 쓰는데 그건 회원가입 화면이다) · `/.well-known/oauth-*`(디스커버리). 동의 화면 `/connect/agent`(메인 백엔드 `routes/agent_oauth.js`).
- **신원·범위는 토큰에서만** — grant = 사람 × **워크스페이스 하나** × scopes. 도구 입력에 workspace/user 칸이 없다(`.strict()` 로 거절). 업무는 `business_id: p.businessId` 로 묶어 찾는다 — 이 한 줄을 빼면 `canAccessTask` 가 «내 워크스페이스 scope» 로 남의 업무를 통과시킨다(양성 대조군 실측).
- **누가 연결할 수 있나는 `services/agent_oauth/grants.canConnect` 한 곳** — 동의할 때와 **매 호출** 같은 판정(멤버 이상, 고객·AI·정지 불가). 멤버십이 끊기면 grant 를 지우지 않아도 닫힌다.
- **도구는 `services/agent/registry.js` 한 벌, 실행은 `execute.runTool` 하나** — scope → 계량(`use_cue` 1회) → 멱등(키 또는 파라미터 지문 10분) → 행동 계층 → 감사(`agent.<tool>` + 행동 계층 행에 `via: agent:<provider>`).
- **쓰기 도구는 멱등 방식 `dedupe` 를 선언한다** (2026-11-24 Fable 설계 — 상태 지정 도구가 10분 안 A→B→A 의 마지막 A 를 실행 안 하고 «성공» 으로 돌려주던 것) —
  `'args'`(같은 인자 두 번 = 하나 더 생김 → 지문 10분 replay) / `'state'`(목표 상태 → 키·토큰 없으면 60초 실행 잠금만, 순차 재호출은 실행). 기본값 없음(registry throw + 가드 agentsurface 이름 대조).
  새 state 도구는 «같은 인자 두 번째 = 변경 없음 또는 정직한 오류, 알림·이력·새 행 0» 을 실호출로 재고 올린다. 같은 키 + 다른 인자 = `idempotency_key_reused`. 설계서 §8.
- **MEDIUM(마감 변경·완료 — 2026-10-02 M2-a)은 확인 2단계** — 첫 호출은 실행하지 않고 `CONFIRMATION_REQUIRED{preview, confirmation_token}`
  (5분·1회·연결×도구×인자 지문에 묶임), 사용자가 동의하면 같은 인자+토큰으로 다시 부른다. 같은 토큰 재시도는 `replayed`.
  도구 45개(2026-10-08 기준 — 정본은 `services/agent/registry.js`, 설계서 §6.3 표). 업무 프로젝트 옮기기(`move_task_to_project`, #463)는
  화면 PUT 과 **같은 행동 계층 함수**(`task_actions.prepareMove`·`afterMove`)를 쓴다 — 옮기면 그 프로젝트 고객이 업무를 보게 되므로 미리보기가 명단을 말한다. 업무 «삭제» 요청은 **`cancel_task`(MEDIUM, 2026-10-29 #463 Fable 설계)** 로 «취소» 상태만 — 권한은 화면 상태 변경과 같은 `canChangeStatus`, 실행 `task_actions.cancel`, 알림 `notifyCanceled`(화면 PUT 취소도 같은 함수). 삭제 도구는 여전히 없다. 고객·프로젝트 응답에 **금액 없음**(HIGH).
- **업무 필드 권한 표(`FIELD_RULES`)·담당자 이력·담당자 후속(Cue 자동 실행·알림)은 행동 계층에 있다**(2026-10-02 M2-b 에서
  `PUT /tasks/:id` 인라인을 옮겼다). 사람(PUT)과 AI(`reassign`·`updateFields`)가 같은 함수를 쓴다 — 규칙을 바꾸면 한 곳만 고친다.
  미리보기(MEDIUM 1단계)도 실행과 같은 판정을 먼저 본다(거절될 요청에 확인 토큰을 내주지 않는다).
- **문서·파일 쓰기(2026-10-05)** — `create_document`·`append_to_document`·`link_documents`(LOW) · `update_document`·`move_document_to_project`(MEDIUM 확인 2단계) ·
  `upload_file`(ChatGPT `openai/fileParams` — 받는 주소는 OpenAI 파일 도메인 https 만 · 리다이렉트 안 따라감 · 받는 중 100MB 바닥 + 요금제 한도) ·
  메일 답장 초안에 `file_ids`(보내지 않는다). 문서 쓰기는 **`services/actions/post_actions` 한 곳**(화면 `POST /api/posts`·첨부 라우트도 같은 함수),
  파일 저장은 `driveImport.ingestDownloadedFile`(Drive 가져오기와 같은 함수), 업무 첨부는 `services/taskAttachmentLink`.
  scope `docs:write`·`files:write` 는 **새로 생겼다 — 이미 연결된 앱은 다시 연결해야** 생긴다(옛 동의를 조용히 넓히지 않는다).
  ★ 2026-10-21 — 낡은 연결은 **AI 가 대화 안에서 한 번 먼저 말한다**(`get_context.connection` · 판정 `grants.missingBundleScopes`·안내 `reconnectAdvice` 한 벌). 묶음에 scope 를 더하면 `config.SCOPE_ABILITIES` + i18n `profile.aiApps.ability.*` 에 한 줄(설계서 부록).
- **문서 본문은 정직하게 세고 끝까지 읽는다**(2026-12-10, 클로드 피드백 «1만 4천 자를 보냈는데 content_chars 5000») — 원본(content_json)은 longtext 라 잘린 적이 없고, 잘린 것은 **검색 글자 `posts.content_text`(5,000자 상한)** 였다.
  상한을 `routes/posts.CONTENT_TEXT_MAX` 500,000 으로(옛 행은 `backfill-post-content-text.js`, 배포 슬롯) · 문서 글 셈은 **`tools/content.storedBody` 한 함수**(원본에서 블록별, 줄바꿈 유지) — create 결과 `stored_chars`·`sent_chars`·`complete`·`tail`, append 결과 `appended_chars`·`complete`, get_document 본문이 같이 쓴다(셈이 갈리면 «잘렸나» 를 또 못 가른다).
  한도 넘는 글은 저장하지 않고 거절(`execute.inputError` → `reason:'CONTENT_TOO_LONG'`·`limit` · MCP 는 SDK 가 같은 max 로 먼저 거절). `markdownToDoc` 문단 안 줄바꿈 한 번 = hardBreak(빈 줄 = 문단) — 업무·노트 AI 글에도 같이 적용. 브리프 재료는 종전 5,000자 그대로(AI 비용 불변).
  ★ 같은 날 Irene «그냥 긴게 문제야 … 클로드가 못 보내. 긴걸. 왜 막는데??» — **AI 입력 칸 한도를 저장 칸 크기까지 올렸다**: 문서 만들기·고치기·이어 붙이기 50만 자(MCP 본문 한도 2mb) · 업무 설명·업무/프로젝트 메모·일정·프로젝트 설명 2만 자(TEXT 칸 = 한글 약 2만 자) · 메일 본문 5만 자. 한도는 «저장 칸이 못 받는 크기» 에만 둔다 — 그보다 작게 막지 않는다.
- **쓰기 보강(2026-10-07, Fable B 판정 2·3)** — `create_project`(MEDIUM · scope **`projects:write` 신설 → 재연결 필요** · 이미 있는 고객·멤버만,
  미리보기에 이름 · 초대 메일 없음 · 계정 고객은 그 고객 채널에 들인다(고객 채널을 만들 때만 — `chats` 인자 none|internal|client|both, 2026-10-29)) · `add_task_reviewers`(MEDIUM, 컨펌자에게 알림) · `create_memo`(Q note 텍스트 메모, L1 고정,
  q-note `internal/create-memo`) · `create_knowledge_item`(Q info, 비밀 칸 거절, 기본 나만 보기) · `create_task` 에 `tag_names`(**있는 태그만** — AI 가 태그를 만들지 않는다)·
  `estimated_hours`(담당자=본인일 때만). 프로젝트 생성은 **`services/actions/project_actions` 한 곳**(화면 `POST /api/projects` 도), Q info 생성은
  **`services/actions/kb_actions` 한 곳**(화면 라우트도 — 입력 정규화 헬퍼는 `services/kbFields`). MEDIUM 의 멱등 키는 확인 토큰 **+ 인자 지문**이다
  (쓴 토큰을 다른 인자로 보내면 앞 결과를 «replayed» 로 돌려주던 구멍을 막았다).
- **추진과제(그룹)(2026-10-27, Fable 설계 PASS — `docs/AGENT_WORKSTREAM_DESIGN.md`)** — `create_workstream`(LOW · `projects:write` · 같은 이름이면 있는 그룹 반환) · `create_task`/`update_task` 의 `workstream_id`(같은 프로젝트만, null=빼기) · `get_project.workstreams`(업무 수는 `taskListWhere`). 만들기는 **`services/actions/workstream_actions` 한 곳**(화면 POST 도) — `loadProjectOrForbidden` 은 findByPk 라 **토큰 워크스페이스 묶음(`businessId`)을 꼭 준다**(같은 사람이 두 워크스페이스 멤버일 때 실측). 이름 키는 `normalizeWorkstreamTitle` 한 벌(AI 업무추가·루틴 확정도).
  ★ 2026-11-20 — 있는 업무 배정 전용 `set_task_workstream`(LOW · `tasks:write` · 정수 하나, 0=빼기 · 실행은 update_task 와 같은 `updateFields`). Irene «챗지피티가 workstream_id 가 없다고 해» — update_task 의 칸은 «숫자|null» 두 모양(anyOf)이라 ChatGPT 가 인자 목록에서 못 본 것으로 보인다(운영 화면 실측 없음 — 우리 서버 목록에는 있었다). **ChatGPT 에 보일 칸은 한 모양으로 둔다**(nullable 은 피한다).
- **새 메일 초안 `create_mail_draft`(2026-11-08, Irene «AI 가 써서 보내고 서명 붙고» · Fable decision C 중 A)** — LOW · scope 는 답장 초안과 같은 `mail:read`+`mail_drafts:write`(재연결 없음) ·
  ★ 2026-12-27(D109) 부터 **부를 때마다 새 초안**(`created_via='agent:…'`)을 만들고 `draft_id` 를 돌려준다 — 사람이 쓰던 초안을 읽거나 고치거나 지우지 않는다(AI 몫 30개까지 · `too_many_drafts`). 받는 사람은 «받는 사람» 칸만(작성 폼에 참조 칸이 없어 숨은 수신자가 된다) · 계정은 `mailGate` 집합 안 ·
  링크 `/mail?compose=1&draft=<id>` · 서명은 보낼 때 `emailSend` 가 그 주소대로. 실제 발송(B)은 2026-12-19 `send_mail_draft` 로 열었다(아래 메일 보내기 항목) — 그때 지킨 최소선(옛 기록): 새 scope `mail:send`(재동의) · 별도 킬스위치 · 미리보기에 From·받는 사람·서명 적용 본문 · 사람이 화면에서 보낼 수 있는 계정만 · 받는 사람 수·시간당 한도 · `sent_via='agent'` · 설계서 §7·가드 `send_*` 규칙을 같은 커밋에서 · 첫 범위는 답장만.
  앱 안 Cue 허용목록(`cue_tools.js`)에는 넣지 않았다(요청 범위 = 외부 AI 앱). Fable 비차단: `account_id` 명시 시 비활성 공용 계정도 받음(사람 경로와 같은 집합) · 서명 없는 공용 계정이면 맺음 이름이 메일함 이름 — B 설계 때 같이 정한다.
- **업무 참조(watcher)(2026-11-18, Irene «클로드가 업무를 추가해줬는데 참조에 이름을 넣을 수가 없어» · Fable 설계)** — `create_task.watcher_user_ids` · `add_task_watchers`(MEDIUM) · `get_task.watchers`. 참조 = 알림 + 그 업무 볼 권한(숨은·나만 보기 업무도) → 확인 2단계.
  자격 판정은 **`task_actions.checkWatcherCandidate` 한 벌**(화면 addWatcher·미리보기·만들기 전) — 내부 멤버만. `assertAssignable` 로 바꾸지 않는다(고객이 통과 — 양성 대조군 실측). 이미 이름 박힌 사람은 skip 보고. 반복 시리즈 인자 없음(이 업무 한 건).
  추가는 앱 알림 + 메일(화면과 같은 `notifyTask`). **빼기는 화면에서만** — 남의 볼 권한 회수 = HIGH «권한»(2026-11-18 Fable 판정 A). 이름을 바꾸거나 가드 예외로 열지 않는다 — 필요하면 Irene 정책 결정 먼저.
- **Q file 폴더·텍스트 파일(2026-11-18, Irene «클로드나 챗지피티가 프로젝트>파일>폴더를 만들거나 폴더에 파일 넣는게 왜 안돼?» · Fable 설계)** — `list_folders` · `create_folder` · `move_files_to_folder` · `create_text_file` · `upload_file.folder_id`(전부 LOW · `files:write`).
  만들기·옮기기는 **`services/actions/folder_actions` 한 곳**(화면 폴더 만들기 2곳·파일 이동 라우트도). AI 이동은 `strict` — 폴더 project_id === 파일 project_id · 메일 첨부 거절 · 전부 또는 0건.
  **공개 링크가 걸린 폴더(조상 포함)에는 AI 가 넣지 않는다**(`folder_shared_publicly` — 폴더 링크는 열 때마다 안을 다시 거른다. `riskOf` 는 DB 를 못 보므로 확인 2단계로 열지 않는다).
  클로드는 대화 첨부·생성 파일 바이트를 도구로 넘길 수 없다 — `upload_file` 은 ChatGPT 전용, 클로드는 `create_text_file`(txt)·`create_document`. base64 입력은 두지 않는다. 폴더 삭제·이름 바꾸기·공유·파일 프로젝트 바꾸기는 화면에서만.
- **기존 파일 붙이기(2026-11-19, Irene «클로드랑 챗지피티가 업무 추가나 문서 등 추가할 때 파일 업로드 같이 되는지 … 제대로 안되었어» · Fable 설계)** — `attach_files_to_task`·`attach_files_to_document`(MEDIUM · 쓰기 scope + `projects:read`) · `create_task`/`create_document` 의 `file_ids`(있으면 MEDIUM, 핸들러가 projects:read 확인). 실행은 화면과 같은 함수(`taskAttachmentLink.linkExistingFilesToTask` · `post_actions.attachFiles`), AI 길만 strict(못 찾은 id → 0건)+dedupe.
  만들기 전에 파일 전부 판정 · 고객이 볼 업무에 보안등급 파일 거절 · **공개 링크 공유 중인 문서에는 AI 가 붙이지 않는다**(`document_shared_publicly`, upload_file·create_text_file 포함). 결과 `upload_url`(`?attach=1` — 화면이 첨부 고르기를 열고 지운다)·`files_hint` 로 클로드는 «PlanQ 에서 올리기» 링크를 준다. 회귀 = dev 왕복 스크립트(커밋 안 함).
- **업무 산출물(2026-11-19, Irene «업무설명에 필요한 산출물 선택» · Fable 설계 `docs/TASK_DELIVERABLES_DESIGN.md`)** — `create_task`/`update_task` 의 `output_names`(최대 10·각 40자, update 는 전체 교체) · `get_task.outputs`. **기본 목록 라벨(ko/en)과 이미 있는 이름만** — 없는 이름은 `unknown_outputs` + `available_outputs` 로 거절(AI 가 사전을 늘리지 않는다, 태그와 같은 선). 바꾸기는 `task_output_actions.setOutputKinds` 한 곳(화면 PUT 도) · 새 scope 없음.
- **앱 안 Cue 전용 고위험 — 고객 보관·되살리기·삭제(2026-12-07, Irene «Cue 에게 사용자 권한만큼» → «권고대로» B · Fable 설계 v2 `docs/CUE_HIGH_ACTIONS_DESIGN.md`)** — `archive_client`·`erase_client` 는 **레지스트리 밖** `services/cue_high_actions.js`(Set `HIGH_TOOLS`, `WRITE_TOOLS`·`EXTERNAL_TOOLS` 와 별개 · 외부 AI·음성·묶음·자동 실행에 없음).
  카드 = 서명 토큰(jti 1회용·10분·사람·워크스페이스·고객·이름 해시) · 삭제는 이름 다시 입력(NFC·공백 정규화) · 시도 한도 1시간 10번 · 대표만(`assertClientOwner`) · 한 답에 한 고객·다른 카드와 같이 안 냄.
  Cue 삭제는 **계정 없는(user_id NULL) invited/managed/archived 고객 + 흔적 0** 만(`clientFootprint` — 표 분류 `CLIENT_REF_TABLES`, client_id 칸을 새로 만들면 거기 분류해야 가드가 통과). 화면 삭제도 같은 `eraseClient`(구독·외부 링크가 남으면 409). 감사 = 고객 행 스냅샷.
  가드 `--category=cuehigh`. 범위를 넓히는 것(돈·발송·권한·설정·대량)은 Irene 정책 결정 + Fable 설계 먼저.
- **Q talk 채팅 읽기·내부 대화방 글 올리기(2026-12-10, Irene «클로드랑 챗지피티가 채팅도 보내라고 하면 보내게 해» · Fable 설계 `docs/AGENT_CHAT_SEND_DESIGN.md` 1단계)** — `list_chat_rooms`·`get_chat_messages`(LOW · `chat:read`) · `post_chat_message`(**MEDIUM 확인 2단계 항상** · `chat:write` · dedupe args). scope 둘 다 **묶음 신설 → 재연결 필요**.
  쓰기는 **`services/actions/chat_actions` 한 곳**(`prepareChatPost` 판정 · `postChatMessage` 만들기~방송~알림~번역~Cue · 화면 두 라우트도 같은 함수). 올릴 수 있는 방 = **`agentPostTarget` 한 곳** — internal/group · client_id 없음 · 고객(role client)·게스트 참여자 0. 고객 방은 `customer_room_not_enabled` + 링크(글은 사람이 올린다).
  읽기 = 화면 술어 + `business_id: p.businessId` · 안내방 없음 · 읽어도 읽음 안 됨 · 칸 화이트리스트(meta·첨부 주소·번역 없음). 보낸 사람 = 본인 + `meta.via.agent` → 직원 화면 «Claude 로 보냄»(고객 응답·고객 채널 conv 방송에선 `withoutVia`).
  멘션 5명까지 · 사용자당 1시간 30건(`meta.via` 로 셈) · 스위치 `AGENT_CHAT_POST_ENABLED`(기본 켜짐 — 끄면 목록엔 남고 호출·can_post 가 거절) · 감사 args 의 `content` 는 길이만. 앱 안 Cue·서버 열쇠에 넣지 않는다.
  가드 agentsurface: `post_chat_message` 는 MEDIUM+chat:write · `tools/chat.js` 에 Message 직접 쓰기 0 · `agentPostTarget` 호출 · 워크스페이스 묶음 · cue_tools/service 에 이름 0. **`send_*` 금지 규칙은 그대로**(이름으로 비켜 가지 않고 표에 적었다).
  ★ **2단계(같은 날 Irene «권고대로» A) — 고객 대화방 글·메일 답장 보내기도 열었다**(설계 §5-A·§5-B·§5-C 구현 기록):
  고객 방 = 별도 동의 `chat_customer:write`(읽기+쓰기일 때만 체크) + 스위치 `AGENT_CHAT_CUSTOMER_ENABLED`(기본 꺼짐) → `agentPostTarget(conv, {allowCustomer})` · 미리보기 `visible_to_customer`+고객 이름 · 고객 방 사용자당 1시간 10건 · `meta.via.customer` 면 `conv:<id>` 방송·수정 방송에서 via 를 뺀다(`viaForRoom`).
  메일 = `send_mail_reply`(MEDIUM · `mail:send` 별도 동의, 답장 초안 허용일 때만) — **저장된 그 스레드의 내 답장 초안만** 보낸다(입력 thread_id·draft_version) · 스레드에 있던 주소만(`new_recipient`) · To+Cc ≤10 · Bcc·no-reply 거절 · 1시간 10통·하루 30통 · 스위치 `AGENT_MAIL_SEND_ENABLED`(기본 꺼짐). 발송은 **`services/actions/mail_actions.sendReply` 한 곳**(화면 답장 라우트도) · 기록 `email_messages.sent_via='agent:<provider>'`(운영 `migrate-mail-sent-via.js` 배포 슬롯) · 화면 «Claude 로 보냄».
  `send_*` 금지의 예외는 **이름 표 `SEND_EXCEPTIONS` 하나**(레지스트리 throw·가드 둘 다 MEDIUM + 표의 scope 전부일 때만). 전달은 여전히 초안만 — 서버 안내문·초안 도구에 «다른 메일 연결(Gmail)로 보내지 말 것 · 안 보냈으면 안 보냈다고 말할 것».
  ★ **새 메일 보내기 `send_mail_draft`(2026-12-19, Irene «메일이 가지 않아» → «권고대로» · D58 · Fable DESIGN-FIX `docs/AGENT_MAIL_NEW_SEND_DESIGN.md` §9)** — MEDIUM · 별도 동의 **`mail_new:send`**(답장 보내기를 켠 쓰기 연결만 · 재연결 미리 채움 없음) ·
  저장된 내 새 메일 초안을 **`draft_id` 로 고른다**(D109 — 하나뿐이면 생략 가능, 둘 이상이면 `draft_id_required`+후보 · 입력은 draft_id·draft_version 뿐 · draft_version 에 초안 번호가 들어가 다른 초안을 못 보낸다) · 발송은 반드시 `mailDrafts.withSendLock` 안에서(화면·AI 동시 1통) · To+Cc ≤ 5 · Bcc·no-reply·제목 없음 거절 · **«처음 보내는 주소»**(`firstTimeRecipients` — 사람이 보낸 메일·고객 연락처·내 메일함만 근거) 미리보기 표시 ·
  1시간 5통·하루 15통(`agentSentCounts.fresh` — 답장 셈과 갈림) · 스위치 `AGENT_MAIL_SEND_ENABLED` ∧ `AGENT_MAIL_NEW_SEND_ENABLED` · 발송 `mail_actions.sendCompose(requireActive)`(화면 compose 라우트도 같은 함수) · 보낸 뒤 본인 종·푸시 알림.
- **AI 가 만든 파일 넣기 · 채팅에 파일 붙이기(2026-12-10, Irene «이건 다 왜 안되는 거야?» · Fable 설계 `docs/AGENT_FILE_HANDOFF_DESIGN.md`)** — MCP 에는 파일 바이트를 넘길 길이 없다(base64 는 계속 두지 않는다).
  `create_upload_link`(LOW · files:write · **dedupe state + 멱등 키 없음** — replay 가 이미 쓴 열쇠를 «성공» 으로 돌려주면 거짓)가 1회용 열쇠를 주고, AI 가 자기 작업 공간에서 `curl -H "Authorization: Bearer pqu_…" -F file=@x` 로 **`POST /agent/upload`(MCP 프로세스 `mcp/upload_route.js`)** 에 올린다.
  받는 문 = 새 무인증(열쇠) 표면: 열쇠는 **헤더로만**(주소·쿼리 금지 — 접근 기록) · 해시만 저장 · 15분·1회 · 크기는 태우기 전 · 연결 재판정 `grants.principalFromGrantRow`(매 MCP 호출과 같은 몸통 — 사본 금지) + `resolveWorkspace` · 붙일 곳 `resolveTarget` 재판정 · 저장 `storeAndAttach` 만(파일 행 직접 쓰기 0) · 이름·형식은 발급 때 값 · 실패는 전부 같은 404 본문. 스위치 `AGENT_UPLOAD_LINK_ENABLED`.
  ephemeral_tokens.kind 는 ENUM 이다 — 새 kind 는 모델 + `migrate-agent-oauth.js` KINDS 에 같이(설계서는 «DB 변경 없음» 이라 적었지만 실측 `Data truncated`).
  채팅 첨부 = `post_chat_message.file_ids`(projects:read 확인 · 글 만들기 전에 전부 판정 · 고객 방은 general 만) → **`chat_actions.attachExistingFiles` 한 곳**(화면 link-existing 도 같은 함수 · 화면 길은 등급을 안 본다 — 별건). 가드 agentsurface 6줄(양성 대조군 확인). claude.ai 작업 공간 바깥 접속은 미실측 — 막히면 `manual_upload_url`.
- **«확인 필요» 읽기 `get_attention_items`(2026-12-11, Irene «클로드나 챗지피티에서 확인필요 … 매일이나 정기일정 하면 자동으로 알려주게» · Fable decision B `docs/AGENT_ATTENTION_BRIEF_DECISION.md`)** — LOW · scope 없음(재연결 없음).
  숫자는 **`routes/dashboard.computeTodo` 한 벌**(화면·위젯과 같은 것) + 토큰 워크스페이스 하나(null 금지 — 전 워크스페이스 합산이 된다, 대조군 실측 152≠139) · platform_role 은 넘기지 않는다.
  내용은 이 연결이 이미 받은 읽기 허락 종류만(`tools/attention.SCOPE_OF_KIND`), 나머지는 `not_shown_here` 건수+링크 · **청구·휴가 승인·초대는 허락과 무관하게 건수만**(제목에 거래처·금액). 결과·MCP 안내문에 «예약 실행은 읽기·요약·제안·초안까지» 고정.
  ★ 확인 2단계는 자물쇠가 아니다(열쇠를 AI 에게 돌려준다) — 예약 실행 금지선은 지금 문구로만 지켜진다. 예약 실행이 실제로 바꾸게 하려면 별도 Fable design. 따라 하기 안내 = 프로필 «연결된 AI 앱» [문구 복사] + 도움말 connect-chatgpt-claude.
- **이미 있는 연결의 권한을 PlanQ 에서 바꾼다 — 다시 연결하지 않는다**(2026-12-14, Irene «메일 읽기 권한(mail:read) 못 받아 매번 실패 — 해결해. 클로드야. 챗지피티도» · Fable 설계 FIX 6) —
  프로필 «연결된 AI 앱» 연결마다 [권한 바꾸기](메일 읽기·초안·답장 보내기·고객 대화방) · [새 기능 켜기](자기 묶음 안 `missingBundleScopes` 만 — 읽기만 → 쓰기 길 없음). `PATCH /api/agent/grants/:id/permissions`.
  한 곳 `services/agent_oauth/permissions.js`: 검증기 `validateOptIns`(동의 화면 POST consent 도 같은 함수) · 묶음 그대로 opt-in 만 재계산 `withOptIns` · 본문 scope 목록 안 받음 · 본인·살아 있음·provider≠service·멤버(아니면 404/403) · 행 잠금 트랜잭션 · 감사 `agent_grant.update`(old/new) · 끄는 요청만 따라 끈다(메일 끔→초안·보내기 / 켜 달라는 잘못된 조합은 거절).
  답장 보내기 «켜기» 는 확인창(계정 주소). 거절 안내는 `permissions.optInAdvice`(enable_page · «WITHOUT reconnecting» · 새 대화에서 다시) · `reconnectAdvice.how_to_reconnect` 값도 «새 기능 켜기» (필드 이름 그대로).
  재연결 동의 화면은 같은 사람 × 같은 앱(provider) × 그 워크스페이스의 직전 연결 선택을 미리 채운다(`previousOptIns`) — 기본값 OFF(D1)는 그대로.
- **Claude 디렉터리(마켓플레이스) 심사 기준을 지킨다**(2026-12-14, Irene «마켓플레이스에 플랜큐 올릴 수 있는지 검토하고 진행» · `docs/CLAUDE_DIRECTORY_SUBMISSION.md`) —
  도구 제목·힌트는 `mcp/server.js toolAnnotations` 한 곳(제목 = 이름에서 · 읽기 readOnly · 더하기 꼴 이름 + LOW 만 non-destructive · 나머지 쓰기 destructive · 밖으로 나가는 것 openWorldHint). 새 도구는 이름만 맞게 지으면 된다.
  **입력 칸 스키마: 모든 매개변수에 type, $ref 0** — 같은 zod 객체를 한 도구에서 두 번 쓰지 않는다(날짜 칸은 `dateOnly()` 로 매번 새로). 검사 `dev-backend/scripts/check-agent-tool-schema.js`(가드 agentsurface 가 부름, 2026-12-19 제출 반려 4건).
  **도구 설명·안내문에 다른 도구·연결을 «쓰지 말라/먼저 써라» 는 명령을 넣지 않는다**(심사 반려 사유 «interfere with other tools») — 필요하면 사실로 쓴다(«Gmail 로 보낸 메일은 PlanQ 서명·스레드·기록이 없다»). 읽기·쓰기 섞은 만능 도구 금지.
- **이어지는 업무(바통)(2026-12-19, D59 · `docs/TASK_BATON_DESIGN.md` §7)** — `link_tasks_in_order`(LOW · state · tasks:write) · `unlink_tasks_in_order`(MEDIUM 확인 2단계 — 풀면 «순서 어긋남» 경고가 사라진다) · `get_task.sequence` · `search_tasks.sequence_state`(+거르기) · `create_task.after_task_ids`(못 건 것은 업무를 남기고 `sequence_skipped`). 실행은 화면과 같은 `services/taskBaton/links.js`(권한·순환·개수) · 새 scope 없음 · Cue 에이전트 정책 둘 다 승인(false).
- **업무 상태 바꾸기 `change_task_status`(2026-12-22, D75)** — MEDIUM · state · tasks:write · not_started/in_progress/waiting 만. 완료·취소·확인은 각자의 도구로만. 실행은 `services/actions/task_status_actions.changeStatus` 한 문(화면 «시작 전으로 되돌리기» 와 같음) · 결과에 `sequence_state`·`sequence_reason` · 볼 수 없는 앞 업무는 이름 없이 · AI 가 시작시켜도 집중 타이머는 안 켠다 · Cue 에이전트 승인(false).
- **HIGH(삭제·청구·발송·권한·대량)는 도구로 두지 않는다** — 가드 `--category=agentsurface` 가 막는다(도메인 모델 직접 쓰기 0 · 재무 참조 0 · 고위험 이름 0 · 쓰기 도구 scope·멱등 선언 · 워크스페이스 묶음).
- **켜는 스위치**: `.env` `AGENT_ENABLED=1` + `AGENT_TOKEN_SECRET`(JWT_SECRET 과 **다른 값**, 32자 이상). 없으면 `/agent/*` 404. **쓰기 도구는 `AGENT_WRITE_ENABLED=1` 이 있어야 켜진다**(기본 꺼짐 — `config.writeEnabled`). 2026-10-04 운영에 셋 다 넣었다.
- **nginx**: `location /agent/` · `location /.well-known/oauth-` → `127.0.0.1:3005`. 운영 스키마 `scripts/migrate-agent-oauth.js`(멱등, 배포 슬롯).
- **refresh 회전은 겹친·재시도 갱신을 받아 준다**(2026-11-30, Irene «클로드랑 챗지피티가 왜 플랜큐를 계속 리커넥트 시켜?» · Fable 검증 PASS) — 새 refresh = `grants.nextRefreshFor`(옛 해시에서 HMAC) · 판정 `grants.exchangeRefresh` 한 곳 · 직전 토큰 5분 유예 재응답 · 5분 밖은 reuse_detected. 회전 시각을 `refresh_expires_at − REFRESH_TTL_MS` 로 역산하므로 TTL 을 바꾸면 회전 시각 컬럼부터(설계서 §5 ⑦).
- **«같은 앱» 정리(supersedeSiblings)는 같이 쓰는 주소면 client_id 로만 묶는다**(2026-12-06, Irene «클로드나 챗지피티가 계속 재연결을 물어봐» · Fable 검증 PASS) — Claude 콜백(`claude.ai/api/mcp/auth_callback`)은 모든 사용자·계정이 같은 주소라 주소로 묶으면 같은 사람의 다른 Claude 연결을 닫는다(운영 ws1↔ws21 핑퐁 13회). 목록 `config.SHARED_REDIRECT_URIS` 한 곳. ChatGPT 는 커넥터마다 주소가 달라 종전대로 주소로 묶는다. 운영 진단은 `scripts/diag-agent-reconnect.sh`(읽기 전용).
- 회귀: `--suite agentconsent`(동의 화면 3폭) · 왕복 검사는 dev 전용 스크립트(OAuth 26검사 — 커밋하지 않는다).

- **날짜·시각 입력은 `services/agent/datetime.parseAgentTime` 한 벌**(2026-11-05, Fable 2차 PASS) — 오프셋 없는 값 = 사용자 시간대(users.timezone → 워크스페이스),
  날짜만 온 끝 값 = 그날 끝까지, 그 밖의 모양(«2026-11-5»·«11/05/2026»·13월)은 거절+예시. `new Date(String(s))` 로 도구 입력을 읽지 않는다(서버 UTC 로 풀려 «오늘 일정» 아침 회의가 빠졌다).
  반복 일정 회차는 화면과 같은 `services/calendarExpand.expandRecurring`. 목록 도구의 `order` 줄 끝에 `//` 주석을 달지 않는다 — 같은 줄의 limit·offset 이 주석에 먹혀 수백 건이 나갔다(Fable 1차 FAIL).

- **Q sale 문의 고객 추가 `create_client_inquiry`(2026-11-27, Irene «Q sales 에 AI로 고객이나 문의 추가» · Fable 설계 D)** — 문의 고객(prospect + inquiry)만 · scope **`clients:write` 신설 → 재연결 필요** ·
  이메일·메일 출처가 있으면 MEDIUM 확인 2단계(그 주소의 지난 메일이 고객에 붙는다 — 되돌리기 어렵다) · 같은 연락처면 새로 안 만들고 그 고객(`linked_existing`) · 한도 `QUOTA_EXCEEDED` · 자동 발송 주소 거절 · 붙인 메일 수 없음.
  실행은 화면 save-as-client 와 같은 **`services/actions/client_actions.saveInquiryClient`**. 결과의 상담 기록 키는 `record`(execute 감사 대상 판정이 `data.interaction` 에 먼저 걸린다). 직접 관리·초대·수정·단계 변경 도구는 두지 않는다. 앱 안 Cue 허용목록에 있다.

- **서버 연결 열쇠(상황판 → PlanQ 받은편지함 1단계, 2026-12-01 · Fable 설계 FIX 13 + 완료 PASS · `docs/BOARD_SERVICE_KEY_DESIGN.md`)** — 워크스페이스마다 «서버 AI»(is_ai · role ai · Cue 아님) + `agent_grants` 한 행(provider `service` · client `planq-service` · scope `tasks:write` 하나).
  판정·상수는 **`services/agent_oauth/service.js` 한 곳**: 모양 `serviceShape`(셋 다 맞아야 · 어긋나면 invalid) · 매 호출 `canConnectService`(사람 `canConnect` 는 is_ai 계속 거절 — 섞지 않는다) · 허용 도구·칸 `SERVICE_TOOL_ARGS`(create_task·cancel_task 둘 — 늘리면 가드 agentsurface 가 막는다, Fable 설계 뒤에만) · 메뉴 문 `serviceMenuOk`(agent/menu + _subject.assertMenuWrite 둘이 같이) · 시스템 AI 술어 `systemAiUserIds`(저장된 서버 AI 한 명 — 멤버 목록·cue_tools 후보·assertAssignable 에서 뺀다).
  업무 쪽은 `services/agent/tools/board.js` — 서버 AI 가 만든 `created_via='board'` 업무만 찾고, 응답은 id·상태만(제목·이름 없음 — PlanQ 글이 상황판으로 가는 길을 만들지 않는다) · 요청에 자동 컨펌자 없음 · 취소 알림 없음(`cancel(…, {notify:false})`) · Cue 한도·사용 기록 밖.
  발급·회수는 대표만 `GET/POST/DELETE /api/agent/service-key/:id`(비밀번호 · no-store · 15분 10회) — 화면 설정 › 파일·외부 연동 «서버 연결 열쇠». 대표가 바뀌면(`issued_by ≠ owner_id`)·워크스페이스 삭제면 닫힌다. 읽기 도구·웹훅·PlanQ→상황판 길은 1단계에 없다.

## Cue 가 파일을 읽고 문서로 옮긴다 — `read_file` · `convert_file_to_document` (2026-12-23 · D82 · Fable 설계 DESIGN-CHANGE `docs/CUE_SIGN_DOC_AND_CHAT_DESIGN.md`)
> Irene: *"«이 메일에 들어온 계약서를 서명하게 문서로 다시 만들어줘.» 첨부파일 제대로 가지고 문서화 작업 못해?"*
- **글자는 AI 가 쓰지 않는다** — `services/fileToDocument`(docx = `docxStructure` XML · PDF = 좌표) 규칙만. 조립한 글자열이 추출한 것과 **순서까지** 같지 않으면 만들지 않는다(`text_mismatch`). 카드 실행 AI 0회.
  스캔·hwp·doc·이미지·30쪽/5만 자 초과·모르는 자동번호는 **카드 없이 이유를 말한다**. AI 로 «대충» 옮기는 길을 더하지 않는다.
- docx 는 구조 읽기와 **따로** 원문 `<…:t>` 글자를 뽑아 견준다(`docxStructure.rawText`) — 순회가 건너뛴 조항은 같은 순회로는 못 잡는다. 오피스 XML 은 `utils/xmlScan` 으로만 읽는다(정규식으로 태그 짝을 찾으면 망가진 571바이트 파일이 서버를 49초 멈춘다).
- 두 도구는 앱 안 전용(`appOnly`). 읽기 판정은 `tools/file_content.canReadFile` 한 곳(파일 등급·메일함 명단·Q mail 메뉴), 안 되면 전부 `file_not_found`.
- 공개 범위는 모델 값을 버리고 **언제나 나만 보기로 시작**(`cue_tools.proposeOne`) · 보안등급은 원본 승계 · 원본 파일은 문서에 첨부하지 않는다(서명자에게 나간다).
- `/help` 턴(readTools)에는 **이름이 맞은 파일의 본문을 싣지 않는다** — 스캔 계약서를 물었더니 이름이 비슷한 다른 계약서 내용으로 채웠다. 파일 내용은 `read_file` 한 길(12,000자/번·2회), 울타리는 `utils/promptFence` 한 벌.
- 서명 자리 네 칸은 `utils/signatureSpots` 한 벌(서명 창 [문서 끝에 추가] 와 같이 씀).
- 회귀 `cd dev-backend && node scripts/check-file-to-document.js`(AI 0회 · 금액 한 글자 바꾼 대조군 포함).

## Cue 의 이름은 «Cue» 하나 · 화면은 대화형 한 모양 (2026-12-23 · Irene «큐에게 묻기가 아니라 큐라고만»)
- 버튼·칸 이름은 «Cue»(«Cue 에게 묻기/말하기» 를 새로 쓰지 않는다 — «맡기기» 는 업무를 넘기는 다른 일이라 그대로 · 에이전트도 이름은 «Cue» 하나 — «내 AI»·«Claude 로그인»·«내 구독» 을 쓰지 않는다(D93 을 바꿈)). 메일·채팅 우측 패널은 `[정보 | Cue]` 탭(`Common/PanelCueTabs`), 입력줄 `CueComposer` · 대화 `CueTurnList` · 빈 화면 단추 `CueStarters` 를 드로어와 같이 쓴다.
- 시작 단추는 **대상이 정해진 것만 바로 보낸다**(이 메일·이 대화·오늘). 내용이 필요하면 입력칸에 머리말만.
- 패널 입력줄이 보이는 동안 우하단 떠 있는 버튼은 숨는다(`body[data-cue-input]` — RightDock).

---

## Cue «○○ 열어 줘» — 화면을 여는 단추 (2026-12-28 박제)

- 도구 `open_screen` 은 앱 안 Cue 전용이다(`services/cueOpenScreen` — 외부 AI 목록·실행 문에 없음). 서버는 **정해진 키 + 메뉴 권한**만 보고, 여는 일은 화면 `utils/cueOpenTarget`(우하단 버튼·사이드바와 같은 함수)이 한다. 주소를 모델이 쓰게 하지 않는다.
- 메뉴를 더하거나 역할·권한 키를 바꾸면 `SCREENS` 도 같이 — 가드 `--category=menuname` 이 `navMenus.ts` 와 대조한다.
- 저절로 여는 것은 **방금 받은 답 한 번**뿐(기록에서 읽은 턴은 단추만). 브라우저가 새 창을 막을 수 있어 답에 «열었어요» 라고 쓰지 않는다.
- 검사: `node dev-backend/scripts/check-cue-open-screen.js` · 실제 화면 `node scripts/e2e/cue-open-screen-canary.js`(AI 7회 · `PART=phone` 폰만).
- 폰·앱은 새 창이 없어 같은 화면이 옮겨 간다 — `openCuePopout` 이 옮긴 뒤 `closeQhelper()` 로 Cue 서랍·전체 검색창을 닫는다. 검사는 주소가 아니라 «화면이 보이고 서랍이 덮지 않는다» 로 잰다(2026-12-29).
