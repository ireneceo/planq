# Cue 에이전트 5단계 — 연결 프로그램(트리거 b) · Mac 먼저 — 설계 v2

작성 2026-12-20 · [Opus] 초안(7b3185d7b) → [Fable] 설계 검토 1회 **DESIGN-FIX**(차단 6 · 비차단 13) → 스파이크 실측 → 반영한 판(v2)
근거: 기획안 `CUE_AGENT_PLAN.md` 8장 5단계(«버튼 시작, 오프라인, 중지 테스트 통과. 이 단계 전에 Anthropic 서면 확인 요청») ·
0단계 설계 `CUE_AGENT_DESIGN.md` §0-7·§3-1·§5·Q-D·Q-13·Q-18. 진행 규칙: 5단계는 Irene 확인(12-20 «권고대로»).
Fable 이 이 사안에 남은 횟수: **완료 검증 1번**.

## 0. 한눈에
1. **연결 프로그램은 PlanQ 자료를 한 글자도 읽지 않는다.** ① PlanQ 에서 «할 일이 있다» 신호만 받고(내용 없음) ② 직원 PC 의 **공식 Claude Code 를 수정 없이** Cue 연결만 실어 실행한다. 일감 내용·승인·결과는 Claude Code ↔ PlanQ MCP(Cue 전용 연결) 한 길로만.
2. **AI 로그인·토큰을 만지지 않는다.** 프로그램 열쇠(launcher 토큰)는 깨우기·중지·생존·실행 결과 분류만 된다 — MCP·`/api/*`·소켓 어디에서도 받지 않는다.
3. **서버는 AI 를 부르지 않는다.** 버튼은 «PC 에 신호».
4. **PC 파일·명령·평소 연결은 실측으로 닫는다**(§3-2 — 플래그를 믿지 않고 첫 `init` 줄을 검사해 다르면 끈다).
5. **반복 확인(예약 실행)은 5단계에서 켜지 않는다** — 버튼·새 일감 깨우기만. 예약 실행은 Anthropic 답(요청 2번)을 받은 뒤 별도 스위치로(§2-6 · Fable B6).

## 1. 스파이크 실측 (2026-12-20 · 이 서버 · Claude Code 2.1.353 · 가짜 MCP :3099 + 스테이징 MCP :3015)
첫 `system/init` 줄만 읽고 바로 끔(모델 사용 거의 0). 작업 폴더에 **적대 프로젝트 설정**(`permissions.allow:["Bash","Read"]` · `defaultMode:bypassPermissions` · SessionStart 훅 = 파일 만들기)을 둔 상태.

| | 실행 줄 | 실린 도구 | MCP 서버 | 훅 | 명령·스킬 |
|---|---|---|---|---|---|
| A **채택** | `--tools "" --restricted --strict-mcp-config --mcp-config cue.json --allowedTools "mcp__planq-cue__*" --permission-mode manual --permission-prompts none --disable-slash-commands --no-session-persistence` | **1개** `mcp__planq-cue__cue_ping` | `planq-cue:connected` 만 | **안 돎** | 0 · 0 |
| B 옛 초안(대조) | `--strict-mcp-config --mcp-config … --allowedTools … --disallowedTools Bash Edit Write Read WebFetch WebSearch NotebookEdit Task` | **20개**(Glob·Grep·Cron*·EnterWorktree·RemoteTrigger …) | planq-cue | **돎** | 101 · 67 |
| C `--strict-mcp-config` 없음(대조) | A 에서 그것만 뺌 | 127개 | **claude.ai PlanQ(평소 연결)·Gmail·Drive·Docs 커넥터까지 connected** | 안 돎 | 54 · 20 |
| D 스테이징 MCP · 인증 전 | A 와 같음 | **0개** | `planq-cue:failed` | 안 돎 | 0 |

