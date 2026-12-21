# OpenAI 옛 모델 종료(2027-01-14) — 대체 모델 조사·교체 (2026-12-21 · 방 3f370d54 · [Opus])

## 1. 공식 확인 (developers.openai.com — 2026-12-21 읽음)
| 모델 | 종료일 | 공식 대체 | 출처 |
|---|---|---|---|
| gpt-4o · gpt-4o-mini · gpt-4.1 · gpt-4.1-mini | **2027-01-14** (알림 2026-10-14) | `gpt-6-luna` | /api/docs/deprecations |
| gpt-4.1-nano | **이미 종료 2026-10-23** | `gpt-5.6-luna` | 같은 문서 «Past» |
| gpt-4o-mini-tts | 2027-01-06 | gpt-realtime-2.1-mini(Realtime API 전용) | 같은 문서 |
| gpt-5.1 (Cue 답·문서 수정 등) | 2027-04-01 (알림 10-01) | `gpt-6.2-sol` | 같은 문서 — **이번 범위 밖, 3월 전에 따로** |
| text-embedding-3-small | 종료 예정 없음 | — | — |

실호출(dev 키, 12-21): `gpt-4.1-nano` → **404 «has been deprecated»** · `gpt-4o-mini` 200.

## 2. 가격 (Standard, 1M 토큰 USD · /api/docs/pricing)
| 모델 | 입력 | 캐시 입력 | 출력 |
|---|---|---|---|
| gpt-4o-mini (지금) | 0.15 | 0.075 | 0.60 |
| gpt-4.1-mini (지금) | 0.40 | 0.10 | 1.60 |
| **gpt-6-luna** | **0.10** | 0.01 | **0.50** |
| gpt-5.6-luna | 0.20 | 0.02 | 1.20 |
| gpt-5.4-nano (2027-04-01 종료) | 0.20 | 0.02 | 1.25 |
| gpt-5.4-mini | 0.75 | 0.075 | 4.50 |

운영 실비 장부(ai_usage_daily, 12-07~12-21 2주) 토큰으로 다시 계산: gpt-4o-mini 대상 315만 입력·10.6만 출력
→ 지금 $0.534 · gpt-6-luna $0.365(−32%) · gpt-5.6-luna $0.750 · gpt-5.4-nano $0.756 · gpt-5.4-mini $2.813.
gpt-4.1-mini 대상(kb_help 5회) $0.0057 → luna $0.0015.

## 3. 쓰는 곳 (코드 기준)
- 서버 게이트웨이 `dev-backend/services/llm.js` PURPOSES — gpt-4o-mini 24 용도(task_extract·sale_extract·task_plan·task_plan_list·routine_plan·cue_learn·task_estimate·mail_reply·mail_summary·sale_summary·card_read·translation·translation_long·kb_extract·kb_tags·docs_generate·brief·report·wiki_cluster·template·payroll_preset·payroll_extract·invoice_draft·generic) · gpt-4.1-mini 2 용도(bizreg_read 사업자등록증 읽기 · kb_help 도움말 답).
- 서버 직접 지정 `cue_orchestrator.js` MODEL_MINI(요약·문서 초안·메일 답장·메일/채팅 작성·스레드 요약 5곳) · MODEL_NANO(정의만, 안 씀).
- 원장 라벨만(실제 모델은 게이트웨이): `task_extractor.js` MODEL · `chatFileExtract.js` MODEL · `agent/execute.js` 'gpt-4.1-nano'(0토큰 기록) · `mailBrief.js` SUMMARY_MODEL_TAG(캐시 꼬리표).
- Q Note `q-note/services/llm_service.py` — LLM_MODEL(실시간 정제·질문 판정, 기본값 gpt-4.1-nano 이지만 dev·운영 .env 가 gpt-4o-mini 로 덮음 — 그래서 nano 종료에도 살아 있음) · LLM_MODEL_ANSWER(답·요약 등 기본 gpt-4o-mini, .env 없음).
- 운영 env 덮어쓰기: backend `.env` 에 LLM_MODEL_* 없음 · q-note `.env` `LLM_MODEL=gpt-4o-mini`(운영 반영 때 같이 바꿔야 함).
- 시험 스크립트 `q-note/scripts/multilang_bench/tts.py` gpt-4o-mini-tts(1/6 종료 — 운영 경로 아님).

