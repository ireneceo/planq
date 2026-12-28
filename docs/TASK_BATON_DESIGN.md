# 이어지는 업무(바통) 설계

> 2026-12-19 · Fable 설계 · 요청: Irene «업무를 순서대로 다른 담당자들이 해야 하는데 … UI/UX 완전 쉬워야 해. 연결될 때 사람들이 바로 바로 알아야 해. 누가 끝냈다고.»
> 사실 조사: Opus(방 cfbfe573) + 이 설계에서 코드로 다시 확인한 것(§11).
> 이 문서는 설계다 — 코드는 아직 한 줄도 바뀌지 않았다.

---

## 1. 한 줄 요약 · Irene 에게 보이는 결과

**업무와 업무를 «앞 → 다음» 으로 잇는다. 앞 업무가 끝나는 순간 다음 담당자에게 «○○님이 끝냈습니다. 이제 시작할 수 있습니다» 가 바로 가고, 화면 어디서나 그 업무에 초록 «시작 가능» 이 붙는다.**

Irene 이 보게 되는 것:

1. 업무 상세 맨 위에 한 줄 — `개발(아이린) ✔ → 디렉팅(윤도연) ● → 고도화(홍진호) → 테스트(안혜숙)`. 누르면 그 업무로 간다. 줄 양 끝의 `＋` 로 앞·다음 업무를 건다(두 번 누르면 끝).
2. 목록 제목 옆 작은 표시 세 가지 — 회색 «앞 업무 대기 중» · 초록 «시작 가능» · 빨강 «순서 어긋남».
3. 앞 사람이 완료(확인자가 있으면 확인자 승인)하는 즉시 다음 담당자 한 사람에게 알림 한 통. 알림을 누르면 자기 업무가 열리고 맨 위에 «아이린님이 ‹개발›을 끝냈습니다 · 결과 보기» 가 뜬다.
4. 앞이 안 끝났는데 다음 업무 시작일이 오면 빨강 «순서 어긋남» + 다음 날 아침 앞 업무 담당자·프로젝트 책임자에게 묶음 알림(같은 건 최대 3일).
5. 연결하지 않은 업무는 지금과 **완전히 똑같다**(상태·알림·목록 어느 것도 안 바뀐다).

---

## 2. 요청서와 달라지는 점 · 정한 결정

### 2-1. ★ 가장 큰 것 — «대기 / 시작 전» 을 상태 값으로 쓰지 않고 **표시로 계산**한다

**무엇이 부딪혔나.** 요청서는 «앞이 끝나면 다음 업무가 ‹대기›일 때만 ‹시작 전›으로 바꾼다» 고 했다. 그런데 PlanQ 의 지금 상태는 방향이 반대다.

| 지금 PlanQ | 뜻 | 요청서가 쓰려던 뜻 |
|---|---|---|
| `not_started` 미진행 | 아직 아무것도 안 함 | «시작 전» = 앞이 끝나 **열림** |
| `waiting` 진행대기 | 담당자가 요청을 **확인했고** 아직 시작 전 (요청 확인 버튼이 미진행 → 진행대기로 옮긴다) | «대기» = 앞 업무에 **막힘** |

`waiting` 을 «막힘» 으로 쓰면 — 요청 확인을 누른 업무가 «앞 업무에 막힘» 으로 보이고, 반대로 막힌 업무가 «확인 필요 ①»·이번 주 목록·통계·주간 보고의 «막힘» 집계에 섞여 들어간다. 그리고 요청서 스스로 «새 상태 값은 만들지 않는다» 고 했다.

**정한 것 (결정 A — 권고).** 바통은 업무 상태(`tasks.status`)를 **건드리지 않는다.** «막힘/열림/어긋남» 은 연결과 앞 업무의 상태에서 **그때그때 계산하는 표시(칩)** 다.

| 요청서 말 | 이 설계에서 |
|---|---|
| 다음 업무가 «대기» | 상태는 그대로(미진행·진행대기) + 회색 칩 «앞 업무 대기 중» |
| 앞이 끝나면 «시작 전» 으로 바꿈 | 상태는 그대로 + 칩이 초록 «시작 가능» 으로 바뀌고 알림이 감 |
| «진행 중» 은 담당자가 직접 | 그대로 — 담당자가 시작하면 칩이 사라진다 |
| 되돌리면 «시작 전 → 대기» | 칩이 저절로 회색으로 돌아간다(계산이라 따로 되돌릴 것이 없다) |
| 묶음: 첫 업무만 «시작 전», 나머지 «대기» | 전부 미진행으로 만들고, 첫 업무만 칩 없음·나머지는 회색 칩 |

**이렇게 하면 좋은 점.** 기존 화면·숫자·알림이 하나도 안 바뀐다(«연결 없는 업무는 지금과 똑같이» 가 구조로 보장된다). 되돌리기·취소·연결 풀기 때 상태를 다시 맞추는 코드가 없어 어긋날 일이 없다. 운영 DB 의 기존 업무를 한 줄도 고치지 않는다.

**Irene 에게 달라 보이는 점 하나.** 막힌 업무의 «상태» 칸에는 «대기» 가 아니라 평소대로 «미진행» 이 보이고, 그 옆에 회색 «앞 업무 대기 중» 이 붙는다.

### 2-2. 나머지 결정 (이유 포함)

| # | 결정 | 이유 |
|---|---|---|
| B | **«앞 업무가 끝남» = 상태가 `done_feedback`(승인완료) 또는 `completed`(완료)에 처음 들어온 때.** 확인자가 없으면 담당자 완료, 확인자가 있으면 확인자 승인이 채워져 «승인완료» 가 된 때 넘긴다. 뒤이어 담당자가 «최종 완료» 를 눌러도 다시 알리지 않는다. | 요청서 «확인자가 확인을 마친 때 넘김» 그대로. 승인완료는 결과가 확정된 단계이고 «최종 완료» 는 담당자의 마무리 버튼이다(D3). 확인자 있는 업무는 승인 없이 완료로 못 가므로(`completionBlockedByReview`) 빠지는 길이 없다. |
| C | **취소된 앞 업무는 «없는 것» 으로 친다**(선은 흐리게 남김). 남은 앞 업무가 모두 끝났으면 다음은 «시작 가능». 앞이 전부 취소면 칩 없음. | 요청서 «취소 → 알리고 연결은 흐리게». 취소된 업무를 영원히 기다리게 두면 다음 업무가 죽는다. 다음 담당자에게는 취소 알림이 간다. |
| D | **보류(`on_hold`)인 앞 업무는 계속 막는다.** | 보류는 «멈춤» 이지 끝이 아니다. |
| E | **뒤 업무를 먼저 시작하는 것은 막지 않는다** — 빨강 «순서 어긋남» 만. | 요청서 «막지 않고 경고». |
| F | **«순서 어긋남» = 앞이 안 끝났는데 ① 다음 업무 시작일(없으면 마감일)이 오늘이거나 지났다 또는 ② 다음 업무가 이미 진행 중 이후다.** | ①은 요청서. ②는 «앞이 안 끝났는데 뒤가 돌아가는 중» 이라 같은 경고가 맞다(회색 «대기 중» 으로 두면 거짓 표시). |
| G | **새 표 두 개를 만든다. 기존 `task_links`(관련 업무)는 손대지 않는다.** | `task_links` 는 «방향 없음·작은 번호가 a» 로 저장하고, 읽는 곳(상세 관련 업무·프로젝트 업무연계도·AI `get_task`·템플릿) 전부가 방향 없음을 전제한다. 거기에 방향 있는 종류를 섞으면 읽는 곳을 다 고쳐야 하고 하나라도 빠지면 «관련 업무» 에 바통이 섞여 보인다. |
| H | **기존 «관련 업무» 연결을 바통으로 자동 변환하지 않는다.** | 방향이 저장돼 있지 않다(템플릿·AI 가 방향을 버리고 저장했다). 추측으로 바꾸면 엉뚱한 사람에게 알림이 간다. |
| I | **알림 종류는 기존 «업무» 알림 안에 둔다**(새 끄기 스위치 없음). | 새 종류는 DB 값 추가 + 설정 화면 칸이 는다. 바통은 업무 알림의 한 가지다. 근무시간 맞춤 보류도 기존 그대로 따른다. |
| J | **끝낸 사람 = 다음 담당자(같은 사람)면 알림을 보내지 않는다.** 화면 칩만 바뀐다. | 자기가 끝낸 것을 자기에게 알릴 이유가 없다(기존 알림 규칙 `excludeUserId` 와 같다). |
| K | **연결은 한쪽을 고칠 수 있고 양쪽을 볼 수 있는 사람이 건다**(담당자·작성자·대표·관리자 = 상태를 바꿀 수 있는 사람과 같은 집합). 고객·게스트에게는 흐름 줄을 내보내지 않는다. | 새 권한 기계를 만들지 않는다(`canChangeStatus`·`canAccessTask`). 고객 화면 확장은 요청에 없다. |
| L | **볼 수 없는 앞·다음 업무는 «볼 수 없는 업무» 로만 보인다**(제목·담당자 숨김, ✔/● 표시는 보임, 못 누름). 알림 문구에서도 제목을 뺀다. | 기존 관련 업무 규칙과 같다. 끝났는지는 알아야 자기 업무를 시작할 수 있다. |
| M | **반복 업무의 다음 회차·업무 복사는 연결을 물려받지 않는다. 인계(담당자 바꿈)·프로젝트 옮기기는 연결을 그대로 둔다.** | 회차·사본은 새 업무다(연결까지 복제되면 엉뚱한 사슬이 생긴다). 인계는 업무가 같으니 새 담당자가 이후 알림을 받는다. |
| N | **아침 «순서 어긋남» 묶음은 «매일 아침 요약» 과 같은 시각에 돌고, 그 사람에게 아침 요약이 나가는 날이면 그 안에 한 줄로 합친다.** 아침 요약을 끈 사람·요약이 0건인 사람에게는 어긋남 알림만 한 통. | 아침에 두 통이 오지 않게(요청서 «겹치면 하나로»). 요약을 꺼도 경고는 받아야 한다. |
| O | **«일정 선» 은 프로젝트 업무 목록의 막대 일정(간트)에 그린다.** 달력(월·주 격자)에는 선을 못 그리므로 어긋난 업무 칸에 빨간 점만. | 달력은 칸이라 업무 사이 선이 지나갈 자리가 없다. 막대 일정은 한 줄에 한 업무라 선이 읽힌다. |
| P | **1차에서 연결은 업무 상세에서만 건다.** 목록 여러 개 선택·막대 끌어 잇기는 넣지 않는다. | 목록에 여러 개 선택 기능이 지금 없다(새 기능이 된다). 여러 단계를 한 번에 만드는 길은 2차 «묶음 만들기» 가 맡는다. |

