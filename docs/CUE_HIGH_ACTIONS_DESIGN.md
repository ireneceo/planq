# Cue 전용 고위험 행동 1차 — 고객 보관 · 고객 삭제(초대 취소) (2026-12-07)

> Irene: *"Cue에게 권한을 더 줄 수 없어? 사용하는 유저의 권한만큼 사용할 수 있어야지. 어차피 우리 플랫폼 내의 소통 아니야?"*
> (Cue 가 «유상은(초대 중)은 삭제해야 해» 에 «직접 못 해요» 라고 답함)
> Fable decision B(2026-12-07) → Irene «권고대로»(2026-12-07). 이 문서가 바꾸는 옛 선:
> `docs/CUE_REGISTRY_FOLD_DESIGN.md` C «영구 금지: … 삭제 …» · `docs/AI_AGENT_INTEGRATION_DESIGN.md` HIGH «툴 자체를 두지 않는다».
> **외부 AI 앱(ChatGPT·Claude)·서버 열쇠에는 아무것도 열리지 않는다.**

## 0. 왜 Cue 만 되나
- 외부 AI 를 막은 까닭 = 건마다 사람이 PlanQ 화면에서 확인하지 않는 장기 토큰.
- 앱 안 Cue 는 쓰기를 실행하지 않는다 — 제안 카드만 만들고, 로그인한 본인이 [실행] 을 누르면 `POST /api/cue/execute-action` 이 본인 권한으로 행동 계층을 부른다. 화면 버튼과 같은 권한·같은 함수.
- 남는 위험 = 대화 내용(고객 메시지·메일 인용)이 유도한 제안을 습관적으로 누름 → 이름 다시 입력 · 한 카드 한 건 · 보관 먼저 권함 · 흔적 있는 고객은 Cue 로 삭제 불가.

## 1. 1차 범위
| 행동 | 이름(Cue 전용) | 권한(화면과 같음) | 되돌림 | 확인 |
|---|---|---|---|---|
| 고객 보관 / 되살리기 | `archive_client` (`status: archived|active`) | 대표·플랫폼 관리자 · 문의 고객(prospect) 409 `prospect_use_stage` · 되살리면 고객 한도 게이트 | 됨 | 빨간 확인 버튼 |
| 고객 완전 삭제(초대 중이면 «초대 취소») | `erase_client` (`client_id`, `confirm_name`) | 대표·플랫폼 관리자 | **안 됨** | 고객 이름 다시 입력(서버가 대조) |

`erase_client` 는 **흔적 없는 고객만** — 아래 중 하나라도 있으면 카드를 만들지 않고(`client_has_history` + 종류별 건수) 보관을 권하며 화면(고객 상세 ⋯ 삭제)으로 안내:
프로젝트 연결(`projectLinkWhere` — 화면 삭제와 같은 술어 + 이메일 옛 행) · 청구서 · 견적 · 정기 구독 · 게스트 링크 · 대화방 · 업무 · 문서 · 파일 · 메일 스레드 · 상담 기록 · 단계 이력(sales_stage 변화) · Q info.
→ 실제로 Cue 로 지워지는 것은 «초대만 보내고 아무 일도 없던 고객»·«잘못 넣은 빈 고객» 뿐. 「유상은(초대 중)」 같은 중복 초대가 이것.

**계속 화면 전용(이번에 열지 않음)**: 결제·환불·청구 발행·증빙 · 외부 메일·SMS 발송, 외부 초대 «보내기»·재발송 · 권한·역할 변경, 멤버 초대 취소·내보내기(멤버 = 권한 영역) · 워크스페이스 설정·삭제 · 20건 초과 일괄 · 반복 시리즈·예약 전이 · 흔적 있는 고객 삭제.
다음 확장은 «휴지통·보관이 있는 삭제»(업무·문서 등)만, 영역별 Fable 설계 뒤에.

