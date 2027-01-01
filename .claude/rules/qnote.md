---
paths:
  - "q-note/**"
  - "dev-frontend/src/pages/QNote/**"
  - "dev-frontend/src/components/QNote/**"
  - "dev-backend/routes/qnote_bridge.js"
  - "dev-backend/routes/internal.js"
  - "dev-backend/services/qnote*"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q Note — STT 과금·사적 공간

**Q Note STT 과금 (2026-07-03 신규):** `qnote_usage` (월 rollup — `seconds_used` source of truth, `minutes_used`=FLOOR(초/60) 표시용), **`qnote_usage_events`** (멱등 원장 — UNIQUE(stream_id, segment_seq). stream_id=WS 연결마다 UUID → 재연결 quota 우회 차단. session_id는 q-note SQLite 소재라 FK 없음). q-note `live.py`가 5분마다 `POST /api/internal/qnote/usage`로 billed 초(stereo ×2) 기록, 트랜잭션 멱등 insert + `FOR UPDATE` rollup(정확히 한 번). 진입 hard-block: `/ws/live` accept 후 Deepgram 연결 前 internal `qnote/can`(4030) + `business-membership`(4031). 설계 docs/QNOTE_STT_BILLING_DESIGN.md

> **Q Note 진짜 사적 공간 (코드 정합):** `q-note/routers/sessions.py` 의 모든 라우트가 `_load_session_or_403(db, session_id, user['user_id'])` 강제. 기본(L1)은 본인 세션 외 무조건 403 — owner 도 admin 도 백도어 없음. **생성자가 개방한 범위만** 열린다(L2 같은 프로젝트 멤버 · L3/L4 같은 워크스페이스 멤버 — 둘 다 Node internal API 로 **지금** 멤버인지 확인, 실패=거부, 고객 제외). ★ 2026-09-11 전까지 L3/L4 는 토큰에 없는 `businessId` 클레임과 비교해 **한 번도 열리지 않았다**. PERMISSION_MATRIX §5.8 박제. memory `feedback_qnote_personal_tool.md` 와 일치.


**화면 말 — 실시간은 «음성 기록», «녹음» 은 진짜 소리일 때만 (2026-12-29 · Irene «우린 녹음하는게 아니라 텍스트로 남기잖아» → «받아쓰기도 말을 기록한다는 걸 모르겠는 이름» → «권고대로» · D139):** 메뉴 «바로 음성 기록» · 단추 «기록 시작/이어하기» · 상태 «기록 중» · 요금 단위 «음성 기록 시간»(en Transcribe/Transcribing · transcription hours). «받아쓰기» 는 화면 이름으로 쓰지 않는다(말로 입력 `voice_capture` 만 예외). «녹음» 은 사용자가 올리는 녹음 파일·목소리 등록·말로 입력에만. 소리 원본은 우리 서버에 남기지 않는다 — 남기게 바꾸면 `quickDesc`·도움말의 «소리는 저장하지 않아요» 도 같이. 코드 이름·상태값(`recording`)·testid 는 그대로.

**새 노트 메뉴·회의 설정 창 (2026-11-08 · Irene «권고대로» · Fable 설계 DESIGN-FIX → 완성 PASS):** 녹음 방식은 **+ 메뉴에서 정한다** — 온라인 회의(`voice_online`=web_conference) · 대면 회의(`voice_offline`=microphone) · 바로 음성 기록(quick). 메뉴 목록·순서는 `components/QNote/newNoteMenu.tsx` 한 곳(Q note·Q sale·일정 공용), 온라인 가능 판정은 `webConferenceCapability.isAvailable()` 하나(데스크탑 앱·폰·화면 공유 없는 브라우저 = 비활성+이유). 옛 `?new=voice` 는 `resolveVoiceKind`.
설정 창(`StartMeetingModal`)은 녹음 방식 줄 + 필수(제목·목적·언어) + «더 정확하게» 접힌 카드(`startMeetingCards.tsx` — 여러 장 동시 열림·요약은 실제 값). 메뉴의 `presetCaptureMode` 가 초안의 captureMode 를 이긴다. **편집 때 녹음 방식은 잠금** — `handleSaveSessionEdit` 이 capture_mode 를 보내지 않고, 녹음 뒤 바꾸면 화자 구분이 섞인다. 새 칸은 «캡처 방식» 같은 맨 아래 칸으로 되살리지 말고 카드로. 회귀 `--suite qnotenewnote`(3폭 · 양성 대조군 getDisplayMedia 제거).

**질문 AI 정리 (2026-11-11 · Irene «질문 맥락에 맞게 보완·수정» · Fable 설계 DESIGN-FIX → 완료 2차 PASS · 기록 `docs/FABLE_GATE_QUEUE.md`):** 녹취(`utterances.original_text`)는 **들린 그대로**, 질문 답 찾기만 정리문으로 한다. 정리는 따로 부르지 않고 정제 호출(`translate_and_detect_question`)의 `core_question`/`clarity` 두 필드 → 기계 가드 `guard_core_question`(길이 ≤1.2× · 원문·최근 6발화·용어집에 없는 숫자/영문 고유어 = unclear · 짧음+지시어 = unclear, 단 풀린 ok 는 살림).
`detected_questions` 는 **발화당 1행**(UNIQUE session_id+utterance_id — 새 INSERT 는 UPSERT/OR IGNORE) · `question_interpreted`(정리문) · `question_edited`(사용자가 고친 문장, 되돌리기 `POST …/utterances/:uid/question-reset`) · `interpret_status` ok/unclear/same · `answer_basis` raw/interpreted/edited — **raw 답은 interpreted·edited 답을 덮지 않는다**(늦게 끝난 쪽이 이기던 경합). 답 찾기 시작은 정제 끝(p50 ≈1.6s) · 2.5초 안에 안 끝나면 원문 안전망.
**등록 Q&A 제목을 정리 힌트로 넣지 않는다**(등록 질문 쪽으로 끌려가 «확신 있게 틀린» 답). 대신 등록 답(priority·custom)은 정리문으로 못 찾으면 들린 그대로로 한 번 더(`heard_text`) — 서두에 주제어가 있다. **정리 절은 is_question 을 바꾸지 않는다** — 프롬프트에 dev 실데이터 문장을 예시로 넣었더니 그 문장의 질문 판정이 뒤집혔다. 정리 프롬프트를 고치면 80발화 옛·새 ×3 흔들림(잡음+1 이내)과 등록 답 재생 비교(priority 나빠짐 0)를 다시 잰다.
**«질문? + 바로 뒤에 다른 말» 줄 (2026-12-28 · Irene «질문에 바로 다른 말이 붙으면 답변생성이 안뜨네» · Fable DESIGN-READY):** 정제(`is_question`)가 이런 진짜 질문을 자주 «아님» 으로 뒤집어 카드·답이 사라졌다(신고 문장 정제 단독 2~7/30). 지시문은 건드리지 않고, 정제가 «아님» 이고 `question_head`(마지막 ? 뒤에 글자 · 마지막 질문이 2낱말 이상)면 `question_still_open` 에 짧은 호출 한 번을 더 해 최종값으로 한 번만 쓴다. 정리문은 꼬리를 뗀 앞부분을 같은 가드에 넣는다. **늦게 온 빠른 판정은 정제를 뒤집지 못한다** — 확인 호출이 실패한 줄(`unconfirmed`)만 예외. `QuestionVerdict` 의 «내 값 쓰기 ↔ 상대 값 읽기 사이 await 금지» 를 지킨다. 검사 `q-note/scripts/check_question_split.py`(AI 0) · `--ai`(1분). 저장된 `is_question=0` 은 옛 지시문 값이라 기준선으로 쓰지 않는다.
불완전(unclear + 영 3단어/한 2어절 이하) = 카드는 남기고 자동 답만 보류(카드 거부권 없음). 짧은 지시어 후속 질문(«Is it ready?»)은 nano 가 못 풀어 이 칸으로 간다 — «직전 발화 붙여 찾기» 는 별도 설계 대상.

