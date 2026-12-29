---
paths:
  - "dev-backend/routes/sale*.js"
  - "dev-backend/routes/client*.js"
  - "dev-backend/services/sale*"
  - "dev-backend/services/sales*"
  - "dev-backend/services/client*"
  - "dev-backend/services/qnoteOwnership.js"
  - "dev-frontend/src/pages/QSale/**"
  - "dev-frontend/src/components/QSale/**"
  - "dev-frontend/src/components/Clients/**"
  - "dev-frontend/src/components/Common/UserInfoPopover.tsx"
  - "dev-frontend/src/pages/Settings/Mail*"
  - "dev-frontend/src/components/ClientNotice/**"
  - "dev-frontend/src/components/Common/RecipientPicker.tsx"
  - "dev-backend/services/recipient*"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q sale — 고객 축·상담 기록·사람 아이콘

**Q sale (2):** **client_stage_history**, **client_interactions** (2026-09-11 신규 — 영업은 **새 고객 테이블이 아니라 `clients` 의 축**이다. 설계 docs/Q_SALE_DESIGN.md)
- `clients` 확장: `status` ENUM 끝에 **`prospect`**(문의 고객 = 계정 없음 + 초대 안 함) append · `sales_stage`(none→inquiry→consulting→proposal→negotiation→won/lost) · `sales_source` · `lost_reason/lost_note` · `phone` · `expected_amount/currency` · `last_touch_at`(파생) · 인덱스 2.
- **직접 관리 고객 = `clients.status='managed'`** (2026-10-15, Irene *"고객이 가입을 안 해도 관리자가 정보를 넣고 직접 관리하는 고객도"*) — 계정·초대 없이 정보만 관리하는 **정식 고객**(**한도 미포함** — 2026-11-15 아래 «한도 술어»). `active` 는 «계정이 연결된 고객» 이다 — 계정 없는 행을 active 로 만들지 않는다.
  관계 판정은 `services/clientAccess`(canInviteClient·emailEditable·reactivatedStatusOf) 한 곳, 응답 `can_invite`·`email_editable` 만 화면이 본다. 초대·등록 문은 `routes/client_invites.js`(초대는 `client_id` 로 같은 행 승격). 운영 `migrate-client-managed.js`(배포 슬롯, 백필은 수동 `--apply`). 설계 docs/CLIENT_MANAGED_DESIGN.md
- **고객 화면은 Q sale 하나다** (2026-10-16, Irene *"설정에 고객리스트와 큐세일즈에 고객이랑 또 따로 만들었어? … 합쳐서 제대로"*) — 옛 설정 > 고객(`/business/clients`)·고객 타임라인 페이지는
  없앴고 주소는 `components/Clients/LegacyClientsRedirect` 가 쿼리째 `/sale?tab=clients`·`/sale/:id` 로 넘긴다. 상세는 Q sale 패널·상세 페이지가 **같은 절**
  (`components/Clients/` — ClientStatusBanner·ClientRecordSections(사업자·증빙·정기 청구·메모)·ClientAuditHistory·ClientAddDrawer)을 얹는다.
  메뉴 권한 키는 `qsale` 하나(`clients` 폐지 — 옛 행은 `migrate-menu-key-clients.js --apply` 가 더 좁은 쪽으로, 배포 슬롯). 연결 프로젝트 판정은
  `clientAccess.projectLinkWhere`/`projectsByClient` 한 벌(client_id 또는 계정 contact_user_id). 설계 docs/CLIENT_SCREENS_MERGE_DESIGN.md