- 머리 `X-PlanQ-Launcher` (cue.json `headers`) 는 **MCP 요청마다 실려 왔다**(GET·initialize·tools/list 전부) → 기기 묶기를 추측 없이 한다(§2-4).
- **C 가 0단계 §3-1 «같은 PC 의 다른 연결» 위험의 실측이다** — `--strict-mcp-config` 가 계정 커넥터(평소 PlanQ 연결 포함)를 빼는 것을 확인. 빠지면 그 자리에서 열린다 → §3-2 런타임 검사로 못 박는다.
- D: 인증 안 된 Cue 연결은 «도구 0개» 로 끝나고 종료 코드만 보면 성공처럼 보인다 → `init` 의 상태로 판정(§3-3).
- 못 잰 것(→ T40 Mac · 또는 다음 스파이크): ① 대화형으로 Cue 연결 OAuth 를 마친 뒤 `--mcp-config` 서버 토큰이 다음 `-p` 에서 다시 쓰이는지·갱신 ② 사용자 `~/.claude/settings.json`·전역 CLAUDE.md 영향(이 서버 사용자 설정을 바꾸지 않는다 — 프로젝트 설정으로만 쟀다) ③ `perm` 이 `manual` 을 줘도 init 에 `default` 로 찍힘 — 묻는 것은 `--permission-prompts none` 이 거절하는지 실제 도구 요청으로 확인.

## 2. 서버 (꺼진 채 · 브랜치)

### 2-1. 표 — 새 표 1개(10번째) `cue_agent_launchers`
| 칸 | 뜻 |
|---|---|
| id · business_id · user_id | 주인(워크스페이스 1곳) |
| public_id | `pql_` + 16바이트 — 비밀 아님 · cue.json 머리에 실림(§2-4) · UNIQUE |
| token_hash | sha256(`pqcl_` 토큰) · NULL 이면 인증 대상 아님(명시) |
| state | `pending`(짝 직후) · `confirmed`(사람이 화면에서 확인) · `revoked` |
| pair_code_hash · pair_expires_at | 짝짓기 코드 해시 · 10분 · **살아 있는 코드끼리 UNIQUE**(겹치면 다시 뽑음) |
| device_id | 묶인 Cue 기기 — 서버가 머리로만 정함(§2-4) |
| platform · app_version · label | 표시용(검증된 짧은 글) |
| wake_seq · acked_seq · wake_reason | 깨우기 순번(정본 DB) — `acked_seq < wake_seq` 면 내줄 것이 있음 |
| stop_seq · stop_acked_seq | 중지 순번(같은 방식) |
| run_state · last_wait_at | `idle`/`running` · 마지막 대기 연결(90초 넘으면 «꺼짐») |
| last_result · last_result_at | 실행 결과 분류(Q5-5 enum) |
| revoked_at | 짝 해제·연결 끊기·멤버 해제·워크스페이스 삭제·탈퇴 |

기존 표는 칸도 행도 안 쓴다. `migrate-cue-agent.js`·`rollback-cue-agent.js` 에 한 표 더(롤백 뒤 골든 diff 0 시험).

### 2-2. 짝짓기 — 추측으로 열리지 않게 (Fable B1)
1. **코드 40비트 이상** — 헷갈리는 글자(0/O·1/I/L) 뺀 32글자 8자리 `XXXX-XXXX`(40비트). 발급 때 살아 있는 코드와 겹치면 다시 뽑는다(UNIQUE). 사람당 살아 있는 코드 1개.
2. **한도** — IP 단독 5회/10분 + **서버 전체 실패 상한**(분당 30회 넘으면 pair 를 5분 닫고 플랫폼 관리자에게 종 알림 1회/6시간).
3. **2단 확인** — pair 가 주는 토큰은 `pending`. 코드를 띄운 PlanQ 화면(사람 JWT)이 «Mac · 앱 0.1.0 — 방금 연결한 프로그램이 맞나요? [맞아요][아니요]» 를 [맞아요] 해야 `confirmed` — wait·stop·ran 은 `confirmed` 만. [아니요]·10분 미확인은 revoked.
4. 틀린 코드·만료·소비됨·꺼진 워크스페이스·OFF 는 **본문까지 같은 응답** · 해시 대조 상수 시간.
5. 토큰 앞머리 `pqcl_` — `authenticateToken`·MCP 인증·소켓 인증이 모양으로도 거절(앞머리가 보이면 바로 401 · DB 에 아무것도 쓰지 않음 — 감사 줄은 12-20 Fable 차단 1 로 뺌).

