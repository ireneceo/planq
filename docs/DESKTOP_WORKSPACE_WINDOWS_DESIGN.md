# 데스크탑 앱 — 워크스페이스별 창 따로 열어 두기 (설계 검토)

> Irene 2026-12-21: *"데스크탑앱에서 워크스페이스별로 따로 열어둘 수 있으면 좋겠어. 계속 왔다갔다 하는 거 불편해. 검토해줘. fable"*
> [Fable] 설계 검토 — VERDICT: DESIGN-READY (방 c342d803).
> **결정(2026-12-21 Irene «이거 그냥 하지 말까?» → «권고대로»): A 전용 창은 보류 · B 단축키 빠른 전환만 만든다(D73).** 아래 A 설계는 나중에 다시 꺼낼 때를 위해 남긴다.
>
> **B 구현** — 데스크탑 앱 메인 창에서 Ctrl+1~9(맥 ⌘1~9) = 사이드바 워크스페이스 목록 순서로 진짜 전환(스위처와 같은 함수 `hooks/useWorkspaceSwitchTo` — 마지막에 보던 화면으로). 판정 `hooks/useWorkspaceShortcut`(`isDesktopApp` ∧ 팝아웃 아님 ∧ 고정 창 아님) · 스위처 목록 옆에 «Ctrl+1»/«⌘1» 표시 · 입력칸 안에서도 됨 · 한글 조합 중·길게 누름 무시. 브라우저는 Ctrl+숫자가 브라우저 탭 이동이라 끔. 웹 배포만으로 지금 깔린 앱에 반영. 회귀 `--suite desktopws`(W1~W4 + 보통 크롬 대조군 W′).

## 코드로 확인한 사실
- 껍데기는 같은 출처 `window.open` 을 새 창으로 띄운다(`desktop/src/main.js` `setWindowOpenHandler`). 창 자리는 `-popout` 경로만 기억(`popoutKey`).
- OS 알림·배지·단축키 바꾸기는 `event.sender === mainWin.webContents` 일 때만 받는다. `planq://` 링크도 메인 창으로만.
- 소켓은 내가 속한 **모든** 워크스페이스 방에 들어간다(`dev-backend/server.js:162`) — 메인 창 하나가 전 워크스페이스 알림을 이미 받는다.
- 서버 고정 길은 완성돼 있다: `/api/auth/me?view_ws=N&view_scope=tab` + `X-Workspace-Pinned: 1` → `workspaceContext.adoptPinned` 가 전환과 같은 술어(`canEnter`)로 요청마다 확인 · 사칭 중 거절.
- 지금 데스크탑에서 못 쓰는 까닭은 화면 두 곳: `seedTabPinFromBootUrl` 이 앱 표면이면 고정을 지우고, `AuthContext.fetchMe` 가 «고정 = 정본» 이면 고정을 푼다.
- 탭은 이미 워크스페이스별로 저장·복원된다(`stores/tabStore.ts`).

## 선택지
| | 경험 | 비용 | 위험 |
|---|---|---|---|
| **A 새 창으로 열기(창마다 워크스페이스 고정)** — 권고 | 스위처 «새 창으로 열기» → 그 워크스페이스 전용 창. 메인에서 바꿔도 그대로. 창 위에 이름 띠 | 1단계 웹 배포만(옛 껍데기도 됨) · 2단계 새 설치본 | 창당 메모리 수백 MB(미실측) · 워크스페이스 계약 예외 3번째 |
| B 전환만 빠르게(Ctrl/Cmd+1~9) | 여전히 한 번에 하나 | 웹만 | 요청을 못 채움 — A 의 덤 |
| C 창마다 Electron 세션 분리 | 창마다 로그인 따로 | 새 설치본 필수 | 로그인·토큰·알림·업데이트 다 갈라짐 — 과함, 권하지 않음 |
| D 브라우저 탭 안내 | 앱 밖 | 0 | 알림·핀 없음 — 요청과 다름 |

권고 까닭: 서버 권한 길이 이미 검증돼 **새 접근 권한 0** · 1단계가 웹만이라 지금 깔린 앱(맥 1.2.2·윈도우)에서 바로 됨 · 알림·배지 주인을 안 바꿔도 됨.

