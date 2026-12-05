# 업무 «함께 하는 사람» (공동 담당) — 설계

> 2026-12-05 방 997ed85e · [Opus] 조사 → Fable 설계(design) → 구현
> Irene 원문: «업무담당자가 2명 이상인 경우도 있는데 담당자가 추가될 방법은 없어? 추가 담당자가 있으면 그냥 모든 권한 같으면 이상해? 문제될까?»
> → 선택지 ①②③ 중 **① «대표 담당 1명 + 함께 하는 사람 여러 명»** (Irene «권고대로 진행해 줘»)
>   권고 원문: 함께 하는 사람은 같이 보고·댓글·자기 시간 기록, 내 업무 목록에 뜸 / 완료·진행률·기간은 대표 담당.

## 1. 지금 사실 (HEAD 06f34c4dd)

### 사람 축
| 축 | 저장 | 수 | 할 수 있는 것 |
|---|---|---|---|
| 담당자 | `tasks.assignee_id` | 1 | 본문·상태·시간/진행률(담당자만 — `routes/tasks.js:267-272 only_assignee_can_edit_hours`)·완료 |
| 의뢰자/작성자 | `request_by_user_id` / `created_by` | 1 | 제목·기간·상태 등(`services/actions/task_actions.js:127-160` FIELD 표) |
| 컨펌자 | `task_reviewers`(state pending/approved/revision) | N | 승인 흐름 |
| 참조자 | `task_watchers`(task_id,user_id,added_by) | N | 보기·댓글·첨부만. 멤버만(고객·외부·AI 제외). 2026-10-27 Fable PASS-WITH-CHANGES (`docs/FABLE_GATE_QUEUE.md:464`) — 모델 머리말 «컨펌은 아닌데 알아야 하거나 **일부 도와줘야 하는 사람**» |

- «이름 박힌 사람» 한 벌: `middleware/access_scope.js:428 isNamedOnTask`(담당·작성·의뢰·컨펌·참조) → `canAccessTask`.
- 시간: `task_user_hours`(task_id,user_id,role ENUM assignee/requester/reviewer, 유일 task+user+role) — 사람별 예측·실제.
- 담당자만 하는 곳(`assignee_id ===` 비교): `routes/tasks.js:163,257,267,1474,1590,1634` · `routes/task_workflow.js:63` · `services/taskActionItems.js:37` · `services/agent/tools/tasks.js:590,823` · `task_actions.js:53 isAssignee`. `assignee_id` 는 백엔드 61파일·308곳, 프론트 35파일.
- 내 업무 목록: `services/weekTaskSet.js myWeekWhere`(담당 주간 분기 + 미확인 받은 요청 + pending 컨펌 + external_review 의뢰자 + 관여 완료) — **QTaskPage weekSet memo 와 미러**(한쪽만 고치면 번호 갈림, 2026-07-28 사고). 집계(가용시간·남은 시간)는 담당자 부분집합 `myAssignedWeekWhere` 고정(`routes/tasks.js:154-163`).
- 참조자 화면: Q task «참조» 탭(`QTaskPage.tsx:1310` all-tasks watchers 로 거름) · 상세 드로어 `TaskWatcherSelect` · 만들기 폼.
- 참조자가 따라가는 곳: 방송 `services/taskBroadcast.js:26` · 반복 복사 `recurringTaskGenerator.js:196` · 인계 `memberHandover.js:161` · AI 도구 `services/agent/tools/task_watchers.js`(add_task_watchers, create_task.watcher_user_ids) · Cue `services/cue_tools.js`.
- 겹침 규칙(참조자): 이미 이름 박힌 사람 409/skip · 담당/컨펌자가 되면 참조 행 흡수(담당 변경 모든 경로).

## 2. 설계 (Fable)

판정: DESIGN-READY — 아래대로 구현한다. Irene 에게 더 물을 것 없음. (2026-12-05 Fable design 1회 · 완료 뒤 Fable 검증 1회 대상: 권한 술어 `access_scope`·내 업무 정본 집합을 건드린다)

