# Cue 에이전트 4단계 — 화면 (보완 설계 · Fable UX 설계 검토 전)

> 정본 화면 설계는 `CUE_AGENT_DESIGN.md` §1(1-1~1-5)·§4-2(F1~F13) — Irene 12-15 승인 · Fable 설계 검토 2회.
> 이 문서는 그 위에 **화면을 실제로 그리기 위해 모자란 것**만 정한다: 서버가 더 내려 줄 것 · 화면별 실제 붙일 자리와 상태 · 만드는 순서 · 재는 법.
> 진행 규칙: 3·4단계는 단계 끝 Fable 완료 검증 PASS 면 Irene 확인 없이 다음 단계로(12-19). 5단계·main 합침·운영 켜기는 Irene 확인.
> 작업은 `feature/cue-agent` 작업 폴더에서만. 기능은 꺼진 채(플래그 env 없으면 서버·화면 모두 흔적 0).

## 0. 범위
- **넣는다:** F1~F13 전부(1차 범위 — 클라우드 모드만 · 업무 레시피 섹션 숨김(Q-9) · 반복 작업은 표만 있고 만드는 길이 5단계라 «없음» 상태로).
- **3단계 넘겨받은 것:** ① check-stage3 상설 탐침 보강(Fable 독립 탐침 41줄 중 시험에 없는 것 · «같은 대화·다른 메시지·같은 제목 → duplicate») ② OFF 골든 읽기 정규화(판매 동률 정렬·`has_unread` 읽기 부작용) ③ 후보 카드에 «누구의 Cue 가 냈는지»(공용 메일함은 낸 사람이 정리 책임자).
- **2단계 넘겨받은 것:** 미리보기 없는 쓰기 도구 12개의 승인 카드 — 화면이 `target_ref`(정규화한 인자)를 «나갈 내용» 표로 그린다(서버 미리보기가 없으면 잠그지 않고 인자 표 + «미리보기 없음» 표시 · 지금 판정은 그대로).
- **안 넣는다:** 연결 프로그램(트리거 b)·다음 확인 시각 예약(5단계) · 로컬/보호 모드 · 배운 규칙 «자동 학습»(규칙 표시·지우기만).

## 1. 서버가 더 내려 줄 것 (전부 env 첫 줄 — 꺼지면 DB 조회 0·키 없음)
| # | 자리 | 내용 | 비고 |
|---|---|---|---|
| S8 | `/api/auth/me` | `cue_agent: true` (활성 워크스페이스가 허용 목록 안 + env 켜짐일 때만 키가 생김) | `routes/auth.js` `modules` 싣는 자리 한 줄 · 판정 `cueAgentFlag.isOn(active_business_id)` |
| S9 | 업무 목록·상세·my-week 응답 | 행마다 `cue_agent: { job_id, status, bucket, last_line, decline_reason?, alternatives_count?, needs_me }` — **내가 run_as 인 일감만**(남의 일감은 블록 없음) | 묶음 조회 1번(task_id IN) · 목록 응답 모양 불변(키 추가만) · 고객·게스트 응답엔 없음 |
| S9b | `GET /cue-agent/:biz/status` 확장 | `{ working, needs_me, declined, device: { label, platform, online, last_seen_at } \| null, mode:'cloud' }` | online = 하트비트 기준(스윕과 같은 시간 기준 한 곳 — `sweep.js` 상수 재사용) |
| S11 | 확인 필요 «못 한 일 · 대안 있음» 버킷 | 내 일감 중 declined ∧ 사람이 아직 안 고름 | `computeTodo` 에 버킷 하나 — **배지 계약(확인 필요 = 메뉴 배지 합)·`get_attention_items` 합계·아침 요약 숫자 같이**. env 첫 줄 |
| S12 | 알림 | Cue 질문·승인 요청·못 함 → 맡긴 사람에게 종·푸시 | **새 event_kind 를 두지 않는다**(기존 표 ENUM 변경 = 기존 표 칸 변경 금지 원칙) — 기존 `task` 종류로 `notify` 한 번, 링크 `/talk?cue=1&job=<id>`. 메일 없음 · 근무시간 맞춤 그대로. ★ Fable 판정 요청 (아래 §6 Q4-1) |
| S14 | `POST /cue-agent/:biz/stop-all` | 사이드바 [중지] — 내 진행 중 일감 전부 stopped(이유 `user_stop_all`) · 감사 1줄 · 신호 | 기존 `/jobs/:id/stop` 과 같은 전이 함수 |
| S15 | `GET /cue-agent/:biz/transparency` | 투명성 패널: 내 Cue 연결 목록(종류·모드·scope 를 «읽기 + 초안 · 발송은 승인 뒤» 문장 키로 · 기기 label/platform · 연결 날짜) · 반복 작업 목록 · 진행/끝난 수 · 배운 규칙 목록 | 계정 이름·토큰·키는 싣지 않는다(화이트리스트) |
| S16 | `DELETE /cue-agent/:biz/rules/:id` | 배운 규칙 지우기(본인 것만) | 감사 · 신호 |
| S17 | 후보 응답 `cue_suggestion` | `user_name` 추가(워크스페이스 표시명 — `displayName` 한 벌) | 3단계 넘겨받은 ③ |

