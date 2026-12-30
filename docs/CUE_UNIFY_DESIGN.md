# PlanQ 안의 AI 를 하나로 — «Thinking Studio» · «Cue» · «내 AI» (2026-12-24 · 방 7c1072d5)

> Irene 12-24: PlanQ 안 AI 사용이 «여기저기 있어서 의도가 잘 안 읽힌다» → 전수 조사 + 하나의 쉬운 체계로 정리하는 설계.
> 상태: **설계만 · Fable 설계 검토 1회 = DESIGN-READY**(3~9절이 판정 원문, «작업 모델 덧붙임» 만 내가 적은 것). 코드·DB 변경 0. 조사 기준 커밋 2a419f9d3. 이름은 `public/locales/ko/*.json`, 횟수는 서버 기록 코드(`recordUsage`)를 읽어 확인했다(화면을 눌러 재지는 않음).

## 1. 지금 모습 — 숫자로
- 화면 문구에 «AI» 가 든 줄 414개(ko, 관리자·랜딩·약관 포함), «Cue에게»(붙여 씀) 9 · «Cue 에게»(띄어 씀) 14.
- 같은 일에 이름이 여럿: 업무 만들기 = «AI»·«AI 로 업무추가»·«AI 로 업무 나누기»·«Cue» 바 / 글쓰기 = «AI 로 쓰기»·«AI 로 작성»·«AI 답변 초안»·«AI 작성»·«AI 신규작성»·«AI 자동 작성» / 고치기 = «AI 로 다듬기»·«AI 수정»·«AI로 수정»·«AI 로 고쳐서 미리보기»·«다시 만들기».
- 아이콘 4종: 별(5각) · 다른 별(`Icons.SparkleIcon`) · 글자 ✨(보고서) · 말풍선(사이드바 Cue — Q talk 과 같은 그림).
- 쓰는 횟수를 누르기 전에 보여 주는 곳은 **2곳**뿐(문서 AI 창 · 프로젝트 전체 일정).

### 조사하다 찾은 결함 (이름과 별개 — 처리는 6절)
| # | 사실 | 근거 |
|---|---|---|
| F1 | **«Cue 전체 일시정지» 는 이름보다 좁다** — 고객 답변만 멈춘다(설명 문구는 맞고 제목이 넓다). 업무 후보 자동 추출·번역·파일 색인·Cue 담당 업무는 계속 돈다 | `cue_paused` 를 읽는 곳 = `cue_orchestrator`·`cueReplyMode`·`conversation_cue` 뿐 |
| F2 | Q info «AI 추가» 는 «Cue 사용량 차감» 이라면서 **기록이 안 된다** — 없는 함수 `planEngine.consume` 을 부르고 오류를 삼킴 | `routes/kb.js` ai-ingest 끝 · `services/plan.js` 에 consume 없음 |
| F3 | 보고서 «AI 요약 생성» 은 한도 확인도 기록도 없다 | `routes/reports.js` generate-narrative · `services/reportNarrative.js` |
| F4 | 업무를 만들 때마다 예측 시간을 **자동으로 채워 저장**한다 — 끄는 곳 없음, Cue 사용 기록에도 안 남음 | `task_actions.aiEstimateInBackground`(businessId 를 안 넘김) |
| F5 | 업무 목록·상세의 «AI 추천» 시간, 프로젝트 캔버스 «AI로 초안 채우기» 는 **미리보기 없이 바로 저장** | `QTaskPage.requestAiEstimate` · `TaskDetailDrawer` · `routes/projects.js` canvas/ai-draft |
| F6 | 설정 › Cue 사용량의 종류 이름이 4개만 번역돼 나머지는 `task_extraction` 같은 코드로 보이고, 고객에게 «예상 원가 $» 가 보인다 | `WorkspaceSettingsPage` cue 탭(요금제 화면은 이름 있음) |
| F7 | 자동 예측 시간이 **사람이 방금 적은 값을 덮을 수 있다** — 빈칸 확인을 업무를 만들 때 한 번만 하고, AI 답이 온 뒤에는 다시 보지 않는다(코드로 확인, 재현은 안 함) | `services/actions/task_actions.js` aiEstimateInBackground |

## 2. 전수표 — 지금 AI 가 쓰이는 곳
횟수 = 성공 1번에 깎이는 Cue 횟수(정본 `config/plans.js CUE_ACTION_WEIGHTS`). «없음» = 안 깎임. 미리보기: ○ 확인 뒤 저장 / ✕ 바로 저장 / — 저장하는 것 없음(또는 읽기용 결과).

### 2-1. 대화로 묻고 시키기
| # | 화면 · 파일 | 지금 이름 | 하는 일 | 횟수 | 누가 | 미리보기 |
|---|---|---|---|---|---|---|
| A1 | 사이드바·폰 윗줄·오른쪽 도구 → `CueHelpDrawer` | Cue (안에 «Q helper»·«Cue · 내 워크스페이스») | 사용법 안내 / 내 데이터 묻고 시키기 | 안내 없음 · 내 일 3 | 사람 | ○ 카드 |
| A2 | Q talk·Q mail 오른쪽 `PanelCueTabs`·`CuePanelSection` · 답장 줄 [Cue] | Cue | 보고 있는 대화·메일로 묻기 | 3 | 사람 | ○ 카드 |
| A3 | 전체 검색 `GlobalSearchModal` | Cue 답 · «Cue 창에서 이어서 묻기» | 검색창에서 답 | 3 | 사람 | ○ 카드 |
| A4 | 빠른 추가 마이크 `VoiceCaptureSheet` | 말로 추가 | 말 → 업무·일정·문서 카드 | 1 | 사람 | ○ |
| A5 | Q note 질문 줄·카드 `NoteAskDock` | Cue · Cue 에게 묻기 | A1 을 질문 담아 엶 | 3 | 사람 | — |
| A6 | «PlanQ 안내» 방 `supportRoom` · 비로그인 안내 | Cue | 사용법 답 | 없음 | 보낸 글에 자동 | — |

### 2-2. 업무
| # | 화면 · 파일 | 지금 이름 | 하는 일 | 횟수 | 누가 | 미리보기 |
|---|---|---|---|---|---|---|
| B1 | Q task 위 `CueTaskBar`(대화·메일·노트 패널에도) | Cue | 한 줄 → 업무 | 1 | 사람 | ○ |
| B2 | Q task 머리·프로젝트 업무 탭 `AiTaskCreateModal` | AI · AI 로 업무추가 · AI 로 업무 나누기 | 여러 업무·루틴·프로젝트 전체 일정 | 1 / 전체 일정 8 | 사람 | ○ |
| B3 | 템플릿 `TemplateSelectModal` | AI 에게 요청해서 고쳐 넣기 | 템플릿 업무를 고침 | 1 | 사람 | ○ |
| B4 | 업무 추가 폼·상세·목록 | AI 추천 · AI 다시 · AI 예측시간 추천 | 예측 시간 | 없음 | 사람 | 폼 ○ / 상세·목록 ✕ |
| B5 | 업무 만들 때 뒤에서 | (이름 없음) | 예측 시간 채움 | 없음 | **자동** | ✕ |
| B6 | 담당자 = Cue `cue_task_executor` | Cue가 자동 생성 · 다시 실행 | 요약·답장 초안·분류·조사 결과물 | 1 | **자동**(맡긴 순간) | 결과를 사람이 확인 |
| B7 | 부서·통합 보고서 `ReportUnitView`·`IntegratedReportView` | ✨ AI 요약 생성 (SCR) | 보고서 요약 글 | 없음(F3) | 사람 | ✕ |
| B8 | B2 창에서 | «'이름' 템플릿과 비슷해요» | 템플릿 추천 | 없음 | 자동 | — |