### 2-3. 대기·깨우기·중지 계약 (Fable B2)
- **wait 는 실행 중에도 계속 돈다.** `GET /launcher/wait?state=idle|running&ack=<wake_seq>&stop_ack=<stop_seq>` — ack 로 받은 순번까지 비운다(**at-least-once**). 응답 `{wake_seq, stop_seq, retry_after}` 숫자만(내용·제목·개수 0).
- **running 중에 온 깨우기는 남겨 둔다** — 프로그램은 실행이 끝나면 `acked_seq < wake_seq` 이면 한 번 더 돈다(«끝난 뒤 1회 더»). 그 사이 맡긴 일감이 다음 버튼까지 서지 않는다.
- **중지는 running 중에도 바로 닿는다** — stop_seq 가 오르면 프로그램이 프로세스를 끈다(SIGTERM → 10초 → SIGKILL). 중지는 미처리 깨우기도 비운다(acked_seq = wake_seq). 꺼져 있던 동안 쌓인 중지는 재접속 때 1회 전달 후 비운다.
- **정본은 DB**, 메모리 대기자는 가속용 — 대기 중 15초마다 DB 를 다시 본다(깨우는 코드가 다른 프로세스(MCP)에 생겨도 늦어질 뿐 사라지지 않는다).
- launcher 당 대기 연결 1개(새 것이 옛 것을 끝냄) · `req.on('close')` 정리 · 전체 대기자 상한 2000 · 대기 길이는 서버가 `retry_after`·최대 50초로 내린다(운영 앞단 한도는 배포 때 실측 — dev nginx `/api/` 300초 실측).
- 한도: wait·ran 은 **launcher id 키 전용 한도**(IP 600/분 버킷에 섞지 않음 — 사무실 NAT).

### 2-4. 깨우는 곳 · 기기 묶기
**깨우는 곳** — 한 함수 `launcherWake.request(userId, businessId, reason)`(그 사람의 confirmed launcher 전부 wake_seq+1 · 대기자 있으면 즉시 응답):
- 일감 생성(`POST /jobs`·후보에서 맡기기) · 승인/답/대안으로 `queued` 복귀 · **스윕이 하트비트 끊김으로 `waiting_device` 로 되돌릴 때**(attempt 상한 3 그대로 — 3번 뒤 failed, 무한 재실행 0) · 연결 재연결 뒤 · 버튼 [지금 PC 에서 시작].
- 같은 사람 프로그램 2대: 둘 다 깨운다(원자 잡기로 중복 처리 0 · 실행은 2번 들 수 있음 — 화면에 2대면 «가장 최근 대기 1대만 깨우기» 는 2차).

**기기 묶기(Fable B5) — 서버가 추측하지 않는다.** 프로그램이 쓰는 `cue.json` 에 `"headers": {"X-PlanQ-Launcher": "<public_id>"}`(실측: 요청마다 실림). MCP 의 `cue_register_device` 는 이 머리가 있고 그 launcher 가 «같은 사람·같은 워크스페이스·confirmed·revoked 아님» 일 때만 묶고, **`trigger_kind` 는 서버가 정한다**(머리 있음 = launcher, 없음 = chat · AI 인자 무시). 머리의 launcher 가 다른 워크스페이스면 등록 거절(`cue_launcher_workspace_mismatch`) → 프로그램 상태 «다른 워크스페이스 연결». 시간 창(10분) 규칙은 없앤다.

