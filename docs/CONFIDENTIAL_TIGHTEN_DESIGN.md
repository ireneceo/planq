# 보안등급 좁히기 — «일반 밖은 팀 밖 어디에도 안 나간다» 설계 (2026-12-01)

> Irene 결정(2026-12-01, «권고대로» · 묶음 가): 기밀 등급을 «팀 밖 어디에도 안 나감» 으로 더 좁힌다.
> [Fable] 판정 조건 변경 설계. 구현 전 문서 — 코드 줄 번호는 HEAD `755771c29` 기준(고치는 방은 `git log 755771c29..HEAD` 부터 확인).
> 이 문서가 `docs/TASK_SECURITY_LEVEL_DESIGN.md` §2.4(«보안등급은 읽기 축이 아니다») 를 **고객·게스트에 한해 뒤집는다.** 멤버에게는 그대로 읽기 축이 아니다.

## 0. 한 줄 요약 — 무엇이 바뀌나

| # | 결정 | 판정 |
|---|---|---|
| ① | 고객(Client)·게스트는 앱 안에서도 일반 밖(internal·confidential) 문서·업무·Document 를 못 본다 | 술어 한 벌 `access_scope.clientLevelOpen` — 관계로 닿는 축에만 건다. **자리 표시(잠긴 행·건수)도 없다** |
| ①-예외 | 이름 박힌 고객(업무 작성·담당·요청·컨펌자) · 자기가 쓴 문서 | **본다**(명시적으로 그 사람을 지정한 행위 = ② 서명과 같은 논리). 화면이 경고한다 |
| ② | 서명 요청은 막지 않고 경고 | `SignOutboundScope.tsx` 에 경고 한 줄. 서명자는 **서명 링크로만** 본문을 본다(앱 안 예외 없음) |
| ③ | 개인 내보내기·옮기기에서 기밀은 대표·관리자만 | `export.collectSelf` 한 곳. **internal 은 멤버도 포함**(현행 일괄 다운로드와 같은 선) |
| ④ | 앱 안 Cue(내부 화면) 그대로 | 변경 없음. 단 **고객 대화방으로 나가는 답변**(audience `client_facing`)의 업무 재료는 ① 을 따른다 |
| ⑤ | 공개 링크를 열 때도 등급 재검사 | `shareOpenable.shareOpenReason` 에 등급 규칙(값이 없으면 닫는다). 서명 링크(`/sign/:token`)는 제외 |

---

## 1. 고객 술어 — 한 곳

### 1.1 함수 (모두 `dev-backend/middleware/access_scope.js`)

```
// 고객·게스트에게 «관계로» 열어도 되는 등급인가 — 일반만. 칸을 안 실은 행(undefined)은 닫는다(fail-closed · vlevel 과 같은 규칙).
function clientLevelOpen(row)        // row.security_level === undefined → false · (null|'general') → true · 그 외 false
const CLIENT_LEVEL_WHERE = { security_level: 'general' }   // 목록용 같은 술어(세 표 모두 NOT NULL DEFAULT 'general' — 구현 방이 모델로 확인)
```

- 파일(`clientFileReadable` :877 · `clientFileListWhere` :893)·Q info(`canClientReadKb` :1082 · `kbClientReadableWhere` :1096)의 `security_level` 비교도 **이 함수/상수로 바꾼다**(동작 불변 — 다섯 자료가 같은 한 줄을 쓰게).
- 등급 비교(`!== 'general'`)를 라우트에 새로 쓰지 않는다. 가드: `guard-invariants` 에 «access_scope·shareOpenable·securityLevel 밖에서 고객 분기 안의 `security_level` 직접 비교 증가 금지» 래칫 1건(기존 guest_project·guestPost 는 아래 표대로 함수로 교체 후 베이스라인).

### 1.2 술어를 거는 자리 (네 군데 고치면 나머지 문은 상속한다)

| 자료 | 고칠 함수 | 지금 | 바꿀 것 |
|---|---|---|---|
| 업무 | `taskOpenToRelation` :381 · `taskRelationOpenWhere` :389 | vlevel 만(L3·L4·프로젝트 L2) | **∧ `clientLevelOpen`** / `Op.and` 에 `CLIENT_LEVEL_WHERE` 추가. 이 둘이 `canAccessTask` ③(:447) · `taskListWhere` 고객 분기(:491) · `clientTaskVisibleWhere`(:496) · `projectRoom.emitProject`(:46) · `guest_project.js:49` 에 그대로 흐른다 |
| 문서(posts) | `canAccessPost` :804 · `postListWhere` :783 | L1 만 뺌 | 고객 분기에 `post.author_id === userId ∨ clientLevelOpen(post)` / `Op.and` 에 `{ [Op.or]: [CLIENT_LEVEL_WHERE, { author_id: userId }] }` |
| Document(docs) | 새 `canClientReadDocument(scope, doc)` · `clientDocumentWhere(scope)` (access_scope) | `routes/docs.js` 네 곳에 손으로 쓴 분기 | 기존 조건(client_id ∨ 프로젝트 고객) **∧ `clientLevelOpen(doc)`**. 네 곳(:238 목록 · :565 상세 · :599 PDF · :618 DOCX)이 이 두 함수만 부른다 |
| 실시간 개인 방 | `services/taskRoom.viewerIds` :30 | 프로젝트 L2·대화 참여 고객을 청중에 넣음(:50~62) | 등급이 일반 밖이면 **관계 고객(프로젝트 고객·대화 참여 비멤버)은 넣지 않는다**(이름 박힌 사람은 `namedTaskUserIds` 로 이미 들어 있다) |

주석도 같이 고친다: `access_scope.js:367`(«읽기 축이 아니다» → «멤버에게는 읽기 축이 아니다. 고객·게스트는 clientLevelOpen») · `utils/taskClientView.js:44`(«고객은 일반 업무만, 또는 관계자로서 받는다» — 이제 사실) · `services/securityLevel.js` 머리말 · `.claude/rules/security-detail.md` 규칙 4 · `docs/TASK_SECURITY_LEVEL_DESIGN.md` §2.4.

### 1.3 고객이 닿는 문 전수 — 무엇이 걸리나

**A. 위 네 군데를 고치면 저절로 걸리는 문(코드 수정 없음 — 검증에서 실호출로 확인)**