**요약 = 줄이지 말고 정리 (2026-11-16 · Irene «너무 심하게 요약 … 정확한 수치와 팩트는 빼먹지 않고, 할일·프로세스 기준으로»):** `q-note/services/llm_service.py` `SUMMARY_SYSTEM` — 응답 모양 `{key_points[], full_summary}` 는 그대로(화면·문서 저장·Q sale·공개 페이지가 읽는다). full_summary 는 `■ 결정 사항 / 할 일(— 담당 · 기한, 모르면 미정) / 진행 절차·프로세스 / 주요 수치·사실 / 논의 내용 / 미결·확인 필요` 절 평문(해당 없으면 생략) · 수치는 원문 표기 그대로(«3만 2천» 을 32,000 으로 바꾸지 않음).
기계 가드 `summary_number_coverage` — 녹취의 두 자리 이상 숫자가 요약에 95% 미만 남으면 빠진 수치를 짚어 **한 번만** 다시 쓰게 하고 나빠지면 첫 결과. 빈 본문·잘린 JSON 도 한 번 재시도 · 요약 호출만 timeout 120초(기본 30초는 긴 회의에서 넘었다). 화면은 녹취 줄 앞에 화자 이름(`speakerLabel: `)을 붙여 보낸다(담당자 재료) · 요약 칸에 높이 제한을 두지 않는다(리뷰 스크롤 상자 안).
프롬프트를 고치면 dev 녹취(세션 213·240·275·100000770) 옛/새 ×2 로 숫자 보존율·지어낸 숫자(영어 숫자 낱말→숫자 변환은 지어낸 것 아님)를 다시 잰다 — 2026-11-16 실측 옛 0% → 새 48~100%.

**녹음 중 이탈 보호 (2026-11-19 · Irene «녹음 중 갑자기 나가게 되는 일 … 나가지 못하게 하고 안내» · Fable 설계 DESIGN-READY · `docs/QNOTE_RECORDING_LEAVE_GUARD_DESIGN.md`):** 한 지점 `services/recordingGuard.ts` — 녹음이 **실제로 도는 동안만** 녹음 엔진(`services/qnoteRecorder`, 2026-12-08 부터 — 옛 `useRecordingLeaveGuard` 는 이제 탭 빨간 점만)이 등록한다(paused 는 지킬 것 없음). `body.dataset.recordingActive` 도 여기서만 세운다.
탭 모드 = **묻지 않고 녹음 탭을 살린다**: 다른 화면으로 가는 이동(`tabStore.navigateActive`·화면 안 navigate·뒤로 가기)은 새 탭으로 돌리고(안내 줄 1회 + 탭 빨간 점) · LRU·탭 10개 상한은 녹음 탭을 고르지 않는다 · 탭 X 만 묻는다. 미러 모드(폰) = ~~이동·뒤로 가기마다 묻는다~~ → 2026-12-08 부터 **묻지 않고 녹음이 이어진다**(엔진 `keepOnNavigate` · 머리줄 알약 — 아래 «여러 기기 녹음»). `components/Tab/LeaveGate` 는 그대로 라우터 navigator 를 감싼다. 새로고침·창 닫기 = beforeunload(잠금 반납은 서버가 연결 종료로 — pagehide 반납 없음) · 로그아웃·워크스페이스·계정 전환·탭 범위 교체 = `confirmLeaveAsync`.
확인창은 App 루트 `RecordingLeaveGuard` 한 벌 — [녹음 계속하기] / [녹음 멈추고 …](멈춤, 종료 아님). «새 창에서 계속» 은 넣지 않는다(스트림을 창 사이로 못 옮긴다). 녹음을 끊을 수 있는 새 길(화면을 통째로 버리는 동작)을 만들면 `requestLeave`/`confirmLeaveAsync` 를 지나게 한다. 회귀 `--suite recleave`(가짜 마이크 실제 녹음 · 대조군 P1·P2·N1).