### 2-3. 업무 후보 뽑기
| # | 화면 · 파일 | 지금 이름 | 횟수 | 누가 | 켜고 끄는 곳 |
|---|---|---|---|---|---|
| C1 | Q talk `RightPanel` | 업무 추출 | 1 | 사람 | — |
| C2 | Q mail `MailContextPanel` | 업무 추출 | 1 | 사람 | — |
| C3 | Q note·메모 `QNotePage`·`MemoView` | 업무 추출 · 업무 | 1 | 사람 | — |
| C4 | Q sale 상담 기록 `SaleDetailPage` | 업무 추출 | B2 창으로(1) | 사람 | — |
| C5 | Q file 대화 파일 `chatFileExtract` | 업무 찾기 | 묶음마다 1 | 사람 | — |
| C6 | 대화방 `taskExtractorScheduler` | 자동 업무 추출 | 1 | **자동**(새 글 3개+) | 방마다 — 채팅 설정·오른쪽 패널·후보함. **고객 방은 기본 켜짐** |
| C7 | 메일함 `mailAutoExtract` | 업무 자동추출 | 1 | **자동**(하루 20통) | 메일 계정 설정·후보함. 기본 꺼짐 |

### 2-4. 글쓰기 · 읽기
| # | 화면 · 파일 | 지금 이름 | 하는 일 | 횟수 | 누가 | 미리보기 |
|---|---|---|---|---|---|---|
| D1 | 고객 대화방 `cue_orchestrator` | Cue 켜짐 · 바로 답변/초안만 · Cue 답변 대기 | 고객에게 답 | 1 | **자동** | 방식에 따라 |
| D2 | Q talk + 메뉴 `ChatAiBar` | AI 로 쓰기 · 작성 · 다듬기 | 보낼 글 | 1 | 사람 | ○ 입력칸 |
| D3 | Q talk 방 설정 | 번역 표시 | 새 글마다 두 언어 | 글마다 1 | **자동** | — · 기본 꺼짐 |
| E1 | Q mail 답장 `MailAiBar` | AI 답변 초안 · AI 로 다듬기 | 답장 초안 | 1(되묻기 때 2) | 사람 | ○ |
| E2 | Q mail 새 메일 `ComposeAiRow` | AI 로 작성 · 다듬기 | 메일 본문 | 1 | 사람 | ○ |
| E3 | 메일 본문 위 `MailBriefPanel` | 메일 내용 요약 | 이 메일 판단(요약+위험 신호) | 1, 저장본 있으면 없음 | 사람 | — |
| E4 | 메일 오른쪽 | 주요 내용 만들기 · 새 메일 반영 | 스레드 전체 요약 | 1 | 사람 | — |
| E5 | 메일 본문 위 | 번역하기 | 번역(저장) | 1, 다시 보기 없음 | 사람 | — |
| G1 | Q docs·프로젝트 문서 `PostAiModal` | AI · AI 신규작성 · AI 로 작성 · 자료 정리해서 시작 | 문서 초안 / 자료 정리 | 1 | 사람 | ○ / 자료 정리는 문서로 저장 |
| G2 | 문서 머리 `DocHeadActions` | AI 수정 | 고칠 곳 전·후 | 2 | 사람 | ○ |
| G3 | 자료 정리 끝 | AI 로 작성 | 후속 문서 | 1 | 사람 | 문서로 저장 |
| H1 | Q info `KbAiIngestModal` | AI 추가 · AI 자동 추가 · AI 분석 시작 | 글 → 항목 나누기 | 1 이어야 하나 기록 안 됨(F2) | 사람 | ○ |
| H2 | Q info 저장 때 | 자동 번역 | 항목 번역 | 항목마다 1 | 자동(창에서 켬) | — |

### 2-5. 고객 · 돈 · 프로젝트
| # | 화면 · 파일 | 지금 이름 | 하는 일 | 횟수 | 누가 | 미리보기 |
|---|---|---|---|---|---|---|
| I1 | Q sale 위 `SaleCueBar` | Cue | 상담 글 → 문의 | 1 | 사람 | ○ |
| I2 | 문의 추가 창 | AI 로 채우기 | 붙인 글 → 칸 | 1 | 사람 | ○ |
| I3 | 고객 상세 `SummaryCard` | 갱신 · AI 로 다시 | 히스토리 요약 | 1 | 사람 | — |
| I4 | 고객 추가 | 명함 사진으로 추가 · 사업자등록증으로 채우기 | 사진 → 칸 | 1 | 사람 | ○ |
| I5 | 메일에서 고객 추가 `ClientAddDrawer` | 메일 서명에서 읽는 중 | 서명 → 칸 | 1 | **자동**(창 열 때) | ○ |
| J1 | Q bill 새 청구서 | AI 작성 · AI 로 뽑기 | 글 → 청구서 칸 | 1 | 사람 | ○ |
| J2 | 급여 | AI 로 틀 제안 · PDF 읽기 | 항목 틀 · 대장 표 | 1 | 사람 | ○ |
| K1 | 프로젝트 캔버스 | AI로 초안 채우기 | 빈 전략·지표·과제 | 1 | 사람 | **✕** |

### 2-6. Q note — 전부 Cue 횟수가 아니라 **녹음 시간·하루 한도** 안
| # | 지금 이름 | 하는 일 | 누가 |
|---|---|---|---|
| N1 | (실시간) 번역 · 질문 감지 · AI 답변 · AI가 정리한 질문 | 녹음 중 도움 | **자동** — 번역은 노트 설정, 답은 «내 역할» |
| N2 | AI 사전 답변 · 어휘 추출 | 자료 올리면 준비 | **자동** |
| N3 | 말할 답(듣는 쪽은 «AI 설명») · 노트에게 묻기 | 이 노트로 답(D87) | 사람 |
| N4 | 요약 생성 · AI 요약 · AI 요약 생성 · AI로 수정 | 총정리·간략요약(D88) | 사람 |
| N5 | AI 추가 요청 · AI 로 만들기 | 다른 모양 결과 | 사람 |

