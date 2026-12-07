# 03 — 고객·영업(Q sale)·상담·문의·프로젝트·일정(캘린더·예약)·Q note — 이벤트 기록 감사 (읽기 전용)

조사일 2026-12-07 · [Opus] · 코드는 읽기만, dev DB 는 SELECT만, q-note SQLite 는 python `sqlite3` 읽기 전용(`mode=ro`)으로만 열었다(서버에 sqlite3 명령이 없음).

## 조사 범위
- 라우트: clients.js · client_invites.js · client_links.js · client_subscriptions.js · client_home.js · sale.js · sale_contacts.js · sale_inquiries.js · sale_interactions.js · sale_save.js · sale_summary.js · inquiries.js · intake_cases.js · customer_entry.js · projects.js(4034줄 — 변경 라우트 52개 중 상태·멤버·단계·고객·메모·이슈·이력 위주) · project_refs.js · project_files.js · project_guest_link_mail.js · calendar.js · calendar_materials.js · calendar_sync.js · booking_admin.js · guest_booking.js · personal_calendar.js · qnote_bridge.js · records.js
- 서비스: salesStage · saleInteraction · saleCommon · prospect · intakeCase · booking · calendarReverseSync · calendarWorkspaceBackfill · eventTaskLink · actions/event_actions · actions/client_actions · projectStageEngine · memberHandover · clientToMember · clientLinkSource · task_extractor(Q note 부분) · event_stream(대조용)
- 모델·DB: clients · client_interactions · client_stage_history · contact_inquiries · workspace_inquiries · intake_cases · projects · project_status_history · project_history_entries · project_stages · project_members · calendar_events · calendar_event_attendees · calendar_event_gcal_links · q_record_audits · qnote_usage_events · task_candidates · tasks · audit_logs
- Q note: `/opt/planq/q-note/data/qnote.db`(실제 DB. 루트의 `q-note/qnote.db` 는 0바이트 빈 파일) — sessions · summaries · utterances · speakers · detected_questions. routers/sessions.py · live.py · llm.py · audio_upload.py

**못 본 범위**: projects.js 의 업무·대화 관련 라우트(다른 영역 담당) · client_subscriptions 의 청구 계산(청구 영역 담당) · 구글 쪽 실제 동기화(dev 에 `calendar_event_gcal_links` 0행 — 동작을 실측할 수 없었다) · 운영 DB(접속 금지).

> **dev DB 를 읽을 때 주의**: dev 행의 대부분은 자동 시험(e2e) 스크립트가 만들고 지운 것이다. 예: `client.stage_change` 감사 572건 중 대상 고객이 아직 남아 있는 것은 40건뿐이다. 그래서 «감사 건수 대 이력 행 수» 비교로 누락을 판정하지 않았다. 판정은 코드 경로로 하고, DB 는 «실제로 쌓이는가·어떤 칸이 채워지는가» 를 확인하는 데만 썼다.

---

## 1. 기능 목록

| 메뉴/화면 | 백엔드 |
|---|---|
| Q sale 고객 목록·상세·단계·타임라인 | `routes/sale.js` (목록·상세·PATCH·POST stage·timeline) |
| 고객 등록·초대·직접 관리·재초대 | `routes/client_invites.js` (/invite · /managed · /register-managed · /resend-invite), `routes/clients.js` (POST·PUT·archive·DELETE·history) |
| 담당자·명함·사업자등록증 | `routes/sale_contacts.js` |
| 상담 기록(고객응대 내역) | `routes/sale_interactions.js` → `services/saleInteraction.createInteraction` |
| 상담 메모(댓글) | `sale_interactions.js` /consults/:kind/:id/notes (project_notes 테이블 공유) |
| 메일·채팅 → 상담·고객으로 저장 | `routes/sale_save.js` (inbox promote/dismiss/purge/restore, save-as-client) → `services/actions/client_actions` |
| 신규 문의(공개 페이지·창구 폼) | `sale_inquiries.js`(팀 화면) · `services/workspaceInquiry.submit`(접수) |
| 랜딩 문의(플랫폼) | `routes/inquiries.js` (platform_admin 전용) |
| 접수 양식 → 사건(프로젝트)·업무 | `routes/intake_cases.js` → `services/intakeCase` |
| 고객 창구 설정·게스트 링크 | `routes/customer_entry.js` |
| AI 고객 요약 | `routes/sale_summary.js` |
| 정기 구독(고객) | `routes/client_subscriptions.js` |
| 고객 홈(로그인 고객) — 예약 | `routes/client_home.js` → `services/booking` |
| 프로젝트 목록·상세·상태·멤버·단계·고객·메모·이슈·이력·연결 | `routes/projects.js`, `project_refs.js`, `services/projectStageEngine` |
| 캘린더 일정 CRUD·참석 응답·공유·자료 | `routes/calendar.js`, `calendar_materials.js` → `services/actions/event_actions` |
| 상담 예약(팀·게스트·계정 고객) | `booking_admin.js`, `guest_booking.js`, `client_home.js` → `services/booking.js` |
| 구글 캘린더 동기화 | `calendar_sync.js`, `personal_calendar.js`, `services/calendarReverseSync`(cron), `calendarSync` |
| Q note 세션(회의 녹음·요약·질문) | FastAPI `q-note/routers/*` (SQLite) |
| Q note → 업무 후보 | `routes/qnote_bridge.js` → `services/task_extractor` |
| Q records(표·설문) | `routes/records.js` → q_record_audits |

---

## 2. 이벤트 인벤토리

열 약어 — 주체: 사람/AI(Cue·외부 에이전트)/시스템(cron) 구분 · 전후값 · 연결 키(T=업무, P=프로젝트, C=고객, E=일정).

### 2-1. 고객·영업(Q sale)

