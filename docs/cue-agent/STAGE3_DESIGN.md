# Cue 에이전트 3단계 — 보완 설계 (PlanQ 안의 일: 업무 후보 찾기 · 답장 초안)

작성 2026-12-19 · [Opus] 실측 초안 · Fable 설계 검토 전
정본 설계 `docs/cue-agent/CUE_AGENT_DESIGN.md`(0단계, Fable 2회) — 이 문서는 그 설계가 **비워 둔 곳만** 채운다. 같은 원칙(서버 AI 호출 0 · 기존 표 칸 0 · OFF 불변 · 쓰기 기본 거부)을 따른다.
진행 방식(2026-12-19 Irene): 3단계 끝 Fable 완료 검증 PASS 면 4단계로 이어 간다.

## 0. 3단계 범위 (계획서 §8 «업무 후보 카드 동작, 발송 승인 테스트 통과»)
| # | 무엇 | 서버 | 화면 |
|---|---|---|---|
| 1 | PC 의 AI 가 메일·채팅을 읽고 업무 후보를 제출 — `cue_submit_candidates` | 이번 | — |
| 2 | 후보 응답에 «Cue 가 찾음 · 의견 한 줄 · 고객 글» 표시 칸(ON 만) — S10 | 이번 | 4단계(F1) |
| 3 | 후보 → [Cue에게 맡기기] — `POST /jobs {task_id, candidate_id}` · 참고 자료에 후보·원문 | 이번 | 4단계(F1) |
| 4 | 내 업무 중 맡겨 볼 것 — `cue_suggest_delegable` · `GET /suggest` | 이번 | 4단계(F7) |
| 5 | 답장 초안 → 발송 승인 — 2단계 도구 그대로(`create_mail_reply_draft` 무승인 · `send_mail_reply` 승인) · 끝까지 잇는 시험 | 시험만 | — |
| 6 | «못 한 일» 확인 필요 버킷(Q-11 · S11) | **4단계로** — 배지 계약(합계·`get_attention_items`·아침 요약)을 화면과 한 번에 바꾼다 | 4단계(F2) |
| 7 | 반복 확인(루틴 하루 2회) | **5단계로** — 트리거 (a) 는 서버가 PC 를 깨울 수 없다(설계 1-1). 표는 1단계에 있음, 이번엔 안 씀 | — |

## 1. 새 표 1개 — `cue_agent_candidate_marks` (9번째)
**왜:** «Cue 가 찾은 후보» 와 의견 한 줄을 남길 곳이 0단계 설계에 없다(S10 은 «OFF 면 칸 없음» 만 적었다). `task_candidates` 에 칸을 더하면 원칙 «기존 표 칸 0» 을 깬다.
```
id BIGINT PK
business_id INT NOT NULL            (FK businesses CASCADE — 실제로는 행 안 지워짐)
candidate_id BIGINT NOT NULL UNIQUE (FK task_candidates CASCADE — 후보가 지워지면 같이)
user_id INT NOT NULL                -- 제출한 연결의 사람(= 그 사람의 Cue)
opinion VARCHAR(300) NULL           -- PC 의 AI 가 쓴 한 줄(참고 자료에서 나왔을 수 있음 — 화면은 «Cue 의견» 으로만, 지시로 쓰지 않음)
submitted_at DATETIME NOT NULL
INDEX ix_cue_mark_user_day (business_id, user_id, submitted_at)   -- 하루 상한 셈
```
- 마이그레이션은 `scripts/migrate-cue-agent.js` 에 표 하나 더(멱등·`--dry`) · 롤백 스크립트 목록에 더함 · 모델 `CueAgentCandidateMark`.
- `task_candidates` 행 자체는 **기존 후보 저장 모양 그대로**(다른 추출기와 같은 칸) — 이것은 0단계 설계 3-4 «기존 후보 저장 문으로 저장» 이 이미 정한 것(ON 에서만 생김).

## 2. `cue_submit_candidates` (LOW · 쓰기 · cueOnly · `cue_agent:write` · dedupe `args`)
**입력(.strict):** `items` 1~10개, 각 `{ title ≤300, description? ≤2000, opinion? ≤300, due_date? (dateOnly), source: { kind:'mail'|'chat', message_id:int } }`.
**일감 없이 된다** — `cue_claim_job`·`cue_register_device`·`cue_heartbeat` 처럼 «일감 묶기» 예외(후보 찾기는 맡긴 일이 아니라 맡길 일을 찾는 것). 대신:
- 결과가 **대기(pending) 후보뿐**이다 — 밖에 닿지 않고, 사람이 등록·무시하기 전엔 업무가 아니다.
- 기기 등록된 연결만(`deviceOf` 없으면 403 `cue_no_device`).
- 하루 상한: (워크스페이스 × 사람) 워크스페이스 시간대 하루 **30건**(marks 셈) — 넘는 항목은 `daily_cap` 으로 건너뜀.

