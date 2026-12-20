# Cue 에이전트 5단계 — 연결 프로그램(트리거 b) · Mac 먼저 — 설계 초안

작성 2026-12-20 · [Opus] 초안 → [Fable] 설계 검토 1회 예정 · 브랜치 `feature/cue-agent`
근거: 기획안 `CUE_AGENT_PLAN.md` 8장 5단계(«버튼 시작, 오프라인, 중지 테스트 통과. 이 단계 전에 Anthropic 서면 확인 요청») ·
0단계 설계 `CUE_AGENT_DESIGN.md` §0-7·§3-1(트리거 b 요건)·§5(별도 패키지·채널)·Q-D·Q-13·Q-18 · 3단계 이월 «반복 확인(루틴 하루 2회)».
진행 규칙: 5단계는 Irene 확인(12-20 «권고대로» — 3·4단계 main 합침 뒤 5단계 설계 시작).

## 0. 한눈에
1. **연결 프로그램은 PlanQ 자료를 한 글자도 읽지 않는다.** 하는 일은 둘뿐이다 — ① PlanQ 에서 «할 일이 있다» 신호만 받는다(내용 없음) ② 그때 직원 PC 의 **공식 Claude Code 를 수정 없이** Cue 연결만 실어 실행한다. 일감 내용·승인·결과는 지금까지처럼 Claude Code ↔ PlanQ MCP(Cue 전용 연결) 한 길로만 오간다.
2. **AI 로그인·토큰을 만지지 않는다.** Claude Code 로그인은 직원이 Anthropic 화면에서 직접 한다. 프로그램은 «로그인 안 됨» 을 알아채 안내만 한다(기획안 원칙 2).
3. **서버는 여전히 AI 를 부르지 않는다.** 버튼은 «PC 에 신호» 이고, PC 가 꺼져 있으면 «PC 꺼짐 · 켜지면 처리» 로 남는다.
4. **신호 열쇠(프로그램 토큰)는 깨우기·중지·생존 신호만 된다.** 읽기·쓰기 도구를 부를 수 없다(MCP 가 받지 않음).
5. **PC 파일·명령 실행은 끈다(1차).** Claude Code 를 Cue MCP 도구만 허용하고 Bash·파일 읽기/쓰기·웹은 막아 실행한다. PC 안 작업은 6단계(별도 승인).
6. **반복 확인(하루 N회)은 여기서 켠다.** 시각 판정은 서버, 실행은 PC — 꺼져 있던 시간의 회차는 몰아서 돌리지 않고 다음 회차 하나만.

## 1. 흐름

```
[PlanQ 화면] «이 PC 에서 시작» 짝짓기 코드(6자리·10분)
      │  직원이 연결 프로그램에 코드 입력
      ▼
[연결 프로그램] POST /api/cue-agent/launcher/pair {code, platform, app_version}
      │  ← launcher_token (한 번만 보임 · 서버엔 해시만)
      ▼
[연결 프로그램] GET /launcher/wait (긴 대기 50초, 반복)  ──►  {wake:false} | {wake:true, reason:'job'|'routine'|'button'} | {stop:true}
      │  wake 면
      ▼
[연결 프로그램] claude -p "<고정 지시문>" --mcp-config <cue-only.json> --strict-mcp-config
                 --allowedTools "mcp__planq-cue__*" --disallowedTools Bash Edit Write Read WebFetch WebSearch …
                 (작업 폴더 = 빈 전용 폴더 · 출력은 화면에만, 서버로 보내지 않음)
      │  Claude Code 가 PlanQ MCP(Cue 연결, OAuth 는 Claude Code 가 직접)로 cue_claim_job … 처리
      ▼
[연결 프로그램] 프로세스 끝 → POST /launcher/ran {exit_code, duration_s}  (내용 없음)
```

- **고정 지시문**은 프로그램 안 상수 «PlanQ Cue 대기열을 확인하고 처리해. 일감이 없으면 끝내.» 하나. 서버가 지시문을 내려보내지 않는다(서버 글이 PC 의 AI 지시가 되는 길을 만들지 않는다).
- **한 번에 하나** — 실행 중이면 새 wake 를 받아도 새로 띄우지 않는다(끝난 뒤 다시 wait).

## 2. 서버 (꺼진 채 · 브랜치)