### 2.0 한 줄 요약
«함께 하는 사람» 은 **참조자 표(`task_watchers`)에 역할 칸을 하나 더해** 담는다. 볼 권한·실시간·반복·인계는 참조자가 이미 가는 길을 그대로 타고,
참조자와 다른 점은 딱 넷 — ① 내 업무(오늘·이번 주) 목록에 뜬다 ② 자기 실제 시간을 적는다 ③ 담당자 칸에 «김오너 +1» 로 보인다 ④ 완료·수정요청 알림을 받는다.
**업무 필드 권한표(FIELD_RULES)는 한 글자도 바꾸지 않는다** — 완료·상태·진행률·기간·결과물은 대표 담당 그대로.

### 2.1 저장 — `task_watchers` 에 칸 2개 (새 표 아님)
- `role ENUM('watcher','collaborator') NOT NULL DEFAULT 'watcher'` · `actual_hours DECIMAL(6,2) NOT NULL DEFAULT 0`(함께 하는 사람 본인 실제 시간. 참조자 행은 늘 0).
- 유일 제약 `(task_id, user_id)` 그대로 = **한 사람은 한 업무에 참조 또는 함께 중 하나**. 인덱스 추가 없음(`user_id` 인덱스로 충분).
- 마이그레이션 `dev-backend/scripts/migrate-task-collaborators.js` — information_schema 로 칸이 있으면 건너뜀(2회 실행 멱등 증명) · 직접 ALTER · 백필 없음(옛 행 전부 watcher) · 배포 슬롯 등록. 모델 `TaskWatcher.js`·`.claude/rules/db-schema.md`·`docs/DATABASE_ERD.md` 같이 고침.
- **새 표를 안 만드는 이유**: 이름 박힌 사람 3함수(`namedTaskUserIds`·`isNamedOnTask`·`taskParticipantOr`)·`taskRoom` 청중·방송 include·반복 복사·인계·흡수·시리즈 범위·삭제 CASCADE 가 전부 이 표를 읽는다. 새 표면 10곳을 다시 베껴야 하고 하나 빠지면 «보이는데 실시간이 안 옴». 역할 칸이면 **깜빡한 곳은 «참조자 취급»(권한이 더 좁은 쪽)** 으로 떨어진다.
- **`task_user_hours` 는 쓰지 않는다**: 실측 — `utils/taskUserHours.js` 를 부르는 코드가 0곳, 라우트·화면에서 읽는 곳 0곳(죽은 표). 되살리거나 ENUM 을 늘리지 않는다. 사실 1절의 «시간: task_user_hours» 는 표만 있고 흐름은 없다.
- 표 이름과 뜻이 어긋나므로 모델 머리말에 «참조자 + 함께 하는 사람(role)» 을 적고, **역할을 가르는 헬퍼를 한 곳**에 둔다: `task_actions.js` 에 `activeWatcherIds(task, { role })`(기본 = 전부) · 프론트 `utils/taskPeople.ts` `collaboratorsOf(t)`/`watchersOnly(t)`/`isCollaborator(t, myId)`(role 없으면 watcher 로 읽음 — 옛 방송 payload 대비). `role === 'collaborator'` 를 화면마다 손으로 쓰지 않는다.

**자격·겹침 (판정은 `checkWatcherCandidate(task, userId, { role, extraNamed })` 한 벌에 role 인자를 더함 — 새 함수 만들지 않음)**
| 넣으려는 사람이 지금 | 함께 하는 사람으로 넣기 | (참고) 참조자로 넣기 |
|---|---|---|
| 대표 담당 | 409 `already_named` | 409 그대로 |
| 컨펌자(상태 무관) | 409 `already_named` — 같이 한 사람이 자기 일을 컨펌하지 않는다 | 409 그대로 |
| 참조자 | **같은 행의 role 을 collaborator 로 올림**(200, 이력 `collaborator_add`) | 409 `already_watcher` |
| 함께 하는 사람 | 409 `already_collaborator` | 409 `already_named` |
| 작성자·의뢰자(담당·컨펌자 아님) | **허용** — «내가 만들어 A 에게 맡기고 나도 같이 한다» 가 실제 쓰임 | 409 그대로 |
| 고객·외부 파트너·AI(Cue)·다른 워크스페이스·내보낸 멤버 | 400 `collaborator_must_be_member` | 400 그대로 |
- 한 업무 최대 10명(넘으면 400 `too_many_collaborators`).
- 함께 → 참조로 «내리기» 전용 API 없음(빼고 다시 넣는다). 화면에도 내리기 버튼 없음.
- 흡수: 함께 하는 사람이 **대표 담당 또는 컨펌자가 되면 행을 지운다** — 지금의 `absorbWatchers` 가 role 을 안 가리므로 담당 변경 모든 경로(PUT·assign·인계·AI assign_task)가 이미 맞다. **옛 담당자를 자동으로 함께 하는 사람으로 남기지 않는다**(조용히 역할을 만들지 않음). 흡수로 지워지는 행에 시간이 있으면 이력 note 에 남긴다(아래 2.2).