## 2. 화면 — 붙일 자리·상태 (§1 표의 «어디에» 를 실제 파일로)
공통: `hooks/useCueAgentEnabled.ts`(= `user.cue_agent === true`) · 새 화면 조각은 `components/CueAgent/*` 에 두고 `React.lazy` · 네임스페이스 `cueagent`(ko/en, `i18n.ts` ns 등록) · 데이터 훅 `hooks/useCueAgentJobs.ts` 한 벌(목록·상태·신호 `cue_agent:job_changed` 250ms 묶음·`useVisibilityRefresh`·`socket:reconnected`).
모든 상태에 로딩·빈·오류를 둔다. «Claude» 상표 금지 · «내 PC» 표시.

| F | 파일 · 자리 | 그리는 것 | 상태 |
|---|---|---|---|
| F13 | `public/locales/{ko,en}/cueagent.json` | 모든 문구 | — |
| F11 | `MainLayout` `WorkBlock` — `FocusWidget` 다음 `CueAgentSidebarRow` · `SidebarStatusSummary` 점 | «Cue 작업 중 · N건» · «<기기 이름> · 클라우드» · [대화방] [중지](ConfirmDialog → S14) | 진행 0 = 줄 없음 · 기기 끊김 = «PC 꺼짐 · 켜지면 이어서» |
| F9 | `pages/QTalk` `LeftPanel` 맨 위 고정 «Cue» 항목 · 가운데 `CueAgentRoomPanel` · 오른쪽 «맡긴 일» 섹션 · 주소 `/talk?cue=1` | 일감 카드(한 일 = 한 장 · 마지막 2줄 + 전체 보기 → DetailDrawer) · 질문 카드(CueActionCard 모양 → answer) · 승인 카드(도구·대상·미리보기 전문·첨부 / 미리보기 없는 도구는 인자 표 · 잠김이면 이유 · [승인][수정 요청][거절]) · 못 함 카드(이유 + 대안 버튼) · 입력칸 «Cue에게 말하기»(→ instructions) · band 2 기기·모드·[Cue가 하는 일 보기][작업 중지] | 기기 없음 = 연결 안내 한 줄(«연결된 AI 앱» 링크) · 일감 0 = 빈 상태 문구 |
| F10 | `DetailDrawer` `?cuepanel=1` | §1-4 의 6섹션(레시피 숨김) | 반복 작업 0 = «아직 없음 — 5단계에서 켜요» 가 아니라 «만든 반복 작업이 없습니다» |
| F1 | `CandidateInbox` 카드 `header` · 본문 위 | 고객 표시 줄 · «Cue · 내 PC — <낸 사람>» 배지 + 의견 한 줄 · 버튼 셋(Cue에게 맡기기 / 업무로만 만들기 / 무시) | 맡기기 = 등록 → POST /jobs(candidate_id, from_candidate) → «맡겼어요 [Cue 방에서 보기]» |
| F2 | 확인 필요 버킷 «못 한 일» | 일감별 한 줄 + [대안 보기] → Cue 방 그 카드 | S11 |
| F3·F4 | `QTaskPage` 업무명 끝 `Chip coral` «Cue» · `SeenUnder` 자리 Cue 한 줄 · 반려면 warning 글 → `ChipPopover`(이유·대안·[다시 맡기기][내가 하기]) | S9 블록 | 폰 `PhoneTaskRow` 같은 문구 · 칩은 아이콘만 |
| F5 | `TaskRowActionMenu` · 상세 band 2 [Cue에게 맡기기] | 틀 고르기(처리/답장 초안/요약) + 직접 지시 → POST /jobs | 담당자 ≠ 나·완료·기밀 등급 = 메뉴 비활성 + 이유 |
| F6 | `FilterBar` `PlanQSelect` «Cue»(전체/맡긴 일/맡길 수 있음) | 맡길 수 있음 = suggest 목록 id | — |
| F7 | `RightPanel` 가용시간 아래 `WorkbenchSection` «Cue 제안» · 3구분 | «N건 맡기면 약 Xh» + [한 번에 검토] → StandardModal 체크 목록 → 선택한 것 차례로 POST /jobs | suggest 0 = 섹션 접힘 |
| F8 | `TaskDetailDrawer` 본문 위 접이식 «Cue 일감» | 상태·PC·마지막 진행 · [결과 보기][본문에 넣기](Q-6)[Cue 방에서 보기][중지] | 본문에 넣기 = 기존 업무 본문 고치기 문(사람 행동) |
| F12 | 프로필 «연결된 AI 앱» Cue 연결 줄 | «Cue · 내 PC» 표시 + 권한 문장 | — |

