# Q Note 다국어(2·3중 언어) 회의 — 실측과 설계

- Irene 원문(2026-12-08): «내가 한국어로 번역을 만들면 제대로 내용이 입력이 안돼서 나중에 요약을 하거나 내용을 전혀 몰라. 2중 3중 언어로 미팅이 진행될 때 어떻게 해야 하지?»
- 정찰 계획: `.claude/plans/qmxednql5.md` (원인 1~4: 회의 언어 단일 선택 · 단일 언어 STT · 언어 필터 · 요약 출력 언어)

## 1. Deepgram 문서 (2026-12-08 확인)
- 언어표 https://developers.deepgram.com/docs/models-languages-overview — Nova-3 «Multilingual» 행(55개)에 Korean(`ko`)이 **있다**. 단 `multi` 코드와 그 행의 관계는 문서에 명시 없음.
- Nova-2 `multi` = 영·스페인어만 · Flux `flux-general-multi` · nova-3-medical `multi` = 10개 언어(한국어 없음).
- 코드스위칭 문서 https://developers.deepgram.com/docs/multilingual-code-switching — 스트리밍 `endpointing=100` 권장 · `language_hint` 지원.

## 2. 실측 (2026-12-08, [Opus])
시험 녹음: OpenAI TTS 로 만든 36.7초 WAV — 한국어 3문장(여성 목소리)과 영어 2문장(남성 목소리)을 번갈아(ko·en·ko·en·ko).
영어 문장: ① «On our side, we think the launch should move to March fifteenth, because the design review is not finished.» ② «Sure, I will send the final mockups by Friday and schedule a call with the client next Tuesday.»

| 방식 | 한국어 3문장 | 영어 ① | 영어 ② |
|---|---|---|---|
| 업로드 nova-3 `multi` | 다 나옴 | **빠짐** | **빠짐** |
| 업로드 nova-3 `multi` + hint ko,en | 다 나옴 | **빠짐** | **빠짐** |
| 업로드 nova-3 `multi` + hint en | 다 나옴(한국어 단어에 en 표시) | **빠짐** | 나옴 |
| 실시간 nova-3 `multi`(endpointing 100) | 다 나옴 | 뒤 절반만(«Because the design review…») | **빠짐** |
| 실시간 nova-3 `multi` + hint ko,en | 같음 | 뒤 절반만 | **빠짐** |
| 업로드 nova-3 `ko` | 첫 문장 빠짐 | 빠짐 | 엉터리(«I WOW STEM THE FINAL MARK UPS…» conf 0.67) |
| **실시간 nova-3 `ko`** (지금 «회의 언어=한국어») | 다 나옴(conf 0.95~1.00) | **빠짐**(«Thanks.» 만 0.78) | **빠짐** |
| **실시간 nova-3 `en`** | **안 나옴**(한국어는 버림) | 나옴(conf 1.00) | 나옴(conf 0.96~1.00) |
| 업로드 OpenAI gpt-4o-transcribe | 첫 문단만 | 빠짐 | 빠짐 |
| 업로드 OpenAI gpt-4o-mini-transcribe | 다 나옴 | 빠짐 | 빠짐 |

결론:
1. **`multi` 는 한·영 섞인 회의를 못 받는다** — 영어 문장 4번 중 3번 이상 빠짐. 계획 A(회의 언어 여러 개 → `multi`)만으로는 Irene 문제가 안 풀린다(지금보다 나빠질 수도 있다).
2. Irene 증상 그대로 재현: 회의 언어=한국어 실시간 → **영어 발화가 녹취에서 사라진다** → 번역·요약 재료가 없다.
3. **같은 소리를 언어별 단일 스트림 2개(ko·en)로 동시에 받으면, 시간 기준으로 합치면 5문장 전부 정확**(겹친 «Thanks.» 하나는 신뢰도 0.78 vs 0.96 으로 갈림). 단일 스트림은 남의 언어를 대체로 «버린다»(엉터리로 쓰는 경우는 업로드 ko 1번, conf 0.67).
4. 한계: TTS 목소리·잡음 없는 소리 1개. 실제 사람 녹음(억양 섞인 영어·짧은 맞장구)은 확인 못 함.

시험 스크립트·원본 출력: 방 516ea9a6 tmp(보관 안 함 — 위 표가 정본).

## 3. 설계 — [Fable] design 2026-12-08 · VERDICT: DESIGN-READY
조건: 단계 0 실측(사람 녹음) 숫자가 통과해야 1b 출시, 못 넘으면 재판정. 과금 배수는 Irene 답 전까지 권고값 N배를 상수 한 곳에 두고 구현하되 운영 반영은 답 뒤.