### 2-7. 뒤에서 도는 것 · 설정 · 내 AI
| # | 이름 | 하는 일 | 횟수 | 끄는 곳 |
|---|---|---|---|---|
| P1 | 파일 색인 `fileIndex` · Q info 색인·태그 | Cue 가 파일 내용을 찾게 | 없음 | 없음(기밀 등급이면 안 읽음) |
| P2 | Cue 학습 `cueReplyStyleLearn`(주 1회) · 업무 패턴 제안 | «고객 답장 방식» 등 제안 | 없음 | 없음(대표가 수락해야 쓰임) |
| P3 | Cue 에이전트 `components/CueAgent/*` | «Cue · 내 PC» · **Cue에게 맡기기** · Cue 제안 · Cue 일감 | 없음 | 서버에서 꺼진 채(운영 미공개) |
| P4 | 연결된 AI 앱(ChatGPT·Claude) | 밖의 AI 가 PlanQ 를 씀 | 없음 | 프로필 · 권한 설정 |
| P5 | 설정 › Cue / 요금제 / 권한 / 메일 계정 / 방 설정 | 답 방식·지식·사용량·규칙 | — | **다섯 화면에 흩어짐** |
| P6 | 관리자 화면(회신 초안·SNS·AI 사용량) | PlanQ 팀 도구 | 없음 | 이번 정리에서 제외 |

AI 가 아닌 것(이름에 «자동» 이 있을 뿐): 접수 확인 자동 회신 · 주간 보고 자동 확정 · 자동 청구서 초안. → «Cue» 를 붙이지 않는다.
안 쓰는 코드: `generateClientSummary`(부르는 곳 0) · 문구 `qtalk page.sidebar.summary*` · 사용량 이름 `qnote_answer`·`post_draft`·`task_summarize`·`ai_estimate`(기록하는 곳 0).

## 3. Fable 검토에서 바로잡은 것 («초안» = 검토 전 문서)

| # | 초안 | 실제 | 처리 |
|---|---|---|---|
| 1 | F1 «전체 일시정지가 고객 답변만 멈춘다» = 결함 | 읽는 곳은 초안대로 3곳뿐(`cue_orchestrator`·`cueReplyMode`·`conversation_cue`). 다만 설명 문구(`settings.json` pauseHint)는 이미 «모든 **대화**에서 Cue 가 응답하지 않습니다» 다. **기능 결함이 아니라 제목이 넓은 것** | 스위치 범위를 넓히지 않는다. 제목만 «고객 답변 일시정지» 로. 살아 있는 스위치의 뜻을 넓히면 켜 둔 곳의 번역·추출이 말없이 멈춘다 |
| 2 | 서버 Cue 와 에이전트가 둘 다 «Cue 에게 맡기기» 자리를 쓴다 | «Cue에게 맡기기» 라는 **단추는 에이전트 것뿐**이다(`TaskRowActionMenu` rowAction.cueDelegate · `QTaskPage` 가 `cueAgentOn` 일 때만 창을 엶 · `cueagent.json`). 서버 Cue 는 단추가 없고 «담당자 = Cue» 로 고르는 길뿐. **담당자 결과도 다르다** — 서버 Cue 는 담당자가 Cue 로 바뀌고, 에이전트는 «내가 담당인 업무만», 담당자는 그대로 나 | 5-3 의 창 하나로 합치되 두 선택지에 담당자 결과를 한 줄씩 적는다 |
| 3 | 원칙 2 «Cue 업무» | B6(Cue 가 맡은 업무)와 같은 말이 된다 | «Cue 업무 추가» |
| 4 | 원칙 2 «Cue + 결과» 를 메일에 그대로 | E3·E4 가 둘 다 «Cue 요약» 이 되어 2026-09-09 Irene 이 일부러 나눈 이름이 다시 겹친다(`MailContextPanel.tsx` 423~427줄 주석 확인) | 한 화면에 요약이 둘이면 «Cue 요약» 을 쓰지 않고 지금 이름 유지 + 별 |
| 5 | 원칙 6 «자동은 설정 › Cue 한 곳» | 그 메뉴는 대표만(`navMenus.ts` ws-cue roles ['owner']). 방 자동 추출은 방 구성원, 메일함은 담당자가 바꾼다 | 5-5 — 한 곳은 «모아 보는 곳», 바꾸는 권한은 지금 그대로 |
| 6 | F6 «사용량 종류 이름을 번역» | 멤버별·기능별 사용량의 집은 `PlanSettings` «사용량» 절로 이미 정해졌다(`docs/AI_USAGE_CONTROL_DESIGN.md` B) | 설정 › Cue 의 사용량 칸은 번역하지 말고 **없애고 한 줄 + 링크**로. «예상 원가 $» 는 고객 화면에서 뺀다 |
| 7 | «AI» 줄 414개 | 그중 landing 54 · admin 51 · legal 7 · 프로필 «연결된 AI 앱» 은 남기는 곳 | 고칠 대상은 그보다 훨씬 적다. 목표 숫자는 가드 첫 실행값으로 잡는다(6절 1단계) |
| 8 | 안 쓰는 사용량 이름(`qnote_answer` 등) 삭제 | 지금 기록하는 곳은 0 이지만 **옛 기록 줄이 운영에 있을 수 있다**(확인 안 됨) | 이름표는 지우지 않는다. 부르는 곳 0 인 코드(`generateClientSummary`·`sidebar.summary*`)만 지운다 |
| 9 | «Q helper» 는 넷째 이름이라 없앤다 | 아직 살아 있다 — `CueTurnList.tsx:53` 안내 모드 말한 이 이름 · `CueHelpDrawer.tsx:632` 띄움 단추 · `common.json` title·askCue | D82 를 끝까지 적용: 전부 «Cue» |

확인된 것(초안 그대로 맞음): F2(`routes/kb.js:1209` 가 없는 `planEngine.consume` 을 부르고 catch 로 삼킴 · `services/plan.js` 에 consume 없음) · F3(`routes/reports.js`·`reportNarrative.js` 에 한도·기록 호출 0) · F4(`task_actions.js:1096`) · 가중치(help 3 · docs_edit 2 · project_plan 8 · 나머지 1) · 고객 방 자동 추출 기본 켜짐(`clientOnboarding.js:50`).
확인 안 한 것: F5·F6 의 화면 동작, 2-6(Q note 가 Cue 횟수를 안 쓴다)은 초안을 믿었다 — 구현 방이 첫 단계에서 다시 본다.

---

## 4. 확정 원칙 (3절 초안을 이것으로 바꾼다)