## 3. 만드는 순서 (커밋 단위)
1. 넘겨받은 ①② (시험·골든) — 화면 전 기준선.
2. 서버 S8·S9·S9b·S14·S15·S16·S17 + 스테이징 시험(check-stage4-api) + OFF 골든.
3. F13 + 공통 훅 → F11 → F9·F10 → F1 → F3~F8 → F2·S11·S12 → F12.
4. 화면마다 빌드(메모리 자리표 안) + 스테이징 화면 실측.

## 4. 화면을 띄우고 재는 법
- `cue.dev.planq.kr` 은 nginx·DNS·인증서(sudo)가 필요 — Irene 서버 창 일. 화면이 다 된 뒤 «확인할 곳» 을 위해 그때 한 번 안내한다(만드는 동안은 막히지 않음).
- 만드는 동안: 작업 폴더 프론트 빌드 → `cue-staging-data/frontend-build` · 작은 정적 서버(:3017, `/api`·소켓은 :3013 으로 넘김)를 스테이징 스크립트에 `start web` 로 더한다 → 헤드리스 크롬(메모리 자리표 `planq-chrome`)으로 3폭(390·768·1440) + 상태 칸 밀림 5폭(360·390·768·1024·1440).
- 재는 것: 보이는가(`elementFromPoint` · 조상 클리핑) · 버튼이 실제 API 를 부르고 결과가 화면에 돌아오는가 · 실시간(다른 탭에서 PC 쪽 MCP 호출 → ≤1초 반영) · 꺼짐(`/me` 키 없음 → Cue 조각 DOM 0 · 기존 화면 스크린샷 차이 0 — 기준 빌드 vs 브랜치 빌드 같은 데이터).
- 화면 OFF 불변: 브랜치 빌드를 꺼진 서버에 붙여 주요 화면 6곳(확인 필요·Q task·업무 상세·Q talk·사이드바·프로필)의 DOM 텍스트·스크린샷을 기준 빌드와 비교.