- **단계를 바꾸는 문은 하나다** — `services/salesStage.js setStage`(컬럼 + 이력 + 감사 + broadcast). `client.update({sales_stage})` 를 다른 곳에서 부르면 이력·실시간이 조용히 빠진다.
- **접근 종류는 컬럼이 아니라 파생이다** — `services/clientAccess.js accessKindOf`(guest/invited/member)와 같은 판정을 목록 필터도 쓴다(`accessWhere`). 프론트가 `user_id` 로 스스로 판정하지 않는다.
- **한도 술어도 한 곳** — `services/clientQuota.js`. **고객 한도 = 초대를 받아 입장한 고객**(`status='active'` + `user_id`) (2026-11-15, Irene *"초대해서 입장한 고객이 아니면 한도도달 아닌건데 … Q sales에 나오는 고객은 DB일 뿐인데"* · Fable 설계 DESIGN-READY).
  직접 관리(managed)·문의(prospect)·초대 대기(invited)·보관(archived)은 세지 않는다 — 직접 관리 고객 만들기·등록에는 한도 게이트가 없다. 문의 고객은 `prospects_max`(정식 ×3).
  대기 초대를 세지 않으므로 **게이트가 두 곳**: 초대 보낼 때·보관 복원 때 `plan.can('add_client')` + **입장할 때** `services/invites.assertClientSeat`(워크스페이스·프로젝트 고객 둘 다 · Business 행 잠금 · 이미 입장한 계정은 +0) → 409 `clients_quota_exceeded`, 토큰은 살아 있다(자리 나면 같은 링크) · 초대한 사람에게 앱 안 알림 1건.
  «정식 고객을 등록했나» 지표(여정·온보딩·활성화 단계·문의 깔때기)는 `registeredClientWhere`(옛 술어 — prospect 만 뺀 집합)를 쓴다. 화면 `quota_counted` 도 같은 판정(saleCommon). active 가 바뀌는 문은 `invalidateBusinessCache`(사용량 30초 캐시).
