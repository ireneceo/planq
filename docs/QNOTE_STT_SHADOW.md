# 받아쓰기 비교 — 우리 내부 회의를 Soniox 로도 받아 보기 (2026-12-28 · 방 93718b1a)

> Irene 12-28 «권고대로 진행해 줘»(우리 내부 회의 3건 · 고객 녹음 안 나감 · 제품은 Deepgram 그대로) · Fable 설계 DESIGN-READY · D90 ⑦ 기한 2027-01-31.
> 앞선 시험·원가: `docs/AI_COST_AUDIT_2026-12-05.md` 끝 · 판정 `docs/FABLE_GATE_QUEUE.md`.

## 무엇
녹음 길에서 소리를 한 번 더 갈라 Soniox `stt-rt-v6` 로 보내고 **글만** 별도 파일에 모은다. 제품 화면·DB·Cue 는 그대로다. 회사 갈아끼우는 층은 관문을 통과한 뒤에 만든다.
- 코드 `q-note/services/stt_shadow.py` 한 곳 · `routers/live.py` 는 만들기·`offer`·닫기·`recheck` 네 줄 · 화면 `pages/QNote/SttCompareField.tsx`.
- **개발서버에서 녹음한다**(dev.planq.kr, 워프로랩 3 · 테스트 워크스페이스 6 — Irene 이 dev 를 시험 계정으로 여는 일이 많아 12-28 에 6 도 열었다) — 운영에는 열쇠·목록이 없어 문이 열리지 않는다.

## 나가는 문 — `stt_shadow.gate` (하나라도 어긋나거나 확인 못 하면 닫힘)
열쇠 `SONIOX_API_KEY` · 목록 `QNOTE_STT_SHADOW_WORKSPACES` · 노트마다 직접 켬(`sessions.stt_shadow`, 초안에 안 남음) · 2027-01-31 까지 · 8건/300분/건당 120분 ·
**고객·프로젝트·일정에 연결 안 됨 · 목적이 상담 아님 · 참석자 칸 이름이 모두 워크스페이스 멤버**. 전체 차단 `QNOTE_STT_SHADOW=off`.
- 설계는 «participants 의 external» 로 막으라 했지만 **그 표시는 저장되지 않는다**(`Participant` = name·role 뿐) → 이름을 멤버 명단과 견주는 쪽으로 바꿨다. 같은 까닭으로 공유할 때의 `external_consent_required` 도 지금 한 번도 걸리지 않는다(이 일 밖 · 남은 일).
- 녹음 중에 끄거나 고객을 붙이면 바로 끊는다(`recheck`). 같은 녹음 구간에서 다시 켜지지 않는다.

- 한계: 참석자 칸을 비우면 «고객이 있는지» 를 기계가 알 수 없다 — 그때 막는 것은 노트마다 켜는 스위치와 «알렸다» 체크(화면에서만 강제)뿐이다. 멤버와 이름이 같은 고객도 가리지 못한다. 개발서버에서만 녹음하는 까닭이다.
- 운영 q-note .env 에 `SONIOX_API_KEY`·`QNOTE_STT_SHADOW_WORKSPACES` 가 있으면 배포가 멈춘다(`deploy-planq.sh`). 고객에게 켜기로 정할 때 그 점검을 고치는 커밋이 같이 나간다.

## 저장·삭제
`q-note/data/stt_shadow.sqlite`(소리 없음) · 어떤 응답에도 싣지 않음 · 노트·사람·워크스페이스 삭제 때 같이 삭제 · 2027-02-14 부터 파일째 삭제(보관기간 작업, 12시간마다).
Soniox 문서: 실시간 API 는 소리·글을 저장하지 않고 학습에 쓰지 않는다(ZDR 기본) · 한 연결 최대 300분 · 동시 10개.

## 재는 법 — `q-note/scripts/stt_vendor_bench/shadow.py`
| 관문 | 통과 |
|---|---|
| 숫자·이름(회의 전에 숫자 5·이름 5 를 적어 두고 말한다) | Soniox 빠짐 0 — `report <노트> <사람 수> "말1,말2"` 가 찾고, 없음은 사람이 문맥 확인 |
| 사람 수 | 오차 1 이하 · Deepgram 이하 — `report` |
| 확정까지 | 가운데 3초 · 느린 10% 6초 이하 — `report` |
| 끊김(합 60분 이상) | 재연결·오류·버림 0 — `report` |
| 청구액 ÷ 회의 분 | $0.0025 이하 — `cost <노트…>`(Soniox 사용 기록) · 온라인은 연결 2개 |
| 이름 가린 비교 | Irene 이 3건 중 2건 이상 Soniox — `blind <폴더> <노트…>` 글을 개발서버 비공개 문서로. 열쇠는 답 받은 뒤에만 연다 |

**처음부터 끝까지 켠 채** 녹음한다(중간에만 켜면 두 글의 시각이 어긋나 A/B 구간이 틀린다). 상한 8건은 다시 녹음할 여유다.
회의 3건: 한·영 섞인 것 1 · 세 사람 이상 1 · 온라인 1. 셋 다 통과하면 «회사 갈아끼우는 층» 설계로, 아니면 Deepgram 유지 + 02-13 부터 녹음 5시간 6,500원.

## 회귀
`q-note/venv/bin/python q-note/scripts/check_stt_shadow.py --part gate|isolate|memory|life|leak`(가짜 서버·무료) · `shadow.py selftest`.