## 5. 지키는 것
- 화면은 지시를 만들지 않는다: 지시 = 직원이 친 글 또는 고정 틀(원칙 4). 후보 제목·원문을 지시 칸에 넣지 않는다.
- 승인 카드는 서버가 그린 미리보기만 보여 준다 — 화면이 미리보기를 지어내지 않는다(인자 표는 «인자» 라고 적는다).
- 외부 발송 버튼(보내기 승인)은 보낼 주소를 문구에 적는다(CLAUDE.md «외부 발송은 확인을 받는다»).
- 기존 화면 부품만 쓴다(PageShell·DetailDrawer·StandardModal·ActionButton 3톤·ConfirmDialog·Chip). 새 색·새 크기 없음.

## 6. Fable 에 묻는 것
- **Q4-1 알림 종류:** S12 를 기존 `task` 종류로 보낼지(알림 설정 «업무» 를 끈 사람은 Cue 질문도 못 받음 · 기존 표 불변) / 새 종류 `cue_agent` 를 ENUM 끝에 붙일지(설정에서 따로 끌 수 있음 · 기존 표 칸 변경 = 원칙 예외 · 배포 슬롯 마이그레이션).
- **Q4-2 «못 한 일» 버킷 합계:** 배지 계약(`.claude/rules/badges.md` — 메뉴 배지 ⊆ 확인 필요, 사람은 둘을 나란히 본다 · 09-07 «확인필요는 다른 메뉴들 알림합친 숫자»). 권고: 업무에 달린 일이므로 **확인 필요 `total` 과 Q task 배지 `taskCount` 에 같이** 센다(합이 어긋나지 않게). 대안: total 에만 — 계약상 허용(부분집합)이지만 09-07 신고 계열이 다시 온다.
- **Q4-3 F7 한 번에 맡기기:** 여러 건을 한 번에 맡길 때 일감을 한꺼번에 만들지(POST N번) / 한 일감에 여러 업무(지금 모델 없음 · 비권고).
- 화면 설계 전체(F1~F13 상태·빈 화면·폰) 품질.

---

## 7. Fable UX 설계 검토 (2026-12-20) — DESIGN-FIX → 아래로 고쳐 확정 (차단 11 · 비차단 11)
> 이 절이 위 §1·§2 보다 우선한다. 원문 요지는 `docs/FABLE_GATE_QUEUE.md` 맨 위.