## 2. 구조
- **레지스트리(`services/agent/registry.js`)에 넣지 않는다.** 새 파일 `services/cue_high_actions.js` 가 Cue 전용 정의(이름·zod 입력·preview·execute)를 갖는다. 외부 MCP(`EXTERNAL_TOOLS`)·`runTool` 어디에서도 이름이 안 보인다 — 「appOnly 표식」 이 아니라 **목록 자체가 다르다**(실수로 표식 한 줄이 빠져도 새지 않게).
- 실행 함수는 **행동 계층 한 곳** `services/actions/client_actions` 에 새로 둔다: `archiveClient(actor, businessId, clientId, want)` · `eraseClient(actor, businessId, clientId, {requireNoHistory})` · `clientFootprint(businessId, client)`. 화면 라우트 `POST /:id/archive`·`DELETE /:id` 도 이 함수를 부르게 옮긴다(규칙 두 벌 금지). 화면 삭제는 `requireNoHistory:false`(지금과 같음).
- `cue_tools.js`:
  - `TOOL_SCHEMAS` 에 두 도구 스키마를 더한다(`confirm_name` 은 모델에게 숨김 — 카드에서 사람이 쓴다).
  - `WRITE_TOOLS` 에 더해 루프가 «쓰기 → 제안만» 으로 다룬다(지금과 같은 길).
  - `proposeOne` → 이름이 Cue HIGH 면 `cue_high_actions.propose(p, name, args)`: 입력 검증 + 권한·대상 상태·흔적 판정을 **실행과 같은 함수로** 먼저 본다(거절될 카드는 안 만든다) + 카드(`danger:true`, 대상 이름·이메일·상태, 같이 사라지는 것, «되돌릴 수 없음», 이름 입력 칸) + **서명 토큰**(HMAC: user·biz·tool·client_id·status·만료 10분).
  - `executeTool` → Cue HIGH 면 `cue_high_actions.execute`: 서명 토큰 검증(만료·같은 사람·같은 워크스페이스·같은 대상) → 시간당 한도(사용자당 10건, `ephemeralStore`) → **실행 시점 재판정**(권한·상태·흔적·이름 대조) → 행동 계층 → 감사.
- 한 답에 HIGH 카드는 **1장만**, 다른 쓰기 카드와 섞이면 HIGH 만 남기지 않고 HIGH 를 빼고 «따로 요청» 안내(연쇄 실행 방지). 업무 묶음·자동 실행·Cue 자동 응답(고객방)에서는 HIGH 도구를 부를 수 없다(스키마에서 뺀다).
- 감사: 행동 계층 행 `client.archived|client.activated|client.deleted` + `via:'cue'` · runTool 감사와 같은 모양으로 `agent.erase_client` 1행(acting_for provider cue, args 의 confirm_name 은 남기지 않음).
- 실시간: 보관은 기존 `broadcastClient('client:updated')` · 삭제는 `client:deleted` 신호(id·business_id만) — 화면 목록이 다시 읽는다(지금 화면 삭제는 방송이 없음 → 같이 더함).

## 3. 화면(CueActionCard)
- `card.danger` 면 빨간 테두리 + 맨 위 경고 줄(«되돌릴 수 없어요» / «보관 — 나중에 되살릴 수 있어요»).
- `erase_client`: 입력 칸 «삭제하려면 고객 이름 «{name}» 을 그대로 입력» — 같을 때만 [삭제] 활성(서버가 다시 대조). 상태가 invited 면 제목 «초대 취소(고객 삭제)».
- 실행 버튼 tone danger. 만료(10분)면 «다시 요청해 주세요».
- 결과 줄: 보관/되살림/삭제됨 + 고객 화면 링크(삭제면 링크 없음).
- 문구 ko/en(`qhelper.tool.archive_client` 등).

## 4. Cue 가 말하는 법(프롬프트 규칙)
- 삭제 요청엔 먼저 보관을 권한다(«보관하면 목록에서 빠지고 나중에 되살릴 수 있어요»). 사용자가 삭제를 고집하고 흔적 없는 고객이면 `erase_client` 카드.
- 이름이 겹치면(같은 이름 고객 2명+) 카드를 만들지 않고 어느 고객인지 묻는다(이메일·회사·상태로 구별).
- 권한 없음(멤버)이면 «대표만 할 수 있어요».