| 문 | 파일:줄 | 타는 술어 |
|---|---|---|
| 업무 목록 | `routes/tasks.js:1063`(+고객 직렬화 :1115) · :507 · :546 · :2359 · :2984 | `taskListWhere` |
| 업무 상세·수정·복사·연결 | `routes/tasks.js:259·1238·1811·1835·1919·2018(+:2089)·2254·2288·2687·2722·2801·2858·2884` | `canAccessTask` |
| 프로젝트 업무 목록·캔버스·타임라인·보고서 | `routes/projects.js:68(taskVisAnd)·2186·2392·2588·2672·3006(+:3029 고객 직렬화)·3170·3444(+:3494)·3372·3846` | `taskListWhere`/`canAccessTask` |
| 업무 첨부·연결 문서 | `routes/task_attachments.js:58·374·416·436` · 연결 문서 :293·:337 | `canAccessTask` · `canReadPost` |
| 업무 흐름(제출·컨펌)·결과물 | `routes/task_workflow.js:33·62` · `routes/task_deliverables.js:35·58·131·155` | `canAccessTask` |
| 업무 댓글·멘션 | `services/actions/task_actions.js:1134·1178` | `canAccessTask` |
| 업무 순서·드래그 아웃·일괄 내려받기 | `services/taskUserOrder.js:74` · `services/dragTarget.js:57` · `routes/files.js:1960` | `canAccessTask` |
| 통합 검색 | `services/searchScope.js:67` (문서는 :69 `postListWhereByLevel` — 고객은 자기 글만) | `taskListWhere` |
| 일정·업무 연결, 일정 첨부 문서 | `services/eventTaskLink.js:14·26` · `routes/calendar.js:117` · `services/eventAttachments.js:38` | `canAccessTask` · `canAccessPost` |
| 대화방 «진행 중 업무 수» | `services/convCare.js:193` | `taskListWhere` |
| 문서 목록 | `routes/posts.js:177·293` · `routes/project_files.js:226` | `postListWhere` |
| 문서 상세·서명본·복사·하위 문서·연결 문서 | `routes/posts.js:374·403·551·738·790` | `canReadPost` → `canAccessPost` |
| 문서 PDF·DOCX·첨부 내려받기 | `routes/posts.js:1702·1736·1760·1786` | `canReadPost` |
| 문서 댓글 | `routes/post_comments.js:24` · 알림 `services/actions/post_actions.js:451`(canReceive) | `canReadPost` |
| 서명 이미지·청구 조건·청구서 원문서 | `routes/signature_image.js:32` · `routes/post_billing_terms.js:34` · `routes/invoices.js:898·1275·1327` · `services/invoiceAttachments.js:59·124·179·214` | `canReadPost` |
| 파일 «어디에 쓰였나» | `services/fileUsage.js:121·126` | 둘 다 |
| 서명 진행 알림 받는 사람 | `services/notifyAudience.js:51` | `canReadPost` |
| 프로젝트 고객 방 실시간(업무 행) | `services/projectRoom.js:46` — 닫힌 업무는 `task:deleted` 신호만 | `taskOpenToRelation` |
| 프로젝트 고객 방 실시간(문서) | `services/projectRoom.js:32` `post:*` 는 신호만 → 화면이 다시 읽는다 | (재조회가 `canReadPost`) |
| 프로젝트 옮길 때 «고객에게 보이게/안 보이게 됨» 안내 | `services/actions/task_actions.js:466·467` | `canAccessTask` |

**B. 손으로 고쳐야 하는 문**

| 문 | 파일:줄 | 지금 | 바꿀 것 |
|---|---|---|---|
| Document 목록·상세·PDF·DOCX | `routes/docs.js:238·565·599·618` | client_id·프로젝트만 | §1.2 의 두 함수(없으면 403 → **404 로 통일**하지는 않는다 — 기존 403 유지) |
| Cue 고객 대화 답변 — 프로젝트 현황 업무 | `services/cue_context.js:229` (`getProjectSnapshot` — audience 인자 없음, 호출 :1413) | 마지막 발화자(직원) 권한의 업무 제목이 고객 방 답변 재료 | `audience` 를 받아 `client_facing` 이면 `Op.and` 에 `taskRelationOpenWhere()` 추가 |
| Cue 고객 대화 답변 — 업무 검색 | `services/cue_context.js:557` | 같음 | `!internal` 이면 `taskRelationOpenWhere()` 추가 |
| Cue 고객 대화 답변 — 업무 집계·임박 업무 | `services/cue_context.js:827·835` | 같음 | `!internal` 이면 `taskRelationOpenWhere()` 추가(건수도 보이는 집합으로) |
| 업무 실시간 — 이름 박힌 고객 | `services/taskRoom.js:86~116` | L3·L4 + 일반 밖이면 `emitProject` 가 고객 방 전체에 `task:deleted` → 이름 박힌 고객 화면에서도 사라짐 | 일반 밖 ∧ 이름 박힌 고객이 있으면: 고객 방 `task:deleted` 는 그 사람 `user:` 방을 `except`, 그 사람 `user:` 방에는 고객용 행(`serializeTaskForClient`). 판정 `namedTaskUserIds` ∩ 비멤버 |
| 게스트 프로젝트 문서 목록 | `routes/guest_project.js:155~175` (주석 :11·:86) | internal 은 **제목 보이고 잠김**, confidential 은 건수 | **일반만 싣는다. 잠긴 행·`lockedCount` 없앤다.** 근거: ① 이 게스트를 명시했고 제목도 «보는 것» 이다. 그 화면의 원래 논리(«로그인하면 볼 수 있어요 가 거짓이면 행을 두지 않는다» :84)로도 이제 로그인한 고객이 internal 을 못 여니 자리 표시가 거짓이 된다 |
| 게스트 문서·업무·파일 등급 비교 | `routes/guest_project.js:48·107·124·304` · `routes/guest.js:127·128` · `services/guestPost.js:28` | 손으로 쓴 `!== 'general'` | `clientLevelOpen`/`CLIENT_LEVEL_WHERE` 로 교체(동작 불변) |

**C. 확인만 하고 손대지 않는 것**

- **프로젝트 진행률(%)·단계** — 프로젝트의 속성이다(업무 제목·건수가 아님). 그대로. 단 «업무 N건·완료 N건» 처럼 **목록에서 나오는 수**는 보이는 집합으로 센다(위 A 의 목록 술어를 타는 곳은 이미 그렇다. 게스트 `guest.js:127` 가 선례).
- `routes/projects.js:2470·2513`(워크스트림 rollup) · `:769` 는 `role==='client'` 403/멤버 전용 — 고객이 닿지 않는다(확인함).
- **고객 홈**(`routes/client_home.js`) — 업무·문서 요약이 없다(Q info·예약만, 확인함).
- **고객 알림** — 업무 알림 받는 사람은 전부 이름 박힌 사람(`task_actions.js:1205~1223` · `tasks.js:1728~1771` · `taskTransition.js`)이라 §2 예외와 같은 집합. 문서 댓글 알림은 `canReceive`(`post_actions.js:451`)가 거른다. 새로 거를 곳 없음.
  이미 받은 옛 알림(제목 포함)은 지우지 않는다 — 눌러도 404(§3.1 화면 처리).
