# 공용 메일함 «볼 수 있는 사람» 명단 + 플랫폼 관리자가 고객 워크스페이스 멤버일 때 (2026-12-19)

> Irene 원문(2026-12-19): «기율법무 운영에서 아이린이 본 메일로 저장된 정보 없애줘. 안본걸로 해주고, 아이린을 오너가 아닌 그냥 멤버로 해줘.
> 참여된 채팅만 보게. 그리고 메일은 회사 공용메일로 해도 보기도 권한 주는 사람만 봐야 할 것 같아. 담당이 따로 있던 없던 보기권한 있는 사람만
> 보게 하고, 그래서 그 읽음표시도 보기권한 있는 사람만 나오고. fable 검토해줘»
>
> Fable 설계 판정. 코드는 고치지 않았다 — 아래를 작업 모델(Opus)이 단계대로 구현한다. 단계마다 완료 검증은 `/fable-검증`(인증·권한 미들웨어 · 멀티테넌트 열람 범위 = 되돌리기 어려운 변경).

## 0. 한눈에

| 갈래 | 정한 것 |
|---|---|
| **A. 공용 메일함** | 메일함마다 «볼 수 있는 사람» 을 둔다 — **모든 멤버** 또는 **고른 사람만**. «고른 사람만» 이면 명단에 없는 사람은 **대표·관리자도** 그 메일함의 메일·검색·알림·읽음 명단·AI 답 어디에서도 안 보인다. 판정은 `services/mailViewers.js` 한 곳. |
| A 옛 메일함 | 배포 순간에는 **아무도 못 보게 되지 않는다** — 옛 공용 메일함은 «모든 멤버» 로 남고, 새로 연결하는 공용 메일함만 «고른 사람만(연결한 사람 1명)» 으로 시작한다. |
| **B. 플랫폼 관리자** | 플랫폼 관리자가 **실제로 들어가 있는(멤버·고객인) 워크스페이스** 에서는 그 워크스페이스 역할만 따른다(아이린 = 기율법률 멤버 → 참여한 대화만). 플랫폼 운영 화면(`/api/admin/*`)·대리 로그인·멤버가 아닌 워크스페이스는 그대로. |
| 순서 | **B 먼저**(작다 · 지금 아이린에게 기율법률이 전부 보이는 원인) → A. |

지금 상태(작업 모델이 이미 한 운영 데이터): 아이린의 기율법률 읽음 13행 삭제 · 역할 owner→member. **그런데 코드가 플랫폼 관리자를 무조건 통과시켜서 아이린에게는 여전히 기율법률의 모든 대화·메일이 보인다** — B 1단계가 나가야 Irene 지시가 실제로 이뤄진다.

---

## 1. 지금 사실 (조사)

1. 메일함 보기 판정 = `services/mailIdentity.accessibleAccountIds` — 공용(`owner_user_id NULL`) 전부 ∪ 내 개인. 이 함수를 쓰는 파일 37개. 같은 조건을 **손으로 다시 쓴 곳 7개**:
   `routes/email_accounts.js:30` · `routes/email_account_notify.js:14` · `routes/email_threads.js:349` · `routes/today_review.js:158` · `services/mailTodoWhere.js:63` · `services/adoptionStages.js:116`(SQL) · `services/emailFaqCluster.js:28`(공용만).
2. «읽음 n/m» 명단 = `services/mailRead.audienceOf` — 공용이면 Q mail 메뉴가 «없음» 이 아닌 활성 사람 멤버.
3. 새 메일 알림 받는 사람 = `services/mailNotify.notifyInboundMail` — 공용이면 `business_members` **전부**(나간 멤버·AI·Q mail 메뉴 «없음» 도 거르지 않는다 — 2번과 다른 집합이다).
4. 메일에서 뽑은 업무 후보를 알리는 사람 = `services/candidateSignal.js` 의 `staffIds`(대표·관리자·멤버 전원).
5. 공용 메일함 첨부는 Q file 에 **워크스페이스 공개(L3) 파일** 로 저장된다(`services/emailImapCron.js` 첨부 저장 — `uploader_id` = 워크스페이스 대표). 메일을 못 보는 사람도 Q file 에서 그 첨부를 본다.
6. FAQ 제안(`services/emailFaqCluster.js`)은 공용 메일함 메일을 모아 Q mail 멤버 전원에게 제안한다.
7. 플랫폼 관리자 통과: `middleware/access_scope.getUserScope` 가 `platform_admin` 이면 멤버십을 보지도 않고 «관리자·제한 없음» 으로 돌려준다. `requireMenu`·`menuAllows` 도 통과. 그 밖에 라우트 안에 `req.user.platform_role === 'platform_admin'` 를 직접 쓴 곳이 많다(`routes/posts.js` 37 · `routes/businesses.js` 28 · `routes/records.js` 16 · `routes/tasks.js` 15 … routes·services·middleware 합 519줄).
8. 화면에서 워크스페이스를 바꾸는 길(`POST /api/auth/switch-workspace` · 탭 고정 `adoptPinned`)은 `services/workspaceMembership.entryStatus`(멤버 또는 활성 고객)만 통과시킨다. 즉 **플랫폼 관리자도 화면으로는 자기가 들어가 있는 워크스페이스만 연다** — 멤버가 아닌 워크스페이스 통과는 주소를 직접 부를 때만 쓰인다.
9. 소켓 방(`server.js canJoinBusiness`·`autoJoinUserBusinesses`)은 이미 멤버십만 본다(플랫폼 관리자 통과 없음). 메일 방송(`services/mailBroadcast`)은 내용 없는 신호만 보낸다.
10. 지원 길: `/api/admin/*`(라우터째 `requireRole('platform_admin')`) · 대리 로그인 `POST /api/admin/users/:id/impersonate`(30분 · 감사 기록 강제).

---

## 2. A — 규칙

| 메일함 | 누가 보나 | 대표·관리자 |
|---|---|---|
| 개인(주인 있음) | 주인만 (그대로) | 못 봄 (그대로) |
| 공용 · «모든 멤버» | Q mail 메뉴가 «없음» 이 아닌 멤버 전원 (지금과 같음) | 봄 |
| 공용 · «고른 사람만» | **명단에 든 활성 멤버만** (Q mail 메뉴 «없음» 이면 명단에 있어도 못 봄 — 메뉴 권한이 먼저) | **명단에 없으면 못 봄** (D47 «특정 멤버» 와 같은 선) |

