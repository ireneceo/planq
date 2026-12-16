# Cue 고객방 «이제 답 안 함» — Fable 원인 판정 (2026-12-15 · 방 cc3282b4 · 재발 3번째)

Irene: «지금 큐가 채팅에서 고객에게 자동답변 하는게 설정도 안보이고 이제 안해. 잘 했었는데. 어떻게 된거야?» · «채팅에서 설정을 키고 닫고 바로 알아야 해. 쉽게.»

## 운영 실측 (읽기, 12-15 · 운영 e932bdcff)
- 고객이 들어간 internal 방 0개(후보 A 기각). 워크스페이스 1 cue_paused 0 · smart. 고객방 64 cue_enabled 1 · 따름.
- audit: cue.message 11-25 1 · 11-30 2 · 12-03 3 · 12-07 2 · 12-15 2 / cue.no_reply 12-08 4 · 12-09 7 · 12-14 4 · 12-15 10. 12-08~14 cue.message 0.
- 방 64 handoff 9: 입금 확인·계정 추가·로그인 안 됨·디자인 결정·시안 일정 · none 9: 감사·확인 인사.
- 게스트 링크 글(12-10 14 · 12-15 3)은 services/guestMessage.js 가 Cue 를 원래부터 안 부름.
- dev: «파일은 어디서 올리나요?» 도 handoff(needs_human_schedule_and_ui).

## Fable 판정
- 고장 아님 — 11-25 설계(54e0178a8)의 결과. handoff·none 은 메시지 0·소켓 0이고, 직원 화면에도 흔적이 없어(QTalk 에 no_reply 읽는 곳 0) «꺼짐» 과 구별 안 된다. 11-25 이전엔 «확인 후 답변드리겠습니다» 로 늘 답이 붙었다(«잘 했었는데»).
- 7f003ff37(12-09)이 안 먹힌 이유: 판정이 reply 일 때만 효과 있는 층(4택·smart 관문)을 고쳤다. 칩은 «못 답할 때만» 보여 켜진 상태가 안 보였다. 카나리는 «설정이 저장되나» 만 쟀고 «고객 글에 답이 나가나» 는 안 쟀다.

## 고칠 것
1. (이 방 · 커밋) 밴드 Cue 칩 상시 표시 + 스위치 한 번으로 켬/끔 + 방식 고르기.
2. (대기열) 넘김을 직원에게 보이게 — handoff 때 그 고객 글 아래 직원 전용 한 줄 «Cue 가 답하지 않고 넘김 — 사유». cue.no_reply(trigger_message_id)를 직원 조회에 붙이고 conv:{id}:staff 에만 신호. Message 행 만들지 않음 · 고객/게스트 응답에 절대 안 실음 · none 은 표시 안 함.
3. (대기열) 넘김 범위 좁히기(판정 조건 — Fable 확정): reply = 맥락·자료에 이미 있는 사실(정해진 일정·진행 상태·사용법) / handoff = 새 약속·판단·확인 행위(입금 확인·계정 처리·가격·환불·계약·불만). 추측 금지 유지. reason 고정 목록 no_source | needs_person_action | needs_promise | sensitive | unparsed | llm_failed. 구현 전 방 64 의 9건 + dev 2건 재생으로 «답이 맥락에 있었나» 먼저 잰다(기대: 9건 중 1~2건).
- 하지 않음: 게스트 링크 Cue 연결(공개 표면 확장 — 원하면 별도 설계).

## 증명 (2·3번 — dev ws6 실제 HTTP)
(a) [확인용] 지식 자료에 답 있는 질문 → cue.message auto · 고객 소켓·조회에 보임 (b) «네 감사합니다» → none · 메시지 0 (c) 약속 필요 질문 → handoff · 고객 메시지 0 · 직원 조회에 넘김 표시 · 고객 조회엔 없음 (d) 칩으로 끄면 (a) 무응답·칩 «꺼짐», 켜면 통과 (e) 양성 대조: 트리거 막으면 (a) 빨강. 2·3번은 Fable 완료 검증 대상(프롬프트 변경·직원 표시 누출).

## Irene 결정 — 12-15 «권고대로 진행해 줘» = A (고객 안내 안 보냄)
넘길 때 고객에게 «담당자에게 전달했습니다» 같은 짧은 안내를 보낼까? A 안 보냄(Fable 권고 — 11-25 «빈말 금지» 유지, 직원 표시·칩으로 해결) / B 한 구간 1회 안내(외부 발송·고객 알림, 워크스페이스 설정 기본 꺼짐).

## 구현 (2026-12-16 · [Opus] · 2·3번)
- 2번 직원 전용 넘김 표시: `services/cueHandoff.js` 한 곳 — `attachCueHandoffs`(감사 cue.no_reply → 직원 응답 메시지에 `cue_handoff {reason, at}`, 같은 글 마지막 판정이 none 이면 지움) · `isStaffScope`(대표·관리자·멤버·플랫폼 관리자만 — «고객 아님» 으로 판정하지 않음, 게스트 그림자 막음) · `emitCueHandoff`(`conv:<id>:staff` 에 `cue:handoff` 번호·사유만). 붙이는 곳 = 메시지 조회 두 길(`routes/conversations.js` 상세 · `routes/projects.js` 페이지). 화면 `pages/QTalk/CueHandoffNote.tsx`(점선 한 줄 · 고객 화면엔 안 그림 · 목록 밖 사유는 «기타»). Message 행 0.
- 3번 넘김 범위: `cue_orchestrator.buildSystemPrompt` — reply = 자료·맥락에 이미 있는 사실(정해진 일정·진행 상태·자료에 적힌 사용법) / handoff 사유 고정 4(+ 시스템 2: unparsed·llm_failed). 목록 밖 사유는 unparsed + 감사 `raw_reason`.
  더한 두 줄(완료 검증 때 볼 것): ① 여러 질문 중 하나라도 handoff 면 전체 handoff(«일부 답 + 나머지는 곧 안내» 빈 약속을 dev 에서 실측) ② 사용법은 FAQ·지식 자료에 적힌 것만 — 워크스페이스 맥락의 메뉴 목록으로 화면·버튼을 지어내지 않는다(dev 에서 «Q file 메뉴 우측 상단 파일 업로드 버튼» 을 지어냄 — 고객은 그 메뉴가 없다).
- dev 실측(ws6 방 4885 · 실제 HTTP · 고친 뒤): (a) 주차 FAQ → reply auto · (b) «네 감사합니다» → none · 표시 없음 · (c) «잔금 입금 확인 부탁» → handoff needs_person_action · 고객 메시지 0 · 직원 목록·상세에 cue_handoff · 고객 목록·상세엔 키 없음 · 직원 소켓만 신호 · (d) 방 끔 → 답 0·판정 0 / 켬 → 다시 답 · dev 2건: 견적 일정 → handoff needs_promise · 파일 어디서 → handoff(지어낸 답 막음).
- 방 64 9건 재생: 운영 읽기가 이 방 권한에서 막혀 못 함 — 읽기 쿼리 `cue-room64-replay.sql` 을 Irene 실행으로 받는다.