### 7-1. 차단 → 결정
| # | 무엇 | 결정 |
|---|---|---|
| B1 | `/me` 키에 역할 조건 | `cue_agent:true` = `isOn(활성 ws)` ∧ 그 ws 직원(owner/admin/member) ∧ 게스트 아님. 판정 자리는 `modules` 를 싣는 곳과 같은 활성 ws(고정 창 `view_ws` 포함) |
| B2 | 업무 응답에 블록(S9) | **S9 폐기.** 기존 업무 라우트·직렬화·방송은 한 줄도 안 건드린다. 새 `GET /cue-agent/:biz/jobs/by-task` = 내 일감의 업무별 **최신 1건** + `last_line` + 업무 제목(그 순간 `canAccessTask(run_as)` 로 다시 읽음 · 못 보면 `task_visible:false`). 훅이 한 번 읽고 `cue_agent:job_changed` 로 다시 읽는다. 표시 규칙: done = 줄 없음 · stopped = 이유별(사람이 멈춤/연결 끊김/내가 하기) · 나머지 상태 = 상태 문구 |
| B3 | 못 한 일 → 대안/내가 하기 | ① `POST /jobs/:id/retry` 가 `alternative_index` 를 받는다 — 서버가 저장된 `decline_alternatives[i]` 를 `answer` 이벤트(actor user)로 남김(화면은 글을 보내지 않음 · 원칙 4) ② 새 `POST /jobs/:id/dismiss` — declined·failed → stopped, 이유 `user_took_over`(전이 표 한 줄 · 새 표라 추가 전용). S11 술어는 `status='declined'` 하나 |
| B4 | 결과 단계 | F9 «결과 카드»(요약 전문 · `result_refs` 링크 · [확인]=confirm · [다시 하기 + 글]=redo · [본문에 넣기]) · F8 같은 버튼. [본문에 넣기] = **덧붙이기**(덮어쓰기 아님) · 넣을 글 미리보기 창 · 넣은 뒤 비활성(이벤트로 기억) |
| B5 | Cue 방 데이터 | `GET /inbox?before_seq=&limit=` (최신 창 · 위로 더 보기) · 카드 업무 제목은 by-task 와 같은 다시 읽기 · `cue_agent_room_reads` 는 4단계에서 쓰지 않는다(표만) — LeftPanel «Cue» 숫자 = `status.needs_me` · Q talk 안읽음 배지에 더하지 않는다 |
| B6 | 미리보기 없는 도구 승인 | `approvalCard` 에 `target`(종류·제목·주소·고객에게 보이는지 — run_as 권한으로 그 순간 다시 읽음 · 도구별 화이트리스트) · 못 풀면 잠금(`preview_error:'target_unresolved'`). 결정된 카드 = `decision`·`consumed` 먼저 보고 «승인됨 · 아직 안 나감(PC 가 다시 잡으면 나가요)» / «실행됨» / «거절됨 — 일감도 멈춤». 승인 버튼에 받는 주소·방 이름·«고객에게 보임». 승인 카드는 읽기 전용 새 부품(`CueActionCard` 는 모양만 참고 — 편집형이라 지문이 깨짐) |
| B7 | 기기 상태 문구 | 4단계는 트리거 (a)만 — `trigger_type` chat 이면 queued·waiting_device = «대기 중 — AI 앱에서 ‘대기열 처리해’ 라고 말하면 시작해요»(상표 없음) · 맡긴 직후 알림·Cue 방 빈 상태·사이드바 줄 같은 한 줄. status `device` = `{label, platform, last_seen_at}`(회수 안 된 것 중 최근) · 화면 «마지막 연결 N분 전» · `online` 없음 |
| B8 | 알림 | 기존 `task` 종류 · `skipChannels:['email','kakao','whatsapp']` + `suppressEscalation:true` · 부르는 자리 = MCP `pcTools`(ask·request_approval·decline) + 스윕(failed) · 제목·본문은 고정 문장 키 + 업무 제목까지(AI 가 쓴 글 금지) · `tag` 로 일감당 한 장. 끈 뒤 남는 알림 링크 `/talk?cue=1&job=` 은 Q talk 로 무해하게 떨어진다(설계 §2-6 에 한 줄) |
| B9 | 번역 묶음 | `cueagent` 는 `ALL_NS` 에 넣지 않는다 — lazy 조각 안에서 `i18n.loadNamespaces('cueagent')`. 가드 parity·ns 등록에 «지연 묶음» 예외 한 줄 |
| B10 | 등록 → 맡기기 반쯤 실패 | [Cue에게 맡기기] = 담당 나로 등록(창에 표시) → POST /jobs. 2단째 실패면 «업무는 만들었어요 · Cue 에게는 못 맡겼어요(이유) [다시 맡기기]». **«맡길 수 있나» 서버 한 함수**(`suggest` 와 같은 조건: 담당=나 · 상태 열림 · 보안 일반 · 활성 일감 없음 · 담당≠서버 Cue) — `POST /jobs` 도 409 `task_restricted`. F6 «맡길 수 있음» = 잘리지 않은 id 목록(`GET /suggest?ids=1`) |
| B11 | S11 버킷 | 수집기 = `type:'task'` 항목 · `taskCount` 는 지금 공식 그대로(따로 안 더함) · **한 업무 = 한 버킷**(이미 다른 업무 버킷이면 새 항목 없음) · 술어 `business_id ∧ run_as=나 ∧ status=declined ∧ 업무 살아 있음(삭제·완료·취소 아님) ∧ 지금도 내가 담당` · `COLLECT_LIMIT` · verb `cue_declined` ko/en · 첫 줄 env + `isOn(ws)` |