- **«담당이 있든 없든»**: 메일함 책임자·답변 담당은 «누가 할 일인가» 축이고, 명단은 «누가 볼 수 있나» 축이다. 책임자·답변 담당이 되려면 먼저 명단에 있어야 한다(서버가 검사).
- **명단을 바꾸는 사람**: 대표·관리자. 자기가 명단에 없어도 바꿀 수 있고 자기를 넣을 수도 있다 — 메일함 접속 정보(비밀번호)를 관리자가 쥐고 있어 «관리자는 원하면 볼 수 있다» 를 숨기는 편이 거짓말이다. 대신 **바꾼 기록이 감사 로그에 남고, 명단은 그 메일함을 보는 사람 모두에게 보인다**(읽음 n/m 명단 = 볼 수 있는 사람).
- **빈 명단은 저장 못 한다**(400 `viewers_required`).
- **볼 사람이 0명이 됐을 때**(명단 전원이 워크스페이스를 떠남): 대표(역할 owner · 활성)만 본다 — 메일이 영영 갇히지 않게. `access_scope.adminListFallback` 과 같은 생각.
- **새 멤버**: «모든 멤버» 메일함은 들어오자마자 보이고, «고른 사람만» 메일함은 누가 넣어 줘야 보인다.
- **새로 연결하는 공용 메일함**: «고른 사람만» + 명단 = 연결한 사람 1명으로 시작한다(Irene «회사 공용메일로 해도 권한 주는 사람만»). 개인 → 공용 전환도 같다. 공용 → 개인 전환이면 명단 행을 지운다.
- **플랫폼 관리자**: «고른 사람만» 메일함은 멤버가 아닌 워크스페이스에서도 통과시키지 않는다. 지원이 필요하면 대리 로그인(기록 남음).

### 2.1 명단에서 빠질 때 — 그 사람의 기존 행

| 행 | 처리 | 까닭 |
|---|---|---|
| 읽음(커서·시각·«안 읽음으로 표시») | **그대로 둔다** | 명단 밖 사람은 «읽음 n/m» 명단에 안 나오므로 안 보인다. 다시 넣으면 읽던 자리가 이어진다. |
| 팔로우 | **그대로 둔다** | 팔로우 폴더도 «볼 수 있는 메일함» 안에서만 뜬다. 다시 넣으면 돌아온다(qmail ① «사람이 건 표시는 저절로 지워지지 않는다»). |
| 답변 담당(`is_assigned`) | **그 메일함 스레드에서 내린다** | 그대로 두면 «담당 있음» 이라 남은 사람 누구의 «답변 필요» 에도 안 뜨는 고아 메일이 된다(qmail ⑨). 내리면 책임자 → 볼 수 있는 전원 순으로 돌아간다. |
| 메일함 책임자 | **비운다** | 같은 까닭. |
| 보는 중·쓰는 중 표시 | 0 으로 | 남은 사람 화면에 «○○ 님이 보는 중» 이 남지 않게. |
| 그 사람의 그 메일함 초안 | 그대로(본인만 보임 · 그 메일함으로는 보낼 수 없음 — `forbidden_account`) | 지우면 되돌릴 수 없다. |

내리는 건수는 **미리보기와 실제가 같은 함수**(`mailViewers.removalImpact`)로 센다(qmail ④ «버튼이 수를 적는 순간 그 수는 약속»).

### 2.2 같은 판정을 써야 하는 곳 (전부 `mailViewers` 로)

| 곳 | 지금 | 바꿀 것 |
|---|---|---|
| 메일 목록·상세·검색·일괄 처리·보내는 주소 고르기·답장 미리보기 | `accessibleAccountIds` | 그 함수가 `mailViewers.viewableAccountIds` 를 부르게(호출부 37곳은 안 고친다) |
| 손 복사 7곳 | 각자 | `mailViewers.viewableAccountIds` / `viewableAccountSql` 로 교체 |
| 읽음 n/m 명단 | `mailRead.audienceOf` | 몸통을 `mailViewers.viewerIdsOf` 로 위임 |
| 새 메일 알림 받는 사람 | 멤버 전원 | `mailViewers.viewerIdsOf` — **나간 멤버·AI·Q mail «없음» 도 이때 같이 빠진다**(지금은 알림이 나간다 → 같이 닫히는 구멍) |
| «답변 필요» 귀속(⑨) | 담당 > 책임자 > 볼 수 있는 전원 | 식은 그대로. «볼 수 있는 전원» 이 계정 집합(=`viewableAccountIds`)으로 이미 좁혀진다. 책임자·담당 저장 때 명단 검사 추가 |
| Q sale·고객 타임라인·Cue 문맥·AI 앱 도구·확인필요·오늘 점검·프로젝트 이력 | `accessibleAccountIds` | 자동으로 따라온다(질문한 사람 id 로 부른다) |
| 메일에서 뽑은 업무 후보 알림(`candidateSignal`)·후보 분담(`candidateAccess.triageOwnersOf`) | 직원 전원 / 관리자 전원 | 그 메일함 `viewerIdsOf` 와 교집합 |
| FAQ 제안(`emailFaqCluster`) | 공용 메일함 전부 | **«모든 멤버» 메일함만** 재료로 쓴다(수락하면 팀 공개 Q info 가 된다) |
| 첨부 파일(Q file·파일 검색·AI 파일 도구) | L3 공개 | «고른 사람만» 메일함의 첨부는 그 메일함을 볼 수 있는 사람만(§4.3) |
| 실시간 방송 | 워크스페이스 방에 신호만 | 그대로(내용 없음 — 받은 화면이 자기 권한으로 다시 읽는다). 명단이 바뀌면 `viewers_changed` 신호 1개 추가 |
| 자동 접수 확인이 꺼졌다는 알림(`mailAutoAck`) | 책임자·켠 사람·관리자 | 그대로(메일 내용 없음 · 관리 알림) |

---

## 3. A — 저장 구조

