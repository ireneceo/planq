# 고객 업무 흐름 잇기 — Q sale ↔ 프로젝트 «지금 여기 · 다음 할 일» (설계 v1)

> 2026-12-07 · [Opus] 초안 → Fable 설계 판정(맨 아래) → 구현.
> 근거: `docs/CUSTOMER_FLOW_GUIDANCE_REVIEW_2026-12-07.md`(사실 + Fable 판정: 단계 안은 되고 단계 사이가 끊김 · 이동 4 · 운영 5 · 인지 3).
> Irene 답(12-07, 상황판): *"UI/UX에서 바로 제대로 인지할 수 있게 해줘. 완벽하게. 가능해? 고객이 바로 바로 프로젝트에서 Q sales에서 연결하면서 일 가능하게."*
> → 권고 «결함부터 고치고 결정 ①②③ 모두 B» 로 진행. 이 문서는 ②(성사 = 제안) ③(새 메뉴 없이 프로젝트 상단 줄 + 고객 화면 줄 + 위키) 범위.
> ①(고객에게 «확인 요청» — 고객 접근·외부 발송)은 **별도 설계**(이 문서 밖, §9).

## 0. 한 쪽 요약
**새 메뉴·새 표 없이**, 이미 있는 세 «단계»(고객 영업 단계 · 프로젝트 거래 단계 · 업무 상태)를 **읽어서 한 줄로 합친** «흐름 줄» 을
Q sale 고객 화면과 프로젝트 화면 **양쪽 맨 위에 같은 모양**으로 놓는다. 줄은 «지금 어디인지» 와 «다음 할 일 버튼 하나» 를 말하고,
버튼은 다음 화면으로 **정보를 이어서**(고객·프로젝트·계약) 데려간다. 자동 실행은 없다 — 전부 제안·이동이다.

## 1. 흐름 5칸 (화면 문구 — Fable 뼈대 판정 반영)
| 칸 | key | ko | en | 판정(읽기만) |
|---|---|---|---|---|
| ① | `inquiry` | 문의·상담 | Inquiry | 고객 sales_stage ∈ inquiry·consulting·proposal·negotiation, 연결 프로젝트 0 |
| ② | `contract` | 계약 | Contract | 프로젝트 거래 단계의 활성 칸이 quote·proposal·contract(서명 전) **또는** 고객 won 인데 프로젝트 0 |
| ③ | `work` | 진행 | In progress | 프로젝트 열림 + 열린 업무 있음(확인·수정 단계 아님) |
| ④ | `review` | 검토·전달 | Review | 열린 업무 중 컨펌 단계(reviewStage.inStage)·승인완료(done_feedback) 가 있음 |
| ⑤ | `settle` | 정산·마무리 | Wrap-up | 열린 업무 0(업무 ≥1 있었음) 또는 거래 활성 칸이 invoice·tax_invoice |
- **③ 이 몸통**: 고객 없는 프로젝트(kind internal·연결 고객 0)는 줄이 ③④ 두 칸만 그린다(①②⑤ 를 숙제처럼 안 보임).
- **돈은 옆 띠**: 청구·입금 상태는 칸이 아니라 줄 오른쪽 작은 칩(«청구 2 · 미수 1»)으로 — 선금·중도금처럼 ②~⑤ 어디서나 생긴다.
- ③↔④ 는 왔다 갔다 한다 — 칸은 «가장 앞선 칸» 이 아니라 **지금 사람이 움직여야 하는 칸**(§2 우선순위).