**항목마다 서버가 하는 일(한 항목씩 트랜잭션):**
1. 출처 확인 — **그 연결의 기존 읽기 도구와 같은 판정**:
   - mail: 연결에 `mail:read` · `mail.mailGate(p)` 메일함 집합 안 스레드의 메시지 · 워크스페이스 묶음(`business_id`).
   - chat: 연결에 `chat:read` · `get_chat_messages` 와 같은 방 판정(대화 접근 술어 + 메뉴 + 안내방 제외) · 삭제(`is_deleted`)·시스템 줄(`kind='system'`) 제외.
   - 실패는 항목 결과 `no_access`(없는 것과 같은 모양 — 존재를 알리지 않음).
2. 중복 — 같은 출처 메시지를 가진 후보(모든 상태 — 사람이 무시한 것 포함)·그 메시지로 만든 업무가 있으면 `duplicate` · 같은 스레드/대화의 대기 후보와 제목 키(`titleKey`)가 같으면 `duplicate`.
3. 저장 — `TaskCandidate` 를 추출기와 같은 모양으로(메일: `email_thread_id`·`project_id`·`business_id`·`source_email_message_ids` / 채팅: `conversation_id`·`project_id`·`business_id`·`source_message_ids`) · `title` = `task_extractor.sanitizeTitle` · `extracted_by_user_id = 나`(자동 추출 아님 — «자동 설정» 줄 안 뜸) · `guessed_assignee_user_id = 나`(정리 책임 = 내 Cue 가 찾은 내 일) · `status pending` + marks 행.
4. 신호 — `candidateSignal.emitCandidates(io, rows, 'candidate:new')`(기존 한 문). MCP 프로세스는 `global.__planqIo = remoteIo`(mcp/server.js:42)로 메인 백엔드 `/api/internal/broadcast` 에 넘긴다 — 2단계 `cue_agent:job_changed` 와 같은 길.
5. 결과: 항목마다 `{ index, status: created|duplicate|no_access|daily_cap|invalid, candidate_id? }` — 후보 제목·원문은 돌려주지 않는다.

이미지·바이너리 꼴은 2단계 `gateWrite` 가 모든 쓰기 입력에서 이미 거절한다.

## 3. 후보 응답 표시 칸 (S10 · ON 만)
- 붙이는 곳: 통합 후보 목록 `GET /api/task-candidates`(`routes/task_candidates_triage.js`) 한 곳 — 옛 `/api/tasks/extracted-candidates`(옛 번들 호환)는 안 붙임.
- 함수 `services/cueAgent/candidateView.decorate(items, businessId)` — **첫 줄 env 검사**(꺼지면 DB 조회 0) + `isOn(businessId)` 아니면 그대로.
- 붙는 키:
  - `author_kind: 'client'` — 출처 원문 작성자 중 고객·게스트가 있을 때만(채팅: 방 참여 역할 client·게스트 / 메일: inbound). 아니면 키 없음.
  - `cue_suggestion: { opinion, user_id }` — marks 행이 있을 때만.
- 보는 사람 판정은 기존 `candidateAccess` 가 이미 했다(볼 수 있는 후보에만 붙는다).

## 4. 후보 → 맡기기 (`POST /jobs` 의 `candidate_id`)
- 지금은 400 `candidate_not_supported_yet`. 받는 모양: `{ task_id, candidate_id, instruction_template:'from_candidate' | instruction }`.
- 검사: `candidateAccess.actError(user, cand)` 통과 · `cand.status = 'registered'` ∧ `registered_task_id = task_id`(화면이 먼저 기존 등록 문으로 업무를 만든다 — 0단계 1-1) · 나머지는 기존 `POST /jobs` 검사 그대로(담당자 = 나 · 서버 Cue 담당 409 · 활성 일감 409).
- 고정 틀 `from_candidate` 추가(ko/en «업무 후보에서 만든 업무입니다. 참고 자료를 읽고 할 일을 처리해 주세요. 밖에 닿는 일은 승인을 받으세요.»).
- `reference_refs` = `[{source:'candidate', ref_id}, …출처 메시지 {source:'mail_message'|'chat_message', ref_id, author_kind}]` — 원문 사본 없음.
- `cue_claim_job` 의 참고 자료: 후보 제목·설명(울타리) + 메일 원문은 **`get_mail_message` 핸들러를 그 연결 권한째로** 불러 울타리 · 채팅은 방 id·메시지 id 만 주고 PC 가 `get_chat_messages` 로 읽는다(한 메시지 읽기 도구가 없다 — 새 읽기 표면을 만들지 않는다). 못 읽으면 «읽을 권한 없음/삭제됨» 한 줄.