- **통합 검색의 문서** — 고객은 `postListWhereByLevel` 로 자기 글만 나온다(기존에도 프로젝트 문서가 검색에 안 나옴 — 이번 범위 밖).
- **행 입력(표 문서 `routes/records.js`)·설문 관리** — 멤버 전용(`assertMember`).
- **업무에 붙은 파일** — 파일 자신의 등급(`clientFileReadable`)이 따로 판정한다. 이름 박힌 고객이라도 기밀 **파일**은 못 받는다(현행 그대로).

---

## 2. 이름 박힌 고객 — 예외를 둔다 (결정)

> 2026-12-25 D98 — 이 예외는 **등급·범위** 축이다. 그 프로젝트에서 빠지거나 회사가 보관되면 이름이 박혀 있어도 닫힌다(`services/clientTaskReach`).

**원칙: 관계로 닿는 것은 닫고, 사람을 지정한 것은 연다 + 화면이 말한다.** ② (서명은 막지 않고 경고)와 같은 논리이고, 공개 범위(vlevel)가 이미 쓰는 «이름 박힌 사람은 범위와 무관하게 본다» 규칙과 같은 모양이다.

| 경우 | 결정 | 이유 |
|---|---|---|
| 고객이 **작성자**(created_by)인 업무 / 고객이 쓴 문서(author_id) | 본다 | 자기가 만든 것이다. 파일의 «올린 사람은 항상 본다»(`clientFileReadable` :879)와 같은 선 |
| 고객이 **요청자**(request_by_user_id) | 본다 | 팀이 그 고객 이름을 박았다. 닫으면 «내가 요청한 일이 사라졌다» 가 되고, 요청 알림은 계속 간다(알림과 화면이 갈린다) |
| 고객 **컨펌자**(task_reviewers.is_client) · 외부 파트너 **담당자**(assertAssignable) | 본다 | 컨펌·작업은 업무 흐름 생명선이다. 닫으면 `customer_confirm` 상태가 영영 안 풀린다 |
| 참조자(watchers) | 해당 없음 | 고객은 참조자가 될 수 없다 |
| **서명자** 고객의 계약서(기밀) | **서명 링크(`/sign/:token`)로만** 본다. 앱 안 문서 목록·상세에는 안 나온다 | 서명 링크는 그 사람 앞으로 발급된 문(OTP·동결본·서명 뒤에도 열림·PDF 받기)이다. 앱 안 예외는 «서명자 이메일 = 고객 계정» 이라는 새 신원 술어가 필요하고, 앱 안 문서는 동결본이 아니라 살아 있는 본문이다 — 넓히는 쪽은 나중에 한 줄로 할 수 있지만 샌 것은 못 되돌린다 |

- 코드: 업무는 **고칠 것 없음** — `canAccessTask` ①(:431 `isNamedOnTask`)·`taskParticipantOr`(:460)이 등급보다 먼저다. 그 순서를 유지한다(회귀 시험으로 고정).
- 이름 박힌 고객이 보는 모양은 지금과 같다 — `serializeTaskForClient`(shared 댓글만·내부 칸 없음·`security_level` 칸 없음).
- **영향(보고에 꼭 실을 것)**: 계약서를 internal·confidential 로 둔 워크스페이스는 고객이 앱 안 프로젝트 문서 탭에서 그 계약서를 더는 못 본다(dev ws 6: 4건 전부 서명 요청이 걸린 문서). 고객에게 남는 문은 서명 메일의 링크다. 운영 건수는 §4 Q1 `with_signature`. Irene 이 «서명한 고객은 앱 안에서도 보게» 를 원하면 `canAccessPost` 고객 분기에 «이 문서의 서명 요청(sent·viewed·signed) 서명자 이메일 = 내 계정 이메일 ∧ 프로젝트 고객» 한 줄을 더하는 별도 건으로 한다.

---

## 3. 등급을 바꿀 때

### 3.1 고객 쪽에서 일어나는 일
- **올릴 때(일반 → 내부·기밀)**: 고객에게 알림을 보내지 않는다(감춘 것을 감췄다고 알리는 것은 우리 쪽 사정 — 삭제 메시지 정책과 같다).
  - 문서: `routes/posts.js:1568` `broadcastPost(…, 'post:updated')` 가 고객 방에 신호를 이미 보낸다 → 고객 화면이 다시 읽고 목록에서 뺀다.
  - 업무: `emitTask` → `emitProject` 가 고객 방에 `task:deleted` 신호(§1.2 를 고치면 저절로). 방송 행이 `security_level` 을 싣는지 확인한다(`services/taskBroadcast.js` — 안 실으면 fail-closed 로 일반 업무까지 고객 화면에서 사라진다. 양성 대조군 V-P3).
  - Document: `routes/docs.js:787` 등급 변경 뒤 방송이 없다 — 고객 화면은 다음 조회에 빠진다(운영 0행 · 방송 추가 안 함).
  - **열려 있던 고객 화면**: 재조회가 404/403 이면 상세(드로어·페이지)를 닫고 «이 문서(업무)는 더 이상 볼 수 없습니다» 를 그 자리에 보인다(토스트 금지 · 빈 화면 금지). 옛 알림을 눌러 들어온 경우도 같은 문구. 구현 방이 문서 상세·업무 상세 두 화면의 기존 404 처리를 먼저 확인하고, 이미 있으면 문구만 맞춘다.
- **내릴 때(내부·기밀 → 일반)**: 이제 이 방향이 **고객에게 새로 보이게 하는 행위**다. 서버가 한 번 되묻는다.
  - 문서 `PUT /api/posts/:id/security-level` · 업무 `services/taskVisibility.normalizeVisibilityPatch` 경유 PUT · Document `PUT /api/docs/documents/:id/security-level`:
    일반으로 내리는데 새로 보게 되는 고객 계정이 1명 이상이고 본문에 `confirm_client_exposure: true` 가 없으면 **409 `client_exposure_confirm`** + `{ clients: [{ name, company }] , count }`.
    (선례: 대화방 자동 참여 켜기의 명단 확인 409 — `PUT /api/conversations/:biz/:id/auto-join`.)
  - 새로 보게 되는 고객 = 전·후를 **같은 술어**로 잰 차(`task_actions.clientVisibilityDelta` :450 의 방식 — 문서는 프로젝트 고객 계정에 `canAccessPost` 전·후). 손으로 «프로젝트 고객 수» 를 세지 않는다.
  - 화면: `ConfirmDialog` — 문구 §7. AI 에이전트 도구는 등급을 못 바꾼다(입력 칸 없음 — 그대로).

