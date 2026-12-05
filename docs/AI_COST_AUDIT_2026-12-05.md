# OpenAI 사용량 출처 조사 + 청구 적합성·모델 배치 (2026-12-05 · [Opus] · 읽기만, 설정 안 바꿈)

> Irene: «OpenAI API 사용량이 갑자기 늘었다 — 출처를 숫자로 가려라» · «실제 고객에게 청구되는 형태와 사용 적합성·가성비» · «퀄리티가 필요한 곳과 아닌 곳 버전 사용을 적합하게»

## 1. 키 — 네 곳이 같은 키 하나
| 어디 | 키 끝 4자리 |
|---|---|
| 개발 백엔드 `dev-backend/.env` | GJ0A |
| 개발 Q note `q-note/.env` | GJ0A |
| 운영 백엔드 `/opt/planq/backend/.env` | GJ0A |
| 운영 Q note `/opt/planq/q-note/.env` | GJ0A |

- OpenAI 대시보드에서 개발·운영·Q note 가 **한 덩어리로 보인다** — 대시보드만으로는 어디서 늘었는지 못 가른다.
- 사용량 API(`/v1/organization/usage/*`·`/costs`)는 이 키로 403 (`api.usage.read` 권한 없음) — 서버에서 OpenAI 쪽 날짜·모델별 숫자는 못 읽었다.
- Lingo·PurpleHere 가 같은 키인지는 **확인 못 함**(다른 솔루션 폴더 읽기가 권한 거부됨).
- Codex CLI 는 API 키가 아니라 ChatGPT 로그인(`auth_mode`, `OPENAI_API_KEY null`) · 마지막 사용 2026-09-16 → 원인 아님.

## 2. 원장 — 개발·운영 모두 늘지 않았다
`cue_usage`(워크스페이스·월·기능 합계 — **날짜별 칸 없음**)

| 월 | 개발 $ | 운영 $ |
|---|---|---|
| 2026-09 | 0.19 | 0.10 |
| 2026-10 | 2.21 | 0.40 |
| 2026-11 | 1.75 | 0.22 |
| 2026-12 (1~5일) | 0.21 | 0.03 |

날짜별로 셀 수 있는 것(최근 14일):
- 운영 Q note OpenAI 호출(로그 `api.openai.com/v1/chat`): 11-19 965 · 11-20 1,271 · 11-23 789 · 11-27 1,351 · **11-28 이후 0**. 회의가 있던 날만(nano·4o-mini). 임베딩 112~190/일 같은 날.
- 운영 Cue 답(`messages.ai_model`): 11-25 1 · 11-30 2 · 12-03 3 (gpt-5.1).
- 운영 메일 번역 하루 0~4 · 메일 AI 요약 0 · 받은 메일 45~166/일(메일마다 AI 안 돎).
- 개발 Q note: 하루 8~46 호출 = health-check(1회에 실제 번역 2건, nano) 4~23회/일.
- 개발 Cue 답: 11-25 16건(그 날 시험) 외 0.

**결론: PlanQ 안에서 잴 수 있는 것은 «갑자기 늘어난 날» 이 없다.** 가장 큰 날은 운영 Q note 회의 날(11-19·20·23·27)이지만 모두 nano·4o-mini 라 금액은 작다.
대시보드에 보인 증가가 크다면 출처는 ① 원장에 안 남는 호출 ② 같은 키를 쓰는 다른 서비스 둘 중 하나 — OpenAI 화면의 날짜·모델·키별 숫자가 있어야 확정된다.

원장에 **안 남는** OpenAI 호출(플랫폼 몫이거나 빠진 것):
- gpt-5.1: 새 소식(`release_note`, 배포 때) · SNS 글(`social_draft`, 관리자 수동) · 영상 대본(`video-engine/ai/*` 4곳 — 마지막 활동 11-17)
- 4o-mini: 보고서 문장(`reportNarrative`) · 위키 질문 묶기(`wikiQuestionCluster`, 매일) · Q note 의 모든 LLM·임베딩
- 원장에 남지만 금액 0: `voice_capture`(음성 할 일, routes/voice.js) · `canvas_draft`(routes/projects.js) — cost_usd 를 0 으로 직접 씀

