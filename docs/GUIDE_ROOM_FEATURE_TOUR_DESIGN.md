# PlanQ 안내방 «기능 안내» + 랜딩·도움말 자랑 기능 — 설계 (2026-12-11 · 방 0bfb37fd · [Opus] 초안 → Fable DESIGN-FIX 반영)

> **Fable 설계 판정 2026-12-11: VERDICT DESIGN-FIX** — 차단 6건을 아래 «Fable 반영» 절대로 고쳐 구현했다. 1~6절의 옛 문장과 다르면 «Fable 반영» 이 정본이다.

> Irene 원문(2026-12-11): «새로 들어온 가입자에게 연락하는 것을 좀 더 제대로 안내하자. 채팅으로 안내하지? 무슨 사업인지 말하면 어떤 기능이
> 탁월한지 알려줄게. 이렇게 물어도 보고, 우리가 자랑하는 기능들이 여러 개 있는데 알려줄까? 물어보고. 우리 첫 안내 채팅창에서.
> 귀찮지 않은 정도만 말 거는 거지. 살펴본 메뉴가 있으면 이거 봤지. 거기에서 이렇게까지 돼. 이렇게 포인트 알려주고, 예를 들면 업무관리는
> 팝아웃 있는 거, 요청할 때 긴급 별도 관리, 확인필요만 보면 다 보는 거라는 거, 메일은 답변필요가 유용한거, 챗지피티랑 클로드 연결하면
> 거기서 다 된다는 거, 노트에서 녹음하면 자동번역 된다는 거, 미리 자료 올리고 화상미팅하면 바로 바로 답변 만들어 준다는 거, 채팅에서
> 번역 된다는 거, 프로젝트 일정 한번에 등록 가능한거, 문서 서명 가능한거, 고객 청구서 발행 가능한거. 프로젝트 연결하면 모든 메뉴들 서로
> 연결된다는 거, 출퇴근 자동 관리, 휴가관리 등등 디테일 추가로 안내하는 거야. 적극적으로. 그리고 이런 내용 우리 랜딩페이지에 임팩트있게도
> 표시해줘. 기능에는 무조건 정리되게 도움말이나 인사이트에도 필요하게 홍보해주고»

«첫 안내 채팅창» = PlanQ 안내방(`services/supportRoom.js`, 설계 `docs/PLANQ_GUIDE_ROOM_DESIGN.md`). 이 일은 그 설계 4절 «제안 메시지» 를
**«기능 안내» 한 종류로 좁혀** 먼저 여는 것이다(막힘 규칙 nudges 는 그대로 관리자 검토 초안 — 손대지 않음).

## 1. 자랑 기능 목록 — 한 벌
- 서버 `dev-backend/config/featureHighlights.js` — 14개 `{ key, menus[], wiki, ko:{title, point}, en:{…} }`.
  쓰는 곳: 안내방 메뉴 팁 · Cue 답변 문맥(«네» · 업종 답) · 검사.
- 화면(랜딩)은 기존 `components/Landing/details.ts` + `landing.json detailsPage.items` 가 정본(«써 보면 놀라는 디테일»).
  빠진 5개를 더한다: `urgent`(긴급 요청) · `mailReplyNeeded`(메일 답변 필요) · `bulkSchedule`(업무·일정 한 번에) · `projectHub`(프로젝트로 다 연결) · `leave`(휴가).
  서버 목록 key 는 details id 와 같은 이름을 쓴다(둘을 맞추는 검사 1개 — `scripts/check-feature-tour.js`).
  말투가 다르다(랜딩 = 광고 문장 / 채팅 = 말 걸기)라 문구는 두 벌, **목록(무엇을 자랑하나)은 하나**.
- 기능 사실은 코드로 확인한 것만: 팝아웃(데스크탑 크롬·엣지) · 긴급 요청(담당자 강조 알림 + 확인 전까지 목록 맨 위 + 마감 오늘) ·
  확인 필요 = 메뉴 배지 합 · 메일 답변 필요(사람이 보낸 메일만) · ChatGPT·Claude 앱 연결(유료 플랜) · Q note 실시간 받아쓰기·번역 ·
  미리 올린 자료로 회의 중 답 준비 · 채팅 번역 · AI/템플릿으로 업무·일정 한 번에(시작일 바꾸면 전부 재계산) · 서명 칸 · 청구서 링크 ·
  프로젝트 = 업무·일정·문서·채팅·파일·청구가 한곳 · 업무 시작 = 출근 · 휴가 신청·승인.