| 기능 | 사용자 행동/시스템 동작 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 구분 | 전후값 | 연결 키 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 고객 등록(직접 관리·초대·POST) | 사람이 고객 생성 | client.created(경로별) | 정상 기록 | audit_logs `client.created_managed`·`client.invited`·`client.registered_managed` (client_invites.js:148·246·269, clients.js:110) | 사람(user_id). AI 경로 없음 | 새 값만(생성) | C | 신규 고객 → 첫 접촉 업무 발견 | 경로마다 액션 이름이 다르다(created_managed/invited/registered_managed/save_from_guest) | «고객 생김» 한 이름 + `via` 로 통일 | 90일 created_managed 553 · invited 35 |
| 문의 고객(prospect) 자동 생성 — 예약·접수 양식 | 시스템이 고객 행 생성 | client.created(auto) | **불완전 기록** | `services/prospect.js:22` 생성 — 고객 생성 감사 없음. 단계 전이 감사(`client.stage_change` auto, user_id NULL)와 `booking.request.created_client`·`intake.case_create.client_id` 로만 간접 추적 | 자동(user NULL)은 구분되나 «무엇이 만들었나» 는 reason 문자열뿐 | 없음 | C(+E·intake) | 신규 문의 고객 감지 | 고객 생성 자체를 찾으려면 세 액션을 엮어야 한다 | prospect 생성에 `client.created` {via:'booking'/'intake'} 1행 |
| 메일·채팅·게스트·신규 문의 → 고객으로 저장 | 사람이 저장/기존 고객 연결 | client.saved_from_source | 정상 기록 | `client_actions.js:87` `client.save_from_guest`/`client.link_from_sale` + new_value.from(manual/email_thread/inquiry/guest_link)+thread_id·inquiry_id | 사람 | 출처 id | C + 메일 스레드·문의 | 문의 → 고객 전환 깔때기 | 이름 `save_from_guest` 가 메일·문의 출처에도 쓰인다(from 칸으로 구별은 됨) | 이름 정리 | from 분포 manual 23·email_thread 6·inquiry 2·guest_link 2 |
| 고객 정보 수정(Q sale PATCH·clients PUT·명함·청구 담당) | 사람이 칸 수정 | client.updated | 정상 기록 | sale.js:324 · clients.js:232 · sale_contacts.js:188·272 — 바뀐 칸만 old/new | 사람 | **있음**(바뀐 칸만) | C | 정보 보강 진행 | clients PUT·sale PATCH 둘 다 같은 액션이지만 칸 목록이 다르다(같은 고객을 두 문이 고친다) | — | 90일 82건 |
| **사례 D — 고객 정보가 «충분한가» 판정** | 시스템이 필요 정보 충족 판단 | client.info_complete / missing_fields | **미기록(판정 자체가 없음)** | 서버·화면 어디에도 «필수 정보 충족» 술어가 없다. `completeness·missing_fields·readiness` 검색 0건(sale·client 영역). 청구서 발행 시 사업자 정보를 «채워 넣을 뿐» 비었는지 판정하지 않음(ClientBillingInfoForm helper 문구) | — | — | C | 청구·계약 전 «정보 부족» 대기 업무를 만드는 근거 | 정보 충족 판단의 근거가 남지 않는다 | 먼저 «무엇이 필요한가»(용도별: 청구=사업자번호·세금계산서 메일 / 계약=대표자·주소 등)를 정의해야 함 — **설계 대상(Fable design)**. 그 뒤 client.updated 마다 파생 계산(컬럼 저장보다 파생 권장) | grep 0건 |
| 담당자(연락처) 추가·수정·삭제 | 사람 | client.contact_* | 정상 기록 | sale_contacts.js:198·218·235·253 | 사람 | 삭제는 옛 이름·이메일, 수정은 바뀐 칸 | C | — | 삭제 감사에 이메일 원문이 들어간다(개인정보 — 보관기간 규칙 확인 필요) | 마스킹 확인 | contact_created 544 · updated 6 · deleted 5 |
| 영업 단계 변경(사람) | 사람이 단계 바꿈 | client.stage_change | 정상 기록 | 단일 문 `services/salesStage.setStage` → client_stage_history(from/to/origin/changed_by/reason/source_ref) + audit + 방송. 다른 곳에서 `sales_stage` 를 직접 update 하는 코드 없음(grep 확인, 시드 스크립트 제외) | origin manual + changed_by | **있음** | C (+source_ref) | 진행/정체 판단, won→프로젝트 | lost 사유 필수(사람만) | — | history 43행(90일 43) · audit 572 |
| 영업 단계 변경(자동 — 예약 신청·확정·접수 양식) | 시스템 | client.stage_change(auto) | 정상 기록 | booking.js:621·809, prospect.js:41 → setStage origin auto, source_ref {calendar_event_id} | origin auto, changed_by NULL | 있음 | C + E | 예약 확정 = 상담 단계 근거 | **reason 값이 코드와 한글 문장이 섞여 있다**(`booking_request` 194 vs `상담 예약 신청` 56, `mail_inquiry` 33 vs `메일 문의` 3). 기계 판정에 그대로 못 쓴다 | reason 을 코드로 고정, 표시는 번역 | audit reason 분포 |
| «수주(won)» 자동 판단 | 계약 서명·프로젝트 생성·첫 결제 때 | client.stage_change won(auto) | **미기록(동작 없음)** | won 으로 바꾸는 자동 경로가 없다(setStage 호출 5곳 모두 inquiry/consulting) | — | — | C·P | 수주→프로젝트 착수 판단 | 계약했는데 단계는 «제안» 에 머문다 | 자동 전이 여부는 정책(«단계는 자동으로 바꾸지 않는다» 규칙과 충돌) — **Irene 결정 필요** |
| 상담 기록 생성(사람·메일·Q note) | 사람이 상담 저장 | client.interaction.create | 정상 기록 | `saleInteraction.createInteraction` (한 문) → client_interactions + audit + last_touch_at | 사람. source_kind manual/email/qnote 는 서버가 소유 확인 뒤 박음 | 새 값 | C (+project_id, calendar_event_id, qnote_session_id 칸) | 접점 시각=후속 업무 기준 | project_id 칸이 있으나 dev 43행 중 0행 채움 — 상담→프로젝트 연결이 실제로 안 쓰임 | 저장 화면에서 프로젝트 선택 or 파생 | 90일 audit 129, 행 43(project_id 0) |
| 상담 기록 수정·삭제 | 사람 | client.interaction.update/delete | 정상 기록 | sale_interactions.js:54·69 (soft delete deleted_at/by) | 사람 | 바뀐 칸 | C | — | update 는 dev 0건(쓰이지 않음 — 검증 필요) | — | delete 13 |
| 자동 상담 기록 «확인함» | 사람 | client.interaction.reviewed | 불완전 기록 | 행의 reviewed_at/reviewed_by 만(sale_interactions.js:79) — 감사 없음 | 사람(reviewed_by) | 없음(1회성) | C | 자동 기록 검토 여부 | 이력이 행 칸뿐 | 저위험 — 그대로 둬도 됨 |
| 예약 끝남 → 상담 원장 1행 | cron 15분 | client.interaction(auto) | 불완전 기록 | `booking.recordFinishedBookings` (booking.js:874) → origin auto, source_kind calendar, created_by=담당 멤버 | origin auto 로 구분. 감사 없음 | — | C + E | **회의 완료 근거** | created_by 에 사람 id 를 넣어 «사람이 만든 것» 처럼 보일 수 있다(origin 으로만 구분) · dev 에 calendar 출처 0행(확정 예약이 전부 지워짐 — 검증 필요) | 감사 1행 or created_by NULL | DB 0행 |
| 고객 보관·복원·삭제 | 사람 | client.archived/activated/deleted | 정상 기록 | clients.js:300·349 — 삭제는 **물리 삭제**(client.destroy) | 사람 | 보관은 상태, 삭제는 스냅샷 | C | — | 물리 삭제라 단계 이력 고아 3행(client_stage_history) | — | archived 15 · deleted 21 · 고아 3 |
| 지난 메일 자동 연결 | 시스템(고객 주소 생김/바뀜) | client.link_past_mail | 정상 기록 | mailLink.afterClientAddressesChanged → audit thread_ids | actorUserId 또는 NULL | 붙인 스레드 id | C + 메일 | 고객 메일 = 상담 근거 | — | — | 15건 |
| 상담 메모(댓글) | 사람 | sale.note_create/delete | 정상 기록 | sale_interactions.js:168·191 (project_notes 테이블) | 사람 | 삭제 스냅샷 | C/문의 | — | — | — | 108/108 |
| 메일 상담함 정리(승격·무시·영구 빼기·되돌리기) | 사람 | sale.inbox_promote · mail.triage_correct | 정상 기록 | sale_save.js:119~273 `writeAudit`(await) | 사람 | 이전 분류 | 메일 스레드(C 는 등록 뒤) | 사람이 고친 분류 = 판정 학습 근거 | 90일 0건(이 경로 dev 미사용) | — | 검증 필요 |
| AI 고객 요약 새로고침·수동 수정 | 사람(버튼)→AI | client.summary_refresh | **미기록** | sale_summary.js:28·50 — clients.summary_updated_at·summary_model·summary_manual 칸만, 감사 없음 | 없음 | 없음 | C | 낮음 | AI 산출물 변경 이력 없음 | 낮음(덮어쓰기 기록만 필요하면 1줄) | — |
| 신규 문의(워크스페이스) 접수·상태 | 무인증 접수 / 사람 처리 | inquiry.receive / inquiry.status | 정상 기록 | workspaceInquiry.submit · sale_inquiries.js:81 | 접수 user NULL(외부), 처리 사람 + handled_by | 상태 | client_id·email_thread_id 칸 | 미처리 문의 → 대기 업무 | — | — | receive 53 · status 28 |
| 랜딩 문의(플랫폼) 상태 변경 | platform_admin | inquiry.status | **미기록** | inquiries.js:229 PATCH — 감사 없음(답장만 `inquiry.reply_send`) | — | 없음 | 없음 | 플랫폼 운영용 | 업무 자동화 대상 아님 | 낮음 | — |
| 정기 구독(고객) 생성·수정 | 사람 | client_subscription.* | 정상 기록 | client_subscriptions.js | 사람 | 수정 시 이전 값(최근 커밋) | C | 청구 일정 | — | — | created 31 · updated 5 |
| AI 에이전트(MCP) 고객 조회·문의 생성·상담 추가 | 외부 AI | agent.* | 정상 기록(에이전트 원장) | audit `agent.create_client_inquiry` 22 · `agent.add_client_interaction` 7 | action 접두어 `agent.` 로 구분. **acting_for_user_id 는 90일 전체 11만 행 중 6행만 채워짐** | 도구 인자 | C | — | 에이전트가 만든 상담 행 자체(client.interaction.create)는 사람 이름으로만 남아 같은 행을 두 감사가 다른 주체로 말한다 | 행동 계층 감사에 `via`(agent:이름) 일관 기입 | — |