## 2. «다음 할 일» 하나 — 판정 우선순위 (서버 한 곳 `services/workFlowStatus.js`)
위에서 처음 맞는 것 하나. 각 항목 = `{stage, action_kind, label_key, link | intent}`. 문구는 i18n `flow.next.*`(ko/en).
1. **고객 → 프로젝트 없음** (고객 화면만): won → «프로젝트 만들기»(intent `create_project`, 고객 붙여서 연다) · proposal/negotiation → «프로젝트 만들어 견적·계약 진행»(같은 intent) · inquiry/consulting → 줄만 보여 주고 버튼은 기존 [상담 기록 추가].
2. **성사 제안**: 연결 고객의 stage ≠ won/lost 이고 그 프로젝트 계약이 서명 완료(`pickContractPost` 모두 signed) → «성사로 바꾸기»(intent `mark_won`, 확인 없이 한 번 누르면 `setStage(..,'won',{origin:'manual'})` — 이미 있는 라우트) + «아니요»(이 프로젝트에선 다시 안 묻기: 사람 단위 localStorage).
3. **거래 단계 다음 행동**(기존 `computeNextAction`) 중 **사람이 해야 하는 것**만: create_post·publish_post·request_signature·review_signature·create_invoice·send_invoice·mark_paid·mark_tax_invoice. (wait_* 는 4~6 뒤로 미룬다 — 기다리는 동안 업무가 다음 할 일이다.)
4. **업무 0개**: «업무 템플릿 불러오기» / «업무 추가»(업무 탭으로 + 템플릿 창 열기 `?tab=tasks&template=1`).
5. **컨펌 대기**(내가 컨펌자인 업무) → «확인 n건» (업무 탭 필터) · **승인완료**(담당자 마무리 대기) → «마무리 n건».
6. **열린 업무 0 + 업무 ≥1**: 거래 단계가 있고 청구 전 → «청구서 만들기»(기존 invoice 링크) · 청구 끝 → «프로젝트 마무리하기»(대표만, 닫기 창 열기) · 대표 아님 → 버튼 없이 «모든 업무가 끝났어요».
7. 나머지: 버튼 없이 칸만(«진행 중 · 업무 n개»).
- 권한: 버튼은 그 행동 권한이 있는 사람에게만(청구 = Q bill 메뉴 권한·재무 권한, 닫기 = 대표, 성사 = Q sale 쓰기). 없으면 같은 문구를 **글자로만**(누를 수 없는 버튼을 두지 않는다).
- 고객(client 역할)에게는 줄을 그리지 않는다(내부 흐름). API 도 고객 403.

## 3. 화면
### 3.1 프로젝트 상세 — 탭 막대 바로 위 한 줄 (모든 탭 공통)
```
[← 목록]  프로젝트 이름                              ★ 채팅 메일 공유
┌─────────────────────────────────────────────────────────────────────┐
│ ①문의·상담 ─ ②계약 ─ ●③진행 ─ ④검토·전달 ─ ⑤정산   │ 다음: [청구서 만들기 →] │ 청구 1·미수 1 │ 고객: (주)브랜드 ↗ │
└─────────────────────────────────────────────────────────────────────┘
 개요 · 업무 · 일정 · 문서 …
```
- 높이 44px 한 줄(폰: 칸 이름 대신 점 5개 + 지금 칸 이름 + 버튼, 가로 넘치면 `overflow-x`). 접힌 머리(`head.collapsed`)에서는 숨김.
- **고객 칩**(연결 고객 client_id 있는 것) → Q sale 고객 상세 `/sale/:clientId` 로(새 탭 아님, 탭 안 이동). 2명 이상이면 «고객 2» 칩 → 작은 목록.
- 연결 고객이 없는 «고객 프로젝트»(kind client) → 칩 자리에 «고객 연결하기»(설정 탭의 참여 고객 카드로).

### 3.2 Q sale 고객 상세 페이지 + 우측 고객 패널 — 밴드2 아래 같은 줄
```
밴드1  김고객 · (주)브랜드                              [상담 기록 추가]
밴드2  고객 · 단계: 협상 · 12일째                 담당 · 이디자 [업무 추가] [목록]
흐름   ●①문의·상담 ─ ②계약 ─ ③진행 ─ ④검토·전달 ─ ⑤정산   다음: [프로젝트 만들기 →]
```
- 연결 프로젝트 1개 → 줄은 그 프로젝트 기준(§2) + «프로젝트: 이름 ↗». 2개 이상 → 줄은 «진행 중 프로젝트 n» 칩 목록(각각 지금 칸 점) — 고객 줄이 여러 프로젝트를 한 칸으로 뭉개지 않는다.
- **[프로젝트 만들기]**: 기존 `/projects?new=1&client=ID`(P0-a 로 고객 자체가 붙음). 만든 뒤 그 프로젝트로 이동(지금처럼) — 그 프로젝트 줄이 ②계약 다음 행동(견적·계약서 작성)을 이어서 말한다.
- 우측 고객 패널(`ClientPanel`)은 폭이 좁아 칸 이름 없이 점 5개 + 지금 칸 + 버튼 한 줄.
- **P0-d**: 고객 상세 페이지 밴드1 ⋯ 에 패널 ⋯ 과 같은 «만들기» 3개(청구서·프로젝트·계약서) — 항목 배열을 공용으로 빼서 둘이 같이 쓴다.
- **P0-c 계약서**: ⋯[계약서] = 연결 프로젝트가 1개면 그 프로젝트 문서 탭 «계약서 새로 쓰기»(`/projects/p/:id?tab=docs&new=1&category=contract`) · 여러 개면 고르는 작은 목록 · 0개면 «계약서는 프로젝트 안에서 써야 서명·청구가 이어져요 — 프로젝트를 먼저 만들까요?» 확인창 → [프로젝트 만들기]. 지금처럼 프로젝트 없는 빈 문서를 만들지 않는다.