### 7-2. 질문 권고(Fable) → 결정
- Q4-1 = 기존 `task` 종류(새 ENUM 없음 — 값 목록이 모든 사용자 설정 매트릭스를 그려 OFF 불변이 깨짐). 전용 종류는 운영 공개 결정 때 Irene 에게.
- Q4-2 = `total` 과 `taskCount` 같이(B11 조건).
- Q4-3 = 일감 N개(POST N번 · 고른 고정 틀 하나 · 건별 결과 · 상한 20 · «차례로 처리» 문구).

### 7-3. 비차단 → 반영
1. S14 중지 = `working`(queued·waiting_device·claimed·running) — 확인창 숫자 = 사이드바 N · 승인·결과 대기는 안 멈춤 · `actGate` 를 S14·S16·dismiss·retry 에 · 일감마다 이벤트·감사.
2. S15 이름은 정본 §3-3 `/panel` 로.
3. 동의(`cue_agent_consents`)는 4단계 화면에서 받지 않는다 — Cue 연결 동의 창(2단계)에서 이미 받음. 투명성 패널에 «동의한 날짜» 만.
4. 승인 만료 없음 — 카드에 «승인한 시각». 공개 전 결정 목록에 «승인 유효 시간» (§8 남은 결정).
5. `failed` 는 확인 필요에 안 넣는다 — Q task 줄·Cue 방에만.
6. F7 `hours_unknown` 이면 «약 Xh + 예상 시간 없는 n건».
7. F11 은 `useChromeNav`·`useChromeLocation` 만(react-router 훅 금지).
8. F9 `?cue=1` 은 `conv`·`project` 와 배타 · 폰 목록 → 방 · `?job=<id>` 스크롤.
9. `cue_agent:job_changed` 받으면 `inbox:refresh` 도.
10. F12 연결 끊기 → 기기 `revoked_at` + 쥔 일감 놓기(2단계 `onGrantRevoked`) 확인.
11. F10 빈 상태 문구 · 규칙 0건도 같은 식.

### 7-4. 재는 것(§4 에 더함)
OFF-A·OFF-B·고객 계정 각각 네트워크 요청 0(`/api/cue-agent/*`·`cueagent.json`·Cue 청크) · 새 길 권한(남 404·고객 403·AI 연결 403·대리 로그인 403·다른 ws 404) · 남에게 Cue 줄 0(member2·고객·공개 링크·`get_task`·소켓 원문) · 배지 계약(+1/+0/−1·꺼짐 불변 · `--suite inboxcount` 편입) · 알림(1행 + push_logs · 메일·메신저 0 · 업무 알림 끈 사람 0) · 화면 끝까지 핵심 흐름(요청 본문에 후보 제목·원문 없음) · 승인 카드 6상태 · 상태 전수 × 3폭 + 영어 1회 · 실시간 4종 · 데스크탑 앱 껍데기·폰 뒤로가기 · 검사기마다 양성 대조.

### 7-5. 순서(§3 고침)
1. (끝) 넘겨받은 ①② 시험·골든. 2. 서버: B1 · by-task · B3 · B5 · B6 · B10 · S9b(B7) · S14 · S15(/panel) · S16 · S17 · B11 · B8 + `check-stage4-api.js` + OFF 골든. 3. 화면(F13 지연 묶음 → F11 → F9·F10 → F1 → F3~F8 → F2 → F12). 4. 빌드·실측. 5. Fable 완료 검증(화면 점검 겸 1회).
