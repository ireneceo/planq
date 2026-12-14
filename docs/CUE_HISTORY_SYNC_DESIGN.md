# Cue·도움말 대화 기록 저장/동기화 + 모바일 Cue 진입 + 모바일 검색창·메뉴 겹침 — 설계

> [Fable] 설계 · 2026-12-14 · 구현 [Opus]
> Irene 원문(2026-12-14): *"cue는 왜 이전 내용 다 날리는 거야? 모바일이랑 아이디랑 워크스페이스 같아도 내용 동기화도 안되고 있어. 이전 대화도 봐야 하고 기본적으로 ai 채팅에 불편함 없게 해야지."* ·
> *"내워크스페이스에 따라 Cue는 다른게 맞는데 도움말이나 문의 히스토리는 전체 동기화되어야 하지 않아?"* ·
> *"그냥 좌측 메뉴 옆에 아이콘 Cue 라고 나오게 하면 어때? 그리고 열리면 헬프까지 열리니까 좋을 것 같은데."* ·
> *"모바일에서 검색팝업 열면 좌측 메뉴가 팝업 뒤로 열리는데 … 팝업 위치 잘못된 거지?"*

## 0. 한눈에 — 결정

| # | 정할 것 | 결정 |
|---|---|---|
| D1 | 저장 단위 | **대화 여러 개**(새 대화 · 지난 대화 목록). Cue = 사용자 × 워크스페이스, 도움말 = 사용자(워크스페이스 무관) |
| D2 | 우측 패널(채팅·메일) | 저장한다. **그 방/그 메일마다 이어지는 대화 1개**. 드로어의 지난 대화 목록에는 안 섞는다 |
| D3 | 누가 저장하나 | **서버가 `/api/cue/help` 답을 끝낼 때 한 곳에서.** 화면이 따로 저장 요청을 보내지 않는다 |
| D4 | 무엇을 저장 | 질문 · 최종 답 · 근거 · 카드(제안·상태·결과) · 붙인 파일 번호/이름 · 피드백 · 바로잡음. 실패한 턴·흘리다 끊긴 답은 저장 안 함 |
| D5 | 저장된 «안 누른 카드» | 답이 온 뒤 **24시간**까지만 누를 수 있다. 그 뒤는 읽기 전용. 고객 보관·삭제 같은 위험 카드는 **10분** |
| D6 | 두 기기에서 같은 카드 | 서버가 턴 행을 잠그고 한 번만 실행. 두 번째는 앞 결과를 `replayed` 로 받는다 |
| D7 | 누가 볼 수 있나 | **본인만.** 대표·관리자·플랫폼 관리자·대리 로그인 모두 못 본다. 분석·위키 개선에도 쓰지 않는다 |
| D8 | 멤버에서 빠지면 | 그 워크스페이스 Cue 기록은 **즉시 안 보임**(요청마다 지금 권한 확인). 30일 뒤 지움. 다시 들어오면 그 안에서는 다시 보임 |
| D9 | 보관 기간 | 사용자가 지울 때까지. 대화 하나 지우기 · 전체 지우기 제공. 지우면 바로 실제 삭제(휴지통 없음) |
| D10 | 기기 간 동기화 | 답이 **끝난 뒤** `user:N` 소켓으로 «바뀜» 신호(번호만) → 다른 기기가 HTTP 로 다시 읽음. + 창 복귀·드로어 열 때 다시 읽음. 흘리는 중인 글은 다른 기기에 안 보인다 |
| D11 | 서버에 보내는 앞 대화 | 그대로 — 지금 대화의 최근 4턴 |
| D12 | 탭 전환 | Cue ↔ 도움말을 오가도 **지우지 않는다**(`setTurns([])` 3곳 삭제). 탭마다 자기 대화를 든다 |
| D13 | 열었을 때 | 마지막 대화가 12시간 안이면 이어서, 넘었으면 새 대화 + 빈 화면에 «최근 대화» 3개 |
| D14 | 문의·피드백 기록 | **이미 전체 동기화됨**(`GET /api/feedback/mine` 이 사용자 기준). 바꿀 것 없음 — 검증만 |
| D15 | 모바일 Cue 진입 | 머리줄 햄버거 **바로 옆**에 말풍선 아이콘 + «Cue» 글자. 빨강·별표 아님(햄버거와 같은 색). 누르면 드로어가 Cue 탭으로 열림(도움말·문의 탭 같이) |
| D16 | 중복 진입 정리 | 폰·태블릿: 메뉴 안 «검색 \| Cue» 줄에서 Cue 뺌(검색만), 우하단 떠 있는 버튼에서 Q helper 뺌(Q talk·Q note 는 그대로). 데스크탑은 그대로 |
| D17 | 검색창·메뉴 겹침 | Opus 제안 채택 — 검색을 열면 메뉴 닫음 + 폰·태블릿 검색 막 10070 → **10050**. 2026-10-19 «메뉴 위에» 는 폐기, 2026-10-18 «열린 메뉴가 맨 위» 로 돌아감 |

---

## 1. 대화 기록 저장

### 1-1. 대화 묶음 규칙