1. **말은 셋.**
   - **Thinking Studio** = 장소. 화면 없이 주제로 시작해 여러 단계로 생각하고 과정이 남는 곳. ko·en 모두 «Thinking Studio».
   - **Cue** = PlanQ 가 제공하는 AI 의 이름 하나(스튜디오 안에서 같이 생각하는 상대도 Cue). 지금 보는 화면에서 한 번에 끝나는 일.
   - **내 AI** = 실행을 누구 AI 로 할지 고르는 선택지(내 PC 에 연결한 내 AI 앱 · Cue 횟수 0).
   - 가르는 한 줄: **답이 카드 한 장으로 끝나면 Cue, 과정이 남아야 하면 Thinking Studio.** 횟수 계기는 하나(Cue 횟수) — 스튜디오용 둘째 단위를 만들지 않는다.
   - 넷째 이름 금지: Q helper · AI 모드 · AI 팀원 · 입력 자료의 «AI Work Studio»·«Thinking Board»·«Thinking Engine» 도 화면 이름으로 쓰지 않는다.
2. **이름 문법** (이 8개 밖의 새 동사를 만들지 않는다)

   | 종류 | ko | en |
   |---|---|---|
   | 창 열기 | Cue | Cue |
   | 요약 | Cue 요약 | Cue summary |
   | 새 글 | Cue 초안 | Cue draft |
   | 고치기(전·후) | Cue 수정 | Edit with Cue |
   | 문장 다듬기 | Cue 다듬기 | Polish with Cue |
   | 칸 채우기 | Cue 채우기 | Fill with Cue |
   | 여러 개 만들기 | Cue 업무 추가 · Cue 추가 | Add tasks with Cue · Add with Cue |
   | 시간 예측 | Cue 예측 | Cue estimate |
   | 넘기고 나중에 받기 | Cue 에게 맡기기(띄어 씀) | Hand off to Cue |
   | 다시 | 다시 만들기 | Regenerate |

   - **이미 뜻이 분명한 이름은 그대로 두고 별만 붙인다**: 업무 추출 · 업무 찾기 · 번역하기 · 말로 추가 · 명함 사진으로 추가 · 사업자등록증으로 채우기 · 메일 내용 요약 · 주요 내용 만들기 · 말할 답 · 노트에게 묻기.
   - «Cue에게»(붙여 씀) 9곳은 전부 «Cue 에게».
3. **«AI» 라는 낱말이 남는 곳**: 요금제 «AI 사용량» · 프로필 «연결된 AI 앱» · «내 AI» · 약관·동의 · 랜딩 · 관리자 화면. 그 밖은 0.
   - 출처 표지(Q note «AI 설명» 등)는 «AI» 대신 출처를 말한다: «노트에 없는 내용 · 일반 지식으로 답함» / "Not in this note · answered from general knowledge".
4. **아이콘 하나 = 5각 별**(`AiActionButton` 의 path 가 정본).
   - 사이드바·폰 윗줄 Cue: 말풍선 → 별(Q talk 과 겹침 해소).
   - `AiAssistButton` 기본 아이콘(체크박스)·호출부가 넘기던 아이콘 → 별. 무엇을 하는지는 글자가 말한다.
   - 보고서 글자 ✨ · `Icons.SparkleIcon` → 같은 별.
   - 색 두 단은 그대로(코랄 = 그 화면의 주 액션 하나 · 민트 = 보조). 코랄 디자인은 건드리지 않는다.
   - Thinking Studio 메뉴 아이콘은 별도(별·말풍선 아님 — 스튜디오 설계에서). 별은 «여기서 Cue 가 일한다» 에만.
5. **단추 약속 셋** — 5-4.
6. **자동은 한 곳에서 본다** — 5-5.
7. **내 AI** — 따로 이름·메뉴 없이 «Cue 에게 맡기기» 창의 선택지. 진행·승인 표시는 «내 AI» 로(5-3).

### 지난 결정과의 관계
| 결정 | 관계 |
|---|---|
| D82 | 그대로·강화(Q helper 까지 정리). 메일·채팅 옆 «정보»·«Cue» 두 탭 유지 |
| D87 | «말할 답»·«노트에게 묻기» 그대로. 일반 AI 표지 문구만 원칙 3 |
| D88 | 동작 그대로, 단추 글자만 [AI로 수정] → [Cue 수정]. DECISIONS 에 «일부 바뀜(이름)→새 번호» |
| D89 · D33 · D38 | 그대로. D38 고위험 행동은 «내 AI 로 실행» 에 열지 않는다(지금 레지스트리 그대로) |
| D90 | 금액·충전 안 건드림. 횟수 표시는 `CUE_ACTION_WEIGHTS` 만 읽는다 |
| D91 | «내 AI» 설명은 반드시 «내 PC 에 연결한 AI 앱» — «내 구독으로 PlanQ AI 를 돌린다» 로 읽히면 안 된다 |
| 에이전트 설계 Q-B ③(«이름은 Cue + 내 PC 표시») | **바뀜** — Irene 12-24 지시로 «내 AI». 까닭: Cue = 우리가 제공하고 횟수를 세는 것, 내 AI = 내 것·0회 로 갈라야 «왜 0회인지» 가 읽힌다 |

---

## 5. 화면별 설계