## 5. 가드(새 `--category=cuehigh` + agentsurface 유지)
① `services/agent/**`·`mcp/**` 에 `archive_client`·`erase_client` 이름 0 ② `cue_high_actions.js` 의 도구 이름 목록 = cue_tools 가 섞는 목록(한 곳) ③ execute 에 서명 토큰 검증·한도·`confirm_name` 대조·재판정 호출이 있다 ④ HIGH 이름이 Cue 자동 실행 경로(`cue_task_executor`·고객방 자동 응답)에 0 ⑤ `client.destroy` 는 `services/actions/client_actions.js` 한 곳. 양성 대조군: ① 레지스트리에 이름 한 줄 → 빨강 · ③ 토큰 검증 줄 주석 → 빨강.
agentsurface 는 그대로(HIGH 이름·risk HIGH 금지) — 외부 표면 불변.

## 6. 검증
실호출(dev, owner ws6 · member ws6): 
1. 흔적 없는 [확인용] 초대 고객 → 제안 카드(서명·이름 칸) → 이름 틀림 400 → 맞음 삭제 → 재조회 404 · 감사 2행 · 소켓 신호.
2. 흔적 있는 고객(프로젝트 연결 1) → 카드 안 만듦 `client_has_history` · 화면 DELETE 는 지금처럼 됨(회귀 0).
3. 보관 → archived → 되살림 → 원래 상태(reactivatedStatusOf) · prospect 409.
4. 멤버 → 제안 단계에서 거절(owner_only) · execute 직접 호출도 403.
5. 토큰: 만료·다른 사용자·다른 client_id·토큰 없음 → 거절. 같은 카드 두 번 → 두 번째 404/변경 없음.
6. 한도 11번째 429.
7. 외부 MCP `tools/list` 에 두 이름 없음 · `runTool(외부 p,'erase_client')` unknown_tool.
8. Cue 대화 실측: «유상은 초대중 삭제해 줘» → 보관 권함 + (요청 시) 삭제 카드 · 「모든 고객 삭제」 → 1장/거절.
9. 카드 3폭(390·768·1440) 화면 — 빨간 경고·이름 칸·버튼 비활성→활성.
10. 가드 cuehigh 양성 대조 · guard 전체 · health · 빌드.

---

## v2 — Fable 설계 DESIGN-FIX 6건 반영 (2026-12-07)
1. **Cue 삭제 대상 좁힘**: `user_id IS NULL` 이고 status ∈ {invited, managed, archived} 만(prospect 는 Q sale 단계로 종결 — 제외). 입장한 고객(계정 있음)은 Cue 로 못 지운다.
   **흔적 표(전수 분류 — 정본 `client_actions.CLIENT_REF_TABLES`)**:
   - block(1건이라도 있으면 Cue 삭제 불가): calendar_event_attendees · calendar_events.target_client_ids(JSON) · client_contacts · client_interactions · client_subscriptions · conversations · documents · email_threads · files · guest_links · intake_cases · invoices · kb_documents · post_billing_terms · project_clients(+이메일 옛 행) · project_notes · quotes · survey_recipients · tasks · workspace_inquiries · client_stage_history **2행 이상**(생성 때 첫 행 1개는 허용).
   - allow: work_events(사건 기록 2년 보관) · client_stage_history 첫 행.
   - unrelated(이름만 같음 — OAuth 앱 id 문자열): agent_clients · agent_grants.
   가드: DB 모델 정의에서 `client_id` 칸을 가진 모델 전부가 이 표(block/allow/unrelated)에 있어야 한다 — 새 표가 생기면 빨강.
