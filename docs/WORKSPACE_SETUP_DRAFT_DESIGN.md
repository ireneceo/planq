# 워크스페이스 세팅 초안 — 기술 설계 + 틀·양식 내용 초안 (WORKSPACE_SETUP_DRAFT_DESIGN)

> 2026-12-21 · [Opus] 조사·기술 설계 초안 · 방 e26743cc · **구현 0**
> 상위: 전략 `docs/WORKSPACE_SETUP_STRATEGY.md` → 매칭 `docs/WORKSPACE_SETUP_MATCHING_DESIGN.md`(Fable DESIGN-READY)
> Irene 12-21 결정: ① 가 — 혼자 뼈대 + 업종 5개(에이전시·디자인·IT·컨설팅·전문서비스)만 깊게, 나머지 7개는 크기·부서 블록만 · ② 가 — 2~5명은 팀 없이 역할만 · ③ 가 — 6명+ «재무는 대표·관리자만» 미리 체크
> Fable: 이 사안은 설계 2회(전략·매칭)를 이미 썼다. 이 문서는 그 설계의 **기술 번역**이고 판단을 새로 하지 않는다 — 새 판단이 필요한 곳은 «⚑ 열린 점» 으로 남긴다. 권한 제안(③)과 되돌리기는 구현 끝에 Fable gate 대상.

---

## 0. 조사한 사실 (2026-12-21, 코드·개발 DB)

| 무엇 | 지금 | 이 설계에 주는 뜻 |
|---|---|---|
| 역할 사전 | 모든 새 워크스페이스에 **기본 역할 7개 자동**(기획·디자인·제작·영업·마케팅·운영·고객지원 / en Planning…) — `services/memberRoles.seedDefaults`, `models/index.js` afterCreate 훅 | 묶음 역할은 «새로 만들기» 가 아니라 **기본 7개와 맞춰 보기**: 같은 이름은 건너뜀 · 묶음에 없는 기본 역할은 미리보기에서 «안 쓰는 기본 역할 지우기» 줄(쓰인 곳 0일 때만) |
| 휴가 종류 | 시스템 종류 5개 code(annual·sick·family·other·unpaid) — `services/leaveTypes.js`, 지우지 못하고 끄기만 | 묶음은 종류를 **만들지 않고 켜고 끈다** · 반차는 종류가 아니라 신청 단위(`leave_requests.unit` half_day·am/pm)라 따로 만들 것 없음 |
| 근태·급여 | `businesses.modules` — 기본 attendance:true · payroll:false (`services/modules.moduleOn`) | 혼자·2~5명은 attendance **끄기**를 제안 · 급여는 그대로 꺼짐(16명+만 켬 제안, 체크 꺼짐) |
| 급여 권한 | 이미 대표 + 지정 담당자만(`services/payrollAccess`) | 매칭 설계의 «급여 좁히기» 는 **할 일 없음** — 권한 제안은 재무 하나뿐 |
| 재무 권한 | 멤버 기본 권한 `businesses.permissions.member_defaults.qbill`(none/read/write, 시스템 기본 write) — `PUT /:biz/member-defaults`(owner/admin) · 발행·결제 마킹은 이미 owner 전용 | ③ = `member_defaults.qbill = 'none'` 한 줄 |
| 업무 틀 | `task_templates` is_system 9개(WordPress·React·마케팅 캠페인·콘텐츠 시리즈·신규 고객사 온보딩·견적·계약·제작·납품·채용·분기 회고·쇼핑몰) · 항목 `task_template_items`(순서·시작일 차이·기간·role_hint·workstream) · `is_default` 칸(«워크스페이스 기본 템플릿(자동 추천)») | 시스템 틀은 이미 모두에게 보인다 → **복사하지 않고 «추천 표시»** 만. 매칭 설계의 «10개» 는 실제 9개 |
| 문서 양식 | `document_templates` is_system 13개: 견적서(KO)·청구서(KO)·용역 계약서·근로계약서 6종(ko/en)·NDA·제안서·작업 명세서(SOW)·회의록. kind ENUM 에 report 없음(custom·sop 있음) | **영어 견적서·청구서 시스템 양식이 없다** ⚑ · 월간 보고서 = custom |
| 추천 표시 장치 | 없음(틀·양식에 워크스페이스별 고정/추천 표 없음) | 새 표 `workspace_template_picks` |
| 메일 양식 글(견적 안내 등) | **저장할 기능이 없다** — 설정 «자동 발송 메일» 탭은 발신 이름·회신 주소·서명뿐, 메일 답장 양식 기능 없음 | ⚑ 1단계에서 뺀다(새 기능이 됨) |
| 공개 페이지 | `services/workspacePage` — intro(_en)·services[]·booking, `public_page_status` 기본 off | 초안은 이 칸에 쓰고 status 는 건드리지 않는다(= 비공개) |
| 상담 예약 | `services/booking.normalizeBooking` | 초안 = 꺼진 채 시간만 |
| 공휴일·근무 시간 | `businesses.holiday_country`(NULL=안 씀) · `businesses.work_hours` JSON | 묶음이 KR(또는 결제 나라)·평일 시간을 넣는다(미리보기에 보임) |
| «전체» 대화방 | 이미 워크스페이스마다 1개 자동(`services/team_channel`) | 묶음은 방을 만들지 않는다 |
| 조직 | departments → teams(팀장), `business_members.department_id·team_id·job_title·default_role` | 6명+ 팀·16명+ 부서 |
| 멤버 초대 | `POST /:biz/members/invite` 가 이미 **여러 메일(emails[])·dry_run·default_role·조직(resolveOrg)·접근 역할** 을 받고, 수락이 그 칸을 지킨다(`services/invites`) | 4장 «여러 명 초대» 는 **새 API 없이** (역할·팀) 묶음별로 이 문을 부른다 |
| 체크리스트 | `services/onboarding.js` 실데이터 계산 · 닫기만 저장 | 2단계 설정 홈이 여기에 «setup» 묶음을 더한다 |
| 운영 실측 | 27곳 중 혼자 20 · 업종 적힌 곳 4 | 기존 워크스페이스에는 첫 화면을 띄우지 않는다 |