### 2-5. 새 문 (`routes/cue_agent_launcher.js` · 플래그 OFF·허용 목록 밖 워크스페이스면 미마운트와 같은 404)
| 문 | 인증 | 하는 일 |
|---|---|---|
| `POST /:businessId/launcher/pair-code` | 사람 JWT(직원·사칭 403) | 코드 발급 |
| `POST /launcher/pair` | 코드(§2-2) | pending 토큰 + public_id |
| `POST /:businessId/launcher/:id/confirm` · `/reject` | 사람 JWT | 2단 확인 |
| `GET /launcher/wait` | `Authorization: Bearer pqcl_…` | §2-3 |
| `POST /launcher/ran` | 〃 | `{result: enum, duration_s}` — 자유 글 400 · 3연속 실패면 종 알림 1회(메일·푸시 0) |
| `POST /launcher/stop` | 〃 | PC [중지] — **그 사람 Cue 일감 «하는 중 전부»(queued 포함)** 멈춤 · 4단계 stop-all 을 함수로 뽑아 같이 씀 · 감사 `by:'launcher', launcher_id` |
| `DELETE /:businessId/launcher/:id` | 사람 JWT | 짝 해제(대기 연결 즉시 401) |
- 회수 훅: `hooks.stopAndRevokeWhere`·`onGrantRevoked` 에 launcher revoke 같이 · 멤버 해제는 대기자 표에서 찾아 즉시 끊음.
- 비밀 칸(`token_hash`·`pair_code_hash`) — 전역 toJSON 제거 이름에 맞추고, panel·목록 응답은 화이트리스트 · 검사는 스테이징 시험 «목록 원문에 열쇠·해시·공개 id 없음»(check-stage5-api)이 맡는다(health-check 는 개발 서버 대상이라 꺼진 기능을 못 잰다 — 운영 켜기 때 secrets 1건 더함).

### 2-6. 반복 확인 — 5단계에서는 켜지 않는다 (Fable B6 · 해석)
- 지금 회차에 «무엇을 할지»(고정 틀 일감)가 없다 — 빈 대기열 확인은 직원 구독 사용량만 쓴다. 그리고 «사람 없이 예약 실행» 은 Anthropic 요청 2번의 답이 갈리는 곳이다.
- 그래서 5단계 = **버튼·새 일감 깨우기만.** 투명성 패널 «반복 작업» 은 지금 그대로(«만든 반복 작업이 없습니다»).
- 나중(Anthropic 답 뒤 · 별도 설계): 고정 틀 일감(`trigger_type='routine'` · 읽기·후보 제출만) + 원자 `next_run_at` 선점 + `CUE_AGENT_ROUTINE_ENABLED` 별도 env + `workspaceAlive` 술어 + 시간대 한 곳.

## 3. 연결 프로그램 (Mac 먼저 · 이 저장소 `cue-launcher/`)

### 3-1. 기술·자리 (Q-D · Q5-1 Fable 답)
- **Electron 메뉴바 앱** — 데스크탑 앱과 같은 판(electron-builder · codemagic 맥 빌드·서명 길). **단 코드는 따로**: `desktop/`·`dev-frontend/` 를 import 하지 않음 · 자기 `package.json`·lock · 별도 codemagic 워크플로·앱 id · 업데이트 채널 분리 · 데스크탑 빌드·운영 배포 사본·가드가 이 폴더를 안 건드림. 0단계 §5 «별도 저장소» 문구는 같은 커밋에서 «이 저장소 `cue-launcher/`(떼어 낼 수 있게)» 로 고친다.
- 메뉴바: 상태(짝 안 됨 · 확인 기다림 · 대기 중 · 실행 중 · AI 연결 필요 · 로그인 필요 · 지원 안 되는 설정 · 꺼짐) · [지금 확인] · [중지] · [짝 해제] · [최근 실행(시각·분류만)].
- 출처·업데이트 주소는 빌드 때 고정(`origin.json`) · 자동 업데이트는 서명·공증된 배포본만 — internal 무서명은 Irene 의 Mac 한 대로 한정.
- 토큰은 맥 키체인(`safeStorage`)에만 · 자식 프로세스 환경에 넣지 않음 · 로그에 안 남김.
- Finder 실행 PATH: `/opt/homebrew/bin`·`~/.local/bin`·`~/.claude/local`·npm 전역·nvm 을 찾고, 못 찾으면 직원이 경로를 고른다(실제 경로 표시). 잠자기 복귀 때 대기 연결 즉시 재연결 · 로그인 때 자동 시작은 직원이 고름(기본 꺼짐).