## 2. 첫 말 걸기 (방이 생길 때)
- `ensureRoom` 이 새 방에 `welcome` 뒤 **`tour_intro` 한 줄**을 더 쓴다(Cue 발신, 받는 사람 = 대표 언어):
  «어떤 일을 하시는지 한 줄로 알려 주시면, 그 일에 특히 잘 맞는 기능을 골라 드릴게요. 아니면 PlanQ 가 자랑하는 기능을 하나씩 보여 드릴까요? «네» 라고만 답해 주세요.»
- 이미 있는 방: 워크스페이스가 만들어진 지 30일 안이고 그 방에 `tour_intro` 가 없으면 다음 열 때(`roomForMember`) 한 번 쓴다. 표 칸 추가 없음(메시지 meta 로 판정).
- 알림: Cue 글이라 종래대로 앱 안 배지만(푸시 없음).

## 3. 살펴본 메뉴 팁 («이거 봤죠? 거기선 이렇게까지 돼요»)
- 화면: 크롬 한 곳(`components/Common/FeatureTourReporter`, MainLayout 아래 — react-router 훅 금지, `useChromeLocation`)이 경로 → 메뉴 키
  (`task·mail·note·talk·project·calendar·docs·bill·attendance·integrations`)를 골라 **창당 메뉴마다 1회** `POST /api/support-room/seen {business_id, menu}`.
  화면은 «보냈다» 를 sessionStorage 에 적는다(같은 창 재방문 재호출 0).
- 서버가 판정(모두 참일 때만 Cue 가 안내방에 1줄):
  ① 사람 멤버(owner·admin·member) ∧ 안내방 참여자 ② 이 워크스페이스에 들어온 지 30일 이내 ③ `support_rooms.nudges_off_at` 없음 ∧ PlanQ 팀 대화 중(`cue_muted_until`) 아님
  ④ 이 사람이 이 팁을 받은 적 없음 ⑤ 이 사람이 마지막 팁을 받은 지 20시간 지남(**사람당 하루 1줄**) ⑥ 방 전체 오늘 팁 3줄 미만.
- 기록 표 `support_room_tips(id, business_id, user_id, tip_key, message_id, created_at, UNIQUE(business_id,user_id,tip_key))` — **메뉴 방문 기록은 남기지 않는다**
  (판정이 거짓이면 아무것도 저장 안 함). 처리방침 «열어 본 메뉴» 문구 변경 불필요(보낸 안내만 남는다).
- 문구: «{이름} 님, 방금 Q task 를 보셨죠? 거기선 이렇게까지 돼요 — • … • … 자세히: /help/<slug>». 첫 팁에만 꼬리 «이런 안내는 하루 한 번까지만 드려요. 그만 받으시려면 위 [기능 안내 끄기].»
- 끄기: 안내방 머리 띠에 [기능 안내 끄기]/[다시 받기] — `POST /api/support-room/tour {business_id, off}` → `nudges_off_at`(참여자 누구나, 방 단위). 끄면 팁·첫 말 걸기 모두 멈춤.
- 상한: 분당 `seen` 은 사람당 20회(perUserLimiter) · 목록 밖 메뉴 키는 무시(200, 아무 일 없음).

## 4. Cue 가 «네» · 업종 답을 알아듣게
- `afterMessage` 가 qhelper 문맥에 두 덩어리를 더한다: ① 자랑 기능 목록(제목·한 줄) ② 바로 앞 Cue 글이 `tour_intro`/팁이면 그 글.
- 지시: 업종을 말하면 그 일에 잘 맞는 기능 3~4개를 «왜 그 일에 좋은지» 와 함께 · «네/알려줘» 면 5개 먼저 짧게 + «더 볼까요?» · 사실은 목록·도움말에 있는 것만.

## 5. 랜딩·도움말·인사이트
- 홈: 기존 «써 보면 놀라는 디테일 6장» 칸을 **«PlanQ 가 자랑하는 것» 12장**(Irene 목록 순서)으로 키운다 — 같은 카드 껍데기·같은 키, 첫 4장은 크게.
  seo-pages.json 홈 sections 도 같이.
- /details: 새 5개 카드 + [사용법] 링크.
- Q위키: `planq-highlights` «PlanQ 에서 꼭 써 볼 기능 14가지»(시작하기, 각 항목 → 해당 글) — 블로그(인사이트) `how-to` 로도 공개.
  빠진 사용법 글 1편 `urgent-request`(긴급 요청).