### 2.2 권한
**함께 하는 사람이 할 수 있는 것** = 참조자와 같음(보기 · 댓글 · 댓글 첨부 · 실시간) **+ 자기 실제 시간 + 스스로 빠지기**.
**못 하는 것(대표 담당·작성자·관리자 몫 그대로)**: 상태 변경·완료·컨펌 요청/취소 · 진행률 · 업무의 예측/실제 시간(`only_assignee_can_edit_hours` 그대로) · 시작일·마감·주간 계획 · 제목·설명·결과물(body) · 실행 항목 수행(`taskActionItems.canPerform` 담당자만 그대로) · 태그·산출물·프로젝트 이동 · 컨펌자/참조자/함께 하는 사람 관리.
- 그래서 `FIELD_RULES`·`fieldContext`·`routes/tasks.js PATCH /:id/time`·`task_workflow` 전이 가드는 **변경 0**. (`assignee_id ===` 308곳을 건드리지 않는 것이 이 설계의 핵심 — «담당자가 여러 명» 이 아니라 «담당 1 + 도우미 N».)
- 결과물을 같이 써야 하면 댓글·첨부로 넘기고 대표 담당이 반영한다(body 책임선 2026-09-07 유지). 공동 편집은 2차.

**API (전부 `routes/task_workflow.js`, 본체는 `task_actions.js` — 참조자 코드에 role 인자를 더해 재사용. 감사·이력은 행동 계층)**
| 라우트 | 누가 | 비고 |
|---|---|---|
| `POST /api/tasks/:id/collaborators` `{user_id, series_scope?}` | `canManageReviewers`(대표 담당·작성/의뢰자·볼 수 있는 owner/admin) | 본체 `addWatcher(task, actor, { userId, role:'collaborator' })`. 시리즈 범위는 참조자와 같음 |
| `DELETE /api/tasks/:id/collaborators/:userId` | 위와 같음 **또는 본인**(스스로 빠지기) | 본체 `removeWatcher` + «그 행 role 이 collaborator 인가» 확인(아니면 404 `collaborator_not_found`). 참조자 DELETE 도 반대로 collaborator 행이면 404 — 주소가 역할을 넘지 않게 |
| `PUT /api/tasks/:id/collaborators/me/hours` `{actual_hours}` | **그 업무의 함께 하는 사람 본인만** (대표 담당·owner 도 남의 칸은 못 고침 → 403 `not_collaborator`) | 0~999.99, 숫자 아님 400. 상태가 completed/canceled 여도 허용(사후 기록). `task:updated` 신호 방송 |
| `GET /api/tasks/:id/workflow` | 기존 | `watchers` = role watcher 만 · 새 칸 `collaborators`[{id,user_id,user,actual_hours,created_at}] · 고객이면 둘 다 `[]` |
- 고객(Client)은 세 쓰기 라우트 모두 403/404(참조자와 같은 문 `loadTaskOrFail`+멤버 판정). 볼 수 없는 업무는 404.
- 이력 `TaskStatusHistory` event `collaborator_add`/`collaborator_remove`(note: `self`·`handover`·`absorbed`, **지워지는 행의 actual_hours>0 이면 note 에 `hours=3.5`** — 시간 기록이 말없이 사라지지 않게). event_type 이 ENUM 이면 같은 마이그레이션에서 늘리고, 이력 라벨 ko/en 을 넣는다(없으면 영어 코드가 화면에 뜬다 — status-values 규칙). 감사 `task.collaborator_add|remove|hours`.
- 알려진 것(참조자 때 비차단 ①과 같음, 이번에 넓히지 않음): owner/admin 을 남의 «나만 보기» 업무에 함께 하는 사람으로 넣으면 «관리자 ∧ 볼 수 있음» 으로 편집이 열린다. 넣는 사람이 그 업무 관리 권한자이므로 v1 은 둔다.