| 대화 종류(`kind`) | 묶는 열쇠 | 어디서 생기나 |
|---|---|---|
| `workspace` · surface `drawer` | 사용자 + 워크스페이스 · 대화 여러 개 | Q helper 드로어/팝아웃의 Cue 탭 · 검색창 Cue |
| `help` · surface `drawer` | 사용자만(`business_id` 는 항상 NULL) · 대화 여러 개 | 드로어/팝아웃의 도움말 탭 |
| `workspace` · surface `talk` / `mail` | 사용자 + 워크스페이스 + 그 대화방/메일 스레드 · **1개** | 채팅·메일 우측 패널(`CuePanelSection`) |

- 도움말 답에는 워크스페이스 자료가 실리지 않는다(서버 실측: qhelper 모드는 화면 경로 + 위키 글만). 그래서 워크스페이스가 달라도 같은 기록을 보여도 새지 않는다. **이 전제가 깨지면(도움말 답에 워크스페이스 자료를 싣게 되면) 이 설계를 다시 본다.**
- 게스트(공개 화면, `/help-public`)는 저장하지 않는다. 지금 그대로.
- 대화 제목 = 첫 질문의 앞 60자(줄바꿈·연속 공백은 한 칸). AI 로 제목을 짓지 않는다(비용). 제목 바꾸기 기능은 만들지 않는다.
- 패널에서 대상이 없을 때(`subjectId` 없음)는 저장하지 않는다(지금처럼 화면에만).

### 1-2. DB — 새 테이블 2개

**`cue_threads`** (모델 `models/CueThread.js`)

| 컬럼 | 형 | 설명 |
|---|---|---|
| id | BIGINT PK AI | |
| user_id | users.id 와 같은 형 · NOT NULL · FK ON DELETE CASCADE | 주인. 모든 조회의 첫 조건 |
| kind | ENUM('workspace','help') NOT NULL | |
| business_id | businesses.id 와 같은 형 · NULL · FK ON DELETE CASCADE | workspace 면 필수, help 면 **항상 NULL**(코드에서 강제) |
| surface | VARCHAR(16) NOT NULL DEFAULT 'drawer' | 'drawer' · 'talk' · 'mail' |
| subject_id | INT NULL | talk = 대화방 id · mail = 메일 스레드 id · drawer = NULL |
| title | VARCHAR(120) NOT NULL | |
| turn_count | INT NOT NULL DEFAULT 0 | |
| last_turn_at | DATETIME NOT NULL | 목록 정렬 |
| created_at / updated_at | DATETIME | |

- 인덱스: `idx_cue_threads_list (user_id, kind, business_id, surface, last_turn_at)` · `idx_cue_threads_biz (business_id)`(정리용)
- UNIQUE `uq_cue_threads_subject (user_id, business_id, surface, subject_id)` — 패널 대화 1개 보장. drawer 는 subject_id 가 NULL 이라 걸리지 않는다(MySQL 은 NULL 을 중복으로 보지 않음). 패널 대화는 «찾아서 없으면 만들기» 를 이 UNIQUE 충돌로 안전하게(충돌 나면 다시 찾기).

**`cue_turns`** (모델 `models/CueTurn.js`)

| 컬럼 | 형 | 설명 |
|---|---|---|
| id | BIGINT PK AI | |
| thread_id | BIGINT NOT NULL · FK ON DELETE CASCADE | |
| user_id | NOT NULL | 대화 주인 사본 — 조회마다 `user_id = 나` 를 턴에서도 건다 |
| business_id | NULL | 대화의 사본(정리·격리 검사용) |
| q | TEXT NOT NULL | 질문(서버가 자른 1000자) |
| a | MEDIUMTEXT NOT NULL | **최종 답**(`cls.answer` — 화면에 보인 그것) |
| sources | JSON NULL | `[{slug,title}]` |
| actions | JSON NULL | `[{proposal, status:'pending'|'done'|'dismissed', result?}]` 최대 3 |
| files | JSON NULL | `[{id,name}]` — 번호와 이름만. 파일 본문은 저장 안 함 |
| log_id | INT NULL | 도움말 피드백 대상(`help_question_logs.id`) |
| feedback | ENUM('helpful','not_helpful') NULL | 한 번만 |
| correction | ENUM('active','pending') NULL | 한 번만 |
| created_at | DATETIME NOT NULL | 카드 만료 기준 시각 |

- 인덱스: `idx_cue_turns_thread (thread_id, id)`
- 스키마 반영은 이 저장소 방식 그대로(`sync-database.js` · 멱등). `.claude/rules/db-schema.md` 테이블 목록, `docs/DATABASE_ERD.md`, `docs/SECURITY_DATA_INVENTORY_2026-12-14.md`(민감 정보 목록 — 답 본문에 워크스페이스 자료·개인 회의록 발췌가 들어간다)에 한 줄씩 더한다. 암호화 여부는 그 보안 설계의 분류를 따른다 — 이 문서가 새로 정하지 않는다.

### 1-3. 저장 시점 — `/api/cue/help` 한 곳 (서비스 `services/cueHistory.js` 신설)