### 3.3 확인 필요 — 새 항목 1종 (인지 경로)
- `sale_make_project`: **성사(won)인데 연결 프로젝트 0** 인 고객(내가 담당이거나 담당 없음 + 대표·관리자) → «성사한 고객 — 프로젝트를 만드세요» [프로젝트 만들기]. 성사 14일 지나면 안 띄움(옛 성사 고객이 쌓이지 않게).
- Q sale 메뉴 배지 합에 같이 들어간다(배지 계약 — 확인 필요 total 의 부분집합).
- 연체·계약 자동 청구 초안을 발행자 확인 필요에 넣는 것(Fable P1-e)은 **판정 조건 변경 + 배지 계약**이라 이 설계에 넣지 않고 별건(Fable decision).

### 3.4 빈 프로젝트 · 닫기 창 · 접수 알림
- 업무 탭 빈 화면: «업무가 없습니다» → «이 프로젝트에서 할 일을 정하세요» + [템플릿 불러오기] [업무 추가] (기존 버튼을 빈 화면에도).
- 닫기 창(`closeModalOpen`): 위에 요약 한 줄 — «안 끝난 업무 n개 · 안 보낸 청구서 n · 입금 대기 n» (0이면 줄 없음). 막지 않는다.
- 설문 접수(intake review 모드) 새 응답 알림 문구 → «새 상담 접수 — [사건 만들기]로 프로젝트를 여세요», 링크는 접수 목록(`SurveyIntakeList`).

## 4. 서버
- `services/workFlowStatus.js` 한 곳: `forProject(projectId, viewer)` · `forClient(businessId, clientId, viewer)`. 재료 = `projects`·`project_clients`·`clients.sales_stage`·`projectStageEngine.computeNextAction`·업무 집계(`taskListWhere` 로 보는 사람 기준 — 숨은 업무 수를 새지 않는다)·`invoices` 집계(재무 권한 있을 때만 금액 없이 건수).
- 라우트: `GET /api/projects/:id/flow`(프로젝트를 볼 수 있는 내부 멤버 — `canSeeProject` · 고객 403) · `GET /api/sale/:businessId/clients/:clientId/flow`(`routes/sale.js` readChain 과 같은 술어).
- 응답에 금액·이름·업무 제목 없음 — 칸·건수·action·link 만.
- 실시간: 새 소켓 사건 없음. 화면은 이미 듣는 `task:*`·`invoice:*`·`client:updated`·`project:*` 에 250ms debounce 로 다시 읽는다 + `useVisibilityRefresh`.

## 5. 문구 (ko / en)
- `flow.stage.inquiry` 문의·상담 / Inquiry · `contract` 계약 / Contract · `work` 진행 / In progress · `review` 검토·전달 / Review · `settle` 정산·마무리 / Wrap-up
- `flow.next.label` 다음 / Next · `flow.next.create_project` 프로젝트 만들기 / Create project · `flow.next.mark_won` 성사로 바꾸기 / Mark as won · `flow.next.mark_won_hint` 계약 서명이 끝났어요 / Contract fully signed · `flow.next.not_now` 아니요 / Not now
- `flow.next.add_tasks` 업무 정하기 / Plan tasks · `flow.next.review_n` 확인 {{n}}건 / Review {{n}} · `flow.next.finish_n` 마무리 {{n}}건 / Finish {{n}} · `flow.next.close_project` 프로젝트 마무리하기 / Wrap up project · `flow.next.all_done` 모든 업무가 끝났어요 / All tasks done
- 거래 단계 행동은 지금 서버가 한국어 문자열(label/hint)로 준다 — 줄에서는 `action_kind` 로 i18n 키를 고른다(`flow.next.deal.<action_kind>`), 서버 문자열을 그리지 않는다.
- `qsale.stage.won_hint` 계약 서명이 끝났다 → «계약이 성사됐다 (서명이 끝나면 PlanQ 가 바꿀지 물어봐요)» / «Deal won (PlanQ asks once the contract is signed)».