### 2.3 «내 업무» 목록 · 집계 · 알림
**목록(오늘·이번 주)에 든다 — 대표 담당과 같은 날짜·상태 규칙으로.**
- 서버 `services/weekTaskSet.js`: `myAssignedWeekWhere` 안의 `[Op.or]` 배열(완료 주간·미착수 날짜 규칙·착수한 것·waiting)을 `weekStageOr(monday, sunday, opts)` 로 **뽑아내 둘이 같이 쓴다**(규칙 사본 금지). 새 `myCollabWeekWhere(uid, …)` = `{ id IN (SELECT task_id FROM task_watchers WHERE user_id=${id} AND role='collaborator'), [Op.or]: weekStageOr(…) }`(+createdBefore). `myWeekWhere` 의 `Op.or` 에 한 갈래로 더한다.
  - `myAssignedWeekWhere` 의 **결과는 그대로**(assignee 만) → 주간보고·today_review·가용시간·그래프 불변. 미확인 요청 갈래(`unackedRequestWhere`)에는 넣지 않는다(요청은 대표 담당에게 온 것).
- 프론트 미러 `QTaskPage.inWeekCanonical`: `const mineOrCollab = t.assignee_id===myId || isCollaborator(t,myId)` → 「담당자=나」 분기와 `involved` 에 같이 넣는다. `utils/todayTaskSet.inTodaySet` 도 담당자와 같은 선으로(TodayTaskLike 에 `watchers?` 추가 — 날짜 규칙을 새로 쓰지 않는다). 팝아웃은 서버 `/my-week` 를 쓰므로 `watchers` include attributes 에 `role` 만 더하면 된다(`['id','user_id','role']` — **목록·방송 payload 에 actual_hours 는 싣지 않는다**).
- **집계는 넣지 않는다(v1)**: `/my-week` 의 `mine`(assignee ∧ assignedIds)·QTaskPage 1616행 그래프 집합·가용시간·남은 시간 = 대표 담당 것만. 함께 하는 사람의 시간은 그 사람의 주간 숫자에 안 더해진다 → 2차(가용시간 정의 변경 = calc).
- 목록 행 표시: 내 업무에 «함께» 로 들어온 행은 제목 옆 작은 칩 **«함께»**(en «Collab») — 왜 내 목록에 있는데 완료 버튼이 없는지 알려 준다. 그 행에서는 빠른 완료·상태 드롭다운·진행률 입력·«시작/멈춤» 버튼을 **숨긴다**(프론트 역할 관점은 참조자와 같은 observer — `statusOptionsFor`·quick action 이 이미 그 분기를 탄다. 눌리게 두고 403 받지 않는다).
- 우선순위 번호(`tasks.priority_order`)는 업무당 한 칸이라 함께 하는 사람이 번호를 주면 대표 담당 번호와 겹친다 — pending 컨펌자 행에 이미 있는 한계와 같다. **v1: 함께 행은 우선순위 토글을 화면에서 숨기고**, `services/taskPriority.togglePriority` 가 대상이 «내가 담당·컨펌자가 아닌 함께 행» 이면 400 `not_owner_of_priority`. 재인덱스는 그대로(남의 번호를 새로 만들지 않고 갭만 정리).
- «참조» 탭(`QTaskPage` 1310행)·방송 도착 분기(868행)는 `watchersOnly` 로 — 함께 하는 사람이 참조 탭에 섞이지 않게. 탭을 새로 만들지 않는다(내 업무에 뜨므로).
- 담당자 필터·검색 «담당자=OO»·프로젝트 진행률·보고서의 «담당» = **대표 담당만**(v1).

