# AI 비용 한 화면 — 운영 화면에서 개발 비용까지 (2026-12-25 · 방 a4ba087c)

> Irene: «운영 플랫폼 관리자 «AI 사용량» 에서 개발하면서 쓴 AI 비용까지 한 번에 보이게 해 줘. 개발 서버의 AI 한도는 낮추지 않는다.»
> 앞선 것: `AI_COST_AUDIT_2026-12-05.md` §8(장부·브레이크) · §17(OpenAI 실제 지출) · `admin_ai_usage.js` · `aiUsageGroups.js`

## 1. 사실 (2026-12-25 실측)
- 개발·운영은 DB·서버가 다르고 같은 OpenAI 계정을 쓴다(VOCA Bank 도 같은 계정). 장부 `ai_usage_daily`(UTC 날짜)는 각 서버에 따로. 운영 `aiBudget` 는 그 표 SUM 으로 하루 한도를 판정한다 → 섞으면 고객 AI 가 멈춘다.
- 개발 장부는 12-05부터 21일 · 하루 수백 줄 이하. 회사·사람을 접으면 하루 수십 줄. purpose 는 varchar(40), 지금 최장 27자.
- 개발→운영 문은 이미 한 종류 있다: `/api/video-worker`(Bearer 64hex 의 sha256 + IP 허용 목록 · env 없으면 마운트 안 함). 운영 `/api/internal/*` 는 nginx 가 바깥을 막아 쓸 수 없다.
- 개발 서버는 메일이 꺼져 있다(EMAIL_SENDING_ENABLED=false) → 개발의 $1/$3 경보는 Irene 에게 메일로 안 간다.
- business_id=0 줄: 운영 «Q note» 12-23까지(노트 회사 기록 코드가 아직 미배포) · `video_youtube_meta` 등 우리 일 · `task_extract`·`embed` 등 회사를 아는데 빠진 것(예약 작업은 요청 문맥이 없어 0).

## 2. 보내기 — 개발 → 운영 (날짜별 «전체 값» 맞추기)
- 주소 `POST /api/ai-usage-ingest` (운영). 인증 = 영상 작업자와 같은 두 겹(전용 토큰 해시 `AI_USAGE_INGEST_TOKEN_SHA256` + `AI_USAGE_INGEST_ALLOW_IPS`), 실패는 401 하나, env 없으면 마운트 안 함. 분당 60.
- 보내는 모양 — 회사·사람 번호도 뺀다: `{ server:'development', index:[{date,calls,blocked_calls,cost_usd}], days:[{date, rows:[{source,provider,purpose,model,calls,blocked_calls,tokens_in,tokens_cached,tokens_out,cost_usd}]}] }`
- 두 걸음: ① index(장부에 있는 날짜마다 합계)만 보낸다 → 운영이 자기 표 합계와 견줘 다른 날짜 `stale_dates` 를 돌려준다 ② 그 날짜만 days 로(한 번에 7일) 보낸다. 운영은 **그 날짜를 통째로 바꾼다**(한 트랜잭션: DELETE 그 날짜 + INSERT). 더하기가 없으니 두 번 보내도 같다. 12-05 이후 옛 기록도 첫 회차에 같은 길로 들어온다(백필 스크립트 없음). 끊긴 날·놓친 날도 다음 회차에 스스로 맞는다.
- 겹침: `ai_usage_external_sync` 의 server 행을 FOR UPDATE 로 잡고 바꾼다. `sent_at` 이 마지막 받은 것보다 옛것이면 days 를 버린다(409 아님 — `ignored:true`).
- 개발 장부에서 날짜가 통째로 사라지면(개발 DB 되돌림) 운영 것은 **남긴다**(쓴 돈은 사실).
- 보내는 쪽 `services/aiUsagePush.js` — 10분마다 + 서버 켜고 1분 뒤. `AI_USAGE_PUSH_URL`·`AI_USAGE_PUSH_TOKEN` 이 있고 NODE_ENV≠production 일 때만. 실패는 경고 로그만(다음 회차).
- 값 검증(받는 쪽): 날짜 형식·2026-12-01~내일(UTC)·이름 문자 `[A-Za-z0-9_.:@-]`·음수·비정상 큰 값 거절·하루 500줄·7일 상한. 하나라도 틀리면 그 요청 전체 400(반만 저장하지 않음). 금액은 보낸 값 그대로(개발이 이미 같은 단가표로 셈).