## 6. 하지 않는 것
- 새 메뉴·흐름 대시보드·사이드바 재배열 · 프로젝트/청구 자동 생성·자동 닫기·자동 성사 · 영업 단계와 거래 단계를 한 표로 합치기
- 업무 후보 한 곳(다른 방 Phase 2) · 고객에게 확인 요청(§9) · 연체를 확인 필요에(별건)
- 고객 없는 팀에 ①②⑤ 보이기

## 7. 위키
- 새 글 `customer-work-flow` «고객 일: 문의에서 정산까지» — 5칸 · 각 칸의 화면 · 흐름 줄 읽는 법 · 고객 없는 팀은 ③④만. 시작하기 칸 «팀 적응 5단계» 다음.
  팀 적응 5단계의 5단계(고객과 함께) 줄에 [안내 글] 로 이 글.

## 8. 검증 (자체 — 실호출·3폭)
- 서버: 시나리오 표(고객 inquiry·프로젝트 0 / won·프로젝트 0 / 계약 서명 완료·고객 협상 / 업무 0 / 컨펌 대기 / 열린 업무 0·청구 전 / 내부 프로젝트) × 기대 stage·action — dev 시험 워크스페이스 6 에 `[확인용]` 데이터.
  권한: 고객 403 · 다른 워크스페이스 404 · 숨은 업무가 숫자에 안 섞임(L1 업무 대조) · 재무 권한 없는 멤버는 청구 칩 없음.
- 화면: 프로젝트·고객 상세·고객 패널 × 390·820·1440 — 줄 보임(elementFromPoint)·한 줄·버튼 눌러 다음 화면이 정보 이어받음(새 프로젝트에 고객 칩 = 그 고객 / 계약서 새로 쓰기 분류 계약).
- P0-a 양성 대조: 고치기 전 번들로는 project_clients.client_id NULL, 뒤로는 = 고객 id.
- 가드: build · guard-invariants 전체 · health-check · e2e tenant · i18n·parity.

## 9. 별도 — 고객에게 «확인 요청»(결정 ① B)
초대된 고객(계정 있는 고객)에게만 업무 «고객 확인 요청» → 고객 알림 + 고객 화면에서 승인/수정요청. 고객 접근·외부 발송이라 **Fable 설계 먼저**(이 문서 구현 뒤 별 설계서 `docs/TASK_CLIENT_REVIEW_REQUEST_DESIGN.md`).

---