### 2-3. Irene 이 고를 것 (권고대로면 답 없이 진행 가능)

**선택 1 — 막힌 업무를 어떻게 보일까요?**
- **가 (권고)**: 상태는 그대로 두고 칩으로 보인다(§2-1). 기존 화면·숫자 안 바뀜.
- 나: 요청서 글자대로 상태를 실제로 «진행대기» 로 바꾼다. → «요청 확인» 과 뜻이 섞여 확인 필요·이번 주 목록·통계·주간 보고 읽는 곳을 모두 고쳐야 하고, «기존 동작 안 바꿈» 을 지킬 수 없다. 이 설계의 §4 를 다시 짜야 한다.

**선택 2 — 확인자가 있는 앞 업무는 언제 넘길까요?**
- **가 (권고)**: 확인자가 승인한 때(승인완료). 요청서 그대로이고 다음 사람이 가장 빨리 안다.
- 나: 담당자가 «최종 완료» 를 누른 때. → 담당자가 마무리 버튼을 안 누르면 다음 사람이 계속 기다린다.

**선택 3 — 이미 있는 템플릿의 «순서»(먼저 할 업무 표시)도 바통으로 넘길까요?**
- **가 (권고)**: 템플릿마다 «순서대로 넘기기» 스위치(기존 템플릿은 꺼짐, 새 묶음은 켜짐). 켠 것만 바통이 된다.
- 나: 기존 템플릿 전부 자동으로 바통. → 지금 쓰는 템플릿이 어느 날부터 «앞 업무 대기 중» 칩과 알림을 내기 시작한다(기존 동작이 바뀐다).

---

## 3. 자료 구조

마이그레이션: `dev-backend/scripts/migrate-task-baton.js` (1차) — `CREATE TABLE IF NOT EXISTS` 두 개뿐. 여러 번 돌려도 같다. **기존 표·기존 행은 한 줄도 안 고친다.**

### 3-1. `task_baton_links` — «앞 → 다음» 연결 (정본)

| 칸 | 형 | 뜻 |
|---|---|---|
| `id` | INT PK | |
| `business_id` | INT, FK businesses, CASCADE | 워크스페이스(모든 조회에 건다) |
| `prev_task_id` | INT, FK tasks, CASCADE | 앞 업무 |
| `next_task_id` | INT, FK tasks, CASCADE | 다음 업무 |
| `created_by` | INT, FK users | 건 사람 |
| `warn_count` | TINYINT 기본 0 | 이 연결로 아침 경고를 보낸 날 수(최대 3) |
| `last_warned_on` | DATE NULL | 마지막 경고 날짜(하루 한 번 보장) |
| `created_at` | DATETIME | |

- UNIQUE(`prev_task_id`,`next_task_id`) · INDEX(`next_task_id`) · INDEX(`business_id`,`prev_task_id`).
- 한 줄이 양쪽에서 다 보인다(앞에서 보면 «다음», 다음에서 보면 «앞»). 업무를 지우면 줄도 같이 사라진다.
- 모델 `models/TaskBatonLink.js`.

### 3-2. `task_baton_state` — «열렸다고 알린 적 있음» 장부 (알림 중복 방지 전용)

| 칸 | 형 | 뜻 |
|---|---|---|
| `task_id` | INT PK, FK tasks, CASCADE | 다음 업무 |
| `business_id` | INT | |
| `opened_at` | DATETIME | 앞이 모두 끝나 열린 시각 |
| `opened_by_task_id` | INT NULL | 마지막으로 끝나 문을 연 앞 업무(알림·배너 문구용) |

- ★ **화면 칩 판정에는 이 표를 읽지 않는다**(칩은 언제나 앞 업무의 실제 상태로 계산). 이 표는 «알림을 이미 보냈나» 만 답한다.
- 줄이 있다 = 열림 알림을 보냈다. 앞 업무를 되돌려 다시 막히면 줄을 지운다(그때 «다시 대기» 알림 1통).
- 모델 `models/TaskBatonState.js`.

### 3-3. 2차에 더하는 것

- `task_templates.is_sequence` TINYINT 기본 0 («순서대로 넘기기») — `scripts/migrate-task-baton-2.js`, 칸이 없을 때만 추가.
- `task_template_items` 는 그대로 쓴다(`role_hint`·`start_offset_days`·`duration_days`·`depends_on_indexes` 가 이미 있다).

### 3-4. 되돌리기(롤백)

코드를 이전 판으로 돌리고 `DROP TABLE task_baton_state, task_baton_links`. 기존 표를 건드리지 않았으므로 다른 자료 복구가 없다. 2차는 `is_sequence` 칸만 남겨도 무해(읽는 코드가 없으면 0).

---

## 4. 판정 한 곳 — `dev-backend/services/taskBaton/`

길마다 따로 구현하지 않는다. 화면 라우트·AI 도구·템플릿·크론이 전부 이 폴더만 부른다.

| 파일 | 맡는 일 |
|---|---|
| `state.js` | **칩 계산**(순수 함수) + 목록용 일괄 조회 |
| `links.js` | 걸기·풀기·검증(같은 워크스페이스·순환·개수) |
| `events.js` | 상태가 바뀐 뒤 «넘김·되돌림·취소» 판정과 알림 |
| `hooks.js` | 모델 훅 등록(단일 진입점) |
| `digest.js` | 아침 «순서 어긋남» 묶음 |
| `reconcile.js` | 하루 한 번 대조(훅이 놓친 넘김 찾기) |

### 4-1. 칩 계산 — `state.js`

```
끝남(done)   = status ∈ { done_feedback, completed }
없는 것      = status = canceled            (선은 흐리게, 판정에서 뺌)
살아 있는 앞 = 앞 업무 중 «없는 것» 이 아닌 것
아직 시작 전 = 다음 업무 status ∈ { not_started, waiting }
닫힘         = 다음 업무 status ∈ { completed, canceled, done_feedback }

batonState(다음 업무, 앞 업무들, 오늘):
  살아 있는 앞이 0개            → null   (칩 없음)
  다음 업무가 닫힘              → null
  살아 있는 앞이 모두 끝남      → 아직 시작 전이면 'ready'(시작 가능) · 아니면 null
  아직 안 끝난 앞이 있음        →
      (시작일 ?? 마감일) ≤ 오늘  또는  아직 시작 전이 아님(진행 중 이후·보류 포함)  → 'slip'(순서 어긋남)
      그 밖                                                                   → 'locked'(앞 업무 대기 중)
```

- «오늘» 은 워크스페이스 시간대 날짜. 날짜 비교는 `utils/dateOnly.js` 로 정규화(문자열·Date 섞임 사고 전례).
- **서버만 계산한다.** 화면은 받은 값(`baton_state`)을 그리기만 한다 — 같은 식을 화면에 또 쓰지 않는다(두 벌이면 한쪽만 고쳐진다).
- `attachBatonStates(tasks, { businessId, viewer })` — 목록 한 쪽 분량의 업무 id 로 연결과 앞 업무 상태를 **쿼리 두 번**에 가져와 각 업무에 `baton_state`, `baton_prev_count`, `baton_next_count` 를 붙인다. 연결이 하나도 없으면 첫 쿼리에서 끝난다.
- `flowOf(taskId, viewer)` — 상세 흐름 줄용. 앞쪽·다음쪽으로 따라가 한 사슬을 돌려준다(각 방향 최대 20단계). 갈림(앞이 2개 등)은 §6-1 모양으로. 볼 수 없는 업무는 `{ hidden:true, done:boolean }` 만.

### 4-2. 걸기·풀기 — `links.js`

`link({ businessId, prevId, nextId, actor })` 검증 순서:

1. 두 업무가 같은 워크스페이스(`business_id`)이고 서로 다른 업무.
2. 권한 — 두 업무 다 볼 수 있고(`canAccessTask`), 둘 중 하나는 고칠 수 있다(`canChangeStatus`). 고객·게스트는 거절.
3. 개수 — 한 업무의 앞 최대 10개, 다음 최대 10개.
4. 순환 — `nextId` 에서 «다음» 방향으로 따라가 `prevId` 에 닿으면 거절(`baton_cycle`). 탐색은 방문 500개에서 멈추고 넘으면 거절(`baton_too_deep`).
5. 3·4 와 저장은 한 트랜잭션, 워크스페이스 단위 잠금(`GET_LOCK('baton:<business_id>', 5)`) 안에서 — 두 사람이 동시에 가→나, 나→가 를 걸어 순환이 생기는 것을 막는다.
6. 이미 있으면 그대로 성공(같은 요청 두 번 = 한 줄).

저장 뒤: 감사 기록(`task.baton_link` / `task.baton_unlink`), 양쪽 업무에 실시간 신호, 그리고 `events.reevaluate(nextId, 'link_changed')` — **연결을 걸거나 풀어서 생긴 열림·막힘은 알리지 않는다**(장부만 맞춘다). 이미 끝난 업무 뒤에 걸면 바로 «시작 가능» 칩이 보일 뿐이다.

`unlink` 는 같은 권한. 줄을 지우고 같은 뒷처리.

### 4-3. 넘김을 잡는 단 한 곳 — 모델 훅 (`hooks.js`)

상태가 바뀌는 길이 여럿이다(완료·취소·승인·되돌리기·보류 버튼, 상세 저장 `PUT`, 진행률 100 자동 완료 `PATCH /time`, AI 도구, 메일 답변 업무 …). 길마다 부르면 반드시 하나가 빠진다. 그래서 `services/workEvents.js` 선례대로 **모델 훅 한 곳**에서 잡는다. 이력 표(`task_status_history`)는 `PUT` 에서 기록 실패를 삼키므로 믿지 않고, **업무 행 자체의 저장**을 본다.

```
Task beforeSave  : status 가 바뀌는 저장이면 options.__batonFrom = 이전 상태
Task afterSave   : options.__batonFrom 이 있고 새 상태와 다르면
                     → (트랜잭션이 있으면 맨 바깥 트랜잭션의 커밋 뒤 / 없으면 바로)
                       events.onStatusChanged({ taskId, from, to, actorUserId })
Task beforeDestroy : 지워질 업무의 «다음» 업무 id 를 모아 둔다
Task afterDestroy  : (커밋 뒤) events.onPrevGone({ nextIds, title, actorUserId })
```

- ★ 커밋 **뒤**에 돈다 — 앞 2개가 거의 동시에 끝날 때 서로의 완료를 못 보는 일을 막는다. 저장점(중첩 트랜잭션)이면 `transaction.parent` 를 끝까지 올라가 맨 바깥에 건다.
- 훅 안의 모든 것은 `try/catch` — 바통이 실패해도 완료·취소 자체는 절대 실패하지 않는다(로그만).
- 주체(누가 끝냈나)는 `workEvents.currentActor()` 로 얻는다(사람·AI·자동 작업 구분이 이미 실려 있다).
- 연결이 없는 업무는 `task_baton_links` 조회 한 번(인덱스)으로 끝난다.
- 등록 위치: `models/index.js` 끝(기존 훅들과 같은 자리).

### 4-4. 사건 판정 — `events.js`

`onStatusChanged({ taskId, from, to })` — 이 업무를 **앞**으로 둔 연결들을 읽고:

| 바뀜 | 판정 | 다음 업무마다 |
|---|---|---|
| 끝남 아님 → 끝남 | **끝남(넘김)** | `reevaluate(next, 'prev_done')` |
| 끝남 → 끝남 (승인완료 → 완료) | 아무것도 안 함 | — |
| 끝남 → 끝남 아님 (되돌리기) | **되돌림** | `reevaluate(next, 'prev_reverted')` |
| 무엇이든 → 취소 | **취소** | `reevaluate(next, 'prev_canceled')` |
| 취소 → 살아남 | 연결 되살아남 | `reevaluate(next, 'link_changed')`(조용히) |

그리고 이 업무가 **다음**쪽일 때(자기 상태가 바뀜)는 알림 없이 자기와 앞 업무들에 실시간 신호만(칩 갱신).

`reevaluate(nextId, cause)` — 중복 알림을 막는 핵심:

```
열림 = 살아 있는 앞 ≥ 1 이고 모두 끝남
장부 = task_baton_state 에 줄이 있나

열림 && 장부 없음:
    INSERT IGNORE (task_id PK)  → 내가 넣었을 때(1줄)만 «처음 열림»
      cause = prev_done      → 열림 알림 (§5 ①)
      cause = prev_canceled  → 취소 알림에 «나머지는 끝나 시작할 수 있습니다» 를 붙여 1통 (§5 ③)
      cause = link_changed   → 알림 없음
!열림 && 장부 있음:
    DELETE → 내가 지웠을 때(1줄)만
      cause = prev_reverted  → 되돌림 알림 (§5 ②)
      그 밖                  → 알림 없음
열림 && 장부 있음, !열림 && 장부 없음:
      cause = prev_canceled 이면 취소 알림만 1통(§5 ③), 나머지는 아무것도 안 함
끝에 항상: 다음 업무·앞 업무들에 실시간 신호
```

- `INSERT IGNORE`·`DELETE` 의 «바뀐 줄 수» 로 승자를 정하므로, 앞 2개가 동시에 끝나도 열림 알림은 **정확히 한 통**이다. 앞 2개 중 1개만 끝나면 «열림» 이 거짓이라 아무 알림도 없다.
- 다음 업무가 이미 닫혔으면(완료·취소) 어떤 알림도 보내지 않는다.

### 4-5. 하루 한 번 대조 — `reconcile.js`

훅을 거치지 않는 저장(직접 SQL·일괄 수정)이 생겨도 사람이 영영 모르는 일은 없게, 아침 묶음 크론이 돌 때 «열렸는데 장부가 없는 다음 업무» 를 찾아 `reevaluate(next, 'prev_done')` 을 돌린다(늦은 알림 1통). 찾은 건수는 로그에 남긴다 — 0 이 아니면 훅을 우회하는 길이 생겼다는 신호다.

---

## 5. 알림

원칙: **바통 알림은 바로 다음 담당자 한 사람에게만.** 그 사람이 같은 일로 받을 다른 알림(참조자 «완료», 의뢰자 «완료»)은 빼서 한 통만 간다. 끝낸 본인에게는 안 간다. 전부 기존 «업무» 알림 종류·기존 채널(종·푸시·메일 설정)·근무시간 맞춤을 그대로 탄다.

| # | 때 | 받는 사람 | 누르면 |
|---|---|---|---|
| ① 열림 | 앞이 모두 끝난 순간 | 다음 업무 담당자 | 자기(다음) 업무 상세 + 맨 위 배너 «결과 보기» |
| ② 되돌림 | 끝났던 앞이 다시 열려 다음이 다시 막힘 | 다음 업무 담당자 | 자기 업무 상세 |
| ③ 취소·삭제 | 앞 업무가 취소(또는 삭제)됨 | 다음 업무 담당자 | 자기 업무 상세 |
| ④ 순서 어긋남 | 매일 아침 한 번 | 앞 업무 담당자 + 그 프로젝트 책임자(`projects.owner_user_id`) | 목록 «순서 어긋남» 보기 |
| ⑤ 묶음 생성(2차) | 묶음으로 업무를 만들 때 | 담당자마다 한 통 | 자기에게 온 첫 업무 |
| ⑥ 날짜 밀림(2차) | «뒤 업무도 밀기» 를 적용 | 밀린 업무 담당자마다 한 통 | 자기 업무 |

### 5-1. 문구 (ko / en) — `{who}` 끝낸 사람, `{prev}` 앞 업무 제목, `{next}` 받는 사람의 업무 제목

**① 열림 — 다음 업무가 아직 시작 전**
- 제목 ko: `{who}님이 «{prev}»을(를) 끝냈습니다`
- 본문 ko: `이제 «{next}»을(를) 시작할 수 있습니다.` · 버튼 `업무 열기`
- title en: `{who} finished "{prev}"`
- body en: `You can start "{next}" now.` · button `Open task`

**① ′ 열림 — 다음 업무가 이미 진행 중**(상태는 안 건드림, 알림만)
- ko: `{who}님이 «{prev}»을(를) 끝냈습니다` / `«{next}»에 앞 업무 결과를 반영할 수 있습니다.`
- en: `{who} finished "{prev}"` / `Its result is ready for "{next}".`

**① ″ 앞 업무를 볼 수 없는 사람**: 제목 `앞 업무가 끝났습니다` / `The previous task is finished` (본문 같음)

**앞이 여러 개였을 때**: 제목은 마지막에 끝난 것 기준, 본문 앞에 `앞 업무 {n}개가 모두 끝났습니다. ` / `All {n} previous tasks are finished. `

**② 되돌림**
- 다음이 아직 시작 전: ko `«{prev}»이(가) 다시 진행 중으로 돌아갔습니다` / `«{next}»은(는) 앞 업무가 끝날 때까지 기다려 주세요.`
  en `"{prev}" was reopened` / `Please hold "{next}" until it is finished again.`
- 다음이 이미 진행 중: 본문 ko `«{next}»을(를) 이미 진행 중이라면 앞 담당자와 확인해 주세요.` · en `You've already started "{next}" — please check with the owner of the previous task.`