---

## 1. 기능 정의

| 항목 | 내용 |
|---|---|
| 기능명 | 세팅 초안(Setup Draft) — 첫 접속 4장 + (2단계) 설정 홈 |
| 목적 | 새 워크스페이스가 질문 2~4개에 답하고 «이대로 시작» 한 번으로 크기·업종·부서·일하는 방식에 맞는 설정을 갖추게 |
| 누가 | 워크스페이스를 **새로 만든** 대표(owner). 관리자(admin)도 설정 홈에서 쓸 수 있음(권한 줄은 owner 만 적용) |
| 성공 기준 | 새 워크스페이스 중 «이대로 시작» 비율 · 24시간 안 메일 연결 · 7일 안 첫 고객/첫 프로젝트 — 0단계 숫자(위 실측)와 비교 |
| 1단계 범위 | 첫 접속 4장 · 미리보기·적용·되돌리기 · 메일 종류 짐작 · 여러 명 초대(역할·팀 추천) · 가입 설문 창을 4장 뒤로 |
| 2단계 범위 | 설정 홈(빠진 것 카드·한 번 적용) · 혼자→팀 전환 카드 · 측정 화면(관리자) |
| 비범위 | 메일 양식 글(기능 없음 ⚑) · Cue 말로 세팅 · 엑셀 붙여 넣기 정리 · 업종 7개 깊은 덧씌움 · 관리자 화면에서 묶음 고치기(1단계는 코드 안 데이터 파일) |

---

## 2. 묶음 데이터 — 코드 안 데이터 파일 (판 번호 붙음)

`dev-backend/config/setupBundles/` — **계산 없는 데이터만**. 읽는 쪽은 `services/setupDraft.js` 하나.
- `version.js` — `BUNDLE_VERSION = 1`(내용을 고치면 올린다 · 적용 기록에 남는다)
- `sizes.js` — 5단(solo·s2_5·s6_15·s16_50·s51) 뼈대: org 깊이·역할 상한·휴가 켤 code·근태·급여·권한 제안·초대 화면 종류
- `departments.js` — 부서 블록 10개: `key`(예 `dept.design`) · 이름 {ko,en} · roles[{key,ko,en}] · taskTemplates[키] · docTemplates[키] · navHints[메뉴키]
- `industries.js` — 12업종 덧씌움: 기본 방식[]·크기별 미리 체크 부서[]·틀 순위[]·양식 순위[]·페이지 서비스 초안[{ko,en}]·근무 시간·안내 한 줄 키 · `deep:true` 는 5개(agency·design·it·consulting·professional)만, 나머지 7개는 부서 미리 체크만(틀·페이지 초안 없음 → «일반» 기본)
- `subIndustries.js` — professional: tax·legal·labor·other (1단계는 이것만 · 교육·건강·미디어는 2단계)
- `workstyles.js` — 6방식: 양식 넣기/빼기·틀 추가·예약 초안
- `templates.js` — 틀·양식 열쇠 → 시스템 행 찾는 값(이름 아니라 **`seed_key`** — 아래 3-3)

