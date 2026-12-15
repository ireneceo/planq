# PlanQ 안내방 — 사람마다 1:1 로 바꾸기 (Fable 검토 2026-12-15 · 방 fe65e7fd)

> Irene 원문(2026-12-15): «플랜큐 안내방이 유저마다가 아니라 팀 전체야? 유저마다가 맞는 기능 같은데?? fable 검토»
> 지금: 워크스페이스당 하나(`support_rooms.business_id UNIQUE`) — 2026-10-30 기획 결정 1 «권고대로» (`docs/PLANQ_GUIDE_ROOM_PLAN.md` §9).
> **Fable 판정: VERDICT: PER-USER** — 아래는 Fable 원문 요지(작업 모델이 고치지 않음). 구현은 Irene 답 뒤.

## 실측 (dev DB · [Opus])
- 안내방 133개 · 메시지: Cue 228 / 워크스페이스 사람 48 / PlanQ 팀 17 · **사람 2명 이상이 쓴 방 1개** · 방당 참여자 평균 2.26.
- 대표·관리자만 자동 참여, 멤버는 «들어가기» 를 눌러야 함.
- Cue 문맥 `recentHistory` = 방의 최근 3문답(누가 물었든) · `usageContextFor` 만 묻는 사람 기준.
- «기능 안내 끄기»(`nudges_off_at`)·사람 연결(`human_requested_at`)·Cue 멈춤(`cue_muted_until`)·첫 말 걸기(`tour_intro_at`) 모두 방 단위.
- 운영 숫자는 아직 안 쟀다.

## 1. 결정적 이유
1. 실제로는 이미 1:1 로 쓰인다(133개 중 2명 이상 1개) — 공용의 장점은 안 쓰이고 단점만 남음.
2. 멤버에게는 사실상 방이 없다 — 새로 들어온 멤버는 첫 인사도 못 받는다.
3. 답이 섞인다 — A 의 질문이 B 의 Cue 문맥에 들어가고 B 가 A 의 질문을 본다.
4. 한 사람이 끄면 전원이 꺼진다(기능 안내·사람 연결·Cue 멈춤).
5. 공용이라 기능 안내를 일부러 흐리게 만들었다(이름 없음·방당 하루 1줄·«2인이면 누가 열었는지 추정» 잔여) — 1:1 이면 사라진다.
6. 대표 앞에서 묻기 꺼려지는 질문(급여·휴가·권한)을 편히 묻는다.

## 2. 바꿀 구조
- 열쇠: `support_rooms.user_id` 추가, UNIQUE `(business_id)` → `(business_id, user_id)`. 참여자 = 그 사람 한 명. PlanQ 팀은 지금처럼 참여자 행 없이 관리자 길로만.
- 생성: 사람 멤버가 Q talk 을 처음 열 때 자동. «들어가기» 버튼·`joinManagers` 없앰.
- 대표는 멤버의 안내방을 **보지 않는다**(본인 + PlanQ 팀만) — Irene 결정 ①.
- 방 단위 칸(`human_requested_at`·`cue_muted_until`·`nudges_off_at`·`tour_intro_at`·`last_tip_at`·`tour_tips_sent`·`admin_last_read_at`)은 표 그대로 두면 사람 단위가 된다. 새 표 없음.
- 관리자 받은편지함: 줄 = «워크스페이스 · 사람». 주소 `/rooms/:businessId` → `/rooms/:roomId`, 알림 링크 `?room=`. 워크스페이스 전체 제안(`support_nudges`)은 대표 방으로.
- 기존 방 옮기기(멱등 · 메시지 이동/삭제 없음): 한 사람만 쓴 방 → 그 사람 방 · 아무도 안 쓴 방 → 대표 방 · 2명 이상 쓴 방 → 대표 방, 나머지 참여자 행만 빼고(로그로 되돌릴 수 있게) 새 빈 방 — Irene 결정 ②. 순서: `user_id` NULL 허용 추가 → 채우기 → 새 UNIQUE → 옛 UNIQUE 제거 → 배포 뒤 `user_id IS NULL` 0건 검사. 운영에서 2명 이상 방이 10개 넘으면 다시 묻는다.
- 기능 안내: 다시 개인으로 — «{이름} 님, 방금 Q task 보셨죠?» · 사람당 하루 1줄 · 30일 = 그 사람 합류일 · 첫 인사 사람마다 한 번 · 메뉴 열람은 계속 저장 안 함.
- 비용 상한: 사람당 분 10 유지 · 방당 하루 150 → 사람당 하루 60 + 워크스페이스 합계 하루 300(제안값, 운영 사용량으로 조정).
- 문구(ko/en): 환영 글·처리방침에 «안내방 대화는 본인과 PlanQ 팀만 봅니다. 같은 워크스페이스의 대표·동료에게는 보이지 않습니다.»
- 검사: `guard-invariants platformroom` 유지 + `SupportRoom.findOne({ business_id })` 단독 조회 금지 줄 · `dev-backend/scripts/check-feature-tour.js` 사람 단위로(A 가 꺼도 B 는 받음 양성/음성 쌍) · e2e `platformroom` — 대표가 멤버 방을 메시지·검색·내보내기·AI 앱·삭제 어느 길로도 못 엶 · B 의 답에 A 문맥 0.