### 3.2 멤버 화면이 말해야 하는 것
- **등급을 올렸을 때**: 응답에 `client_hidden: n`(전·후 차로 잰, 못 보게 된 고객 계정 수)을 싣고, 등급 선택 옆에 한 줄 «프로젝트 고객 n명에게 더 이상 보이지 않습니다». 0 이면 안 그린다. 되묻지 않는다(보호 방향 · 되돌릴 수 있음).
- **업무 등급이 일반 밖 ∧ 이름 박힌 고객이 있을 때**(올리는 순간 + 상세를 열어 둔 동안 계속): 등급 선택 아래 한 줄 «고객 {{names}} 님은 요청자·컨펌자·담당자라 이 업무를 계속 봅니다». 서버가 상세 응답에 `named_clients: [{ user_id, name, role }]` 를 싣는다(멤버 응답에만).
- **일반 밖 업무에 고객을 요청자·컨펌자·담당자로 넣을 때**: `ConfirmDialog` «{{level}} 업무입니다 — {{name}} 님(고객)에게 제목·본문·공유 댓글이 보입니다». 서버는 막지 않는다(② 와 같은 선). 확인 없이 API 로 넣어도 거절하지 않는다 — 화면 책임.
- 위치: 업무 `components/QTask/TaskDetailDrawer.tsx`(등급 `PlanQSelect`) · `TaskCreateForm.tsx` · 문서 `components/Docs/PostsPage.tsx` 의 등급 선택 · 공용 `components/Common/VisibilityChangeModal.tsx` 는 건드리지 않는다(공개 범위 축).

---

## 4. 기존 데이터 영향 — 배포 전 읽기 전용 점검

운영 DB 에서 **SELECT 만**. dev 실측(2026-12-01): Q1 = ws 6 internal 4건(전부 서명 요청 있음) · Q2 = ws 6 internal 2건(이름 박힌 고객 0) · Q3 = 0 · Q4 = files 43(나머지 0) · Q5 = ws 6 파일 7건.

```sql
-- Q1. 고객 화면에서 사라지는 문서(프로젝트 고객 계정이 있는 프로젝트의 일반 밖 발행 문서 · 고객 본인 글 제외)
SELECT p.business_id, p.security_level, COUNT(*) AS n,
       SUM(EXISTS(SELECT 1 FROM signature_requests s WHERE s.entity_type='post' AND s.entity_id=p.id)) AS with_signature
FROM posts p
WHERE p.deleted_at IS NULL AND p.status='published' AND p.security_level <> 'general'
  AND (p.vlevel IS NULL OR p.vlevel <> 'L1')
  AND EXISTS (SELECT 1 FROM project_clients pc WHERE pc.project_id = p.project_id
              AND pc.contact_user_id IS NOT NULL AND pc.contact_user_id <> p.author_id)
GROUP BY p.business_id, p.security_level;

-- Q2. 고객 화면에서 사라지는 업무(관계로 닿던 일반 밖 업무) · named_client_keeps = 이름 박힌 고객이 있어 그 사람에겐 남는 수
SELECT t.business_id, t.security_level, COUNT(*) AS n,
       SUM(EXISTS(SELECT 1 FROM business_members bm WHERE bm.business_id=t.business_id AND bm.role='client'
                  AND bm.user_id IN (t.assignee_id, t.created_by, t.request_by_user_id))
        OR EXISTS(SELECT 1 FROM task_reviewers r WHERE r.task_id=t.id AND r.is_client=1)) AS named_client_keeps
FROM tasks t
WHERE t.security_level <> 'general'
  AND (t.vlevel IN ('L3','L4') OR (t.vlevel='L2' AND (t.target_member_ids IS NULL OR JSON_LENGTH(t.target_member_ids)=0)))
  AND ( EXISTS (SELECT 1 FROM project_clients pc WHERE pc.project_id = t.project_id AND pc.contact_user_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM conversation_participants cp WHERE cp.conversation_id = t.conversation_id AND cp.role='client') )
GROUP BY t.business_id, t.security_level;

-- Q3. 고객 화면에서 사라지는 Document(옛 표 — 운영 0행 예상)
SELECT d.business_id, d.security_level, COUNT(*) AS n FROM documents d
WHERE d.archived_at IS NULL AND d.security_level <> 'general'
  AND ( d.client_id IN (SELECT id FROM clients WHERE user_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM project_clients pc WHERE pc.project_id = d.project_id AND pc.contact_user_id IS NOT NULL) )
GROUP BY d.business_id, d.security_level;

-- Q4. ⑤ 로 닫히는 살아 있는 공개 링크(토큰이 남은 일반 밖 자료)
SELECT 'posts' AS t, COUNT(*) AS n FROM posts WHERE share_token IS NOT NULL AND security_level <> 'general'
UNION ALL SELECT 'files', COUNT(*) FROM files WHERE share_token IS NOT NULL AND security_level <> 'general' AND deleted_at IS NULL
UNION ALL SELECT 'kb_documents', COUNT(*) FROM kb_documents WHERE share_token IS NOT NULL AND security_level <> 'general'
UNION ALL SELECT 'documents', COUNT(*) FROM documents WHERE share_token IS NOT NULL AND security_level <> 'general'
UNION ALL SELECT 'tasks', COUNT(*) FROM tasks WHERE share_token IS NOT NULL AND security_level <> 'general';

-- Q5. ③ 으로 멤버의 개인 내보내기·옮기기에서 빠지는 기밀 자료
SELECT 'files' AS t, f.business_id, COUNT(*) AS n FROM files f
  JOIN business_members bm ON bm.business_id=f.business_id AND bm.user_id=f.uploader_id AND bm.role='member' AND bm.removed_at IS NULL
WHERE f.deleted_at IS NULL AND f.security_level='confidential' AND (f.visibility='L1' OR f.vlevel='L1') GROUP BY f.business_id
UNION ALL SELECT 'posts', p.business_id, COUNT(*) FROM posts p
  JOIN business_members bm ON bm.business_id=p.business_id AND bm.user_id=p.author_id AND bm.role='member' AND bm.removed_at IS NULL
WHERE p.deleted_at IS NULL AND p.security_level='confidential' AND (p.status='draft' OR p.vlevel='L1') GROUP BY p.business_id;
```