**③ 취소·삭제**
- ko `앞 업무 «{prev}»이(가) 취소되었습니다` / `«{next}»을(를) 그대로 진행할지 확인해 주세요.`
  (+ 남은 앞이 모두 끝나 열렸으면 ` 나머지 앞 업무는 모두 끝나 시작할 수 있습니다.`) · 삭제면 «삭제되었습니다»
- en `Previous task "{prev}" was canceled` / `Please check whether "{next}" should go ahead.` (+ ` The other previous tasks are finished, so you can start.`) · `was deleted`

**④ 순서 어긋남 (아침 한 통)**
- 1건: ko `순서 어긋남 — «{prev}»이(가) 아직 안 끝났습니다` / `다음 업무 «{next}»({nextWho})의 시작일이 지났습니다.` · 버튼 `확인하기`
  en `Out of order — "{prev}" isn't finished` / `Next task "{next}" ({nextWho}) was due to start.` · `Review`
- 여러 건: ko `순서 어긋남 {n}건` / `«{prev}» 외 {n-1}건 — 앞 업무가 안 끝났는데 다음 업무 시작일이 지났습니다.`
  en `{n} tasks out of order` / `"{prev}" and {n-1} more — the next task's start date has passed.`
- 아침 요약에 합칠 때 한 줄: ko `순서 어긋남 {n}건` · en `{n} out of order`

**⑤ 묶음 생성**: ko `«{bundle}»에서 업무 {n}개를 맡았습니다` / `첫 업무: «{first}» ({date})` · en `You have {n} tasks in "{bundle}"` / `First: "{first}" ({date})`

**⑥ 날짜 밀림**: ko `앞 업무 일정이 늦춰져 «{next}»이(가) {d}일 밀렸습니다` (여러 개면 `«{next}» 외 {n-1}개`) · en `"{next}" moved {d} days later because an earlier task slipped`

문구는 `services/notifyTitle.js` 의 기존 방식(받는 사람 언어로 제목 만들기)에 `task_baton_open`·`task_baton_reverted`·`task_baton_prev_canceled`·`task_baton_slip`·`task_baton_bundle`·`task_baton_shifted` 를 더한다. 조사(을/를·이/가)는 기존 한글 조사 처리 함수를 쓴다(없으면 제목을 따옴표로 감싸고 조사를 피한 문장으로 — 구현 때 확인).

### 5-2. 겹침 없애기 (요청서 «참조자 알림과 겹치면 하나로»)

앞 업무가 완료되면 지금도 의뢰자·참조자에게 «완료» 알림이 간다. 다음 담당자가 그 의뢰자·참조자이기도 하면 두 통이 된다.

- `taskBaton.events.batonRecipientsOnDone(prevTaskId)` — «이 업무가 끝나면 열림 알림을 받게 될 사람 id» 를 돌려준다.
- 완료 알림을 보내는 두 곳(`task_actions.complete` → 의뢰자 알림·`notifyWatchersCompleted`, 그리고 `PUT`·`PATCH /time` 의 완료 알림)이 이 목록을 **빼고** 보낸다. 바통 알림 본문이 «끝났다» 를 이미 말한다.
- 취소도 같다 — `notifyCanceled` 수신자에서 «③ 을 받을 다음 담당자» 를 뺀다(그 사람이 취소된 업무의 담당자·의뢰자이기도 한 드문 경우).
- 승인완료(`done_feedback`) 진입 때 기존 알림은 앞 업무 담당자에게 가므로 겹치지 않는다.

### 5-3. 아침 묶음 — `digest.js`

- 도는 때: 기존 `services/dailyBriefCron.js` 가 사람마다 아침 창(근무시간 시작 또는 워크스페이스 09:00, +3시간)을 판정하는 그 자리에서 같이 부른다 — 새 크론을 만들지 않는다.
- 대상 연결: `batonState = 'slip'` 이고 `warn_count < 3` 이고 `last_warned_on ≠ 오늘`.
- 사람별로 모은다: 앞 업무 담당자 + 프로젝트 책임자(같은 사람이면 한 번, 프로젝트가 없으면 담당자만). 그 사람이 **볼 수 있는** 앞 업무만 센다.
- 보내기: 그 사람에게 오늘 아침 요약이 나가면 → 요약 본문에 한 줄 추가(따로 안 보냄). 안 나가면(꺼 둠·0건) → ④ 한 통.
- 보낸 뒤 그 연결들의 `warn_count + 1`, `last_warned_on = 오늘` (`UPDATE … WHERE last_warned_on IS NULL OR last_warned_on < 오늘` — 두 번 돌아도 한 번만 오른다).
- 어긋남이 풀리면(`앞이 끝남`) `warn_count = 0` 으로 되돌린다 — 나중에 다시 어긋나면 다시 3일.
- 아침 요약 설계(`docs/DAILY_BRIEF_DESIGN.md`)의 조건은 바꾸지 않는다 — 줄 하나를 더할 뿐이고, 요약의 «0건이면 안 보냄» 판정에는 어긋남 건수를 넣지 않는다(그 경우는 ④ 가 따로 간다).

### 5-4. 실시간

- 연결이 걸리고 풀릴 때, 앞 업무 상태가 바뀔 때 → 관련된 **다음 업무들에도** 기존 신호 `task:updated` 를 `services/taskRoom.emitTask` 로 보낸다(신호만, 내용 없음 — 받은 화면이 다시 읽는다). 볼 수 있는 사람에게만 가는 기존 규칙 그대로.
- 그래서 앞 사람이 완료를 누르면 다음 담당자의 열린 목록·상세에서 칩이 새로고침 없이 초록으로 바뀐다.

---

## 6. 화면

공통: 새 화면 조각은 전부 **새 파일**(`dev-frontend/src/components/QTask/baton/`)에 만든다. `TaskDetailDrawer.tsx`(3,992줄)·`QTaskPage.tsx`(4,034줄)에는 끼워 넣는 몇 줄만. 문구는 `qtask` 네임스페이스 `baton.*` (ko/en 동시).

### 6-1. 상세 맨 위 «흐름 줄» — `baton/TaskFlowLine.tsx`

연결이 있을 때만 제목 바로 아래에 보인다.

모든 폭에서 같은 목록 — 한 줄에 업무 하나, 위에서 아래가 순서 (2026-12-28 Irene «정리 잘되게 … 앞에 동그라미 아이콘이 굳이 있어야 해?» — 옛 가로 줄·기호 ✔●○✕!→ 를 뺐다):
```
이어지는 업무                         [앞 업무 걸기] [다음 업무 걸기]
지금   리뉴얼 개발 완료                                아이린          ← 옅은 청록 바탕
다음   최종 디렉팅                  윤도연 · 미진행 · 순서 어긋남   ×
       고도화·연동 반영                       홍진호 · 미진행
       테스트 결과·수정 요청서 전달            안혜숙 · 미진행
```
- 왼쪽 글자 «앞 / 지금 / 다음» 은 지금 업무와 바로 이어진 것만, 더 먼 단계는 비운다. 앞이 여럿이면 «앞» 줄이 여러 개이고 지금 업무 줄에 `앞 2개 중 1개 끝남` 을 적는다.
- 이름은 자르지 않고 줄바꿈한다. 취소는 이름에 줄 긋기 + 상태 글자. 순서 어긋남은 빨간 글자.
- 목록 칸이 420px 보다 좁으면 «담당 · 상태» 가 이름 아래로 내려간다 — 화면 폭이 아니라 칸 폭 기준(상세는 PC 에서도 좁은 옆 패널).
- 줄을 누르면 그 업무 상세로. 볼 수 없는 업무는 «볼 수 없는 업무»(못 누름, 끝났으면 «완료» 는 보임).
- 줄 오른쪽 `×`(연결 풀기)는 바로 앞·다음 줄에 늘 보인다 — 누르면 `ConfirmDialog` «‹개발› 다음에 ‹디렉팅›이 이어지는 연결을 풉니다. 업무는 지워지지 않습니다.»
- 업무가 5개를 넘으면 앞뒤 한 단계 + «외 N개 더 보기».

**알림에서 들어왔을 때 배너**(흐름 줄 바로 위, 주소에 `?baton_from=<앞 업무 id>`):
```
┌──────────────────────────────────────────────────────────┐
│ 🟢 아이린님이 «개발»을 끝냈습니다. 이제 시작할 수 있습니다.   [결과 보기] │
└──────────────────────────────────────────────────────────┘
```
`[결과 보기]` = 앞 업무 상세의 결과물로 바로 간다. 볼 수 없으면 단추 없음.

**연결이 하나도 없을 때**: 흐름 줄은 없다. 상세의 기존 «관련 업무» 자리 옆에 조용한 글자 단추 `＋ 이어지는 업무` 하나(고칠 수 있는 사람만) → 누르면 `앞 업무로 / 다음 업무로` 고르고 바로 아래 검색창.

### 6-2. 연결 고르기 — `baton/BatonLinkPicker.tsx`