## 3. 개발서버 자동 실행의 실제 호출
| 자동 실행 | OpenAI 호출 | 하루 추정 |
|---|---|---|
| health-check `qnote` | Q note 번역 2건(nano) / 회 | 8~46건 · ≈ $0.001 |
| 밤 검사(nightly-patrol, 매일 18:00 UTC) | Cue 질문 안 보냄(창 열기만) | 0 에 가까움 — 개발 원장 12월 5일간 Cue 질문 11건 전부 합 $0.21 |
| 작업방 검증 | 원장에 남는 길 | 위 개발 원장에 포함(11월 $1.75) |

→ **검사를 가짜 응답으로 바꿔도 아끼는 돈은 한 달 몇 센트**다.

## 4. 12-01 운영 배포에 gpt-5.1 상향이 있었나 — 없었다
운영 배포 전 백업(`/opt/planq/backups/<시각>/backend.tar.gz` 의 `services/llm.js`) 비교:
- 11-16: gpt-5.1 용도 7개(cue_reply·cue_task·admin_reply·release_note·social_draft·kb_answer·doc_edit)
- 11-22 · 11-30 · **12-01** · 12-05: 8개 — `project_plan` 하나가 11-16~11-22 배포 사이에 더해짐(커밋 cd5c27ba4, 11-16)
- 운영 `.env` 에 `LLM_MODEL_*` 덮어쓰기 없음. q-note 는 nano·4o-mini 그대로.

## 5. 고객 청구 형태와 원가 — Cue 질문이 원가 대비 비싸다
청구: **Cue 1회 = 기능과 상관없이 1회**(`cue_actions_monthly`) · Q note 는 분(`qnote_minutes_monthly`, 원가는 주로 Deepgram).

기능별 1회 원가(원장 9~12월, 개발·운영):
| 기능(action_type) | 모델 | 1회 입력 토큰 | 1회 원가 |
|---|---|---|---|
| Cue 질문 `help`(kb_answer) | gpt-5.1 | 14,800~19,300 | **$0.013~0.016** |
| Cue 답 `answer`(cue_reply) | gpt-5.1 | 2,900~4,500 | $0.005~0.007 |
| AI 업무 만들기 `ai_task_create` | gpt-5.1/4o-mini | 2,700~2,900 | $0.0007~0.0056 |
| 문서 AI 고치기 `docs_edit` | gpt-5.1 | ~1,000 | $0.003~0.0095 |
| 사업자등록증 읽기 | gpt-4.1-mini | 3,300 | $0.0012 |
| 업무 뽑기·메일 답·번역·요약 등 | 4o-mini | 500~2,400 | $0.0002~0.0004 |
| 지식 문서 넣기 `kb_embed` | embedding | 160~200 | **$0.00004 — 그런데 1회로 셈** |
| 외부 AI 앱 `agent_tool` | (고객 쪽 AI) | 0 | $0 — 1회로 셈(운영 11월 419회) |

플랜 손익(Cue 를 전부 «질문» 으로 쓰는 최악 · 질문 $0.016 기준):
| | 가격 | 한도 | 최악 원가 | 원가/가격 |
|---|---|---|---|---|
| Free | 0 | 20 | $0.32 | — |
| Starter | $9 | 50 | $0.80 | 9% |
| Basic | $39 | 1,500 | $24 | 62% |
| **Pro** | $79 | 7,500 | **$120** | **152% — 적자** |
| 추가 1,000회 | $5 (₩4,900) | 1,000 | $16 | **320% — 적자** |
(질문 $0.005 짜리 «답» 만 쓰면 Pro $37·추가 $5 → 본전.)

부수 발견: 운영 Q note 사용량 보내기 실패 2번(11-19·11-27 각 1, `FINAL flush failed session=102`) — 그 회의의 마지막 구간 분이 고객 사용량에 안 들어갔다(고객 쪽에 유리한 누락, 작음).