- 스키마 변경·백필 **없음**. 마이그레이션 슬롯 불필요.
- Q1·Q2 가 0 이 아니면 배포 보고에 워크스페이스별 수를 그대로 싣는다(고객이 «문서가 없어졌다» 고 물을 수 있다 — 되살리는 길은 그 문서를 일반으로 내리는 것).
- **Q4 files 는 dev 에서 43건이 나왔다.** 파일은 등급을 올리면 토큰을 끊는데(`files.js:1258`) 남아 있다 — 구현 방이 **먼저 원인을 본다**(등급을 올린 뒤 발급됐는지 · 시험 데이터인지 · `share_token` 을 쓰는 다른 문인지). 운영에서 0 이 아니면 그 링크들은 배포 순간 닫힌다(의도한 결과). 토큰은 지우지 않는다(열 때 본다 — 등급을 되돌리면 살아나는 것은 §6 의 한계로 적는다).

---

## 5. ③ 내보내기·옮기기

**결정: internal 은 멤버도 포함한다. confidential 만 대표·관리자(·플랫폼 관리자).**
이유 — ① 등급의 정의가 한 벌이다(`services/securityLevel.js` 머리말: internal = 외부 공유 차단 / confidential = + 일괄 내보내기 관리자만). `files.js:1925` 일괄 다운로드와 다른 선을 두면 «같은 자료가 한 문에서는 나오고 다른 문에서는 안 나온다». ② 대상이 **본인이 쓴 개인 자산**(자기 L1 파일 · 자기 초안/L1 글)뿐이다 — internal 은 «밖에 링크로 내보내지 않는다» 이지 «쓴 사람이 못 가진다» 가 아니다. ③ Irene 의 이번 결정 제목도 «기밀» 을 좁히는 것이다.

| 지점 | 파일:줄 | 바꿀 것 |
|---|---|---|
| 판정 한 곳 | `services/securityLevel.js` 에 `canExportConfidential(scope)` = owner ∨ admin ∨ platform_admin | `routes/files.js:1907` 의 지역 변수도 이 함수로(동작 불변) |
| 수집 한 곳 | `routes/export.js:55 collectSelf(businessId, userId)` | `collectSelf(businessId, userId, scope)` → `{ files, docs, confidentialSkipped }`. 권한 없으면 `security_level='confidential'` 행을 빼고 수를 센다. **호출부 다섯이 전부 이 함수라 다른 곳은 안 고친다** |
| 미리보기 | `export.js:127` (`summarize` :114) | 응답에 `confidential_skipped`. 기존 `confidential_count` 는 «포함된 기밀 수»(멤버면 0) |
| 바로 받기 zip | `export.js:138` | 전부 빠져 0건이면 403 `confidential_export_admin_only`(files.js :1972 와 같은 코드) · 일부면 헤더 `X-Confidential-Skipped`(같은 헤더) · 감사 `data.export.self` 에 수 |
| 바로 옮기기 | `export.js:238` | 응답 `confidential_skipped` · 감사 `data.transfer.self` 에 수 |
| 비동기 옮기기 | `services/exportJobWorker.js:255 processTransfer` | **작업이 도는 시점**의 `getUserScope(job.user_id, job.business_id)` 로 판정(요청 때 관리자였다가 강등된 경우 — `canHoldWorkspaceExport` :377 과 같은 이유). `mode='move'` 여도 빠진 기밀 원본은 **지우지 않는다**. `result.confidential_skipped` |
| 비동기 내보내기 | `exportJobWorker.js:409 processExport` | 같음. manifest 에 `confidential_skipped` |
| 끝 알림 | `exportJobWorker.js:461 notifyDone` | 0 보다 크면 본문 끝에 «기밀 자료 n건은 대표·관리자만 내보낼 수 있어 빠졌습니다» |
| 화면 | `dev-frontend/src/pages/Settings/DataExportSettings.tsx` · `services/export.ts` | 미리보기·결과에 같은 문구(§7). 버튼을 누르기 전에 미리보기에서 보인다 |

- Q Note 세션(`include_qnote`)은 등급 칸이 없다 — 그대로.
- 워크스페이스 백업(`export.js:155·178`)은 이미 대표·관리자 전용 — 그대로.
- 옮긴 사본은 등급을 승계한다(`security_level: f.security_level` — 지금 그대로).

---

## 6. ⑤ 공개 링크를 열 때 등급 재검사

### 6.1 `shareOpenReason` 이 등급을 일부러 뺀 이유(확인) 와 처리
`services/shareOpenable.js:15~18` — «보안등급은 "밖으로 내보내도 되는가" 라는 다른 축이고, 공개 라우트는 토큰을 가진 사람에게 이미 열기로 한 것. 카드 쪽만 그 축을 추가로 본다(`cardResolver.js:68` 이 `blocksExternalShare` 를 **먼저** 보고 `security_blocked` 를 낸다)». 즉 그때의 전제는 «등급을 올리면 토큰을 끊으니 열 때는 볼 필요가 없다» 였다.
그 전제가 약하다 — 토큰을 안 끊고 등급이 바뀌는 길이 있다(상속 `posts.js:692` · 옮기기 승계 · 스크립트·수동 수정 · dev 파일 43건). **등급 규칙을 `shareOpenReason` 안으로 넣는다.** 카드는 이미 같은 값을 먼저 보므로 «열어보기 를 그렸는데 404» 는 생기지 않는다(카드 state `security_blocked` 와 공개 404 가 같은 술어가 된다 — 이 함수의 원래 목적에 맞다).

```
// shareOpenable.js
const LEVELED = new Set(['post', 'file', 'kb_document', 'document', 'task']);
function shareOpenReason(kind, entity) {
  … 기존 missing/deleted/no_token/expired …
  if (LEVELED.has(kind)) {
    if (entity.security_level === undefined) return 'security_blocked';   // 칸을 안 읽었으면 닫는다 — attributes 로 좁힌 조회가 조용히 통과하지 않게
    if (blocksExternalShare(entity)) return 'security_blocked';
  }
  … OPEN_RULES …
}
```