**간략요약 / 총정리 · AI로 수정 (2026-12-24 · Irene «간략요약이랑 총정리 방식 둘 다 … ai로 요청해서 수정» · Fable DESIGN-READY · D88 · `docs/QNOTE_SUMMARY_MODES_DESIGN.md`):** 옛 요약 = **총정리**(`summary_full`, 프롬프트 그대로) · 새 **간략요약**(`summary_brief`)은 **총정리에서만** 만든다(녹취를 다시 읽지 않는다 — 두 요약의 사실이 갈라지지 않게). 한 번 누르면 둘 다 온다. 서버 한 벌 `q-note/services/note_summary.py`, 화면 한 벌 `components/QNote/{useNoteSummary,NoteSummaryPanel}`(음성 노트·메모 공용).
- 간략 가드: 총정리에 없는 숫자, 총정리에 없는 «결정»·«할 일» 절이 남으면 **저장하지 않는다**(`brief_guard` · 1회 재작성 뒤). 총정리는 살린다.
- [AI로 수정] = 보고 있는 쪽을 고친다(옛 [재요약] 폐기). 총정리를 고치면 간략도 새로 만들고, 못 만들면 «낡음» — 판정 `brief_fresh` 한 곳, 낡은 간략은 고치지 못하고(400 `brief_stale` — 다시 만들기가 먼저) 생성자에게만(열람자·공유 링크·내려받기·Q sale 에는 안 나감). 수정에는 95% 채우기 가드를 걸지 않는다(«빼 줘» 가 먹어야 한다) — 대신 빠진 수치 개수·확인 안 된 수치를 알린다.
- 쓰기는 전부 `write_state`(`summary_rev` 비교-후-쓰기 → 늦은 쪽 409 `summary_changed`) + 직전 스냅샷 1건(`summary_prev`, 되돌리기 1단계). `summary_prev` 는 어떤 응답에도 싣지 않는다.
- **공개해도 만든 사람만 보는 것 (2026-12-26 · D101)** — 판정 `q-note/services/note_privacy` 한 곳: 응답은 `strip_for_viewer`(상세·목록·Cue 검색), 열람자도 읽는 글(요약·Cue 초안)을 만드는 AI 재료는 `shareable_context`(적은 글 제외 — 칸만 지우면 요약에 녹아 나간다). 노트에 준비용 칸을 새로 만들면 `OWNER_ONLY_FIELDS` 에 넣는다. 적은 글은 **찾기 조건에서도** 내 노트만(걸리는 것 자체가 누출). 회귀 `q-note/scripts/check_note_privacy.py`(가짜 AI·무료).
- `/api/llm/summary`·`/brief`·`/revise`·`/undo` 는 **생성자만**, AI 를 부르기 전에 403. 세션 응답은 `_deserialize_session(row, viewer_id)` — viewer_id 를 안 넘기면 열람자 모양(닫힌 쪽)이다.
- 회귀: `q-note/scripts/check_note_summary.py --part rules`(가짜 AI·무료) · `--part quality`(진짜 AI) · `--suite qnotesummary`(3폭 · 열람자 · 공유 링크).
**AI 추가 요청 (2026-11-20 · Irene «요약할 때 AI로 가공해서 … 메일에 답변 작성하는 것처럼. 기본 요약기능 두고, 추가로 ai 추가요청»):** 기본 요약(`SUMMARY_SYSTEM`)은 그대로, 그 아래 `components/QNote/NoteAiRequest` 한 벌(음성 노트 요약 칸·메모 요약 패널 공용 — 입력 바는 메일 `MailAiBar`). 결과 1건을 `sessions.ai_request_text/result/at` 에 남긴다 — 결과가 있으면 다음 요청은 «지금 결과를 고쳐 줘»(current_result 동봉), [새로 요청] = `POST /api/llm/custom/clear`.
q-note `POST /api/llm/custom`·`/custom/clear` 는 **생성자만**(LLM 실행 §5.8 — 남은 403, 공개 범위로 연 사람은 결과 읽기만, 화면도 바를 숨긴다). 프롬프트 `CUSTOM_REQUEST_SYSTEM` — 원문에 없는 사실은 `[확인 필요: …]` 자리표, 수치 원문 그대로, 평문(표는 « | » 줄, 구분선 없음). 문서 저장은 요약과 같은 `SummaryDocSaveModal`(content 덮어쓰기).
  ★ **« | » 줄은 진짜 표로 그린다** (2026-11-23 Irene «표를 달라고 하면 실제 표(칸·줄)로 … 문서로 저장했을 때도 표로») — 판정 `utils/pipeTable.parsePipeBlocks` 한 벌(칸 2개 이상 줄이 **2줄 이상** 이어지면 표 · 첫 줄 머리줄 · 줄 앞 «- »·«1. » 떼기 · Markdown 구분 줄 건너뜀 · 한 줄 «A | B» 문장은 글 그대로). 화면(NoteAiRequest)·복사(HTML 표 동봉)·문서 저장(`qnoteSummaryDoc` → table/tableHeader/tableCell, `services/agent/markdown.js` 와 같은 노드 모양)이 같은 함수를 쓴다. 프롬프트도 «첫 줄 머리줄 · 행 앞 목록 표시 없음 · 표 사이 빈 줄».

**여러 기기 녹음 — 잠금 = 서버가 보는 살아 있는 녹음 연결 (2026-12-08 · Irene «데스크탑이랑 모바일이랑 누른 곳에서 제대로 … 한쪽은 보여주기만» · «다시 키면 자꾸 다른 디바이스에서 하고 있대» · Fable 설계 DESIGN-READY · `docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md`):**
- 잠금은 `/ws/live?lock_token=` 연결이 쥔다 — 서버가 소리를 받는 동안 5초마다 심박, 연결이 닫히면 `finally` 에서 반납(화면 심박·pagehide 반납 없음 — pagehide 반납은 살아 돌아오는 창을 4009 로 끊는다). 다른 토큰 연결 = 4009 `recorder_moved`. 같은 노트 연결은 하나(`services/live_registry.evict`). 잠금 쓰기는 생성자만(403). 토큰·기기 id 는 응답에 없다(`_strip_lock_cols`). ★ 토큰 없는 옛 연결은 **이번 배포만** 통과(경고 로그) — 다음 배포에서 거절로 바꾼다.
- 화면 쪽 녹음은 **엔진 한 곳** `services/qnoteRecorder.ts`(화면 밖 — 폰에서 메뉴를 옮겨도 이어진다, 미러 모드는 이동에 묻지 않고 머리줄 `RecordingPill`). 정리(마이크·연결·잠금)는 엔진 `teardown` 하나 — 화면이 따로 타이머를 들지 않는다(D1 원인).
- 다른 기기가 녹음 중이면 `RecorderLockBar` 한 곳(어느 기기·경과 시간·[이 기기로 옮겨 기록] 확인창) + `/ws/watch`(생성자만·과금 없음·2개 상한에 안 셈·사건 화이트리스트)로 받아쓰기를 실시간으로. 오류 줄에 같은 안내를 또 띄우지 않는다.
- 옮겨 녹음 = 이 기기 마이크 먼저 → `POST /recorder/takeover` → 옛 연결 4009(옛 기기는 다시 잇지 않음).
- 끊김 자동 재개는 **보이는 화면에서만**(1·3·8초 3번 · 30분 창) — 숨은 화면에서 과금 연결을 열지 않는다. 다 실패하면 «n분 동안 받아쓰지 못했어요» + [받아쓰기 이어하기].
- 폰 브라우저·옛 앱은 화면이 꺼지거나 앱을 내리면 기록이 멈춘다(기록 중 화면 켜 둠 = wakeLock). **새 앱(`RecordingKeep` 있음)은 이어진다** — 판정은 `services/nativeRecKeep.ts` `canKeep` 한 곳(아이폰 iOS 17+), 규칙 `native-app.md` «화면이 꺼져도 음성 기록 유지» · 정본 `docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md`. 숨은 화면에서 끊기면 다시 잇지 않고 폰 알림만(과금 연결을 몰래 열지 않는다). 서버는 연결마다 `stream_summary` 한 줄로 숨은 동안 받은 소리를 남긴다.
- 목록 «녹음 중» 배지는 `recorder_live`(살아 있는 연결)로 판정한다 — 상태값만 보면 끊긴 녹음이 두 기기에서 «녹음 중».
- 회귀: `node scripts/e2e/voice/recorder-lock.js`(서버 실연결 22) · `--suite recmulti`(두 브라우저 · 보기·옮기기·다시 잇기) · `--suite recleave`(미러 모드 기대값 바뀜).