## 3. 막는 위험
1. `business_id` 로 방 하나를 찾는 곳 전수 교체 — `afterMessage`·`postStaffMessage`·`openForAdmin`·`supportTour` onSeen/setOff·`admin_support.js`·`admin_journey`·`followupSummary`·usageAnalytics. 하나라도 남으면 PlanQ 팀 답이 남의 방에 들어간다.
2. «대표에게 안 보인다» 는 약속 — 읽는 길·지우는 길(DELETE)이 참여자 전용인지 실호출로 증명한 뒤 문구를 낸다.
3. 운영 숫자 먼저(2명 이상 쓴 방 수).
4. 멤버 해제·역할 변경 때 방 숨김, 워크스페이스 삭제 때 같이 정리 · 요금제 대화 수 제외 재확인.
5. 권한·공개 범위·운영 DB 변경 → 완료 검증은 Fable 대상.

## Irene 결정 (구현 전)
1. 대표가 멤버의 안내방을 볼 수 있게 할까 — 권고 «아니오».
2. 여러 명이 같이 쓴 옛 방은 대표 방으로 남기고 다른 사람은 새 빈 방으로 시작 — 권고 «예».

## 구현 (2026-12-15 · [Opus] · Fable 완료 검증 1차 FAIL → 재검증 PASS)
- 열쇠: `support_rooms.user_id` + UNIQUE(business_id, user_id). 방을 찾는 곳은 전부 (business_id, user_id) 또는 conversation_id.
- **읽기·목록·방송·알림은 `support_rooms.user_id` 한 사람**이다 — 참여자 행을 믿지 않는다(`middleware/access_scope` `isSupportRoomOwner`/`foreignSupportRoomIds` · `services/convBroadcast.supportRoomOwner`). 주인 없는 방(user_id NULL)은 아무에게도 안 열린다. 플랫폼 관리자는 `/api/admin/support/*` 로만(`?user_id=` 없으면 대표 방).
- 남은 참여자 행은 스스로 치운다 — `supportRoom.pruneStrangers`(방을 열 때·글이 올 때 · 감사 `support.room_prune`).
- 안내방 참여자 추가·빼기 409 `platform_room`. 기능 안내(팁)·한도·끄기는 사람별(한도: 사람 분 10 · 방 하루 60 · 워크스페이스 하루 300).
- 관리자 화면: 줄 = 워크스페이스 · 사람, 주소 `?business=&user=`. 후속 요약은 워크스페이스 단위로 합친다.
- 이관 `dev-backend/scripts/migrate-support-room-per-user.js`(멱등 · `--dry`) — 배포 슬롯 conv-viewer 뒤(reload 전) + **reload 뒤 한 번 더**(그 사이 옛 코드가 넣은 행 정리). 그 사람에게 이미 방이 있으면 옛 방은 NULL 로 두고 참여자만 비운다.
- 롤백: 코드만 되돌리면 옛 코드가 대표를 멤버 방에 넣는다 — 스크립트 머리말 절차대로.
- 회귀: `node dev-backend/scripts/check-feature-tour.js`(73개 · `--no-llm` 67개).