기존 «관련 업무» 검색(`RelatedTasksSection` 이 쓰는 업무 검색)을 그대로 쓴다. 새 검색 화면을 만들지 않는다.
```
┌ 다음 업무 걸기 ──────────────────────────┐
│ 🔍 업무 이름으로 찾기                      │
│ ─ 같은 프로젝트 ─                         │
│   고도화 · 홍진호 · 12/22~12/24           │
│   테스트 · 안혜숙 · 12/26                 │
│ ─ 다른 업무 ─                             │
│   …                                      │
└──────────────────────────────────────────┘
```
- 같은 프로젝트 업무를 먼저 보여 준다(입력 없이도). 한 줄을 누르면 **바로 걸린다**(확인 창 없음 — 풀기가 쉬우므로). 클릭 수: `＋` → 업무 = 2번.
- 걸 수 없는 것은 줄을 흐리게 + 이유: `이미 이어져 있음` · `순서가 돌게 됩니다(가→나→가)` · `끝난 업무`(다음으로 걸 때만).
- 서버가 거절하면(동시 편집 등) 같은 문장을 창 안에 빨간 글씨로. `alert`·토스트 성공 문구는 쓰지 않는다.

### 6-3. 목록 칩 — `baton/BatonChip.tsx`

제목 바로 옆, 기존 꼬리표(태그) 앞:
```
□ 디렉팅        [시작 가능]         윤도연   12/20   미진행
□ 고도화        [앞 업무 대기 중]    홍진호   12/22   미진행
□ 테스트        [순서 어긋남]        안혜숙   12/19   미진행
```
| 값 | ko | en | 색 |
|---|---|---|---|
| `locked` | 앞 업무 대기 중 | Waiting on previous | 회색 |
| `ready` | 시작 가능 | Ready to start | 초록 |
| `slip` | 순서 어긋남 | Out of order | 빨강 |

- 색은 `COLOR_GUIDE.md` 의 기존 회색·성공·위험 색. 색만으로 뜻을 전하지 않게 글자를 항상 같이 둔다.
- 칩을 누르면 그 업무 상세가 열린다(흐름 줄이 맨 위에 있으니 이유가 바로 보인다). 마우스를 올리면 `앞: 개발(아이린) — 진행 중`.
- 넣는 곳: 업무 목록 표(`QTaskPage`) · 폰 줄(`PhoneTaskRow`) · 팝아웃 줄(`TaskPopoutView`) · 프로젝트 업무 목록(`ProjectTaskList`). 폰은 제목 아랫줄에 같은 칩.
- 상태 값이 `locked/ready/slip` 이 아니면 **칩을 그리지 않되 개발 로그에 남긴다**(모르는 값을 조용히 삼키지 않기 — `.claude/rules/status-values.md`).

### 6-4. 내 할 일 «넘겨받은 업무» (2차) — `pages/Todo/` 에 묶음 하나

```
넘겨받은 업무  2                                  지금 시작할 수 있는 것만
┌──────────────────────────────────────────────────────────────┐
│ 디렉팅     아이린님이 «개발»을 끝냄 · 2시간 전        [시작] [열기] │
│ 검수       윤도연님이 «시안»을 끝냄 · 어제             [시작] [열기] │
└──────────────────────────────────────────────────────────────┘
```
- 들어가는 것: 내가 담당 · `baton_state = 'ready'`. 시작하면(진행 중) 빠진다.
- `[시작]` 은 기존 «진행 중으로 바꾸기» 와 같은 요청(새 동작 없음).
- ★ 이 묶음을 «확인 필요» 숫자 배지에 더할지는 배지 계약(`.claude/rules/badges.md`)을 따른다 — 이 설계는 **더하지 않는다**(기존 숫자 뜻을 안 바꾼다). 묶음은 화면에만 보인다.

### 6-5. 일정 선 (2차) — 프로젝트 업무 목록의 막대 일정

```
개발      ████████─┐
디렉팅             └→ ██████─┐
고도화                       └→ ████████        ← 회색 선
테스트    ←╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌ ███               ← 빨간 선(앞이 안 끝났는데 시작일 지남)
```
- `components/Common/GanttTrack` 위에 선 한 겹(`baton/GanttBatonLines.tsx`, SVG)을 얹는다. 앞 막대 오른쪽 끝 → 다음 막대 왼쪽 끝.
- 화면에 둘 다 보이는 연결만 그린다. 회색 = 정상, 빨강 = `slip`. 선은 눌리지 않는다(끌어서 잇기 없음 — 결정 P).
- 달력(월·주)에는 선 없음. 어긋난 업무 칸에 빨간 점 하나(`taskToEvent.ts` 가 `baton_state` 를 넘긴다).
- 폰에서는 막대 일정이 좁아 선을 그리지 않는다(칩으로 충분).

### 6-6. 묶음 만들기 (2차) — 기존 템플릿 화면에 얹는다

저장(`TemplateSaveModal` + `TemplateEditItems`):
```
┌ 묶음 저장 ─────────────────────────────────────────────┐
│ 이름  [ 신규 기능 출시                    ]              │
│ ☑ 순서대로 넘기기 (앞 업무가 끝나면 다음 담당자에게 알림)   │
│                                                        │
│  1  개발        담당 [아이린 ▾]   기간 [5]일             │
│  ↓                                                     │
│  2  디렉팅      담당 [윤도연 ▾]   기간 [2]일             │
│  ↓                                                     │
│  3  고도화      담당 [홍진호 ▾]   기간 [3]일             │
│  ↓                                                     │
│  4  테스트      담당 [안혜숙 ▾]   기간 [2]일             │
│                                     [취소]  [저장]      │
└────────────────────────────────────────────────────────┘
```
쓰기(`TemplateSelectModal`):
```
┌ 묶음으로 만들기 ───────────────────────────────┐
│ 묶음   [ 신규 기능 출시 ▾ ]                     │
│ 이름   [ 결제 화면 개편          ]              │
│ 시작일 [ 2026-12-22 ]                          │
│ ─ 만들어질 업무 ─                              │
│  개발    아이린   12/22 ~ 12/29                │
│  디렉팅  윤도연   12/30 ~ 12/31                │
│  고도화  홍진호   1/2  ~ 1/6   (1/1 휴일 건너뜀) │
│  테스트  안혜숙   1/7  ~ 1/8                   │
│ 4명에게 알림이 한 통씩 갑니다.                   │
│                          [취소]  [만들기]       │
└────────────────────────────────────────────────┘
```
- 업무 이름 = `결제 화면 개편 · 개발` 식(묶음 이름 + 단계 이름).
- 날짜 = 시작일부터 근무일로 세어 차례로(주말·휴일 건너뜀 — `services/workspaceHolidays.getWorkCalendar`). 미리보기는 서버가 계산한 값을 그린다(화면에서 다시 세지 않는다).
- 순서: 템플릿 항목의 `depends_on_indexes` 가 있으면 그대로, 없으면 위에서 아래로 한 줄.
- 전부 «미진행» 으로 만든다. 첫 업무는 칩 없음, 나머지는 회색 «앞 업무 대기 중»(결정 A).
- 담당자마다 알림 한 통(⑤) — 업무마다 가는 «새 업무 배정» 알림은 이 묶음에 한해 묶는다.
- 방향을 버리던 곳을 고친다: `services/templateDetails.materializeItemExtras`(적용) · `collectTaskExtras`(저장) — `is_sequence` 가 켜진 템플릿은 `task_baton_links` 를 읽고 쓴다. 꺼진 템플릿은 **지금 그대로** «관련 업무» 로.
- AI 업무 추가(`routes/tasks.js` 의 `pendingLinks`·루틴 `pipeline_refs`)도 같은 스위치로: 확정 화면에 `☑ 순서대로 넘기기` 를 두고 켜면 바통으로 저장한다(끄면 지금처럼 관련 업무).

### 6-7. 날짜 밀기 제안 (2차) — `baton/BatonShiftDialog.tsx`

앞 업무 마감을 **늦추는** 저장(상세 날짜 칸·일정 끌기·`reschedule_task`)의 응답에 `baton_shift` 가 실려 오면 띄운다.
```
┌ 뒤 업무도 밀까요? ─────────────────────────────────────┐
│ «개발» 마감이 3일 늦춰졌습니다(근무일 기준).              │
│                                                        │
│ ☑ 디렉팅   윤도연   12/30~12/31  →  1/5~1/6            │
│ ☑ 고도화   홍진호   1/2~1/6      →  1/7~1/9            │
│ ☐ 테스트   안혜숙   (내가 고칠 수 없는 업무)   흐림       │
│                                                        │
│ 주말·휴일은 건너뛰고, 각 업무의 기간은 그대로입니다.       │
│                         [그대로 두기]  [2개 밀기]        │
└────────────────────────────────────────────────────────┘
```
- 자동으로 옮기지 않는다 — 바꾼 사람에게만, 그 자리에서 한 번 묻는다.
- 대상: 뒤로 이어진 모든 업무(사슬 끝까지) 중 닫히지 않았고 날짜가 있는 것. 밀 날 수 = 앞 마감이 늦춰진 **근무일** 수.
- 각 업무: 시작일을 근무일 N일 뒤로, 기간(근무일 수)은 유지해 마감을 다시 계산(`countWorkdays`·`isWorkday`).
- 적용: `POST /api/tasks/:id/baton/shift { days, task_ids }` → 업무마다 기존 `task_actions.updateSchedule`(권한·이력 그대로, 개별 일정 알림은 끄고) → 담당자마다 ⑥ 한 통.
- 마감을 **당기는** 변경에는 묻지 않는다(요청서 «일찍 끝나면 알림만, 날짜 그대로»).

