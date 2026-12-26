# PlanQ Cue PC 프로그램 (`cue-launcher/`)

설계 정본: `docs/cue-agent/STAGE6_DESIGN.md` §1-2. 맥 메뉴바에서 «시작» 신호를 받아, **고른 폴더의 파일이 필요한 일**을 **본인 API 키**로 처리한다.
PlanQ 자료만 쓰는 일은 서버가 한다. 우리 회사 키는 이 프로그램에 없고, 중계도 없다.

- 떼어 낼 수 있게 따로 둔다 — `desktop/`·`dev-frontend/` 를 import 하지 않음 · 자기 `package.json` · 앱 id `kr.planq.cue-launcher`.
- 출처는 빌드 때 `origin.json` 에 박는다. 짝 열쇠·PlanQ 토큰·본인 API 키는 맥 키체인(`safeStorage`)에만.
- PlanQ 로 가는 것: 진행 줄·결과 요약·쓴 토큰 수. 파일 내용·폴더 주소·API 키는 가지 않는다(시험이 본다).

| 파일 | 일 |
|---|---|
| `src/contract.js` | 서버 계약(짝짓기·기다리기·결과·멈추기·쓴 양·짝 끊기) |
| `src/planq.js` | PlanQ 허락(OAuth PKCE)·토큰 갱신·Cue 도구 호출 |
| `src/engine.js` | 일감 하나 돌리기 — 상한·승인 기다림·중지·결과 분류 |
| `src/files.js` | 고른 폴더 안에서만 목록·읽기·찾기·쓰기 |
| `src/anthropic.js` | 본인 키로 부르기(주소 고정)·키 확인 |
| `src/agent.js` | 기다리기 ↔ 실행 고리 |
| `src/store.js` · `main.js` | 키체인 보관 · 메뉴바·입력 창·폴더 고르기 |

## 시험
```bash
node cue-launcher/test/run-all.js                                       # 단위(가짜 서버)
cd dev-backend && node -r dotenv/config scripts/cue-staging/check-stage6-pc.js   # 스테이징 전체 길(허락→파일 일→승인→중지→키 오류)
```

## 맥 설치본
Codemagic `cue-launcher-mac-dev`(개발서버용) · `cue-launcher-mac`(운영용) — 서명·공증이 안 되면 빌드가 실패한다.