### 2-1. 표 — 새 표 1개(10번째) `cue_agent_launchers`
| 칸 | 뜻 |
|---|---|
| id · business_id · user_id | 주인(워크스페이스 1곳) |
| device_id | 짝지은 Cue 연결 기기(`cue_agent_devices`) — NULL 허용(짝지은 뒤 그 PC 의 Claude Code 가 `cue_register_device(trigger_kind='launcher')` 하면 서버가 같은 사람·같은 워크스페이스의 가장 최근 launcher 기기로 묶는다 · 2-4) |
| token_hash | sha256(launcher_token) · 평문 저장 안 함 |
| pair_code_hash · pair_expires_at | 짝짓기 코드(6자리) 해시 · 10분 |
| platform · app_version · label | 표시용 |
| wake_pending_at · wake_reason | 깨울 일이 있음(버튼·새 일감·회차) — wait 가 한 번 내주면 비움 |
| stop_requested_at | PlanQ 쪽 중지 — wait 가 {stop:true} 로 내줌 |
| last_wait_at | 생존(대기 연결) — 90초 넘게 없으면 «꺼짐» |
| revoked_at | 짝 해제·연결 끊기·멤버 해제·워크스페이스 삭제·탈퇴 훅(1단계 숙제와 같은 자리) |

기존 표는 칸도 행도 안 쓴다(원칙 그대로). `migrate-cue-agent.js` 에 한 표 더 · `rollback-cue-agent.js` 에도.

### 2-2. 새 문 (`routes/cue_agent_launcher.js` · 마운트는 `/api/cue-agent` 앞쪽 · 전부 플래그 OFF 면 404)
| 문 | 인증 | 하는 일 |
|---|---|---|
| `POST /:businessId/launcher/pair-code` | 사람 JWT(직원·사칭 403) | 코드 발급(사람당 살아 있는 코드 1개 · 다시 누르면 바뀜) · 응답에 코드 평문(이때만) |
| `POST /launcher/pair` | 없음(코드가 열쇠) · IP+코드 rate-limit 5회/10분 | 코드 맞으면 launcher_token 발급(32바이트) · 코드 즉시 소비 · 감사 `agent.cue_launcher_paired` |
| `GET /launcher/wait` | `Authorization: Launcher <token>` | 최대 50초 대기 → `{wake,reason}`/`{stop}`/`{wake:false}` · last_wait_at 갱신 · **일감 내용·제목·개수 없음** |
| `POST /launcher/ran` | 〃 | `{exit_code, duration_s}` 숫자만 · 실패 3연속이면 사람에게 «PC 에서 실행이 안 돼요» 종 알림 1회 |
| `POST /launcher/stop` | 〃 | PC 쪽 [중지] — 그 사람 Cue 일감 stop-all(4단계 stop-all 과 같은 함수) |
| `DELETE /:businessId/launcher/:id` | 사람 JWT | 짝 해제(revoked) |

- **launcher 토큰은 MCP·`/api/*` 어디에서도 받지 않는다** — `authenticateToken` 은 `Launcher` 머리를 모른다. 이 라우터만 자기 미들웨어 `launcherAuth`(해시 대조 + revoked·플래그·워크스페이스 켜짐·멤버십 재확인)로 본다.
- 긴 대기는 서버 메모리의 대기자 표(사람별) + 1초 간격 확인 없이 **이벤트로 깨움**(`services/cueAgent/launcherWake.js` — wake 가 쌓이면 그 사람 대기자에게 바로 응답). 프로세스 재시작이면 대기 연결이 끊기고 PC 가 다시 붙는다.

### 2-3. 깨우는 곳 (wake 를 쌓는 문 — 한 함수 `launcherWake.request(userId, businessId, reason)`)
- 사람이 일감을 만들 때(`POST /jobs` · 후보에서 맡기기) → `job`
- Cue 방·사이드바 새 버튼 [지금 PC 에서 시작] → `button`
- 승인·답·대안 고르기로 일감이 다시 `queued` 가 될 때 → `job`
- 반복 확인 회차가 된 때(서버 크론 1분 · `cue_agent_routines.next_run_at <= now` · 켜진 워크스페이스만 · `workspaceAlive` 술어) → `routine`, next_run_at 은 **다음 회차 하나로**(밀린 회차 몰아 돌리지 않음)
- 짝지은 프로그램이 없으면 아무것도 안 함(지금처럼 «Claude 에서 '대기열 처리해'» 안내).

### 2-4. 기기와 묶기
- 짝짓기는 «이 사람의 이 PC 의 프로그램» 이고, Cue 연결(기기)은 그 PC 의 Claude Code 가 OAuth 로 만든다. 둘을 서버가 잇는 규칙: 프로그램이 첫 실행 때 띄운 Claude Code 가 `cue_register_device({trigger_kind:'launcher'})` 를 부르면, 같은 사람·같은 워크스페이스에서 **device_id 가 빈 launcher 중 가장 최근 짝지은 것**에 붙인다(10분 안에만).
- 붙은 뒤 화면(투명성 패널 «연결»)은 한 줄로: «내 맥북 — 연결 프로그램 · 대기 중/실행 중/꺼짐».
- 기기의 하트비트 기준(`STALE_MS.launcher` 5분)은 그대로 · 프로그램 생존은 `last_wait_at`(90초)로 따로 — «PC 꺼짐» 은 둘 중 프로그램 쪽을 본다.