### 2-2. 상담 예약(사례 B)·접수 양식

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 예약 신청(게스트·계정 고객) | 고객 신청 | booking.request | 정상 기록 | 단일 문 `services/booking.js` audit(:439) — new {booking_status, start_at, client_id, created_client, by: guest/account} | `by` 로 게스트/계정 고객 구분, user_id 는 계정 고객만 | 새 값 | E + C | 신규 상담 요청 → 담당 확인 업무 | — | — | 566(user NULL 566) |
| **예약 확정(사례 B)** | 팀 승인 / 고객이 제안 수락 | booking.confirm | 정상 기록(불완전 1) | booking.js:766 confirmInternal → 상태 confirmed + Meet + 구글 + 단계 consulting(auto) + audit {from, by: team/guest/account} + 알림 + 메일 | `by` 로 팀/고객 구분 | from→confirmed | E (client 는 참석자 행으로만) | 확정=상담 일정 확보, 끝나면 상담 원장 | 확정 감사에 client_id 가 없다(참석자 테이블을 다시 찾아야 함) · Meet 생성 실패는 경고만 응답에 담기고 감사엔 없음 | client_id·meet 결과를 new_value 에 | 402 |
| 예약 제안(다른 시간) | 팀 | booking.propose | 불완전 기록 | booking.js teamPropose — **이전 시각(start_at)은 남지 않는다**(old 에 상태만) | 사람 | 상태만 | E | 일정 변경 추적 | 원래 요청 시각 유실 | old start_at 기록 | 158 |
| 예약 거절·취소·시간 변경 | 팀/고객 | booking.decline/cancel/reschedule | 정상 기록 | booking.js | by 로 구분 | 상태 | E | — | reschedule 은 dev 0건(검증 필요) | — | decline 84 · cancel 87 |
| 일반 수정·삭제로 예약을 건드림 | 사람 | — | 막힘(정상) | calendar.js PUT/DELETE 409 `booking_use_actions` | — | — | — | — | — | — | 규칙 calendar.md |
| 접수 양식 → 사건(프로젝트)+업무 | 사람이 [사건 만들기] | intake.case_create | 정상 기록(실패도 남음) | `intake_cases` (status/step/client_choice/project_id/client_id/task_count/error/actor_user_id) + audit | actor_user_id | 단계(step) | P + C + 행(q_record_row) — **업무 id 는 개수만**(task_count) | 접수→업무 생성 완료 근거 | **`running/claimed` 로 멈춘 3건**(프로젝트 없음) · `error/project_done` 4건(프로젝트만 생기고 업무 일부) — 재시도·정리 흔적 없음 | 멈춘 건 감지(오래된 running) · 만든 업무 id 목록 | 표 46행: done 39 · error 4 · running 3 |