## 설계 (A)
**고정 판정 — `dev-frontend/src/utils/popout.ts` 한 곳**
- 고정 종류 `'window'` 추가: `getPinKind(): 'mail' | 'tab' | 'window'`.
- `openWorkspaceWindow(bizId)` = `window.open('/dashboard?ws=N&wswin=1', 'pqws-N')`. 이름은 `pq-` 로 시작 금지(`hasPopoutName` 이 팝아웃으로 찍음). 같은 이름이면 열린 창이 앞으로.
- `seedTabPinFromBootUrl`: 데스크탑 앱 + `window.name === 'pqws-N'` + 주소 `ws` 일치일 때만 `pq_win_ws`(sessionStorage). 메인 창은 이름이 없어 고정 안 됨. 폰 앱·PWA 종전대로 제외. «앱 표면이면 지움» 은 `pq_tab_ws` 에만.
- 그 창에서 연 팝아웃은 sessionStorage 복사로 고정을 물려받는다.
- `AuthContext.fetchMe` 의 «정본과 같으면 풀기» 는 `'tab'` 에만.
- 서버 변경 0 (`view_scope=tab` 그대로).

**창 안 전환** — «이 창만 바꾸기»(`repinTab` 같은 길, 창 이름도 새 번호). 진짜 전환은 메인 창에서만. `switchWorkspace` 의 «탭 고정이면 풀고 진짜 전환» 은 `'window'` 에 타지 않게. `PinnedTabBand` 에 창 고정 문구(«이 창은 ○○ 전용», ko/en).

**탭 저장** — 고정 창은 `tabStore` `LAST_SCOPE_KEY` 를 쓰지 않는다(다음 실행 때 메인이 엉뚱한 탭을 씨앗으로 읽음).

**주인(안 바꿈)** — OS 알림·배지·트레이·`planq://`·빠른 추가·전역 단축키 = 메인 창·정본 그대로. 고정 창은 OS 알림 안 쏨(main 이 이미 거절), 창 안 토스터는 유지. 1단계 알림 누름 = 메인 창이 감(지금과 같음).

**나가는 경우** — 멤버 해제·삭제: `workspace:left` → `/me` 403 `view_ws_denied` → 창 고정이면 «더 볼 수 없습니다» 보이고 창 닫기(정본으로 끌고 가지 않음). 로그아웃·계정 전환: 고정 창 닫기. 사칭 중: 메뉴 숨김.

**2단계(새 설치본)** — `main.js` 가 `frameName` `pqws-N` 을 읽어 ① 자리 기억(`__ws:N`) ② 재시작 때 열려 있던 창 복원 ③ 알림 누름·`planq://open` 을 그 워크스페이스 창으로. 능력 표식 `--planq-ws-windows` → `capabilities.wsWindows`. 옛 껍데기는 1단계 동작.

**바꾸지 말 것** — `adoptPinned`·`canEnter`·`requestScope` 409·정본 전파·`openLink.js` 판정·메인 창 전용 IPC 검사 · partition 도입 금지 · 폰 앱·PWA «진짜 전환».

**되돌리기 어려운 점** — ① `.claude/rules/workspace.md` 3항 예외 셋 + `docs/DECISIONS.md` 12-15 «데스크탑 앱은 그대로» → «메인 창은 그대로, 전용 창만 고정» (같은 커밋) ② 창 이름 `pqws-N`·키 `pq_win_ws` 는 2단계 껍데기 계약 ③ `seedTabPinFromBootUrl`·`fetchMe` 는 범위 판정 → 완료 검증 Fable 게이트.

**시험** — `--suite desktop` W1 새 창 N·메인 정본 불변 · W2 메인 A→B→A 뒤 창 그대로 · W3 창에서 쓴 것이 N 에만 · W4 창 팝아웃도 N · W5 멤버 해제 → 닫힘 · W6 로그아웃 → 닫힘 · W7 OS 알림·배지 메인만 · W8 재실행 뒤 메인 탭 = 정본 것 · 대조군 W1′ 메인에 `?ws=` = 진짜 전환. `--suite wstab`·`wssync` 그대로 통과. 좁은 창 띠 · 창 2개 메모리 실측.

## Irene 결정 (Fable 권고)
1. 앱을 다시 켜면 열어 둔 워크스페이스 창도 다시 뜨게 — 권고 예, 2단계(새 설치본)에서.
2. 독·작업표시줄 배지 — 권고 지금처럼 메인 창 워크스페이스 것만(합산은 `badges.md` 계약 → 따로 설계).