### 6-8. 화면이 쓰는 주소

| 주소 | 하는 일 |
|---|---|
| `GET /api/tasks/:id/baton` | 흐름 줄(앞·다음 사슬, 각 칸 제목·담당자·끝남·숨김) |
| `POST /api/tasks/:id/baton` `{ prev_task_id }` 또는 `{ next_task_id }` | 걸기 |
| `DELETE /api/tasks/:id/baton/:otherId?side=prev\|next` | 풀기 |
| 업무 목록·상세 응답 | `baton_state`·`baton_prev_count`·`baton_next_count` 가 붙는다(연결 없으면 `null`·0) |
| `POST /api/tasks/:id/baton/shift` (2차) | 날짜 밀기 적용 |
| `POST /api/task-templates/:id/apply` (기존, 2차) | `is_sequence` 면 바통으로 |

새 라우트는 `routes/tasks.js` 에 넣지 않고 **`routes/task_baton.js`** 로 따로 만들어 마운트한다(4,000줄 파일을 키우지 않는다). 미들웨어는 `authenticateToken` + `checkBusinessAccess`, 업무별로 `canAccessTask`. 고객·게스트 응답(`taskClientView`)에는 `baton_*` 를 싣지 않는다.

---

## 7. AI 앱(MCP) 도구

전부 기존 `tasks:read` / `tasks:write` 안 — **새 동의 묶음이 없어 재연결이 필요 없다.** 실행은 화면과 같은 `services/taskBaton/links.js` 를 부른다(권한·순환·개수 검사가 한 벌).

| 도구 | 위험 | 중복 방지 | 동의 | 입력 | 결과 |
|---|---|---|---|---|---|
| `link_tasks_in_order` (1차) | LOW | `state`(이미 이어져 있으면 그대로 성공) | `tasks:write` | `prev_task_id`, `next_task_id` | `{ linked, already, prev:{task_id,title}, next:{task_id,title,sequence_state}, url }` |
| `unlink_tasks_in_order` (1차) | MEDIUM(확인 2단계) | `state` | `tasks:write` | `prev_task_id`, `next_task_id`, `confirmation_token` | 미리보기: 풀리는 연결·그 결과 다음 업무 칩이 어떻게 바뀌는지. 실행: `{ unlinked }` |
| `get_task` (1차, 결과에 추가) | LOW | — | `tasks:read` | 그대로 | `sequence: { state, previous:[{task_id,title,status,assignee_name,finished,url}], next:[…] }` — 볼 수 없는 업무는 `{ hidden:true, finished }` |
| `search_tasks` (1차, 결과에 추가) | LOW | — | `tasks:read` | + `sequence_state?: 'locked'\|'ready'\|'slip'` 거르기 | 각 업무에 `sequence_state` |
| `create_task` (1차, 입력 추가) | LOW | `args` | `tasks:write` | + `after_task_ids?: number[]`(최대 10) | 만든 업무 + `sequence` — AI 가 일정을 짜며 업무를 만들 때 연결까지 한 번에 |
| `create_task_bundle` (2차) | MEDIUM(확인 2단계) | `args` | `tasks:write` | `template_id`, `name`, `start_date`, `project_id?` | 미리보기: 만들어질 업무·담당자·날짜·알림 받을 사람 수. 실행: 만든 업무 목록 |

- 풀기를 MEDIUM 으로 둔 이유: 풀면 «순서 어긋남» 경고가 조용히 사라진다(경고를 끄는 행동). 걸기는 되돌리기 쉽고 아무것도 지우지 않는다.
- 묶음 만들기가 MEDIUM 인 이유: 업무 여러 개 + 여러 사람 알림이 한 번에 나간다.
- 도구 설명에 반드시 적을 것: «연결은 같은 워크스페이스 안에서만» · «순환은 거절된다» · «연결만으로는 알림이 가지 않는다(앞 업무가 끝날 때 다음 담당자에게 간다)» · «앞 업무가 안 끝나도 다음 업무를 시작하는 것은 막히지 않는다».
- `after_task_ids` 중 하나라도 걸 수 없으면(권한·순환) 업무는 만들고 결과에 `sequence_skipped:[{task_id,reason}]` 로 알린다 — 조용히 버리지 않는다.
- 이름은 `mcp/server.js toolAnnotations` 규칙에 맞는다(`link_`·`create_` = 더하기 꼴, `unlink_` = 파괴적 힌트).
- 등록·설명·위험도는 `services/agent/registry.js` — **이 파일은 Fable 완료 검증 대상**(AI 쓰기 표면). `.claude/rules/ai-agent.md` 에 한 단락 박제.

---

## 8. 범위 · 파일별 구현 계획

### 8-1. 1차 (연결 · 흐름 줄 · 넘김 알림 · 칩 · 어긋남 경고 · AI 조회/걸기)

**서버 — 새 파일**

| 파일 | 대략 | 내용 |
|---|---|---|
| `models/TaskBatonLink.js`, `models/TaskBatonState.js` | 40 + 25줄 | §3 |
| `scripts/migrate-task-baton.js` | 60줄 | 표 두 개, 여러 번 돌려도 같음 |
| `services/taskBaton/state.js` | 170줄 | `batonState`·`attachBatonStates`·`flowOf` |
| `services/taskBaton/links.js` | 160줄 | 걸기·풀기·순환·잠금·감사 |
| `services/taskBaton/events.js` | 220줄 | `onStatusChanged`·`reevaluate`·`onPrevGone`·`batonRecipientsOnDone`·알림 |
| `services/taskBaton/hooks.js` | 60줄 | 모델 훅 등록 |
| `services/taskBaton/digest.js` | 130줄 | 아침 묶음 |
| `services/taskBaton/reconcile.js` | 50줄 | 대조 |
| `routes/task_baton.js` | 130줄 | §6-8 주소 3개 |

**서버 — 기존 파일에 끼우는 것(작게)**

| 파일 | 바꾸는 것 |
|---|---|
| `models/index.js` | 모델 2개 등록 + `require('../services/taskBaton/hooks').register()` 한 줄 |
| `server.js`(라우트 마운트) | `task_baton` 마운트 — **`/api/tasks/:id` 보다 먼저 걸리는지 순서 확인**(라우터 마운트 순서는 되돌리기 어려운 곳) |
| `routes/tasks.js` | 목록·상세 응답 만드는 자리에 `attachBatonStates` 호출 1줄씩(목록 응답을 만드는 곳이 여럿이면 공통 함수 한 곳에) · 완료 알림 수신자에서 `batonRecipientsOnDone` 빼기 |
| `services/actions/task_actions.js` | `complete`·`notifyWatchersCompleted`·`notifyCanceled` 수신자에서 바통 수신자 빼기(각 2~3줄) |
| `services/notifyTitle.js` | 문구 키 4개(1차) |
| `services/dailyBriefCron.js` | 사람별 판정 자리에서 `digest` 호출 + 요약 본문에 한 줄 |
| `services/agent/registry.js`, `services/agent/tools/tasks.js` | §7 의 1차 도구 |
| `services/workspacePurge`(워크스페이스 삭제 정리) | 새 표 두 개 포함(FK CASCADE 로 지워지지만 목록에 올려 둔다) |

**화면 — 새 파일** (`dev-frontend/src/components/QTask/baton/`)

| 파일 | 대략 |
|---|---|
| `TaskFlowLine.tsx` | 240줄 (데스크탑 가로 + 폰 세로 + 배너) |
| `BatonLinkPicker.tsx` | 170줄 |
| `BatonChip.tsx` | 50줄 |
| `services/taskBaton.ts`(화면 쪽 API 호출) | 60줄 |
| `public/locales/{ko,en}/qtask.json` | `baton.*` 약 30키 |

**화면 — 끼우는 것**: `TaskDetailDrawer.tsx`(흐름 줄 1곳 + «＋ 이어지는 업무» 1곳, 합 10줄 안쪽) · `QTaskPage.tsx`·`PhoneTaskRow.tsx`·`TaskPopoutView.tsx`·`ProjectTaskList.tsx`(칩 각 2~3줄) · 업무 타입에 `baton_state` 등 3칸.

### 8-2. 2차 (일정 선 · 묶음 만들기 · 날짜 밀기 · 넘겨받은 업무)

| 파일 | 내용 |
|---|---|
| `scripts/migrate-task-baton-2.js` | `task_templates.is_sequence` |
| `services/taskBaton/shift.js` (150줄) | 밀 날 수·대상·새 날짜 계산, 적용 |
| `services/taskBaton/bundle.js` (140줄) | 묶음 미리보기·생성(근무일 날짜, 담당자별 알림 1통) |
| `services/templateDetails.js`, `services/templateApply.js` | `is_sequence` 면 바통으로 읽고 쓰기(방향 보존) |
| `routes/tasks.js` AI 확정(`pendingLinks`) | «순서대로 넘기기» 켜짐이면 `taskBaton.links.link` 로 |
| `services/todo/batonBucket.js` + `pages/Todo/` 묶음 | 넘겨받은 업무 |
| `baton/GanttBatonLines.tsx`, `baton/BatonShiftDialog.tsx`, 템플릿 창 2개 수정, `pages/QCalendar/taskToEvent.ts` | §6-4~6-7 |
| `registry.js` | `create_task_bundle` |

### 8-3. 큰 파일 주의