2. **서명 토큰 = 대상 묶음·만료 장치(권한 장치 아님)**: HMAC(용도 분리 키 = `JWT_SECRET` 에서 `cue-high-v1` 로 파생) · payload {jti, uid, biz, tool, client_id, want, name_hash(제안 때 DB 이름 NFC·trim sha256), exp 10분} · 비교 `crypto.timingSafeEqual` · **jti 1회용**(`ephemeralStore.consume` — 실행 성공 때 소비, 이름 틀림은 소비 안 함). 이름 대조: NFC·trim·연속 공백 1칸 · 정확히 같아야 · DB 이름이 비었거나 1자면 카드 금지(화면으로). 실행 때 DB 이름 해시 ≠ 토큰 name_hash 면 거절(`target_changed`).
   **한도 = 시도**: 실행 요청(이름 틀림 포함) 사용자당 시간당 10회.
3. **HIGH 는 `WRITE_TOOLS` 와 다른 Set(`HIGH_TOOLS`)**. `WRITE_ONLY_CHOICE` 는 WRITE_TOOLS 만(HIGH 미포함 — 그대로) · `buildProposedAction`(음성) · 업무 묶음 · execute 의 일반 경로는 HIGH 이름을 서버에서 거절. HIGH 제안은 `converse` 안 `proposeOne` 이 `surface:'help'` 일 때만.
4. **행동 계층 삭제 = 트랜잭션 + 고객 행 `LOCK.UPDATE`** — 흔적 판정(Cue 길)·연결 삭제·destroy 를 한 트랜잭션. 화면 길도 같은 함수(흔적 판정 없이) — `client_subscriptions`·`guest_links` 가 있으면 화면도 409 `client_has_billing_or_links`(옛 500). 권한(대표·플랫폼 관리자 + 메뉴 qsale write)은 함수 안에서 다시 본다. Cue 는 로그인 세션의 활성 워크스페이스만(cue execute 의 resolveBusinessId 그대로).
5. **카드 표시값은 서버가 DB 에서 다시 읽은 값만**(이름·이메일·상태·회사) — 모델 인자에서 가져오지 않는다. 가드 ④ 대상 파일 이름: `services/cue_orchestrator.js` · `routes/voice.js` · `routes/tasks.js` · `services/cue_task_executor.js` 에 HIGH 이름 0. 한 답에 HIGH 2장 이상이면 전부 빼고 «하나씩» 되묻는다.
6. **삭제 감사 oldValue = 고객 행 전체 스냅샷**(`stripClientSecrets` 거친 toJSON) + removed_project_links + via.

## v2 구현 뒤 — Fable 완료 검증 1차 FAIL 반영 (2026-12-07)
- **차단 B1** — 흔적 판정이 Q info 다중 고객 칸(`kb_documents.client_ids`, 둘째 고객부터 여기에만 들어감)을 안 봤다 → `CLIENT_JSON_COLUMNS`(kb_documents.client_ids · calendar_events.target_client_ids)를 `JSON_CONTAINS` 로 센다(단일 칸에 이미 잡힌 행은 빼고). 가드 cuehigh ⑥ 을 **칸 기준**으로(모델의 `*client_ids` 칸 전부가 목록에 있어야) + 양성 대조군.
- 비차단 반영: `survey_issues`(subject_type='client') 흔적에 추가 · 표가 없는 DB 에서 Cue 길은 «모르면 흔적 있음»(지우지 않음), 화면 길은 예전처럼 넘어감 · 되살리기·초대 취소 카드 단추 문구를 카드 종류대로.
- 혼합 요청 동작(정본): 한 라운드에 고객 카드와 다른 쓰기가 같이 오면 **다른 쓰기를 받고 고객 카드는 뺀다**(`high_risk_alone` 거절이 모델에게 돌아감). 모델이 규칙 문구대로 고객 카드만 먼저 내면 고객 카드 한 장. 어느 쪽이든 «고위험 카드는 혼자» 는 지켜진다.
- 남은 비차단: FK 없는 흔적 표는 판정~삭제 사이 끼어들기를 잠금으로 못 막는다(창이 짧고 스냅샷이 감사에 남음). 운영 배포 전 흔적 표 존재 점검 — 없으면 Cue 삭제는 거절로 떨어진다(안전 쪽).
