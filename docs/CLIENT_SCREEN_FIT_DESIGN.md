# 고객 화면이 고객에게 맞는가 — 전수 점검과 정리 (2026-12-28 · 방 c4fa6aea)

> Irene: *"고객으로 로그인했는데 받은청구서에 왜 탭들이 관리자랑 같아? 결제추적이 뭐야? 여기 화면이랑 기능 고객에게 적합하지 않은 거 없는지 다 체크해. fable"*

## 1. 실측 (시험 고객 client@test.planq.kr · ws 6 · 1440폭에서 주소 51개를 열어 봄)

고객 메뉴: 홈 · 대시보드 · 확인 필요 · Q talk · Q task · Q project · Q calendar · Q bill · 설정(내 프로필·내 알림)

### A. 고장·눌러도 거절되는 것
| # | 곳 | 사실 |
|---|---|---|
| A1 | 설정 › 내 알림 | 메뉴에 있는데 열면 «No access to this business» 한 줄. 알림 설정 API(`/api/notifications/prefs`)는 고객에게 200 — 화면이 앞서 직원 전용 워크스페이스 조회에 걸림(WorkspaceSettingsPage) |
| A2 | Q calendar «새 일정»·날짜칸 «+» | 서버 POST 403(고객은 일정 못 만듦) — 단추는 다 보임. «개인·팀·업무» 층 이름도 팀 말 |
| A3 | Q project › 업무 «+ 추진과제»·«추진과제(그룹) 추가»·그룹 이동·끌기 손잡이 | 서버 403 member_only |
| A4 | Q project 상세 «프로젝트 메일» 단추 | 고객은 /mail «접근 권한 없음» |
| A5 | Q task 상세: 업무 삭제(담당일 때 보임)·추가 담당자·연결하기 등 | 서버 DELETE 는 남이 만든 업무면 403. 만든 사람이라도 다른 사람이 관여하면 403 |
| A6 | 메뉴에 없지만 주소·탭으로 열리는 화면: /files · /info · /stats/* · /access-requests · /personal-vault · /settings · /notes | «불러오지 못했습니다»·«No access…» 또는 팀용 도구 화면. /docs 는 정상(공유받은 문서) |

### B. 받은 청구서 (Irene 지적)
- 탭 «청구서 · 결제 추적 · 증빙». 결제 추적 = 같은 청구서를 회차로 편 표(임박·완료·전체), 줄을 누르면 같은 상세. 고객 전용 기능 없음. 서버 숫자는 `billTabCounts.invoices` 하나만 옴(고객).
- 청구서 표: «고객» 열이 줄마다 자기 이름 · 상태 «발송됨/연체/N일 경과» · **«미열람»(자기가 안 읽었다는 직원용 표시)** · 검색칸 «청구번호·고객·…» · «방식 단일/분할».
- 상세: 단계 «발행 → 발송 → 일부 결제» · «수금 / 미수금» · 발신 칸 은행 «—» · 수신 칸 «국가: 개인»(개인 고객) · «고객 등록 정보». 결제 단추는 회색 «결제 안내 페이지 열기»(공개 결제 페이지 — 계좌·카드·송금 완료 알림·증빙 신청이 거기 있음). «담당자에게 문의» 단추는 `find-conversation` 이 고객에게 403 이라 **한 번도 안 나옴**(호출만 매번 거절).
- 증빙 탭: 문구는 이미 고객용. 표에 «수취자·사업자번호·발행기한·작업» 열.
- 목록 조회가 실패하면 오류 줄과 «청구서가 없습니다» 가 같이 뜬다. 결제 추적은 실패해도 «임박한 결제가 없습니다».

### C. 사내용 칸·말이 고객에게 보이는 것
| # | 곳 | 사실 |
|---|---|---|
| C1 | Q task 목록 | 탭 «오늘/이번 주 나의 업무·나의 전체업무·요청하기·참조·**나의 업무보고**», «계획 0h / 가용 40h · 실제 0h» 칩, 예측(h)·실제(h) 열, «오늘 내 업무» 팝아웃. 내 업무/전체 업무 전환(전체 업무 = 자기 프로젝트 업무 전부, 담당·지연 일수 포함) |
| C2 | Q task 상세 | 예측·실제 시간 칸(담당일 때 입력 가능), 자기평가 진행률, 외부컨펌, 추가 담당자, 컨펌자, 참조, 주요 업무, 태그, 관련 업무, 일일 기록. 상세가 열리면 오른쪽 통계 칸(가용시간·주간 업무 진척·**휴가 신청**)이 뒤에 그려짐(DOM 에 있음) |
| C3 | 대시보드 | 고객에게 홈·대시보드가 둘 다 있음(같은 집 아이콘). «이번 주 부하 3% · 예상 1.2h / 가용 40h», «주간 완료 업무», 미진행 업무 — 직원용 모양. D80: 고객 홈에는 그래프 없음 |
| C4 | 확인 필요 | «오늘의 업무 리뷰»(진행 프로젝트·기한 임박·주요 변경), «오늘 내 업무» 팝아웃 단추 |
| C5 | Q project | 카드: 진행률·지연 건수 ⚠·D+211, «전체 공개»(사내 공개 범위) 칩, ⋮ 메뉴. 상세 업무 탭: 팀 편집 표 그대로. 탭 = 업무·문서·노트·파일 |
| C6 | Q talk 오른쪽 «프로젝트 작업대» | 주요 이슈 0 · 프로젝트 메모(고객도 적을 수 있음 — 기존 결정) · «고객 (미지정)» |
| C7 | 새 소식(확성기) | 워크스페이스 운영자용 업데이트 글(회계 엑셀·급여·근태·AI 요금) 20건 배지 |
| C8 | 내 프로필 | 목소리 등록·전문도 1~5·«아이디 안전핀» 등 직원용 절 |
| C9 | 모든 화면 | 고객 세션이 부르는 직원 전용 API 거절: `/api/plan/:biz/status` · `/api/insights` · `/onboarding` · `/businesses/:id/members` · `/task-candidates` · `/api/tasks/tags` · `/api/clients/:biz` |

### D. 서버 응답(고객 토큰)
청구서 응답에 `meta.overdue_notify_count`·`last_overdue_notify_at`(직원에게 «독촉할까요» 알린 횟수)·`created_by`·`owner_user_id`·`marked_by_user_id` 가 들어감. 남의 청구서·고객 이메일·원가·영업 단계는 없음.
고객이 만든 업무: 담당·기간·제목·중요도 수정 200, 예측·실제 403(만든 사람일 때).

## 2. 판정 (Fable 원문)

VERDICT: 설계 판정 (읽기만 함 · 브라우저·빌드 안 띄움). Irene 에게 물을 것 없음 — 전부 화면 가리기·문구라 되돌리기 쉽고, 서버 권한은 하나도 안 넓힌다.

### 판정 0. 먼저 알아둘 것 (코드로 확인)
- A1 은 이미 작업 중이다: `WorkspaceSettingsPage.tsx` 미커밋 변경에 `clientNotifyOnly` 분기가 들어가 있다.
- `.claude/rules/qtask.md` 118행: dev 의 client@test 는 ws 6 에 멤버 행이 있어 **서버 일부 판정에서 고객으로 안 잡힌다**. 1절의 «담당일 때 예측·실제 입력 200» 같은 서버 값은 진짜 고객 연락처로 한 번 더 재야 한다. 화면 판정(`business_role === 'client'`)에는 영향 없다.
- 청구서 목록 응답에는 증빙 상태 칸이 없다(`InvoicesTab.tsx` 에 receipt 필드 0). 그래서 증빙을 목록에 접어 넣으려면 `routes/invoices.js`(돈 경로)를 고쳐야 한다 → 이번엔 증빙 탭을 남긴다.

### 판정 1. 받은 청구서 — 고객 모양
**탭** (`QBillPage.tsx` `CLIENT_TABS`): `['invoices','tax-invoices']` 둘. «결제 추적» 은 고객에게 없앤다(같은 청구서를 다시 편 표일 뿐이고, 회차는 목록 점과 상세 «분할 일정» 에 이미 있다).
- 고객 탭 이름은 새 키 `page.tabsClient.*` 로: invoices «청구서» / "Invoices" · taxInvoices «세금계산서·영수증» / "Tax invoices & receipts". 제목은 지금 `titleClient` 그대로.
- 옛 주소: 고객이 `?tab=payments`(또는 overview·expenses)로 오면 `tab` 만 지우고 replace 한다. `invoice=` 등 나머지 쿼리는 유지. `?tab=tax-invoices` 는 그대로 연다. `PaymentsTab` 은 고객에게 마운트하지 않는다.

**목록** (`InvoicesTab.tsx`, `isRecipient` 분기):
- 숨김: `ColClient` 열(머리말·줄 둘 다), `ViewedTag`(열람/미열람 — 직원용 표시).
- 검색칸: `invoices.searchPhClient` «청구번호·제목 검색» / "Search by number or title".
- 상태·필터 말은 고객용 키 `invoices.statusClient.*` 로 (필터 칩도 같은 말, 전체 = «전체»/"All"):
  - sent «결제 대기» / "Awaiting payment"
  - partially_paid «일부 결제» / "Partially paid"
  - paid «결제 완료» / "Paid"
  - overdue «기한 지남» / "Past due"
  - canceled «취소됨» / "Canceled"
- 방식 열: 머리말 `invoices.colClient.mode` «결제 방식» / "Payment plan" · 단일 «한 번에» / "One-time" · 분할 «{{count}}회 나눠 내기» / "{{count}} installments". 점 표시는 유지.
- 모두에게 해당하는 버그: 조회 실패 때 오류 줄과 «청구서가 없습니다» 가 같이 뜬다 → 빈 상태 조건에 `!error` 추가. `PaymentsTab` 도 실패 때 «임박한 결제가 없습니다» 대신 오류를 보인다.

**상세** (`InvoiceDetailDrawer.tsx`, `viewer === 'recipient'` 블록 611행~):
- 주 행동: 상태가 sent·partially_paid·overdue 이고 `shareUrl` 이 있으면 **주색(primary) 단추** `detail.recipient.pay` «결제하기» / "Pay now" (같은 `shareUrl` 새 창 — 계좌·카드·송금 알림·증빙 신청이 거기 있다). paid·canceled 면 보조 단추 `detail.recipient.openPage` «청구서 페이지 열기» / "Open invoice page". 옛 «결제 안내 페이지 열기» 문구는 고객 화면에서 안 쓴다.
- «담당자에게 문의»: recipient 는 `findConversationForClient` 를 **부르지 않는다**(`requireMenu('qbill','read')` 라 매번 403 — `routes/invoices.js:1091`). 대신 고객 홈과 같은 원천 `/api/client-home/:biz` 의 `conversation.id` 로 `/talk?conv=`, 없으면 `/talk`. 단추는 항상 보인다. 영어 «Ask the manager» → "Contact us", 한국어 «문의하기».
- 단계(`ProgressStepper`): recipient 면 2칸. `detail.progressClient.received` «청구서 받음» / "Received" → 마지막 칸은 partially_paid 면 «일부 결제», 아니면 «결제 완료» / "Paid". «발행·발송» 은 보낸 쪽 말이다.
- 합계: recipient 면 `detail.summaryClient.paid` «결제한 금액» / "Paid" · `outstanding` «남은 금액» / "Balance due".
- 발신·수신 카드: recipient 면 라벨 «보낸 곳» / "From" · «받는 분» / "Billed to". 값이 빈 줄(은행 «—»)은 안 그린다. «국가: 개인» 줄과 «고객 등록 정보» 는 숨긴다(개인 값이 «국가» 칸에 찍히는 것 자체가 라벨 버그 — 직원 화면은 별도 일).

**증빙 탭** (`TaxInvoicesTab.tsx`, `isRecipient`): «수취자»·«사업자번호»·«발행기한» 열은 숨긴다(자기 자신·직원 기한). «작업» 머리말은 «상태» / "Status". 지금 있는 «발행 완료/발행 예정» 과 안내문은 유지.

### 판정 2. 표 A·C 판정
| # | 판정 | 무엇을 |
|---|---|---|
| A1 | 지금 고친다(진행 중) | `clientNotifyOnly` 분기 마무리. 고객 세션에서 워크스페이스 조회 0회 확인 |
| A2 | 지금 고친다 | `QCalendarPage.tsx`: 고객이면 «새 일정» 단추·날짜칸 «+»·빈 칸 눌러 만들기(`handleCreateAt`·`handleOpenNew`)를 넘기지 않음. 층 토글(개인·팀·업무·Google) 줄도 숨기고 전 층 표시. 서버 403 은 그대로(CLIENT_ENTRY §5 «고객이 일정을 생성하게 하지 않는다») |
| A3 | 지금 고친다 | `pages/QProject/TasksTab.tsx`: 고객이면 «+ 추진과제»·그룹 추가·그룹 이동·끌기 손잡이 미표시. 업무 요청 추가와 줄 눌러 상세 열기는 유지 |
| A4 | 지금 고친다 | `QProjectDetailPage.tsx` «프로젝트 메일» 단추를 고객에게 미표시 |
| A5 | 지금 고친다 | `TaskDetailDrawer.tsx`(`myWsRole === 'client'`): 삭제는 **내가 만든 업무일 때만** 보이고, 403 이면 «다른 사람이 함께하는 업무는 지울 수 없어요» / "This task involves others and can't be deleted" 를 보인다. 추가 담당자·연결하기는 C2 에서 숨김 |
| A6 | 지금 고친다 | `routes/appRoutes.tsx` + `App.tsx` 두 표에 `roles: BIZ` 추가: `/files` `/info` `/stats/:tab` `/access-requests` `/personal-vault` `/settings` `/settings/:tab` `/notes` `/notes/:sessionId` `/me/feedback` `/me/cards` `/me/work-settings` `/profile/integrations`. `/docs` `/signatures/*` 는 손대지 않는다(고객이 받는 문서·서명). `ProtectedRoute.tsx`: 고객이 역할에서 막히면 «접근 권한 없음» 상자 대신 `/home` 으로 replace |
| C1 | 지금 고친다 | `QTaskPage.tsx`·`useTaskTab.ts`: 고객이면 ① «나의 업무보고» 탭 미표시, `?tab=weekly-review` → `requested` ② «계획/가용·실제» 칩 ③ 예측(h)·실제(h) 열 ④ «오늘 내 업무» 팝아웃 단추 숨김. 탭 «오늘/이번 주/전체/요청하기/참조» 는 둔다(컨펌·담당 업무가 거기 뜬다) |
| C1 전체 업무 전환 | 두는 게 맞다 | PERMISSION_MATRIX §7 — 본인 참여 프로젝트의 업무는 고객에게 여는 것이 기존 결정. 고객에게 이름만 «프로젝트 업무» / "Project tasks" 로 |
| C2 | 지금 고친다 | `TaskDetailDrawer.tsx` 고객이면 숨김: 예측·실제 시간 칸, 외부컨펌, 추가 담당자, 주요 업무, 태그(API 가 고객 403), 관련 업무 «연결하기», 일일 기록. 컨펌자·참조는 **읽기 표시만**(고치는 칩 숨김). 유지: 담당자·기간·중요도·진행률(담당일 때)·진행 단추·확인/승인·댓글·첨부. `QTaskPage.tsx:2957`: 고객은 상세가 열려도 오른쪽 통계 칸(가용시간·휴가 신청)을 **마운트하지 않는다** |
| C3 | 지금 고친다(작게) | 대시보드는 유지(확인 필요·이번 주 업무·일정·알림은 고객에게 쓸모 있음). `DashboardPage.tsx` 고객이면 «이번 주 부하» 카드와 «남은 N시간» 줄 숨김. `navMenus.ts` 대시보드 아이콘을 홈과 다르게. 홈과 합칠지는 이번 범위 아님 |
| C4 | 지금 고친다 | `TodoPage.tsx`: 고객이면 «오늘의 업무 리뷰» 와 «오늘 내 업무» 팝아웃 단추 숨김 |
| C5 | 일부 고친다 | 카드의 «전체 공개» 칩과 ⋮ 메뉴는 숨김. 진행률·지연 건수·D+N 은 둔다(자기 프로젝트의 사실, 업무 목록에서도 보임). 탭 4개 유지 |
| C6 | 지금 고친다(작게) | `QTalk/RightPanel.tsx` 고객이면 «고객 (미지정)» 줄 숨김. 메모는 기존 결정대로 유지 |
| C7 | 지금 고친다 | `MainLayout.tsx`: 고객이면 확성기 단추를 숨기고 `useWhatsNew` 도 부르지 않음. `/whats-new` 는 A6 목록에 추가 |
| C8 | 지금 고친다 | `ProfilePage`: 고객이면 목소리 등록·전문도 절 숨김. «아이디 안전핀» 은 계정 보안 기능이면 두고, 직원 기능이면 숨김(구현자가 그 절의 API 가 고객에게 200 인지로 가름) |
| C9 | 지금 고친다 | 7개 호출을 부르는 훅에 `business_role !== 'client'` 가드. 한 방에 다 못 하면 3절 검사의 `KNOWN_403` 에 이유와 함께 적고 줄여 간다 |
| D | 지금 고친다(자체 검증) | 고객 응답에서 `meta.overdue_notify_count`·`last_overdue_notify_at`·`created_by`·`owner_user_id`·`marked_by_user_id` 제거. `routes/invoices.js` 는 바로 검증 대상: 고객 토큰으로 목록·상세 키 부재 + 직원 응답 불변을 실호출로 잰다. meta 를 «남길 것만» 으로 바꾸는 것은 화면이 읽는 meta 키 조사가 필요해 별도 일 |

### 판정 3. 다시 안 생기게 — «고객에게 열린 주소 목록 한 곳 + 그 목록을 도는 검사»
1. `routes/appRoutes.tsx` 에 `CLIENT_OPEN_PATHS`(고객에게 여는 주소 정본) 를 둔다. `scripts/guard-app-routes.js` 에 한 줄 규칙 추가: **`roles` 가 없는 라우트는 반드시 `CLIENT_OPEN_PATHS` 에 있어야 한다**(없으면 실패). 새 화면을 만들면 «직원 전용(roles)» 인지 «고객에게도 연다(목록에 추가)» 인지 고르지 않고는 가드를 못 넘는다 — 지금처럼 기본값이 «모두에게 열림» 인 것이 A6 의 원인이다.
2. `scripts/e2e/canary-client-fit.js`: 고객으로 로그인해 `CLIENT_OPEN_PATHS` 를 돌며 ① `/api` 응답 403 이 0 ② 화면에 «No access»·«불러오지 못했습니다» 0 을 잰다. 고객 세션의 403 = 화면이 못 하는 일을 시키거나 직원용 호출을 하는 것이라, 새 단추·새 호출이 새면 여기서 걸린다. 양성 대조군 1개(가드 하나를 되살려 빨강 확인). 맨 위 `require('./lib/mem-slot')`.

### 판정 4. 빠뜨린 것 (코드로 확인)
- `ProtectedRoute` 역할 거절이 고객에게도 «접근 권한 없음 + 뒤로» 상자다 — A6 에 넣었다.
- `InvoiceDetailDrawer.tsx:240` 의 대화방 찾기는 `caps` 로 안 갈려 고객마다 403 을 만든다(#274 가 이력 호출만 막고 이건 남김). `invoiceCaps.ts` 에 `canFindChat: isStaff` 를 추가해 같은 자리에서 가른다.
- `navMenus.ts`: `me-notifications` 주소가 `/business/settings/notifications` 라 고객 주소줄에 «business/settings» 가 보인다 — 동작엔 지장 없어 둔다.
- 결정 기록: `docs/DECISIONS.md` 에 새 번호로 ① 고객 청구서 = 탭 2개·결제 추적 없음·고객용 상태 말 ② 고객에게 시간·가용·업무보고·새 소식 없음 ③ `roles` 없는 라우트는 고객 목록에 있어야 함. `.claude/rules/qbill.md`·`qtask.md` 에 한 줄씩.

### 판정 5. 한 방 우선순위
- **P1 (Irene 지적 + 고장)**: 1절 전부 · A1~A6 · 4절 대화방 찾기.
- **P2 (사내 말 가리기)**: C1 · C2 · C3 · C4 · C7 · 3절 가드 규칙(1번).
- **P3 (남으면, 못 하면 `[남은 일]` 로)**: C5 · C6 · C8 · C9 · D · 3절 검사(2번).
- 검증: 폰·태블릿·데스크탑 세 폭에서 고객·대표 둘 다. 대표 화면이 바이트 단위로 안 바뀐 것(탭 5개·열·단추)이 대조군. i18n 은 ko/en 같이, `guard-invariants --category=i18n`·`parity`.
- 이 판정에서 못 잰 것: 진짜 고객 연락처(멤버 행 없는 계정)로의 서버 응답, `/signatures/*` 가 고객에게 실제로 쓰이는지, «아이디 안전핀» 의 성격.

## 3. 구현하며 판정과 다르게 한 것 · 더 찾은 것
- `/me/feedback` 은 **막지 않았다** — 고객도 문의를 남기고 답이 달리면 알림이 이 주소(`/me/feedback?item=`)로 온다. 막으면 답을 못 읽는다.
- 직원용 주소는 `roles: BIZ` 가 아니라 `STAFF_ROLES`(대표·멤버·플랫폼 관리자) — 워크스페이스 없는 플랫폼 관리자가 쓰던 화면을 잃지 않게.
- 역할 목록·고객에게 여는 주소 목록은 화면을 끌고 오지 않는 `routes/clientAccess.ts` 한 곳. `App.tsx`(껍데기)와 `appRoutes.tsx`(앱 탭)가 같이 읽는다.
- 새 가드가 `/attendance` 가 `App.tsx` 쪽에서만 역할 없이 열려 있던 것을 찾아 막았다.
- C9(직원 전용 조회)는 화면마다 가리지 않고 보내는 문에서 가른다 — `services/clientScope.ts`·`staffFetch.ts`. 고객이면 보내지 않고 서버와 같은 403 을 돌려준다(권한 판정은 여전히 서버).
- D 는 `services/invoiceClientView.js` — 고객 응답의 `meta` 는 «남길 것만»(payer_label·receipt_issue·receipt_timing).