```sql
ALTER TABLE email_accounts
  ADD COLUMN viewer_mode ENUM('all','list') NOT NULL DEFAULT 'all';   -- 옛 행은 전부 'all' = 지금과 같음

CREATE TABLE email_account_viewers (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  business_id      INT NOT NULL,
  email_account_id INT NOT NULL,
  user_id          INT NOT NULL,
  added_by         INT NULL,
  created_at       DATETIME NOT NULL,
  updated_at       DATETIME NOT NULL,
  UNIQUE KEY uq_account_user (email_account_id, user_id),
  KEY idx_biz_user (business_id, user_id)
);
```

- 모델 `dev-backend/models/EmailAccountViewer.js`(`underscored: true`) · `EmailAccount` 에 `viewer_mode` 칸 · `models/index.js` 연결 · `.claude/rules/db-schema.md` 표에 한 줄.
- DB 기본값은 `'all'` 로 둔다 — 모르는 생성 경로가 있어도 «지금과 같은 동작» 으로 떨어진다. **코드의 공용 메일함 생성 경로**(`routes/email_accounts.js` POST team · PUT scope 전환 · `routes/email_oauth_gmail.js` 공용 연결)는 `'list'` + 만든 사람 1행을 **같은 트랜잭션** 으로 넣는다.
- 개인 메일함은 `viewer_mode` 를 읽지 않는다(값이 뭐든 주인만).
- 운영 `dev-backend/scripts/migrate-mail-viewers.js` — 멱등(칸·표 있으면 건너뜀) · 배포 슬롯 등록 · 코드보다 먼저. 데이터는 안 옮긴다(옛 메일함 = `'all'`).
- `email_attachments.file_id` 에 인덱스가 없으면 같은 스크립트에서 더한다(§4.3 조건이 파일 목록마다 돈다 — Opus 가 `SHOW INDEX` 로 확인).

---

## 4. A — 판정 한 곳: `dev-backend/services/mailViewers.js` (새 파일)

```js
// 사람 → 메일함
async function viewableAccountIds(businessId, userId, { activeOnly = false } = {})   // → number[]
async function canViewAccount(account, userId)                                        // → boolean (account = id·business_id·owner_user_id·viewer_mode 가진 행)
function  viewableAccountSql(bizParam = ':biz', meParam = ':me', alias = 'email_accounts')  // → SQL 조각(문자열) — adoptionStages·파일 조건용
// 메일함 → 사람
async function viewerIdsOf(businessId, account)                                       // → [{ user_id, name }] (표시명)
// 명단 쓰기
async function removalImpact(account, removeUserIds)                                  // → { assigned: n, responsible: bool } (쓰기 없음)
async function setViewers({ account, mode, userIds, actorId, transaction })          // → { mode, viewers, cleared: { assigned, responsible } }
function  isShared(account)                                                           // owner_user_id == null
```

### 4.1 `viewableAccountIds` / `canViewAccount`
1. 개인: `owner_user_id === userId`.
2. 공용 · `'all'`: 통과(지금과 **똑같이** — 멤버십·메뉴는 라우트의 `checkBusinessAccess`·`requireMenu('qmail')` 가 본다. 여기서 조건을 더하면 Cue·백그라운드 호출이 조용히 달라진다).
3. 공용 · `'list'`: `email_account_viewers` 에 내 행이 있고 **내가 이 워크스페이스의 활성 사람 멤버**(`mailResponsible.activeMemberIds` — `removed_at NULL`·`role ≠ 'ai'`)일 때만.
4. 공용 · `'list'` 인데 **명단의 활성 멤버가 0명**: 내가 활성 대표(`role='owner'` 또는 `businesses.owner_id`)이면 통과.
5. `platform_role` 은 **받지도 보지도 않는다**(통과 없음).
- `mailIdentity.accessibleAccountIds` 는 `return mailViewers.viewableAccountIds(businessId, userId)` 한 줄로 남긴다(이름을 지우면 37파일이 바뀐다).
- 손 복사 7곳은 이 함수(또는 `viewableAccountSql`)로 바꾼다. `routes/email_accounts.js` 의 `accessibleWhere(req)` 는 `{ id: { [Op.in]: await viewableAccountIds(...) } }` 로 — 단 **대표·관리자의 설정 화면 목록**(GET `/email-accounts`)은 공용 메일함을 **전부** 보여 주되(관리해야 한다) `can_view: false` 를 붙인다(§5).

### 4.2 `viewerIdsOf`
- 개인 → 주인 1명. 공용 `'all'` → 지금 `audienceOf` 그대로(활성 사람 멤버 ∧ Q mail 메뉴 ≠ «없음»). 공용 `'list'` → 명단 ∩ 활성 사람 멤버 ∩ Q mail 메뉴 ≠ «없음»; 비면 활성 대표.
- 쓰는 곳: `mailRead.audienceOf`(위임) · `mailNotify.notifyInboundMail`(받는 사람 집합 — 그 뒤 사람별 끄기로 «좁히기만» 은 그대로) · `candidateSignal`·`candidateAccess`(교집합).
- 이름은 워크스페이스 표시명(D14).

### 4.3 첨부 파일 — `middleware/access_scope.js`
- 단건 `fileLevelAllows` 와 목록 `fileListWhereByLevel` **맨 앞**(올린 사람·대표 지름길보다 먼저)에 같은 조건 하나:
  «이 파일이 `'list'` 메일함 메일의 첨부이고(`email_attachments.file_id` → `email_messages` → `email_threads` → `email_accounts`) 내가 그 메일함을 못 보면 닫는다».
  SQL 조각은 `mailViewers.attachmentGateSql(userId, fileAlias)` 한 곳에서 만든다(단건은 `mailViewers.canViewMailFile(fileId, userId)`).
- 올린 사람이 워크스페이스 대표로 적혀 있어서, 이 조건을 지름길 **뒤에** 두면 명단 밖 대표가 그대로 본다 — 순서가 계약이다.
- `'all'` 메일함·개인 메일함·메일과 무관한 파일은 결과가 지금과 같아야 한다(회귀 검사 ⑨).
- 지금도 있는 틈(«Q mail 메뉴 없음» 멤버가 `'all'` 메일함 첨부를 Q file 에서 봄)은 이번 범위 밖 — §11.