## 3. 표 (새로 2개 · 기존 1칸 넓힘)
- `ai_usage_external_daily` — server, usage_date, source, provider, purpose(80), model, calls, blocked_calls, tokens_*, cost_usd decimal(12,6) · UNIQUE(server,usage_date,source,provider,purpose,model). 운영 `ai_usage_daily`·`aiBudget`·사용 통계는 이 표를 읽지 않는다.
- `ai_usage_external_sync` — server PK, last_received_at, last_sent_at.
- `ai_usage_daily.purpose` 40 → 80 (시험 이름을 붙이려고).

## 4. 시험 이름
- 용도 뒤에 `@이름`: `kb_answer@voice-check`. 붙는 곳: ① HTTP 머리글 `X-PlanQ-Ai-Test: 이름` (Node `aiUsageContext`·Q note 미들웨어) ② 스크립트에서 env `PLANQ_AI_TEST=이름`(게이트웨이를 직접 부르는 시험).
- **운영에서는 무시**(NODE_ENV=production 이면 `@` 뒤를 버림 — record 한 곳). 이름은 `[a-z0-9_-]{1,30}`.
- 자동으로: e2e 하니스(`gate-header.js` 가 이미 dev 주소 요청에만 머리글을 붙인다)가 실행 파일 이름/스위트 이름을 붙인다. 손으로 시험하는 방은 `.claude/rules/` 에 한 줄 규칙.
- 이름 없는 개발 호출은 화면에 «이름 없음».

## 5. 화면 맨 위
`GET /api/admin/ai-usage/overview` → 오늘·이번 달(UTC) × {운영, 개발, 합계, OpenAI 실제, 차이}. 모두 provider='openai' 만(차이를 같은 것끼리 재려고).
- 운영 서버: 운영=자기 장부, 개발=`ai_usage_external_daily`. 개발 서버: 개발=자기 장부, 운영=null(«운영 화면에서만 보임»). 한쪽이 null 이면 합계·차이도 null.
- OpenAI 실제: `providerCredit.status('openai')` 의 month_usd + 새 today_usd. 키 없음 «연결 안 됨» · 못 읽음 «지금 못 읽음». 차이 = 실제 − 합계(음수도 그대로, OpenAI 집계가 늦을 수 있다고 안내).
- 마지막으로 받은 시각. 1시간 넘게 안 왔으면 주황.
- «개발» 을 누르면 `GET /api/admin/ai-usage/dev?days=` : 날짜(펼치면 용도·시험 이름·모델별 횟수·금액). 날짜 합 = 개발 합.
- 기존 «OpenAI 실제 지출» 카드는 프로젝트별 줄만 남겨 맨 위에 합친다.

## 6. «워크스페이스 없음» 나누기 (business_id=0)
한 함수 `services/aiUsageNoWorkspace.kindOf(row, cutoff)`:
- `platform` PlanQ 자체 작업 — purpose 가 우리 일 목록(영상·SNS·새 소식·위키 묶기·관리자 답장·공개 안내 챗봇·모델 비교 시험 등, 목록 한 곳)
- `meeting_old` 회의 기록(예전 기록) — source='qnote' 이고 날짜 ≤ «이 장부에 회사가 적힌 첫 Q note 줄의 날짜»(없으면 전부)
- `unresolved` 회사 확인 안 됨 — 나머지. 지난 기록은 추정해 채우지 않는다.
세 줄의 합 = business_id 0 줄. 각각 금액·횟수·용도 목록.

## 7. 앞으로 회사로 적기
- `callLLM`·`callLLMImage`·`embed`(→`embedText`)를 부르는 모든 곳이 `ctx: { businessId }` 를 명시한다(그 함수가 이미 한도 확인·기록에 쓰는 서버 판정 값). 회사가 정말 없는 우리 일은 `ctx: { platform: true }` — 관리자 창의 워크스페이스 머리글을 물려받지 않고 0 으로 적는다.
- 가드 `aiowner`: routes·services 의 게이트웨이 호출에 ctx 가 없으면 실패(새 AI 기능이 또 빠지지 않게).

## 8. 알림 (운영)
- 받아서 저장한 뒤 «오늘 또는 어제(UTC)» 의 개발 합계가 $1 / $3 이상이면 `notifyPlatformAdmins`(기존 payment 종류 — 메일·종·푸시). 하루 단계마다 1번: `ai_budget_alerts` 의 level `dev_1`·`dev_3`(INSERT IGNORE). 한 번에 $3 을 넘으면 $3 것만 보내고 $1 도 보낸 것으로 적는다. 발송이 통째로 실패하면 표시를 지워 다음 회차에 다시. 그보다 옛 날짜(첫 옮김)는 알리지 않는다. 개발을 멈추지 않는다.