**«내 역할» — 답하는 쪽 / 듣는 쪽 (2026-12-08 · Irene «질문 답변을 내가 하거나 듣기만 하다 궁금해서 질문 … 혼란없게 UI나 표시로» · Fable 설계 DESIGN-FIX):**
- `sessions.my_role` = `answer`(답하는 쪽 · NULL 도 이것 — 옛 노트 동작 그대로) / `listen`(듣는 쪽). **«둘 다» 는 두지 않는다.** 값·기본값 함수는 화면 `utils/qnotePurpose`(`myRoleOf`·`defaultMyRoleFor` — 목적 «강의» → 듣는 쪽, 직접 누르면 목적을 따라가지 않는다), 서버는 추론하지 않고 받은 값만(`_clean_my_role`, 그 밖은 400).
- 듣는 쪽 = 질문 감지·`is_question`·카드는 **그대로**, **자동 답만 끈다** — `live._prefetch_answer` 첫 줄 `_auto_answer_on`(질문 감지 순간 DB 에서 읽음 → 녹음 중 바꾸면 다음 질문부터). 자동 답 호출 길을 새로 만들면 이 함수를 지나게 한다. 답이 필요하면 카드의 [답변 생성](find-answer).
- 카드 배지는 렌더 시점 역할: 답하는 쪽 «답할 질문»(빨강) · 듣는 쪽 «들린 질문»(회색 — **답을 찾아도 회색 그대로**, 빨강 = 내가 답할 것) · 직접 입력은 역할과 상관없이 «입력한 질문»(«내 질문» 은 «노트에게 묻기» 묶음 이름 하나에만).
  듣는 쪽 카드 버튼은 흰 외곽선 [답 찾기] · 답은 **설명**(`llm_service.ANSWER_SYSTEM_LISTENER` — 1인칭 대본·«확인해서 알려드릴게요» 금지, 이 회의 고유 수치는 자료에 없으면 «안 나왔다» 고). 등록 답(priority·custom·generated)은 그대로. 듣는 쪽 «말할 답» 탭 이름 = «AI 설명»(단추 «설명 받기» · 옛 «자료에서 답 찾기» 폐기 2026-12-24).
  대면 카드 [내 질문이에요] = 그 화자를 «나» 로(기존 `speakers/:id/match is_self` — 서버가 그 화자 질문 행을 지운다 · **되돌릴 수 없어 확인창에 사라질 카드 수**).
- 토글은 녹음 중·멈춤·준비에서만 — 녹음 중 바꾸면 «다음 질문부터 …» 한 줄 4초. 끝난 노트는 글씨(바꿔도 달라지는 동작이 없다). (2026-12-08 Fable 완성 점검 FAIL 9건 반영)
- 내 질문은 카드가 아니다 — **두 녹음 방식 같은 규칙**(옛 «마이크 모드는 모든 질문이 카드» 를 바꿈 · 서버 `not is_self` 와 같은 술어). «내 발화 숨김» 도 내 질문 블록을 숨긴다(직접 입력만 예외).
- 바꾸는 곳 둘: 설정 창(`StartMeetingModal` 목적 아래 칩) · 노트 화면 참여자 줄 «내 발화» 옆 토글(생성자만). 회귀 `--suite qnotemyrole`(3폭 · 실제 말소리) · API/녹음 `dev-backend` 임시 시험 18건(질문 수 같음 · listen 자동 답 0 · 녹음 중 양방향 전환).

**다국어(2·3중 언어) 회의 (2026-12-08 · Irene «2중 3중 언어로 미팅이 진행될 때» · Fable 설계 DESIGN-READY · `docs/QNOTE_MULTILANG_MEETING.md`):**
- 실측: Deepgram nova-3 `multi` 는 한·영 섞인 회의에서 **영어 문장을 대부분 버린다**(실시간·업로드·hint 모두). 단일 언어 스트림은 남의 언어를 버린다. → **새 세션에서 `multi` 를 쓰지 않는다** — 2개 이상은 «언어별 단일 스트림 + 서버 병합»(`live._resolve_stt_languages` → `deepgram_link.MultiLink` → `services/stt_merge.Merger` → 기존 `on_transcript` 한 벌 · 2026-12-08 1b 구현, 2개까지). 발화 언어 = 그 스트림 언어(LLM 추정으로 덮지 않음) · 언어가 바뀌면 발화를 끊는다 · 말하는 중 글자는 최근 1초 신뢰도 높은 스트림 것만 · 스트림 하나가 끝내 못 이으면 전체 stt_disconnected(남은 언어로 조용히 계속하지 않는다). 설정 창은 언어 칩 최대 2개. ★ **사람 녹음 실측(R1~R7) 전에는 허용 워크스페이스만**(Fable 완료 검증 차단 2 → (b) 승인) — 판정 `q-note/services/multilang_gate.multilang_enabled` 한 곳(서버 `_resolve_stt_languages` · 화면 `GET /api/live/multilang` → 닫히면 옛 한 칸 셀렉트) · q-note `.env` `QNOTE_MULTILANG_WORKSPACES`(비면 닫힘 · `3,6` · `*` 전체). 화자 번호는 둘째 언어 +50(«상대 채널» >= 100 술어와 안 겹치게). 진 조각은 `[stt_merge] dropped=` 로그(글 없이 언어·길이·신뢰도). ★ 2026-12-13 합성 음성 시험(`q-note/scripts/multilang_bench/` · 결과 문서 §6)으로 두 규칙 추가 — 짧은 맞장구는 짧은 쪽 절반 이상 겹치면 같은 소리 · 한 스트림이 1.2초 넘게 늦어도 이미 내보낸 15초와 견줘 늦은 쪽이 지면 버림(이중 기록 방지, 이기면 둘 다 남김). 병합 규칙을 고치면 `scripts/check_stt_merge.py` + 이 시험(S1·S2·S3 두 언어 + 단일 대조군)을 다시 잰다.
- 요약 출력 언어(1a, 구현됨) — `llm_service.resolve_summary_language` 한 곳: ① 번역 켜짐 → 번역 언어 ② 회의 언어 1개 → 그 언어 ③ 2개 이상 → 화면 언어(`ui_language`) · 회의 언어 없음 = 녹취 언어. 재료는 원문(번역문 아님).
- 과금: **언어 2개 = 녹음 시간 1.5배 차감**(Irene 2026-12-08 «권고대로») — 배율은 `billing_client.LANG_STREAM_QUOTA_FACTOR` 한 곳, 원가는 `stt_seconds`(실제 스트림 수)로 따로 센다 — 월 `cost_usd` 도, 선불 크레딧 추정 `providerCredit.deepgramSeconds`(COALESCE(stt_seconds, seconds)) 도 이 값 · `qnote_usage_events.stream_count`·`stt_seconds`. 설정 창 안내 «언어 2개 — 녹음 시간이 1.5배로 차감됩니다».