- 응답은 **404 `not_found`**(존재 은닉 — 업무 공개 `tasks.js:2745` · 공개 이미지 `files.js:303` 과 같다). 410 이 아니다.
- `invoice`·`calendar_event` 는 등급 칸이 없다 — 대상 아님.
- 기존 호출부 중 `attributes` 로 좁혀 읽는 곳은 `security_level` 을 같이 읽어야 한다(안 읽으면 fail-closed 로 **일반 문서 링크가 404** — 양성 대조군 V-P5 가 잡는다): `posts.js:1945`(첨부 다운로드 attributes) · `services/imageCtx.js:80` · `services/postLinkedPublic.js:17` · `services/taskPublicShare.js:72` · `services/invoiceAttachments.js:40`.

### 6.2 재검사 지점

| 공개 문 | 파일:줄 | 지금 | 바꿀 것 |
|---|---|---|---|
| 문서 본문·PDF·첨부 | `routes/posts.js:1831(:1848) · 1799(:1809) · 1943(:1956)` | `shareOpenReason('post')` — 등급 안 봄 | 함수가 바뀌어 상속. :1945 attributes 에 `security_level` 추가. `why` 가 `expired` 가 아니면 404 인 기존 분기 그대로 |
| 문서 공개 «로그인했으면 앱으로» | `routes/posts.js:1925` auth-check | 만료만 | `shareOpenReason` 로 같이(닫힌 링크가 앱 주소를 알려 주지 않게) |
| Q info 본문·PDF | `routes/kb.js:1563(attributes :1572) · 1615(:1622)` · auth-check :1655 | 만료·비밀번호만 | attributes 에 `security_level`·`share_token` 추가 → `shareOpenReason('kb_document', doc)` 이 `security_blocked` 면 404 |
| Q info 묶음 | `routes/kb.js:1759` | 이미 `security_level:'general'` (:1771·:1780) | 그대로 |
| Document 본문·PDF | `routes/docs.js:833 · 883` | 만료만. **:847 은 열람 시각을 먼저 쓴다** | `shareOpenReason('document', doc)` 를 **`viewed_at` 갱신보다 앞에** — 닫힌 링크가 «열람» 을 남기지 않게 |
| 파일 메타·다운로드·옛 다운로드 | `routes/files.js:169(attributes :178) · 234 · 343` · auth-check :217 | 만료·비밀번호만 | attributes 에 `security_level`·`share_token`·`deleted_at` 추가 → `shareOpenReason('file', file)` |
| 공개 이미지 | `routes/files.js:303` | 이미 등급 봄 | 그대로 |
| 업무 본문·첨부 | `routes/tasks.js:2745 · 2818` | where 에 `security_level:'general'` | 그대로(같은 뜻). 손대지 않는다 |
| 폴더 링크 | `services/folderShare` (`folderLinkExcludeReason` — 파일마다 등급) | 이미 봄 | 그대로 |
| 설문 | `services/survey.js:87` | 이미 봄 | 그대로 |
| OG 미리보기 — 문서 | `middleware/ogMeta.js:133`(attributes :135) | 만료·비밀번호만 | attributes 에 `security_level`·`share_token`·`deleted_at` → `shareOpenReason('post')` 가 null 이 아니면 `null`(기본 OG — 제목 0) |
| OG — Document·업무·파일·Q info | `ogMeta.js:216 · 220 · 226 · 245` | 등급 안 봄(업무는 API 는 막는데 **미리보기는 제목·설명이 나간다**) | 각 조회에 `security_level` 을 읽고 같은 함수. 닫히면 `null` |
| OG 이미지 | `routes/share_og.js:29` · `services/ogSources.js:72` | 파일은 이미 봄 | 그대로 |
| **서명 링크** | `routes/signature_public.js:20·125·167·202` | 등급 안 봄 | **대상 아님(§6.3)** |

- 가드: `scripts/health-check.js` 에 «공개 문 등급» 검사 1건 — 표의 공개 주소 각각을 «일반 = 200 / 등급만 internal 로 바꾼 같은 토큰 = 404» 로 실호출(시험 데이터 `[확인용]`, 토큰은 DB 에 남긴 채 등급만 바꾼 행). 새 공개 라우터를 만들면 이 목록에 한 줄(`workspaceAliveParam` 규칙과 같은 자리에 적는다).
- 한계(적어 둔다): 토큰을 지우지 않으므로 등급을 일반으로 되돌리면 옛 링크가 다시 열린다. 등급 변경 라우트는 지금처럼 토큰을 끊으므로(posts :1553 · files :1258 · docs :799 · kb · taskVisibility) 정상 경로에서는 일어나지 않는다. 방어선은 «끊기를 빠뜨린 길» 용이다.

### 6.3 서명 공개 화면은 등급과 무관하다
`/sign/:token` 은 공유 링크가 아니라 **그 서명자 한 사람 앞으로 발급된 요청**(서명자 이메일·OTP·동결본 `content_snapshot`)이다. ② 가 «막지 않는다» 이므로 본문·PDF(:20 · :202)는 등급을 보지 않는다 — 여기에 재검사를 넣으면 ② 와 충돌한다.
단 **딸려 가는 것**은 지금처럼 일반만: 첨부(`signatureCore.planOutboundScope` :283)·연결 문서(:303)는 `included = general` 로 동결되고 하위 주소(:125 · :167)가 그 동결 목록만 연다 — 바꾸지 않는다.
보낸 뒤 문서 등급을 올려도 이미 나간 서명 링크는 열린다(동결본). 닫으려면 요청을 취소한다(기존 기능).

---

## 7. ② 경고 위치와 문구 · 그 밖의 문구 (ko / en)

**위치**: `dev-frontend/src/components/Docs/SignOutboundScope.tsx` — 서명 요청 창(`PostSignatureModal.tsx:492`)이 이미 «받는 분에게 함께 공개되는 것» 을 말하는 자리. prop `securityLevel?: string | null` 을 더해(`post.security_level` 전달) `floorNote` 와 같은 모양의 한 줄을 **맨 위**에 그린다(`data-testid="sign-level-warning"`). 일반이면 안 그린다. 보내기 버튼은 막지 않는다. 네임스페이스 `qdocs`.

| 키 | ko | en |
|---|---|---|
| `qdocs:sign.level.warn` | {{level}} 문서입니다 — 서명자에게 본문이 보입니다. | This is a {{level}} document — signers will see its full text. |
| `qdocs:sign.level.attach` | 첨부·연결 문서 중 내부·기밀 등급은 보내지 않습니다. | Attachments and linked documents marked Internal or Confidential are not sent. |
| `qdocs:sign.floor.projectRestricted` | 서명·확인 요청을 보내면 이 문서는 «나만 보기» 로 둘 수 없습니다. 보내는 순간 프로젝트 멤버에게 보입니다. (보안등급 때문에 프로젝트 고객에게는 보이지 않습니다.) | A document with a signature request can't stay "Only me". Once sent, project members can see it. (Project clients can't, because of its security level.) |