### 2-3. 프로젝트

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 프로젝트 생성·복제 | 사람/AI | project.create/duplicate | 정상 기록 | projects.js / actions/project_actions — new {via: user / agent:chatgpt·claude·cue…, client_ids, member_count…} | **via 로 AI 구분 가능**(agent:chatgpt 33 등) | 새 값 | P + C | — | — | — | 364 · via 분포 |
| 프로젝트 정보 수정 | 사람 | project.update | 정상 기록 | projects.js:1066 auditDiff(바뀐 칸만, 설명은 «바뀜» 만) | 사람 | 있음 | P | — | — | — | 54 |
| **상태 전이(진행↔일시정지↔종료) — PUT** | owner | project_status_history + audit | 정상 기록 | projects.js:1004 (from/to/changed_by/note) + project.update | 사람 | 있음 + 사유 | P | 종료=완료 근거 | 이력 기록 실패를 경고로 삼킴(try/catch) | — | history 2행 |
| **프로젝트 종료 — DELETE /:id** | owner | 같은 상태 전이 | **기록 오류 + 불완전** | projects.js:1081 `project.update({status:'closed'})` 뒤에 감사를 쓰면서 `oldValue.status = project.status` 를 읽는다 → **이전 상태가 항상 'closed' 로 찍힘**. 그리고 이 문은 **project_status_history 를 쓰지 않는다** | 사람 | **이전 값 틀림** | P | 종료=완료 근거 | event_stream(상태 이력 원장)과 프로젝트 타임라인에서 «종료» 가 빠진다 | update 전에 이전 상태 보관 + PUT 과 같은 상태 이력 함수 하나로 | **audit project.delete 234건 전부 old.status='closed'** · 상태 이력에 closed 0행 |
| 영상 프로젝트 상태 | 시스템/사람 | video.* | 정상 기록(별도 축) | services/video/videoTransition.js:41 | — | — | P | — | project_status_history 와 다른 원장 | — | video.* 감사 다수 |
| 멤버 저장(일괄)·대화방 초대로 합류·인수인계·고객→멤버 전환 | 사람/시스템 | project.members.* | 정상 기록 | projects.js PUT /members writeAudit {added, removed, role_changed}, conversations.js:729, memberHandover, clientToMember | 사람 | **추가·삭제·역할 변경 diff** | P | 담당 변경 = 업무 재배정 근거 | — | — | replace 61 · add 16 · handover 2 |
| 프로젝트 단계(견적→계약→청구→세금계산서) 수동 | 사람 | project.stage_update | 정상 기록 | projects.js:2088 | 사람 | — | P (+linked_entity) | — | — | — | 11 |
| **프로젝트 단계 자동 진행** | 시스템(문서 발행·서명·청구·결제 뒤) | stage 전이 | **불완전 기록** | `projectStageEngine.progressProject` → project_stages.status·started_at·completed_at 만 덮어씀(:187). 감사·이력 없음, 무엇이 완료시켰는지는 linked_entity 칸 | 구분 불가(사람이 문서를 발행해서인지 cron 인지) | 없음(현재 상태만) | P + 문서/청구 | **계약·청구 완료 = 업무 완료 근거로 가장 유용** | 되돌림(문서 취소)·재평가 이력 없음 | 전이 시 1행 이력(from/to/원인 엔티티) | stages 954행 — completed 40 · skipped 36 |
| 프로젝트 고객 추가·삭제·초대 수락·재발송 | 사람/고객 | project.client_* / project_invite.* | 정상 기록 | projects.js:3543~3746 | 사람/고객 | — | P + C | — | — | — | client_added 125 |
| 프로젝트 메모·이슈·이력 항목 | 사람/AI | project_note.* · project_issue.* · project.history_entry.* | 정상 기록 | projects.js + services/projectIssueActions·projectHistoryEntries | 사람 / agent.add_project_note | 이슈 update 이전 값 | P | 이슈=리스크/대기 | — | — | note 134 · issue 30 · history_entry 196 |
| 프로젝트 연결(project_refs)·워크스트림 | 사람 | project_ref.link/unlink · project.workstream_* | 정상 기록 | services/projectRefs · 행동 계층 | 사람 | — | P + 대상 | — | — | — | link 44 |
| 고객 외부 열람 링크 메일 | 사람 | guest_link.email | 정상 기록(서비스) | services/guestLinkMail | 사람 | — | P + 대화방 | — | — | — | 코드만 확인 |
| 개인 순서·핀·타임라인 표시 설정 | 사람 | — | 기록 불필요 | audit-exempt 주석 | — | — | — | — | — | — | — |