## Fable 설계 판정 (2026-12-07) — VERDICT: DESIGN-FIX → 아래 9건이 v2 스펙(§1~§4 와 다르면 이 절이 이긴다 · 재심 불필요)
1. **거래 단계는 «시작된 경우» 에만 앞세운다** — 프로젝트는 만들 때·거래 탭 열 때 거래 단계가 무조건 깔린다(project_actions.js 198-202 · routes/projects.js 2851-2855). 연결 고객 0 또는 내부 프로젝트면 거래 행동을 안 쓴다. 고객 프로젝트라도 거래 미착수(연결 문서·완료 단계·거래 문서·청구서 0)이고 업무 ≥1 이면 칸은 ③, 거래 행동은 보조 글자 링크만.
2. **칸은 보는 사람과 무관, 숫자만 보는 사람 기준** — 칸 판정(열린 업무 있음·검토 단계 있음)은 «나만 보기» 를 뺀 프로젝트 업무 전체의 참/거짓, 건수는 `taskListWhere`. 닫기 창 «안 끝난 업무 n» 도 같은 방식.
3. **고객 쪽 줄은 볼 수 없는 프로젝트를 새지도 0으로 세지도 않는다** — 볼 수 있는 것만 이름·칸, 나머지는 «다른 프로젝트 n개» 숫자만. «프로젝트 0» 판정(만들기 제안·확인 필요)은 실제 존재 여부.
4. **«성사로 바꾸기» 는 «다음» 자리를 차지하지 않는다** — 고객 칩 옆 보조 제안(«협상 → 성사로?»). 확인 없이 한 번 허용 + 누른 자리에 «성사로 바꿈 · 되돌리기». 조건: 고객 자체로 묶인 연결 고객이 정확히 1명 + Q sale 쓰기 권한자. 호출은 기존 단계 라우트(routes/sale.js 344).
5. **Q sale 쪽은 밴드3 이 아니다** — 고객 상세·우측 패널 모두 본문 첫 블록(같이 스크롤, 고정 아님, 밴드 부품 상속 금지).
6. **프로젝트 줄은 본문 높이 계산을 깨지 않는 자리에** — PageShell 머리 안(머리 접으면 같이 숨음) 또는 본문이면 높이 상수 한 곳에서 같이 뺀다. 판정 = `--suite projecttabs` 12탭×3폭.
7. **폰 390·좁은 패널에서 버튼이 밀려나지 않는다** — 좁은 폭은 `[지금 칸 이름 · 3/5]` + `[다음 버튼]` 둘만 고정. 돈·고객·성사 제안은 펼침 안.
8. **칸을 누르면 5칸 풀이가 열린다** — 점은 이동 단추가 아니다. 줄 왼쪽 누르면: 각 칸 한 줄 설명 · 지금 여기 · 그 칸의 화면 링크 · 고객·돈 요약 · 위키 링크. 모든 폭 공통, 별도 온보딩 팝업 없음.
9. **확인 필요 새 항목** — 필터는 기존 영업 버킷과 같은 메뉴 권한·담당 술어(saleBucket.js 42-47) · 14일 기준 `sales_stage_changed_at` · 성사 뒤 그 고객에게 청구서가 있으면 제외(프로젝트 필요 없는 성사의 출구) · `type:'sale'` 그대로 · ko/en · 배지 검사 양성·음성 대조군.
- 부수: 흐름 조회는 읽기만(`progressProject` 안 부름) · 청구 버튼(발송·입금·세금계산서)은 대표만, 멤버는 글자 · 고객 칩 링크는 Q sale 읽기 권한자만 · P0-c 프로젝트 0 → 만든 뒤 문서 탭 계약서 새로 쓰기로 착지.
- 비차단: dev «고객과 안 묶인 옛 프로젝트 고객 행» 수 세기 · 고객 줄 프로젝트 최대 3 + 더 보기 · ⑤ «정산·마무리» 통일 · «아니요» 기기 저장 유지 가능 · 위키는 구현 뒤 실제 문구로.
- 완료 검증: Fable 1회(P0-a · 흐름 조회 두 문 가시성 · 확인 필요 새 항목·배지 계약). 나머지 자체 검증. 시나리오 표에 «거래 미착수 + 업무 있음» · «내부 프로젝트» · «고객 2명» 추가.

## v2 구현 위치 (2026-12-07 · [Opus])
- 서버: `services/workFlowStatus.js`(forProject·forClient — 읽기만) · `routes/work_flow.js` `GET /api/work-flow/project/:projectId` · `GET /api/work-flow/client/:businessId/:clientId`(Q sale readChain) — 자기 접두어로 마운트(server.js, /api/sale 라우터들 뒤).
- 확인 필요 ⑦ `sale_make_project` — `services/todo/saleBucket.js` 끝(같은 ownerWhere · 14일 `sales_stage_changed_at` · 성사 뒤 청구서 있으면 제외 · 실제 project_clients 존재).
- 화면: `components/WorkFlow/FlowStrip.tsx`(inline·block 한 부품 + `useFlow` 실시간) · 프로젝트 = `PageShell titleAside`(머리줄 안 — 탭 본문 높이 불변) · Q sale 상세 LeftCol 첫 블록 · 우측 패널 고객 탭 첫 블록(narrow).
- P0-c·P0-d: `components/QSale/clientMakeActions.ts` 한 벌(패널 ⋯·상세 ⋯) — 계약서는 진행 프로젝트가 하나면 그 프로젝트 문서(분류 contract)로, 아니면 프로젝트 먼저.
- 닫기 창 «안 끝난 업무 n · 미수 청구서 n»(흐름 조회 숫자) · 업무 0 시작 상자(TasksTab) · `?template=1`.
- 도움말 `customer-work-flow`(seed-wiki-content.js · `--only=` 추가).
- 회귀: `node dev-backend/scripts/check-work-flow.js`(31개 — 칸 판정·거래 미착수·L1·가시성·고객 2명·내부·읽기 전용·확인 필요 양성/음성).
- 성사 제안 조건 «계약 서명 완료»(pickContractPost 서명 전부 signed) — 정확히 1명·Q sale 쓰기.