## 4. gpt-6-luna 호출 조건 (실측 12-21)
- `max_tokens` ❌(400) → `max_completion_tokens`.
- 기본 추론 medium — «Apple» 한 단어에 추론 73토큰. 짧은 상한(질문 판정 20)이면 본문 0자 → **`reasoning_effort: 'none'` 필수**(추론 0).
- temperature: none 일 때 0·0.2·0.6 받음, none 아니면 1 만(400). `minimal` 은 400.
- JSON 모드·이미지 입력·24시간 프롬프트 캐시 받음.
- 준비 반영: `llm.js modelCaps` gpt-6 계열 = max_completion_tokens + reasoning_effort none + temperature · `q-note/services/ai_usage._adapt_model_params`(SDK 1.54 에 인자가 없어 extra_body) · `llmPricing` gpt-6-luna 단가.

## 5. 같은 입력 비교 (dev 키 · 1회씩)
| 일 | 4o-mini | 6-luna | 5.6-luna | 5.4-mini |
|---|---|---|---|---|
| 한→영 번역 | 1.4s 정확 | 1.2s 정확·자연 | 1.8s | 1.7s |
| 할 일 추출 JSON | 1.6s · **날짜 2023-10-27 지어냄** | 1.3s «이번 주 금요일» 그대로 | 1.5s | 1.4s |
| 질문 판정 | 0.8s yes | 0.9s yes | 0.7s | 1.0s |
| 메일 답장 초안 | 1.5s | 1.1s · 날짜 약속 없음 | 1.7s | 1.1s |
| 사업자등록증 읽기(이미지) | 4.1-mini 3.2s · 입력 3130 | 2.1s · 입력 2331 · 칸 모두 맞음 | | |

## 6. 교체 (2026-12-21 · Irene «권고대로» ①)
- 바꾼 것: llm.js PURPOSES gpt-4o-mini 24 + gpt-4.1-mini 2 → gpt-6-luna · cue_orchestrator MODEL_MINI(MODEL_NANO 지움) · 원장 라벨(task_extractor·chatFileExtract = 게이트웨이 해석값 · agent/execute) · q-note 기본값 · dev q-note .env.
- **꺼진 모델 이름이 env 에 남아도 안 쓴다** — Node `resolve`(RETIRED_MODELS) · q-note `_model_env`(경고 로그 후 기본값). 운영 q-note `.env` `LLM_MODEL=gpt-4o-mini` 는 배포만으로 gpt-6-luna 가 된다(지워도 됨).
- 일부러 그대로: mailBrief 요약 꼬리표 `gpt-4o-mini@3`(지시문 판 표지 — 바꾸면 저장 요약 전부 재생성) · 단가표 옛 모델 행(지난 원장 계산용).
- 검증(dev 실호출): 용도 26건 답 옴(fallback 0) · 번역·메일 답장·스레드 요약·할 일 추출(라벨 gpt-6-luna)·실비 장부·Cue 원장 · 사업자등록증 읽기 luna = 4.1-mini 같은 값(글자 없는 그림 거절) · Q Note 정제/번역·빠른 질문 판정·번역·말하는 중 번역·요약(«3만 2천» 보존)·노트에게 묻기·답변 생성.
- 질문 판정이 더 엄격해짐(80발화 27 → 16·15·16) — Fable verify PASS(기준대로가 된 것) · 기준 구멍(한국어 예/아니오 질문)은 별도 설계.
- 남은 것: gpt-5.1 → 2027-04-01 종료(대체 gpt-6.2-sol) · 시험 스크립트 multilang_bench/tts.py gpt-4o-mini-tts 1/6 종료(운영 경로 아님).