### 2-4. 일정(캘린더)·구글 동기화

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 일정 생성(화면·Cue·외부 AI) | 사람/AI | event.created | 불완전 기록 | `actions/event_actions.js:272` new {title,start,end, via:'cue'/'user'} | **외부 AI(MCP)도 via:'user'** — event.created 에서는 사람과 구분 불가. 일정 행 `created_via='agent'` 와 별도 감사 `agent.create_event` 로만 구분 | 새 값 | 행에 P(project_id)·T(task_id)·참석자(user/client). **감사 new_value 에는 연결 키 없음** | 회의 일정 = 업무 일정 | via 의 agent 누락 · created_via 칸 dev 28/38 NULL | via 를 actor.channel 기준으로 | via 분포 user 2502 · cue 1 · NULL 54 |
| 일정 수정 | 사람 | event.updated | 불완전 기록 | calendar.js:766 — old 는 title/start/end/visibility/project_id **5칸만**, new 는 바뀐 칸 전부 | 사람 | 부분 — **task_id·참석자 변경 전 값 없음**, 참석자 추가/삭제는 감사에 아예 없음(destroy+bulkCreate) | E (+P·T) | 일정 변경·지연 감지 | 참석자 교체 이력 없음 · 알림용 리셋(reminder_sent_at=null)도 «수정» 으로 섞여 들어감 | old 를 updates 키 기준으로, 참석자 diff | event.updated 1074 · 키 분포에 reminder_sent_at 포함 149 |
| 일정 삭제 | 사람 | event.deleted | 정상 기록 | calendar.js:939 old=snapshot, 행은 물리 삭제 | 사람 | 스냅샷 | 스냅샷 안 | 취소된 회의 → 관련 업무 정리 | 행이 사라져 이후 연결 조회 불가(감사 스냅샷만) | — | 621 |
| 반복 일정 예외·분리 | 사람 | event.recurrence_* | 정상 기록 | calendar.js:456·515 | 사람 | — | E | — | — | — | 13 · 2 |
| **참석 응답(수락/거절/미정)** | 참석자 본인 | event.attendee_responded | 불완전 기록 | calendar.js:983 attendee.response/responded_at + audit {attendee_id, response} | 사람 | **이전 응답 없음** | E (참석자 id) | 거절 → 일정 재조정 업무 | 이 문 말고 응답이 바뀌는 곳: 예약(booking.js:596 accepted 자동)·생성 시 본인 자동 수락 — 감사 없음. dev 참석자 22행이 accepted 인데 responded_at 전부 NULL(자동 수락은 시각도 안 남김) | 이전 응답 + 자동 수락 표시 | 90일 2건(최근 2026-09-21) |
| 일정 자료 첨부·알림 | 사람 | event.materials_* | 정상 기록 | calendar_materials.js | 사람 | — | E + 파일 | — | — | — | added 84 · removed 285 |
| 일정 변경 알림 발송 | 사람(보내기 선택) | event.change_notified | 정상 기록 | calendar.js:805 수신자 수 | 사람 | — | E | — | — | — | 216 |
| 일정 리마인더 발송 | cron | reminder sent | 불완전 기록 | calendar_events.reminder_sent_at 칸 + 알림 테이블 | 시스템 | — | E | — | 감사 없음(알림 원장으로 대체) | 기록 불필요에 가까움 | — |
| **구글 → PlanQ 변경 반영(역동기화)** | cron(구글에서 사람이 수정) | event.reverse_sync | 불완전 기록(주체 혼동) | calendarReverseSync.js:446 — old/new + new.source='gcal_reverse_sync'. **user_id = 구글 연결을 맺은 사람(connected_by)** | **사람이 PlanQ 에서 고친 것처럼 user_id 가 찍힌다** — action 이름과 source 로만 구분 | 있음 | E | 외부 변경 감지 | 구글에서 **삭제**한 경우 링크만 지우고 감사 없음(:388) · 권한 없음·충돌 skip 은 콘솔 로그뿐 · dev 0건(링크 0행) | user_id NULL + acting_for(연결 주인) · 삭제 감지 1행 | dev links 0 — **검증 필요** |
| PlanQ → 구글 밀기 실패 | 시스템 | sync error | 불완전 기록 | token/conn `last_error`·`last_sync_error` 칸(마지막 1건) | 시스템 | — | 연결 | — | 실패 누적 이력 없음 | — | 코드만 |
| 개인 구글 일정 수정·삭제(PlanQ 화면에서) | 사람 | personal_calendar.event_* | 정상 기록 | personal_calendar.js:268·305 writeAudit | 사람 | — | 외부 id만(PlanQ 일정 아님) | — | — | — | 12 · 5 |
| 구글 고아 정리·워크스페이스 백필 | 사람(버튼) | event.gcal_orphan_cleanup 등 | 정상 기록 | calendarOrphanCleanup.js:129 · calendarWorkspaceBackfill.js:98 | 사람 | — | — | — | — | — | 10 |
| 일정 공유 링크 | 사람 | event.share_* | 정상 기록 | calendar.js:1183·1209 | 사람 | — | E | — | — | — | 10 · 1 |
| 일정 분류 관리 | 사람 | calendar_category.* | 정상 기록 | — | 사람 | — | — | — | — | 기록 불필요에 가까움 | 50/44/30 |

### 2-5. Q note(회의 음성) — SQLite

| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 전후값 | 연결 키 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 회의 시작·녹음 | 사람 | session.started | 불완전 기록 | sessions.created_at·status, Node `qnote_usage_events`(stream_id·segment_seq·seconds — 과금 원장) | user_id | — | sessions.project_id·client_id 칸 | 회의 진행 중 | 감사 없음. 과금 원장이 사실상 «녹음했다» 의 유일한 증거 | — | 90일 usage 130행·세션 102개 |
| **회의 끝** | 사람(PUT status='completed') | session.ended | **불완전 기록** | sessions.status + updated_at(끝난 시각 칸 없음) | 없음 | 없음 | — | **회의 완료 근거** | **status='recording' 인 채로 하루 넘게 방치된 세션 37개**(4월부터) — 상태로 «끝남» 을 판정할 수 없다. live.py:1229 «completed 는 명시적 PUT 으로만» | ended_at 칸 + 오래된 recording 정리 cron | sqlite 실측 |
| **요약 생성** | 사람(버튼) → LLM | session.summarized | 불완전 기록 | sessions.summary_full/summary_key_points/summarized_at (llm.py:91, sessions.py:1085) — 덮어쓰기, 감사 없음 | 없음 | 없음(마지막 1개만) | — | 요약 = 회의 결과 | — | — | 90일 37세션 중 summarized 9 |
| **액션 아이템(할 일)** | 요약 안 «할 일» 절 | action_items | **미기록(구조화 안 됨)** | full_summary 텍스트 안 «■ 할 일» 절(SUMMARY_SYSTEM)뿐 — 표·칸 없음 | — | — | — | 신규 업무 발견 | 기계가 읽으려면 글을 다시 해석해야 한다 | 요약 응답에 할 일 배열(담당·기한) 추가 or 아래 후보 추출을 자동 연결 |
| **회의 → 업무 후보·업무** | 사람이 [업무 추출] → 후보 → 등록 | candidate.created / task.created(qnote) | 불완전 기록 | `routes/qnote_bridge.js` → task_candidates(qnote_session_id, extracted_by_user_id) → 등록 시 tasks.qnote_session_id (task_actions.js:925) | 사람 | 후보 상태 | **T ↔ Q note 키 있음**(qnote_session_id). 후보는 business_id | 회의→업무 연결의 정식 길 | 자동 아님 — 사람이 눌러야만. 추출 감사 없음(후보 행이 기록). dev: qnote 후보 4건(최근 2026-09-19), **tasks.qnote_session_id 채워진 업무 0건**(등록 1건의 업무는 이미 삭제) — 실제로 키가 이어지는지 **검증 필요** | 요약 완료 시 후보 자동 추출(대기 후보로) | 후보 pending 3 · registered 1 |
| 회의 → 상담 기록(고객 연결) | 사람 | client.interaction(source qnote) + session.client_id | **기록 오류(1건 실측)** | saleInteraction(소유 확인) + 규칙상 «노트 자체도 고객에 연결(session.client_id)» | 사람 | — | C ↔ Q note | 상담 완료 근거 | dev: 세션 231 을 고객 28 상담으로 3번 저장했는데 **sessions.client_id 는 NULL**(2026-09-18 데이터 — 규칙 도입 당일, 이후 고쳐졌는지 검증 필요) · 같은 세션이 3행 중복 저장 | 연결 실패 감지·중복 방지 | client_interactions qnote 4행 / sessions.client_id 0 |
| **회의 ↔ 일정** | — | session.calendar_event_id | **미기록(키 없음)** | sessions 에 일정 칸 없음, calendar_events 에 세션 칸 없음 (`add_meeting_to_event` 는 구글 Meet 링크일 뿐) | — | — | 없음 | 일정의 «회의 했나» 판정 불가 | 예약 끝남 원장(시간 기준)과 Q note(내용)가 서로 모른다 | 세션에 calendar_event_id |
| 공개 범위·공유·삭제 | 사람 | session.visibility/share/delete | **미기록** | sessions.py:1664 **물리 삭제**(감사 없음) · visibility·share 칸만 | — | — | — | — | 삭제 뒤 Node 쪽 qnote_session_id(상담·후보·업무)가 고아가 된다 | 삭제 감사 1행(Node internal) | 코드 |
| 화자 자동 이름 | 시스템 | qnote.speaker.auto_named | 정상 기록 | Node audit(목소리 프로필 audit) | 시스템 | — | 세션 | — | — | — | 28 |
| AI 에이전트 메모 생성·노트 조회 | 외부 AI | agent.create_memo · agent.get_meeting_note | 정상 기록 | audit | agent 접두어 | — | 세션 | — | — | — | 9 · 16 |

### 2-6. Q records(표·설문)
| 기능 | 행동 | 필요 이벤트 | 현재 상태 | 기록 위치 | 주체 | 근거 |
|---|---|---|---|---|---|---|
| 표·행 생성·수정·삭제, 설문 응답·설정 | 사람 / 무인증 응답자 | record.* / row.* | 정상 기록 | q_record_audits(action·field·meta, user_id) + audit_logs `record.*` | 설문 응답은 user_id NULL(외부) | q_record_audits row.survey 389(user NULL 389) · record.update 113 |

---

## 3. 꼭 답할 질문 — 요약 답

1. **고객 정보 등록·수정(사례 D)**: 등록·수정 자체는 바뀐 칸 단위로 잘 남는다(client.updated old/new). 그러나 **«필요한 정보가 충족됐나» 를 판정하는 기준이 코드 어디에도 없다** — 판정 근거가 남을 수 없는 상태. 무엇이 «필요한 정보» 인지(청구용·계약용·초대용) 먼저 정해야 한다(설계 대상).
2. **상담 기록**: 한 문(`createInteraction`)으로 모이고 감사·출처(source_kind)·고객 키가 있다. 프로젝트 연결 칸은 있지만 쓰이지 않음(0/43).
3. **고객 단계 변경**: 한 문(setStage)으로 이력·감사 모두. 사람/자동 구분 됨. 이유(reason) 값이 코드·한글 혼재. 수주(won) 자동 전이는 없음.
4. **프로젝트 상태·단계·멤버**: 상태는 PUT 문만 이력이 남고, **DELETE 종료 문은 이력이 빠지고 감사의 이전 값이 틀린다(234/234)**. 멤버는 diff 까지 정상. 단계 자동 진행은 현재 값만 덮어써서 이력이 없다.
5. **일정 생성·변경·취소·참석 응답·구글 변경**: 생성·삭제는 남는다. 수정은 이전 값 5칸만·참석자 교체 미기록. 참석 응답은 이전 응답 없음·자동 수락은 미기록. **구글에서 온 변경은 연결 주인(사람) 이름으로 찍혀** action 이름 없이는 사람 수정과 구별되지 않고, 구글에서의 삭제는 기록 없음. 외부 AI 가 만든 일정은 event.created 에서 via='user'.
6. **예약 확정(사례 B)**: 한 문(booking.js)으로 상태·단계(consulting)·감사·알림·메일이 같이 남는다(by=team/guest/account). 확정 감사에 고객 id 가 없고, 제안 때 원래 시각이 남지 않는다. 끝난 예약은 cron 이 상담 원장 1행을 만든다(감사 없음).
7. **회의 끝·요약·액션아이템 → 업무**: 회의 끝은 상태값뿐이고 그 상태가 믿을 수 없다(recording 방치 37). 요약은 덮어쓰기 칸. 할 일은 요약 글 안에만 있고 구조화 안 됨. 업무 연결은 사람이 [추출]을 눌러야 후보(task_candidates.qnote_session_id)가 생기고, 등록 업무에 qnote_session_id 가 붙는다(dev 에 살아 있는 예 0 — 검증 필요). 회의와 일정 사이엔 키가 없다.
8. **연결 키 정리**: 상담→C(+E·Q note, P 칸 미사용) · 단계→C(+E source_ref) · 예약→E, C 는 참석자 행 · 일정→P·T(task_id)·참석자 · 프로젝트→P(+고객 project_clients) · 접수→P·C·행(업무는 개수만) · Q note→P·C 칸(거의 비어 있음), T 는 후보/업무 쪽에서만, E 없음.