### 3-2. Claude Code 실행 줄 (실측 A · Fable B3)
```
claude -p "<고정 지시문>" --output-format stream-json --verbose --no-session-persistence
  --tools "" --restricted --strict-mcp-config --mcp-config <cue.json>
  --allowedTools "mcp__planq-cue__*" --permission-mode manual --permission-prompts none
  --disable-slash-commands   (작업 폴더 = 빈 전용 폴더 · stdin 은 /dev/null)
```
- **런타임 검사(플래그를 믿지 않는다)** — 첫 `init` 줄의 `tools` 가 `mcp__planq-cue__*` 밖을 하나라도 담거나, `mcp_servers` 에 `planq-cue` 밖이 하나라도 있으면 **그 자리에서 끄고** `unsupported_config`. 버전·사용자 설정·계정 커넥터가 바뀌어도 닫히는 것은 이 장치뿐이다(실측 C 가 무엇이 새는지 보여 줌).
- **실측 (T5-9 · 12-20 구현 중)**: `--strict-mcp-config` 를 빼면 계정 커넥터는 **첫 `init` 뒤에 붙기도 한다** — 입력을 닫은 실행(프로그램 그대로)에서는 init 에 0번/3번, 입력을 3초 열어 두면 3번/3번 보였다. 그래서 init 검사만으로는 «빠졌을 때 닫힘» 을 보장하지 못한다 → **둘째 겹**: 실행 중 `tool_use` 이름이 `mcp__planq-cue__` 밖이면 그 자리에서 끄고 `unsupported_config`(runner `foreignToolUse`). 겹 순서 = ① strict(실측 B·B′: 적대 폴더·3초 기다림에도 Cue 밖 0) ② init 검사 ③ 실행 중 도구 이름 ④ 서버의 Cue 연결 scope. 상설 시험 `cue-launcher/test/real-claude-init.js`(12) · 단위 `test/run-all.js`(46).
- 최소 지원 버전: `--tools`·`--restricted`·`--permission-prompts` 가 있는 버전(이 서버 2.1.353 기준, `claude --help` 로 확인) — 없으면 실행하지 않고 «Claude Code 업데이트 필요».
- `--bare`(구독 로그인 안 읽음)·`--safe-mode`(MCP 꺼짐) 는 쓰지 않는다.
- 고정 지시문 «PlanQ Cue 대기열을 확인하고 처리해. 일감이 없으면 끝내.» — 서버가 지시문을 내려보내지 않는다.
- 시간 한도 20분 → 끔 + `ran {result:'timeout'}`. 출력은 프로그램 안에만(서버로 안 보냄).
- PC 에 남는 것: `--no-session-persistence` 로 세션 기록을 남기지 않는다(실측 대상 — 남으면 동의 문구에 밝힘).

