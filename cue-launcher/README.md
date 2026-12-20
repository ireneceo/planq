# PlanQ Cue 연결 프로그램 (`cue-launcher/`)

설계 정본: `docs/cue-agent/STAGE5_DESIGN.md` §3. PC 메뉴바에서 PlanQ 의 «시작» 신호만 받아, 이 PC 의 AI 실행 프로그램을
**Cue 연결 하나만 실린 실행 줄**로 띄운다. PlanQ 자료는 읽지 않는다(일감은 AI 가 Cue 연결로 직접 가져간다).

- 떼어 낼 수 있게 따로 둔다 — `desktop/`·`dev-frontend/` 를 import 하지 않음 · 자기 `package.json` · 앱 id `kr.planq.cue-launcher`.
  운영 배포(rsync)·가드·데스크탑 빌드가 이 폴더를 건드리지 않는다.
- 출처는 빌드 때 `origin.json` 으로 고정한다(실행 중 바꾸지 못함). 열쇠는 맥 키체인(`safeStorage`)에만.

## 구조
| 파일 | 일 |
|---|---|
| `src/contract.js` | 서버 계약(짝짓기·기다리기·결과·멈추기·짝 끊기) — Electron 없이 돈다 |
| `src/runner.js` | 실행 줄 · 최소 버전 검사 · **겹 검사**(init 줄 → 실행 중 도구 이름) · 결과 분류 · 20분 한도 · 중지 SIGTERM→SIGKILL |
| `src/agent.js` | 기다리기 ↔ 실행 고리(들은 깨움은 바로 ack · 하는 중 온 깨움은 끝난 뒤 한 번 더 · 중지) |
| `src/findClaude.js` | Finder 실행 PATH 밖의 설치 자리 찾기 |
| `main.js` | 메뉴바 · 코드 입력 창 · 키체인 · 잠자기 복귀 |

## 시험
```bash
node test/run-all.js                                   # 단위 46 — 가짜 실행 프로그램(test/fake-claude.js)
node test/real-claude-init.js "$(which claude)" <MCP>  # T5-9 — 실제 실행 프로그램 init 까지만(모델 호출 전 끔) · 12
```

## 맥 빌드 (T40 · Irene Mac)
`npm install && npm run dist:mac` — 서명·공증은 codemagic 별도 워크플로(앱 id 따로). internal 무서명은 Irene 의 Mac 한 대로만.