### 3-1. 구조 — 언어별 단일 스트림 N개 + 서버 병합
- 1개 언어 = 지금 그대로(연결 1개, 병합기 안 지남 — 회귀 0).
- 2~3개 언어 = 언어마다 `DeepgramSession(language=그 언어)` + 각자 `DgLink`, 같은 오디오를 모두에게. 결과는 순수 모듈 병합기(예 `services/stt_merge.py`) → 기존 commit 파이프라인 한 벌.
- 최대 3개, **첫 출시는 2개**(3개는 실측 뒤). **새 세션에서 `multi` 는 쓰지 않는다** — `_resolve_deepgram_language` → 언어 목록을 돌려주는 함수로. 언어 없는 옛 길(`multi` 기본)은 범위 밖·후속.
- 채널별 언어(온라인 나=ko·상대=en)는 단독 해법 아님 — 2단계 비용 절감 옵션.
- 스트림 하나가 끝내 못 이어지면 조용히 남은 언어로 계속하지 않고 `stt_disconnected` 로 멈춤(조용한 단일 언어 강등 = Irene 증상). 잠깐 재연결 중에는 나머지로 계속.
- 구현 전 확인: Deepgram 계정 동시 스트리밍 연결 한도. 업로드 파일(`audio_upload.py` `multi`)은 별도 실측·별도 판정.

### 3-2. 병합 규칙 (잠정 상수 0.3초·0.05·1.2초는 단계 0 실측으로 확정)
1. 단위 = `is_final` 조각. 같은 0초 시간축(재연결은 스트림별 `DgLink.time_offset`). 채널별 따로.
2. 조각마다 단어 목록(시각·신뢰도) 내부 전달. 빈 결과 = 그 스트림 워터마크.
3. 보류: 다른 살아 있는 스트림 워터마크가 `e−0.2초` 를 넘거나 1.2초 지나면 판정.
4. 겹침: 겹친 구간에 한쪽 단어가 없으면 충돌 아님(둘 다, 시작 시각 순). 양쪽 다 있고 겹침 ≥0.3초 = 충돌 → 겹친 단어 평균 신뢰도 높은 쪽. 동률(차 <0.05) → ① 글자가 스트림 언어와 안 맞는 쪽이 짐 ② 그 채널 직전 확정 언어. 진 쪽은 겹친 단어만 버림.
5. 신뢰도 절대 하한 없음. 진 조각은 본문 없이 언어·길이·신뢰도만 로그.
6. commit 조건 기존 3개 + «언어가 바뀌면 commit». 한 발화 행 = 한 언어.
7. endpointing 그대로(500 · utterance_end 2000). keyterm 모든 스트림.
8. 화면 이벤트는 한 줄 — final 은 병합 뒤 것만, interim 은 채널마다 최근 1초 신뢰도 최고 스트림 것만. 화면 계약 불변.
9. 화자: 온라인 ch0=나. 대면·상대는 스트림별 이름공간(첫 언어 스트림은 지금 번호). 두 언어 쓰는 사람이 화자 2명으로 보일 수 있음 — 목소리 프로필·수동 합치기로, 자동 합치기는 3단계.
10. «직전 발화와 같은 글이면 skip» 유지.

### 3-3. 과금 — **Irene 결정 2026-12-08 «권고대로»: 언어 2개 = 1.5배** (구현됨)
- 한도 차감 `billed_seconds = 벽시계 초 × 채널 수 × 배율` — 배율은 `q-note/services/billing_client.LANG_STREAM_QUOTA_FACTOR` 한 곳(1개 1.0 · 2개 1.5). 대면 2개 언어 60초 → 90초 · 온라인 2개 언어 60초 → 180초. 1개 언어는 지금과 같음.
- 원가는 따로 센다 — q-note 가 `stt_seconds`(채널 × 실제 스트림 수)를 보내고 `qnote_usage.cost_usd` 는 그것으로 누적(1.5배로 세면 원가가 25% 덜 잡힌다). 옛 q-note(칸 없음)는 seconds 그대로 · 서버는 stt ≤ seconds×3 으로 자른다.
- `qnote_usage_events.stream_count`(TINYINT NULL 기본 1 · `scripts/migrate-qnote-usage-stream-count.js` 배포 슬롯). UNIQUE·5분 flush·FOR UPDATE·4030 그대로. 스트림 수는 연결 시점 고정.
- 3개 언어는 아직 열지 않는다 — 배율 표에 줄을 더할 때 같이 연다(`MAX_LANG_STREAMS`).
- 원장 행에 `stt_seconds`(실제 처리 초)도 남긴다 — 선불 크레딧 추정·단가 보정(`providerCredit.deepgramSeconds`)이 `COALESCE(stt_seconds, seconds)` 를 센다(Fable 완료 검증 차단 1: seconds 만 세면 2언어가 25% 덜 잡히고 단가 보정이 부푼다).
- **열림 범위(Fable 차단 2 → (b))**: 사람 녹음 실측 전에는 `QNOTE_MULTILANG_WORKSPACES` 허용 워크스페이스만(`q-note/services/multilang_gate` 한 곳 — 서버 받아쓰기·설정 창 칩). 운영 기본 = 닫힘. Irene 워크스페이스에서 실제 회의로 재고 통과하면 `*`.
- 실측(dev, 37초 녹음): 한 언어 37초 · 대면 두 언어 55초(1.5배) · 온라인 두 언어 110초(2채널×1.5배) · 재전송 중복 0 · 원가 = 실제 처리 초 × 단가 일치.