## 6. 검증
- `scripts/check-feature-tour.js`: 판정 ①~⑥ 각각 거짓일 때 0줄 / 참일 때 1줄 · 같은 메뉴 두 번 0 · 끄기 뒤 0 · 클라이언트 403 · 목록 키 = details id ·
  위키 slug 존재 · intro 1회(두 번 열어도 1).
- 화면 3폭: 안내방 [기능 안내 끄기] 보임 · 홈 자랑 칸 12장 · /details 새 카드 · build · guard · health-check.

## Fable 반영 (정본 — 구현 그대로)
1. **방 단위**(차단 1): 팁은 방마다 메뉴당 한 번 · Cue 가 먼저 거는 말은 **방당 하루 1줄**(첫 말 걸기도 그날의 1줄). 기록 = `support_rooms.tour_tips_sent`(키 배열) + `last_tip_at` + `tour_intro_at`. 별도 표 없음.
2. **이름 없음·누가 열었는지 없음**(차단 2): 문구 ««Q task» 메뉴를 살펴보셨네요. 거기선 이렇게까지 돼요.» · 기록에 user_id 없음.
   메뉴 열람 신호는 판정에만 쓰고 저장하지 않는다 → 처리방침에 한 줄(서비스 이용 기록 — 안내 발송 판정에 쓰고 저장하지 않음) ko/en. 2인 워크스페이스에서는 누가 열었는지 추정될 수 있다 — 받아들인 잔여.
3. **화면 표시는 서버 답대로**(차단 3): `seen` 응답 `sent|later|never` — never·sent 는 영구, later 는 그날만 안 보냄. 키 = 사용자·워크스페이스·메뉴(전환하면 새로).
4. **원자적 문**(차단 4): 첫 말 걸기 = `UPDATE … WHERE tour_intro_at IS NULL`(1행일 때만 쓴다) · 팁 = 한 UPDATE 가 하루 문(last_tip_at < 20시간 전) + 팁 키 없음을 같이 보고 last_tip_at·키를 함께 쓴다 → 1행일 때만 메시지. 메시지 실패면 앞 값으로 되돌림. **시각은 JS 값으로**(DB NOW() 섞으면 시간대가 달라 문이 열린다 — 구현 중 실측).
5. **Q talk 안 연 대표에게도**(차단 5): `seen` 이 `roomForMember` 를 거쳐 대표·관리자면 방을 만들고(welcome + 첫 말 걸기 → Q talk 배지) 그날은 later. 멤버는 들어온 방에만(미참여면 later · 참여자 행 안 생김).
6. **«네» 투어 턴**(차단 6): 바로 앞 Cue 글이 첫 말 걸기·팁·투어 답(7일 안)이면 qhelper 에 자랑 목록(확인된 사실) + 지시를 더하고, 질문 기록·사람 연결로 보내지 않으며, 못 답하면 고정 목록 5개로 답한다(meta `tour_reply`).
7. 비차단 반영: 사람 답 기다리는 중·PlanQ 팀 대화 중이면 later(7) · `nudges_off_at` = PlanQ 가 먼저 거는 말 전부, 끄기/켜기 감사 `support.tour_off/on`(8) · 합류일 없으면 행 생성일(9) · 조건 있는 기능은 문장에 조건(10) · 403/never 통일(11) · 조용시간 없음 — 본인이 쓰는 순간에만 나감(12).
8. 목록 수: 서버 자랑 13개(= 랜딩 디테일 id) · 홈 12장(휴가 제외) · 새 디테일 5장 · 위키 «14가지» 는 회의 번역/자료 답변을 둘로 나눠 센다.

## 구현 (2026-12-11 · [Opus])
- 서버: `config/featureHighlights.js`(자랑 13 + 메뉴 팁 11) · `services/supportTour.js` · `services/supportRoom.js`(방 생성·열기 때 첫 말 걸기 · 투어 턴) · `services/qhelperAnswer.js`(extraContext) ·
  `routes/support_room.js`(POST `/seen` 분 20 · POST `/tour` 분 10) · `models/SupportRoom.js` + `scripts/migrate-support-room-tour.js`(배포 슬롯).
- 화면: `components/Common/FeatureTourReporter.tsx`(MainLayout · useChromeLocation · 4초 머문 뒤) · `pages/QTalk/SupportTourToggle.tsx`(안내방 머리 띠) ·
  랜딩 `details.ts`(+5) · `HomeBragGrid.tsx`(홈 12장) · landing.json ko/en · seo-pages.json · llms.txt.
- 위키: `planq-highlights`(시작하기 · 인사이트 how-to) · `urgent-request`(Q task · 인사이트 how-to).
- 검사: `node dev-backend/scripts/check-feature-tour.js [--no-llm]`.