## 6. 모델 배치 — 품질이 필요한 곳 / 아닌 곳
| 용도 | 지금 | 판단 |
|---|---|---|
| Cue 답(고객에게 나가는 답)·Cue 업무 실행·문서 고치기·프로젝트 일정 | gpt-5.1 | 품질이 곧 기능 — **유지** |
| Cue 질문(검색창·Q helper·게스트 안내) | gpt-5.1, 입력 ~1.5~2만 토큰 | 원가 1위. **문맥을 줄이는 게 먼저**(모델보다 효과 큼) · 메뉴 위치 같은 쉬운 질문만 작은 모델로 나누는 안은 품질 비교 시험 뒤 |
| 관리자 답장 초안·새 소식·SNS 글 | gpt-5.1 | 플랫폼 몫·횟수 적음 — 유지 |
| 금액·날짜 뽑기(급여 명세·청구서·영수증) | 4o-mini | 돈이 걸림 — 4.1-mini 로 올리는 안(1회 +$0.001 수준, 사업자등록증에서 4.1-mini 가 더 정확했던 실측 있음) |
| 업무·메일 뽑기·요약·번역·태그·위키 | 4o-mini | 적합 — 유지 |
| Q note 실시간 다듬기 | 4.1-nano | 속도 우선 — 유지 |

## 7. 줄이는 안 (바꾸는 건 Irene 승인 뒤)
1. **OpenAI 프로젝트 나누기 + 월 한도**(Irene, OpenAI 화면) — 개발 / 운영 백엔드 / Q note 를 다른 키로. 다음부터 대시보드에서 바로 갈린다. 개발 키에 월 한도.
2. **Cue 질문 원가 낮추기** — 문맥 1.5~2만 → 8천 이하 목표, 쉬운 질문 작은 모델(품질 비교 시험 포함). Fable 설계 1회.
3. **Cue 횟수 세는 법 고치기 + 요금 손익 맞추기** — 문서 넣기(`kb_embed`)는 0회 · Cue 질문 무게(예: 1질문=3회) 또는 Pro 한도·추가 1,000회 가격 조정 · `voice_capture`·`canvas_draft` 원장에 실제 비용. Fable calc 1회 → Irene 결정.
4. 검사 가짜 응답 — 아끼는 돈이 한 달 몇 센트라 **하지 않음 권고**.

## 8. 지금 상태 해결 — 실비 장부 + 일일 브레이크 (2026-12-05 · 방 7cd083b5 · [Opus] 구현 · Fable 설계 DESIGN-READY)

> Irene: «결제가 막 되고 있어. 고객도 없는데. 이걸 어떻게 운영해? fable이 검토하고 일단 지금 상태를 해결해.»

### Fable 판정 요지
- PlanQ 가 실제로 쓴 AI 값은 한 달 2~3달러 수준(Q note 를 더해도 하루 몇 센트). 카드에 그보다 큰 돈이 여러 번 찍히면 **PlanQ 사용량이 원인일 가능성은 낮다**.
  남는 후보: ① OpenAI **자동 충전**(잔액이 기준 아래로 내려갈 때마다 정한 금액 선결제 — «막 결제된다» 와 가장 닮음) ② 같은 키를 쓰는 다른 서비스 ③ 키 유출 ④ API 가 아닌 ChatGPT 구독 결제.
- **먼저 볼 것**: OpenAI Billing → Payment history + Auto recharge. **지금 당장 멈추는 길**: 자동 충전 끄기. 카드 결제를 멈추는 진짜 장치는 OpenAI 화면의 한도다 — 서버 브레이크는 «PlanQ 가 폭주할 때» 만 막는다.
- Irene 할 일 카드 `todomxakr9h0` 에 합침(결제 내역·자동 충전·환경별 키·월 한도 개발 $10 / 운영 $30).