## 3. 연결 프로그램 (Mac 먼저)

### 3-1. 기술 — Q-D 선택지
| | 장점 | 단점 |
|---|---|---|
| **A Electron 메뉴바 앱 (권고)** | 데스크탑 앱과 같은 판(Node·electron-builder·codemagic `desktop_mac` 맥 빌드·서명 길이 이미 있음) · 자식 프로세스 다루기 쉬움 | 크기 ~150MB · 메모리 ~120MB |
| B Tauri | 작음(~10MB) | Rust 판을 새로 들임 · 맥 빌드 길 새로 · 이 서버에서 못 시험 |
| C 셸 스크립트 + launchd | 가장 작음 | 짝짓기·상태·중지 화면이 없다 · 일반 직원에게 못 내놓음 |

- **자리:** 0단계 설계 §5 는 «별도 저장소 `planq-cue-launcher`». 새 저장소는 Irene 이 GitHub 에서 만들어야 하므로, **이 저장소 `cue-launcher/` 폴더(데스크탑 앱과 따로인 패키지 · 의존성·빌드 따로)** 로 시작하고 채널 분리(internal → beta → stable)는 배포 주소로 가른다 — 저장소를 나눌지는 Fable 판단.
- 메뉴바 아이콘 하나: 상태(대기 중 · 실행 중 · 꺼짐(로그인 필요) · 짝 안 됨) · [지금 확인] · [중지] · [짝 해제] · [로그 보기(이 PC 안)].
- 출처 고정(데스크탑 앱 §3-8 과 같은 방식 — 빌드 때 `origin.json` 한 값, 실행 중 못 바꿈).
- launcher_token 은 **맥 키체인**(`safeStorage`)에만. 파일·로그에 안 남김.

### 3-2. Claude Code 실행 규칙
- 찾기: `claude` 를 PATH·`~/.local/bin`·`/opt/homebrew/bin` 에서 · 없으면 «Claude Code 를 설치하세요» 링크(Anthropic 공식 설치 문서).
- 로그인 확인은 실행 결과로만(인증 오류 문구 → «터미널에서 `claude` 를 한 번 실행해 로그인하세요»). 자격 파일을 읽지 않는다.
- MCP 설정 파일 `~/Library/Application Support/PlanQ Cue/cue-mcp.json` = `{ "mcpServers": { "planq-cue": { "type":"http", "url":"<origin>/agent/mcp" } } }` 하나. `--strict-mcp-config` 로 평소 MCP(평소 PlanQ 연결 포함)를 싣지 않는다 — §3-1 «같은 PC 의 다른 연결» 위험을 여기서 닫는다.
- 허용 도구: `mcp__planq-cue__*` 만. 막는 도구: Bash · Read · Edit · Write · NotebookEdit · WebFetch · WebSearch · Task(하위 에이전트) — `--allowedTools` + `--disallowedTools` 둘 다(한쪽만 믿지 않는다) + `--permission-mode` 는 묻지 않는 쪽이 아니라 기본(허용 목록 밖은 거절).
- 작업 폴더: `~/Library/Application Support/PlanQ Cue/work`(비어 있음 · CLAUDE.md 없음 — 사용자 전역 CLAUDE.md·스킬이 끼어드는지는 실측 항목 T5-9).
- 시간 한도: 한 번 실행 20분 → 넘으면 끔(SIGTERM → 10초 → SIGKILL) + `ran {exit_code:-1}`.
- 출력(stream-json)은 프로그램 창의 «최근 실행» 에만 · 서버로 보내지 않는다.

### 3-3. 중지
- PC [중지] → 실행 중 프로세스 끔 + `POST /launcher/stop`(그 사람 Cue 일감 전부 멈춤).
- PlanQ [중지](사이드바·Cue 방, 4단계) → stop-all + `stop_requested_at` → wait 가 `{stop:true}` → 프로그램이 프로세스 끔. 기존 하트비트·도구 거절(멈춘 일감에 진행 보고 거절)은 그대로 두 번째 안전망.

## 4. 화면 (4단계 조각에 더함 · 꺼진 채)
- 투명성 패널 «연결» 섹션: [이 PC 에서 버튼으로 시작하기] → 짝짓기 코드 창(StandardModal · 코드 · 남은 시간 · 프로그램 내려받기 링크) · 짝지은 프로그램 줄(상태 · 마지막 확인 · [짝 해제]).
- Cue 방 머리·사이드바 Cue 줄: 짝지은 프로그램이 있으면 [지금 PC 에서 시작] (없으면 지금 문구 «Claude 에서 '대기열 처리해'»). 누른 뒤 «PC 에 알렸어요» / 꺼져 있으면 «PC 가 꺼져 있어요 · 켜지면 처리해요».
- 반복 확인: 패널 «반복 작업» 에 [하루 2번 확인] 하나 켜기(시각 09:00·15:00 워크스페이스 시간대 · 바꾸기는 2차). «다음 확인 시각» 한 줄(4단계 설계 1-? 의 자리).
- 문구 ko/en · «Claude» 상표 이름 안 씀(Q-A) — «AI 구독(본인 계정)».