요청 본문에 더하는 칸(전부 선택 — 옛 번들은 안 보내고, 그러면 **저장 안 함 = 지금 동작 그대로**):

| 칸 | 뜻 |
|---|---|
| `history_on: 1` | 새 화면이라는 표시. 이것이 있어야 저장한다 |
| `thread_id` | 이어 쓸 대화. 없으면 새 대화를 만든다 |
| `surface`, `subject_id` | 패널일 때만('talk'/'mail' + 그 id) |

서버 순서(답 `payload` 를 만들기 직전, `fallback` 이 아닐 때만):

1. 저장 조건: `history_on` · 로그인 사용자 · **대리 로그인 토큰이 아님** · (답이 있거나 카드가 있음). workspace 모드는 `workspaceBizId` 가 있어야 한다.
2. 대화 정하기
   - `thread_id` 가 오면: `user_id = 나` · `kind = 이번 모드` · (workspace 면 `business_id = workspaceBizId`) 가 **모두** 맞을 때만 쓴다. 하나라도 틀리면 그 번호는 버리고 **새 대화**를 만든다(남의 대화·다른 워크스페이스 대화에 절대 붙이지 않는다).
   - 패널(`surface` talk/mail): `subject_id` 가 서버가 **이미 권한 확인을 끝낸** `allowedConvId` / `allowedThreadId` 와 같을 때만 그 대상의 대화를 찾아 쓰거나 만든다. 다르면 저장하지 않는다(새 술어를 만들지 않는다 — /help 가 이미 한 확인을 그대로 쓴다).
3. 턴 1행 넣기 + 대화의 `turn_count`·`last_turn_at` 갱신(한 트랜잭션).
4. 응답(`payload`)에 `thread_id`, `turn_id`, 새로 만들었으면 `thread_title` 을 더한다. JSON 과 SSE `done` 이 같은 칸.
5. 저장이 실패해도 **답은 그대로 보낸다** — `payload.saved = false` + `console.warn`. 화면은 그 턴 아래 작은 회색 글 «이 답은 저장되지 못했어요» 를 보인다(조용히 넘어가지 않는다).
6. 저장 뒤 소켓 신호(§3).

저장하지 않는 것: 오류로 끝난 턴 · 사용자가 떠나 취소된 답(`sse.gone`) · 키 없음 안내(`fallback: true`) · 게스트.

### 1-4. 카드(실행 제안) 규칙

지금 `execute-action` 은 상태를 저장하지 않는다(권한은 실행 때 매번 다시 본다 — 그대로 둔다). 여기에 «어느 턴의 몇 번째 카드인가» 만 더한다.

- 요청 본문에 `turn_id`, `card_idx` 추가(선택 — 없으면 지금 동작 그대로).
- `turn_id` 가 오면 서버는:
  1. 트랜잭션 안에서 그 턴 행을 `SELECT … FOR UPDATE`(조건 `id`, `user_id = 나`). 없으면 404.
  2. workspace 대화면 `turn.business_id === 이번 요청의 businessId` 아니면 409 `card_other_workspace`.
  3. 그 카드의 `proposal.tool` 과 본문 `tool` 이 같아야 한다(아니면 400 `card_mismatch`). 값(params)은 사용자가 카드에서 고칠 수 있으므로 비교하지 않는다.
  4. 카드가 이미 `done` → 저장된 결과에 `replayed: true` 를 붙여 200. **실행하지 않는다.** `dismissed` → 409 `card_dismissed`.
  5. 만료: `now - turn.created_at` 이 24시간(위험 카드 `HIGH_TOOLS` 는 10분) 초과 → 410 `card_expired`.
  6. `executeTool` 실행 → 성공이면 카드 `status:'done'`, `result` 저장 후 커밋. 실패면 카드는 `pending` 그대로.
- 만료는 **오래된 제안을 실수로 누르는 것을 막는 편의 장치**이지 보안 경계가 아니다(경계는 실행 때의 권한 재확인 — 지금 그대로). 그래서 `turn_id` 없는 옛 번들 요청을 막지 않는다.
- 위험 카드의 자체 확인 절차(`docs/CUE_HIGH_ACTIONS_DESIGN.md`)는 손대지 않는다.
- 넘기기: `POST /api/cue/turns/:id/cards/:idx/dismiss` — `pending` 일 때만 `dismissed`.
- 턴을 읽어 줄 때 서버가 카드마다 `expired: true|false` 를 계산해 준다(판정은 서버 한 곳 `cueHistory.cardExpired`). 화면은 시계를 계산하지 않는다.
- 다음 질문에 싣는 앞 대화의 `actions`(실행 결과)는 지금 규칙 그대로(`done` · `replayed` 아님).

### 1-5. API

모두 `authenticateToken`. **모든 쿼리의 첫 조건은 `user_id = req.user.id`.** 대리 로그인 토큰이면 403 `history_private`. AI 에이전트(`services/agent/registry.js`)·API 토큰·관리자 화면에는 **노출하지 않는다.** 새 라우트 파일 `routes/cue_history.js`(`/api/cue` 아래 마운트 — 기존 `/api/cue/help` 등과 경로가 겹치지 않는다. 마운트 순서는 기존 cue 라우터 바로 옆).

