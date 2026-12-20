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