### 4.4 라우트 (`routes/email_accounts.js` — 500줄을 넘으면 `routes/email_account_viewers.js` 로 뺀다)
| 주소 | 누가 | 하는 일 |
|---|---|---|
| `GET /:businessId/email-accounts/:id/viewers` | 대표·관리자, 또는 그 메일함을 보는 사람 | `{ mode, viewers:[{user_id,name}], can_manage }` |
| `POST /:businessId/email-accounts/:id/viewers/preview` | 대표·관리자 | body `{ mode, user_ids }` → `{ removed:[{user_id,name}], cleared:{assigned,responsible} }` (쓰기 없음) |
| `PUT /:businessId/email-accounts/:id/viewers` | 대표·관리자 | body `{ mode, user_ids }` → 저장 · 감사 로그(`email_account.viewers`, old/new 명단) · `broadcastMail(…, 'mail:updated', { viewers_changed: true })` + `inbox:refresh` |

- `user_ids` 는 `activeMemberIds` 를 통과한 것만(아니면 400 `invalid_viewer`). `'list'` 인데 비면 400 `viewers_required`. 개인 메일함이면 400 `viewers_team_only`.
- `setViewers` 한 트랜잭션: 명단 교체 → 빠진 사람의 `is_assigned`·`is_viewing`·`is_drafting` 내림(그 메일함 스레드만 · `thread_id IN (SELECT id FROM email_threads WHERE account_id = ? AND business_id = ?)`) → 책임자가 빠졌으면 `responsible_user_id = NULL`.
- `'list' → 'all'` 로 바꾸면 명단 행은 **남겨 둔다**(다시 `'list'` 로 돌릴 때 초깃값).
- `services/mailResponsible.resolveResponsiblePatch` 와 답변 담당 지정 라우트(`routes/email_threads.js` assign)에 «그 메일함 `canViewAccount`» 검사를 더한다(아니면 400 `not_a_viewer`).
- `services/mailBroadcast.SIGNAL_KEYS` 에 `viewers_changed` 추가, `has('viewers_changed')` 도 `inbox:refresh` 를 쏘게.
- `services/emailAccountView.serializeAccount` 에 `viewer_mode`·`viewer_count`·`can_view`.

---

## 5. A — 화면

- **자리**: 설정 › 메일 계정 › 공용 메일함 편집(`pages/Settings/MailAccountEditForm.tsx`)에 `MailViewersSection.tsx` 를 `MailResponsibleSection` **바로 위** 에 둔다(«누가 보나» 가 «누가 맡나» 보다 먼저). 개인 메일함에는 안 그린다.
- **부품**: 사람 고르기는 «특정 멤버» 공개 범위에서 쓰는 기존 멤버 다중 선택 부품을 찾아 그대로 쓴다(`.claude/rules/ui-components.md` — 새로 만들지 않는다). 폰·태블릿·데스크탑 3폭에서 칩이 잘리지 않는지 잰다.
- **저장**: 사람을 **빼는** 변경은 미리보기 → `ConfirmDialog` → 저장. 더하기만 하면 바로 저장.
- **대표·관리자가 명단에 없을 때**: 설정 목록의 그 메일함 줄에 회색 표시 «내게는 안 보임», Q mail 에는 그 메일함이 아예 없다.
- **명단에 없는 멤버**: 어디에도 안 보인다(메일함이 있다는 것도 알리지 않는다). 알림 설정 «메일 주소별 알림» 에도 안 나온다.
- **책임자 고르기**(`MailResponsibleSection`): 후보를 그 메일함을 볼 수 있는 사람으로 좁힌다.
- **메일 상세 «읽음 n/m»**: 화면은 그대로, m 이 명단 인원이 된다.
- **명단이 바뀐 순간 열려 있던 화면**: `viewers_changed` 신호를 받으면 목록·계정 목록을 다시 읽는다. 보고 있던 메일이 404 가 되면 목록으로 돌아간다(기존 «스레드 없음» 처리).

문구(i18n — `MailResponsibleSection` 이 쓰는 네임스페이스에 ko/en 같이):

| 키 | ko | en |
|---|---|---|
| `viewers.title` | 볼 수 있는 사람 | Who can see this mailbox |
| `viewers.modeAll` | 모든 멤버 | All members |
| `viewers.modeList` | 고른 사람만 | Only selected people |
| `viewers.help` | 명단에 없는 사람은 대표·관리자도 이 메일함의 메일·검색 결과·알림을 볼 수 없습니다. 명단은 대표·관리자가 바꿉니다. | People not on the list — including owners and admins — cannot see this mailbox's mail, search results, or notifications. Owners and admins manage the list. |
| `viewers.newDefault` | 지금은 나만 볼 수 있습니다. 함께 볼 사람을 추가하세요. | Only you can see this mailbox for now. Add the people who should see it. |
| `viewers.notVisibleToMe` | 내게는 안 보임 | Not visible to me |
| `viewers.removeConfirmTitle` | 볼 수 있는 사람에서 빼기 | Remove from this mailbox |
| `viewers.removeConfirmBody` | {{names}} 님은 이 메일함을 더 볼 수 없습니다. 답변 담당이던 메일 {{count}}건은 담당 없음으로 돌아갑니다. | {{names}} will no longer see this mailbox. {{count}} mail(s) they were assigned to will become unassigned. |
| `viewers.removeResponsibleNote` | 메일함 책임자 지정도 해제됩니다. | The mailbox owner assignment will also be cleared. |
| `viewers.errorEmpty` | 볼 수 있는 사람을 한 명 이상 골라 주세요. | Select at least one person. |
| `viewers.errorNotViewer` | 이 메일함을 볼 수 있는 사람만 지정할 수 있습니다. | Only people who can see this mailbox can be assigned. |
| `viewers.toAllConfirmBody` | 이 워크스페이스의 모든 멤버가 이 메일함의 지난 메일까지 보게 됩니다. | Every member of this workspace will see this mailbox, including past mail. |

- `'list' → 'all'`(넓히기)도 `ConfirmDialog`(`toAllConfirmBody`) — 지난 메일이 전원에게 열린다.

