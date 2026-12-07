# 공통 지시 — PlanQ «업무관리 자동화» Phase 1 이벤트 감사 (읽기 전용)

## 목적
PlanQ(B2B 업무 SaaS, /opt/planq)에 «사람이 일하면 PlanQ 가 업무 상태·완료·추출을 스스로 관리» 하는 엔진을 만들려 한다.
지금은 개발하지 않는다. 그 전에 **모든 기능에서 일어나는 업무 관련 행동이 실제로 기록되고 있는지** 전수 감사한다.
현재 기록되는 것만 보는 게 아니라 «기능 기준으로 기록돼야 할 행동»을 먼저 정의하고, 실제 기록 여부를 검증한다.

## 절대 규칙
- 코드·DB·설정·파일 수정 금지. 쓰기는 오직 이 폴더 `/home/irene/.claude/jobs/c3e54f8b/tmp/audit/` 의 본인 결과 파일 하나.
- DB 는 **개발 DB SELECT 만**: `cd /opt/planq/dev-backend && MYSQL_PWD="$(grep ^DB_PASSWORD .env | cut -d= -f2-)" mysql -u planq_admin planq_dev_db -e "SELECT ..."`
  INSERT/UPDATE/DELETE/ALTER 금지. 운영 서버 접속 금지. 메일·푸시·청구 발송 금지. API 호출로 쓰기 금지.
- 비밀값(토큰·비밀번호·개인 본문)을 결과 파일에 옮기지 않는다. 개수·날짜·액션 이름만.
- 코드가 «있다» 는 이유로 «정상 기록» 판정 금지. 실제 실행 경로(라우트 → 서비스 → 저장)를 따라가고, 가능하면 dev DB 에 실제 행이 최근에 쌓이는지(개수·최신 created_at·action 이름 분포) 확인한다. 확인 못 하면 «검증 필요» 로 두고 이유를 쓴다.

## 이미 아는 이벤트 기반 (중복 조사 말고 이것을 기준으로 대조)
- 감사 원장 `audit_logs` (모델 AuditLog) — `services/auditService.js` 의 writeAudit(await) / createAuditLog / logAudit(req) — fire-and-forget, old/new JSON 마스킹, acting_for_user_id(Cue·에이전트 대리), retain_until.
- 상태 이력 테이블: task_status_history, project_status_history, invoice_status_history, payroll_status_history, client_stage_history, bill_events, attendance_events, q_record_audit, social_post_logs, email_logs, push_logs, gdrive_sync_logs, qnote_usage_events, project_history_entries, history_overrides.
- 통합 읽기 뷰 `services/event_stream.js`(6 원장 병합) + `routes/activity.js`(owner/admin 활동 타임라인).
- 업무 후보(추출) `task_candidates`(TaskCandidate) — 대화·메일 스레드·Q note 출처. `services/task_extractor.js`, `taskExtractorScheduler.js`, `mailAutoExtract.js`, `voiceCandidates.js`, `saleExtract.js`, `candidateCleanup.js`.
- 업무 상태 전이 `routes/task_workflow.js`, `services/taskTransition.js`. AI 에이전트(MCP) 쓰기 표면 `services/agent/registry.js`·`services/agent/tools`. Cue(내부 AI) `services/cue_*`.
- 규칙 파일 `.claude/rules/*.md` 에 영역별 계약이 있다 — 그 영역 파일을 Read 하면 도움이 된다(특히 qtask.md, db-schema.md, realtime.md, ops-backend.md).

## 각 행동(행)마다 확인할 것
1 행동/시스템 동작 · 2 기록돼야 할 이벤트 · 3 실제 기록 여부 · 4 발생 시점 · 5 실행 주체(사람/AI(Cue·외부 에이전트)/시스템 cron) 구분 가능한가
6 대상·관련 업무/프로젝트/고객 연결 키가 남는가 · 7 변경 전후 값 · 8 성공/실패 결과(실패도 남는가) · 9 기록 위치(테이블/파일:줄)
10 누락·중복 가능성(예: 다른 경로(MCP·Cue·일괄·cron)로 바꾸면 안 남음) · 11 업무관리 자동화 활용(완료 근거/진행/대기/신규 업무 발견/지연) · 12 개인정보·권한 문제

분류: **정상 기록 / 불완전 기록 / 미기록 / 기록 오류 / 검증 필요 / 기록 불필요**

## 결과 파일 형식 (Markdown, 한국어, 코드 용어는 쉬운 말 + 괄호 안 원어)
1. `## 영역 이름` + 조사 범위(본 파일 목록) · 조사 못 한 범위
2. 기능 목록(메뉴·화면·백엔드 라우트)
3. 이벤트 인벤토리 표 — 열: 기능 | 사용자 행동/시스템 동작 | 필요 이벤트 | 현재 상태(분류) | 기록 위치(파일:줄·테이블) | 주체 구분 | 전후값 | 연결 키(업무/프로젝트/고객) | 자동화 활용 | 문제점 | 개선안 | 근거(코드 위치 + DB 실측 숫자)
   행은 «업무 판단에 쓸 만한 것» 우선, 하지만 빠짐없이 (사소한 UI 설정은 묶어 한 줄).
4. dev DB 실측 요약(테이블·action 별 최근 90일 행수·최신 시각) — 쿼리 그대로 적기
5. 이 영역의 문제점 상위 5 · 자동화에 바로 쓸 수 있는 데이터 · 추가 수집 필요 데이터 · 개선 우선순위(높/중/낮) · 난이도·위험
6. 검증 못 한 항목과 이유
마지막 응답(나에게 돌려줄 것)은 10줄 이내 요약 + 결과 파일 경로만.
