# 받아쓰기 회사 비교 (2026-12-24 · 방 93718b1a · docs/AI_COST_AUDIT_2026-12-05.md §17)

같은 소리를 실시간 속도로 두 회사(Deepgram = 지금 · Soniox = 후보)에 흘리고 한국어 정확도·말한 사람 구분·확정까지 걸린 시간을 잰다.
**고객 녹음은 쓰지 않는다** — 공개 음성(Google FLEURS 한국어, 사람이 읽은 글 · CC-BY)과 합성 회의 대본(`../multilang_bench`)만.

```bash
W=<작업 폴더>; cd /opt/planq/q-note/scripts/stt_vendor_bench
PY=/opt/planq/q-note/venv/bin/python
$PY make_audio.py $W                 # FLEURS 40문장 → real.wav · real_noise.wav(소음 10dB) + 대본
$PY run.py $W deepgram real ko       # → $W/out_real_deepgram.json
$PY run.py $W soniox real ko         # q-note/.env 의 SONIOX_API_KEY 필요
$PY score.py $W                      # 표
```
- Deepgram 인자는 제품(`services/deepgram_service.py`)과 같은 값. 합성 회의(S1·S3)는 `../multilang_bench/tts.py` 로 만든 것을 같은 폴더에 둔다.
- 채점: 띄어쓰기·문장부호를 뺀 글자 오류율. 숫자 표기 차이(«3개»·«세 개»)는 오류로 세므로 두 회사 **차이**로 읽는다.

**회의 대본(S1 한·영 · S2 온라인 두 채널 · S3 두 사람 · S4 네 사람)** 은 제품의 실제 녹음 길과 견준다: `$W/ml` 에 `../multilang_bench/{run,score}.py` 와 소리·대본을 두고
`run.py S1 '["ko","en"]' prod`(제품 = Deepgram) → `bash soniox_all.sh $W`(Soniox 전부 + 채점, 약 11분 · 동시 연결 10개 한도 안). `402 … balance exhausted` = 충전 필요.