## 9. 운영 연결(Irene 이 배포를 누른 뒤)
- 열쇠: 개발 .env 토큰은 이 방이 만든다. 운영 .env 에는 해시·IP 두 줄이 필요 → `scripts/set-ai-usage-link.sh`(운영 .env 사본 뒤 두 줄, 값은 화면에 안 나옴). 이 방은 운영에 쓰지 않고 Irene 가 실행.
- 되돌리기: 운영 .env 두 줄 삭제 + 다시 켜기 = 주소 사라짐. 표는 남아도 아무도 안 읽는다.

## 10. Fable 설계 판정 (2026-12-25 · DESIGN-FIX → 아래를 고쳐 적고 구현) — 위 본문과 다르면 이 절이 이긴다
1. **자체 작업 가르기** — 모델 설정용 purpose 와 장부용 이름을 나눈다. `ctx.platform` 호출은 장부에 플랫폼 용도(`usageDomains` platform 사전) 그대로, 사전에 없으면 `pf_` 를 붙여 적는다(`pf_kb_help`·`pf_embed`). 가르는 목록은 `usageAnalytics/usageDomains.js` 하나. 지난 `kb_help`·`embed`·`generic` 은 «확인 안 됨» 에 둔다(추정 안 함).
2. **시험 이름은 따로 넘긴다** — `test` 칸(Q note 집계 키 포함) → `aiBudget.record({ testName })` 한 곳에서만 `@이름` 을 붙이고 운영이면 버린다.
3. **날짜 하나 = 요청 하나, 최신 날짜부터**. 거절된 날짜는 건너뛴다. 하루 1,000줄이 넘으면 작은 줄을 `other` 로 접어 합계를 지킨다. 끝에 index 를 한 번 더 보내 «안 맞은 날짜» 수를 남기고 화면에 보인다.
4. `platform:true` → 회사 0 확정 · `callLLMImage` 도 ctx · 가드 `aiowner` 0건 · ctx 의 businessId 는 DB 행이나 권한 확인을 거친 값만(요청 본문 값 그대로 금지).
5. 알림 표시를 지우는 조건 = 반환에 error 가 있거나 보낸 관리자 0명. 6. 12시간 넘게 못 받으면 `dev_stale` 알림 1번(끊긴 사건마다). 7. 그저께까지의 날짜는 합계가 줄어드는 교체를 거부. 8. 회의 기준일은 장부 전체에서. 9. 차이 이름 «PlanQ 밖(VOCA Bank 등) 또는 모름». 10. 시험 머리글은 관문 토큰 유무와 분리.

## 11. 캐시 쓰기 요금 (2027-01-02 · 방 a60e8e27)
- **사실** — 공식 안내(guides/prompt-caching·pricing): GPT-5.6 이후 모델은 1,024토큰 넘는 입력을 저절로 캐시에 적고 그 몫을 입력 단가 **대신** 1.25배(30분 보관)로 받는다. 더해지는 요금이 아니다. gpt-5.1 등 앞 모델은 쓰기 요금이 없다.
- **응답 실측**(chat completions · 보통/흘려 받기) — `usage.prompt_tokens_details.cache_write_tokens`. `prompt_tokens` 안에 들어 있다(2125 = 쓰기 2122 + 일반 3). gpt-5.1 응답에는 칸이 없다.
- **식** — (입력 − 적중 − 쓰기)×입력 + 적중×적중단가 + 쓰기×쓰기단가 + 출력×출력단가. `services/llmPricing.costOf` 한 곳. 부르는 곳: 장부·하루 한도(`aiBudget.record`) · Cue 원장(`recordUsage`) · 홈 체험 시간 몫(`homeTry`). Q note 는 토큰만 `tokens_cache_write` 로 보낸다.
- Cue 원장(`cue_usage`)은 적중 토큰을 넘기던 호출부 6곳만 쓰기 몫도 넘긴다. 나머지는 적중 할인도 쓰기 할증도 없이 정가(원래대로).
- 장부에 쓰기 토큰 칸은 두지 않았다 — 금액만 맞춘다. 지난 기록은 고치지 않는다.
- **12월 차이의 크기** — terra $0.195 중 약 $0.16, luna 는 12-24 하루 $0.372 중 많아야 $0.058 이 쓰기 요금이다. luna 나머지 약 $0.31 은 그날 장부를 거치지 않은 호출로 보인다(모델 비교 시험 날 · 추정). 다른 날 luna 차이는 하루 $0.04 미만.
- 검사: `dev-backend/scripts/check-ai-cost-calc.js`(`--live` = 진짜 호출 뒤 장부 대조).