**번역 실패는 «번역 없음» 이 아니다 (2026-12-23 · Irene «어떤 문장들은 번역이 안돼. 너무 많아» — 운영 AI 잔액 0 동안 빈 번역이 정상처럼 쌓였다):**
- `llm_service._translate_single` 은 실패를 던지지 않고 `error`·`error_kind`(`ai_unavailable` 잔액·한도 / `failed`)를 **돌려준다** — 호출부는 반드시 본다. 실패면 `translated_text` 는 NULL 그대로 · 표지 `original_language='error'` · 질문 표시 안 덮음 · 화면에 `enrichment {error, reason}`.
- «번역이 빠졌다» 판정은 `services/retranslate.missing_ids` 한 곳(세션 응답 `untranslated_ids` · `POST /sessions/:id/retranslate` · 녹음 중 자동 채우기 `_heal_translations`). 화면은 그 목록만 보고 `TranslationGapBar` 를 그린다 — 화면에서 다시 판정하지 않는다.
- **다른 언어로 온 번역도 실패다 (2026-12-28 — 한국어 자리에 일본어, 실측 약 16%)** — 판정은 `llm_service.translation_off_target` 한 곳(글자 종류, AI 0). 정제·`translate_text` 는 한 번 더 번역하고 그래도 확실히 다르면 빈칸(=실패), 말하는 중 번역은 안 보인다. 지시문 맨 끝 «MUST be written in …» 줄을 지우지 않는다. 라틴 글자끼리(영어 자리에 스페인어)는 못 가른다. 검사 `q-note/scripts/check_translation_language.py`.

**말하는 중 번역 — 임시 번역은 버리는 것, 최종본은 enrichment (2026-12-08 · Irene «번역도 바로 바로 인지되게 나오다가 최종본은 마지막에서 수정 … 조금의 미스는 열어두는 걸로» · Fable DESIGN-READY):**
- 08-29 «부분 번역 안 쏨» 을 **부분만** 뒤집었다 — 강제 commit 은 그대로, 최종 번역·DB 저장은 여전히 commit → `_enrich_and_persist` 한 벌. 그 위에 화면 전용 `interim_translation {channel_index, gen, translation}`(저장·질문 판정·감사 없음).
- 서버 `live._maybe_interim_translate` — **commit 안 한 is_final 조각에서만**(비확정 partial X) · 채널당 동시 1건(도는 중 새 조각 = dirty 1회 더) · 간격 1초 · 타임아웃 3초 · 공백 뺀 8자↑ · 새 글자 8자↑ · 발화당 4회 · 연결당 600회 · 한도(`AIBudgetBlocked`)면 그 연결 끔. 낡은 결과는 `gen`(버퍼 비울 때 첫 await 전에 올림)이 다르면 안 보낸다.
- 번역 술어는 `live._want_translate` 한 곳(확정·임시 공용) + 임시만: Deepgram 언어가 목적 언어와 같음·허용 언어 밖·**언어 모름(multi)** 이면 안 쏜다. 호출은 `llm_service.translate_interim`(차단을 삼키지 않는다 — `translate_text` 재사용 금지) · 장부 용도 `qn_translate_interim`. 보는 기기(`WATCH_EVENTS`)에도 보낸다.
- 화면: `liveInterim` 저장소 `setTranslation(ch)`(확정 글자 없으면 버림) → 말하는 중 줄 아래 확정 블록과 같은 `SpeechTranslation`. finalized 때 같은 채널 임시 번역을 블록에 `translationProvisional` 로 옮겨 enrichment 까지 번역 줄이 비지 않게 한다 · enrichment 가 덮는다. 화상회의 «내 발화 처리 안 함» 이면 채널 0 것은 무시.

**노트에게 묻기 — 녹음 중·저장 후 녹취에서 AI 가 답 (2026-12-08 · Irene «녹음하면서 … 지금까지 녹음한 것중에서 ai가 답하게» · «다 저장한 후에도» · Fable DESIGN-READY · `docs/QNOTE_NOTE_ASK_DESIGN.md`):**
- 같은 질문 줄 알약 «말할 답»(find-answer) / «노트에게 묻기»(`NoteAskDock` + `useNoteAsks`) — **범위는 같다**(아래 2026-12-24). 기본값 = 듣는 쪽 또는 녹음 끝 → 묻기 · 답하는 쪽 + 녹음 중 → 말할 답.
- 답은 녹취 blocks 에 넣지 않는다(요약·문서 저장 재료 `speakerTranscript` 에 섞인다) — 입력줄 위 «나만 보는» 묶음. 생성자가 아니면 알약·묶음·목록 호출 없음.
- 기록 `note_asks`(q-note) 는 **생성자 본인만**(공개 범위 열람자도 403) · 세션 응답·/ws/watch·요약·내보내기·공개 페이지에 싣지 않는다. 세션을 지우는 새 길을 만들면 `note_asks` 도 지운다.
- 녹취는 서버가 `utterances` 직독(미확정 글자 제외) · 화자 이름 `services/note_ask.speaker_label_for` = 화면 `speakerLabelFor`(바꾸면 둘 다) · 상한 80k 자.
- 프롬프트 `NOTE_ASK_SYSTEM` 을 고치면 dev 4세션(213·240·275·100000770) 안 5 + 밖 3 질문을 다시 잰다(2026-12-08: 안 15~17/20 · 밖 found=false 12/12 · 지어낸 숫자 0).

