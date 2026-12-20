# PlanQ — Claude 디렉터리(«Claude 마켓플레이스») 등록 준비 (2026-12-14)

> Irene 12-14: «클로드에서 마켓플레이스가 생겼어. 우리 플랜큐 올릴 수 있는지 검토하고 진행하게 해줘.»
> [Opus] 조사·준비. Fable 안 씀 — 도구 표시 정보(제목·힌트)와 안내 문구만, 권한·scope·실행은 그대로.

## 1. 결론
- **올릴 수 있다.** 마켓플레이스(2026-09-23 공개)에는 따로 내는 곳이 없고, **Claude 디렉터리에 MCP 커넥터로 제출**하면 거기 실린다.
- 유료 플랜(Pro·Max·Ultra·Team·Enterprise)이면 누구나 낸다. 파트너 신청 없음. 자동 정책 검사 뒤 기본은 «Community» 표시,
  Anthropic 이 유용하다고 보면 Verified 심사(따로 신청 없음).
- 제출 화면: https://claude.ai/directory/manage → «Submit new» → «MCP connector».
- 정본 문서: claude.com/docs/connectors/building/submission · review-criteria · managing-your-listing · directory/publish.

## 2. 심사 기준 대조 (운영 planq.kr 실측 · 개발 서버 실호출)
| 기준 | 상태 |
|---|---|
| 공개 https 주소 · 401 + `WWW-Authenticate: Bearer resource_metadata` | ✅ 운영 `POST /agent/mcp` 401 · 메타 resource = `https://planq.kr/agent/mcp` 정확히 일치 |
| OAuth 2.0 · DCR · PKCE S256 | ✅ `/agent/register`(DCR) · `code_challenge_methods_supported: ['S256']` |
| 콜백 `https://claude.ai/api/mcp/auth_callback` · Claude Code loopback | ✅ `config.PROVIDERS` anthropic(claude.ai·claude.com) · local(localhost·127.0.0.1, 포트 무관) |
| 모든 도구에 제목 | ❌→✅ **이번에 고침** — `mcp/server.js toolTitle` (이름에서 만듦, 새 도구도 저절로) |
| readOnlyHint / destructiveHint | ❌→✅ **이번에 고침** — 전부 destructive:false 였다. 읽기 29 = readOnly · 바꾸는 쓰기·확인 2단계 21 = destructive · 더하기만 하는 LOW 쓰기 19 = 둘 다 false(MCP 명세 additive) · 이름이 더하기 꼴이 아니면 기본 destructive(닫힌 쪽) · 메일 답장 보내기 openWorldHint |
| 도구 이름 64자 이하 | ✅ 가장 긴 것 24자 |
| 읽기·쓰기 섞은 만능 도구 없음 | ✅ 도구마다 한 일 |
| 다른 도구 간섭·«먼저 써라» 문구 금지(프롬프트 주입 기준) | ❌→✅ **이번에 고침** — «Gmail 등 다른 메일 연결로 보내지 말 것» 명령 4곳을 사실 문장으로(«PlanQ 서명·스레드·보낸 기록이 없다») · 안내문 «PlanQ 도구를 먼저» → «PlanQ 도구가 답한다» |
| 돈 이체·AI 이미지/영상/음성 생성 없음 | ✅ 없음(금액은 응답에도 없음 — HIGH) |
| 대화 기록·메모리 수집 없음 | ✅ 없음 |
| 개인정보 처리방침 · 문서 · 지원 연락처 · 아이콘 | ✅ https://planq.kr/privacy · https://planq.kr/guide/a/connect-chatgpt-claude/ · support@planq.kr · https://planq.kr/icon-512.png |

**운영 반영 전에는 제출하지 않는다** — 제출하면 도구 목록을 운영에서 바로 읽는다(제목·힌트가 없으면 «Tools» 단계에서 걸린다).