**알림 (받는 사람 Set 으로 합치고 행위자 제외 — 한 사건 한 통)**
| 사건 | 함께 하는 사람 | 비고 |
|---|---|---|
| 함께 하는 사람으로 추가됨 | ○ (본인) | `notifyTask action:'task_collaborator_added'` — `services/notifyTitle` 에 ko «함께 하는 사람으로 추가» / en «Added as collaborator» |
| 댓글 | ○ | 지금 `activeWatcherIds` 가 전 행을 읽으므로 변경 없음 |
| 완료 | ○ | `notifyWatchersCompleted` 그대로(전 행) |
| 수정요청(revision_requested) | ○ (새로) | 같이 한 일이 되돌아옴. 대표 담당 알림과 같은 문구, 받는 사람만 더함 |
| 컨펌 요청·승인·보류·기간 변경·담당 변경·빠짐/제거 | × | 소음 방지. 참조자는 지금처럼 댓글·완료만 |
- 확인필요 버킷·메뉴 배지: **추가 없음**(행동 의무가 없다 — 배지 계약 «확인필요 = 메뉴 배지 합» 불변).

### 2.4 행을 따라가는 것
| 곳 | 결정 |
|---|---|
| 실시간 청중 `taskRoom`/`namedTaskUserIds` | 자동(같은 표). `taskBroadcast.PERSON_INCLUDE` watchers attributes 에 `role` 추가. 고객 직렬화(`taskClientView`)는 지금처럼 칸째 지움 |
| 반복 회차 `recurringTaskGenerator` | 부모 행을 **role 째 복사**, `actual_hours` 는 0. 걸러내기(내보낸 멤버·이미 이름 박힘)는 지금 코드 — 단 collaborator 는 작성/의뢰자와 겹쳐도 복사(2.1 표와 같은 선: named 에서 created_by·request_by 는 role watcher 일 때만 뺀다) |
| 시리즈 범위(추가·제거) | 참조자와 같음(`applyToSeries`) |
| 업무 복사 `POST /:id/copy` | **따라가지 않는다**(복사 = 내용만, 참조자와 같음) |
| 템플릿 | 따라가지 않음(v1) |
| 멤버 인계 `handoverNamedRoles` | 행을 후임으로(role 유지) · 후임이 이미 이름 박힌 사람이면 from 행만 삭제 — 지금 코드 그대로. **넘길 때 `actual_hours` 는 0 으로**(전임자의 기록, 이력 note 에 `hours=`) · `roles.push(fromWatch.role)` 로 갈라 `memberHandover` 결과에 `collaborating` 수를 더함(인계 화면 줄 추가는 2차 — 총 업무 수에는 들어간다) |
| 대표 담당 변경 | 새 담당이 함께 하는 사람이었으면 행 흡수(시간은 이력 note). 옛 담당은 아무 역할도 자동으로 안 받음. 담당 비우기(null)여도 함께 행은 남는다 |
| 인계 없이 내보낸 멤버 | 행이 남는다(참조자 비차단 ②와 같은 기존 구멍) — 멤버가 아니므로 `/my-week`·접근은 `assertBusinessAccess`/scope 에서 막힌다. 넓히지 않음 |
| 업무 삭제·휴지통 | CASCADE·기존 그대로 |
| `routes/projects.js` all-tasks 등 watchers 를 싣는 include | attributes 에 `role` 추가(전수: `grep -rn "as: 'watchers'" dev-backend`) |

### 2.5 AI·에이전트 (보호 영역 — v1 은 쓰기 0)
- **넣지 않는다**: 외부 AI 앱·Cue 의 함께 하는 사람 추가/제거 도구, `create_task.collaborator_user_ids`, registry scope 변경. 사람 화면에서 써 본 뒤 2차(별도 Fable 설계).
- **꼭 고칠 것 1개(읽기 정합)**: `services/agent/tools/task_watchers.js watchersOf` 가 role watcher 만 돌려주게(함께 하는 사람을 «참조자» 라고 말하지 않게). `get_task` 에 collaborators 를 싣는 것·`search_tasks` «내 업무» 에 함께 행 포함은 2차.
- AI `add_task_watchers` 가 함께 하는 사람을 지목하면 공용 판정이 409 `already_named` → 기존 skipped 처리로 떨어지는지 확인만.