---

## 4. dev DB 실측 요약 (2026-12-07 기준)

쿼리(그대로):
```sql
-- 감사 원장: 이 영역 액션별 최근 90일
SELECT target_type, action, COUNT(*) n, MAX(created_at) last FROM audit_logs
 WHERE created_at > NOW()-INTERVAL 90 DAY
   AND (target_type REGEXP 'client|project|calendar|event|booking|inquir|intake|record|qnote|sale|contact|stage|interaction|subscription|meeting|note'
        OR action REGEXP 'client|project|calendar|event|booking|inquir|intake|record|qnote|sale|contact|stage|interaction|meeting')
 GROUP BY target_type, action ORDER BY target_type, n DESC;
-- 테이블별
SELECT COUNT(*), SUM(created_at > NOW()-INTERVAL 90 DAY), MAX(created_at) FROM <table>;
-- 프로젝트 종료 감사의 이전 상태
SELECT JSON_UNQUOTE(JSON_EXTRACT(old_value,'$.status')), COUNT(*) FROM audit_logs WHERE action='project.delete' GROUP BY 1;
-- 단계 이력
SELECT origin, reason, to_stage, COUNT(*), SUM(changed_by IS NULL), SUM(source_ref IS NOT NULL) FROM client_stage_history GROUP BY 1,2,3;
SELECT JSON_UNQUOTE(JSON_EXTRACT(new_value,'$.origin')), JSON_UNQUOTE(JSON_EXTRACT(new_value,'$.reason')), COUNT(*) FROM audit_logs WHERE action='client.stage_change' GROUP BY 1,2;
-- 일정 생성 주체
SELECT JSON_UNQUOTE(JSON_EXTRACT(new_value,'$.via')), COUNT(*) FROM audit_logs WHERE action='event.created' GROUP BY 1;
-- 대리 주체 칸
SELECT COUNT(*), SUM(acting_for_user_id IS NOT NULL) FROM audit_logs WHERE created_at > NOW()-INTERVAL 90 DAY;
-- 상담 원장
SELECT kind, origin, source_kind, COUNT(*), SUM(project_id IS NOT NULL), SUM(calendar_event_id IS NOT NULL), SUM(qnote_session_id IS NOT NULL) FROM client_interactions GROUP BY 1,2,3;
-- 접수 사건
SELECT status, step, client_choice, COUNT(*), SUM(project_id IS NOT NULL), SUM(task_count), SUM(error IS NOT NULL) FROM intake_cases GROUP BY 1,2,3;
-- Q note 업무 후보·업무
SELECT status, COUNT(*), SUM(registered_task_id IS NOT NULL), MAX(extracted_at) FROM task_candidates WHERE qnote_session_id IS NOT NULL GROUP BY status;
SELECT COUNT(*) FROM tasks WHERE qnote_session_id IS NOT NULL;
```
SQLite(`/opt/planq/q-note/data/qnote.db`, 읽기 전용):
```sql
SELECT status, COUNT(*), SUM(summarized_at IS NOT NULL), SUM(project_id IS NOT NULL), SUM(client_id IS NOT NULL) FROM sessions WHERE created_at > datetime('now','-90 days') GROUP BY status;
SELECT COUNT(*) FROM sessions WHERE status='recording' AND updated_at < datetime('now','-1 day');
```

| 원장 | 90일 행수 | 최신 | 메모 |
|---|---|---|---|
| audit `event.created/updated/deleted` | 2365 / 1074 / 621 | 12-07 00:19 | via user 2502 · cue 1 · NULL 54 |
| audit `booking.request/confirm/propose/cancel/decline` | 566/402/158/87/84 | 12-06 23:22 | by guest 454 · account 302 · team 246 · NULL 295 |
| audit `event.attendee_responded` | 2 | 09-21 | |
| audit `event.reverse_sync` | 0 | — | gcal 링크 0행 |
| audit `client.stage_change` | 572 | 12-06 | auto(user NULL) 502 · manual 70 |
| client_stage_history | 43 | 12-05 | auto 7 · manual 36 · 고아 3 |
| audit `client.created_managed`·`contact_created`·`updated` | 553 · 544 · 82 | 12-07 | |
| client_interactions | 43 | 12-05 | qnote 4 · project_id 0 · calendar 0 |
| audit `client.interaction.create/delete` | 129 / 13 | 12-06 | update 0 |
| audit `project.create/delete/update` | 364 / 234 / 54 | 12-07 | project.delete old.status=closed **234/234** |
| project_status_history | 2 | 11-02 | closed 로 가는 행 0 |
| audit `project.members.replace/add` | 61 / 16 | 11-27 | |
| project_stages | 954(90일 886) | 12-07 | completed 40 · skipped 36 · 감사 없음 |
| intake_cases | 46 | 11-26 | running 3 · error 4 |
| workspace_inquiries / audit inquiry.receive | 39 / 53 | 12-06 | |
| q_record_audits | 718(전체) | 12-06 | row.survey 389(user NULL) |
| qnote_usage_events | 130 행 · 102 세션 | 12-06 | |
| Q note sessions(90일) | 37 | 12-05 | completed 10 · active 21 · prepared 6 · summarized 9 · client_id 0 · project_id 1 |
| Q note recording 방치(>1일) | 37 | 04-13 | |
| task_candidates(qnote) | 4 | 09-19 | pending 3 · registered 1 |
| tasks.qnote_session_id | 0 | — | |
| audit acting_for_user_id 채움 | 6 / 110,757 | — | 대리 주체 칸 사실상 미사용 |