## 3. 제출 화면에 넣을 값 (영어)
- **Connection**: `https://planq.kr/agent/mcp`
- **Server name**: `PlanQ`
- **One-liner (≤200)**: `Your PlanQ workspace in Claude — tasks, clients, projects, calendar, documents, meeting notes, chat and work mail.`
- **Description (≤2000)**:
  > PlanQ is a work OS for small teams and agencies that work with clients: tasks and reviews, client conversations, projects, calendar, documents, meeting notes (Q note), files and shared work mail in one place.
  >
  > With the PlanQ connector, Claude can read what you can already see in PlanQ and help you act on it:
  > - Find tasks, projects, clients, documents, meeting notes and mail threads, and summarize what needs your attention today (the same number as your PlanQ badge).
  > - Create tasks, notes, events, documents, folders and Q info items; update or reschedule tasks and events after you confirm a preview.
  > - Draft mail replies in PlanQ (sent only from PlanQ, or — if you allow it separately — after you confirm the exact recipients and text).
  > - Post to internal chat rooms after you confirm the message. Client rooms need a separate permission.
  >
  > Permissions follow your PlanQ role. You choose the workspace and each permission (mail, sending, client rooms) when you connect, and can change them later in PlanQ › Profile › Connected AI apps without reconnecting. Changes that are hard to undo always show a preview first. Deleting data, billing and amounts are not available to AI apps.
- **Categories**: Productivity · Project management (화면에 있는 이름 중 가까운 것 1~5개)
- **Documentation URL**: `https://planq.kr/guide/a/connect-chatgpt-claude/`
- **Privacy policy URL**: `https://planq.kr/privacy`
- **Support contact**: `support@planq.kr`
- **Icon**: `https://planq.kr/icon-512.png` (파일로 올리라면 같은 그림)
- **Use cases**: Needs a PlanQ account (member or owner of a workspace). Reads and writes.
- **Company**: PlanQ · https://planq.kr
- **Authentication**: OAuth (dynamic client registration) — 화면 기본값. 클라이언트 ID·비밀번호는 넣지 않는다.
- **Data handling**: first-party API(우리 서버) · 건강 정보 아님 · 광고(sponsored) 아님.
- **Test & launch**: claude.ai 에서 PlanQ 연결로 도구를 써 봤다(운영 연결 이미 쓰는 중) — 체크.
- **Compliance**: 7개 동의 체크(디렉터리 지침·자체 API·금융 거래 없음·AI 미디어 생성 없음·프롬프트 주입 없음·대화 데이터 수집 없음·공개 문서).
- 심사자 시험 계정은 제출 화면에 넣지 않는다 — Verified 심사 때 메일로 요청이 오면 그때 준다.

## 3-1. 12-19 제출 시도 — 막힘 4건 고침
- Irene 12-19 제출 시도: 연결·도구 69개·OAuth(DCR) 감지 OK · «콘텐츠» 단계 «수정 필요 4» = «Add a type to this parameter»(search_tasks.due_to · create_task.start_date · create_project.end_date · reschedule_task.start_date).
- 원인: `registry.js` 의 날짜 칸(같은 zod 객체)을 한 도구에서 두 번 쓰면 SDK 변환이 두 번째를 `{"$ref":"#/properties/…"}` 로 내보내 type 이 빠졌다. → 날짜 칸을 쓸 때마다 새로 만든다.
- 검사: `dev-backend/scripts/check-agent-tool-schema.js`(tools/list 와 같은 변환 — 모든 매개변수 type · $ref 0 · 제목·힌트 · 이름 64자) · 가드 agentsurface 가 부른다(옛 모양 되살리면 FAIL 확인).
- «제안 4»(설명에 대상 API 문서 링크 — assign_task·create_mail_draft·create_project 등)는 선택. 우리 도구는 고정 기능이라 넣지 않았다 — 통과에 필요하면 그때 한 줄씩.

## 3-2. 12-20 제출 결과
- 제출함: 도구 72개 · 필수 수정 0. 자동 판정 «변경 요청» — 슬러그/이름 `planq` 가 예약·타사 브랜드·유사 이름이라는 것.
- 이의 신청 CASE-EA6A65AD(planq.kr 자사 도메인·자사 서비스 근거). 답은 claude.ai/directory/manage/planq 사례 페이지. 이의 중 목록 수정 금지(무효).
- 거절되면: 이름 «PlanQ» 는 두고 슬러그만 바꿀지(예: `planq-work`) Irene 결정.

## 4. 남은 것
- 운영 반영(다음 배포) → Irene 이 제출 화면에서 위 값으로 제출(외부 화면이라 Irene 할 일 카드).
- 제출 뒤 상태·반려 사유는 같은 화면. 문의 mcp-review@anthropic.com.
- 슬러그(주소 이름)는 한 번 정하면 못 바꾼다 — `planq` 권장.
