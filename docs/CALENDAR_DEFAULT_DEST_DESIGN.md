# 일정 기본 등록처 설정 · 구글 캘린더 반영 확인 (2026-12-14 · 방 10b5d050)

> Irene: *"내가 일정을 등록해달라고 큐에게 묻거나 등록을 직접할 때 일정을 기본적으로 어디에 등록할지 내가 선택하게 해줘. 설정을 해두게. 그리고 넣은 일정을 구글캘린더에 역으로 넣는게 제대로 되는지 확인해. 동기화 제대로 안되서 문제 많아."*

## 0. 지금 (코드 실측 · HEAD 68152afa5)

| 입구 | 공개 범위 기본 | 구글 체크 기본 | 결과 목적지 (`calendarSync.resolveTargets`) |
|---|---|---|---|
| 화면 새 일정 창 `NewEventModal.tsx:200-203,286-287` | L3(팀) | 팀 ON · 개인 ON | 팀 구글(쓰기 권한 시) + 내 구글(쓰기 동의 시) |
| Cue·외부 AI `create_event` `services/agent/tools/calendar.js:166-167` | **L1(나만)** — 모델이 `visibility:"team"` 줄 때만 L3 | (안 넘김 → event_actions 기본 ON) | **내 구글만**. 내 구글 쓰기 연결이 없으면 **어디에도 안 감** |
| Cue 카드 → 새 일정 창 seed | 카드 값(대개 L1) | ON | 위와 같음 |

- 두 입구 모두 쓰기는 `services/actions/event_actions.createEvent` 한 곳 → 커밋 뒤 `calendarSync.reconcile`.
- reconcile 결과(added/errors)는 **콘솔 로그뿐** — 화면·AI 응답 어디에도 «구글에 올라갔는지» 가 안 나온다. 실패는 연결 행(`last_error`·`last_sync_error`)에만 남는다.
- 그래서 «AI 로 넣은 일정이 구글에 없다» 가 **고장인지(토큰·권한)·규칙대로인지(나만 → 개인 구글 없음)** 사용자가 구분할 수 없다. 앞 방(edc056b4)의 유력 원인과 같다.
- 사람별 설정 칸 없음. 같은 모양 선례: `business_members.nav_prefs`·`table_prefs`(JSON, NULL=기본, 정규화 서비스 한 곳, migrate 스크립트 배포 슬롯).
- 운영 실데이터(Irene 워크스페이스 최근 30일 일정별 링크 유무·토큰 오류)는 이 방에서 운영 읽기가 권한 거절 — 7절.

## 1. 설정 — (사람 × 워크스페이스) «새 일정 기본»

