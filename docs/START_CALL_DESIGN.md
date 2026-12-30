# 무료 시작 상담 30분 — 신청 길·측정 설계 (2026-12-29 · qid my7hkidh)

> Fable 설계 판정 원문 그대로(DESIGN: READY). 바꿀 때는 Fable 에 다시 묻는다.
> 1단계(방 3c502ee8) = 화면: `/start-call` 화면(희망 시간 방식 = 아래 mode `request`), 이름 통일, 옛 주소 이동, 메뉴·푸터.
> 2단계 = 서버: 실제 시간 고르기·Meet·확인 메일·관리자 처리·서버 쪽 이름·측정·월요일 요약(B③~⑧ · C).
> 제품 순서(A 끝)는 2026-12-30 Irene «권고대로» 로 확정 — D145.

## A. 전략 — 항목별 결론

| 항목 | 결론 |
|---|---|
| 대상(5~20명 대행·스튜디오·외주 대표·실장) | 확정. 반대 근거 없음. 가입 7곳의 업종은 확인 못 함 — 인터뷰 전까지 가설로 표기. |
| 경쟁자 = 카톡·엑셀 | 확정. |
| 약속 «부탁이 어디로 오든, 우리 팀 안에서는 빠지지 않는다» | 확정. «팀 안에서는» 한정이 있어 카톡을 자동으로 받지 못해도 거짓이 아니다. |
| 힘 = 내부 협업 | 확정. |
| 고객과의 관계(고객이 안 들어와도 됨) | 확정. 단 현재 «활성» 정의 4개 중 3개(사람 합류·고객방 대화·문서 발행)는 고객·팀원 참여가 조건이다. 깔때기에는 «첫 부탁 등록» 을 따로 둔다(C). |
| 제안(고객사 한 곳 일만 2주) | 확정. |
| 가설 | 확정(가설로 유지). 제품 데이터로는 못 가린다. |
| 숫자 우선순위(가입 뒤 첫날이 급함) | 확정. 가입 7·활성 1·문의 0. 표본 7이라 비율이 아니라 «7곳 중 1곳» 으로만 쓴다. 순방문 180에 내부·봇이 섞였는지는 확인 못 함. |
| 2월 말 목표(신청 10·체험 3·유료 2·사례 2) | 고침 — 숫자는 그대로, 전제 두 줄 추가. ① 광고 없음·월 순방문 180·90일 문의 0이라 신청 10은 사이트 유입만으로 안 나온다. 대부분 직접 연락·소개에서 온다고 전제하고 그 채널을 신청 원장에 남긴다(C). ② 사례 2는 유료 2곳이 모두 공개에 동의해야 해서 «동의 받는 대로» 로 읽는다. |
| 워프로랩과 나누는 선 | 확정. 정리할 잔재: D136·D138 문구와 코드에 «무료 업무 진단 30분» 이 남아 있다(`services/onboardingCall.js` DIAGNOSIS_CALL_SOURCE, `routes/inquiries.js` 알림 제목 «[업무 진단 30분]», `config/workDiagnosis.ts`). D142가 이름을 바꿨으니 구현 커밋에서 D136·D138을 «일부 바뀜→D142» 로 표시한다. |

**제품 순서 결론.** «막힌 곳 먼저 → Cue → Thinking Studio 3월 이후» 를 지지한다. 단 Cue를 미루는 것이 아니라 새 개발만 멈춘다.
- 근거: Cue는 워크스페이스에 일이 들어 있어야 값이 나오는데 가입 7곳 중 6곳이 일을 올리지 않았다. Cue 6단계는 이미 main에 합쳐져 있고 남은 것은 운영 켜기 전 비용 실측뿐이라, 1월에 실측만 해도 Cue 일정은 밀리지 않는다.
- 위험: 실측만으로는 Irene 이 체감하는 Cue 진전이 작다. 반대로 Cue 새 개발을 먼저 하면 2월 목표(체험 3·유료 2)를 받칠 가입 뒤 동선이 1월에 안 나온다.
- Irene 에게 물을 문장: **«1월은 상담 신청 길과 첫날 3단계를 먼저 하고, Cue 는 새 개발 없이 운영 켜기 전 비용 실측만 하는 순서로 바꿀까요?»**

## B. 신청 길 설계