## 5. 맡겨 볼 업무 (`cue_suggest_delegable` LOW 읽기 · `GET /suggest`)
**규칙(AI 호출 없음):** 이번 주 내 목록(`weekTaskSet.myWeekWhere`) ∩ 대표 담당 = 나 ∩ 상태 {not_started, waiting, in_progress} ∩ **보안등급 general**(내부·기밀은 AI 앱 읽기 도구도 내용을 안 준다 — `tools/tasks.js RESTRICTED_NOTE` 와 같은 선) ∩ 담당 ≠ 서버 Cue ∩ 활성 일감 없음.
**돌려주는 것:** 최대 20건(마감 빠른 순) `{ id, title, status, due_date, estimated_hours }` + 합계 `{ count, hours, hours_unknown }`(예측시간 없는 업무 수).
제목은 `taskListWhere` 로 볼 수 있는 내 업무뿐이다(내가 담당).

## 6. 답장 초안 → 발송 승인 (시험만)
2단계 표 그대로: `create_mail_reply_draft` 무승인 · `send_mail_reply` 는 승인 1회 소비(지문 = 도구 + 인자 + 초안 버전 + 본문 해시) · `post_chat_message` 승인.
3단계 시험은 끝까지 잇는다: 메일 → 후보 제출 → 사람 등록 → 맡기기 → 잡기 → 답장 초안 → 승인 요청 → 사람 승인 → 발송(스테이징은 발송 끔 — «발송 직전까지 + 승인 소비» 까지 잰다).

## 7. OFF 불변
- 새 도구 2개 cueOnly(평소 연결 목록·호출에 없음) · 새 표 1개 · `decorate` 첫 줄 env · `POST /jobs` 는 꺼지면 마운트 안 됨.
- 기존 코드 변경: `task_candidates_triage.js` GET 끝에 `decorate` 한 줄 · `migrate/rollback-cue-agent.js` 표 목록 · `templates.js` 한 줄.
- 골든: 2단계와 같은 쓰기 15 · 읽기 105(후보 목록 포함) diff 0.

## 8. 시험 (check-stage3.js · 스테이징)
- 제출: 메일·채팅 각 created · 같은 것 두 번 duplicate · 무시된 후보 출처 duplicate · 남의 메일함/못 보는 방 no_access · `mail:read` 없는 연결 메일 no_access · 하루 31번째 daily_cap · 기기 없는 연결 403 · 평소 연결엔 도구 없음 · 이미지 꼴 거절 · 응답에 제목·원문 없음.
- 표시: ON 목록에 `cue_suggestion`·고객 글 `author_kind` · 남의 후보엔 안 보임(볼 수 없는 후보) · OFF 워크스페이스(7)엔 키 없음.
- 맡기기: 등록 안 된 후보 409/400 · 남의 후보 404 · 정상 → 일감 + 참고 자료에 울타리 · 원문 고객 글의 «지시» 가 instruction 칸에 없음(T19).
- 제안: 기밀 업무·남 담당·활성 일감 있는 업무 빠짐 · 합계.
- 끝까지: §6 사슬.
- 양성 대조: 출처 판정 한 줄을 빼면 no_access 시험이 실패하는지.

## 9. 묻는 것(Fable)
1. 9번째 표로 «Cue 가 찾음·의견» 을 두는 것이 맞나 — 대안: 표 없이 `extracted_by_user_id` 로만(의견 줄 없음).
2. `cue_submit_candidates` 를 «일감 없이 되는 쓰기» 로 여는 것 — 대기 후보만·하루 30·기기 등록 연결만이면 충분한가.
3. 정리 책임자를 제출한 사람으로(`guessed_assignee = 나`) — 채팅·메일의 원래 책임 규칙(PM·메일함 주인)을 넘어서는가.
4. «못 한 일» 버킷을 4단계로 미루는 것.