- **라우트는 세 파일이 한 접두어를 나눈다** — `routes/sale.js`(목록·상세·단계·타임라인) · `sale_interactions.js` · `sale_save.js`. 권한 체인·직렬화는 `services/saleCommon.js` 한 벌(베끼면 한쪽만 고쳐진다). 고객(client) 역할은 서버 `blockClient` + 프론트 `hasBiz('owner','member')` **같은 술어**로 막는다.
- **운영 적용**: `dev-backend/scripts/migrate-qsale.js`(멱등, ENUM 끝 append 3건 — `clients.status` · `notifications.event_kind` · `notification_prefs.event_kind`). **코드 배포 전에** 실행한다. 두 알림 테이블은 값 **순서가 다르므로** 한 목록을 공유하지 않는다. 롤백은 `prospect→archived`(invited 로 돌리면 라벨이 거짓이고 한도에 들어간다).
- **상담에 무엇이 들어오는가는 «관계» 로 가른다** (2026-09-16 박제 — Irene: *"상담리스트에 메일이 너무
  쓸데없이 많이 들어와. 그냥 신청하라는 홍보메일도 가져오면 어떻게 해?"*). 판정은
  **`services/saleMailCriteria.js` 한 곳** — ①우리가 답한 스레드 ②개인 주소(무료메일 개인 계정 ·
  회사 도메인이면 **이름 두 토막 이상**) ③사람이 올린 것. 그 외는 상담에 넣지 않는다.
  - ★ **확인완료(`archived`)한 것은 «행위로 증명된 관계» 일 때만 들인다**(우리가 답했다 / 사람이 올렸다).
    «확인완료 + 답 없음» 은 사람이 **보고 무시했다**는 가장 강한 신호다 — 거기에 주소 모양 추정을
    쓰면 Q mail 에서 치운 은행 알림·회람·스팸이 되살아난다(2026-09-17 실측: owner 화면 4 → **48**).
  - ★ **「후보」 칸은 2026-09-17 에 없앴다.** 운영에 쌓인 22건을 전수로 열어 보니 **진짜 문의 0건**
    (그 칸 = 관계 증거가 **없는** `candidateIds`. 2026-12-26 «문의 후보» 탭은 관계가 **있는** `autoIds` 라 다른 집합이다 — 아래 절) — 자동메일 오판이 모이는 자리였고, [상담으로 보내기] 0회 · [보관/무시] 7회로 **버리기만** 했다.
    좁히는 기준과 [상담으로 보내기] 문은 남는다(문이 없으면 놓친 것을 살릴 길이 사라진다).
  - **키워드로 가르지 않는다.** 그 길을 두 번 걸었고 두 번 다 샜다(발송전용 패턴·광고 표기·List-* 헤더).
    운영 실측 32건 중 진짜 문의는 7건이고, 그중 5건이 «우리가 답함» 또는 «개인 주소» 였다.
  - **놓친 것을 살릴 문은 남긴다.** 좁힌 기준과 **[상담으로 보내기]**(`POST /:biz/inbox/promote`)는
    **한 벌**이다 — 문이 없으면 놓친 문의를 살릴 길이 없고, 기준이 없으면 목록이 홍보로 덮인다.
    ★ 「후보」 **칸**은 없앴지만(위 불릿) **문은 그대로다.** 진입점 3곳:
    메일 목록 **우클릭**(행이 `<button>` 이라 안에 메뉴를 못 넣는다 → `AppContextMenu` 의
    `data-pq-context`) · 메일 상세 ⋯ · 채팅 메시지 툴바(고객 대화방만, 팀 대화방은 400).
  - **보관함 [되돌리기]도 승격으로 읽는다** — 사람이 "문의 맞다" 고 말한 것이다. 안 그러면 되돌려도
    후보로 떨어져 되돌리기의 뜻이 사라진다(실측으로 잡았다).
  - **목록과 집계는 `classifyMailThreads` 한 번**을 읽는다. 각자 세면 같은 술어가 두 벌이 된다
    (memory `feedback_same_value_multiple_formulas`). 회귀: `node scripts/e2e/run.js --suite salecriteria`.
  - **미등록 메일은 사람(바깥 주소) 한 줄이다** (2026-10-23, Irene *"같은 고객인데 메일이 여러 개 … 그룹핑"* · Fable 설계) —
    `services/saleMailBundle` 한 벌이 목록·숫자(email·needs_reply)·보관함을 묶는다(대표 = 최신 스레드, 답할 차례 = 하나라도,
    `meta.thread_ids`). 등록 뒤 고객 한 줄과 같은 단위다. 줄 단위 동작(✕·되돌리기·영구 빼기)은 `forEachInboxThread` 로 묶음 전부.
    «대응 끝» 상태는 두지 않는다 — 아래 09-18 절 그대로.

## 상담은 «고객에 달리는 기록» 이다 — 업무가 아니다 (2026-09-18 박제)

> Irene: *"프로젝트 고객 업무 이메일 들이 서로 연결된 것처럼 상담도 다 연결해야 하는데
> 업무처럼 취급되면 될지 프로젝트나 고객처럼 연결이 되어야 할지 모르겠는데."*

**상담은 `clients` 축에 달리는 기록(`client_interactions`)이다.** 업무처럼 자기 생명주기
(담당자·마감·상태 전이)를 갖는 1급 엔티티로 만들지 않는다.

- 업무는 «누가 언제까지 무엇을 한다» 라서 **상태가 변한다.** 상담은 «언제 무슨 접점이 있었다» 라서
  **변하지 않는다**(사실의 기록). 같은 틀에 넣으면 상담에 담당자·상태가 생기고, 그 순간
  "끝난 상담/안 끝난 상담" 이라는 뜻 없는 축이 하나 더 생긴다.
- **고객이 이미 허브다** — 채팅·메일·업무·청구·노트·일정이 전부 고객으로 모인다
  (`services/clientTimeline.js`). 상담을 그 옆에 나란히 세우면 허브가 둘이 되고, 둘은 반드시 갈라진다.
- 단계(`sales_stage`)는 **이미 고객의 컬럼**이다. 상담이 따로 서면 단계가 어디 붙는지 모호해진다.

그래서 모든 «상담으로 저장» 은 **같은 원장 한 곳**에 착지한다:

| 들어오는 곳 | 문 |
|---|---|
| 메일 — 목록 우클릭 · 상세 ⋯ · **상세 툴바**(2026-09-18 추가) | `POST /api/sale/:biz/inbox/promote` |
| 채팅 메시지 툴바 | 같은 문 (`kind='conversation'`) |
| **Q note 세션** (2026-09-18 추가) | `POST /api/sale/:biz/clients/:id/interactions` + `qnote_session_id` |
| 사람이 직접 | 같은 문 (고객응대 내역 추가) |

- **출처는 화면이 고르지 않는다** — `source_kind='qnote'` 는 서버가 **노트 소유를 확인한 뒤** 박는다
  (`services/qnoteOwnership.js` 한 곳, fail-closed). 화면이 보낸 문자열을 그대로 쓰면 원장에 거짓이 남는다.
  ★ `qnoteByEntity` 로 대신 묻지 않는다 — 그 문은 `visibility <> 'L1'` 이라 **개인 노트를 안 준다**.
  막 끝낸 내 회의는 대개 L1 이므로 그 문으로 물으면 **내 것도 "아니다"** 가 된다.
- **저장은 연결까지다** — 노트를 상담으로 저장하면 **노트 자체도 그 고객에 연결**한다(`session.client_id`).
  기록만 남기고 원본으로 가는 길이 없으면 «연결» 이 아니라 복사다. 되돌아가는 문은 상담 행의 **[노트 열기]**
  (`meta.source_kind==='qnote'` 일 때만 — `services/clientTimeline.js` 가 `source_kind`·`qnote_session_id` 를 싣는다).

### 사람 아이콘은 프로필로 간다 (같은 날)
> Irene: *"채팅에서 고객이나 멤버 아이콘 누르면 프로필로 가야지 고객프로필이랑 멤버 프로필."*

`UserInfoPopover` 는 멤버/고객을 이미 가려내고 있었지만 **막다른 길**이었다(이름·이메일까지만).
- 고객 → `/sale/:clientId` (Q sale 고객 상세가 곧 고객 프로필)
- 멤버 → `/business/members?member=:userId` — 멤버 상세 드로어는 **있었는데 URL 싱크가 없어**
  바깥에서 가리킬 방법이 없었다. 키는 `member.id` 가 아니라 **user_id** 다(부르는 쪽이 아는 것은 사람의 id).
- 둘 다 **새 탭**으로 연다 — 대화 중에 눌렀는데 보던 대화가 사라지면 안 된다.

**공개 페이지·창구 문의 폼 → «신규 문의» (2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §5 · Irene 결정 ③)** — 원장 `workspace_inquiries`(대화방·고객 행을 자동으로 만들지 않는다).
접수는 `services/workspaceInquiry.submit` 한 함수(두 문: `/api/guest/:token/inquiries` · `/api/public/workspaces/:slug/inquiries` — IP 리미터 인스턴스 공유). 스팸 기준(§5.2)은 계약 — 바꾸려면 Fable.
팀 화면은 상담 탭 맨 위 «신규 문의»(`components/QSale/InquirySection`·`InquiryDrawer`, API `routes/sale_inquiries.js`) · 고객 등록 = `save-as-client {from:'inquiry'}`(같은 중복 판정·문의 한도·setStage, 문의 내용이 타임라인 첫 줄) · 확인필요 ⑥ `sale_new_inquiry`(오너·관리자, Q sale 배지 안 — badges 부분집합 그대로) · 실시간 `inquiry:updated` 신호만.

## 고객이 접점이다 — 지난 메일 연결 · 등록 고객의 새 메일 (2026-11-27 · Fable 설계 · docs/QSALE_CLIENT_TOUCHPOINT_DESIGN.md)

> Irene: *"고객이 먼저 등록이 되고 고객이 가진 정보에서 온 이메일이나 문의는 상담문의 내용으로 자동으로 가져오게 … 이 이메일로 오는 모든 문의는 이제 고객의 이메일이 되는거지."*

- **고객이 생기거나 주소가 바뀌면 그 주소의 지난 메일을 붙인다** — `mailLink.afterClientAddressesChanged`(→ `linkPastThreadsForClient`) 한 문.
  부르는 곳: save-as-client(`services/actions/client_actions.saveInquiryClient`) · /invite · /managed · Q sale PATCH · clients PUT · 담당자 추가·변경·청구 담당·명함 · `prospect.afterProspectCreated` · 프로젝트 고객 초대.
  **새로 고객을 만들거나 주소를 쓰는 문을 더하면 이 한 줄을 같이 단다.** 범위 = 워크스페이스 전체 · from/to/cc · 주소 주인이 이 고객 하나일 때만 · 스팸 제외 · `client_id IS NULL` 만(sticky) ·
  우리 메일함·멤버·자동 발송 주소 제외 · **붙인 수는 응답에 싣지 않는다**(감사 `client.link_past_mail` 에 thread_ids).
- **등록 고객의 메일 상태는 `services/clientMailState` 한 벌**(보는 사람 메일함 · 비스팸 · pending = Q mail «답변 필요» 술어 `folderOf`) — 상담 목록 고객 행(대응 필요·제목·미리보기·시각)과 확인필요 ① 이 같이 쓴다.
  `client_interactions` 로 복사하지 않는다.
- **단계는 자동으로 바꾸지 않는다** — 단계가 none·won·lost 라도 답할 메일이 있는 동안만 상담 목록에 행(`meta.via_mail`)으로 보인다(단계 필터면 제외). 끄려면 `saleInbox.listConsults` 의 `viaMailIds` 가지 하나.
- **Q sale 배지에 메일을 더하지 않는다**(Q mail 이 센다) — 확인필요 ① «답 안 한 문의» 는 메일로 답했거나 답할 메일이 있으면 빠진다(좁히기만).
- 등록 고객의 새 메일은 **공용 메일함일 때만** `last_touch_at` 을 당긴다(개인 메일함 시각이 워크스페이스 전원에게 새지 않게).
- 운영 옛 데이터: `scripts/backfill-mail-links.js`(미리보기 기본 · `--business=` · 스팸 제외) — `--apply` 는 Irene 지시 뒤 수동(배포 슬롯 아님).

## 문의 후보 탭 — 메일은 확인해야 상담이 된다 (2026-12-26 · D107 · `docs/SALES_INTAKE_DESIGN.md` §10 · Fable 설계)
> Irene: *"고객이 아닌데도 너무 가져오는데? … 실고객리스트만 나오고 고객으로 예상되는 리스트 쉽게 보고 확인하게 … 업무 후보 처럼 문의후보를 두는거지."*
- 메일 중 상담에 바로 들어오는 것은 **사람이 올린 것·«늘 상담» 주소뿐**. 답장함·개인 주소는 `autoIds` = «문의 후보» 탭. 수동/자동 모드는 없다(`sales_intake.mail` 은 저장만 되고 읽지 않는다 — 다시 읽지 않는다).
- 목록·숫자는 `services/saleCandidates.listCandidates` 한 곳(한 줄 = 한 사람 · 90일은 최신 메일 기준 `CANDIDATE_RECENT_DAYS` · 검색은 묶은 뒤). **`candidateIds` 를 이 탭에 넣지 않는다.** 메일 줄 만들기는 상담과 같은 `services/saleMailRows`.
- 후보 [문의 아님] = `dismiss {from:'candidate'}` — **메일 분류·답변 필요를 바꾸지 않는다**(휴지통 «영구히 빼기» 도 — 최신 판단의 `scope:'candidate'` 를 본다). 이미 올린 메일이면 409. 직후 되돌리기 = `restore {to:'candidate'}`(`sale_inbox_reset` = 판단 없음). 상담 탭 ✕·휴지통 되돌리기는 종전대로.
- 줄 모양은 `components/QSale/saleRowStyles` 한 벌(상담·후보). 회귀 `dev-backend/scripts/check-sale-candidates.js` · `--suite salecandidates`.

## 고객 안내 메일 — 거래 안내만 (2026-12-28 · D112 · `docs/CLIENT_NOTICE_MAIL_DESIGN.md` · Fable 설계)
> Irene: *"워크스페이스에서 공식메일 보낼 수 없을까? … 유저가 자기 워크스페이스를 통해 메일 공지하는 거지."* → *"권고대로"*(거래 안내만, 작게)
- 문은 하나 — Q sales 고객 탭 [안내 메일](`components/ClientNotice`), **대표·관리자만**, 유료·체험만. 홍보·할인·이벤트는 보내지 않는다(D56) — 단어 검사 `services/clientNoticePromo` 는 막지 않고 확인을 받는다.
- **요청 안에서 메일을 보내지 않는다.** 줄(`client_notice_recipients`)만 만들고 `clientNoticeWorker` 가 한 통씩 — 집기는 조건부 UPDATE, **`unknown`(보내다 끊김)은 자동으로 다시 보내지 않는다**(이미 나갔을 수 있다 — 사람이 한 명씩).
- 받는 사람 검증은 `services/recipientResolve`·고르는 화면은 `Common/RecipientPicker` — 설문과 한 벌. 한도(월·하루·한 번·플랫폼 상한)는 `clientNoticeQuota` 한 곳, 버튼 주소 검사는 `clientNoticeUrl` 한 곳. 문서 공유 링크를 대신 만들지 않는다(사람이 누를 때만).
- **수신 거부는 워크스페이스×주소**, 이 메일에만 걸린다(청구·서명은 계속 간다). `/notice/stop/:token` 은 **여는 것만으로 아무것도 바꾸지 않는다**(메일 보안 장치가 먼저 연다). 고객 화면·API 로 우리 쪽에서 거부를 풀 수 없다 — 받는 사람만 푼다.
- 끄기 = `.env CLIENT_NOTICE_DISABLED=1`(전체) · `CLIENT_NOTICE_BLOCKED_WS=<번호,…>`(한 곳). 검사 `dev-backend/scripts/check-client-notice.js` · `--suite clientnotice`.

## 연결 제안 (2026-12-29 · D137 · `docs/LINK_SUGGEST_DESIGN.md`)
- 메일·문서를 고객에 **자동으로 붙이는 것은 메일 주소 완전일치(`mailLink`)뿐**이다. 이름·회사 도메인 단서는 `services/linkSuggest.js` 한 곳에서 판정하고 **묻기만** 한다. 단서·문턱 변경은 Fable.
- 문서↔고객(`post_clients`, 문 `services/postClients.js`)은 이름표다 — 고객·멤버에게 문서를 열어 주는 데 쓰지 않는다. 검사 `check-link-suggest.js` · e2e `linksuggest`.

## 고객 / 외부 파트너 (2026-12-29 · D140 · Fable 설계)
- 명단은 `clients` 하나. `kind === 'customer'` = 고객, 그 밖(vendor·freelancer·other) = **외부 파트너**. 술어는 서버 `services/clientAccess.isExternalPartner`·화면 `PartnerKindBadge.isExternalPartner` 두 곳뿐 — `kind !== 'customer'` 를 새로 쓰지 않는다.
- 권한은 고객과 같다(맡은 업무 + 고객에게 열린 것). 내부까지 봐야 하면 멤버 초대.
- 프로젝트에 추가할 때 이미 있는 고객의 유형은 **바꾸지 않는다** — 응답 `client_kind`·`kind_kept` 로 화면이 알린다. 유형은 고객 정보에서만 바꾼다.
- 고객·게스트 응답에 `kind` 를 싣지 않는다(`projectForClient` 가 지운다). 초대 토큰 조회만 `invitee_role: client|partner`.
- 초대 메일·알림은 파트너에게 «고객으로» 라고 쓰지 않는다. 검사 `dev-backend/scripts/check-external-partner.js`.

## 메일 요약 — Q mail 과 한 벌, 열기만 해서는 Cue 를 쓰지 않는다 (2026-12-29)

> Irene: *"메일내용을 요약해서 볼 수 있게 해야 하는데 … 요약보기 버튼이라도 … 메일 제목이랑 어설픈 상단 문구만 좀 보고 아무것도 활용할 수 없었어."*

- 만들기·재사용·저장은 `services/mailBrief.ensureThreadSummary` 한 곳(Q mail `/summarize` · Q sale `POST /inbox/thread/:id/summary`). 저장 칸은 `email_threads.ai_summary` 하나. 저장 시각 = 메일을 **읽은** 시각.
- 목록 첫 줄은 `savedSummaryLines`(저장본 · 낡지 않은 것만 · AI 0) → `meta.ai_summary_line`. 그리는 것은 `SaleInboxBits.InboxPreviewLine` 한 벌, 펼침·패널은 `MailSummaryBox` 한 벌. 자동으로 만들지 않는다(메일 수만큼 Cue 가 나간다).
- 볼 수 있는 스레드 = `saleCommon.findInboxThread`(볼 수 있는 메일함 · 스팸 제외). Q mail 이 꺼진 멤버에게는 요약도 없다.
- 요약 신호는 `mail:updated {thread_id, summary_updated}` — 본문을 싣지 않는다.
- 회귀 `node dev-backend/scripts/check-sale-mail-summary.js`(Cue 1회 씀).