**① 주소**
- 새 주소 `/start-call`(+ `/en/start-call`). `/start` 는 이미 쓰는 중(App.tsx 912·921)이라 못 쓴다. `/contact` 는 30일 11회 중 한국 3회라 섞으면 측정이 흐려진다.
- `/contact?type=onboarding`·`?type=diagnosis-call` 은 `/start-call` 로 replace 이동(쿼리의 utm 유지). visit·quote·enterprise 는 `/contact` 에 그대로.
- 옛 링크를 쓰는 곳: HomePage·PricingPage·SecurityPage·DocsTab·ContactPage·OnboardingCallFields·`config/workDiagnosis.ts`. 링크 상수 한 곳으로 모은다.
- 쓰기 문은 그대로 `POST /api/inquiries`, kind `onboarding_call`(ENUM 변경 없음). source 는 새 값 `start_call`(랜딩)과 기존 앱 대시보드 값. 옛 `landing_contact:diagnosis_call` 은 읽기만.
- `adPerformanceStats` 의 CALL_FORM 은 옛·새 source 를 IN 으로 같이 센다. 관리자 알림 제목은 «[시작 상담 30분]».

**② «연락처» 한 칸**
- 연락처 칸은 이메일로 받는다. 이름표는 «연락처» 그대로, 칸 안 안내글만 «회의 링크를 받을 이메일 주소».
- 전화번호를 넣으면 칸 아래에 «회의 링크를 메일로 보내 드려요. 이메일 주소를 적어 주세요.» 7번째 칸은 만들지 않는다.
- 이렇게 해야 완료 화면 «회의 링크를 메일로 보냈습니다» 가 참이다. `from_phone` 은 null.

**③ 슬롯**
- 담당·워크스페이스: 운영 `.env` 두 값 `START_CALL_BUSINESS_ID`(운영 1)·`START_CALL_HOST_USER_ID`(운영 1). 없으면 자동 확정이 꺼지고 «희망 시간» 방식으로 받는다.
- Irene 이 끄는 스위치는 그 워크스페이스의 기존 예약 켜기(`booking.enabled`). 꺼지면 같은 폴백. 30분·리드 24시간·근무시간·공휴일은 `computeSlots(biz)` 를 그대로 쓴다.
- 구글 쪽 바쁨: `busyIntervals` 는 PlanQ `calendar_events` 만 본다. 개인 구글 일정은 화면에 겹쳐 그리기만 하고 DB에 없다.
  - `computeSlots` 에 선택 인자 `extraBusy` 하나만 더한다(기본 없음 — 고객 예약 동작 불변).
  - 새 서비스(`services/startCall.js`)가 담당자의 개인 구글 연결에서 «보이기로 한 캘린더» 의 일정을 `events.list` 로 읽어 넘긴다. 60초 캐시(`personalCalendar.listEvents` useCache). 구글 «한가함» 표시 일정은 뺀다.
  - `freebusy` 는 지금 권한(calendar.events)으로 될지 확인 못 함 — 쓰지 않는다.
  - 구글 읽기가 실패하면 슬롯 0으로 본다(겹쳐 잡히는 것보다 폴백이 낫다).
- 무인증 `GET /api/inquiries/start-call/slots` 응답: `{ mode: 'slots'|'request', slots: [시작 ISO], duration: 30, timezone: 'Asia/Seoul' }` 뿐. 담당자·막힌 이유·일정 제목은 내보내지 않는다. 앞으로 14일, 하루 최대 4개(빠른 순, 오전 2·오후 2). 서버 캐시 60초.
- 표시는 항상 한국 시간. 브라우저 시간대가 서울이 아니면 «(한국 시간)» 과 현지 시각을 작게 덧붙인다.
- 동시 신청: `requestForActor` 와 같은 방식. 한 트랜잭션에서 담당 워크스페이스 행 `FOR UPDATE` → `computeSlots` 다시 계산(구글 바쁨은 트랜잭션 전에 읽은 것을 넘김) → 고른 시각이 없으면 409 `slot_taken` + 새 슬롯 → 있으면 일정·문의 두 행 쓰고 commit. Meet·메일은 commit 뒤.
- 남용 막기:
  - 같은 이메일의 열린(앞으로 올) 상담은 1건. 있으면 409 `already_booked`(날짜는 안 알려 줌).
  - 자동 확정은 IP당 24시간 2건(기존 3/시간·10/일 위에).
  - 시작 상담은 하루 2건·신규 자동 확정은 전체 하루 6건까지. 넘으면 mode `request`.
  - 숨긴 칸(honeypot)과 3초 미만 제출은 버린다.
  - 구글 초대는 지금처럼 `sendUpdates:'none'`, 참석자 미추가 — 구글이 제3자에게 메일을 보내지 않는다.