- `{{level}}` = `useSecurityLevelLabel`(«내부»/«기밀» · Internal/Confidential). Irene 원문 «기밀 문서 — 서명자에게 본문이 보입니다» 를 internal 에도 쓰기 위해 등급 이름을 끼운다.
- `sign.level.attach` 는 기존 `sign.scope.held`(빠지는 것 이름 나열)가 안 그려질 때(빠지는 것이 없을 때)는 생략.
- **기존 문구 수정**: `sign.floor.project`(«…프로젝트 멤버와 그 프로젝트 고객에게 보입니다», SignOutboundScope :28)는 등급이 일반 밖이면 거짓이 된다 → 일반 밖일 때 `sign.floor.projectRestricted` 로 바꿔 그린다.

| 키 | ko | en |
|---|---|---|
| `common:security.clientHidden` | 프로젝트 고객 {{count}}명에게 더 이상 보이지 않습니다. | {{count}} project client(s) can no longer see this. |
| `common:security.exposeConfirm.title` | 고객에게 보이게 됩니다 | Clients will be able to see this |
| `common:security.exposeConfirm.body` | 보안등급을 일반으로 내리면 {{names}} 님({{count}}명)이 이 항목을 볼 수 있습니다. 내릴까요? | Lowering the security level to General lets {{names}} ({{count}}) see this item. Lower it? |
| `qtask:security.namedClientKeeps` | 고객 {{names}} 님은 요청자·컨펌자·담당자라 이 업무를 계속 봅니다. | {{names}} (client) is a requester, reviewer, or assignee and can still see this task. |
| `qtask:security.nameClientConfirm.title` | {{level}} 업무에 고객을 지정합니다 | Adding a client to a {{level}} task |
| `qtask:security.nameClientConfirm.body` | {{name}} 님(고객)에게 이 업무의 제목·본문·공유 댓글이 보입니다. 지정할까요? | {{name}} (client) will see this task's title, description, and shared comments. Add them? |
| `common:access.goneDoc` | 이 문서는 더 이상 볼 수 없습니다. | You can no longer view this document. |
| `common:access.goneTask` | 이 업무는 더 이상 볼 수 없습니다. | You can no longer view this task. |
| `settings:export.confidentialSkipped` | 기밀 자료 {{count}}건은 대표·관리자만 내보낼 수 있어 빠졌습니다. | {{count}} confidential item(s) were left out — only the owner or admins can export them. |
| `settings:export.confidentialOnly` | 내보낼 수 있는 자료가 없습니다. 기밀 자료는 대표·관리자만 내보낼 수 있습니다. | Nothing to export. Confidential items can only be exported by the owner or admins. |

(네임스페이스 이름은 구현 방이 그 화면이 실제 쓰는 것으로 맞춘다 — `settings` 가 없으면 DataExportSettings 가 쓰는 것. 키를 새 네임스페이스에 만들면 `i18n.ts` `ns` 등록.) 서버 `notifyDone` 본문은 기존 문장과 같은 언어 규칙으로 한 문장 덧붙인다.

---

## 8. 검증 계획

시험 계정: `client@test.planq.kr`(최고객 · ws 6) · `member1@test.planq.kr` · `owner@test.planq.kr`. 포트 3003 실호출. 시험 행은 `[확인용]` 접두, ws 6 의 «고객이 참여한 프로젝트»(P) 안에 만든다. 실데이터 위에 만들지 않는다.
새 e2e 묶음 `--suite clientlevel` + health-check «공개 문 등급»(§6.2). **자체 검증은 폰·태블릿·데스크탑 화면 세 축**(경고·확인 창·사라짐 문구).

### 8.1 준비 행 (owner 로 생성)
`D_gen`·`D_int`·`D_conf` 문서(P, L3, published) · `T_gen`·`T_int`·`T_conf` 업무(P, L3) · `T_named`(P, confidential, 컨펌자 = 최고객) · `T_req`(P, internal, 요청자 = 최고객) · `X_int` Document(P, internal) · 각 일반 자료의 공개 링크(문서·Q info·Document·파일·업무).

### 8.2 고객(client@test) 실호출 — 음성(막혀야 함)
| # | 호출 | 기대 |
|---|---|---|
| V1 | `GET /api/posts?business_id=6&project_id=P` | `D_gen` 만. `D_int`·`D_conf` 없음(제목 문자열로 응답 원문 검색 0) |
| V2 | `GET /api/posts/:D_int` · `/:D_conf` · 각 `/pdf` · `/docx` · 첨부 다운로드 · `/api/posts/:id/comments` | 전부 403/404, 본문·제목 0 |
| V3 | `GET /api/tasks?business_id=6` · `GET /api/projects/P/tasks` | `T_gen`·`T_named`·`T_req` 만 |
| V4 | `GET /api/tasks/:T_int` · `/:T_conf` · 첨부 목록 · 결과물 · 댓글 쓰기 | 404/403 |
| V5 | `GET /api/docs/documents?business_id=6` · `/documents/:X_int` · `/pdf` · `/docx` | 목록에 없음 · 403 |
| V6 | 통합 검색 `q=[확인용]` | `T_int`·`T_conf`·`D_int`·`D_conf` 제목 0 |
| V7 | 소켓: 고객이 `join:project P` 한 채 owner 가 `T_gen` 을 confidential 로 올림 | 고객 방에 `task:deleted` 신호만(행·제목 0) · 다시 일반으로 → `task:updated` 고객용 행 |
| V8 | 소켓: owner 가 `D_gen` 을 internal 로 | 고객 방에 `post:updated` 신호만 → 재조회 404 |
| V9 | 고객 대화방에서 owner 가 마지막 발화 뒤 Cue 답변 재료(`buildCueContext` audience `client_facing`, projectId=P · 질의 «[확인용] 업무») | 마크다운에 `T_int`·`T_conf`·`T_named`·`T_req` 제목 0, `T_gen` 은 있음 |
| V10 | 게스트 링크로 P 문서 목록 | `D_int` 행 없음 · `lockedCount` 칸 없음 |
| V11 | 일괄 다운로드에 `T_conf` 첨부 id 포함 | 그 항목 빠짐 |

