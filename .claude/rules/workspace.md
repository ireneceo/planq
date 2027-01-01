---
paths:
  - "dev-backend/routes/**"
  - "dev-backend/services/**"
  - "dev-backend/middleware/**"
  - "dev-frontend/src/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 워크스페이스 단일 정본 계약

## 워크스페이스 단일 정본 계약 — 한 창에는 한 워크스페이스 (2026-09-11 박제)

> Irene: *"모든 페이지가 하나의 워크스페이스로만 연결되어야지."* · *"절대 데이터 새면 안돼."*
> 설계 정본: `docs/WORKSPACE_SCOPE_DESIGN.md` (v2)

1. **워크스페이스는 기기마다 따로 기억한다** (2026-12-24 Irene «권고대로» — 옛 Q4 «모든 기기 같이» 를 바꿈 · 설계 `docs/WORKSPACE_PER_DEVICE_DESIGN.md`).
   기기 값 = `localStorage pq_device_ws:<계정>`(`utils/popout` 함수로만 읽고 쓴다). 창의 범위 = 그 창의 `X-Workspace-Id` + `X-Workspace-Pinned: 1`.
   초대 수락·생성처럼 새로 착지하는 길은 이동 직전 `workspaceSync.landOnWorkspace` 를 부른다. 회귀 `--suite wsdevice` · `dev-backend/scripts/check-device-workspace.js`.
   **정본 `users.active_business_id` 는 «마지막에 고른 곳»**(새 기기의 첫 착지)이고 범위가 아니다 —
   서버 `services/workspaceMembership.pickActiveBusinessId`(자가치유는 `routes/auth.js getUserWithBusiness`)가 NULL·비멤버 값을 멱등으로 바로잡는다.
2. **서버는 범위를 추측하지 않는다.** `business_id` 가 없으면 첫 소속으로 떨어뜨리지 말고 400/403.
   `req.user.active_business_id` 를 읽는 새 코드는 가드 `--category=wsscope` 래칫이 막는다.
   ★ **창은 자기 워크스페이스를 `X-Workspace-Id` 로 싣는다** (2026-09-11 단계 3~5 — `apiFetch`·`apiUpload`, 같은 출처만).
   범위 인자가 없는 라우트는 `middleware/workspaceContext.requestScope(req, 명시값)` **한 함수**로 채운다:
   명시값 → 헤더==정본 → 헤더≠정본이어도 창이 밝혔고(`X-Workspace-Pinned`) 들어갈 수 있으면 헤더 → 아니면 409 `workspace_stale` → 헤더 없음은 **정하지 않는다**(400 · 합산 라우트는 내 소속 합산).
   엔티티 id 라우트·`/api/auth/*` 는 헤더를 보지 않는다(보류 창의 편집 보호). 정본으로 채우던 옛 번들 호환은 2026-12-24 에 지웠다 — 되살리지 않는다(다른 기기가 고른 곳의 데이터가 담긴다).
   `req.workspaceCanonical` 을 판정 모듈 밖에서 읽는 것도 가드가 막는다.
   명시값≠헤더(Q3 mismatch)는 **관찰만** 한다(`[wsctx] mismatch`) — 목록·집계 분류 전에 막으면 의도된 교차 조회가 깨진다.