- 주의: 근무시간 설정이 없어 평일 9–18시(한국) = Irene 현지 8–17시로 열린다. 운영 반영 전에 워크스페이스 1의 근무시간·예약 설정을 Irene 이 한 번 봐야 한다.

**④ 원장**
- 정본은 `contact_inquiries` 한 행: kind `onboarding_call`, source `start_call`, `business_id` 는 신청자 워크스페이스(비로그인은 null). 담당 워크스페이스 번호를 넣지 않는다.
- `details`(v2): `{ v:2, mode:'slot'|'request', start_at, end_at, event_id, meet:'created'|'failed'|'none', team_size, focus, call_status:'booked'|'done'|'no_show'|'canceled', call_log:[…], linked_business_id? }`. `normalizeDetails` 에 v2 갈래(아는 키만). topics 칸은 새 폼에 없으니 서버 기본값.
- `calendar_events` 는 담당자 달력의 사본 한 줄: 담당 워크스페이스, `created_by` = 담당자, `created_via='start_call'`(STRING(20)이라 구조 변경 없음), `booking_status = NULL`, 본인만 보임, 제목 «[시작 상담] {회사} {이름}», 설명에는 문의 번호·관리자 링크만(이메일·메모 원문은 넣지 않음).
- `booking_status` 를 비우는 까닭: 값이 있으면 고객 예약 화면·`recordFinishedBookings` cron·`confirmInternal`(고객 행·영업 단계·게스트 메일)에 엮인다. 이 길은 clients·conversations·영업 단계·게스트 링크를 만들지 않는다. 겹침은 일정 자체가 막는다.
- Meet 순서는 `confirmInternal` 과 같되 그 함수는 부르지 않는다: `resolveMeetSource`(personal 만) → `createMeeting` → 일정에 `meeting_url` → `linkMeeting` → `reconcile`.
- DB 구조 변경 없음.

**⑤ 실패 때 화면·메일(그때만 쓰는 대체 문구)**
- 시간은 잡혔는데 Meet 실패·연결 없음
  - 화면 ko: «시간 잡았습니다 / {날짜} {시간}에 만나요. 회의 링크는 하루 안에 메일로 따로 보내 드립니다. 준비하실 건 없습니다. 최근에 놓친 부탁 하나만 떠올려 주세요.»
  - 화면 en: "You're booked / See you on {date} at {time}. We'll email your meeting link within a day. Nothing to prepare — just think of one request that slipped recently."
  - 메일: 제목 같음. 본문의 «아래 링크로 들어오시면 됩니다. / {회의 링크}» 자리만 «회의 링크는 하루 안에 이 주소로 따로 보내 드립니다.» / "We'll send your meeting link to this address within a day."
  - 관리자 알림 제목 «[시작 상담·회의 링크 없음]».
- 슬롯 0·엔진 꺼짐·구글 읽기 실패·상한(mode `request`)
  - «편한 시간» 칸이 지금의 날짜+오전/오후/저녁 3개로 바뀐다. 버튼 «상담 신청하기» / "Request a call".
  - 완료 ko: «신청 받았습니다 / 적어 주신 시간에 맞춰 하루 안에 메일로 시간을 확정해 드립니다. 준비하실 건 없습니다. 최근에 놓친 부탁 하나만 떠올려 주세요.»
  - 완료 en: "Request received / We'll confirm a time by email within a day, based on the times you gave. Nothing to prepare — just think of one request that slipped recently."
  - 메일은 지금의 접수 확인 메일(이름만 «시작 상담»).