매칭 설계 6절 «배포 없이 고친다» 와 다르다: 1단계는 파일이라 고치면 배포가 필요하다. 관리자 편집은 2단계(쌓인 신호를 보고). 고친 판은 **새 워크스페이스에만** — 이미 만든 곳은 기록된 판 그대로.

---

## 3. DB

### 3-1 새 표 `workspace_setup_runs` — 한 번의 «이대로 시작»
| 칸 | 형 | 뜻 |
|---|---|---|
| id | INT PK | |
| business_id | INT FK businesses, CASCADE | |
| user_id | INT FK users | 누른 사람 |
| bundle_version | SMALLINT | |
| answers | JSON | {size, industry, sub_industry, workstyles[], departments[], custom_names[]} — 개인정보 없음 |
| preview_count / applied_count | SMALLINT | 미리보기에 있던 줄 · 켜고 만든 줄 |
| status | ENUM('applied','reverted','partly_reverted') | |
| reverted_at | DATETIME NULL | |
| created_at / updated_at | | |
인덱스 (business_id, created_at). 한 워크스페이스에 여러 번(혼자→팀 전환 때 또 한 번).

### 3-2 새 표 `workspace_setup_items` — 줄 하나 = 만든 것/건너뛴 것 하나
| 칸 | 형 | 뜻 |
|---|---|---|
| id | BIGINT PK | |
| run_id | INT FK runs CASCADE | |
| business_id | INT | 격리·조회용 |
| item_key | VARCHAR(80) | `role.pm`·`dept.design`·`team.design`·`leave.sick`·`tpl.task.brand_design`·`perm.qbill_none` … |
| kind | ENUM('department','team','member_role','leave_type','module','holiday_country','work_hours','template_pick','template_copy','member_default','public_page','booking') | |
| outcome | ENUM('created','updated','skipped_exists','skipped_off','skipped_not_owner') | 끈 줄도 남긴다(측정 «끈 비율») |
| target_id | BIGINT NULL | 만든 행 id(부서·팀·역할·pick) |
| renamed | BOOLEAN | 미리보기에서 이름을 고쳤나(측정) |
| before_value / after_value | JSON NULL | 값 바꾸기 줄(모듈·권한·근무 시간·공휴일·페이지)의 이전·이후 — **되돌리기 근거** |
| reverted | ENUM('removed','restored','kept_in_use','kept_edited') NULL | |
인덱스 (run_id) · (business_id, item_key).
★ «14일 안에 지움·30일 안 씀» 은 **저장하지 않는다** — 측정 때 target_id 로 원본 행을 다시 본다(onboarding.js 와 같은 원칙: 데이터와 갈라지는 플래그 금지).

### 3-3 새 표 `workspace_template_picks` — 이 워크스페이스 추천 표시
| 칸 | 형 |
|---|---|
| id | INT PK |
| business_id | INT FK CASCADE |
| template_type | ENUM('task','document') |
| template_id | INT/BIGINT |
| source | ENUM('setup','manual') |
| sort_order | SMALLINT |
| created_at | |
UNIQUE(business_id, template_type, template_id). 목록 API(업무 틀·문서 양식)가 이 워크스페이스의 pick 을 맨 앞에 «추천» 으로 정렬한다(지금 보이는 범위는 그대로 — 남의 틀은 못 건다: 시스템 행 또는 같은 business_id 행만).
시스템 틀·양식에 **`seed_key`** 칸(VARCHAR(60) NULL UNIQUE)을 더한다 — 묶음 파일이 이름이 아니라 열쇠로 찾게(이름은 고쳐질 수 있다). 새 시스템 틀 15개·양식 3개는 seed 스크립트가 seed_key 로 멱등 넣는다.

### 3-4 `businesses` 칸 하나
`setup_prompt` ENUM('pending','done','skipped') NULL — **NULL = 옛 워크스페이스(첫 화면 없음)**. `createWorkspace` 가 'pending' 으로 만든다. done = 적용함, skipped = «나중에».