3. **전환은 같은 기기의 모든 창에 전파된다**(다른 기기는 따라가지 않는다 · 소켓 `workspace:switched` 없음) — `WorkspaceSyncGuard` 는 **App 루트 한 곳**(ModeGate 옆). ShellApp·ChromeOverlays
   어느 한 트리에만 두면 데스크탑 메인 창(TabAppShell)에서 안 돈다(2026-09-11 실측). 회귀: `--suite wssync`.
   ★ **예외 둘 ① — 메일 팝아웃(`/mail-popout`)은 연 워크스페이스에 고정된다** (2026-11-17, Irene «권고대로» · Fable 설계 2단계).
   > Irene: *"다른 창이랑 옆에 두고 봐야 하는 일이 자꾸 생기는데 … 워크스페이스 바뀌어도 모두 연동 안되는 건 어려울까?"*
   - 판정·저장은 `utils/popout.getPinnedWorkspace` **한 곳**(창의 sessionStorage + 주소 `?ws=`, **경로가 /mail-popout 일 때만** — window.open 이
     sessionStorage 를 복사하므로 이 창이 연 다른 창이 고정을 물려받지 않게). 창 안 전환은 `switchPinnedWorkspace`(이 창만 다시 부팅, 정본 불변).
   - 서버는 정본을 바꾸지 않는다 — `GET /api/auth/me?view_ws=N` 이 그 워크스페이스의 **직원 멤버(대표·관리자·멤버)** 일 때만 그 범위로 답하고
     (`routes/auth.js getUserWithBusiness` opts.viewBusinessId), 아니면 403 `view_ws_denied` → 창이 고정을 풀고 정본으로(`AuthContext.fetchMe`).
   - 고정 창은 다른 창 전환(①②)·409 stale(④)을 따르지 않는다. 삭제(⑥)·내보내짐(소켓 `workspace:left`)·창 복귀(30초)는 /me 로 다시 확인한다.
   - 고정 창은 요청마다 `X-Workspace-Pinned: 1` 을 싣고, 서버(`middleware/workspaceContext.adoptPinned`)가 **전환과 같은 술어**(`services/workspaceMembership.canEnter`)로
     확인되면 범위 없는 라우트도 그 워크스페이스로 답한다(2026-12-15부터). 확인 실패·플래그 없음은 종전대로 409(닫힌 쪽). 2026-12-24부터 고정 창이 아닌 보통 창도 같은 플래그를 싣는다(기기 값).
   ★ **예외 둘 ② — 브라우저 탭으로 연 다른 워크스페이스 링크(`?ws=`)는 그 탭만 고정된다** (2026-12-15, Irene «다른 워크스페이스 링크는 그 브라우저 탭에서만 보고 데스크탑 앱은 건드리지 않기» → «권고대로» · Fable 설계 DESIGN-READY).
   > Irene: *"다른 워크스페이스 고객이 우리 문서 url이나 뭐든 받으면 웹으로 열리는 거 맞지? 링크로 접속하면 데스크탑에서는 이동 안하는게 맞지 않아?"*
   - 옛 동작: 브라우저가 링크의 워크스페이스로 **정본을 전환** → 소켓 `workspace:switched` → 데스크탑 앱·다른 창이 통째로 그 워크스페이스로 다시 떴다(고객으로 속한 곳도).
   - 판정·저장은 `utils/popout` 한 곳 — 부팅 때 한 번 `seedTabPinFromBootUrl`(main.tsx · 키 `pq_tab_ws` · 탭 sessionStorage) · `getPinKind()` 'mail'|'tab' · `repinTab` · `clearTabPin`. 새로고침·탭 안 이동은 유지, 새 탭은 이 기기의 워크스페이스.
   - **앱 표면(`isAppSurface` — 데스크탑 앱·폰 앱·설치형 PWA)과 앱 안에서 누른 것(토스터·종·스위처·전환해서 열기)은 종전대로 진짜 전환.** ModeGate·LoginPage 는 브라우저 탭에서 `enterWorkspaceLink` 를 부르지 않는다.
   - 서버는 정본을 바꾸지 않는다 — `/api/auth/me?view_ws=N&view_scope=tab`(고객 포함 · 사칭 거절) + 위 `X-Workspace-Pinned` 수락. 새 접근 권한 0(전환해서 할 수 있는 것과 같다).
   - 고정 탭 안 `switchWorkspace` 는 고정을 풀고 진짜 전환 · 스위처의 «지금» 은 이 탭의 워크스페이스(`user.view_pinned`) · 아래 띠 `PinnedTabBand`(App 루트)에 [이 워크스페이스로 전환]/[내 워크스페이스로 돌아가기](= 이 기기의 워크스페이스) · 고정 탭은 «데스크탑 앱에서 열기» 띠를 내지 않는다(`desktopHandoff.handoffTarget`).
   - 남는 것(의도): 일반 브라우저 탭에서 누른 웹 푸시도 탭 고정 · 브라우저 탭 안 토스터 «전환해서 열기» 는 진짜 전환(같은 브라우저의 창만 따라감 — 데스크탑 앱은 그대로, 2026-12-24).
   - **다른 팝아웃(업무·대화·노트)은 종전대로 같이 바뀐다.** 넓힐지는 써 보고 Irene 이 정한다. 새로 넓힐 때 위 판정 함수의 경로 조건만 늘리지 말고 그 화면의 범위 없는 호출부터 0 으로.
4. **id 로 여는 상세는 항목의 워크스페이스를 확인한다.** 엔티티 라우트는 항목 자기 워크스페이스 권한만 보므로(설계 C3)
   화면이 막는다 — `utils/workspaceMatch.isOtherWorkspace` + `DetailFallback status="other_workspace" businessId=…`
   (내용은 그리지 않고 전환 안내만). 새 상세 화면도 같은 두 줄을 넣는다.
   ★ **문이 두 종류다 (2026-09-11 2차).** URL 에 워크스페이스가 **없는** 문(`/api/tasks/:id`·`/api/posts/:id`)은 남의 내용을 200 으로 준다 → 위 두 줄.
   URL 에 **현재 워크스페이스를 넣는** 문(캘린더·메일·Q info·파일·청구·고객)은 새지 않는 대신 **404** 라 "찾을 수 없음"(또는 침묵)이 된다 →
   404 를 받으면 `findOtherWorkspaceOf(kind, id, 현재)` 로 **서버 한 곳**(`GET /api/entity-workspace/:kind/:id` — 멤버 이상·business_id 만·그 외 전부 404)에 묻는다.
   목록에서 골라 여는 화면은 `hooks/useDirectDetail` + `components/Common/DetailFallbackDrawer` 한 벌로(베끼지 않는다). 회귀: `--suite detailopen` 3폭.