## 5. 시험
| 번호 | 무엇 | 어디서 |
|---|---|---|
| T5-1 | 짝짓기: 코드 10분·1회·틀린 코드 5회 막힘·사칭/고객/꺼진 ws 403·404 | 스테이징 API |
| T5-2 | launcher 토큰으로 MCP·`/api/*` 호출 → 전부 401 | 스테이징 |
| T5-3 | wait 응답 원문에 일감 제목·본문·개수 0 | 스테이징 |
| T5-4 | 버튼·새 일감·재큐·회차 → wait 가 1초 안에 wake · 한 번만 내줌 | 스테이징 |
| T5-5 | 회차: PC 가 3회차 동안 꺼져 있다 켜지면 wake 1번 · next_run_at 미래 | 스테이징(시계 당김) |
| T5-6 | PlanQ 중지 → wait {stop} · PC 중지 → 일감 stopped | 스테이징 + 가짜 프로그램(Node) |
| T5-7 | 오프라인: wait 끊긴 지 90초 → «PC 꺼짐» · 다시 붙으면 «대기 중» · 같은 일감 두 PC 동시 잡기 0(2단계 원자 잡기) | 스테이징 |
| T5-8 | 짝 해제·연결 끊기·멤버 해제·탈퇴 → 그 토큰 401 | 스테이징 |
| T5-9 | 실제 Claude Code 를 위 규칙으로 실행 — Bash·Read 등 막힌 도구를 부르게 유도해도 실행 안 됨 · 평소 MCP 안 실림 · 전역 CLAUDE.md 영향 | **이 서버 리눅스에서 실제 `claude` 로 1차**(스테이징 MCP 대상) → Mac 은 T40 |
| T5-10 | OFF: 플래그 꺼진 채 새 문 전부 404 · 골든 diff 0 · 크론이 아무 행도 안 건드림 | 스테이징·골든 |
| T40 | MacBook Air M2 16GB 에서 버튼 시작·오프라인·중지 끝까지 | **Irene 의 Mac(Q-13 ①)** |

## 6. 이 단계 전에 — Anthropic 서면 확인 (Irene 직접 할 일)
기획안: «이 단계 전에 Anthropic 서면 확인 요청». 묻는 것(초안 `ANTHROPIC_CONFIRMATION_REQUEST.md`):
1. 제3자 업무 SaaS 의 PC 프로그램이 직원 PC 의 **공식 Claude Code CLI 를 수정 없이** `claude -p` 로 실행하고, 직원 **본인 구독(Pro/Max) 로그인**으로 그 SaaS 의 MCP 를 써 업무를 처리하는 것이 소비자 약관·사용 정책상 허용되는가.
2. 버튼·하루 몇 회 같은 **자동 실행**이 구독 사용 범위에 드는가, 아니면 API 키(상용 약관)를 요구하는가.
3. 화면·안내에 «Claude Code» 이름을 설치 안내 외에 쓸 수 있는 범위(지금은 안 씀).
- 답이 오기 전에도 설계·서버·스테이징 시험은 한다. **운영 켜기·고객 배포(프로그램 내려받기 공개)는 답을 받은 뒤**.

## 7. 질문 (Fable 판단)
- Q5-1 자리: 이 저장소 `cue-launcher/` 폴더 vs 새 저장소.
- Q5-2 짝짓기 대신 «Claude Code 가 OAuth 로 받은 연결로 프로그램도 인증» 하는 길 — 토큰이 AI 문맥을 지나므로 비권고, 확인 바람.
- Q5-3 긴 대기 50초(dev nginx `/api/` proxy_read_timeout 300s 실측 — 넉넉함 · 운영 nginx 는 배포 때 확인) vs 소켓.io(사람 JWT 가 아니라 별도 인증이 필요 — 소켓 인증 미들웨어를 건드림) — 긴 대기 권고.
- Q5-4 반복 확인 크론을 서버에 두는 것이 «서버는 AI 를 부르지 않는다» 와 맞는가(신호만 쌓음 — 맞다고 봄).
- Q5-5 실행 결과(stream-json)를 서버에 안 보내는 것 — 실패 원인을 사람이 못 볼 수 있다. «최근 실행 실패 이유 한 줄(고정 분류: 로그인 필요·설치 안 됨·시간 초과·기타)» 만 보내는 안.