### 3-5 마이그레이션
`dev-backend/scripts/migrate-setup-draft.js` — 멱등(표 셋 CREATE IF NOT EXISTS · 칸 두 개 ADD IF 없음 · 옛 행 setup_prompt 그대로 NULL) · 배포 슬롯에 코드보다 먼저. 시스템 틀·양식 넣기 `scripts/seed-setup-templates.js`(seed_key 멱등, 개발 → 운영 배포 슬롯). 롤백 = 코드만(표는 남아도 무해).

---

## 4. API — 새 라우트 파일 `routes/setup_draft.js` (마운트 `/api/businesses`)
모두 `authenticateToken + checkBusinessAccess` + owner/admin(`assertWorkspaceAdmin`). 고객·멤버 403.

| METHOD 경로 | 하는 일 |
|---|---|
| GET `/:biz/setup` | {prompt: setup_prompt, defaults: {industry, size_guess(사람 멤버 수), lang, country}, runs:[최근 3: id·status·applied_count·created_at], mail_hint} |
| POST `/:biz/setup/preview` {answers} | **쓰기 0.** 계산만 → {bundle_version, groups:[{group:'org'|'roles'|'leave'|'work'|'templates'|'documents'|'page'|'permission', items:[{key, kind, label, default_on, exists, locked_reason?, note_key?, count?}]}]}. 권한 줄 note = «멤버 N명은 청구 금액을 못 봅니다»(N = 지금 사람 멤버 − 대표 − 관리자 + 4장에서 부를 수 없으니 «지금» 기준, 0명이면 «앞으로 초대할 멤버는…») |
| POST `/:biz/setup/apply` {answers, bundle_version, items:[{key, on, name?}]} | 트랜잭션 하나 — 서버가 preview 를 **다시 계산**해 그 안의 키만 받는다(화면이 보낸 아무 키나 만들지 않음) · 이름 고침은 길이·금칙(역할 사전 `normalizeName`·`isJunk` 재사용) · 이미 있으면 skipped_exists · `perm.*` 은 owner 가 아니면 skipped_not_owner · 같은 워크스페이스 동시 적용은 businesses 행 FOR UPDATE · 끝나면 setup_prompt='done', 감사 `setup.apply`, 실시간 신호(아래) |
| POST `/:biz/setup/runs/:runId/revert` | owner 만 · 줄마다: 만든 행이 **쓰인 적 없고 고친 적 없으면** 지움, 값 바꾼 줄은 **지금 값 == after_value 일 때만** before_value 로, 아니면 kept_edited · 결과 목록 반환 · 감사 `setup.revert` |
| PUT `/:biz/setup/prompt` {status:'skipped'} | «나중에» — pending 일 때만 |
| GET `/:biz/setup/mail-hint` | 로그인 메일 도메인 MX 조회(2초 시간 제한·10분 캐시·도메인만 로그) → {provider:'google'|'microsoft'|'naver'|'daum'|'kakao'|'icloud'|'hosted'|'unknown', preset, email, connected, imap_prefill?} · 주소는 서버가 로그인한 사람 것만 읽음(`services/setupMailHint.js`) |

«쓰인 적 있나» 판정(되돌리기): 역할 = `memberRoles.usageCounts`>0 · 팀/부서 = 사람 배정 있음 · pick = 지워도 무해(항상 removed) · 휴가 종류 끄기 되돌림 = 그 종류 신청 있으면 kept_in_use · 모듈 = 값만 비교.
실시간: 적용·되돌리기 뒤 `business:<id>` 방에 기존 신호를 그대로 쏜다(`member_role:updated`·조직 `org:updated`(routes/org.js)·`permissions:updated` 는 멤버 개인 방) — **새 사건 이름을 만들지 않는다**.
한도: preview 분 30 · apply/revert 분 5(costGuard `perUserLimiter`) — 외부 비용은 MX 조회뿐.

멤버 초대(4장)는 새 API 없음 — 화면이 (역할, 팀) 같은 줄끼리 묶어 기존 `POST /:biz/members/invite {emails[], default_role, team_id/department_id, dry_run}` 를 부른다. dry_run 으로 받은 «보낼 주소 목록» 을 ConfirmDialog 에 그대로 적고 확인 뒤에 보낸다(외부 발송 확인 규칙).