---

## 6. B — 플랫폼 관리자가 그 워크스페이스의 실제 멤버일 때

### 6.1 규칙 (한 문장)
**플랫폼 관리자 권한은 ① 플랫폼 운영 주소(`/api/admin/*` · `requireRole('platform_admin')` 가 걸린 주소) ② 요청이 «내가 들어가 있지 않은 워크스페이스» 를 주소·본문에 밝혔을 때만 살아 있다. 그 밖 — 내가 멤버·고객인 워크스페이스, 워크스페이스를 밝히지 않은 요청 — 에서는 보통 사용자다.**

- 아이린 = 기율법률 `member` → 참여한 대화만(`participantOnlyScope`) · 참여 프로젝트 ∪ 전체 공개 프로젝트(D11) · 워크스페이스 설정 못 바꿈 · 메일은 A 규칙.
- 아이린의 **자기 회사 워크스페이스** 에서는 `owner` 다. 지금은 플랫폼 관리자라서 남의 «나만 보기»·«특정 멤버»·팀 사적 대화까지 보였는데, **그것도 같이 닫힌다**(D6·D47 «대표에게도 닫힌다» 가 플랫폼 관리자 계정에도 똑같이 적용). 예외를 두지 않는다 — 두면 «대표는 못 보는데 대표 겸 플랫폼 관리자는 본다» 가 된다.
- 멤버가 아닌 워크스페이스: 주소에 워크스페이스 번호를 밝힌 요청은 지금처럼 통과(복구·감사). 번호 없이 항목 id 로만 여는 요청(`/api/posts/:id` 등)은 **닫힌다** — 안전한 쪽으로 좁아지는 변화이고, 화면으로는 애초에 갈 길이 없던 곳이다(사실 8).

### 6.2 구조 — 두 겹 + 장부
**첫 겹: `middleware/auth.js authenticateToken`·`optionalAuth`** (요청마다 한 번)
```js
if (user.platform_role === 'platform_admin') {
  req.user.platform_staff = true;                       // 실제 플랫폼 관리자 — 바뀌지 않는 표시
  const target = extractBusinessId(req);                // middleware/workspaceAlive (params·query·body)
  const keep = platformRole.isPlatformSurface(req)      // originalUrl 이 /api/admin/ 으로 시작
    || (target && !(await canEnter(user.id, target)));  // services/workspaceMembership — 멤버·활성 고객이 아님
  if (!keep) req.user.platform_role = 'user';           // 이 요청 동안만 보통 사용자
}
```
- 이렇게 하면 `req.user.platform_role === 'platform_admin'` 를 직접 쓴 519줄이 **고치지 않아도** 닫힌다(안 고친 곳이 열려 있는 게 아니라 닫혀 있는 쪽으로 실패한다).
- `requireRole` 은 `req.user.platform_staff ? 'platform_admin' : req.user.platform_role` 로 본다 — 플랫폼 운영 주소는 어디서 부르든 그대로.
- 삭제된 워크스페이스 통과(`workspaceAliveCheck`)는 이 줄 **앞에서** 실제 역할로 판정한다(`entryStatus` 가 삭제본에 `not_found` 를 주므로 순서가 바뀌어도 결과는 같지만 순서를 박아 둔다).

**둘째 겹: `middleware/access_scope.getUserScope`** (요청 밖 호출 · 항목에서 워크스페이스를 얻는 호출)
```js
if (scope.isPlatformAdmin) {
  if (userId && businessId && await canEnter(userId, businessId)) scope.isPlatformAdmin = false;  // 멤버·고객이면 아래 보통 판정으로
  else { scope.businessRole = 'admin'; scope.visibleProjectIds = null; return scope; }
}
```
- Cue 문맥·AI 앱 도구처럼 DB 의 역할을 그대로 넘기는 곳과, 첫 겹을 속이려고 다른 워크스페이스 번호를 본문에 넣은 요청을 막는다.
- `middleware/menu_permission.js` 의 `requireMenu`·`menuAllows` 도 같은 도우미 `platformRole.bypass(user, businessId)`(= 플랫폼 관리자 ∧ `!canEnter`)를 쓴다.

**새 파일 `dev-backend/services/platformRole.js`**: `isPlatformSurface(req)` · `bypass(user, businessId)` · `isPlatformStaff(req)`(= `req.user.platform_staff === true`).

**장부: `scripts/platform-role-inventory.js`**(읽기만) — 519줄을 다섯으로 나눠 찍는다.

| 분류 | 뜻 | 할 일 |
|---|---|---|
| (a) `:businessId` 주소 · `checkBusinessAccess`/`attachWorkspaceScope` 아래 | «대표 또는 플랫폼 관리자» 통과 | 없음 — 첫 겹이 닫는다 |
| (b) `scope.isPlatformAdmin` | 같은 통과 | 없음 — 둘째 겹이 닫는다 |
| (c) `requireRole` · `/api/admin/*` | 플랫폼 운영 | 없음 — `platform_staff` 로 그대로 |
| (d) 항목 id 주소 안의 직접 비교(`routes/posts.js`·`tasks.js`·`files.js`·`conversations.js` 등) | 통과 | 없음 — 워크스페이스 번호가 없어 첫 겹이 닫는다 |
| **(e) `/api/admin` 밖에 있는 «플랫폼 관리자만» 문** — 워크스페이스 주소 안(입금 확인·애드온 적용)이든 워크스페이스 번호가 없는 주소(`POST /api/plan/cron/run`)든 | 플랫폼 업무 | **`isPlatformStaff(req)` 로 바꾼다** — 안 바꾸면 «아이린이 멤버인 워크스페이스의 입금 확인을 못 한다»·«cron 수동 실행이 403»(막히는 쪽 실패 — 조용히 열리지 않는다) |

(e) 로 지금 확인된 것: `routes/plan.js:299·765·837·881` · `routes/feedback.js:152`(`isPlatformAdmin` 초깃값). 장부가 더 찾으면 같은 처리. «대표 **또는** 플랫폼 관리자» 모양(`routes/businesses.js` 대부분)은 (a) 다 — 바꾸지 않는다.