### 5-1. 이름 대응표 (ko → ko / en · 번호는 2절 전수표)
| # | 지금 | 바뀐 이름 | en |
|---|---|---|---|
| A1 | Cue · 안 «Q helper» · «Cue · 내 워크스페이스» | Cue · 모드 두 칸 «PlanQ 사용법» / «내 워크스페이스» · 말한 이는 두 모드 다 «Cue» | Cue · "How to use PlanQ" / "My workspace" |
| A1 띄움 단추 | Q helper — 사용 안내 + 피드백 | Cue — 사용 안내 + 피드백 | Cue — help & feedback |
| common askCue | Q helper 에게 자세히 묻기 | Cue 에게 자세히 묻기 | Ask Cue for details |
| A2·A3·A5·A6·B1·I1 | Cue | 그대로 | — |
| A4 | 말로 추가 | 그대로 + 별 | — |
| B2 | AI · AI 로 업무추가 · AI 로 업무 나누기 | **Cue 업무 추가** 하나(나누기는 창 안 탭 이름) | Add tasks with Cue |
| B3 | AI 에게 요청해서 고쳐 넣기 | Cue 수정해서 넣기 | Edit with Cue, then add |
| B4 | AI 추천 · AI 다시 · AI 예측시간 추천 | Cue 예측 · 다시 만들기 | Cue estimate · Regenerate |
| B5 | (이름 없음) | 자동 목록에 «업무 예측 시간 자동 채우기» · 채워진 값 옆 «Cue 예측» 표지 | Auto-fill time estimates · "Cue estimate" |
| B6 | Cue가 자동 생성 · 다시 실행 | Cue 가 만든 결과 · 다시 맡기기 | Made by Cue · Hand off again |
| B7 | ✨ AI 요약 생성 | Cue 요약 | Cue summary |
| C1·C2·C3·C5 | 업무 추출 · 업무 찾기 | 그대로 + 별 | — |
| C4 | 업무 추출(B2 창이 열림) | Cue 업무 추가(후보함으로 안 가므로 «추출» 이 아니다) | Add tasks with Cue |
| C6·C7 | 자동 업무 추출 · 업무 자동추출 | **자동 업무 추출** 하나로 | Auto task extraction |
| D1 | Cue 켜짐 · 바로 답변/초안만 · «전체 일시정지» | 앞 둘 그대로 · **고객 답변 일시정지** | Pause customer replies |
| D2 | AI 로 쓰기 · 작성 · 다듬기 | Cue 초안 · Cue 다듬기 | Cue draft · Polish with Cue |
| D3·E5·H2 | 번역 표시 · 번역하기 · 자동 번역 | 그대로 + 별 | — |
| E1 | AI 답변 초안 · AI 로 다듬기 | Cue 초안 · Cue 다듬기 | Cue draft · Polish with Cue |
| E2 | AI 로 작성 · 다듬기 | Cue 초안 · Cue 다듬기 | 같음 |
| E3·E4 | 메일 내용 요약 · 주요 내용 만들기 · 새 메일 반영 | 그대로 + 별(09-09 결정 유지) | — |
| G1 | AI · AI 신규작성 · AI 로 작성 · 자료 정리해서 시작 | **Cue 초안** 하나 · 창 안 두 칸 «새로 쓰기» / «자료 정리» | Cue draft · "Write new" / "Organize materials" |
| G2 | AI 수정 | Cue 수정 | Edit with Cue |
| G3 | AI 로 작성 | Cue 초안 | Cue draft |
| H1 | AI 추가 · AI 자동 추가 · AI 분석 시작 | **Cue 추가** 하나 · 실행 단추 «등록»(등록 전 확인을 켜면 «정리하기») — 2026-12-30 Irene 지적으로 «나누기» 에서 바꿈 | Add with Cue · "Add" ("Organize") |
| I2 | AI 로 채우기 | Cue 채우기 | Fill with Cue |
| I3 | 갱신 · AI 로 다시 | Cue 요약 · 다시 만들기 | Cue summary · Regenerate |
| I4·I5 | 명함 사진으로 추가 등 | 그대로 + 별 | — |
| J1 | AI 작성 · AI 로 뽑기 | Cue 채우기 | Fill with Cue |
| J2 | AI 로 틀 제안 · PDF 읽기 | Cue 채우기 · PDF 읽기(+별) | Fill with Cue |
| K1 | AI로 초안 채우기 | Cue 채우기 | Fill with Cue |
| N1 | AI 답변 · AI가 정리한 질문 | Cue 답 · Cue 가 정리한 질문 | Cue answer · Questions Cue noted |
| N2 | AI 사전 답변 | Cue 사전 답변 | Cue prepared answers |
| N3 | 말할 답 · 노트에게 묻기 · «AI 설명» | 앞 둘 그대로 · 표지는 원칙 3 | — |
| N4 | 요약 생성 · AI 요약 · AI 요약 생성 · AI로 수정 | Cue 요약 · Cue 수정 | Cue summary · Edit with Cue |
| N5 | AI 추가 요청 · AI 로 만들기 | Cue 초안 | Cue draft |
| P3 | Cue · 내 PC · Cue에게 맡기기 · Cue 제안 · Cue 일감 · Cue 작업 중 N건 | 내 AI · (창의 선택지) 내 AI 로 실행 · 내 AI 제안 · 내 AI 일감 · 내 AI 작업 중 N건 | My AI · Run with my AI · My AI suggestions · My AI jobs · My AI working · N |
| P4 | 연결된 AI 앱 | 그대로 | — |
| 사용량 | 이번 달 사용량(설정 › Cue) | «이번 달 Cue N / M회 [AI 사용량 보기]» 한 줄 | Cue this month N / M · View AI usage |

문구 키는 이름을 바꾸지 말고 **값만** 바꾼다(키 대이동은 ko/en 짝 검사·기본값을 한꺼번에 깨뜨린다). 동사 8개는 `common` 에 한 벌(`cueVerb.*`) 두고 새 단추는 그것만 쓴다.

### 5-2. Thinking Studio — 이름·자리·경계만
- 자리: 좌측 메뉴 `main` 구역 맨 위(대시보드 위). 키 `studio` · 주소 `/studio` · 대표·멤버만(고객 없음) · 이름 «Thinking Studio»(ko·en 같음) · 한 줄 소개 «Cue 와 함께 생각해요» / "Think it through with Cue".
- **화면이 생기기 전에는 메뉴를 넣지 않는다.** «준비 중» 자리도 두지 않는다 — 빈 메뉴는 «여기저기» 를 하나 더 만든다.
- 스튜디오가 열리는 날 같이 할 것:
  - Cue 창 대화 끝에 «Thinking Studio 에서 이어서 생각하기» / "Continue in Thinking Studio"(대화를 들고 감).
  - **좌측 메뉴의 Cue 줄은 뺀다.** Cue 를 여는 곳은 화면 위·오른쪽 도구·단축키(어느 화면 위에서나 여는 것이라는 뜻과 맞는 자리). 좌측에 AI 메뉴가 둘이면 같은 혼란이 다시 생긴다. 빼기 전에 운영에서 Cue 창이 어느 입구로 열리는지 숫자를 한 번 본다(개발 서버 1357회의 입구별 몫은 모른다).
  - 스튜디오가 업무·문서를 만들 때는 Cue 와 같은 확인 카드, 같은 Cue 횟수.

### 5-3. «Cue 에게 맡기기» 창 하나 (서버 Cue + 내 AI)
- 입구: 업무 줄 메뉴 · 업무 상세 · 업무 후보 카드. 담당자 고르기 목록의 «Cue» 는 그대로 둔다(같은 동작의 다른 문).
- 창:
  ```
  Cue 에게 맡기기                                  «{{업무 제목}}»
  무엇을 할까요   [요약] [답장 초안] [분류] [조사]   직접 지시(선택) ____
  누가 할까요
   ◉ Cue          요약·초안·분류·조사를 해서 결과물에 올려요.
                  담당자가 Cue 로 바뀌어요 · Cue 1회
   ○ 내 AI 로 실행  내 PC 에 연결한 내 AI 앱이 해요. 보내기·고치기는 내가 승인한 것만.
                  담당자는 그대로 나 · Cue 횟수 안 씀
                                              [취소] [맡기기]
  ```
  en: "Hand off to Cue" · "Cue — Summarizes, drafts, sorts or researches and posts the result. Assignee becomes Cue · 1 Cue" · "Run with my AI — The AI app connected on your PC does it. Sending and editing only with your approval. You stay the assignee · No Cue used".