- `TaskDetailDrawer.tsx`·`QTaskPage.tsx`·`routes/tasks.js`·`task_actions.js` 는 커밋 훅의 큰 파일 래칫에 걸린다. 논리는 전부 새 파일에 두고 끼우는 줄만 넣는다. 걸리면 그 자리에서 나눈다(`--no-verify` 금지).
- 화면 조각은 기존 것을 쓴다 — 검색은 관련 업무 검색, 확인은 `ConfirmDialog`, 칩 모양은 기존 칩 스타일(`.claude/rules/ui-components.md`).
- 구현 전에 고칠 파일을 Read 로 열어 영역 규칙을 싣는다: `qtask.md`·`realtime.md`·`ops-backend.md`·`ai-agent.md`·`ui-layout.md`·`ui-overlays.md`·`status-values.md`·`badges.md`·`backend-routes.md`.

### 8-4. 박제할 것 (구현 커밋과 같이)

- `docs/DECISIONS.md` 새 항목: «이어지는 업무는 상태 값을 바꾸지 않고 표시로 계산한다 · 끝남 = 승인완료 또는 완료» (Irene 선택 1·2 답 반영).
- `.claude/rules/qtask.md` 에 «바통» 절 — 판정은 `services/taskBaton/state.js` 한 곳, 넘김은 모델 훅 한 곳, `waiting` 에 «막힘» 뜻을 얹지 않는다.
- `.claude/rules/db-schema.md` 표 목록에 두 표.
- 가드: `scripts/guard-invariants.js` 에 한 줄 — `task_baton_links` 를 `services/taskBaton/` 밖에서 직접 쓰는 코드가 있으면 실패(문이 하나임을 기계가 지킨다).

---

## 9. 검증 계획

### 9-1. 회귀 스크립트 — `dev-backend/scripts/regress-task-baton.js` (실제 HTTP 3003 · 시험 워크스페이스 6 · 끝나면 만든 업무 정리)

**요청서의 여섯 가지**

| # | 경우 | 통과 조건 |
|---|---|---|
| 1 | 앞 2개 중 1개만 완료 | 다음 업무 `baton_state='locked'` · 다음 담당자 알림 0통 · 장부 줄 없음 |
| 1b | 나머지 1개도 완료 | `ready` · 알림 **정확히 1통** · 본문에 «2개가 모두» |
| 2 | 확인자 있는 앞 업무: 검토 요청 → 확인자 승인 | 승인 순간(상태 `done_feedback`) 알림 1통 · 뒤이어 담당자 «최종 완료» 를 눌러도 추가 0통 |
| 3 | 완료 되돌리기 — 다음이 미진행 | 칩 `ready → locked` · «다시 대기» 알림 1통 · 다음 업무 `status` 는 처음부터 끝까지 `not_started` |
| 3b | 완료 되돌리기 — 다음이 이미 진행 중 | 알림 1통(진행 중 문구) · 다음 `status` 그대로 `in_progress` · 칩 `slip` |
| 3c | 되돌린 뒤 다시 완료 | 열림 알림 다시 1통(장부가 지워졌다 다시 생김) |
| 4 | 앞 취소 | 다음 담당자 취소 알림 1통 · 흐름 줄에 `canceled:true` · 남은 앞이 모두 끝났으면 `ready` |
| 5 | 순환(가→나→다→가) · 자기 자신 · 다른 워크스페이스 업무 | 400 + `baton_cycle` / `baton_self` / 404 · 줄 수 변화 0 |
| 6 | 알림 중복 없음 — 다음 담당자가 앞 업무의 참조자이자 의뢰자 | 완료 시 그 사람에게 **1통**(바통만), «완료» 알림 0통 |

**더 보는 것**

| # | 경우 | 통과 조건 |
|---|---|---|
| 7 | 완료의 모든 길 — 완료 버튼 · 상세 저장으로 상태 바꿈 · 진행률 100(`PATCH /time`) · AI `complete_task` | 네 길 모두 알림 1통씩 |
| 8 | 앞 2개를 동시에(병렬 요청) 완료 ×20회 | 매번 알림 정확히 1통 |
| 9 | 끝낸 사람 = 다음 담당자 | 알림 0통 · 칩은 `ready` |
| 10 | 볼 수 없는 앞 업무(«나만 보기») | 흐름 줄 `hidden:true`, 제목 없음 · 알림 제목에 앞 업무 이름 없음 |
| 11 | 고객 계정으로 목록·상세 | 응답에 `baton_*` 없음 · 걸기 403 |
| 12 | 권한 — 양쪽 다 고칠 수 없는 멤버가 걸기 | 403 |
| 13 | 보류된 앞 업무 | `locked` 유지, 알림 0 |
| 14 | 순서 어긋남 — 앞 미완 + 다음 시작일 어제 | `slip` · `digest` 실행 시 앞 담당자·프로젝트 책임자 각 1통 · 같은 날 다시 돌려도 0통 · 날짜를 넘겨 4일째에는 0통(최대 3일) |
| 15 | 연결을 걸기·풀기만 했을 때 | 알림 0통 |
| 16 | 연결 없는 업무의 완료·취소·되돌리기 | 기존과 같은 알림 수(바통 도입 전 숫자와 대조) · 응답 `baton_state: null` |
| 17 | 업무 삭제 | 연결 줄 사라짐 · 다음 담당자 «삭제» 알림 1통 |
| 18 | 마이그레이션 두 번 실행 | 두 번째도 오류 없이 끝남 |
| 19 | AI 도구 — `link_tasks_in_order` 두 번 호출 | 두 번째 `already:true`, 줄 1개 · `get_task` 에 `sequence` · `unlink` 는 확인 토큰 없이 미리보기만 |

**양성 대조군**(검사기가 정말 잡는지 — 버그를 일부러 되살려 빨강이 되는지 확인하고 원복)

- `reevaluate` 의 «내가 넣었을 때만» 조건을 빼면 → 8번이 실패해야 한다.
- 훅 등록을 빼면 → 7번의 «상세 저장» 길이 실패해야 한다.
- `batonRecipientsOnDone` 빼기를 없애면 → 6번이 2통으로 실패해야 한다.
- 순환 검사를 건너뛰면 → 5번이 실패해야 한다.

### 9-2. 화면 — 폰(390)·태블릿(820)·데스크탑(1440) 세 폭 모두

카나리 `scripts/e2e/canary-task-baton.js`(첫 줄 `require('./lib/mem-slot')`, 실행은 `timeout -k`):

- 흐름 줄이 **실제로 보이는가** — 크기만이 아니라 조상 잘림·`elementFromPoint`·스크린샷. 폰에서 가로로 넘치지 않는가(세로 쌓임).
- 단계 8개짜리 사슬에서 지금 업무가 화면 안에 들어오는가.
- 칩 세 가지가 목록·폰 줄·팝아웃·프로젝트 목록 네 곳에 보이고 제목을 밀어내 잘리게 하지 않는가.
- 다른 계정이 앞 업무를 완료 → 새로고침 없이 내 목록 칩이 회색 → 초록으로 바뀌는가(실시간).
- 알림을 눌러 들어왔을 때 배너와 «결과 보기» 가 보이고 눌리는가.
- 연결 고르기: `＋` → 업무 한 번 누름으로 걸리고 흐름 줄이 바로 늘어나는가. 걸 수 없는 줄에 이유가 보이는가.
- ko·en 둘 다(글자 넘침).

### 9-3. 가드

`node scripts/health-check.js` · `npm run build`(EXIT 0, `error TS` 0) · `node scripts/guard-invariants.js`(i18n·parity 포함) · `node scripts/e2e/run.js --suite tenant`(다른 워크스페이스 업무와 연결 불가).

### 9-4. Fable 완료 검증이 필요한 곳 (되돌리기 어려운 것)

외부 발송(알림 트리거) · 새 라우트의 워크스페이스 격리 · AI 쓰기 표면(`registry.js`) · 상태 변화 훅(`task` 생명선 옆). 1차 끝에 한 번 묶어서 `/fable-검증`.

---

## 10. 남는 위험