**화면(`dev-frontend`)**: `platform_admin` 161줄 중 `App.tsx` 의 플랫폼 화면 길목은 그대로. 워크스페이스 화면 안에서 `user.platform_role === 'platform_admin'` 로 버튼을 여는 곳(예 `pages/QSale/SaleDetailPage.tsx:155` · `pages/QProject/HistoryTab.tsx:90`)은 워크스페이스 역할(`business_role`)만 보게 고친다 — 안 고치면 버튼이 보이고 누르면 403(보안 문제는 아니고 «눌렀는데 안 됨»). 2단계에서 장부(`grep` 목록)로 한 번에.

### 6.3 남는 지원·복구 길
- `/api/admin/*` 전부(워크스페이스 목록·여정·결제·안내방·피드백·사용 통계 …).
- 대리 로그인(30분 · 감사 기록) — «이 사용자가 보는 화면» 은 이 길로.
- 멤버가 아닌 워크스페이스에 번호를 밝혀 부르는 주소(복구·감사).
- 운영 DB 직접 조회(지금과 같음).
- **없어지는 것**: 자기가 멤버인 고객 워크스페이스에서 «멤버인 척 들어가 전부 보기». 그게 Irene 지시다.

### 6.4 영향 없는 것
소켓 방(이미 멤버십만) · 알림 받는 사람(멤버십 기준) · 플랫폼 관리자가 아닌 모든 사용자(첫 겹은 `platform_admin` 일 때만 돈다 — 쿼리 추가도 그 계정뿐).

---

## 7. 구현 단계와 기계 검증

공통: 단계마다 `node scripts/health-check.js` · `node scripts/guard-invariants.js`(전체) · `node scripts/e2e/run.js --suite tenant` · 화면을 건드린 단계는 `npm run build`(백그라운드 · EXIT 0). 검사는 **실제 HTTP(포트 3003)** 로 — 코드 읽기만으로 통과시키지 않는다. 임시 브라우저 시험은 `timeout -k`.

### B1 — 플랫폼 관리자 역할 따르기 (서버) · 가장 먼저
- 고칠 곳: `services/platformRole.js`(새) · `middleware/auth.js`(`authenticateToken`·`optionalAuth`·`requireRole`) · `middleware/access_scope.js getUserScope` · `middleware/menu_permission.js` · (e) 목록 · `scripts/platform-role-inventory.js`(새).
- 검사 `dev-backend/scripts/checks/platform-admin-as-member.js`(새 · 개발 DB · 끝나면 만든 행 되돌림):
  - 준비: `admin@test.planq.kr` 을 워크스페이스 6 에 `member` 로 넣는다(시험 행). 6 에는 그 계정이 참여하지 않은 프로젝트 대화 1개 · 남이 쓴 «나만 보기» 문서 1개가 있어야 한다(없으면 `[확인용]` 으로 만든다).
  1. 워크스페이스 6 대화 목록(화면이 부르는 그 주소 — `routes/conversations.js` 목록) — 참여 안 한 프로젝트 방이 **없다** · 그 방 메시지 주소 **403**.
  2. 남의 «나만 보기» 문서 `GET /api/posts/:id` **403**(항목 id 주소 = 분류 d).
  3. 워크스페이스 설정 `PUT /api/businesses/6` **403** · Q mail 목록에 `'list'` 메일함 스레드 0(A 뒤에 추가).
  4. `GET /api/admin/…`(플랫폼 주소 하나) **200** · `requireRole` 주소 하나(`GET /api/feedback/admin`) **200**.
  5. (e) 문 하나를 **쓰기가 일어나지 않는 모양** 으로 — `POST /api/plan/6/addons/orders/<없는 결제 id>/mark-paid` 가 `admin_only` 403 이 **아니라** 그 뒤 단계의 404/400 이다. (`/api/plan/cron/run` 은 실제로 도니 검사에 쓰지 않는다 — 그 줄은 장부·가드로만 본다.)
  6. 워크스페이스 7(멤버 아님)을 번호로 밝힌 대화 목록 주소 — 고치기 전과 **같은 수**(통과 유지).
  7. `getUserScope(adminId, 6, 'platform_admin')` → `isPlatformAdmin === false`·`isMember === true` · `getUserScope(adminId, 7, 'platform_admin')` → `isPlatformAdmin === true`.
  8. 플랫폼 관리자가 아닌 `member1@test` 로 1~3 과 같은 주소 — 고치기 전과 결과가 같다(영향 없음).
  - **양성 대조군**: ① 준비한 `member` 행을 지우고 1·2 를 다시 부르면 **200 으로 뒤집힌다**(검사가 «멤버라서 닫혔다» 를 재고 있음을 증명) ② `canEnter` 를 `false` 로 바꿔 끼우고 7 을 부르면 `isPlatformAdmin === true` 로 뒤집힌다.
- 가드 `guard-invariants` 새 카테고리 `platformrole`: (1) `platform_role === 'platform_admin'` 직접 비교 줄 수 래칫(늘면 실패 — 새 코드는 `platformRole` 도우미를 쓴다) (2) (e) 목록 파일에 직접 비교가 남으면 실패. 대조군: 아무 라우트에 한 줄 심으면 FAIL.
- 장부 출력(분류별 줄 수)을 보고에 붙인다. 분류 못 한 줄이 0 이어야 한다.
- 이 단계가 배포되면 **아이린의 기율법률 화면이 바로 멤버 화면이 된다**.

### B2 — 화면 정리
- 워크스페이스 화면 안의 `platform_role` 직접 비교를 `business_role` 기준으로. 플랫폼 화면(`pages/Admin` · `App.tsx` 길목)은 그대로.
- 검사: `admin@test`(워크스페이스 6 멤버 준비 상태)로 Q sale 상세·프로젝트 이력을 3폭으로 열어 대표 전용 버튼이 **없다** / 준비 행을 지우기 전후로 뒤집히는지(대조군). 워크스페이스 전환 목록에 자기 워크스페이스만 나오는지(`GET /api/businesses` 가 첫 겹에서 보통 사용자 목록으로 바뀐다 — 플랫폼 화면의 워크스페이스 목록이 이 주소를 쓰고 있으면 `/api/admin` 쪽으로 옮긴다).