### 8.3 양성 대조군 — 막은 것이 «전부 막아서» 통과한 것이 아님을 증명
| # | 내용 | 기대 |
|---|---|---|
| V-P1 | 고객이 `D_gen`·`T_gen` 상세·PDF | 200, 본문 일치 |
| V-P2 | 고객이 `T_named`(기밀·컨펌자)·`T_req`(내부·요청자) 상세 · 컨펌 전이 | 200 · 응답에 `security_level` 칸 없음 · internal 댓글 없음 |
| V-P3 | 일반 업무의 `task:updated` 가 고객 방에 **행으로** 온다(방송 행이 `security_level` 을 안 실어 전부 `task:deleted` 로 떨어지지 않는지) | 행 수신 |
| V-P4 | member1·owner 가 `D_conf`·`T_conf` 상세 | 200 (멤버에게는 읽기 축이 아니다 — 회귀 없음) |
| V-P5 | 일반 자료의 공개 링크 다섯 종 + 문서 PDF·첨부 + OG(봇 UA) | 200 · 제목 있음(attributes 누락으로 fail-closed 404 가 안 났는지) |
| V-P6 | **술어를 되돌렸을 때 판정이 뒤집힌다** — `clientLevelOpen` 을 항상 true 로 바꾼 채 V1·V3·V7·V9 를 돌리면 FAIL 이 나야 한다(검사기 자체의 대조군 · 확인 뒤 원복) | FAIL 확인 |
| V-P7 | 서명: `D_conf` 에 서명 요청 → `/api/sign/:token` · `/pdf` | 200 본문 있음(② · §6.3) |

### 8.4 ⑤ 공개 문 (무인증)
일반 자료에 링크 발급 → **DB 에서 등급만 internal 로**(토큰은 남김 — 시험 스크립트가 직접 UPDATE, 개발 DB 한정) → 문서 `GET /api/posts/public/:t` · `/pdf` · `/attachments/:id/download` · Q info `…/by-token/:t` · `/pdf` · Document `/api/docs/public/:t` · `/pdf`(+ `viewed_at` 안 바뀜) · 파일 `/api/files/public/by-token/:t` · `/download` · `/public/:t/download` · 업무 by-token · 각 OG(봇 UA 로 페이지 요청 — 제목 문자열 0) → 전부 404/기본 OG. 등급을 일반으로 되돌리면 200(V-P5).

### 8.5 ③ 내보내기
member1 의 L1 파일 3(일반·내부·기밀) + 초안 문서 3 → `GET /api/export/6/me/preview` = 포함 4 · `confidential_skipped` 2 → `POST /me` zip 목록에 기밀 2건 없음 + 헤더 · `me/transfer`(ws 7 로, member1 이 양쪽 멤버일 때) 사본에 기밀 없음 · `transfer-job` `mode=move` 뒤 원본 기밀 2건 **남아 있음** · owner 로 같은 호출 = 6건 전부. 대조군: 내부 등급은 member1 에게 포함된다.

### 8.6 화면(실브라우저 · 세 폭)
서명 요청 창 경고 줄(보임·가려지지 않음 — `elementFromPoint`) · 일반으로 내릴 때 확인 창에 고객 이름 · 올린 뒤 «n명에게 더 이상 보이지 않습니다» · 고객 화면에서 열어 둔 문서가 닫히고 문구 · 내보내기 미리보기 문구. i18n: `guard-invariants --category=i18n` · `--category=parity`.

### 8.7 게이트
`node scripts/health-check.js` · `npm run build` · `node scripts/guard-invariants.js` · `node scripts/e2e/run.js --suite tenant` · `--suite clientlink` · `--suite clientinfo` · `--suite clientlevel`(신규). 완료 검증은 Fable 대상이다(권한 술어·공개 라우트 — `/fable-검증`).

---

## 9. 하지 말 것 · 범위 밖

- **멤버의 읽기를 건드리지 않는다** — `canAccessTask` ②·`postLevelAllows`·`fileLevelAllows` 에 등급을 넣지 않는다. 등급은 여전히 «멤버에게는 읽기 축이 아니다».
- **앱 안 Cue(내부 화면, audience `internal`)·AI 초안·요약** — ④ 그대로. 바꾸는 것은 고객 대화방으로 나가는 세 지점(§1.3 B)뿐. Q info·지식 카드의 고객 답변 술어는 이미 일반만(손대지 않음).
- **외부 AI 앱(ChatGPT·Claude 연동)** — 이미 `blocksExternalShare` 로 본문을 가린다(`services/agent/tools/content.js:25` · `tasks.js:209~539`). 이번 범위 밖. `services/agent/registry.js` scope 를 건드리지 않는다.
- **서명 요청을 막지 않는다 · 서명 링크에 등급 검사를 넣지 않는다**(§6.3). 서명자 고객의 앱 안 열람 예외는 만들지 않는다(§2 — 별도 건).
- **이름 박힌 고객을 등급으로 떼지 않는다 · 일반 밖 업무에 고객 지정을 서버가 거절하지 않는다**(화면 경고만).
- **고객에게 자리 표시(잠긴 행·건수·«기밀 문서 n건»)를 만들지 않는다.** 감춘 것을 알리는 알림도 보내지 않는다.
- **토큰을 일괄로 지우는 백필을 돌리지 않는다**(Q4 가 0 이 아니어도) — 열 때 닫는 것으로 충분하고, 지우면 되돌릴 수 없다.
- 옛 알림(이미 고객에게 간 제목)·감사 로그·이미 내려받은 파일·이미 나간 메일은 회수하지 않는다(못 한다 — 보고에 한 줄).
- **대화 메시지 안의 자료 카드** — 고객 방 메시지에 붙은 문서·업무 카드는 `cardResolver` 가 `security_blocked` 로 이미 닫는다(확인: `cardResolver.js:68`). 카드에 남은 제목 문자열 처리(참조 규칙 5 «제목을 복사해 두지 않는다»)는 기존 규칙 그대로 — 새로 손대지 않는다. 구현 방이 고객 계정으로 그 카드를 실호출해 제목이 안 나가는지만 확인한다(V6 에 포함).
- 일정(`calendar_events`)·청구서·대화·Q note 는 등급 칸이 없다 — 대상 아님.
- 통합 검색에서 고객이 프로젝트 문서를 못 찾는 것(자기 글만) — 기존 동작, 범위 밖.
- 업무 목록 행의 등급 표시·Q위키 도움말 문구 갱신은 구현 뒤 /개발완료 에서(등급 설명 «내부·기밀은 고객에게도 보이지 않습니다» 한 줄 — `help_*`).
- 운영 배포는 이 설계에 없다 — 개발서버에서 끝내고 §4 쿼리 결과를 붙여 다음 배포 때.

DESIGN: READY