### 2.6 화면
- 이름: ko **«함께 하는 사람»** / en **«Collaborators»** · 칩 «함께»/«Collab» · 대표 담당 라벨은 «담당자» 그대로(«대표 담당» 으로 바꾸지 않는다 — 함께 하는 사람이 1명 이상인 업무의 상세에서만 담당자 이름 옆 보조 글 «대표»/«Lead»).
- **상세 드로어 사람 영역**: 담당자 → 함께 하는 사람 → 컨펌자 → 참조자 순. 컴포넌트는 `TaskWatcherSelect` 에 `role` prop 을 더해 재사용(베끼지 않는다 — 후보 목록·본인 빠지기·반복 범위 창이 같다). 후보에서 대표 담당·컨펌자는 비활성 + 이유, 참조자는 고르면 «참조에서 옮겨집니다» 한 줄. 관리 권한 없으면 읽기 전용 + 본인 칩에만 «빠지기».
- **시간**: 사람 영역의 각 칩 옆에 그 사람 실제 시간(0 이면 숨김, 읽기 전용). 본인이 함께 하는 사람이면 그 줄에 «내가 쓴 시간» 입력(자동저장 규칙 `ui-forms.md` · 실패 시 문구). 업무의 예측/실제 시간 칸은 지금처럼 회색(담당자 전용) — 합산해 보여 주지 않는다. 함께 하는 사람에게는 본문·상태 영역에 기존 «읽기 전용» 표시가 그대로 나온다.
- **만들기 폼**(업무 추가·요청하기): 참조자 칸 옆에 같은 모양의 «함께 하는 사람» 칸. payload `collaborator_user_ids`(최대 10) → `createTask` 가 참조자와 같은 자리에서 판정·생성(담당자·컨펌자와 겹치면 그 사람만 건너뛰고 응답 `collaborators_skipped`). 옛 번들은 칸을 안 보내므로 영향 없음.
- **목록 행 담당자 칸**(Q task 목록·프로젝트 업무 목록·팝아웃): «김오너 +1» — +N 에 마우스/길게 누르면 이름. 칸 폭이 모자라면 +N 이 먼저 빠진다(이름 우선). 폰 카드형도 같은 글자. 칸반 카드는 v1 그대로(대표 담당만).
- i18n: `qtask` ko/en 동시(라벨·칩·빈 상태 «함께 하는 사람 없음»·오류 409/400 문구·이력 2종·알림 제목). 가드 i18n·parity.
- 실시간: 추가/제거/시간 저장 → `task:updated`(신호) → 드로어·목록 재조회(realtime 규칙 16). 방금 추가된 사람의 «이번 주» 목록에 새로고침 없이 뜨는지(868행 분기 — 지금은 «참조» 로만 끼워 넣으므로 함께 행도 allTasks 에 넣게).