- 409 `slot_taken`: «방금 다른 분이 먼저 잡은 시간입니다. 다른 시간을 골라 주세요.» / "That time was just taken. Please pick another."
- 409 `already_booked`: «이미 잡아 둔 상담이 있습니다. 시간을 바꾸시려면 받은 안내 메일에 답장해 주세요.» / "You already have a call booked. To change the time, reply to the confirmation email."
- 확인 메일 발송 실패
  - 자동 확정의 확인 메일은 응답 전에 보내고 결과를 본다(24시간 1통 제한은 이 메일에 걸지 않음 — 같은 이메일 열린 상담 1건 규칙이 대신 막는다).
  - 실패 화면 ko: «시간 잡았습니다 / {날짜} {시간}에 만나요. 안내 메일이 늦어지고 있어 회의 링크를 여기에 적어 둡니다: {회의 링크}»
  - 실패 화면 en: "You're booked / See you on {date} at {time}. The email is delayed, so here is your meeting link: {link}"
- 개발 DB에는 구글 연결이 0이라 개발에서는 늘 «Meet 실패» 갈래가 나온다. 정상 갈래는 운영에서만 증명된다.

**⑥ 앱 대시보드 신청 카드**
- 같은 슬롯 고르기 컴포넌트·같은 `POST /api/inquiries`. 이름·회사·이메일은 계정 값이라 화면에 인원·놓치는 일·시간 3칸만.
- 노출 술어 `onboardingCall.availability` 는 바꾸지 않는다(팀 체험·대표/관리자·열린 신청 0).
- 이름은 «무료 시작 상담 30분». 완료·메일 문구는 랜딩과 같다.

**⑦ 관리자 처리**
- 관리자 문의 화면의 상담 행에 시각·회의 링크·상태 칩과 버튼 4개: 상담 완료 / 안 옴 / 취소 / 시간 변경. Meet 실패 건에는 «회의 링크 다시 만들기»(성공하면 원본 확인 메일 발송).
- `PATCH /api/inquiries/admin/:id` 에 허용 목록 `call_action` 추가. 결과는 `details.call_status`·`call_log`. 문의 status 는 신청 = new, 완료·안 옴·취소 = resolved. 감사 로그를 남긴다.
- 취소: 일정 삭제(`removeEverywhere` — 구글 사본까지) + 신청자 메일. 시간 변경: 같은 슬롯 계산(`excludeEventId`)으로 새 시각 → 일정 수정·구글 반영(회의 링크 유지) + 신청자 메일.
- 취소·시간 변경은 메일이 나가므로 받는 주소를 적은 `ConfirmDialog` 로 확인. 완료·안 옴은 메일 없음.
- 메일 문구
  - 변경 ko: «{이름}님, 상담 시간이 {날짜} {시간}으로 바뀌었습니다. 회의 링크는 그대로입니다. / {회의 링크} / PlanQ 드림»
  - 변경 en: "Hi {name}, your call has moved to {date} at {time}. The meeting link is the same. / {link} / — PlanQ"
  - 취소 ko: «{이름}님, {날짜} {시간} 상담이 취소되었습니다. 다시 잡으시려면 이 메일에 답장해 주세요. / PlanQ 드림»
  - 취소 en: "Hi {name}, your call on {date} at {time} has been canceled. Reply to this email to set a new time. / — PlanQ"
- 자동 «안 옴» 처리는 없다. 끝난 지 24시간 넘게 처리 안 한 상담은 월요일 요약에 건수로.

**⑧ 되돌리기 어려운 부분 — 구현 뒤 Fable 완료 검증 대상(공개 주소·외부 발송)**
1. 무인증 GET 응답에 시작 시각·길이·시간대·mode 외 다른 키가 0개.
2. 동시 2건 같은 시각 → 1건 201, 1건 409. 일정 1행.
3. 구글 일정이 있는 시각이 슬롯에서 빠진다(운영 읽기 전용 실측). 구글 읽기 실패를 흉내 내면 mode `request`.
4. 남용: 같은 이메일 2번째 409 · IP 3번째 자동 확정 거절 · 하루 상한 넘으면 `request` · 숨긴 칸 채운 요청은 행 0·메일 0.
5. 두 원장: 신청 뒤 담당 워크스페이스의 clients·conversations·영업 단계·게스트 링크 증가 0. 문의 행의 `business_id` 가 담당 워크스페이스가 아님. 고객 예약 화면·`recordFinishedBookings` 에 이 일정이 안 잡힘. 기존 고객 예약 슬롯 결과 불변.
6. 메일: 원본 문구 글자 대조(ko/en) · Meet 실패 때 «링크 보냈습니다» 문구가 안 나감 · 구글 초대 메일 0.
7. «이 메일에 답장» 이 실제로 Irene 이 읽는 주소로 오는가. `sendInquiryReceivedEmail` 에 replyTo 지정이 안 보였다. 발신 주소 편지함을 누가 읽는지는 확인 못 함 — 구현 방이 확인하고, 읽는 주소가 아니면 replyTo 를 지정해야 문구가 참이 된다.
8. 운영 `.env` 두 값이 없을 때 폴백으로 서는지, 개발에서 Meet 실패 갈래가 서는지.
9. 취소·시간 변경: 구글 사본 삭제·수정, 확인창에 주소 표기.
10. 옛 `?type=` 주소 이동, 폰·태블릿·데스크탑에서 슬롯 고르기가 실제로 보이는지.