**질문 줄 두 단추는 범위가 아니라 답의 모양이 다르다 (2026-12-24 · Irene «버튼에 따라 범위가 자료냐 노트냐로 나눠지는게 이상한 거» · Fable DESIGN-READY · D87):**
- 둘 다 **이 노트**(녹취 + 붙인 자료 + 등록 답 + 노트에 적은 글)를 본다. «말할 답» = 대신 답해 준다(없으면 일반 AI + «노트에 없는 내용 · 일반 지식으로 답함» 표지(2026-12-24)) · «노트에게 묻기» = 근거와 함께, 없으면 «없어요». 알약에 범위 이름(«자료에서…»)을 되살리지 않는다. 3칸으로 늘리지 않는다.
- 묻기 재료는 `services/note_material.py` — 자료 2만 자 이하 통째, 넘으면 찾은 조각 8개(**앞부분 대체 끔** `fallback_head=False`) · 등록 답은 뜻으로 상위 3. 근거 `kind`(transcript/doc/qa/text, **없으면 옛 행 = 녹취**) · 자료 근거는 인용문이 원문에 없으면 근거째 버림 · 이름은 읽을 때 DB 에서. 녹취·자료 값이 다르면 둘 다 말한다.
- **«없어요» 전에 녹취만으로 한 번 더 본다** — 다른 주제의 자료가 붙으면 녹취에 있는 답을 놓쳤다(12번 중 7번). 프롬프트로 고치려다 더 나빠졌다(0~2/12).
- 말할 답이 녹취를 보는 것은 **직접 입력한 질문만**(`find_answer(with_transcript)` — 최근 1.2만 자). 자동 답·질문 카드는 속도 때문에 그대로. **등록 답(우선·직접 등록·사람이 고친 자동 답)이 먼저 이긴다.** 녹취가 있는 노트의 직접 입력은 **녹취를 안 보고 만든 답을 앞세우지 않는다** — 자료에서 자동으로 만든 답(generated)은 건너뛰고, «이미 답한 질문 재사용» 은 그 답이 등록 답이었을 때만. 자료+녹취로 답을 못 만들었을 때만 generated 로 되돌아간다. 녹취가 아직 없으면(회의 전) 옛 순서 그대로. 값 비교는 **묻는 그 사실 하나**(`asked`)에만 — 같은 주제의 다른 사실(기간을 물었는데 금액)을 덧붙이지 않는다. 새 tier `transcript`(«녹취»). (2026-12-27 · 노트 100003057 «월 45만/60만» · Fable DESIGN-READY)
- 프롬프트·재료를 고치면 `q-note/venv/bin/python scripts/check_note_scope.py --part scope|order|regress|guard`(DB 사본 · 셋을 동시에 돌려 1분 안팎).

**Cue 로 이어 묻기 (2026-12-24 · Irene «다른 궁금증으로 Cue에게 묻기로 통합질문도» · Fable DESIGN-READY · D89):**
- 질문 줄 끝 외곽선 [Cue](폰은 아이콘 44px)와 «내 질문» 카드 [Cue 에게 묻기] → `askCue(질문, 'cue', {path:'/notes/N', label})`. **방식이 아니라 나가는 문**이라 알약에 넣지 않는다. Enter 는 늘 [묻기] · 치던 글은 옮긴다(노트 칸 비움) · 저절로 보내지 않는다(월 횟수) · 카드의 답은 넘기지 않는다.
- «보고 있는 것»(`components/Common/CueAbout`)은 × · 새 대화 · (본 창) 화면 이동 때 빠진다. 분리 창 Cue 는 자기 주소가 `/help-popout` 이라 이것이 없으면 노트를 모른다. 노트 새 창은 Cue 창을 스스로 띄운다(`windowPath`).
- 서버 통로는 `dev-backend/services/cueNoteContext`(부르는 곳 /help 하나 — **대화방에 글을 올리는 cue_orchestrator 에서 부르지 않는다**) → q-note `internal/cue-context`. 판정은 `_internal_readable_session`(= `session_read_allowed`) 한 벌, 못 보는 노트와 없는 노트는 같은 문장. 자료·등록 답·적은 글은 만든 사람만, «내 질문» 은 누구에게도 안 싣는다. 이것을 넓히면 Fable 검증 대상.
- `internal/read`(Cue·외부 AI 앱의 get_meeting_note)도 같은 글(`services/note_read`) — 화자 이름이 붙고 메모는 글자만.
- 회귀 `--suite qnotecueask`(누구에게 실리나 10 + 화면 4 × 5 · AI 호출 0).

**녹취 맨 끝 따라가기 (2026-12-24 · Irene «내가 뭘 하면 그냥 가려지잖아»):** `pages/QNote/useTranscriptFollow.tsx` 한 곳. 끄는 것은 **사용자가 위로 올렸을 때만**(바닥 거리로 판정하지 않는다) · 다시 붙이기는 크기 감시(ResizeObserver — 상자와 내용) · 꺼지면 «맨 아래로»/«새 내용 보기» 단추. 회귀 `--suite qnotefollow`(대조군 포함). «말할 답» 이 오면 바닥 대신 **답 첫 줄**에 멈춘다(`showAnswer` · 끝난 노트도 `[data-answer-scroll]` 상자를 그 답으로) — 새 문장이 오면 다시 바닥. 보내면 «내 질문» 목록은 접힌다(2026-12-28 · 회귀 `--suite qnotenoteask` ⑤).