---

## 5. 화면

### 5-1 첫 접속 — `pages/Welcome/SetupDraftPage.tsx` (경로 `/setup`)
- 언제: 로그인 뒤 현재 워크스페이스의 `setup_prompt==='pending'` ∧ 내가 owner → ModeGate 가 `/setup` 으로(전체 화면 · 결정 «가»). «나중에» → skipped → 대시보드, 설정 홈·대시보드 체크리스트에 «세팅 초안 만들기» 줄로 남음. 고객·멤버는 절대 안 감.
- 가입 설문 창(할인)은 setup_prompt 가 pending 이 아닐 때만 자동으로 뜬다(지금 «첫 워크스페이스 직후 1번» 조건에 한 줄).
- [1/4] 질문: 인원(5칩) · 업종(가입 값, 바꾸기) · 전문서비스면 세부 한 줄 · 일하는 방식(6칩, 최대 3) · 2명+면 부서 칩(크기별 문구, 미리 체크, «직접 입력»).
- [2/4] 미리보기: preview 결과를 **글자 그대로 전부**, 묶음(group)별 접지 않은 목록 · 줄마다 체크·이름 고치기(역할·팀·부서만) · 부서 끄면 딸린 줄 같이 꺼짐 · 권한 줄은 «누가 무엇을 못 보게 되는지» · «꺼짐/비공개» 딱지 · 버튼 «이대로 시작 (N개 만들기)» · «나중에 직접 할게요».
- [3/4] 메일: 맨 위 «N개 만들었어요» 한 줄 · mail-hint 로 버튼 하나(구글도 서버 칸이 채워진 연결 창 + 앱 비밀번호 — 구글 바로 로그인은 2026-08-19 부터 닫힘 `googleScopes.OAUTH_CONSENT_DISABLED` · 네이버/다음=서버 칸 미리 채운 연결 창 + IMAP 켜기 링크 3줄 · 모름=일반 연결 창) · «나중에».
- [4/4] 혼자 = «첫 고객 등록» + «첫 프로젝트 만들기» / 2명+ = 메일 여러 줄 붙여 넣기 → 줄마다 역할·팀 고르기(미리보기에서 만든 것 중 추천) → ConfirmDialog(주소 전부) → 보내기 · 건너뛰기. 51명+는 이 자리에 화상 세팅 안내 카드(신청 기능은 `docs/ONBOARDING_CALL_DESIGN.md` — 아직 없음 ⚑).
- 끝: 대시보드로 + «준비 끝 — 만든 것 N개» 한 번 띠(되돌리기 링크 → 설정 > 브랜드 탭 체크리스트 자리).
- 반응형: 폰 한 열 · 칩 줄바꿈 · 미리보기는 묶음마다 카드. 모달 없음(전체 화면 페이지). 로딩·에러·빈 상태(미리보기 0줄 = «기타 + 혼자 + 고객 없음» 이면 «만들 것이 없어요 — 메일 연결로 넘어갈게요»).
- i18n 새 네임스페이스 `setup`(ko/en) · 묶음 이름은 묶음 파일의 {ko,en}(서버가 워크스페이스 언어로 골라 내려줌 — 만든 행의 이름이므로 i18n 키가 아니라 글자).

### 5-2 되돌리기 자리
설정 > 브랜드 탭(체크리스트가 있는 곳)에 «세팅 초안: 12월 21일 11개 만듦 [되돌리기]» 한 줄 → ConfirmDialog(«쓰고 있는 것은 남깁니다») → 결과 목록.

### 5-3 2단계 — 설정 홈 (이 문서에선 자리만)
설정 첫 탭 «설정 홈» · `onboarding.js` 에 setup 묶음(메일·사람·역할 배정·휴가·공휴일·틀 추천·재무 권한·페이지) 계산 · 카드 3개 · 적용은 같은 `setup/apply` 에 키 하나만. 혼자→팀(첫 멤버 수락) 카드.

---