**⑨ 원본 문구 영어판**
- 이름: "Free 30-minute kickoff call" · 버튼: "Book a time"
- 칸: Name / Company / Contact (안내글 "Email for your meeting link") / How many people work with you? / One thing that slips most these days (one line, optional) / A time that works
- 제목: "Bring the one thing that keeps slipping these days"
- 설명: "In 30 minutes we'll put that one thing into PlanQ together. We meet online, and it's free. If PlanQ isn't a fit, we'll tell you."
- 남는 것: "What you'll have after 30 minutes: PlanQ set up for one client / your first task list / three things to try over two weeks"
- 완료: "You're booked / See you on {date} at {time}. We've emailed your meeting link. Nothing to prepare — just think of one request that slipped recently."
- 메일 제목: "{date} {time} — your PlanQ kickoff call"
- 메일 본문: "Hi {name}, thanks for booking. / Join with the link below on {date} at {time}. / {link} / In 30 minutes we'll take one thing that often slips at {company} and put it into PlanQ together. There's nothing to prepare. / To change the time, just reply to this email. / — PlanQ"

## C. 측정 정의

**공통**
- 주 = 한국 시간 월~일. 숫자는 «곳(사람) 수». 분모 10 미만이면 비율을 내지 않는다(`adPerformanceStats` 의 MIN_BASE).
- 내부 제외 = `insiderWhere`(시험 워크스페이스 소속 · 내부 이메일 도메인 · 면제 워크스페이스 대표) + 플랫폼 관리자·게스트·AI + 초대 수락 계정(`INVITED_SQL`). 신청은 이메일 도메인 + 로그인 신청자의 같은 술어 + status≠spam.
- 채널 = 그 사람의 가장 이른 첫 접점. 신청이 있으면 `lead_attributions`(inquiry, first), 없으면 `signup_attributions`(first), 둘 다 없으면 `users.signup_source`, 그래도 없으면 «직접·모름».
- 묶음: 직접·모름 / 검색(구글·네이버) / SNS / AI(chatgpt 등) / 글(lab·블로그) / 소개·직접 연락 / 기타.
- «소개·직접 연락» 은 Irene 이 보내는 링크에 `utm_source=direct_invite` 를 붙여 기존 UTM 길로 받는다. 새 표 없음. 분류에 별칭 추가가 필요한지는 확인 못 함(`adChannel` UTM_ALIAS).