### A1 — 저장 구조 + 판정 한 곳 (동작 변화 0)
- `migrate-mail-viewers.js` · 모델 · `services/mailViewers.js` · `accessibleAccountIds` 위임 · 손 복사 7곳 교체 · `audienceOf` 위임.
- 검사: 전 메일함이 `'all'` 인 상태에서 **고치기 전후 결과가 같다** — 워크스페이스 6 의 owner·member1·member2 로 메일 목록 수·계정 목록·확인필요 수·오늘 점검 메일 수·`adoptionStages.connect_mail` 를 고치기 전(HEAD)·후로 찍어 차이 0. 기존 `--suite mailread`·`maillabel`·`mail` 초록.
- 가드 새 카테고리 `mailviewers`: `owner_user_id: null }, { owner_user_id:` 모양과 `owner_user_id IS NULL OR owner_user_id =` 가 `services/mailViewers.js` 밖에 0줄. 대조군: 한 줄 심으면 FAIL.

### A2 — 명단 API + 알림·후보·FAQ·책임자·담당
- §4.4 라우트 · `setViewers`/`removalImpact` · `mailNotify` · `candidateSignal`·`candidateAccess` · `emailFaqCluster` · `resolveResponsiblePatch`·담당 지정 검사 · `mailBroadcast` 신호 · 공용 생성 경로 `'list'`.
- 검사 `dev-backend/scripts/checks/mail-viewers.js`(새 · 실 HTTP · 워크스페이스 6 · `[확인용]` 공용 메일함 1개를 DB 에 직접 만들고 `is_active=0` 으로 수집 cron 에서 뺀다 + 스레드·메시지·첨부 1개씩):
  1. `'all'`: owner·member1·member2 모두 목록·상세·검색에서 본다.
  2. `'list'=[member1]`: member1 은 그대로. **member2 와 owner(명단 밖)** — 목록 0 · 상세 404 · 검색 0 · 계정 목록(Q mail)에 없음 · `GET my-notify` 에 없음 · 답장 미리보기 `forbidden_account` · 그 스레드 id 로 «모두 읽음»/일괄 처리 → `updated:0` **그리고 DB 의 그 스레드·메시지·참여자 행이 안 바뀜**(qmail ⑤) · 확인필요·메뉴 배지 수에서 빠짐 · `services/agent/tools/mail` 의 검색·읽기 도구 0건 · Cue 문맥(`cue_context`)에 그 메일 없음 · 고객 타임라인·Q sale 받은 편지에 없음.
  3. owner(명단 밖)도 `PUT …/viewers` 는 200(관리는 됨) · member1(멤버)은 403.
  4. member1 상세의 읽음 명단 = `[member1]` 1명(owner·member2 의 옛 읽음 행이 DB 에 있어도 안 나온다).
  5. `mailNotify.notifyInboundMail` 을 `notify` 를 바꿔 끼워 부르면 받는 사람 = `[member1]`. `'all'` 로 돌리면 3명(나간 멤버 시험 행·AI 는 어느 쪽에도 없다).
  6. 빼기: member1 을 책임자 + 스레드 답변 담당으로 지정 → `preview`(`[member2]` 로 교체) = `{assigned:1, responsible:true}` → `PUT` 의 `cleared` 가 **같은 수** → member2 의 «답변 필요» 에 그 스레드가 뜬다 · member1 의 읽음 커서 행은 DB 에 남아 있다.
  7. 0명: 명단 `[member2]` 에서 member2 의 멤버 행에 `removed_at` 을 찍으면(시험 뒤 복구) owner 는 보고 member1 은 못 본다.
  8. 빈 명단 `PUT` 400 `viewers_required` · 명단 밖 사람을 책임자·담당으로 지정 400 `not_a_viewer` · 다른 워크스페이스의 메일함 id 로 `PUT` 404.
  9. 업무 후보 알림 대상·FAQ 재료에 `'list'` 메일함이 안 들어간다.
  - **양성 대조군** `--mutate=all`: 시험 메일함을 `'all'` 로 되돌리고 2·4·5 를 다시 돌리면 **빨강**(닫힘 판정이 명단을 재고 있다는 증명). `--mutate=no-clear`: `setViewers` 의 담당 내리기를 건너뛰게 바꿔 끼우면 6 이 빨강.

### A3 — 첨부 파일
- `access_scope.fileLevelAllows`·`fileListWhereByLevel` + `mailViewers.attachmentGateSql`/`canViewMailFile`.
- 검사(`mail-viewers.js` 에 이어): `'list'=[member1]` 에서 member2·owner — Q file 목록에 그 첨부 없음 · 내려받기 403/404 · 파일 검색 0 · AI 파일 도구 0; member1 은 200. `'all'` 메일함 첨부·보통 파일 목록 수는 고치기 전후 차이 0(워크스페이스 6 세 역할). 대조군: 조건을 대표 지름길 **뒤로** 옮겨 끼우면 owner 내려받기가 200 으로 뒤집혀 빨강.
- 파일 목록 응답 시간을 고치기 전후로 잰다(워크스페이스 6 · 3 — 조건이 목록마다 돈다. 1.5배를 넘으면 인덱스부터 확인).

### A4 — 화면
- `MailViewersSection.tsx` · `MailResponsibleSection` 후보 좁히기 · 설정 목록 «내게는 안 보임» · `viewers_changed` 수신 · i18n ko/en.
- 검사 `scripts/e2e` 새 스위트 `mailviewers`(첫 줄 `require('./lib/mem-slot')`): 폰·태블릿·데스크탑 3폭에서 명단 부품이 **보인다**(`elementFromPoint` + 조상 잘림 + 스크린샷) · 빼기 확인창 문구의 건수 = 서버 `cleared` 수 · 저장 뒤 다른 탭(member2)의 Q mail 에서 그 메일함이 새로고침 없이 사라진다 · ko/en 문구. `guard-invariants --category=i18n`·`parity`. 대조군: 부품을 `display:none` 으로 가리면 «보인다» 가 빨강(빌드된 locales 를 바꿔 대조할 때는 `.json.gz` 도 같이).
- «확인할 곳»: `https://dev.planq.kr/business/settings/mail-accounts` `[as=owner ws=6]` · `https://dev.planq.kr/mail` `[as=member2 ws=6]`.