| 메서드·경로 | 범위·권한 | 하는 일 |
|---|---|---|
| `GET /api/cue/threads?kind=workspace\|help&limit=30&before=<last_turn_at,id>` | workspace: `/help` 와 같은 `resolveBusinessId(req)`(stale 이면 409 그대로) · help: 워크스페이스를 보지 않는다 | surface='drawer' 만. `{id,title,last_turn_at,turn_count}` + 표준 pagination |
| `GET /api/cue/threads/:id/turns?limit=30&before=<turn id>` | 주인 + (workspace 면 **지금** 그 워크스페이스 접근 가능) | 턴(오래된→새 순) + `thread{ id, kind, business_id, title }` |
| `GET /api/cue/threads/by-subject?surface=talk\|mail&subject_id=N` | `resolveBusinessId` + 그 대상 접근 확인 | 패널 대화의 최근 30턴. 없으면 `data: null` |
| `PATCH /api/cue/turns/:id` `{feedback?}` `{correction?}` | 주인 | 비어 있을 때만 한 번 기록 |
| `POST /api/cue/turns/:id/cards/:idx/dismiss` | 주인 | 카드 넘김 |
| `DELETE /api/cue/threads/:id` | 주인 | 대화 삭제(턴 CASCADE) |
| `DELETE /api/cue/threads?kind=workspace\|help` | workspace: `resolveBusinessId` 의 그 워크스페이스 것만 · help: 내 도움말 전부 | 드로어 대화 전체 삭제(패널 대화 포함 — workspace 일 때) |

권한 세부:

- **«지금 그 워크스페이스 접근 가능»** = 화면 접근에 쓰는 기존 판정(`checkBusinessAccess` 가 쓰는 것 — 멤버는 `business_members.removed_at IS NULL`, 고객은 기존 고객 판정)을 **그대로 부른다.** 새 술어를 쓰지 않는다. 아니면 404(있는지도 알리지 않는다).
- 패널 대화 읽기는 대상 접근도 다시 본다 — talk: `canAccessConversation`(+`isPlatformConversation` 제외), mail: `accessibleAccountIds`. `/help` 와 같은 함수. 권한을 잃으면 404.
- id 로 여는 문(`/threads/:id/turns`)은 워크스페이스 계약 4번대로 헤더를 보지 않는다. 화면이 `thread.business_id` 를 지금 워크스페이스와 비교해 다르면 그리지 않고 새 대화로 돌아간다(§2-1).
- 고객(Client) 역할: 지금도 Cue 를 쓸 수 있으므로 같은 규칙으로 저장·조회한다(자기 것만).
- 감사 로그: 대화 내용은 감사 로그에 넣지 않는다(사적 기록). 삭제만 `cue.thread_delete` / `cue.thread_clear` 로 번호·개수만 남긴다.
- 응답 형식은 표준(`success/data/pagination`).

### 1-6. 정리·보관

| 때 | 하는 일 |
|---|---|
| 사용자가 지움 | 즉시 실제 삭제 |
| 멤버에서 빠짐 | 조회가 바로 막힘(§1-5). `removed_at` 이 30일 지난 (사용자, 워크스페이스) 의 workspace 대화를 기존 하루 정리 작업(`services/retentionPurge.js` 계열 — 새 cron 을 만들지 않는다)에서 삭제. 고객 역할처럼 `removed_at` 으로 판정할 수 없는 경우는 이 줄에서 지우지 않는다(아래 두 줄에서만) |
| 워크스페이스 삭제 | `services/workspacePurge.js` 의 삭제 목록에 `CueTurn`, `CueThread` 추가(+FK CASCADE 가 안전망) |
| 계정 탈퇴 | 탈퇴 유예 중에는 그대로 두고, **최종 삭제 단계**(`routes/account_deletion.js` 가 사용자 자료를 지우는 그 자리)에서 그 사용자의 두 테이블 전부 삭제(+FK CASCADE 안전망). 유예 중 복구하면 기록도 그대로 |
| 기간 만료 | 없음(지울 때까지) |

분석과의 경계: `cue_question_raw`(가명·30일·동의) 판정(2026-10-07 B5)은 **그대로**다. 이 기록은 «본인이 다시 보기» 만을 위한 것이고, 주제 분석·위키 개선·관리자 통계가 이 두 테이블을 읽지 않는다. 읽는 코드는 `routes/cue_history.js` · `services/cueHistory.js` · `routes/cue.js`(저장·카드) · 정리 3곳뿐이어야 한다.

---

## 2. 화면

### 2-1. 훅 `useCueChat` (동작 단일 원천 — 여기만 고친다)