| 단계 | 정의 | 분모·창 |
|---|---|---|
| 1 방문 | `landing_visits.views` 합, source ≠ 'internal'(진입 조회), 채널별. 사람 수는 전체만(`landing_visitors` 일별 순방문 합 — 채널 칸 없음). 보조 줄: `/start-call` 도달 조회(내부 이동 포함). | 주. 내부·봇 제외 여부는 확인 못 함 — 표에 «조회 수(사람 아님)» 표기. |
| 2 상담 신청 | `contact_inquiries` kind='onboarding_call' ∧ source ∈ {start_call, 앱 대시보드, 옛 두 값} ∧ status≠'spam'. 사람 = 소문자 이메일 중복 제거. 자동 확정/희망 시간 구분 표시. | 신청일 기준 주. |
| 3 상담 완료 | `details.call_status='done'`(관리자 처리). | 분모 = 그 주에 상담 시각이 지난 신청(취소 제외). 미처리는 «처리 안 함» 으로 따로. |
| 4 가입 | `adPerformanceStats` L3 가입 술어 그대로. | 가입일 기준 주. |
| 5 첫 부탁 등록 | 가입 후 168시간 안에, 대표 워크스페이스(삭제 제외)에서 사람이 등록한 업무 1건 이상: `recurrence_parent_id` NULL ∧ 작성자 is_ai=0 ∧ `created_via` NULL·'manual'·'paste'(첫날 붙여 넣기 · 12-30 Fable). 활성 (a)와 두 가지가 다르다 — 3건이 아니라 1건, 후보에서 사람이 등록한 것(`from_candidate_id`)도 센다. | 분모 = 가입 후 168시간 지났고 대표 워크스페이스가 있는 가입자. 지운 업무는 못 센다(행 삭제). |
| 6 2주째 사용 | 가입 후 8~14일째(168~336시간)에 대표 워크스페이스에서 사람이 남긴 `audit_logs` 행이 서로 다른 한국 날짜 2일 이상. 로그인·인증 행(action 'auth.%')은 제외. | 분모 = 가입 후 336시간 지난 가입자. |
| 7 유료 | 대표 워크스페이스에 payments paid·plan·is_revenue=1이 1건 이상. | 성숙 = 가장 긴 체험 + 7일 지난 가입자. 그 전은 «집계 중». |

구현 방이 실측할 것(확인 못 함)
- 가입 직후 자동으로 생기는 업무가 0건인지. 있으면 5단계에서 그 `created_via` 를 뺀다.
- 후보 등록 때 `created_via` 값.
- 업무 등록·수정이 `audit_logs` 에 실제로 남는지. 양성 대조 1건씩.
- 5·6은 새 정의다. `activationStats` 옆에 한 곳으로 두고, 바꿀 때는 Fable calc.

**신청 이메일과 가입 이메일이 다를 때**
- 연결 순서: ① 로그인 신청(`from_user_id`) ② 같은 이메일 ③ 관리자가 «상담 완료» 처리 때 고른 워크스페이스(`details.linked_business_id`).
- 회사 도메인이 같은 것(무료 메일 제외)은 자동 연결하지 않고 관리자 화면에 «연결 후보» 로만.
- 연결 안 된 신청은 «신청만» 으로 남는다(가입 수에 억지로 합치지 않음).

**상담 없이 가입한 사람**
- 두 길을 나란히: «상담 길»(신청이 가입보다 먼저) 신청→완료→가입→첫 부탁→2주째→유료 / «바로 가입 길» 가입→첫 부탁→2주째→유료.
- 가입 뒤에 앱 카드로 신청한 곳은 «바로 가입 길» 에 두고 «상담 받음» 표시. 두 길의 가입 이후 단계를 곳 수로 비교한다.

**표본이 작을 때**
- 주간은 전부 곳 수. 옆에 누적(2026-12-29 이후 코호트).
- 비율은 분모 10 이상일 때만. 성숙 안 된 코호트는 «집계 중».

**«막힌 단계» 고르는 규칙**
- 최근 8주 누적, 성숙한 코호트만. 이웃한 두 단계마다 «못 넘어간 곳 = 앞 − 뒤» 를 구한다(2→3, 3→4, 4→5, 5→6, 6→7).
- 가장 많이 잃은 쌍이 막힌 단계. 동률이면 뒤쪽(돈에 가까운) 단계.
- 앞 단계가 3곳 미만인 쌍은 «표본 부족 — 판단 보류».
- 1→2는 단위가 조회 수라 비교에 넣지 않는다. 대신 4주 신청 0건이면 «신청 길 막힘» 을 함께 띄운다.
- 권고는 단계별 고정 문장 표(규칙 기반, AI 생성 아님). ko/en 문장은 구현 방이 설계 문서에 적어 Irene 에게 한 번 보인다.

**월요일 요약**
- 매주 월 09:00 한국 시간 cron → `notifyPlatformAdmins`(메일 + 종 + 폰 푸시). 내부 수신이라 외부 발송이 아니다.
- 본문: 지난주 단계별 곳 수(두 길) · 누적 · 막힌 단계 + 권고 한 줄 · 처리 안 한 상담 건수. 링크는 `AdminLandingVisitsPage` 의 새 «깔때기» 탭.
- 저장 표 없음 — 매번 계산한다.
- 새 알림 종류를 관리자 알림 설정 화면에 등록해야 하는지는 확인 못 함(구현 방 확인).