- «내 AI 로 실행» 은 에이전트가 켜진 워크스페이스에서만 보인다. 켜졌는데 연결된 PC 가 없으면 흐리게 + «PC 연결이 필요해요 [연결하기]»(프로필 «연결된 AI 앱»). 꺼진 곳(지금 운영)은 줄 자체가 없다.
- 내가 담당이 아닌 업무는 «내 AI 로 실행» 흐리게 + 이유(지금 서버 술어 그대로).
- 에이전트의 진행·승인·사이드바 줄·일감 목록은 남는다(승인 화면은 안전 장치라 숨기지 않는다). 이름만 «내 AI». «선택지로만» = **시작하는 문이 이 창 하나**라는 뜻이다.
- 새 서버 표면 0 — 서버 Cue 쪽은 지금의 담당자 변경, 내 AI 쪽은 지금의 맡기기 호출.

### 5-4. 단추 약속 셋
1. **한 줄 + 횟수** — 공용 부품 하나(`CueHint`)를 `AiActionButton`·`AiAssistButton`·`cueBarShell`·`AiRegenerateBar` 가 같이 쓴다.
   - 누르면 창·입력 바가 열리는 것: 실행 단추 옆 발치 줄에 늘 보인다. «{{한 줄}} · Cue N회».
   - 누르면 바로 도는 1회짜리(업무 추출·요약·번역): 마우스·키보드 초점에 말풍선, 손가락 화면에서는 진행 줄 첫머리(«업무 후보를 찾는 중 · Cue 1회»). 단추마다 숫자를 박지 않는다 — 패널이 숫자투성이가 된다.
   - **2회 이상은 누르기 전에 반드시 눈에 보인다.** 지금 문서(2)·전체 일정(8)만 있고 **가장 많이 쓰는 Cue 묻기(3)가 빠져 있다** → Cue 창·패널·검색 입력칸 발치에 «질문 한 번 = Cue 3회 · 사용법 안내는 안 써요» / "Each question uses 3 Cue · How-to answers are free".
   - 표기: «Cue 1회» / "1 Cue" · 0 = «Cue 횟수 안 씀» / "No Cue used" · Q note = «녹음 시간에 포함» / "Included in recording time" · 변동 = «글마다 Cue 1회»·«묶음마다 Cue 1회»·«저장된 요약은 다시 봐도 안 써요».
   - **숫자는 화면에 적지 않는다.** 서버가 `CUE_ACTION_WEIGHTS`(없으면 1)를 요금제 응답에 실어 주고 화면은 action 이름으로 읽는다. 가중치가 바뀌면 문구가 거짓말이 되는 것을 막는다.
2. **저장 전 미리보기** — 규칙 한 줄: **있는 것을 덮어쓰면 반드시 전·후를 보이고 [적용], 새로 만드는 것은 초안·나만 보기로.**
   - B4 업무 상세·목록 예측: 바로 저장 → «Cue 예측 2시간 [적용]» 칩.
   - K1 캔버스: 바로 저장 → 채울 내용 미리보기 + [적용]. 빈 칸만 채운다.
   - B5 자동 예측: 사람이 적은 값은 덮지 않는다(구현 때 확인) · 값 옆 «Cue 예측» 표지 · 자동 목록에 스위치(기본 켜짐 = 지금과 같음).
   - G1 자료 정리·G3: 새 문서라 통과 — 만든 문서가 «나만 보기» 로 시작하는지만 확인.

### 5-5. 자동으로 도는 것 — 설정 › Cue «Cue 가 알아서 하는 일» / "What Cue does on its own"
한 표. 줄마다: 이름 · 무엇을 언제 · 횟수 · 지금 상태 · 바꾸는 곳.

| 줄 | 횟수 | 상태·바꾸는 곳 |
|---|---|---|
| 고객 답변(D1) | 답마다 1 | 여기서 방식·«고객 답변 일시정지» · 방별은 «켜진 방 N개 [보기]» |
| 자동 업무 추출 — 대화방(C6) | 1 | «켜진 방 N개 [보기]» → 방 목록·스위치 · «새 고객 방은 켜진 채 시작» 표시 |
| 자동 업무 추출 — 메일함(C7) | 1(하루 20통까지) | «켜진 메일함 N개 [보기]» → 메일 계정 설정 |
| 대화 번역 표시(D3) | 글마다 1 | «켜진 방 N개 [보기]» |
| Q info 자동 번역(H2) | 항목마다 1 | 추가 창에서 켬(안내만) |
| 업무 예측 시간 자동 채우기(B5) | 안 씀 | 여기 스위치(새로 만듦 · 기본 켜짐) |
| 메일 서명 읽기(I5) | 1 | 고객 추가 창을 열 때만(안내만) |
| Q note 실시간 도움(N1·N2) | 녹음 시간에 포함 | 노트 설정(안내만) |
| 파일·Q info 색인(P1) | 안 씀 | 끌 수 없음 — 기밀 등급 파일은 안 읽음 |
| Cue 학습 제안(P2) | 안 씀 | 대표가 수락해야 쓰임 |

- **권한은 지금 그대로.** 목록의 방·메일함 스위치는 보는 사람이 이미 바꿀 수 있는 것만 움직이고, 나머지는 개수만 보인다. 새 권한을 만들지 않는다.
- 이 칸만 멤버에게도 연다(읽기 + 자기가 바꿀 수 있는 것). 설정 › Cue 의 다른 칸(답 방식·지식·규칙)은 대표만 그대로. 메뉴 `roles` 를 넓히는 것이므로 **구현 때 각 칸의 서버 호출이 대표 전용으로 막혀 있는지 호출해서 확인**한다(화면만 가리는 칸이 있으면 그 칸은 열지 않는다).
- 대표의 «모든 방 자동 추출 한 번에 끄기» 는 넣지 않는다 — 구성원 아닌 방의 설정을 바꾸는 새 권한이다. 운영 사용량에서 필요가 보이면 따로 설계한다.
- 방·메일함·노트 쪽 스위치 옆에는 «Cue 가 알아서 하는 일 전체 보기» 링크 하나. 흩어진 다섯 화면(P5)은 이 표가 길잡이가 된다.
- AI 가 아닌 «자동»(접수 확인 자동 회신·주간 보고 자동 확정·자동 청구서 초안)은 이 표에 넣지 않고 Cue·별도 붙이지 않는다.