### 3-3. AI 연결(Cue OAuth) 처음·만료 (Fable B4)
- **처음 연결은 대화형 한 번** — 프로그램 [AI 연결하기] → 터미널에서 `claude --strict-mcp-config --mcp-config <cue.json>` 를 열고 «/mcp 에서 planq-cue 인증» 안내. `claude mcp add`(사용자 설정에 넣기)는 **금지** — Cue 연결이 평소 세션에 실려 §3-1 을 거꾸로 깬다.
- 판정은 `init` 의 `mcp_servers[planq-cue].status` — `connected` 아니면 실행을 멈추고 `connection_required`(실측 D: 인증 전 `failed`·도구 0). **종료 코드 0 을 성공으로 세지 않는다.**
- 동의 화면에서 Cue 칸을 안 고른 연결: MCP 가 Cue 도구를 주지 않음 → `init` 에 `mcp__planq-cue__cue_claim_job` 없음 → `connection_required`(«Cue 권한을 골라 다시 연결»).
- 워크스페이스 불일치: §2-4 등록 거절 → `workspace_mismatch` 상태.
- 만료·갱신이 머리 없이 되는지는 **T40(Mac)에서 실측** — 안 되면 상태 «AI 연결 필요» 로 떨어지고 같은 [AI 연결하기] 로 회복.

### 3-4. 실행 결과 분류 (Q5-5)
서버는 enum 만 받는다: `ok · login_required · not_installed · connection_required · workspace_mismatch · unsupported_config · timeout · stopped · other`. 원문 출력은 PC 에만.

## 4. 화면 (4단계 조각에 더함 · 꺼진 채 · ko/en)
- 투명성 패널 «연결»: [이 PC 에서 버튼으로 시작하기] → 코드 창(StandardModal · 코드 · 남은 시간 · 내려받기 링크) → 프로그램이 짝지으면 같은 창이 «Mac · 앱 0.1.0 — 방금 연결한 프로그램이 맞나요?» [맞아요][아니요](실시간 — `user:N` 신호 `cue_agent:launcher_changed`). 짝지은 줄: 상태 · 마지막 결과(분류 문구) · [짝 해제].
- Cue 방 머리·사이드바 Cue 줄: confirmed 프로그램이 있으면 [지금 PC 에서 시작] → «PC 에 알렸어요» / 꺼져 있으면 «PC 가 꺼져 있어요 · 켜지면 처리해요». 없으면 지금 문구 그대로.
- «Claude» 상표 이름 안 씀(Q-A).

## 5. 시험
| 번호 | 무엇 | 어디서 |
|---|---|---|
| T5-1 | 짝짓기: 코드 모양·UNIQUE(같은 코드 2명 불가)·10분·1회·IP 5회·전역 상한·응답 본문 동일·pending 토큰으로 wait/stop/ran 401·[아니요] revoked | 스테이징 API |
| T5-2 | 토큰 역방향: launcher 문에 사람 JWT·AI 토큰·게스트 → 401 · launcher 토큰으로 `/api/*`·`/agent/mcp`·`/agent/upload`·소켓 핸드셰이크 → 401 | 스테이징 |
| T5-3 | wait 응답 원문에 일감 제목·본문·개수 0 | 스테이징 |
| T5-4 | wake 계약: 1초 안 깨움 · 응답 유실 뒤 재전달(ack 안 보내면 다시 옴) · running 중 맡긴 일감 → 끝난 뒤 처리 · 서버 재시작 중 쌓인 wake 유지 · 스윕 되돌림 뒤 재실행 · 3회 뒤 failed | 스테이징 + 가짜 프로그램(Node) |
| T5-5 | 중지: PlanQ 중지 → running 중 프로그램이 10초 안 끔 · PC 중지 → 일감 stopped · 중지 뒤 빈 실행 0 | 스테이징 + 가짜 프로그램 |
| T5-6 | 오프라인: wait 끊긴 지 90초 → «꺼짐» · 재연결 «대기 중» · 같은 일감 두 대 동시 잡기 0 | 스테이징 |
| T5-7 | 묶기: 머리 있으면 launcher · 머리 없는 평소 연결은 «launcher» 인자를 줘도 chat · 다른 워크스페이스 머리 거절 · 2대 동시 짝짓기 서로 안 바뀜 | 스테이징 MCP |
| T5-8 | 회수: 짝 해제·연결 끊기·멤버 해제·탈퇴 → 대기 연결 즉시 끊김·401 | 스테이징 |
| T5-9 | 실행 줄: §1 A·B·C 표를 상설 시험으로(적대 프로젝트 설정 양성 대조 · C 대조로 strict 빠지면 커넥터 보임) · 런타임 검사가 금지 도구 보이는 가짜 init 에서 끄는지 · 인증 전 `connection_required` | 이 서버(실제 claude · init 만) + 프로그램 단위 시험 |
| T5-10 | OFF: 플래그 꺼짐·허용 목록 밖 워크스페이스 → 새 문 미마운트와 같은 404 본문 · 골든 diff 0 · 롤백 뒤 골든 diff 0 · secrets 원문 검사 | 스테이징·골든 |
| T40 | MacBook Air M2 16GB: 키체인 창 · 공증 앱의 자식 프로세스 · Finder PATH · 잠자기 복귀 · 대화형 OAuth 후 `-p` 재사용·만료 · 사용자 설정·CLAUDE.md 영향 · 버튼 시작·오프라인·중지 끝까지 | **Irene 의 Mac(Q-13 ①)** |