---

## 5. 판단

### 문제점 상위 5
1. **프로젝트 종료(DELETE 문) 기록 오류** — 이전 상태가 항상 'closed' 로 찍히고(234/234), 상태 이력 표에도 안 남는다. 프로젝트 «완료» 를 자동화 근거로 쓰려면 가장 먼저 고칠 곳. (projects.js:1081·1088)
2. **고객 정보 «충족» 판정 부재(사례 D)** — 기준이 없어 근거도 없다. 청구·계약 전 «정보 부족 → 요청 업무» 자동화의 출발점.
3. **Q note 의 «회의 끝·결과» 가 구조화돼 있지 않다** — 끝난 시각 없음 · recording 방치 37 · 할 일은 요약 글 속 · 업무 추출은 수동 · 일정과 키 없음 · 물리 삭제 무기록.
4. **주체 혼동 3곳** — 구글 역동기화가 연결 주인 이름으로 찍힘 · 외부 AI 가 만든 일정이 event.created via='user' · acting_for_user_id 사실상 미사용(6/110,757). 자동화 엔진이 «사람이 했나» 를 가를 때 틀린다.
5. **자동 전이의 이력 없음** — 프로젝트 단계 자동 진행(현재 값만), 참석 자동 수락(시각도 없음), 예약 끝남 → 상담 행(감사 없음), 문의 고객 자동 생성(생성 감사 없음).

### 자동화에 바로 쓸 수 있는 데이터
- client_stage_history(from/to/origin/changed_by/reason/source_ref) — 영업 진행·정체.
- booking.* 감사(by·from·start_at) + client_interactions(origin auto, calendar_event_id) — 상담 예약→확정→진행 완료.
- project.members.replace diff, project.create via(agent 구분), project_status_history(PUT 문만).
- intake_cases(step·error·project_id·client_id) — 접수→사건 처리 상태(멈춘 건 감지 가능).
- task_candidates.qnote_session_id — 회의→업무 후보.
- event.created/updated/deleted + calendar_events.project_id/task_id.

### 추가 수집 필요
- 고객 «필요 정보» 기준과 충족 여부(파생) · 프로젝트 단계 전이 이력(원인 엔티티 포함) · 종료 문의 상태 이력 · Q note ended_at·session↔calendar_event 키·요약의 할 일 배열 · 참석자 변경 diff·이전 응답 · 구글 변경의 시스템 주체 표기·구글 삭제 감지 · 확정 예약 감사의 client_id · 제안 전 시각.

### 개선 우선순위 · 난이도·위험
| 우선 | 항목 | 난이도 | 위험 |
|---|---|---|---|
| 높 | 프로젝트 종료 문 이전 값 + 상태 이력 한 함수로 | 낮 | 낮(기록만) — 단 «생명선 코드» 근처, 상태 전이 의미는 불변 |
| 높 | 고객 필요 정보 기준 정의(사례 D) | 중 | 정책 결정 필요 — **Fable design + Irene** |
| 높 | Q note 끝남 시각·방치 recording 정리·일정 키 | 중 | q-note SQLite 스키마 변경(되돌리기 쉬움), 정리 cron 은 상태를 바꿈 — 신중 |
| 중 | 주체 표기 통일(reverse_sync user NULL+source, event.created via=agent, acting_for 채우기) | 낮~중 | 활동 타임라인(event_stream) 표시가 바뀜 |
| 중 | 프로젝트 단계 자동 전이 이력 | 중 | 새 이력 테이블 or 감사 — 쓰기 증가 |
| 중 | 일정 수정 old 전 칸·참석자 diff·이전 응답 | 낮 | 낮 |
| 낮 | 예약 확정 감사 client_id·제안 전 시각, 문의 고객 생성 감사, AI 요약 갱신 감사, 랜딩 문의 상태 감사 | 낮 | 낮 |
| 정책 | 수주(won) 자동 전이 여부 | — | «단계는 자동으로 바꾸지 않는다» 규칙과 충돌 — Irene 결정 |

### 개인정보·권한 메모
- 담당자 삭제 감사(old_value)에 이메일 원문 · 예약 감사에 고객 id — 보관기간(retain_until) 규칙 적용 여부는 확인 못 함.
- 역동기화는 구글 쪽 내용을 링크 없는 항목에 대해 저장하지 않는다(정상, :384).
- Q note 는 L1 사적 공간 — 회의 이벤트를 Node 원장에 올릴 때 본문·제목은 빼고 id·시각만 올려야 한다(qnoteByEntity 는 L1 을 안 준다는 규칙 유의).

---

## 6. 검증 못 한 항목과 이유
- **구글 역동기화 실제 동작** — dev `calendar_event_gcal_links` 0행, `event.reverse_sync` 0건. 코드 경로로만 판정.
- **예약 끝남 → 상담 원장 cron** — dev 에 calendar 출처 상담 0행(확정 예약이 시험 뒤 지워짐). 코드로만.
- **Q note 후보 → 업무의 qnote_session_id 이어짐** — 등록된 1건의 업무가 삭제돼 실측 불가. 코드(task_actions.js:925, task_extractor.js:825)상 전달은 됨.
- **Q note 상담 저장 시 session.client_id 연결** — dev 1건이 비어 있음(2026-09-18 데이터). 현재 코드에서도 비는지는 API 쓰기 없이 확인 불가.
- **booking.reschedule · client.interaction.update · sale.inbox_promote** — dev 90일 0건, 코드만.
- **실패 기록** — 감사는 성공 뒤에만 쓴다. 예약·일정·상담 실패는 대부분 응답 오류·콘솔 로그뿐이고 남는 곳은 intake_cases.error, 구글 연결 last_error(마지막 1건) 정도. 서버 로그(pm2)는 읽지 않았다.
- dev 건수의 대부분은 자동 시험이 만든 것 — 운영 빈도는 알 수 없음(운영 접속 금지).