### 2.7 구현자가 증명할 최소 검증
자체 검증 스크립트 `dev-backend/scripts/check-task-collaborators.js`(실 HTTP 3003 · 시험 ws 6 · owner/member1/member2/client · `[확인용]` 데이터) — 숫자로 보고:
1. **권한**: 추가(담당·작성자·owner 200 / 무관 멤버 403 / 고객 403) · 본인 빠지기 200 · 남이 빼기(권한 없는 멤버) 403 · 함께 하는 사람이 PUT 상태·완료·`/time`(진행률·시간)·기간·body·제목 → **각각 403**, 댓글·첨부 → 200 · 내 시간 PUT 200 → workflow 재조회 값 일치 · 대표 담당/owner 가 남의 시간 칸 → 403 · 음수·문자 400.
2. **겹침**: 담당자 409 · 컨펌자 409 · 참조자 → 승격(행 1개, role 바뀜) · 중복 409 · 작성자 허용 · 고객/AI/타 워크스페이스 멤버 400 · 11번째 400 · 함께 하는 사람을 참조로 409 · 참조 DELETE 주소로 함께 행 404.
3. **보기**: L1(나만 보기)·숨은 프로젝트 업무에 함께로 넣으면 그 사람 GET 200, 빼면 404(양쪽) · 목록 `taskListWhere` 에도 같이 나타났다 사라짐.
4. **내 업무**: 함께 하는 사람의 `/my-week` 에 포함(진행중·이번 주 마감 미착수·이번 주 완료) / 날짜 없는 미착수·보류는 제외(대표 담당과 같은 선) · `summary`(예측·남은 시간)·today_review 숫자 **불변**(넣기 전후 같은 값) · 대표 담당의 목록·숫자 불변 · 우선순위 토글 400.
5. **따라가기**: 담당을 함께 하는 사람으로 바꾸면 행 0 + 이력 note 에 시간 · 컨펌자로 넣으면 행 0 · 반복 회차 생성 시 role 유지·시간 0 · 복사본 0행 · 인계 후 후임 행(시간 0) · 업무 삭제 후 행 0.
6. **격리**: ws 7 토큰으로 ws 6 업무에 세 쓰기 라우트 → 404/403 · ws 6 업무에 ws 7 전용 멤버 넣기 400 · `node scripts/e2e/run.js --suite tenant` 0.
7. **알림·실시간**: 추가·댓글·완료·수정요청 각 1통(행위자 0통, 중복 0) · 컨펌 요청·기간 변경 0통 · 소켓: 함께 하는 사람 개인 방에 L1 업무 `task:updated` 도착, 뺀 뒤 미도착.
8. **고객 응답**: 고객 토큰의 workflow·my-week·방송 payload 에 collaborators/role/actual_hours 없음(원문 문자열 검색).
9. **양성 대조군 2개**: ① `myWeekWhere` 의 함께 갈래를 빼면 4번이 FAIL 로 뒤집힘 ② `isNamedOnTask` 가 role collaborator 를 빼게 하면 3번이 FAIL — 되돌려 전부 통과.
10. **화면 3폭(폰·태블릿·데스크탑)**: 드로어 칸 보임(`elementFromPoint`+스크린샷) · 추가→칩→«김오너 +1» · 함께 하는 사람 계정으로 이번 주 목록에 «함께» 칩 + 완료/상태/시작 버튼 없음 + 내 시간 저장 · 참조 탭에 안 섞임 · 영어 화면 라벨. 미러 확인: 같은 계정 메인 목록과 팝아웃의 행 집합·번호 일치.
11. 가드: 마이그레이션 2회 멱등 · `npm run build` EXIT 0·error TS 0 · `guard-invariants`(i18n·parity·duproute·god-file — `task_actions.js`·`QTaskPage.tsx` 가 래칫에 걸리면 그 자리에서 나눈다) · `health-check` · 기존 `check-…watchers` 계열·`--suite` 참조자 회귀 전부 그대로 통과(참조자 45/45 가 깨지면 role 기본값·필터를 잘못 건 것).

### 2.8 v1 에서 하지 않는 것(2차 후보)
함께 하는 사람 시간을 가용시간·주간보고·업무 실제 시간 합계에 넣기(계산 정의 변경) · 결과물 공동 편집·실행 항목 수행 · 고객/외부 파트너를 함께 하는 사람으로 · AI·Cue 쓰기 도구와 `get_task`/`search_tasks` 반영 · 담당자 필터·칸반·보고서에 함께 하는 사람 · 사람별 우선순위 번호 · 인계 화면의 «함께» 줄 · 템플릿 저장 · 포커스 타이머로 자기 시간 자동 누적 · «함께 → 참조» 내리기 버튼.

### 2.9 문서·규칙 갱신(같은 커밋)
`.claude/rules/qtask.md` 에 한 단락(역할 칸·권한 0 변경·내 업무 갈래·미러 두 곳) · `db-schema.md` · `docs/WORK_FLOW_DESIGN.md §5`(내 업무 정의에 갈래 추가) · `docs/PERMISSION_MATRIX` §5.7(함께 하는 사람 행) · `docs/FABLE_GATE_QUEUE.md` 맨 위에 이 판정 한 줄.