### 3-4. 언어 필터·번역
- N 모드: 발화 언어 정본 = 스트림 언어(`original_language` 를 LLM `detected_language` 로 덮지 않음). 정제 호출 `language` = 그 발화 스트림 언어. 번역 술어 `translate_enabled ∧ translation_language ∧ 발화 언어 ≠ translation_language`. `allowed_languages` 필터는 그대로(구조상 통과).
- 1개 언어 모드: 술어·필터 그대로. 계획 D(선택 밖 언어 번역)는 하지 않음.
- `is_question`·질문 정리·`my_role` 불변. 정제 프롬프트 입력이 바뀌니 80발화 흔들림 재측정.

### 3-5. 요약 출력 언어 — **1a 단계 구현됨(2026-12-08)**
- 재료는 원문 유지. 규칙: ① 번역 켜짐 → 번역 언어 ② 꺼짐 + 회의 언어 1개 → 그 언어 ③ 꺼짐 + 2개 이상 → 화면 언어. (회의 언어 없음 = 옛 규칙 «녹취 언어» 그대로.)
- 구현: `q-note/services/llm_service.py` `resolve_summary_language` · `_summary_system_for` · `routers/llm.py` `/summary` 가 세션 값으로 정함 · 화면 `services/qnote.ts generateSessionSummary` 가 `ui_language` 를 보냄. AI 추가 요청은 그대로.
- 바뀌는 동작: 영어 회의 + 한국어 번역 노트의 요약이 영어 → 한국어.

### 3-6. 화면 (1b 때)
- 회의 언어 = 다중 선택 칩(최대 3, 첫 출시 2), `meetingLangs: string[]`, 첫째가 주 언어. 바로 녹음은 1개.
- 도움말 ko «회의에서 실제로 말하는 언어를 모두 고르세요. 고르지 않은 언어로 한 말은 기록되지 않습니다.» / en «Select every language spoken in the meeting. Speech in a language you didn't select is not recorded.»
- 2개 이상: ko «언어 {{n}}개 — 녹음 시간이 {{n}}배로 차감됩니다. (이번 달 남은 {{left}}분 → 이 회의는 약 {{usable}}분)» / en «{{n}} languages — recording time is used {{n}}× as fast. ({{left}} min left this month → about {{usable}} min for this meeting)». 온라인은 채널 배수 반영, 남은 분은 `qnote/can` 계열 값. usable <10분이면 시작 버튼 옆 경고(막지 않음).

### 3-7. 출시 순서·검증
| 단계 | 내용 |
|---|---|
| 0 | 병합기 순수 함수 + WAV 재생 하니스 + **사람 녹음 실측**(화면·과금 안 건드림) |
| 1a | 요약 출력 언어 ✅ |
| 1b | N 스트림 + 병합 + 과금 배수 + 다중 선택 화면 — **한 묶음**(화면만 먼저 내면 `multi` 로 더 나빠짐). 완료 때 `/fable-검증`(돈) |
| 2 | 온라인 채널별 언어 · 3개 언어 개방 |
| 3 | 두 언어 화자 자동 합치기 · «다른 언어가 들리는 것 같아요» 안내 · 업로드 다국어 |