- 옵션 추가: `history?: { kind: 'workspace'|'help'; surface?: 'drawer'|'talk'|'mail'; subjectId?: number|null }`. 없으면(게스트 등) 지금 동작 그대로.
- 상태 추가: `threadId`, `hasMore`, `loadingHistory`. 함수 추가: `openThread(id)`, `newThread()`, `loadOlder()`, `refresh()`(마지막 턴 번호 뒤만 다시 읽어 붙임), `removeThread(id)`.
- `submit`: 본문에 `history_on:1`, `thread_id`, (패널이면 `surface`,`subject_id`) 를 싣는다. 끝나면 `done` 의 `thread_id`·`turn_id` 를 턴에 적는다(`CueTurn` 에 `id?: number`, `saved?: boolean`, 카드에 `expired?: boolean`).
- **화면에 남기는 턴 수 제한(`prev.slice(-4)`)을 없앤다** — 불러온 턴은 다 보인다. 서버에 싣는 앞 대화는 그대로 `.slice(-4)`.
- 카드 실행·넘김·피드백·바로잡음: 기존 호출에 더해 `turn_id`/`card_idx` 를 싣거나 `PATCH`/`dismiss` 를 부른다. 턴에 `id` 가 없으면(저장 실패·게스트) 지금처럼 화면 상태만.
- 실행 응답 처리: 410 `card_expired` → 카드를 만료 표시로, `replayed` → 지금의 «이미 처리됨» 안내 그대로.
- 워크스페이스가 바뀌면(`kind:'workspace'`) 상태를 비우고 새 워크스페이스로 다시 연다. `openThread` 응답의 `thread.business_id` 가 지금 워크스페이스와 다르면 그리지 않고 `newThread()`.

### 2-2. 드로어·팝아웃 `CueHelpDrawer`

- **훅을 두 벌 쓴다** — Cue 탭용(`kind:'workspace'`)과 도움말 탭용(`kind:'help'`). 탭 버튼의 `setTurns([])` 3곳(612·617·631행 부근)을 지운다. 문의·피드백 탭이 쓰는 `setSubmitting` 은 도움말 쪽 훅 것을 그대로 쓴다(게스트 화면은 도움말 훅 하나만, `history` 없음).
  - 파일이 이미 1450줄이다. 기록 목록·머리 버튼은 새 파일 `components/Common/CueHistoryList.tsx` 로 만든다(커밋 훅의 큰 파일 래칫에 걸리지 않게).
- 열 때(탭마다 처음 한 번): `GET threads?kind=…&limit=3` → 맨 위 대화의 `last_turn_at` 이 12시간 안이면 그 대화를 열고(최근 30턴, 맨 아래로), 아니면 새 대화(빈 화면).
- 빈 화면: 지금의 인사·추천 질문 아래에 **«최근 대화»** 최대 3줄(제목 · 언제). 누르면 그 대화.
- 탭 줄 아래(또는 대화 영역 머리) 오른쪽에 아이콘 버튼 2개(36px, 폰 40px, `aria-label`·`title`): **[새 대화]** · **[지난 대화]**.
  - [지난 대화] → 같은 드로어 안에서 대화 영역이 목록으로 바뀐다(새 드로어·모달을 띄우지 않는다). 줄: 제목 · 마지막 시각 · 줄 끝 [지우기]. 30개씩 «더 보기». 맨 아래 «전체 지우기». 위에 [← 대화로].
  - 지우기·전체 지우기는 `ConfirmDialog`(window.confirm 금지). 지금 열려 있는 대화를 지우면 새 대화로.
- 대화 맨 위로 스크롤하면 `loadOlder()`(«이전 대화 더 보기» 버튼도 같이 — 스크롤 감지만 두지 않는다). 붙일 때 스크롤 위치 유지.
- 만료 카드: 버튼 대신 회색 한 줄 «오래된 제안이라 실행할 수 없어요. 다시 물어봐 주세요.» 실행된 카드는 지금의 완료 모양 + 열기 링크 그대로.
- 흘려받는 중에는 [새 대화]·[지난 대화]·탭 전환으로 그 턴을 버리지 않는다: 탭 전환은 허용(훅이 따로라 계속 흐른다), [새 대화]·대화 바꾸기는 `submitting` 동안 비활성.
- `/help-popout`(데스크탑 별도 창)은 같은 컴포넌트라 같이 된다.

### 2-3. 우측 패널 `CuePanelSection` · 검색창

- 패널: `history: { kind:'workspace', surface, subjectId }`. 대상이 바뀌면 메모리 캐시 것을 먼저 그리고(지금처럼 바로 보임) `by-subject` 로 읽어 **서버 것으로 덮는다.** 캐시는 «빨리 그리기» 용으로만 남는다. 패널에는 목록·새 대화 버튼을 넣지 않는다(그 방의 한 줄 대화).
- 검색창 Cue(`GlobalSearchModal`): `history: { kind:'workspace' }` 만 넘긴다 — 물을 때마다 새 드로어 대화로 저장되어 지난 대화 목록에 보인다. 검색창 화면 자체는 바꾸지 않는다.
- `VoiceCaptureSheet` 등 다른 사용처는 이번에 `history` 를 넘기지 않는다(지금 그대로).

### 2-4. 문구 (ko / en)

`wiki` 네임스페이스 `history.*`:

| 키 | ko | en |
|---|---|---|
| history.new | 새 대화 | New chat |
| history.list | 지난 대화 | Past chats |
| history.recent | 최근 대화 | Recent chats |
| history.back | 대화로 돌아가기 | Back to chat |
| history.empty | 아직 지난 대화가 없어요 | No past chats yet |
| history.more | 더 보기 | Show more |
| history.older | 이전 대화 더 보기 | Show earlier messages |
| history.delete | 지우기 | Delete |
| history.deleteTitle | 이 대화를 지울까요? | Delete this chat? |
| history.deleteBody | «{{title}}» 대화가 모든 기기에서 지워지고 되돌릴 수 없어요. | "{{title}}" will be removed from all your devices. This can't be undone. |
| history.clearAll | 전체 지우기 | Delete all |
| history.clearTitleCue | 이 워크스페이스의 Cue 대화를 모두 지울까요? | Delete all Cue chats in this workspace? |
| history.clearTitleHelp | 도움말 대화를 모두 지울까요? | Delete all help chats? |
| history.clearBody | 대화 {{count}}개가 모든 기기에서 지워지고 되돌릴 수 없어요. | {{count}} chats will be removed from all your devices. This can't be undone. |
| history.notSaved | 이 답은 저장되지 못했어요 | This answer couldn't be saved |
| history.cardExpired | 오래된 제안이라 실행할 수 없어요. 다시 물어봐 주세요. | This suggestion is too old to run. Please ask again. |
| history.loadFailed | 지난 대화를 불러오지 못했어요 | Couldn't load past chats |
| history.retry | 다시 시도 | Try again |
| history.onlyYou | 이 대화는 나만 볼 수 있어요 | Only you can see these chats |

(`history.onlyYou` 는 지난 대화 목록 맨 위 한 줄 안내.) `en` 의 `clearBody` 는 복수형 키(`_one`/`_other`)로.

`layout` 네임스페이스: `nav.cue` = «Cue» / "Cue". 버튼 `aria-label` 은 기존 `nav.askCue`(«Cue 에게 묻기»).

---

## 3. 기기 간 동기화

- 신호: `io.to('user:<id>').emit('cue:history_changed', { kind, business_id, thread_id, turn_id, change })` — `change` 는 `'turn' | 'card' | 'feedback' | 'deleted' | 'cleared'`. **내용은 싣지 않는다(번호만).** 받은 기기가 HTTP 로 다시 읽으므로 권한 확인이 매번 돈다.
- 보내는 때: 턴 저장 뒤 · 카드 실행/넘김 뒤 · 피드백/바로잡음 뒤 · 삭제/전체 삭제 뒤.
- 받는 쪽(훅 한 곳):
  - 내가 이미 가진 `turn_id` 의 `'turn'` 이면 무시(보낸 기기 자신).
  - 지금 열려 있는 대화면 `refresh()`(새 턴 붙이기) 또는 그 턴만 다시 읽기(`card`·`feedback`).
  - `deleted`/`cleared` 로 열린 대화가 사라졌으면 새 대화로.
  - `kind:'workspace'` 인데 `business_id` 가 지금 워크스페이스와 다르면 무시.
  - 내가 **흘려받는 중**이면 끝난 뒤에 처리한다(흐르는 글을 덮지 않는다).
  - 목록 화면이 열려 있으면 목록 첫 쪽 다시 읽기.
- 소켓이 끊겼을 때의 그물: 창 복귀(`visibilitychange` → visible) · 드로어/패널 열 때 · 소켓 재연결 때 `refresh()`.
- 다른 기기에서 흘리는 중인 답은 **보이지 않고, 끝나면 한 번에 나타난다**(결정 D10). 흘리던 기기를 새로고침하면: 서버가 끝까지 갔으면 저장돼 다시 보이고, 취소됐으면 그 턴은 없다.

---

## 4. 모바일 Cue 진입 (`MobileTopBar` · ≤1024)

- 자리: 햄버거 바로 오른쪽, 간격 4px. 로고(가운데 고정)·오른쪽 [메일][Q talk] 은 그대로.
- 모양: 말풍선 아이콘(메뉴 안 Cue 버튼과 같은 `TALK_BUBBLE_PATH`, 18px) + 글자 «Cue»(13px · 600). 색은 햄버거와 같은 머리줄 글자색. **빨강·별표·배지 없음.** 테두리 없는 버튼, 높이 44px(누르는 영역), 좌우 안쪽 8px → 폭 약 64px.
- 폭 계산(360px): 왼쪽 여백 16 + 햄버거 44 + 4 + Cue 64 = **128** < 로고 왼쪽 끝 140(=180−40). 여유 12px.
  **화면 폭 339px 이하에서는 글자를 숨기고 아이콘만(44px)** — 320px 에서 16+44+4+44 = 108 < 로고 왼쪽 120.