**구현에서 정해진 것 (2026-12-30 · [Opus] 실측)**
- 가입 직후 자동 업무 0건 · 후보 등록은 `created_via` NULL(`from_candidate_id` 만) · 업무 등록·수정은 `audit_logs` 에 남는다. 다만 서버가 사람 이름으로 남기는 자동 행(`attendance.midnight_split`·`*.auto_*`·`*.purge`)이 있어 6단계에서 뺀다.
- `direct_invite` 는 `utm:direct_invite` 로 들어온다 → 별칭 추가 없이 묶음에서만 «소개·직접 연락». 유료 광고는 «기타».
- 방문은 검색 로봇·로그인한 사람을 이미 빼고 센다(내부 사람의 비로그인 방문은 못 뺀다).
- 새 알림 종류는 만들지 않는다 — 기존 `inquiry` 를 쓴다(ENUM 이라 새 값은 DB 변경).
- 3→4 의 «성숙» = 상담 시각 뒤 168시간(설계에 값이 없던 칸 · 12-30 Fable 확인).
- «상담 완료» 는 상담 시각이 지난 뒤에만 된다. 담당자의 구글 연결이 없으면 시간은 열리되 관리자 화면에 한 줄로 알린다.
- 희망 시간 신청은 관리자가 완료·안 옴으로 처리한 것만 3단계 대상에 든다. 처리 전이면 «시간 확정 전» 으로 따로 센다.

**권고 고정 문장** (정본 `services/leadFunnel.js` `ADVICE`)

| 막힌 곳 | 한국어 | 영어 |
|---|---|---|
| 신청 → 상담 완료 | 신청은 왔는데 상담까지 못 갔습니다. 안 온 분께 다른 시간을 먼저 제안하세요. | Requests came in but the calls did not happen. Offer another time to the people who missed theirs. |
| 상담 완료 → 가입 | 상담은 했는데 가입으로 이어지지 않았습니다. 상담 끝에 그 자리에서 워크스페이스를 같이 여세요. | Calls happened but sign-ups did not follow. Open the workspace together before the call ends. |
| 가입 → 첫 부탁 | 가입은 했는데 첫 부탁을 올리지 않았습니다. 가입한 분께 최근에 놓친 부탁 하나를 같이 올려 보자고 하세요. | People signed up but added no first request. Offer to add one recently missed request together. |
| 첫 부탁 → 2주째 | 첫 부탁은 올렸는데 다음 주에 다시 오지 않았습니다. 그 부탁이 어떻게 됐는지 물어보세요. | They added a first request but did not come back the next week. Ask how that request went. |
| 2주째 → 유료 | 계속 쓰는데 결제로 이어지지 않았습니다. 체험이 끝나기 전에 쓰는 사람 수와 맞는 요금제를 짚어 주세요. | They keep using it but have not paid. Before the trial ends, point out the plan that fits their team size. |
| 4주 신청 0건 | 4주 동안 상담 신청이 한 건도 없습니다. 신청 길(/start-call)로 가는 링크부터 늘리세요. | No call requests in 4 weeks. Start by adding more links to /start-call. |
| 표본 부족 | 아직 표본이 적어 막힌 단계를 고르지 않습니다. 신청과 가입을 더 모은 뒤 판단하세요. | The sample is still too small to name a stuck step. Collect more requests and sign-ups first. |

## Irene 에게 올릴 것
1. 제품 순서 질문(A 끝 문장).
2. 알림 두 줄(질문 아님): «연락처» 칸은 이메일로 받는다 · 상담은 한국 평일 9–18시(Irene 현지 8–17시)에 열리니 운영 반영 전에 워크스페이스 1의 근무시간·예약 설정을 한 번 볼 것.

## 확인 못 함 모음
- 전략 문서 원본 `claude/planq-copy-strategy.md` 는 서버에서 찾지 못했다 — 지시문에 실린 내용으로 판정했다.
- 발신 주소 편지함을 누가 읽는지 · `freebusy` 권한 · 방문 집계의 내부·봇 제외 · 가입 직후 자동 업무 · 후보 등록 `created_via` · `audit_logs` 실제 기록 범위 · 새 알림 종류 등록 · `direct_invite` 분류 · 가입 7곳의 업종.

DESIGN: READY