**«녹음 중» 상시 표시 + 노트 새 창 (2026-12-11 · Irene «위에 녹음중 표시가 명확히 … 자꾸 까먹어 · 우측 상단 아니면 좌측 메뉴 큐노트 옆» · «새창으로 열기 … 열어두고 다른 곳 가는 건 본체 앱»):**
- 표시는 `components/QNote/RecordingPill.tsx` 한 곳 — 폰 머리줄 알약(종전) · 탭 모드 탭바 오른쪽 `TabStripRecordingPill`(누르면 녹음 탭/그 창) · 좌측 메뉴 Q note 옆 `NoteNavRecording`(접힌 메뉴는 점). 탭의 빨간 점은 그대로.
- 창끼리 알림 `services/recordingPresence.ts`(BroadcastChannel `planq:recording` · 녹음 중 5초 심박 · 15초 소식 없으면 끝) — **표시용**이다. 잠금·녹음 판정은 여전히 서버 연결.
- 노트 새 창 `/note-popout/:sessionId` = `NoteWindowPage` → `<QNotePage windowMode />`(베끼지 않음 · 노트 이동은 창 안 상태 + 주소만 replaceState · 문서 등 다른 화면은 `goMainOr` 로 본 창에). 여는 것은 `OpenNoteWindowButton`(녹음 머리줄·끝난 노트 머리줄, 폰·앱 안 없음) → `pinHost.openPopout(size)` · 이미 열린 창은 **다시 불러오지 않고** `focusPopoutWindow`(다시 불러오면 그 창 녹음이 끊긴다).
- 녹음은 창 사이로 옮겨지지 않는다(«새 창에서 계속» 금지 그대로) — 새 창은 본 창 녹음을 «이 기기의 다른 탭·창에서 녹음 중» + [이 창으로 옮겨 녹음](기존 takeover)으로 받는다. 새 창의 잠금 토큰은 **sessionStorage**(`qnoteRecorder.lockStore`) — localStorage 를 같이 쓰면 새 창이 본 창 토큰을 «내 잠금» 으로 읽는다.
- 회귀 `--suite recindicator`(1440 · `RECIND_W=1024` · 폰 390 · 실제 말소리) + `recmulti`·`recleave`.

**미팅 준비 — 사전 메모·자료 (2026-12-14 · Irene «미팅 준비 전에 따로 만들지 말고 여기서 살짝 준비해뒀다가 … 사전메모로» · «권고대로 ①A ②A» · Fable 설계 DESIGN-READY · `docs/QNOTE_MEETING_PREP_DESIGN.md`):**
- 기록 `prep_notes`(q-note · kind note/ask · sort REAL · at_seconds(녹음 중에만) · checked_at(사람 체크) · ai_status/ai_citations/ai_edited(AI 점검 — 사람이 고친 판정은 다시 점검해도 안 덮음)) — **생성자 본인만**(`routers/prep_notes._owner_session`, 공개 범위 열람자도 403 · 텍스트 메모 노트 400). 세션 상세·목록·/ws/watch·요약·내보내기·공개 페이지에 싣지 않는다(목록엔 내 줄에만 `prep_count`). 세션을 지우는 새 길을 만들면 `prep_notes` 도 지운다(지금 3곳: 세션 삭제·사용자/워크스페이스 정리).
- 점검 `POST /prep/check` → `llm_service.prep_check`(물어볼 것 × 녹취 → covered/partial/missed + 근거 발화 · 근거는 `check_citations` 를 통과하고 인용문이 있어야 · 못 대면 missed). 요약 프롬프트는 건드리지 않는다 — 내 메모는 요약 재료가 아니다. 화면은 요약이 있을 때 한 번 저절로 + [점검하기]. 프롬프트를 고치면 dev 4세션(213·240·275·100000770) 밖 질문 3 × 4 를 다시 잰다(2026-12-14: 밖 covered/partial 0/12 · 안 4/4 covered).
- 일정 연결 `sessions.event_id` — 만들 때만, 같은 일정·같은 사람이면 서버가 그 노트를 돌려준다(두 번 눌러도 하나). 볼 수 있는 일정인지는 Node `/api/internal/event-access`(`calendarListWhere` 한 술어 · 멤버 이상). 남에게 `event_id` 는 내보내지 않는다. 진입: 일정 «미팅 정리» → `openQNoteWithKind(kind,{eventId,title})` → `/notes?new=&event=&title=`.
- 녹음 방식은 **준비 상태 ∧ 발화 0** 일 때만 바뀐다(서버 400 `capture_mode_locked`) — 온라인으로 준비한 노트를 폰에서 열면 «대면 회의로 바꾸기» 한 줄(`PrepModeNotice`).
- 화면: 한 벌 `PrepPanel`(준비 = 가운데 본문 · 녹음 중 = 데스크탑 옆 360 / 태블릿·폰 DetailDrawer) + 폰·태블릿 «다음 물어볼 것» 줄(`PrepNextStrip`, 밴드 버튼을 늘리지 않는다) + 끝난 노트 «준비한 것 점검»(`PrepReview`). 상태·호출은 `usePrepNotes` 하나 · QNotePage 는 자리만. 자료 «원본 열기» = Q file 파일이면 Q file 미리보기(보는 사람 권한 재판정) · 올린 파일 = `/documents/:id/file`(세션 폴더 밖 경로 거절).
- **Q file 자료를 노트에 붙이는 것 = 참조** — 붙일 때 Node `GET /api/files/internal/:id?business_id=&user_id=` 가 Q file 내려받기와 같은 술어(`canDownloadFile`)로 그 사람을 본다(2026-12-14 Fable FAIL 차단 1 — 여태 워크스페이스만 봐서 남의 «나만 보기» 파일을 붙여 받을 수 있었다). 그 자료는 원본을 노트 쪽에서 내주지 않고(`/file` 400 `use_qfile` → Q file 미리보기) · 글 보기(`/text`)는 지금 시점 권한을 다시 묻는다. 같은 일정 노트는 DB `uq_sessions_event` 로 하나.
- **2단계(2026-12-30)** — 목록 줄 «준비 메모 n»(내 줄 `prep_count` · 연 노트는 패널 값) · 고객·프로젝트 미리 붙이기: `openQNoteWithKind(kind,{clientId,projectId,title})` → `/notes?new=&client=&project=&title=` → 만들 때 `client_id`·`project_id`(서버 `_belongs_to_business` 가 다시 봄 — 남의 워크스페이스 403). 들어오는 문: Q sale 고객 상세·우측 패널 ⋯ «상담 노트 준비»(`clientMakeActions.openConsultNote` 한 벌 · 제목 «○○ 상담») · 일정 «미팅 정리»(일정 프로젝트 + 고객 참석자가 한 곳일 때 그 고객) · 새 노트 창에서 고른 프로젝트·고객(음성 노트도).
- 회귀 `--suite qnoteprep`(3폭 · 아이패드 폭의 앱 설치 바닥 안내는 감추고 잰다) · 서버 임시 시험(생성자만·새지 않음·일정 묶음·방식 잠금·점검·Q file 권한).