### 5-6. 없애거나 합칠 진입점
| 무엇 | 처리 |
|---|---|
| «Q helper» 이름(창 제목·띄움 단추·말한 이·더 묻기) | 없앰 → Cue |
| B2 의 단추 이름 3개 | «Cue 업무 추가» 하나. 한 줄 바(B1)는 남김 — 빠른 한 건과 여러 건은 쓰임이 다르다 |
| G1 의 단추 이름 4개 + G3 | «Cue 초안» 하나, 갈래는 창 안에서 |
| H1 의 단추 이름 3개 | «Cue 추가» 하나 |
| C4 Q sale «업무 추출» | «Cue 업무 추가» 로(후보함이 아니라 B2 창) |
| I1 바 + I2 «채우기» | 둘 다 남기되 **미리보기 자리는 문의 추가 창 하나** — 바의 결과도 칸이 채워진 그 창으로(이미 그러면 그대로) |
| 에이전트 «Cue에게 맡기기»(줄 메뉴·후보 막대·한 번에 맡기기) | 5-3 창 하나의 선택지로 |
| 설정 › Cue «이번 달 사용량» 칸·«예상 원가 $» | 없앰 → 한 줄 + 요금제 «AI 사용량» 링크 |
| 글자 ✨ · `Icons.SparkleIcon` · Cue 말풍선 | 없앰 → 별 |
| `generateClientSummary` · `qtalk sidebar.summary*` | 삭제(부르는 곳 0 재확인 뒤) |
| 좌측 메뉴 Cue 줄 | Thinking Studio 가 열리는 날 뺌(5-2) |
| 남기는 것 | A3 검색의 Cue 답 · A5(D89) · 패널 «정보»·«Cue» 탭(D82) · 메일 요약 둘(09-09) |

---

## 6. 단계 (작은 것부터 · 단계마다 따로 커밋·검증)

| 단계 | 내용 | 검증·주의 |
|---|---|---|
| **0 결함** | F2 Q info «Cue 추가» 기록 고침 · F3 보고서 요약 한도·기록 · F1 제목 · F6 원가 $ 빼기 | **F2·F3 은 안 세던 것을 세기 시작한다 = 돈**. Fable 완료 검증 대상. 지난 사용은 소급하지 않는다. 릴리스 노트에 한 줄 |
| **1 이름·아이콘** | 5-1 문구 값(ko/en) · 별 · Q helper 정리. 동작 변경 0 | 가드 추가: 앱 문구에서 «AI» 가 든 줄 수 래칫(허용 = landing·admin·legal·요금제 사용량·연결된 AI 앱·«내 AI»), «Cue에게» 0건. 첫 실행값이 기준선. 폰·태블릿·데스크탑에서 en 글자 넘침 재기. D88 이름 바뀜을 DECISIONS 에 |
| **2 단추 약속** | 가중치를 서버가 내려 줌 · `CueHint` · Cue 묻기 3회 표시 · B4·K1 미리보기 | 가중치를 임시로 바꿔 화면 숫자가 따라오는지(양성 대조) |
| **3 맡기기 창** | 5-3 을 서버 Cue 선택지 하나로 먼저 | 담당자 변경 권한이 없는 사람에게 안 보이는지 |
| **4 자동 목록** | 5-5 · B5 스위치 | **`docs/AI_USAGE_CONTROL_DESIGN.md` 의 사용량 화면(B)이 들어간 뒤** — 같은 설정 화면을 두 방이 동시에 고치지 않는다. 멤버로 열어 대표 전용 호출이 403 인지 |
| **5 내 AI** | 에이전트 문구 «내 AI» · 맡기기 창 둘째 선택지 | `feature/cue-agent` 규칙대로. 운영은 꺼진 채 |
| **6 Thinking Studio** | 메뉴·이어가기 단추·좌측 Cue 줄 빼기 | 스튜디오 화면과 같은 배포에서만 |

1단계는 0단계와 독립이라 먼저 나가도 된다. 2~3은 1 뒤.

**2·3단계 한 것 (2026-12-24 · 방 50379c6b)**
- 횟수: 정본 `config/plans.js CUE_ACTION_WEIGHTS` → `GET /api/plan/cue-weights` → `hooks/useCueCost.ts` → `CueHint`(창·입력줄) · `useCueButton`(바로 도는 단추의 말풍선, 2회 이상은 글자 뒤에 늘). 문구에 숫자를 박으면 가드 `cuename` 이 막는다. 업무 예측은 «Cue 횟수 안 씀»(0).
- 미리보기: 공용 상자 `CuePreviewBox`(보고서 지금/새 글 · 캔버스 넣을 칸), 예측은 `CueEstimateButton` 칩. 서버도 저장하지 않는다 — `estimate/ai` 는 이력도 안 남기고, `canvas/ai-draft` 는 초안만, `canvas/ai-draft/apply` 가 **그때 아직 빈 칸만** 저장(횟수 없음).
- ★ 2026-12-28 부터 맡기기 단추·창은 시험 워크스페이스에서만 보이고 업무 상세에서는 뺐다(D113).
- 맡기기: `CueHandoffDialog` + `useCueHandoff`(보임 판정 한 곳 — 작성자·대표·관리자 ∧ 고객 아님 ∧ 끝나지 않은 업무). 담당자 변경 PUT 에 `cue_kind`·`cue_instruction` 을 얹고 `services/cueTaskHandoff.js` 가 검사 — 요약할 글이 없거나 대화가 없는 답장은 담당을 바꾸기 전에 거절한다. 내 PC 의 Cue(에이전트)가 켜져 있으면 그쪽 창이 대신 뜬다.

**4단계 한 것 (2026-12-25 · 방 26d0fd0e)**
- 표: `pages/Settings/CueAutomationsSection`(+`CueAutoRooms`) ← `GET /api/businesses/:id/cue/automations` · `…/automations/rooms?kind=reply|extract|translation`(`routes/cue_settings.js` · 술어 `services/cueAutomations.js`). 새 자동 일을 더하면 이 표에 한 줄 더한다(AI 아닌 자동은 넣지 않는다).
- 방 이름은 «보이고 바꿀 수 있는 방» 만, 나머지는 개수. 스위치 저장은 채팅 설정과 같은 문(PATCH conversations · PUT …/cue) — 새 권한 0. 메일함은 볼 수 없는 공용 메일함이 있다는 것도 알리지 않는 규칙(qmail ⑬)이 먼저라 **보이는 것만 센다**.
- B5 스위치 = `businesses.permissions.cue_auto.estimate`(없으면 켜짐 · 읽기는 `autoEstimateOn` 하나 · 저장 `PUT /:id/cue {auto_estimate}` 대표만). 끄면 AI 를 부르지 않는다. 이미 채운 값은 그대로.
- 멤버에게 연 것: 이 표 + 본인 «내 Cue 기억»(서버가 본인만). 답 방식·사용량·워크스페이스 지식은 대표만, 질문 분석은 대표·관리자만.
- 검사 `node scripts/e2e/cue-automations-canary.js [server|owner|member]`(양쪽 역할 403 · 실제 AI 켬/끔 · 3폭×ko/en).