1. **훅을 우회하는 저장.** 지금은 상태를 바꾸는 길이 모두 업무 한 건 저장(인스턴스)이라 훅이 받는다(일괄 `Task.update` 로 상태를 바꾸는 코드는 찾지 못했다). 나중에 누가 일괄 수정을 만들면 넘김이 늦어진다 → 하루 한 번 대조가 늦게라도 알리고 로그에 건수를 남긴다. 완전한 즉시성은 보장하지 않는다.
2. **훅의 «바뀌기 전 상태» 읽기.** Sequelize 판에 따라 저장 뒤에는 이전 값이 사라진다 — 그래서 저장 **전** 훅에서 잡아 넘긴다(§4-3). 구현 첫날 시험 7번으로 네 길을 모두 확인할 것.
3. **근무시간 맞춤 보류.** 밤에 끝내면 다음 담당자의 알림은 그 사람 근무 시작 때 간다(기존 규칙). «바로바로» 는 근무시간 안에서의 뜻이다. 화면 칩과 실시간 신호는 즉시 바뀐다.
4. **«순서 어긋남» 이 많아 보일 수 있다.** 날짜 없이 연결만 건 사슬은 뒤 업무를 먼저 시작할 때만 빨강이 된다. 날짜가 촘촘한 팀은 아침 경고가 잦을 수 있다 — 연결당 3일 상한과 사람당 하루 한 통으로 묶었다. 실사용 뒤 조정 여지.
5. **목록 조회 비용.** 목록마다 쿼리 2번이 는다(연결 없으면 1번). 연결이 수천 개인 워크스페이스에서 측정 필요 — 인덱스는 넣었다.
6. **깊은 사슬·갈림이 많은 그림.** 흐름 줄은 «한 줄» 이 기본이라 앞·다음이 각각 여러 갈래인 그물은 지금 업무 주변만 보여 준다(전체 그림은 기존 프로젝트 «업무연계도» 몫 — 바통 선을 거기에 그리는 것은 이번 범위 밖).
7. **한글 조사(을/를·이/가).** 업무 제목 끝 글자에 따라 달라진다. 기존 처리 함수가 없으면 조사를 피한 문장으로 바꿔야 한다(구현 때 확인 — §5-1).
8. **기존 «관련 업무» 와 두 줄 공존.** 같은 두 업무가 «관련» 이면서 «앞→다음» 일 수 있다. 막지 않는다. 헷갈린다는 말이 나오면 바통을 걸 때 같은 쌍의 «관련» 을 정리하는 것을 따로 정한다.
9. **선택 1 을 «나»(상태를 실제로 바꿈)로 고르면** 이 설계의 §2-1·§4-1·§4-4·§9 가 바뀌고 확인 필요·이번 주 목록·통계·주간 보고까지 손대야 한다 — 1차 범위가 두 배쯤 된다.

---

## 11. 이 설계에서 코드로 다시 확인한 사실

- `models/TaskLink.js` — `link_type ENUM('related')` 하나, a<b 정렬 1행, 주석 «blocks/blocked_by 는 수요 확인 후».
- `models/Task.js` 상태 ENUM 10개 · `done_feedback` = «승인완료·마무리 대기», `completed_at` 안 찍음 · «ENUM 은 끝에 append 만».
- `task_actions.ack` — `not_started → waiting`(요청 확인). `recalcStatusFromReviewers` — 정책 충족 시 `done_feedback`. `complete` — 확인자 승인 전에는 거절, 완료 뒤 의뢰자 + 참조자 알림. `cancel`·`revertStatus` — 모두 `task.update(...)`(인스턴스 저장 → 훅이 받는다).
- `Task.addHook('beforeSave','taskReminder', …)` 선례 · `services/workEvents.js` 의 «모델 훅 한 곳 + 하루 1회 대조» 선례.
- 업무 삭제는 실제 삭제(`x.destroy`) — FK CASCADE 로 연결 줄이 같이 사라진다.
- 알림 종류 목록 `models/NotificationPref.js` — `'task'` 가 있다(새 값 불필요). `notifyTask` 는 `tag: task:<id>`.
- `services/dailyBriefCron.js` — 사람×워크스페이스 하루 1건, 창 3시간, `daily_brief_sends` 로 한 번만.
- `services/workspaceHolidays.js` — `getWorkCalendar`·`countWorkdays`·`isWorkday`.
- `services/templateDetails.js:177` — 템플릿 적용이 `link_type:'related'` 로 저장(방향 버림). `routes/tasks.js:868~1014` `pendingLinks` 도 같다.
- `services/agent/registry.js` — 업무 쓰기 도구 전부 `tasks:write`, `dedupe` 선언, MEDIUM 은 미리보기 2단계. `tools/tasks.js:262` 가 `TaskLink` 를 `related_tasks` 로 내준다(그대로 둔다).
- 화면 — `TaskDetailDrawer.tsx` 3,992줄 · `QTaskPage.tsx` 4,034줄 · 목록에 여러 개 선택 기능 없음 · `RelatedTasksSection.tsx` 260줄(검색 재사용 대상) · `GanttTrack.tsx` 237줄.
- `projects.owner_user_id` — «프로젝트 책임자» 로 쓴다.

---

VERDICT: DESIGN-READY
(선택 1·2·3 은 권고(가)대로면 답 없이 1차 구현을 시작할 수 있다. Irene 이 선택 1 을 «나» 로 고르면 §10-9 대로 다시 설계한다.)

## 12. 2차 — 차례가 오면 놓치지 않게 · 어긋남 쉽게 풀기 (2026-12-22, D75)

> Irene 2026-12-22: *"담당자가 알림 하나를 놓치면 알 길이 없음 → 여러 곳에서 저절로 보이게"*. **이 절이 위 §2-2 결정 J · §3-2 · §5-1 ①② · §9 3·3c 를 바꾼다.**
> 그대로 두는 것: 업무 `status` 를 바통이 바꾸지 않음 · 앞이 안 끝나도 시작을 막지 않음 · 판정은 서버 한 곳(D59).

### 12-1. 알림
- **열림**: `«앞»(담당)이 끝나 «이 업무»을 시작할 수 있어요`. **끝낸 사람 = 다음 담당이어도 보낸다**(결정 J 를 바꿈). 앞이 여럿이면 마지막 하나 때 1통.
- **완료 취소**: 다음은 다시 «잠김», **알림 없음**(옛 «되돌림» 알림 삭제).
- **완료 → 취소 → 다시 완료**: 같은 사람에게 또 알리지 않는다. 장부(`task_baton_state`)를 지우지 않고 `relocked_at` 을 찍고 `notified_user_id` 로 누구에게 알렸는지 기억한다. 담당자가 바뀌었으면 새 담당자에게는 간다. 연결을 바꾸거나 앞이 취소·삭제되면 장부를 지운다(새 순서 = 새 알림).
  «열려 있나» = 줄 있음 **그리고** `relocked_at IS NULL`. 승자 판정은 INSERT IGNORE / 조건부 UPDATE 의 바뀐 줄 수.
- **끝낸 사람에게 한 줄**: 알림이 실제로 간 뒤 `events.tellFinisher` 가 그 사람 소켓 방에 `task:baton_handoff` → `BatonHandoffBar`(전역 한 곳). 완료하는 길마다 화면을 고치지 않는다.

### 12-2. 놓치지 않게
- **확인할 일**(`services/todo/batonBucket.js`): `baton_ready`(내 차례 · 시작/완료하면 내려감) · `baton_next_waiting`(내 업무를 다음 사람이 기다림 — 시작일, 없으면 마감일이 3일 안이거나 지남). type `task` 라 배지·`get_attention_items` 가 같은 식으로 센다. **한 업무 한 줄** — 이미 다른 까닭으로 올라와 있으면 그 줄 설명에 덧붙인다.
- **딱지**: `잠김 · 앞 업무 이름` / `시작 가능` / `순서 어긋남 · 까닭`. 앞 업무 이름(`baton_blocker`)은 볼 수 있는 사람에게만 — 실시간 방송에는 싣지 않는다.
- **흐름 줄**: 바로 앞·다음 칸에 «앞»·«다음» 글자, 칸마다 담당 · 상태.

### 12-3. 어긋남의 까닭과 푸는 단추 — `state.judge` · `services/taskBaton/fix.js`
| 까닭 | 판정 | 단추 |
|---|---|---|
| `prev_not_closed` | 안 끝난 앞이 **모두** 진행률 100 인데 시작 전/대기/진행 중 — 시작일 전이라도 어긋남 | 앞 담당에게 [완료 부탁 보내기] |
| `started_early` | 앞이 안 끝났는데 이 업무가 시작됨 | [시작 전으로 되돌리기](진행 중일 때) + 완료 부탁 |
| `start_passed` | 시작일(없으면 마감일)이 오늘이거나 지남 | [시작일 미루기] — 앞 마감 다음 날 제안(지났으면 내일) · 마감도 같은 폭 + 완료 부탁 |

- 보류 중인 다음 업무는 어긋남이 아니라 «잠김». 말로만 «끝났다» 고 한 것은 자료로 알 수 없어, 완료 부탁을 세 까닭 모두에 보조 단추로 둔다.
- 완료 부탁은 연결당 하루 한 번(`task_baton_links.nudged_at` 조건부 UPDATE) · 다음/앞 업무 상태를 바꿀 수 있는 사람만 · 알림이 안 갔으면 막지 않는다.
- 주소: `GET /api/tasks/baton/slips?project_id=` · `POST /api/tasks/:id/baton/fix`. 프로젝트 업무 탭 띠 `BatonSlipBand` — 상세와 같은 카드 `BatonSlipFix`.

### 12-4. AI 도구
- `change_task_status`(MEDIUM · state · tasks:write) — not_started/in_progress/waiting. 공용 행동 `services/actions/task_status_actions.changeStatus`(화면 되돌리기 단추와 같은 문). 완료·취소됨 = `task_closed`, 확인 중·승인완료·외부컨펌 = `task_in_review` 로 거절. AI 가 «진행 중» 으로 바꿔도 집중 타이머는 켜지 않는다.
- `search_tasks`·`get_task.sequence` 에 `sequence_reason`(어긋날 때만 한 줄).

### 12-5. 검증
`dev-backend/scripts/check-task-baton.js`(실 HTTP·알림 수·동시 부탁·AI 도구) · `scripts/e2e/run.js --suite baton`(3폭).
롤백: 새 칸 3개는 NULL 허용이라 그대로 두고 코드만 되돌린다(옛 코드는 장부 줄이 있으면 «열림» 으로 보므로 되돌린 직후 `DELETE FROM task_baton_state WHERE relocked_at IS NOT NULL`).