## 6. Anthropic 서면 확인 (Irene 직접 할 일 — 카드 올림)
초안 `ANTHROPIC_CONFIRMATION_REQUEST.md`. 답이 오기 전에도 설계·서버·스테이징 시험은 한다. **운영 켜기·프로그램 내려받기 공개·예약 실행은 답을 받은 뒤.**
- Fable 비차단 11 반영: 2번 질문을 «버튼(사람이 누름)» 과 «사람이 자리에 없을 때의 예약 실행» 으로 나눔 · 예시 실행 줄을 §3-2 로 맞춤.

## 7. 구현 순서
1. 서버: 표(migrate·rollback) → launcher 라우트(짝짓기·확인·wait·ran·stop·해제) → wake 함수 + 깨우는 곳 → MCP `cue_register_device` 머리 묶기 → 회수 훅 → 화면 조각.
2. 스테이징 시험 T5-1~8·10 + 가짜 프로그램(Node — 실제 프로그램과 같은 계약 모듈을 씀).
3. 프로그램 `cue-launcher/`(계약 모듈 · 실행 줄 · 런타임 검사 · 메뉴바) → T5-9(이 서버 실제 claude).
4. Fable 완료 검증(마지막 1번) → Irene Mac T40(맥 빌드 = codemagic · 서명은 Irene 할 일) .

## 8. 완료 검증 기록 (2026-12-20)

- Fable 1차 **FAIL** → 수리 64132c0a6 → 재판정 **PASS**(12-20, 차단 0). — 차단 1: `middleware/auth.js` 가 `Bearer pqcl_…` 머리에 플래그와 무관하게 감사 행을 썼다(«꺼지면 기존 길 DB 0» 위반 · 골든은 그 머리를 안 보내 못 잡음). → 감사를 빼고 401 만. OFF 골든에 «pqcl_ 머리 → audit_logs 증가 0» 검사를 더함.
- 같이 고친 비차단: 짝짓기 실패 경보 = 메일이 아니라 종(§2-2 ②) · 허용 목록 0 이면 프로그램 문도 없는 주소와 같은 404(`next('router')`) · 확인 기한 지난 pending 은 목록에서 뺌 · 프로그램 결과 분류는 성공을 먼저(일감 글의 «/login» 으로 실패 판정 안 함) · 짝 해제 직후 트레이 문구 null 방지 · 열쇠 머리 표기 Bearer 로 문서 맞춤.
- 남김(켜기 전 정리): «Cue 연결 다시 이은 뒤 깨움»(§2-4) — 지금은 짝 확인 때만 · 즉시 ack 뒤 프로그램이 죽으면 잡지 않은 일감은 다음 깨움까지 섬(프로그램 시작 때 한 번 확인으로 닫을 것) · `useEscapeStack` 탭 복귀 때 순서(코드 추론, 실측 없음).