## 6. 검증 (구현 때)
- 서버 시험 스크립트: 검산 8사례(매칭 7절) 중 1단계 범위 5개(①④②⑤ + 3명 쇼핑몰=크기·부서 블록만)를 preview 로 돌려 **줄 목록이 문서와 같다**(골든) · apply → 행 생김 · 두 번 apply → 중복 0 · revert → 안 쓴 것만 지워짐(역할 하나 배정해 두고 kept_in_use) · 멤버 계정 403 · 다른 워크스페이스 403 · admin 이 perm 줄 → skipped_not_owner.
- 화면: `/setup` 폰·태블릿·데스크탑 3폭 · 옛 워크스페이스(NULL)는 안 뜸 · 고객·멤버 안 뜸 · 설문 창 겹침 없음.
- 가드: build · guard-invariants(i18n·parity·tenant) · health-check · `--suite tenant`.
- Fable gate(완료 검증 1회): 권한 줄(③)·되돌리기·apply 화이트리스트·초대 확인.

---

## 7. 틀·양식 내용 초안 (Irene 확인용)

1단계 범위(혼자 + 업종 5개 + 그 업종들이 쓰는 부서 블록)에서 **새로 쓸 업무 틀 15개 · 문서 양식 3개**. 매칭 설계의 «새로 19·6» 중 범위 밖(학원·시공·제조·건강·미디어·커머스용)은 2단계.
표기: 업무 `제목 (역할, 며칠째 시작·기간)` · ◆ = 마일스톤 · ↻ = 반복. 영어 제목은 구현 때 같이 쓴다(제목만 아래 괄호).

### 7-1 업무 틀
**T1 브랜드 디자인** (Brand design) — 디자인 · 약 4주
1. 브리프 받기·레퍼런스 정리 (디자이너, 1일째·2일)
2. 무드보드·방향 3안 (디자이너, 3일째·3일)
3. ◆ 고객 방향 확인 (PM, 6일째·2일)
4. 로고 시안 2~3안 (디자이너, 8일째·5일)
5. ◆ 고객 시안 확인·수정 1차 (PM, 13일째·3일)
6. 최종 로고·컬러·서체 확정 (디자이너, 16일째·3일)
7. 브랜드 가이드 문서 (디자이너, 19일째·4일)
8. ◆ 원본 파일 납품·청구 (PM, 23일째·2일)

**T2 상세페이지·홍보물 제작** (Detail page & promo design) — 디자인 · 약 2주
1. 원고·사진 자료 받기 (PM, 1일째·2일) · 2. 구성안(와이어) (디자이너, 3일째·2일) · 3. ◆ 구성안 확인 (PM, 5일째·1일) · 4. 디자인 시안 (디자이너, 6일째·4일) · 5. ◆ 시안 확인·수정 (PM, 10일째·2일) · 6. 최종 파일·사이즈별 출력 (디자이너, 12일째·2일) · 7. ◆ 납품·청구 (PM, 14일째·1일)

**T3 유지보수 요청 처리** (Maintenance request) — 개발 · 건마다
1. 요청 내용·화면 확인 (PM, 1일째·1일) · 2. 원인 파악·작업 범위·예상 시간 안내 (개발자, 1일째·1일) · 3. ◆ 고객 범위 확인 (PM, 2일째·1일) · 4. 수정 작업 (개발자, 2일째·2일) · 5. 테스트 서버 확인 (개발자, 4일째·1일) · 6. ◆ 고객 확인 후 반영 (PM, 5일째·1일) · 7. 작업 내역 기록 (개발자, 5일째·1일)

**T4 월간 성과 보고** (Monthly performance report) — 마케팅·에이전시 · ↻ 매달 1일
1. 지난달 수치 모으기(광고·채널) (마케터, 1일째·2일) · 2. 성과 분석·잘된 것/안 된 것 (마케터, 3일째·1일) · 3. 다음 달 계획 (마케터, 4일째·1일) · 4. 보고서 작성(월간 성과 보고서 양식) (마케터, 4일째·1일) · 5. ◆ 고객 보고·미팅 (PM, 5일째·1일)

**T5 프로젝트 착수** (Project kickoff) — 기획·PM·컨설팅 · 약 1주
1. 계약 범위·일정 정리 (PM, 1일째·1일) · 2. 착수 미팅 준비(안건·자료 요청 목록) (PM, 2일째·1일) · 3. ◆ 착수 미팅(회의록) (PM, 3일째·1일) · 4. 고객 자료 받기 (PM, 3일째·3일) · 5. 상세 일정·담당자 확정 (PM, 5일째·1일) · 6. 고객 대화방에 일정 공유 (PM, 6일째·1일)

