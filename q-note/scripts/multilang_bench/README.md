# 다국어 회의 합성 음성 시험 (2026-12-13 · Irene «사람 녹음 대신 AI 가 먼저 시험»)

정해진 대본 → OpenAI TTS 두 목소리(한국어 nova · 영어 onyx · 한국어만 회의 둘째 화자 echo, 말 사이 0.5~1초) →
dev `/ws/live` 실제 녹음 길(실시간 속도) → 녹취·번역·요약을 대본과 맞춰 잰다. 결과 정리 `docs/QNOTE_MULTILANG_MEETING.md` §6.

| 대본 | 내용 |
|---|---|
| S1 | 대면 3.5분 — 한·영 번갈아 · 문장 안 섞음(4줄) · 맞장구 · 숫자 15개 |
| S2 | 온라인 1.3분 — 채널 0 한국어 · 채널 1 영어(스테레오) |
| S3 | 한국어만 1.1분 — 두 언어 모드로 받아도 한국어 단일과 같아야(R7) |

```bash
cd <작업 폴더>; cp /opt/planq/q-note/scripts/multilang_bench/*.{py,json} .
/opt/planq/q-note/venv/bin/python -I tts.py                       # S1~S3 .wav + .truth.json (캐시 cache/)
/opt/planq/q-note/venv/bin/python -I run.py S1 '["ko","en"]' both  # ws 3(워프로랩) · member1@test · 결과 out_S1_both.json
/opt/planq/q-note/venv/bin/python -I run.py S1 '["ko"]' ko         # 대조군
python3 score.py                                                   # scores.json + 한 줄씩
```
- 한 사람당 동시 녹음 2개 상한(4029) — 세 개 이상 동시에 돌리지 않는다.
- 채점: 한국어는 글자(띄어쓰기 무시) · 영어는 낱말 · 숫자는 «사실» 정규식으로 따로. 대본 줄의 80% 이상 맞으면 «들어온 문장».
  자기 시험: 대본=녹취 → 0% · 영어 줄 버림 → 영어 빠짐 95% · 한 줄 빠짐 → 16/17.
- 세션 제목은 `[확인용]` — 7일 뒤 정리 대상.