칸: `business_members.calendar_prefs` JSON NULL
```
{ v:1, visibility: 'team' | 'private', gcal_workspace: bool, gcal_personal: bool }
```
- `team` = L3(워크스페이스 전체) · `private` = L1(나만). L2·L4·프로젝트 범위는 기본값으로 두지 않는다(일정마다 고르는 값).
- `gcal_workspace` 는 `private` 일 때 의미 없음(#126 — 비공개는 팀 구글 영구 금지). 저장은 하되 판정에서 무시.
- 정규화·읽기는 `services/calendarPrefs` 한 곳: `normalize(raw)` · `effective(userId, businessId)` → 항상 완전한 값.
- **NULL(안 정함) = 지금 동작 그대로** — 화면 `{team, true, true}` · AI `{private, true, true}` (`effective(…, {entry:'screen'|'ai'})`). 결정 Q1.

## 2. 적용 지점

1. **화면 새 일정 창** — 열 때 `GET /api/calendar/by-business/:biz/prefs`(본인 것) 로 초기값. seed(카드·업무에서 넘어옴)가 범위를 주면 그게 이긴다. 창 아래 한 줄 «기본값은 내 업무 설정에서 바꿈» 링크.
2. **AI `create_event`** — 모델이 `visibility` 를 **안 줬을 때만** `effective().visibility`. 준 값은 그대로(«나만 보게 해줘» 는 지켜진다). `gcal_sync_*` 도 effective 값을 넘긴다. 도구 설명 «Default private» → «Omit to use the user's default setting».
   - `create_meeting` 은 지금처럼 team 필요.
3. 업무 → 일정(taskToEvent)·예약·채팅 화상 미팅은 **바꾸지 않는다**(자기 규칙이 있다).

## 3. AI 응답에 «구글 반영» 을 싣는다 (침묵 차단)

`event_actions.createEvent` 가 reconcile 결과를 `done({ ..., gcal: {added, errors, targets} })` 로 돌려준다. AI 도구 결과에
```
google_calendar: { synced_to: ['workspace'|'personal'], not_synced_reason: null | 'private_no_personal_connection' | 'no_connection' | 'push_failed' }
```
→ 모델이 «구글에는 안 올라갔어요 — 개인 구글 캘린더 연결이 없어요» 를 말할 수 있다. 오류 원문은 싣지 않는다(코드만).
화면 POST 응답에도 같은 칸 — 새 일정 창이 저장 뒤 실패면 «구글 반영 실패» 안내(기존 CalendarSyncNotice 로 연결).

## 4. 설정 화면

`내 업무 설정`(/me/work-settings, `MyWorkSettingsPage`)에 «새 일정 기본» 카드 — **지금 워크스페이스** 기준(제목 옆에 이름).
- 공개 범위: [팀 전체] [나만]
- 구글 캘린더에 올리기: ☑ 팀 구글 캘린더 (연결 상태) · ☑ 내 구글 캘린더 (연결 상태)
- 고른 조합이 실제로 어디에도 안 가면 경고 한 줄 + [연결하기] (상태는 기존 `/cloud/status` 응답 재사용 — 새 상태 라우트 만들지 않음, routes/calendar.js:1097 주석).
- 자동저장(`AutoSaveField`). Q calendar 동기화 배너에서도 이 카드로 가는 링크 1개.
- 실시간: 저장 → `user:N` 에 `calendar_prefs:changed`(신호만) — 열린 새 일정 창은 다음 열 때 읽으므로 구독 불필요.

## 5. API

- `GET  /api/calendar/by-business/:biz/prefs` → `{ visibility, gcal_workspace, gcal_personal, is_default }` (본인 · 멤버 이상 · 고객 403)
- `PUT  /api/calendar/by-business/:biz/prefs` body 위 3칸 → 정규화 저장 · 감사 `calendar.prefs_update`.

## 6. 운영 반영
`scripts/migrate-calendar-prefs.js`(멱등 · ADD COLUMN · 배포 슬롯, 모델이 SELECT 하므로 코드보다 먼저). 백필 없음.

## 7. 구글 반영 «제대로 되는지» 확인

- **운영 읽기 (Irene 실행 · 읽기 전용)** — 최근 30일 일정별 `calendar_event_gcal_links` 유무 × vlevel × created_via, `business_cloud_tokens.last_error`, `external_connections.last_sync_error/fail_count`. 이 방에서는 권한 거절.
- **진단 스크립트** `scripts/gcal-sync-audit.js --business <id> [--days 30]` — 일정마다 `resolveTargets` 가 원하는 목적지 vs 실제 링크를 비교해 «원하는데 없음(누락)» · «규칙상 안 감(나만+개인 연결 없음)» · «연결 오류» 로 나눈다. **읽기 전용 기본**. `--apply` = 누락 건만 reconcile(구글 쓰기 → 운영에선 Irene 지시 때만).
- 개발에서 실 구글 왕복은 재현 불가(연결 0) — 스크립트는 dev 에서 단위로(가짜 아닌 DB 상태 조합) 판정만 시험.

## 결정 (Fable)
- **Q1** NULL(안 정함)일 때 AI 기본: (A) 화면과 같은 팀(L3) — 입구 일치, Irene 요구에 가깝다 / (B) 지금처럼 나만(L1) — AI 일정이 팀 전체에 바로 뜨지 않음. 제안: **B 유지 + 3절 응답 + 설정을 고르면 그 값**. (AI 가 팀 전원에게 보이는 일정을 만드는 것이 기본이 되면 되돌리기 어렵다)
- **Q2** 설정 단위 — 사람×워크스페이스(제안) vs 사람 하나.
- **Q3** 3절 응답 칸과 도구 설명 변경이 AI 쓰기 표면 범위 안인지.

## Fable 판정 (2026-12-14 · DESIGN-FIX → 아래 14건 반영이 정본)
- Q1 = **B**(안 정한 사람의 AI 일정은 L1 그대로) · Q2 = **사람 × 워크스페이스** · Q3 = **허용**(읽기 전용 결과 칸, scope·위험도 불변).
1. 유효 공개 범위는 인자 정규화 한 곳에서 풀어 `args.visibility` 에 써넣고, 미리보기·실행·`cue_tools:196`·카드 seed·감사가 그 값만 읽는다.
2. create_event 결과·미리보기에 최종 `visibility` + `visibility_source: user_request|user_default|builtin`.
3. `google_calendar.synced_to` 는 reconcile 뒤 **링크 행**에서 만든다(Meet 경로는 updated 로 잡힘) · `out.errors` 의 target 으로 `push_failed`.
4. `not_synced_reason` 고정 코드만(`private_no_personal_connection`·`no_connection`·`sync_off`·`scope_missing`·`sync_disabled`·`push_failed`) — 오류 원문·이메일·팀 토큰 상태 안 실음.
5. 도구 설명: «생략 = 사용자 기본» + «team/private 는 사용자가 이번에 말했을 때만».
6. `create_meeting` + 생략 + 설정 private: 외부 AI 는 `meet_requires_team_visibility` 거절 그대로, 앱 안 Cue 는 :196 team 승격 유지·카드 표시.
7. 화면 seed 3값: `team === undefined` 면 prefs, boolean 이면 seed.
8. 새 일정 창: prefs 도착 전에 만진 칸은 덮지 않음 · 조회 실패면 지금 기본(팀·ON·ON).
9. prefs 는 생성 때만(update_event·회차 분리·예약·taskToEvent·채팅 미팅은 안 읽음) · `update_event` 결과에도 `google_calendar`.
10. prefs 를 바꾸는 문은 화면 PUT 하나(AI 도구·Cue 허용목록 X) · 본인 행만 · 고객·AI 멤버 403 · 감사 old/new.
11. `private` 이면 `gcal_workspace` 저장 때 false 정규화 · 화면 비활성+이유 · private+개인 OFF 는 «구글에 안 감» 상시 표시.
12. 감사 스크립트는 역동기화로 들어온 행·반복 회차·예약 행을 «누락»에서 빼고 소유자 = created_by · `--apply` 는 운영에서 Irene 지시 때만.
13. `migrate-calendar-prefs.js` 는 코드보다 먼저 도는 배포 슬롯(BusinessMember 는 거의 모든 요청이 SELECT).
14. 회귀 양성 대조군: 설정 team+생략 → L3·카드 «팀» · 설정 private+모델 team → L3·user_request · NULL → L1 · L1 일정의 workspace 링크 0.