**T6 주간 진행 보고** (Weekly progress report) — 기획·PM·컨설팅 · ↻ 매주 금요일
1. 이번 주 한 일·다음 주 할 일 정리 (PM, 1일째·1일) · 2. 막힌 것·고객 확인 필요 정리 (PM, 1일째·1일) · 3. ◆ 고객에게 보고 (PM, 1일째·1일)

**T7 제안 준비** (Proposal preparation) — 영업·컨설팅 · 약 1주
1. 문의 내용·요구 정리 (영업 담당, 1일째·1일) · 2. 사전 미팅 (영업 담당, 2일째·1일) · 3. 제안 범위·일정·금액 산정 (영업 담당, 3일째·2일) · 4. 제안서 작성(제안서 양식) (영업 담당, 4일째·2일) · 5. 견적서 작성 (영업 담당, 5일째·1일) · 6. ◆ 제안 발표·발송 (영업 담당, 6일째·1일) · 7. 후속 연락 (영업 담당, 10일째·1일)

**T8 월 정기 관리** (Monthly retainer) — 일하는 방식 «정기» 공통 · ↻ 매달 1일
1. 이번 달 할 일 확인·고객 요청 받기 (담당자, 1일째·2일) · 2. 정기 작업 (담당자, 3일째·20일) · 3. 결과 정리 (담당자, 23일째·2일) · 4. ◆ 월 보고 (담당자, 25일째·1일) · 5. ◆ 정기 청구 (대표, 25일째·1일)

**T9 월 기장·신고 일정** (Monthly bookkeeping & filing) — 전문서비스 › 세무 · ↻ 매달 1일
1. 고객 증빙 자료 요청 (담당자, 1일째·1일) · 2. 자료 받기·누락 확인 (담당자, 2일째·5일) · 3. 기장 (담당자, 7일째·3일) · 4. ◆ 원천세 신고·납부 (담당자, 10일째·1일 — 매달 10일) · 5. 고객에게 결과 안내 (담당자, 11일째·1일)
(부가세·종합소득세 등 분기·연 신고는 일정 반복으로 따로 — 틀에 날짜를 박지 않는다 ⚑ 세무 일정 맞는지 Irene 확인)

**T10 신규 수임** (New engagement) — 전문서비스 공통 · 약 1주
1. 상담·사건/업무 내용 정리 (담당자, 1일째·1일) · 2. 수임 범위·보수 안내 (담당자, 2일째·1일) · 3. ◆ 수임 계약(수임 계약서 양식) (대표, 3일째·1일) · 4. 착수금 청구 (대표, 3일째·1일) · 5. 필요 자료 요청 (담당자, 4일째·1일) · 6. 자료 받기·검토 (담당자, 5일째·3일)

**T11 사건 한 건** (Case) — 전문서비스 › 법무 · 기간 열림
1. 사건 내용·쟁점 정리 (담당자, 1일째·3일) · 2. 자료·증거 정리 (담당자, 3일째·5일) · 3. 서면 작성 (담당자, 8일째·5일) · 4. ◆ 고객 서면 확인 (담당자, 13일째·2일) · 5. ◆ 제출·기일 (담당자, 15일째·1일) · 6. 결과 안내·다음 일정 (담당자, 16일째·1일)

**T12 자문 계약 월 관리** (Monthly advisory) — 전문서비스 › 노무 · ↻ 매달 1일
1. 이번 달 자문 요청 정리 (담당자, 1일째·25일) · 2. 급여·4대보험 변동 확인 (담당자, 5일째·3일) · 3. 규정·서식 검토 요청 처리 (담당자, 8일째·15일) · 4. ◆ 월 자문 내역 정리·청구 (대표, 25일째·1일)

**T13 월 마감·정산** (Month-end close) — 경영지원 · ↻ 매달 25일
1. 이번 달 청구서 발행 확인 (경영지원, 1일째·2일) · 2. 입금 확인·미수 정리 (경영지원, 3일째·2일) · 3. 세금계산서·증빙 정리 (경영지원, 5일째·2일) · 4. 지출·카드 내역 정리 (경영지원, 5일째·2일) · 5. ◆ 대표 보고 (경영지원, 7일째·1일)

**T14 신규 입사자 맞이** (New hire onboarding) — 경영지원 · 약 1주
1. 근로계약서 작성(근로계약서 양식) (경영지원, 1일째·1일) · 2. PlanQ 초대·역할·팀 지정 (경영지원, 1일째·1일) · 3. 장비·계정 준비 (경영지원, 1일째·2일) · 4. ◆ 첫날 안내 (팀장, 3일째·1일) · 5. 업무 인수 (팀장, 3일째·3일) · 6. ◆ 첫 주 면담 (대표, 7일째·1일)