**5단계 한 것 (2026-12-25 · 방 fa79a7b2 · `feature/cue-agent`)**
- 창은 `CueHandoffDialog` 한 벌. 에이전트가 켜진 곳에서만 `CueAgent/CueHandoffWithAgent`(지연 조각)가 «내 AI 로 실행» 줄을 만들어 넘긴다 — 꺼진 곳은 그 문구·요청·조각이 0. 옛 `CueDelegateDialog`·후보 줄의 맡기기 단추·상세 «일감» 칸의 맡기기 단추는 없앴다(시작하는 문 = 이 창 하나).
- 종류는 하는 쪽마다 다르다: Cue = 요약·답장 초안·분류·조사 / 내 AI = 이 업무 처리하기(후보면 «후보에서 처리하기»)·내용 요약하기·답장 초안 쓰기(서버 틀 그대로 — 새 서버 표면 0).
- 창이 뜨는 사람: 담당자를 바꿀 수 있는 사람, 또는 켜진 곳에서 그 업무의 담당자. 못 고르는 줄은 흐리게 + 까닭(담당자 못 바꿈 · 내 담당 아님 · 이미 맡김 · PC 없음[연결하기]).
- 그대로 둔 것: 여러 건을 한 번에 맡기는 «내 AI 제안» · PC 에 까는 프로그램의 이름 «PlanQ Cue»(앱 이름·창 제목 — 바꿀지는 공개 전에 정한다) · AI 에게만 보이는 도구 설명.
- 검사 `dev-backend/scripts/cue-staging/check-handoff-ui.js <flow|member|candidate|widths|off>`(화면 서버 `web.js`).

---

## 7. 고객 안내 문구 초안

**ko — 제목: PlanQ 의 AI 가 «Cue» 하나로 정리됐어요**
- 이제 PlanQ 에서 AI 는 이름이 하나예요 — **Cue**. 별 모양(★)이 보이면 Cue 가 돕는 단추예요.
- 단추 이름도 쉬워졌어요: **Cue 요약 · Cue 초안 · Cue 수정 · Cue 채우기 · Cue 에게 맡기기**. 하는 일은 전과 같아요.
- 단추에 **Cue 를 몇 회 쓰는지** 보여요. 있던 내용을 바꾸는 일은 **먼저 보여 주고, [적용]을 눌러야** 저장돼요.
- Cue 가 알아서 하는 일(고객 답변, 자동 업무 추출, 번역)은 **설정 › Cue › «Cue 가 알아서 하는 일»** 에서 한눈에 보고 켜고 끌 수 있어요.
- 이번 달에 쓴 양은 **설정 › 요금제 › AI 사용량**에 있어요.
- (0단계가 나갈 때) 보고서 «Cue 요약» 과 Q info «Cue 추가» 는 이제 Cue 1회로 세요. 지난 사용은 세지 않아요.
- (스튜디오가 열릴 때) 오래 생각할 일은 좌측 맨 위 **Thinking Studio** 에서 Cue 와 함께 생각해요.

**en — Title: AI in PlanQ now has one name: Cue**
- AI in PlanQ now goes by one name — **Cue**. A star (★) marks every button Cue helps with.
- Button names are simpler: **Cue summary · Cue draft · Edit with Cue · Fill with Cue · Hand off to Cue**. They do what they did before.
- Each button shows **how many Cue uses it takes**. Anything that changes existing content is **shown first and saved only when you press Apply**.
- See and switch what Cue does on its own (customer replies, auto task extraction, translation) in **Settings › Cue › "What Cue does on its own"**.
- This month's usage is in **Settings › Plan › AI usage**.
- (with stage 0) Report "Cue summary" and Q info "Add with Cue" now count as 1 Cue each. Past use is not counted.
- (when the studio opens) For longer thinking, open **Thinking Studio** at the top of the left menu and think it through with Cue.

---

## 8. Irene 이 정할 것 — 둘뿐

1. **안 세던 두 가지를 세기 시작할까요?** 보고서 요약(지금 한도·기록 없음)과 Q info 추가(«차감» 이라 적혀 있지만 실제로는 기록 안 됨).
   - 가) 둘 다 Cue 1회로 세고 릴리스 노트에 알림, 지난 사용은 안 셈 — **권고**. 다른 요약·추가와 같은 값이고, 한도 없는 호출을 남기지 않는다.
   - 나) 계속 안 셈 — 그러면 단추에 «Cue 횟수 안 씀» 으로 적고, Q info 의 «차감» 문구를 지운다. 원가는 우리가 진다.
2. **직원 자기 AI(에이전트)가 한 일의 표시를 «Cue · 내 PC» 에서 «내 AI» 로 바꿀까요?**(에이전트 설계 Q-B ③ 을 바꿈)
   - 가) «내 AI» 로 — **권고**. «Cue = PlanQ 가 제공·횟수 셈 / 내 AI = 내 것·0회» 로 한 번에 읽힌다. 운영에서 꺼져 있어 지금 바꾸는 값이 가장 싸다.
   - 나) «Cue · 내 PC» 유지 — 맡기기 창 선택지만 «내 AI 로 실행» 이 되고 결과 표시는 Cue 라, 같은 것을 두 이름으로 부르게 된다.

둘 다 답을 기다리지 않고 1단계(이름·아이콘)는 시작할 수 있다. 1번은 0단계, 2번은 5단계만 막는다.

## 9. 구현 방에 넘기는 주의
- 이번 판정은 설계다. 0단계 F2·F3(사용량 = 돈)과 4단계 메뉴 권한 넓히기는 끝난 뒤 Fable 완료 검증 대상이다. 1·2·3단계는 자체 검증(숫자)으로 충분하다.
- 확인 못 한 사실: F5·F6 화면 동작 · Q note 가 Cue 횟수를 안 쓰는지 · B5 가 사람이 적은 값을 덮는지 · 운영 사용 숫자 · 입구별 Cue 창 사용 몫.

### 작업 모델 덧붙임 — 위 «확인 못 한 사실» 을 코드로 본 결과
- **Q note 는 Cue 횟수를 쓰지 않는다** — 맞음. 원가 장부(`/api/internal/ai-usage`)와 녹음 시간(`/api/internal/qnote/usage`)만 보낸다. 예외는 [업무 추출](C3) 1회.
- **F5** — 맞음. 목록은 답을 받자마자 `saveField` 로 저장한다(`QTaskPage.requestAiEstimate`), 상세도 같은 호출.
- **B5 가 사람 값을 덮는가** — 덮을 수 있다(F7). **0단계에 넣는다**: 저장 직전에 «아직 비어 있을 때만» 조건을 건다.
- F4(끄는 스위치)는 4단계, F5(미리보기)는 2단계에서 고친다.
- 아직 확인 못 함: 운영 사용 숫자 · 입구별 Cue 창 사용 몫(6단계 전에 필요) · 실제 화면을 눌러 본 확인.

- **B7 보고서 요약은 미리보기가 없다**(2절 표의 ○ 는 틀림) — 만든 글을 바로 저장해 **사람이 쓴 코멘트를 덮는다**(`ReportUnitView.doGenerate`·`IntegratedReportView`). 2단계에 B4·K1 과 같이 고친다.

**Irene 결정(2026-12-24): 8절 둘 다 권고대로** → D92 · D93.

판정: `VERDICT: DESIGN-READY` (Fable · 2026-12-24)