### 만든 것
| 무엇 | 어디 |
|---|---|
| 단가표 한 곳 | `dev-backend/services/llmPricing.js`(cue_orchestrator 는 다시 내보내기만 · 임베딩 단가 추가 · 모르는 모델: 한도 원장은 0, 실비 장부는 최고가) |
| 실비 장부 `ai_usage_daily` | UTC 날짜 × source(backend/qnote) × provider × business_id × user_id × purpose × model — 한 줄 upsert(`INSERT … ON DUPLICATE KEY UPDATE`). business/user 모르면 0(NULL 아님 — UNIQUE 가 NULL 을 서로 다르게 봄). 운영 `migrate-ai-usage-daily.js`(배포 슬롯) |
| 기록 지점 | 게이트웨이 `services/llm.js` `callLLM`(이미지 포함)·`embed` 성공 직전 — 기다리지 않음. «누구 몫» 은 `services/aiUsageContext`(요청 문맥에 req 참조만, 인증 미들웨어 무변경) |
| 일일 브레이크 | `services/aiBudget` — 1차 `LLM_DAILY_BUDGET_USD`(기본 개발 1 · 운영 3) 넘으면 뒷일(tier background: 위키 묶기·보고서 문장·새 소식·SNS 글·관리자 답장 초안·지식 태그/뽑기·요청 문맥 없는 임베딩) 멈춤 · 2차 `LLM_DAILY_HARD_USD`(개발 3 · 운영 10) 넘으면 전부 멈춤(면제 없음). 막힌 호출은 OpenAI 를 안 부르고 기존 실패 모양(fallback)+`blocked:'budget'`. DB 를 못 읽으면 열어 둔다 |
| Cue 횟수 보호 | 막힌 요청은 고객 Cue 횟수를 깎지 않음(`recordUsage` 한 곳) |
| 알림 | 80%·1차·2차 각 하루 1번 플랫폼 관리자(중복 방지 표 `ai_budget_alerts`) — 오늘 금액·많이 쓴 용도 3개·푸는 법 |
| Q note | `q-note/services/ai_usage.py` 가 OpenAI 클라이언트를 한 번 감쌈(호출부 15곳 그대로) → 60초마다 `/api/internal/ai-usage`(내부 키) · 2차 한도면 다듬기·번역 건너뜀(받아쓰기 그대로) · 백엔드에 못 닿으면 열어 두고 다음에 다시 |
| 검사 | health-check infra «AI 단가표 — 쓰는 모델이 모두 llmPricing 에 있다»(양성 대조: nano 를 빼면 빨강) |

### 자체 검증 숫자
- 동시 20건 기록 → calls 20 · tokens_in 2000 (정확)
- 1차 0.000001 로 낮춤: 뒷일(wiki_cluster) 막힘·OpenAI 안 부름 / 사람이 누른 일(task_estimate) 통과 / 요청 밖 임베딩 null / 알림 1번
- 2차까지 낮춤: 전부 막힘 · Cue 횟수 그대로(1 → 1)
- 실 HTTP: owner 로그인 → AI 추정 1회 → 장부에 user 15 · gpt-4o-mini · 280/26 토큰 · $0.000058 / 내부 주소 키 없으면 403
- 확인 못 함: 장부 하루 합계 ↔ OpenAI 화면 그날 금액 ±10% — 키를 환경별로 나눈 뒤에만 가능

### Fable 완료 검증 — PASS (차단 0, 비차단 11 — `docs/FABLE_GATE_QUEUE.md` 2026-12-05)
- 배포 때 볼 것: 운영 `.env` 의 `LLM_MODEL_*`·Q note `LLM_MODEL` 이 단가표에 있는 모델인지(없으면 최고가로 세어 1차가 일찍 걸림) · 운영 PM2 가 fork 1개인지.

### 남은 것
- 관리자 «AI 사용량» 화면(워크스페이스·사용자별) — 대기열 앞에 있는 일. 이제 `ai_usage_daily` 를 읽으면 된다. 단 business_id 는 서버가 판정한 값(`req.businessId`)만 쓰므로 body 로 워크스페이스를 받는 라우트(AI 추정 등)는 0 으로 남는다 — 화면 만들 때 그런 호출부에 ctx 를 넘길지 정한다.
- 운영 키 교체·운영 반영은 Irene 지시·배포 절차로만.
- 요금 손익(§5) — Fable calc 1회 → Irene 결정(미룸).