## 녹음이 멈춘 까닭은 닫힘 번호로 갈라 말한다 (2026-12-23 박제 · D83)

- **4030 = 고객 한도**(`QuotaBar` — «AI 받아쓰기만 멈춤, 기록·메모는 그대로» + 승인) · **4032 = 우리 문제**(`creditExhausted`, 결제 권유 없음). 번호 없이 끊으면 «연결이 끊겨» 로 덮인다 — 새로 멈추는 까닭을 만들면 번호를 붙인다.
- 남은 실제 시간이 15분 이하면 `quota_warning`(남은 초) — 채널·언어 수로 빨리 닳는 것은 서버가 환산한다. 그 뒤 사용량은 60초마다 적는다.
- **한도를 넘긴 «하던 녹음» 은 30분 이어 준다**(`services/quota_grace.py` · D84) — 노트마다 한 번, 벽시계, 다시 이어도 끝 시각은 그대로, 새 녹음은 4030. 넘긴 시간도 사용량에 쌓인다. 승인·새 달이면 지운다. 메모리에만 둔다(재시작하면 유예 끝).
- 추정 잔액 0(`platform_credit_exhausted`)으로는 **도는 녹음을 끊지 않는다**(새 녹음만 막는다).

**녹음 중 설정 변경 (2026-12-23 · Irene «녹음할때 중간에 설정 바꾸면 적용이 안되는데»):**
- **알리는 것은 저장한 서버 라우트다** — `sessions.py` 가 commit 뒤 `live_registry.request_reload`(설정 0.3초 · 어휘 2.5초 모아서), 녹음 스트림이 `_reload_settings` 로 DB 를 다시 읽는다. 화면 신호만 쓰면 다른 기기·다른 창에서 바꾼 것이 안 닿는다. 녹음 연결이 들고 있는 설정을 늘리면 `_LIVE_SETTING_FIELDS` 와 그 함수를 같이 고친다.
- 받아쓰기 언어·어휘는 새 연결이어야 먹는다(`needs_restart`) → **마이크는 자동으로 갈아 끼워 이어 녹음**(`restartForSettings`), **온라인 회의는 멈추고 [받아쓰기 이어하기]**(탭 공유가 클릭을 요구한다). 설정 창이 열려 있는 동안은 미룬다(`useSettingsRestart`).
- 설정 저장은 비운 값을 `''`·`[]` 그대로 보낸다(undefined = «안 건드림» 이라 지운 것이 되살아난다) · 저장이 된 뒤 창을 닫는다. 검사 `--suite recsettings`.
- **문장 시각 = 이 노트에서 녹음된 소리 길이**(멈춰 있던 시간은 안 셈 · 2026-12-24) — 녹음 연결을 새로 열면(언어·어휘 저장 · 이어하기 · 끊김 재개 · 기기 옮기기) 받아쓰기는 0초부터 다시 센다. `live.py` `time_base`(= `live_registry.audio_so_far`, 메모리가 비었으면 마지막 문장 끝)를 **내보낼 때·저장할 때만** `_abs` 로 더한다. 버퍼·병합기·`audio_buf.extract` 는 연결 안 시각 그대로(더하면 목소리로 이름 붙이기가 조용히 멈춘다). 문장 시각을 내보내는 길을 늘리면 `_abs`/`_abs_result` 를 지난다.
- 목록 줄에 세션 상세를 넣을 때는 **합친다**(`{ ...s, ...detail }`) — `recorder_live` 는 목록 응답에만 있어 통째로 바꾸면 문장 0개 노트가 녹음 중인데 «준비됨» 이 된다(2026-12-24).

**녹음 켜기 — 한 번 누르면 켜진다 (2026-12-23 · Irene «준비할지 녹음시작할지 설정에서 알게» · «눌러도 바로 반응 안해서 또 눌렀더니 꺼졌어»):**
- 설정 창 = [준비만 해두기] / [기록 시작](바로 시작) · «바로 음성 기록» = 만들고 바로 녹음. 모두 `handleStartMeeting(cfg, { record })` 한 곳. 다른 창에서 온 `/notes?new=quick` 는 메뉴만 연다(누름이 없다).
- 여는 중 중복 누름은 **엔진이** 막는다 — `startRecorder` 는 같은 노트면 같은 약속을 돌려주고, 여는 동안 `getRecorderState()` 는 null(다 열리기 전엔 «녹음 중» 이라고 하지 않는다). 여는 중 멈춤 = `RecorderCancelledError`(화면은 말하지 않는다).
- 켜진 뒤 0.8초 안의 [중지]·[종료] 는 받아넘긴다(`RecordControls.notLateTap`) — [시작] 자리에 둘 중 하나가 온다.
- 폰(≤640): 녹음 버튼 44px + 글자 · 번역 17px 진하게, 원문은 색만 흐리게(크기 고정). 검사 `--suite recstart`(`RECSTART_ONLY=폰`).

**받아쓰기 비교(그림자 · 2026-12-28 · `docs/QNOTE_STT_SHADOW.md`):** 우리 내부 회의 소리를 Soniox 로도 보내는 시험. 나가는 문은 `services/stt_shadow.gate` 한 곳(확인 못 하면 닫힘 — 고객·프로젝트·일정 연결, 상담, 멤버 아닌 참석자면 0바이트). `live.py` 는 `offer` 만 부르고 기다리지 않는다. 비교 글은 별도 파일에만 — 어떤 응답에도 싣지 않는다. 고치면 `scripts/check_stt_shadow.py` 를 다시 돌린다. 2027-01-31 에 저절로 닫히고 02-14 에 파일이 지워진다.

**녹취 글의 왼쪽 시작 자리는 늘 같다 (2026-12-29 · Irene «글이 좌측 정렬에서 계속 뒤로 이동하는데 … 좌측 위치는 변함없어야 해»):**
- 글 왼쪽(같은 줄)에 아무것도 두지 않는다 — 이름·[자동]·▾·배지·단추·시각은 글 **위** 줄 `SpeechMeta`(`pages/QNote/transcriptRow.tsx`) 안에. 말하는 중 줄도 같은 윗줄을 가진다. 질문 카드는 음수 여백으로 글 x 를 일반 발화와 맞춘다. 검사 `--suite qnoteleft`.