- 보이는 조건: 메뉴 안 «검색 | Cue» 줄과 같은 조건(`hasBiz('owner','member','client')`). 아니면 그리지 않는다.
- 동작: `launchDockTool('qhelper')` — **기존 단일 진입점 그대로.** 드로어가 Cue 탭으로 열리고(§2-2 의 이어 보기 규칙), 같은 드로어에 도움말·문의 탭. 이미 열려 있으면 닫는다(토글). 메뉴가 열려 있었다면 메뉴를 닫고 연다.
- `data-testid="topbar-cue"`. 크롬(MainLayout 아래)이므로 react-router 훅을 쓰지 않는다.
- 중복 정리(≤1024 만):
  - 메뉴 안 «검색 | Cue» 줄 → Cue 버튼·구분선을 숨기고 검색이 줄 전체. 데스크탑(>1024) 사이드바는 그대로.
  - 우하단 떠 있는 버튼(RightDock) 펼침 목록에서 Q helper 항목을 뺀다(Q talk·Q note 는 그대로). 구현 전에 «≤1024 에서 머리줄이 안 보이는 화면» 이 있는지 실측하고, 있으면 그 화면에서는 Q helper 를 남긴다(진입이 0 이 되는 화면을 만들지 않는다).

---

## 5. 검색창·메뉴 겹침 (≤1024)

판정: **Opus 제안이 맞다.** 2026-10-19 «검색을 메뉴 위에(10070)» 는 2026-10-18 에 박제한 «머리줄 햄버거가 눌리는 한, 열린 메뉴가 맨 위» 와 어긋나는 유일한 예외였고, 그 결과가 이번 신고다. 예외를 없앤다.

1. **검색을 여는 길을 한 함수로**(`openSearch()` in MainLayout): `setSidebarOpen(false)` 후 `setSearchOpen(true)`. 부르는 곳 전부(메뉴 안 검색칸 · ⌘K/Ctrl+K · 그 밖의 `setSearchOpen(true)`)를 이 함수로 바꾼다. (메뉴 안 Cue 버튼이 이미 쓰는 규칙과 같다.)
2. `GlobalSearchModal` 막의 ≤1024 z-index **10070 → 10050**. 다른 위로 뜨는 창(최고 9999·10000)보다는 위, 메뉴 막(10055)·열린 메뉴(10060)보다는 아래. 그 줄의 주석(«메뉴를 닫지 않고 그 위에 (2026-10-19)»)을 이 결정으로 고쳐 쓴다.
3. 결과: 검색 중 햄버거 → 메뉴가 검색창 **위로** 열린다 · 메뉴 바깥(막)을 누르면 메뉴만 닫히고 검색은 그대로 · 메뉴에서 다시 검색칸을 누르면 메뉴가 닫히고 검색창이 보인다.
4. 메뉴에 붙어 뜨는 알림·새 소식 드롭다운(10070)은 그대로.
5. 이 겹침을 보는 검사(e2e 에 10-19 동작을 기대하는 것이 있으면)는 같이 고친다 — 설계가 바뀌었으니 낡은 빨강을 남기지 않는다.

---

## 6. 단계 (커밋은 단계별)

| 단계 | 내용 | 비고 |
|---|---|---|
| 0 | §5 검색·메뉴 겹침 + §4 모바일 Cue 버튼·중복 정리 | 기록 저장과 무관 — 먼저 끝낼 수 있다. 화면 일(자체 검증) |
| 1 | 서버: 테이블 2개 · `cueHistory` 서비스 · `/help` 저장 · `routes/cue_history.js` · `execute-action` 카드 연결 · 소켓 신호 · 정리 3곳 | 실 HTTP 검증(§7-A·B) 통과 뒤 다음 단계 |
| 2 | 훅 + 드로어/팝아웃: 이어 보기 · 새 대화 · 지난 대화 · 지우기 · 탭 전환 유지 · 동기화 | ko/en 문구 동시 |
| 3 | 우측 패널 · 검색창 연결 | |
| 4 | 문서 갱신(db-schema · ERD · 민감 정보 목록) + **Fable 완료 검증 1회**(새 테이블·사적 기록·삭제·격리 = 되돌리기 어려운 변경) | 단계 1~3 을 묶어 한 번에 올린다(쪼개 올리지 않는다) |

운영 반영 전 확인 1건(개발은 막지 않음): 개인정보 처리방침·약관 문구에 «AI 대화 내용 보관(본인 열람용, 본인이 삭제할 때까지)» 이 들어 있는지 — 없으면 문구 추가가 배포에 같이 나가야 한다.

---

## 7. 검증 — 이것이 다 초록이면 «끝»

### A. 저장·조회 (실 HTTP, 포트 3003, 시험 계정)
1. owner(ws 6) 로 Cue 질문 → `done` 에 `thread_id`·`turn_id`. `GET threads?kind=workspace` 맨 위에 그 대화, `GET turns` 의 q·a 가 응답과 같다.
2. 같은 `thread_id` 로 한 번 더 → 같은 대화에 턴 2개, `turn_count=2`.
3. 도움말 질문 → `kind=help`, DB `business_id IS NULL`. ws 7 로 전환해 `GET threads?kind=help` → **같은 대화가 보인다.** `kind=workspace` 는 ws 7 것만(ws 6 대화 0건).
4. `history_on` 없이 질문(옛 번들 흉내) → 저장 0행, 응답은 종전과 같다.
5. 게스트 `/help-public` → 저장 0행.
6. 카드가 나오는 질문 → 카드 `pending` 저장 → `execute-action`(turn_id·card_idx) → 다시 읽으면 `done` + 결과. 같은 요청 한 번 더 → `replayed:true`, 만들어진 항목 수 그대로(중복 생성 0).
7. 두 요청을 동시에(Promise.all) → 만들어진 항목 1개.
8. 만료: 턴 `created_at` 을 25시간 전으로 바꾼 뒤 실행 → 410 `card_expired`, 읽기 응답 `expired:true`. 위험 카드는 11분 전으로 → 410.
9. 지우기 → 목록·턴 404, DB 0행. 전체 지우기 → 그 워크스페이스 것만 0, 다른 워크스페이스·도움말은 그대로.