**T15 고객 문의 처리** (Customer inquiry) — 운영·CS · 건마다
1. 문의 확인·분류 (CS 담당, 1일째·1일) · 2. 담당 부서 전달 (CS 담당, 1일째·1일) · 3. 답변·조치 (CS 담당, 1일째·2일) · 4. ◆ 고객 확인·종료 (CS 담당, 3일째·1일) · 5. 자주 묻는 질문이면 Q info 에 정리 (CS 담당, 3일째·1일)

### 7-2 문서 양식
**D1 월간 성과 보고서** (custom, 고객 공유) — 칸: 기간 · 요약 3줄 · 채널별 수치 표(노출·클릭·전환·비용) · 잘된 것 · 아쉬운 것 · 다음 달 계획 · 요청 사항
**D2 수임 계약서** (contract, 고객 공유) — 조항: 위임인·수임인 · 위임 업무 범위 · 보수(착수금·성공 보수·월 보수 중 택) · 지급 시기 · 비용 부담 · 자료 제공·비밀 유지 · 계약 기간·해지 · 서명. ⚑ 세무·법무·노무 각 협회 표준 서식과 다를 수 있다 — «일반 양식» 표시
**D3 고객 응대 지침서** (sop, 내부) — 칸: 응대 시간 · 첫 답 기준 시간 · 문의 종류별 담당 · 자주 묻는 질문 · 넘기는 기준 · 말투 원칙 · 환불·교환 기준

### 7-3 업종 5개 묶음 요약 (매칭 설계 4절에서 1단계 범위만)
| 업종 | 틀(혼자 = 앞 2) | 양식(시스템 + 새) | 페이지 서비스 초안 |
|---|---|---|---|
| 에이전시 | 마케팅 캠페인(있음)·T4 월간 성과 보고·신규 고객사 온보딩(있음) | 제안서·견적서·용역 계약서·D1 | 광고 운영 · 콘텐츠 제작 · 월간 관리 |
| 디자인 | T1·T2 | 견적서·용역 계약서·작업 명세서 | 로고·브랜드 · 패키지 · 웹 디자인 |
| IT | React 웹앱(있음)·T3·WordPress(있음) | 작업 명세서·용역 계약서·NDA·견적서 | 웹·앱 개발 · 유지보수 · 기술 자문 |
| 컨설팅 | T5·T6·T7 | 제안서·용역 계약서·NDA·회의록 | 진단 · 자문 · 교육 |
| 전문서비스 | 세무 T9·T10 / 법무 T11·T10 / 노무 T12·T10 / 기타 T10·T8 | D2·견적서·청구서 | 세무: 기장 대리·세무 신고·세무 상담 / 법무: 법률 상담·소송·계약 검토 / 노무: 노무 자문·급여 아웃소싱·노무 상담 |
일하는 방식 «정기» → T8 추가(이미 T4·T9·T12 같은 월 틀이 있으면 빼고) · «상담» → 예약 초안 · «판매만» → 견적·계약 양식 빠짐 · 경영지원 부서(16명+) → T13·T14 · 운영·CS 부서 → T15·D3.
나머지 7업종(교육·미디어·커머스·제조·건설·건강·기타)은 1단계에서 크기 뼈대 + 부서 블록(시스템 틀·양식 + 위 T13~T15·D3)만, 틀은 «견적·계약·제작·납품(있음)·신규 고객사 온보딩(있음)».

---

## 8. ⚑ 열린 점 (구현 전에 정할 것)
1. **메일 양식 글** — 저장할 기능이 없다. 1단계에서 빼고(이 문서 기본), 필요하면 «메일 답장 양식» 을 따로 만든다.
2. **영어 견적서·청구서 시스템 양식 없음** — 영어 워크스페이스 묶음은 용역 계약서(영문 있음)만 걸고 견적·청구는 «청구서 만들기» 자체(Q Bill)로 안내.
3. T9 세무 일정(원천세 10일)·D2 수임 계약서 조항 — 업계 맞는지 Irene 확인.
4. 51명+ 화상 세팅 안내 — 신청 기능(ONBOARDING_CALL_DESIGN 초안) 이 없어 지금은 문의 폼 링크.