### 문서(각 단계 커밋에 같이)
- `.claude/rules/qmail.md` — ⑬ «공용 메일함 볼 수 있는 사람» 추가 · ⑧ 의 «수신자 집합(회사=활성 멤버)» 을 «`mailViewers.viewerIdsOf`» 로 · ⑨ 의 «볼 수 있는 전원» 풀이.
- `.claude/rules/security-detail.md` — 플랫폼 관리자 규칙(§6.1) · 메일함 명단.
- `docs/DECISIONS.md` — **D61**(공용 메일함은 «모든 멤버/고른 사람만» · 명단 밖 대표·관리자에게도 닫힘 · 새 공용 메일함은 고른 사람만으로 시작) · **D62**(플랫폼 관리자는 자기가 들어가 있는 워크스페이스에서 그 역할을 따른다 — D18 의 «platform_admin 은 종전대로» 를 멤버인 워크스페이스에 한해 바꿈). D18·D21 은 «살아 있음» 그대로 두고 지키는 곳에 D61·D62 를 덧붙인다.
- `docs/ADMIN_VISIBILITY_DESIGN.md` §1 표에 메일함 줄.

---

## 8. 운영 반영

1. 배포 순서: `migrate-mail-viewers.js`(슬롯 · 코드보다 먼저) → 코드. 옛 메일함은 전부 `'all'` 이라 **배포 순간 달라지는 화면이 없다**(새로 연결하는 공용 메일함만 «고른 사람만»). 달라지는 것 하나: 새 메일 알림이 나간 멤버·AI·Q mail «없음» 멤버에게 더는 안 간다.
2. 롤백: 코드만 되돌리면 된다(칸·표는 남아도 옛 코드가 안 읽는다). `'list'` 로 바꾼 메일함이 있으면 롤백 동안 전원에게 다시 열리므로, 롤백 전에 `SELECT id FROM email_accounts WHERE viewer_mode='list'` 수를 보고에 적는다.
3. **기율법률(워크스페이스 17) — Irene 지시 범위의 운영 쓰기**(B1 배포 뒤 · 마른 실행 → 적용 · 감사 로그):
   - 아이린(user 1)의 워크스페이스 17 Q mail 메뉴 권한을 «없음» 으로(`business_member_permissions` — 아이린 행 하나만 바뀐다). B1 뒤에는 이것으로 메일·메일 알림 대상(A2 뒤)·AI 답에서 모두 빠진다. **고객의 메일함 설정은 건드리지 않는다**(누가 어느 메일함을 볼지는 기율법률 대표 두 분이 정할 일 — 임의로 `'list'` 로 바꾸지 않는다).
   - A2 가 배포되기 전까지 아이린에게 가는 기율법률 메일 알림을 막으려면 `email_account_notify_prefs` 에 아이린 × 메일함 7·9·12 = `off` 3행(아이린 본인 설정 — 본인 지시).
   - 확인(읽기): 아이린 토큰으로 워크스페이스 17 대화 목록 = 참여 방만 · 메일 목록 403/0 · `email_thread_participants` 에 user 1 행 0(이미 지움 — 새로 안 생겼는지).
4. A 배포 뒤 기율법률 대표에게 «메일함마다 볼 사람을 고를 수 있다» 를 알리는 것은 고객 안내(외부 발송) — 하려면 Irene 지시로 따로.

---

## 9. 지켜야 할 것 (구현 중 바꾸지 말 것)

- `'all'` 메일함의 `viewableAccountIds` 결과는 지금과 **한 글자도 다르지 않다**(조건을 «깔끔하게» 더하지 않는다).
- 명단 판정에 `platform_role` 을 넣지 않는다.
- 첨부 조건은 지름길보다 **앞**.
- 일괄 처리의 «좁히는 인자»(`account_id`)는 `viewableAccountIds` 안에서만 교집합(qmail ⑤).
- 첫 겹에서 역할을 내리는 조건·`isPlatformSurface` 목록·(e) 목록을 바꾸는 것은 Fable `design`.
- 읽음·팔로우 행은 지우지 않는다(내리는 것은 담당·책임자·보는 중 표시뿐).

## 10. Irene 고를 것

**없다 — 아래는 정한 대로 진행한다.** 다르게 하고 싶으면 한 줄로 답하면 된다(전부 나중에 되돌릴 수 있다).

1. 옛 공용 메일함은 «모든 멤버» 로 남기고 새로 연결하는 것만 «고른 사람만» 으로 시작 — 권고. (반대안: 지금 있는 공용 메일함도 한꺼번에 «고른 사람만 = 지금 보던 사람» 으로 고정 → 다른 고객사에서 새 직원이 회사 메일을 못 보게 되는 변화가 예고 없이 생긴다.)
2. 아이린의 **자기 회사 워크스페이스** 에서도 플랫폼 관리자 통과가 없어져, 남의 «나만 보기»·«특정 멤버» 자료·팀 사적 대화가 더는 안 보인다 — 권고(규칙 하나). 필요하면 대리 로그인(기록 남음).
3. 기율법률에서 아이린의 메일은 «Q mail 메뉴 없음» 으로 닫는다(고객 메일함 설정은 안 건드림) — 권고.

## 11. 이번 범위 밖 (다음에 볼 것)

- `'all'` 메일함 첨부가 «Q mail 메뉴 없음» 멤버의 Q file 에 보이는 것(지금도 있는 틈 · 사실 5).
- 멤버가 아닌 워크스페이스에 대한 플랫폼 관리자 통과 자체를 없애고 `/api/admin`·대리 로그인만 남길지(고객 자료 보호로는 더 깔끔하다 · 스크립트·복구 절차 조사가 먼저).
- 워크스페이스에서 나간 멤버의 답변 담당 행(지금도 «담당 있음» 으로 남는다 — 명단에서 빼기와 같은 처리로 맞출지).
- 사람 이름 주소(hssong@·jwchoi@)가 공용으로 등록된 것을 개인으로 바꾸도록 안내하는 화면.

VERDICT: DESIGN-READY
