---
paths:
  - "dev-backend/routes/task*.js"
  - "dev-backend/routes/tasks.js"
  - "dev-backend/services/task*"
  - "dev-backend/services/actions/task_actions.js"
  - "dev-backend/services/weekTaskSet.js"
  - "dev-backend/services/reviewStage.js"
  - "dev-backend/services/todo/**"
  - "dev-frontend/src/pages/QTask/**"
  - "dev-frontend/src/components/QTask/**"
  - "dev-frontend/src/utils/taskLabel.ts"
  - "dev-frontend/src/pages/Todo/**"
  - "dev-frontend/src/components/Candidates/**"
  - "dev-backend/services/candidateAccess.js"
  - "dev-frontend/src/pages/QProject/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q Task — 상태·승인완료·필드 권한·진행률

> **Q Task 상태 ENUM:** `not_started`, `waiting`, `in_progress`, `reviewing`, `revision_requested`, **`done_feedback`**, `completed`, `canceled`. 관점별 UI 라벨은 `dev-frontend/src/utils/taskLabel.ts` 참조 (i18n `status.{code}.{role}` 4차원 구조).
>
> **★ 승인완료(`done_feedback`) — 완료 **앞** 단계 (2026-09-12 부활).** Irene: *"업무 승인, 컨펌 다 받으면
> 완료 상태가 되는데 그러면 담당자가 확인을 못하잖아. 승인완료함 << 이렇게 단계 하나 완료 앞에 있어야
> 하지 않아? 요청받은 것처럼 확인필요에 뜨고 업무리스트에도 그대로 있게 해서 다음 처리 하게."*
> - 컨펌 정책 충족 시 `completed` 가 아니라 여기로 온다. **`completed_at`·진행률 100 을 찍지 않는다** —
>   찍으면 "오늘 완료"·주간 진척 그래프가 아직 안 끝난 일을 완료로 센다.
> - 담당자가 **"최종 완료"** 를 눌러야 닫힌다. `complete` 액션은 컨펌자가 있으면 막지만
>   `done_feedback` 일 때는 통과시킨다 — 그 예외가 없으면 **아무도 닫을 수 없는 막다른 길**이 된다.
> - **활성 상태다.** 이번 주 목록(`services/weekTaskSet.js`)·정렬(`popoutSort` STAGE_ORDER)·확인필요
>   5번째 버킷(`collectTasks`, verb `finish`)에 모두 들어간다. 하나라도 빠지면 "확인필요엔 뜨는데
>   업무리스트에선 사라진" 상태가 된다(2026-09-11 외부컨펌 신고와 같은 모양).
> - 2026-04-25~09-12 은 폐지 상태였고 그때 결정("자동완료 유지 + 알림만")을 **되돌린 것**이다.
>   같은 신고가 두 번 왔다(#282). **알림은 인지를 보장하지 못한다 — 단계로 만든다.**
> - 폐지값을 되살린 것이라 **운영 ENUM ALTER 가 없다.** ko/en 4관점 라벨도 이미 있었다.
>
> **Q Task 시간/진행율 권한 (2026-04-25):** `estimated_hours / actual_hours / progress_percent` 는 **담당자만 입력 가능**. 비담당자가 PATCH/PUT 시 `only_assignee_can_edit_hours` 403. 프론트는 `assignee_id !== myId` 시 input disabled (회색·점선·spinner 숨김). 다른 역할은 read-only 참고.
>
> **Q Task 본문 필드 책임선 분리 (2026-05-10, 사이클 N+5):** PERMISSION_MATRIX §5.7 정식 박제.
> - **description (의뢰 명세)** → **작성자만.** owner·admin·platform_admin 예외 없음 (2026-09-07 Irene:
>   "owner든 admin이든 누구든 그 기준이 맞는 거 아냐?"). 담당자는 코멘트로 보충
> - **body (결과물)** → **담당자만.** 예외 없음. 결과물을 바꿔야 하면 **컨펌 반려(revision_requested)** 로
>   담당자에게 돌려준다 — 그래야 바뀐 사실이 원장에 남는다. 직급으로 덮어쓰면 남지 않는다
> - ★ 삭제·프로젝트 이관 같은 **운영 권한**은 종전대로 owner/admin — 그건 책임선이 아니라 관리 행위다
> - **title/category** → 작성자/담당자/owner/admin
> - **DELETE task** → owner/admin. 작성자는 댓글·이력·리뷰어 0건 신생 task 만 (실수 정정용)
> - 프론트엔드: `TaskDetailDrawer.tsx` `canEditTitle/canEditDescription/canEditBody` 3분기. 권한 없으면 RichEditor `readOnly` + 섹션 옆 회색 "읽기 전용" 뱃지
> - RichEditor 의 anchor 는 `openOnClick: true` + `target=_blank` — editable/readOnly 무관하게 본문 링크 항상 새 탭

> **사이클 N+6/N+7 — v1.5.3 (2026-05-11):** 진행률 sync + reviewer 분기 + 관련업무·description 첨부 + 시간 자동 누적 + 모바일 UX. commit `1031409`.
>
> - **task_links 테이블 (양방향, a < b 강제)** — 관련 업무 링크. `routes/tasks.js` GET/POST/DELETE links + GET search. workspace 격리, cross-workspace 차단. 자기 자신·중복 차단. UI: `RelatedTasksSection.tsx` (description 섹션 안)
> - **TaskAttachment.context ENUM 'description_attach' 신설** — 의뢰자 영역 댓글식 첨부. 권한 = description 편집 권한 (**작성자만** — 2026-09-07 부터 owner/admin 예외 없음). `DescriptionAttachments.tsx` (FilePicker 패턴, uploads + 기존 파일·문서 link)
> - **Task.actual_source ENUM('auto','user')** — 시간 자동 누적 vs 사용자 입력 구분. `services/taskActualHours.js` recomputeActualHoursFromHistory + TaskStatusHistory afterCreate hook. in_progress 진입~이탈 라운드 합산. 사용자 직접 입력 시 'user' 자동 전환 + 자동 누적 정지
> - **reviewer 가드 (PUT 라우트)** — reviewer 0명이면 status='reviewing'/'revision_requested' 차단 (400 `no_reviewers_assigned`). 100% 자동 completed 도 reviewer ≥ 1 시 차단 (in_progress 유지, "확인 요청 보내기" 명시 클릭 필요)
> - **진행률 ↔ status 양방향 sync (PATCH + PUT 단일 진실 원천)** — `routes/tasks.js` PUT 에 progress → status 자동 전환 분기 추가. completed → active 전환 시 progress 100 → 90 자동 / completed 진입 시 progress < 100 이면 자동 100. frontend QTaskPage.saveField 의 이중 PUT 호출 제거
> - **이번 주 내 업무 필터** — 담당자=나 분기 status 화이트리스트 제거 → 활성 status 모두 표시 (reviewing 포함). "마감 책임 = 담당자 끝까지"
> - **statusOptionsFor 3곳 일관** — QTaskPage / TaskDetailDrawer / ProjectTaskList — reviewer 0명이면 reviewing/revision_requested 옵션 숨김
> - **모바일 UX** — FilePicker 75vh bottom sheet (slide-up, safe-area), QTalk LeftPanel PinBtn `@media (hover: none), (max-width: 1024px)` 항상 노출 + Unread `margin-left: auto` 우측 끝

> **댓글·메모 visibility 통일:** `personal`/`internal`/`shared` — `task_comments` 와 `project_notes` 공통 ENUM.
>

> **반복 설정 변경은 «오늘까지는 건드리지 않는다» (2026-11-10, Irene *"반복설정 바꿨더니 과거 지연된 업무들 다 없어졌어 … 이 회차부터 적용 했는데. «앞으로» 라고 하는 걸랑 헷갈리고"*)**
> - 판정은 `services/taskSeriesRecurrence.applySeriesRuleChange` 한 곳. 지우는 것은 **아직 시작 안 한 + 경계 뒤** 회차뿐 —
>   경계 = 고친 업무가 앞날이면 그 날짜(그 업무 자신은 남김), 오늘·지난 업무면 **내일**. 지연 회차·오늘 회차는 절대 지우지 않는다.
> - **생성 커서(`next_occurrence_at`)는 경계 뒤 새 규칙 첫 날짜**(`firstOnOrAfter`, 기준점은 부모 마감일). 옛 코드는 커서를
>   시리즈 맨 처음으로 되돌려 생성기가 **지난 날짜마다 가짜 지연 업무**를 지어냈다.
> - **바꾸는 즉시 새 회차를 만든다**(`generateOneSeries` + 비우지 않는 알림 버킷 = 알림 없음) — 자정 생성기를 기다리면 바꾼 직후 «고친 업무 1개만 남는» 화면이 된다(Irene 같은 날 2차 신고).
> - 화면(`SeriesScopeDialog` recurrence)은 «이 업무 다음부터»(앞날 업무일 때만) / «내일부터» 두 개 — «이 회차 이후·앞으로 전부» 는 폐기.
> - 회귀 `node scripts/check-recur-change.js`(실 HTTP + dev DB · 옛 코드로 5건 FAIL 확인한 양성 대조군 · ④ 음성 대조군 = 뒤 회차는 실제로 바뀌는가).

> **미확인 받은 요청은 오늘·이번 주 목록에 날짜 무관으로 든다 (2026-11-14, Irene · Fable)** — 술어는 확인필요 ① 하나
> (서버 `weekTaskSet.unackedRequestWhere`·`urgentTaskNotify.UNACKED_STATUSES` / 프론트 `todayTaskSet.isUnackedRequestToMe`).
> `myWeekWhere`(목록·우선순위 정본)에만 넣고 `myAssignedWeekWhere`(보고서·today_review)·summary·그래프에는 넣지 않는다. 기본 정렬 맨 위. 정본 `docs/WORK_FLOW_DESIGN.md §5`.
> ★ **단 «미래 전용»(날짜가 전부 다음 주 이후) 요청은 빼고, 확인 뒤 진행대기(waiting)도 미래 전용이면 뺀다** (2026-11-17, Irene «1월 달건데 리스트에 다 나와» · Fable decision B) —
> 서버 `weekTaskSet.notFutureOnly` · 프론트 `todayTaskSet.isFutureOnly` 한 벌. 확인필요 ① 술어는 그대로.

> **«요청» 은 만든 사람의 뜻으로 정한다 (2026-11-18, Irene «프로젝트 일정 짜느라 업무를 다 추가하면 … 다 요청으로 들어가» → «권고대로» B · Fable 설계 `docs/TASK_REQUEST_INTENT_DESIGN.md` §4)**
> - 요청 = `(as_request === true ∨ 만든 사람이 고객) ∧ 담당자 ≠ 만든 사람` — `task_actions.createTask` 의 `isRequest`. 남을 담당으로 넣었지만 요청이 아니면 **배정 업무**
>   (source manual · request_by NULL · 자동 컨펌자·확인 단계 없음 · 담당자 배정 알림은 감 · 예측시간은 담당자 몫이라 버림 = `assignedToOther`).
> - 길별: 폼 «요청하기» 모드만 `as_request:true`(토글은 모든 업무 추가 폼에, 기본 «업무») · AI 업무추가 확정·후보 등록·템플릿·옛 번들 = 배정 · 외부 AI 앱·Cue `create_task` 는 `as_request`(기본 false, 결과 `is_request`) · 메일 답변·급여 송금 = 명시 true.
> - «요청하기» 탭·숫자·통합 검색 «내가 요청»·작업대 요청 목록 = `request_by_user_id === 나` 하나. 권한용 isRequester(작성자 = 의뢰자)·완료/보류 알림(`request_by || created_by`)은 그대로.
> - **컨펌자 대기 중 «완료» 금지** — `taskTransition.completionBlockedByReview`(컨펌자 ≥1 ∧ 상태 ∉ {done_feedback, completed}) 한 벌을 `complete()`·`canEnterStatus(…,'completed')`(PUT 드롭다운)·revert 가 같이 쓴다. 막히는 사람 전원. 프론트 `statusOptionsFor` 같은 술어. 옛날엔 드롭다운으로 컨펌을 건너뛰고 닫혔다(dev 실측 200).
> - 이미 들어간 요청 → 배정: `node scripts/convert-requests-to-assigned.js --business <id> --creator <user_id>`(읽기만 기본 · `--apply` 장부 · `--revert <장부>`), 판정 `services/taskRequestConvert` 한 곳. 운영은 Irene 승인 뒤.

> **업무 «산출물» — 만들어야 하는 것의 종류 (2026-11-19, Irene «업무설명에 필요한 산출물 선택하게 … 기본 산출물 자동 검색 · 없는 건 입력해 저장» → «권고대로» · Fable 설계 `docs/TASK_DELIVERABLES_DESIGN.md`)**
> - **결과물(`tasks.body`·회차)과 다르다** — 결과물 = 만든 내용, 산출물 = 만들 것의 종류. 코드·표 이름은 `output_kind`, 화면 «산출물»/«만들 산출물»(en Expected outputs / To produce). `deliverable` 을 쓰지 않는다.
> - 기본 목록 22개는 서버 코드 한 곳(`services/taskOutputKindPresets.js` — key 는 바꾸거나 빼지 않는다), 처음 고를 때 사전 행 생성(`preset_key`), 보는 사람 언어로 보인다. 직접 입력은 워크스페이스 사전(상한 100·이름 40자·업무당 10).
> - 고치기 = 태그 축(작성자·담당자·owner·admin, 고객 403) · 반복은 `series_scope` 델타 · 보기 = 상세에만(고객도 읽기 전용) — 목록·공개 링크·게스트엔 싣지 않는다. 드로어가 상세 값으로 교체 PUT 을 보내므로 `attachOutputKindsTo` 를 빼면 데이터가 지워진다.
> - 따라가는 곳: 만들기·요청하기(생성 트랜잭션 안 `output_kind_ids`) · 반복 회차 · 복사 · 템플릿(`output_names`, 적용 때 없는 이름은 만든다) · AI 도구(있는 이름만). 회귀 `node dev-backend/scripts/check-task-output-kinds.js`(51항목 · 양성 대조군 2).
> - **산출물 링크(2026-12-21 · 설계 §12)** — 업무의 산출물마다 링크 1개(`task_output_kind_links.url`). 바꾸는 문은 `PUT /api/tasks/:id/output-kinds/:kindId/link` 하나(이 업무만 · 반복 범위 없음 · 감사엔 host 만). 링크는 `tasks.body` 와 같은 길 — 복사엔 따라가고 반복 회차·템플릿·AI 도구엔 없다. 고객은 상세에서 읽고 누른다. 저장은 https 만(보안 미들웨어가 본문 `url` 을 먼저 거른다). href 는 화면 `utils/httpUrl.safeHttpHref` 를 꼭 거친다. 회귀 같은 스크립트(91항목 · 대조군 2) + `--suite outputlinks`(3폭 · OL_CONTROL=1 대조군).

> **Cue 에게 맡긴 업무의 담당자 = 사용자가 한 말로 정한다 (2026-11-27, Irene «큐에게 업무를 요청하면 기본적으로는 요청한 사람에게 … 누구한테 요청 넣어 달라고 하면 그 사람이 담당»)**
> - 이름·직함 해석은 **`services/memberMention` 한 벌** — Cue 대화창(`cue_tools.settleTaskAssignee`)·말로 추가(voice)·Cue 업무 바/AI 업무 추가(`aiTaskPlanner.matchMemberByName`)·채팅 업무 후보(`task_extractor.resolveAssignees` 1-b). 이름 비교를 길마다 새로 쓰지 않는다.
>   단계: 그대로 → 호칭·조사·직함 뗀 이름 → 성 뺀 이름·표시명 앞부분 → 한 글자 오차(3자↑) → 직함·전문 분야(«대표님»·«박 개발자»), **단계마다 한 명일 때만**. 포함 일치(«지원팀» → 김지원)는 하지 않는다.
> - 지목 = «OO에게/한테/께 + 요청·부탁·시켜·맡겨…» · «담당은 OO» (`findTargets`). **언급만**(«OO가 보내준 자료», «OO한테 받은 파일»)은 지목이 아니다 → 요청한 사람.
> - Cue 대화창은 모델 인자를 사용자 말과 맞춘다: 말에 없는 사람·맡기는 말 없는 언급 → 비움(=나) · 지목 하나인데 모델이 비움 → 그 사람 · 못 찾음/여럿 → 비우고 카드 안내(`qhelper.note.assignee_unresolved|ambiguous`) + 설명 «요청 대상: OO» · 담당=나 → 요청 아님. 카드에서 사람이 고친 값(executeTool)은 덮지 않는다.
> - «OO에게 요청해줘» 에 카드 없이 답하면(«메시지는 못 보낸다») 한 번 되돌려 create_task 를 부르게 한다(`looksLikeTaskRequest` — 메일·휴가 결재·질문 제외).
> - 역할 힌트로 동료에게 배정하는 것은 **프로젝트 전체 일정 짜기(planCtx)만** — Cue 업무 바·일반 AI 업무 추가는 이름을 말했을 때만 남에게 간다.
> - 회귀 `node dev-backend/scripts/check-member-mention.js`(LLM 없음 · dev DB 읽기 · 옛 정확 일치 대조군).

> **함께 하는 사람 — 대표 담당 1명 + 돕는 사람 N명 (2026-12-05, Irene «업무담당자가 2명 이상인 경우도 있는데 … 모든 권한 같으면 이상해?» → «권고대로» · Fable 설계 `docs/TASK_COLLABORATORS_DESIGN.md`)**
> - 저장은 `task_watchers.role='collaborator'` + 자기 `actual_hours`. 행동은 `services/actions/task_collaborator_actions.js`(추가·빼기·내 시간) — 자격 판정은 참조자와 같은 `checkWatcherCandidate`(role 인자: 담당·컨펌자 409, 참조자는 같은 행 승격, 작성자·요청자 허용, 10명).
> - **업무 필드 권한은 바꾸지 않았다** — 상태·완료·진행률·기간·결과물은 대표 담당. 함께 하는 사람 시간은 업무 실제 시간 합계·가용시간·보고서에 넣지 않는다(2차 후보).
> - 내 업무 목록에만 든다(`weekTaskSet.myCollabWeekWhere` ↔ `QTaskPage.inWeekCanonical` 미러) · 우선순위 번호 밖(`taskPriority.collabOnlyIds` ↔ weekSet `isCollabOnlyFor`) · «참조» 탭은 role watcher 만(`utils/taskPeople`).
> - 담당·컨펌자로 바뀌면 행 흡수(이력 note 에 시간) · 반복 회차는 role 유지·시간 0 · 복사·템플릿은 안 따라감 · 인계는 후임에게 시간 0. AI 도구는 v1 에 없음(`watchersOf` 는 watcher 만).
> - 회귀 `node dev-backend/scripts/check-task-collaborators.js`(실 HTTP 3003).

> **확인요청·수정요청 뒤 «열어봄» — 단계가 아니라 표시 (2026-12-07, Irene «확인완료/피드백 대기 단계 추가하면 불필요하겠지? 좋은 방법 없을까» → Fable 판정 · «권고대로»(고객 컨펌자 포함) · 설계 `docs/TASK_REVIEW_SEEN_DESIGN.md`)**
> - **새 단계를 만들지 않는다** — 단계 = «다음에 누가 움직이나». 컨펌자가 봤든 안 봤든 다음 행동이 같다. 빈 곳은 기다리는 사람이 «상대가 열어봤나» 를 모르는 것 하나.
> - 저장 `task_reviewers.seen_at`·`seen_tracked`(옛 회차 0 → «아직 안 열어봄» 을 안 그림) · `tasks.revision_seen_at`. 찍는 문은 **`services/actions/task_seen_actions.markSeen` 하나**(`POST /api/tasks/:id/seen` — 화면이 상세를 열 때 한 번) + 승인·수정요청 때 같이 찍음. 사칭은 안 찍음.
> - 비우는 곳: 다시 확인요청(`taskTransition.submitForReview`)·확인 중 컨펌자 추가(회차 초기화) · 수정요청이 올 때 `revision_seen_at`. 화면은 마지막 수정요청 시각보다 뒤일 때만 «담당자 열어봄».
> - **단계 계산·확인필요·배지·정렬·알림·이력에 섞지 않는다.** 알림 `read_at` 을 «열어봄» 으로 쓰지 않는다.
> - **고객 응답엔 칸이 없다** — `taskClientView`(revision_seen_at + reviewers[].seen_*) · workflow GET(고객 보는 사람) · my-week(고객 범위). 화면 문구는 `components/QTask/reviewSeen.ts` 한 곳.
> - 보이는 곳: 상세 컨펌자 칸 아래 줄(칩은 폭이 좁아 꼬리가 잘린다 — 데스크탑 86px 실측) · 상태 옆 «담당자 열어봄» · 목록은 담당자 눈에만(표 = 알약 아래 작은 글, 폰 카드·팝아웃 = 알약 꼬리).
> - 운영 `migrate-task-review-seen.js`(배포 슬롯) · 회귀 `node dev-backend/scripts/check-task-review-seen.js`(실 HTTP · 진짜 고객 연락처 — dev «client@test» 는 ws 6 멤버 행이 있어 고객으로 안 잡힌다).

> **업무 마감 알림 — 업무 한 건에 설정 하나, 기본 꺼짐 (2026-12-15, Irene «업무마다 알림설정도 되나? 중요한 건 일정처럼» · Fable 설계 `docs/TASK_REMINDER_DESIGN.md`)**
> - 기준 = **마감일 09:00(워크스페이스 시간대)** − 설정(1 당일 아침·1일·2일·7일 전). 종일 일정과 같은 값·같은 라벨(`reminderOptions.reminderLabel(v, true)`).
> - 저장 판정은 **Task 모델 beforeSave 훅 → `services/taskReminder.applyOnSave` 한 곳**(마감일·설정이 바뀌면 다시 계산 · 저장 때 이미 지난 시각이면 닫아 늦게 안 쏨 · 마감일 지우면 세 칸 null). 마감일을 바꾸는 새 길이 묶음 `Task.update` 를 쓰면 훅을 안 탄다 — 행 단위로. `save({ fields: ['due_date'] })` 처럼 칸을 좁힌 저장도 훅이 정한 `reminder_sent_at` 을 버린다 — 좁히지 않는다(Fable 12-15).
> - 권한 `FIELD_RULES.reminder_minutes` = 기간과 같은 집합에서 고객만 뺌 · 받는 사람 = 담당자 ∪ 켠 사람(발송 때 멤버·`canAccessTask` 다시) · 완료·취소·승인완료·확인 중은 건너뜀 · 마감일 지나면 닫힘 · 종류 'task' · 근무시간 밖에도.
> - 시리즈 공유 값(`SERIES_CONTENT_FIELDS` ↔ 화면 `TASK_SERIES_FIELDS`) · 회차·복사 승계 · 고객 응답엔 없음 · AI 도구엔 없음(v1).
> - 회귀 `node dev-backend/scripts/check-task-reminder.js`(실 HTTP + 크론 now 주입 30항목 · 양성 대조 2).

> **이어지는 업무(바통) — 앞 업무가 끝나면 다음 담당자에게 바로 (2026-12-19, Irene «업무를 순서대로 다른 담당자들이 해야 하는데 … 연결될 때 사람들이 바로 바로 알아야해. 누가 끝냈다고» → «권고대로» · Fable 설계 `docs/TASK_BATON_DESIGN.md` · D59)**
> - 저장 `task_baton_links`(prev → next · 같은 워크스페이스 · 앞/다음 각 10개 · 순환 거절) + 알림 장부 `task_baton_state`(열림 1행). 걸기·풀기는 **`services/taskBaton/links.js` 한 곳**(화면 `/api/tasks/:id/baton*` · AI 도구 같이 · 워크스페이스 GET_LOCK) — 표에 직접 쓰지 않는다.
> - **업무 상태를 바꾸지 않는다** — 칩 `baton_state`(locked 잠김 · ready 시작 가능 · slip 순서 어긋남)와 까닭 `baton_reason` 은 **서버 계산 `taskBaton/state.judge` 한 함수**. 끝남 = done_feedback|completed(확인자 있으면 승인 때 넘김) · 취소된 앞 = 없는 것 · 보류된 앞 = 아직. 화면에 같은 식을 두지 않는다.
> - 넘김 판정 = **Task 모델 훅 한 곳**(`taskBaton/hooks` — 맨 바깥 트랜잭션 커밋 뒤) → `events.reevaluate`. 장부 INSERT IGNORE·조건부 UPDATE·DELETE 의 바뀐 줄 수가 승자(«열려 있음» = 줄 있음 + `relocked_at` NULL) — 앞 둘이 동시에 끝나도 한 통. 묶음 `Task.update(where)` 는 훅을 안 탄다 → 하루 한 번 대조(`reconcile`, 아침 요약 틱)가 늦은 알림 + 로그.
> - 알림 = 다음 담당자 한 사람(끝낸 사람 = 다음 담당이어도 — D75) · 완료 취소는 알리지 않고, 다시 완료해도 같은 사람에게 또 안 보냄(`notified_user_id`) · 끝낸 사람 창에는 `task:baton_handoff` 한 줄 · 링크 `?task=<다음>&baton_from=<앞>`(상세 위 띠) · 못 보는 앞 업무는 제목 없이. 같은 일로 가는 «완료/취소» 일반 알림에서 그 사람을 뺀다(`batonRecipientsOnDone/OnCancel`). 연결만으로는 알리지 않는다.
> - 순서 어긋남은 막지 않는다 — 아침 요약에 한 줄(앞 담당자 + 프로젝트 책임자 · 연결당 최대 3일 · 앞이 끝나면 다시 0).
> - 고객 응답엔 `baton_*` 없음(`taskClientView`) · 화면 `components/QTask/baton/`(흐름 줄·고르기·칩) · 회귀 `node dev-backend/scripts/check-task-baton.js`(실 HTTP 82항목 · 장부 대조군).
> - **어긋남 풀기(2026-12-22, D75 · 설계 §12)** — 까닭 셋(`prev_not_closed`·`started_early`·`start_passed`)과 단추(되돌리기·시작일 미루기·완료 부탁)는 `services/taskBaton/fix.js` 한 곳, 화면은 카드 `BatonSlipFix` 하나를 상세·프로젝트 띠(`BatonSlipBand`)가 같이 쓴다. 앞 업무 이름 `baton_blocker` 는 볼 수 있는 사람에게만(방송에는 안 싣는다). 확인할 일 두 갈래는 `.claude/rules/badges.md`.
> - 상태를 시작 전·진행 중·대기로 바꾸는 서버 문은 `services/actions/task_status_actions.changeStatus`(AI 도구·되돌리기 단추).
> - 아직: 템플릿 «순서대로 넘기기» 묶음 · 일정 선.

> **업무 목록 앞자리 — 요청 확인 체크 · 행에서 확인요청 · 진행 없이 확인요청 (2026-12-19, Irene «요청확인이 오면 … 확인했다는 체크 … 우측패널을 매번 안눌러도 … 진행안했어도 확인요청» → «권고대로» · Fable 설계 `docs/TASK_ROW_QUICK_REVIEW_DESIGN.md` · D63)**
> - 판정은 **`components/QTask/popoutQuickAction.quickActionFor(status, rc, isAssignee, ackPending)` 한 곳** — 팝아웃·메인 표·폰 행이 같이 쓴다. `ackPending = rowAckPending(task, me)`(확인필요 ① 술어 + source≠manual).
>   미확인 요청은 컨펌자 유무와 관계없이 **먼저** 'ack'(동그란 체크 · `/ack` 한 번 · 확인창 없음). 'submit' 은 `SUBMIT_FROM`(시작 전·진행대기·진행 중·수정요청) — 상세 `submitAvailable` 도 같은 집합(+ 미확인이면 확인이 먼저).
> - 행의 보내기는 **누르면 바로**(2026-12-22 · D74 — 12-19 «작은 확인창» 을 바꿈) — `useRowSubmit` 한 곳. 보내기 직전 `/workflow` 를 다시 읽어 ① 이미 확인 중이면 안 보냄(승인 초기화) ② **고객 컨펌자가 있으면** `SubmitReviewDialog`(이름·주소 — D4). 보낸 뒤 아래 한 줄 «보냈습니다 · [남길 말 쓰기]»(댓글 칸으로). body 안 실음 — 같은 업무 상세가 열려 있으면 상세가 보낸다(`pq:task-submit-open` → `submitReviewWithNote`, 저장 안 된 결과물 포함).
> - 상세 댓글 자리의 «누가 무엇을 했나» 줄은 **`taskThreadEvents.buildThread` 한 곳**(재료 = 이미 쌓인 `task_status_history`). 같은 일이 두 번 나오지 않게 메모 댓글·결과물 버전 줄과 합친다 · 이력 메모 원문은 싣지 않음(고객에게 안 보이는 댓글이 샘) · 단계·담당자·일정 변경은 넣지 않음. 검사 `node scripts/check-task-thread.js`(TT_CONTROL=1 대조군).
> - 확인 중(reviewing)은 표시만(다시 보내면 승인 초기화). 컨펌자 있는 업무엔 완료 체크 없음(2026-08-24) 그대로. 표 행은 체크 폭(15px)에 맞춘 작은 모양(`TableAckBtn`·`TableSubmitBtn`).
> - 회귀 `node scripts/check-row-quick-action.js`(판정표 20 · QA_CONTROL=1 옛 판정 대조군) · `node dev-backend/scripts/check-task-row-quick.js`(실 HTTP 13).

> **업무 상세 드문 항목 7종 — 이름 나열 칩 · 핀 고정 (2026-12-22, Irene · Fable 설계 · D78)** — `components/QTask/TaskDetailOptionalFields.tsx` 한 곳.
> - `보임 = 이번에 접지 않음 ∧ (값 있음 ∨ 이번에 꺼냄 ∨ 이번에 값이 있었음 ∨ (고정 ∧ 편집 권한))`. 값 있는 칸은 업무를 열 때 누구에게나 보이고, 고정은 빈 칸을 더할 뿐이며, 숨김은 저장하지 않는다.
> - **2026-12-28 Irene (D114)** — 태그는 드문 항목이 아니라 **늘 보이는 칸**(고칠 수 있거나 값이 있으면). 컨펌자 상태는 이름에 붙이고(「김오너 · 확인 전」) **확인을 요청하기 전에는 아무 말도 안 쓴다**(`reviewSeen.reviewerStateSuffix` 한 곳). 화면 이름 «함께 하는 사람» → **«추가 담당자»**(목록 딱지는 칸이 38px 라 «함께» 그대로 · 뜻·권한은 D35 그대로 — 상태는 대표 담당만). 검사 `run.js --suite taskpeople`.
> - 접기는 값을 지우지 않는다(요청 0건 · 칩에 개수/점). 저장하는 것은 고정뿐 — `table_prefs` 의 `task-detail-fields`(누르는 즉시 보냄, 모아 보내기 금지).
> - 칸 폭: **어느 폭이든 2열**(2026-12-29 Irene «2열씩 … 고정들은 불필요한 영역 만들지 말라니까») — 값 0~1개 반 칸, 2개 이상(또는 내 시간 칸) 한 줄 전체, 켜진 반복은 한 줄 전체·꺼진 반복은 반 칸. 공개·보안·반복도 **같은 격자 안**(따로 묶음·점선을 만들지 않는다). 추진과제|진행 한 줄, 태그는 짝이 있으면 반 칸. 좁은 칸(≤395)은 이름이 값 위로. 업무 추가 폼도 같은 2열(`AddOptRow`, 태그가 끝을 메움) — 칸마다 폭을 따로 주지 않는다. 검사 `--suite tasktwocol`. 새 드문 항목을 더하면 `OPT_ORDER`·`LABEL_KEY`·`detail.meta.add.*`·`optHas`·`optCanAdd` 를 같이 채운다.

> **잘린 업무 제목은 말풍선으로 (2026-12-22, Irene)** — 목록·칸반·프로젝트 업무·팝아웃 제목에 `data-full-title` 만 단다(`Common/TitleHoverTip` 이 화면에 하나 · 잘렸을 때만 뜸). 브라우저 `title` 을 같이 달지 않는다(두 개가 겹친다).

## 업무 후보 — 권한자에게만 · 한 번에 버리기 (2026-12-28 · D117 · `docs/CANDIDATE_OWNER_DESIGN.md`)
- 누구 것인지·누가 처리하는지는 `services/candidateAccess`(`triageOf`·`authorityOf`) 한 곳. 담당은 **이름으로 한 사람이 확인될 때만** — 역할·말한 사람으로 짐작해 채우지 않는다. «볼 수 있는 전원» 단계를 다시 넣지 않는다.
- 후보를 보이는 새 화면은 `TaskCandidateCard`(«왜 내 것» 줄 포함) + `useCandidateTrash`(한 번 + 되돌리기) + 권한 없는 것은 `OthersLine`(개수만).
- 처리 문을 새로 내면 `candidateAccess.actError` 를 건다. 회귀 `dev-backend/scripts/check-candidate-owner.js` · `--suite candowner`.

## 고객에게는 공수·업무보고가 없다 (2026-12-28 박제 — `docs/CLIENT_SCREEN_FIT_DESIGN.md` · D131)

- 고객이면 예측·실제 시간, 계획/가용 칩, 업무보고 탭, 추가 담당자·외부컨펌·주요 업무·태그·연결하기·일일 기록이 안 보인다. 컨펌자·참조는 읽기만, 삭제는 내가 만든 업무만.
- 직원 전용 조회는 `staffFetch(bizId, url)`(`services/staffFetch.ts`)로 부른다 — 고객이면 보내지 않는다.

## 다른 프로젝트 일정 바로 가져오기 (2026-12-29 · Irene «저장 안한거라도 그냥 가져다 사용하게»)
- 템플릿 창 «다른 프로젝트» 탭 → `routes/task_template_from_project.js`. 임시 템플릿 행을 만들지 않는다 — `collectProjectItems`(메모리) → `applyItems` 한 길(저장한 템플릿 적용과 같은 함수).
- 원본·받는 프로젝트 둘 다 같은 워크스페이스 ∧ 내가 볼 수 있는 것(`visibleProjectWhere`), 고객 403. 목록의 업무 수는 변환과 같은 술어(`movableTaskWhere`).
- 담당자는 원래 사람이 기본(지금 맡을 수 있을 때만 · 비우면 나). 저장한 템플릿은 종전대로 직무로만. 특정 멤버 업무(L2 명단)는 명단까지 가져온다 — 빼면 공개 범위가 넓어진다.
- 고른 담당자는 `assertAssignable` 로 만들기 전에 본다(템플릿 적용도 같이). 회귀 `node dev-backend/scripts/check-template-from-project.js`(37항목).