5. **워크스페이스 간 전환은 보던 경로를 새 범위 탭에 싣지 않는다**(`tabStore.setTabScope`). 키가 갈려도 **내용**이 섞이면 누수다.
6. **격리 점검은 두 축으로 나눠 판정한다** — ①비소속자(남의 워크스페이스, 403) ②같은 사람의 다른 워크스페이스 섞임(화면).
   200 을 곧 누수로 단정하지 말고 응답 id 를 DB 와 대조한다(today-review 비소속 200 은 빈 응답이었다).
7. **알림(종)은 현재 워크스페이스 + 플랫폼 공지만** (Q7, 2026-09-11) — `/api/notifications{,/unread-count,/read-all}?business_id=` 세 라우트가
   `notificationScope` **한 함수**를 쓴다(수와 목록이 갈라지지 않게). 인자가 없으면 **플랫폼 공지만** — 가장 좁은 쪽으로 떨어진다.
   화면은 `hooks/useNotifications` 한 곳에서 범위를 붙인다.
   ★ **도착 카드(토스터)는 범위가 아니다** (2026-10-23, Irene «데스크탑앱에는 안 왔어 … 지금 보는 워크스페이스가 아닌 경우만 표시») —
   내가 멤버인 다른 워크스페이스의 `notification:new` 도 띄우고(채팅류 포함 — 그 대화방엔 join 안 해 두 번이 안 된다) 제목 위에 워크스페이스 이름,
   누르면 `utils/workspaceLink.enterWorkspaceLink` 로 전환해 연다. 종 목록·숫자는 그대로 현재 범위.
   ★ 모두 읽음 소켓은 범위를 싣는다 — 받는 창은 0 으로 덮지 말고 자기 범위로 다시 센다.

### 같은 날 박제한 술어 단일 원천
- **컨펌 단계** — `services/reviewStage.js stageWhere/inStage/stageOf` · `utils/reviewStage.ts inReviewStage`.
  외부컨펌(external_review)은 **단계 표시**이고 리스트업 조건을 바꾸지 않는다(직전 상태 `hold_prev_status` 로 판정).
  `status IN ('reviewing','revision_requested')` 를 손으로 새로 쓰지 않는다 — 7곳 복사본이 외부컨펌에서 전부 사라졌다.
- **검색 강조** — `utils/searchMatch`(FE)·`dev-backend/utils/searchMatch.js`(BE)가 같은 규칙(NFC·공백무시·토큰 ≤4).
  결과 행은 `HighlightText`, 행에 안 보이는 칸에서 맞았으면 `MatchReason`. 서버 `match.snippet` 에 본문 원문·secret 값 금지.
- **새 소식 읽음** — `whats_new_reads`(개별) + `users.whats_new_seen_at`(모두 읽음). 드롭다운을 **여는 것만으로는 읽음이 아니다**.

---

### 워크스페이스 삭제 (2026-10-29 · 설계 `docs/WORKSPACE_DELETION_DESIGN.md` · Fable 설계 판정)
- 대표(owner_id)만 · 비밀번호 + 이름 입력 · soft(`deleted_at`) + 30일 `purge_after` → `services/workspacePurge` 가 파일·연결·고객 연락처 정리(행·청구·감사는 남김).
- **사유가 갈린다** — `deletion_reason` `account_deletion`(계정 탈퇴 동반) / `owner_request`(대표 삭제). 복구 문은 각자 자기 사유만 되살린다.
- **cron 은 지운 워크스페이스를 건너뛴다** — `services/workspaceAlive`(filterAliveRows·aliveBusinessWhere). server.js 가 부르는 새 서비스가 여러 행을 고르면 그 술어를 쓰거나 `// cronalive-exempt: 이유` — 가드 `--category=cronalive`(HARD).
- 삭제·복구는 `middleware/workspaceAlive.invalidate()` 를 부른다(30초 캐시). 열린 창은 소켓 `workspace:deleted` + 404 `workspace_deleted`(business_id 동봉) 두 길로 옮긴다(`WorkspaceSyncGuard` ⑥).

### 가입 = 계정만 · 워크스페이스를 만드는 문은 하나 (2026-11-06 · 설계 `docs/SIGNUP_START_JOIN_DESIGN.md` · Fable DESIGN-READY)
> Irene: *"우린 무료가 아닌데 모르는 새 그냥 만들어지면 안되잖아."*
- 가입(비밀번호·구글·애플·계정 추가)은 **User 만** 만든다. 워크스페이스는 `POST /api/businesses` → **`services/workspaceCreate.createWorkspace` 한 문**(체험 필드 `newTrialBusinessFields` 도 여기만). 가입에 다시 생성 코드를 넣지 않는다.
- 0개 계정의 착지는 **«시작하기» `/welcome`** — 판정 `utils/welcomeGate`(ProtectedRoute 리다이렉트 · ModeGate 는 0개면 탭 셸로 안 간다). 열리는 곳: /welcome·/profile·/invite·/oauth·/verify-email·/notifications·/guide. 스위처 «새로 만들기» 도 `/welcome?from=switcher`.
- 받은 초대 `GET /api/me/invites`(이메일 인증 뒤에만 · 토큰·이메일 없는 화이트리스트) · 수락 `POST /api/me/invites/:type/:id/accept`(서버가 토큰을 찾아 `acceptInvite` 한 함수).