### B. 격리 (대조군 포함)
1. member1 토큰으로 owner 의 `thread_id` 를 `GET turns` · `DELETE` · `/help` 의 `thread_id` 로 → 404 · 404 · **새 대화가 만들어지고 owner 대화의 턴 수는 그대로.**
2. owner 가 ws 6 대화 번호를 ws 7 창에서 `/help thread_id` 로 → 새 대화(ws 6 대화에 안 붙음).
3. 멤버 제거: member2 가 ws 6 에서 Cue 대화를 만든 뒤 `removed_at` 을 넣으면 → `GET turns` 404. `removed_at` 을 비우면 다시 200(**양성 대조군** — 차단이 그 조건 때문임을 증명). 31일 전으로 넣고 정리 작업 실행 → 0행.
4. 패널: 대화방 Cue 대화 저장 뒤 그 방 접근을 잃게 하면 `by-subject` 404. 본문 `subject_id` 를 화면 주소와 다르게 보내면 저장 0행.
5. 대리 로그인 토큰 → 조회 403 `history_private`, `/help` 는 답하되 저장 0행.
6. 고객(client) 계정: 자기 대화 저장·조회 200, 다른 사람 대화 404.
7. 워크스페이스 삭제(시험용 워크스페이스로 purge 실행) · 계정 최종 삭제 → 두 테이블 0행.
8. 코드 대조: `CueThread|CueTurn` 을 참조하는 파일이 §1-6 에 적은 곳뿐인지 grep(관리자·분석·에이전트 경로 0).
9. `node scripts/e2e/run.js --suite tenant` · `node scripts/guard-invariants.js` · `node scripts/health-check.js` · `npm run build`.

### C. 화면 (폰 360 · 태블릿 820 · 데스크탑 — 세 폭 모두)
1. Cue 에 2턴 → 도움말 탭 → Cue 탭: 2턴이 그대로. 새로고침 → 그대로. 드로어 닫았다 열기 → 그대로.
2. **두 기기**(브라우저 컨텍스트 2개, 같은 계정·같은 워크스페이스): A 에서 질문 → 답이 끝난 뒤 B 의 열린 드로어에 새로고침 없이 나타난다. B 에서 카드 실행 → A 의 카드가 완료로 바뀐다. A 에서 대화 삭제 → B 가 새 대화로.
3. B 의 소켓을 끊은 채 A 에서 질문 → B 창 복귀 때 나타난다.
4. A 가 흘려받는 동안 B 에는 미완성 글이 안 보인다.
5. 턴 35개 대화: 처음 30개, 위로 올리면 나머지 5개, 스크롤 위치 유지.
6. 12시간 넘은 대화만 있을 때: 빈 화면 + «최근 대화» 3줄, 눌러서 열림.
7. 워크스페이스 전환: Cue 탭은 새 워크스페이스 대화로 바뀌고 도움말 탭은 그대로.
8. 개인 > 문의·피드백 / 드로어 내 기록: ws 6 에서 남긴 문의가 ws 7 에서도 보인다(D14 — 바꾼 것 없음, 확인만).
9. 문구: `guard-invariants --category=i18n` · `--category=parity` 통과, 영어로 바꿔 전 문구 확인.

### D. 모바일 진입·겹침 (≤1024)
1. 360·320·820 폭에서 Cue 버튼과 로고의 사각형이 안 겹친다(좌표 측정) + `elementFromPoint` 로 버튼 가운데가 그 버튼이다. 320 에서는 글자 숨김.
2. Cue 버튼 → 드로어가 Cue 탭으로 열리고 도움말·문의 탭이 보인다. 다시 누르면 닫힌다.
3. ≤1024: 메뉴 안에 Cue 버튼 없음 · 떠 있는 버튼 목록에 Q helper 없음. >1024: 둘 다 그대로.
4. 메뉴 → 검색칸: 메뉴가 닫히고 검색창만 보인다.
5. 검색 중 햄버거: `elementFromPoint`(메뉴 영역 한 점)가 메뉴 요소다(= 검색창 위) + 스크린샷. 막을 누르면 메뉴만 닫히고 검색창·입력한 글자가 남는다.
6. **양성 대조군**: z-index 를 10070 으로 되돌리면 5번 검사가 빨강이 되는지 한 번 확인.
7. 데스크탑(>1024) 검색창은 변화 없음(z 1100).