사람 녹음(합계 20분+, 정답 대본 사람 작성): R1 두 사람 ko↔en 번갈아(대면) · R2 한 문장 안 섞음 · R3 짧은 맞장구 · R4 한국인 억양 영어 · R5 겹쳐 말하기 · R6 온라인 스테레오 · R7 대조군(한국어만/영어만을 ko+en 모드로).
통과(잠정): 언어별 문장 재현율 ≥95% · 단일 스트림 대비 −2%p 이내 · 엉뚱한 조각 ≤1/10분 · 이중 기록 ≤1/10분 · 순서 뒤바뀜 ≤2% · finalized 지연 증가 p95 ≤1.5초 · R7 단일 스트림과 글 일치 ≥98% · 하니스 양성 대조군(ko 스트림만 켜면 영어 재현율 붕괴).
1b 기계 검증: 원장(대면 2개 60초→120 · 온라인 2개 60초→240 · 재전송 1회 · 4030) · 1개 언어 회귀(연결 1·파라미터·원장 동일) · 스트림 강제 끊기(계속→시각 역행 없음→3회 실패 stt_disconnected) · recorder-lock·recmulti·recleave·qnotemyrole·qnotenewnote · 요약 숫자 보존율 · 80발화 흔들림.

## 4. 단계 0 진행 (2026-12-08, [Opus])
- 병합기 `q-note/services/stt_merge.py`(순수 · live.py 미연결) — §3-2 규칙 1~5. 겹침은 **단어 시각**으로 잰다(조각 범위로 재면 상대가 말 없는 구간의 단어까지 졌다 — 규칙 시험이 잡음).
- 규칙 시험 `q-note/scripts/check_stt_merge.py` 13건 통과(한쪽만 단어 · 워터마크 보류 · 1.2초 · 충돌 신뢰도 · 겹친 단어만 버림 · 동률 글자 · 동률 직전 언어 · 0.3초 미만 · 죽은 스트림 · flush · 글자 판정 · 대조군: 신뢰도 비교를 뒤집으면 결과도 뒤집힘).
- 하니스 `q-note/scripts/stt_merge_replay.py` — `record`(WAV → 언어별 실시간 스트림 결과 JSON) · `score`(병합 + 정답 대본 대조 · `--only` 양성 대조군).
- TTS 녹음 첫 결과: 병합 ko 4/4 · en 2/2 · 이중 기록 0 · 대조군 `--only ko` → en 0/2 · `--only en` → ko 0/4(하니스가 실제로 잰다).
- 남은 것: 사람 녹음 R1~R7(§3-7) — 하니스는 mono 16bit WAV 만 받는다(서버에 ffmpeg 없음 — 폰 m4a 는 변환 길을 따로 마련).

## 5. 원가 계산 — Irene «X1.5 정도가 원가 대비 맞는 거 아니야?» (2026-12-08, [Opus])
단가(Deepgram 요금표 2026-12-08, 할인가 · 정가): Nova-3 실시간 한 언어 $0.0048(정가 $0.0077)/분 + 화자 구분 $0.0020(우리는 늘 켬) + 용어(keyterm) $0.0013(용어 있을 때 — 반쯤으로 셈). 스테레오는 채널마다.
AI(번역·질문·정리): dev 실비 장부 `ai_usage_daily` — 번역 1회 ≈ 입력 1,180·출력 53 토큰(gpt-4o-mini) ≈ $0.00021 · dev 녹취 4건 분당 발화 7.8~13.4(평균 ≈11) → 분당 ≈ $0.0025. 요약은 회의당 1번이라 분당 무시할 만함. 언어 스트림이 늘어도 합친 발화 수는 같아 AI 비용은 그대로.

| 회의 | 1개 언어 원가/분 | 2개 언어 원가/분 | 배율 |
|---|---|---|---|
| 대면(할인가) | $0.0100 | $0.0175 | **1.75** |
| 대면(정가) | $0.0129 | $0.0233 | 1.81 |
| 온라인(할인가, 이미 ×2 차감) | $0.0175 | $0.0325 | 1.86 |

→ «원가 그대로» 는 1.75~1.85배. 1.5배는 원가보다 15~20% 싸게 받는 것.
대신 손익: Pro(월 79,000원·3,600분 = 분당 ≈ ₩21.9 ≈ $0.0152) 한도를 다 쓰는 최악에도 — 대면 2개 언어 1.5배 차감 → 벽시계 분당 수입 $0.0228 > 원가 $0.0175 · 온라인 2개 언어(×2×1.5=3배) → $0.0456 > $0.0325. **1.5배여도 손해는 아니다.** (단 «무제한» 플랜은 배율과 무관하게 따로 봐야 함.)
