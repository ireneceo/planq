---
paths:
  - "dev-backend/routes/**"
  - "dev-backend/services/**"
  - "dev-backend/middleware/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 운영 안정성 — 서버 쪽(비용 한도·외부 발송·알림 트리거·푸시)

> - **보안 .env 권한 600 → 640** — planq 그룹 (irene + lua) read 허용. lua PM2 환경변수 정상 로드. q-note/.env 도 강화
## 운영 안정성 규칙 (사이클 N+3 박제)

외부 점검에서 도출된 7가지 — 신규 코드 작성 시 처음부터 적용. 같은 계열 회귀 차단.

1. **Rate-limit (외부 quota·비용 라우트)** — push/email/sms/llm 처럼 외부 quota 또는 비용을 발생시키는 라우트는 **per-user rate-limit 필수**. `keyGenerator: req => 'name-' + req.user.id` 로 IP NAT 우회. 예: `/api/push/test` 분당 5회. 정책 누락 시 사용자 1명이 quota 폭주 가능. **공유 헬퍼 `middleware/costGuard.js`** 사용 강제: `perUserLimiter`/`perUserDaily`(분+일 이중 윈도우)/`capText`(입력 크기 캡). LLM 라우트는 rate-limit + `plan.can('use_cue')` 게이트 + 입력 캡 3종 세트. **함정: `plan.fileSizeLimit`은 존재하지 않는 유령함수** — 파일 업로드는 `plan.can('upload_file', {size, external})` + `BusinessStorageUsage` 집계(files.js 패턴). 신규 첨부/업로드 경로는 쿼터 집계 누락 금지(2026-07-02 비용폭탄 총점검 박제).

4. **외부 endpoint 화이트리스트 (DB 저장 전)** — webhook · push · OAuth callback 등 외부 URL 을 DB 에 저장하는 경우 `new URL(...).protocol === 'https:'` + 알려진 도메인 화이트리스트 검증 필수. 임의 URL 무검증 저장 금지. `routes/push.js:isAllowedEndpoint()` 패턴 재사용.

5. **Sub-resource 재등록 명시 cleanup** — endpoint·token·serial 같은 unique 자원이 다른 user 로 재등록될 때, 옛 row 를 `expired_at = NOW()` 명시 마크 후 신규 row insert. 그냥 update reassign 하면 감사 기록 사라짐. `routes/push.js` POST `/subscribe` 패턴 참조.

6. **외부 발송 = LogTable 처음부터** — push/email/sms 같은 외부 발송은 처음 release 부터 Log 테이블 (user_id, target, status, status_code, error_message, sent_at). 운영 시작 후 추가는 히스토리 없음. PushLog/EmailLog 모델 참조.

8. **외부 발송 입력 검증 + 실패율 모니터링 (사이클 N+12 박제)** — push/email/sms 라우트는 형식 검증 표준:
   - web push: `p256dh.length >= 80` (base64url 65 bytes), `auth.length >= 8`
   - email: RFC 5322 form, sms: E.164
   존재 검사만으로 부족 — 깨진 데이터가 DB 저장되면 발송 시점 silent fail. 헬스체크에 24h 실패율 임계치 항목 추가. 박제: `feedback_external_dispatch_validation.md`.
   ★ **실패 뒤처리 = `services/pushHealth` 한 곳** (2026-12-04, Irene «Push 발송 실패 누적 — user 62 … 이런 거 왜 알림 와?» · Fable 설계 DESIGN-FIX) —
   옛 «한 사용자 5분 3회 → 관리자 메일»(`maybeAlertOnFailure`)은 **지웠다**: 채팅 몇 통이면 기기 하나 고장으로 울렸고 관리자가 할 일이 없었다(10-08 부터는 종·푸시로도 «피드백» 처럼 갔다).
   - 실패 분류 `pushTransient.classifyPushFailure` 한 함수 — transient(5xx·네트워크) / ours(401·413·429·APNs provider 403·우리 키) / device(웹 400·403·깨진 키·APNs 400 등).
   - **자가 치유**: 구독의 최신 3행이 모두 device 실패 + 처음~끝 1시간 이상 + 같은 host 다른 구독의 성공(첫 실패 이후) → `markExpired`(앱을 열면 자동 재구독). ours 는 절대 만료 안 함.
   - **관리자 메일은 전체 장애일 때만**: 30분 영구 실패가 기기 주소 3개+·사용자 3명+, 또는 ours 3건+ · 6시간 1번 · `notifyPlatformAdmins({emailOnly:true})` 제목 «[운영]» (종·푸시 금지).
   - 만료 표기 `expired:<id>:<원본>` 은 `pushHealth.expiredEndpointOf` 하나(routes/push.js 같이 씀). 회귀 `node dev-backend/scripts/check-push-health.js`(22개 · 성공 증거 가드 양성 대조 포함).

13. **메시지/status 전이 라우트는 notify 호출 강제 (사이클 N+13 박제)** — 새 메시지 발송 라우트, status 전이 라우트, reviewer/assignee 변경 라우트는 **반드시 `routes/notifications.js` 의 `notify` / `notifyMany` 호출 코드 포함**. 누락 시 OS push 영영 0. 사이클 N+13 회귀 실사례: `routes/projects.js POST /conversations/:id/messages` (frontend qtalk.ts sendMessage 호출) + `routes/task_workflow.js` 7 라우트 (ack, submit-review, cancel-review, approve, revision, complete, reviewers POST) 모두 notify 누락 상태였음. 운영 데이터로 PushLog 검증 시 `'테스트 알림' 또는 admin 직접 발송' 만 sent` 패턴이면 trigger 누락 강한 의심. 검증 패턴 — node test 스크립트: login → POST → sleep 3000 → `SELECT FROM push_logs WHERE user_id IN (...) AND created_at >= since` row ≥ 1 확인. 박제: `feedback_notify_trigger_required.md`.

14. **PushSubscription 같은 host 좀비 자동 만료 (사이클 N+13 박제)** — `POST /api/push/subscribe` 시점에 **같은 user 의 같은 push service host (web.push.apple.com / fcm.googleapis.com / ...) 의 다른 active sub 들 자동 `expired_at` 마크**. 한 user × 한 host = active 1개만. 다른 host 는 별개 (Mac Chrome + iPhone Safari 동시 OK). iOS Safari 가 endpoint 갱신 시 옛 sub 가 `expired_at IS NULL` 그대로 → `sendPushToUser` 가 모든 active sub 로 fan-out → Apple push service 가 옛 endpoint silent drop → 사용자 "한 번은 오고 한 번은 안 오는" 변동성 회귀 차단. unique 제약 해소 위해 옛 row 의 `endpoint` 를 `'expired:<id>:<원본>'` 으로 prefix 변경. 박제: `feedback_push_same_host_zombie.md`.

15. **web-push 발송 옵션 — urgency 'high' + TTL 1일 (사이클 N+13 박제)** — `webpush.sendNotification(sub, json, { TTL: 86400, urgency: 'high' })`. urgency 'high' 는 push service 가 즉시 전달 시도 (default 'normal' 보다 빠름, 모바일 도착률 ↑). TTL 86400 = 1일 (default 28일은 너무 길어 stale 알림 도착). topic 옵션은 의도적으로 비활성 — 짧은 시간 다건 메시지가 collapse 되지 않게.

16. **자동 접수 확인 회신(메일) 상한·자동 꺼짐·비상 정지 (2026-12-11)** — 메일함마다 1시간 20통·하루 100통을 넘으면 그 메일함을 **자동으로 끄고**(`auto_ack_off_reason` cap_hour/cap_day) 관리자에게 종·푸시(메일 제외) + 감사. 발송 3회 연속 실패도 끈다(send_fail). 서버 전체 비상 정지는 env `MAIL_AUTO_ACK_DISABLED=1`(재시작). 원장 = `mail_auto_acks`(외부 발송 로그 테이블 규칙 6). 설계 `docs/MAIL_AUTOACK_DESIGN.md`.

17. **매일 아침 요약 알림 = `daily_brief` 한 종류 (2026-12-14 · Irene «매일아침 알림 받을지 말지 … 워크스페이스마다 각각» · Fable 설계 `docs/DAILY_BRIEF_DESIGN.md`)** — (사람 × 워크스페이스)당 하루 최대 1건 · 종·푸시만(`notificationPrefs.KIND_CHANNELS` — 메일 칸 없음) · 기본 켜짐 · 0건이면 안 보냄 · 숫자만(제목·자유 텍스트 금지) — 단 워크스페이스 2곳 이상인 사람은 본문 앞 `[워크스페이스 이름]`(2026-12-15).
   시각 = 워크스페이스 시간대 09:00(근무시간 맞춤 알림을 켠 사람은 그 시간표 시작) ~ +3시간, 놓치면 그날 없음 · 크론이 직접 판정(notify 근무시간 게이트에 맡기지 않는다).
   숫자는 `services/todayBrief.briefCounts` 한 벌(오늘 리뷰 today_tasks · 확인 필요 computeTodo.total) — 크론에 식을 따로 두지 않는다.
   **매일 정기업무 생성 알림은 여기로 합쳤다** — 담당자가 활성 멤버면 `recurringTaskGenerator` 가 보내지 않는다(요약을 끈 사람에게 'task' 로 되살리지 않는다). 시리즈 만들 때 즉시 회차·멤버 아닌 담당자만 옛 'task' 알림.
   멱등 `daily_brief_sends` UNIQUE 선점 후 발송(at-most-once). 스위치 = 확인 필요 «오늘 리뷰» 머리 «매일 아침 알림 받기» = 설정 매트릭스 «매일 아침 요약» 줄(같은 값).

18. **Cue 가 맡긴 업무를 진행하지 못하면 알린다 — 실행기 한 곳 (2026-12-20 · D67 · Fable 설계 `docs/CUE_TASK_STALL_NOTICE_DESIGN.md`)** — `services/cue_task_executor.js` 의 진행 못 함 종료 지점은 전부 `services/cueTaskNotice.reportStall` 을 부른다(새 종료 지점을 만들면 같이). 사유 코드 → 묶음 표 `GROUPS` 한 곳(목록 밖 = temporary) · 내부 받는 사람만 · 종·푸시(메일·재알림 없음) · 감사 `cue.stall_notified` 로 24시간 중복 막기 · [다시 실행]은 silent. 패널 `buildCueMeta.last_event` 는 `reason_code`(화이트리스트)·`group` 만 — 감사 원문을 응답에 싣지 않는다. 회귀 `node dev-backend/scripts/check-cue-stall-notice.js`(27 · 알림 호출 끈 대조군 FAIL 5).

19. **근태 알림 `attendance` — 묻기만 한다 (2026-12-22 · D79 · `docs/ATTENDANCE_ARRIVAL_DESIGN.md`)** — 도착·퇴근 각각 (사람 × 워크스페이스)당 하루 1번, 종·푸시만. 신호는 위젯 요약과 폰이 뒤에서 하는 확인(`POST /api/widget/presence` · 설계 §9) 둘 — **숨은 탭의 /today 로 푸시하지 않는다**(켜 둔 사무실 PC). 자동 출근은 `visible=1&active=1`(방금 손댄 화면)만 · 자동 퇴근은 만들지 않는다. 원 IP 저장 0. 회귀 `node dev-backend/scripts/check-attendance-arrival.js`.

20. **조용한 숫자 푸시 `badge_sync` (2027-01-02 · `docs/BADGE_SYNC_PUSH_DESIGN.md`)** — 아이폰·아이패드에 소리·글 없이 아이콘 숫자만(`services/badgeSync`). 근무시간·알림 설정·방 끄기를 거치지 않는다(올리지 않고 내리기만 하므로). PushLog `category='badge_sync'`·제목 NULL — 푸시 도착률을 셀 때 보통 푸시와 섞지 않는다. 실패는 재시도 없이 `pushHealth` 로. 규칙 `badges.md` «폰 아이콘 숫자».

## 알림·메일 문구는 받는 사람 언어로 (2026-12-29 박제 · 가드 `notifylang` 하드)

- `notify`·`notifyMany` 의 title·body·ctaLabel 에 한국어 문자열을 바로 넣지 않는다 — `services/notifyCopy` 의 `tr('한국어', 'English')`·공용 버튼 `CTA.*` 를 준다(받는 사람마다 풀린다).
  표에 있는 행위는 `titleSpec`. 사람이 쓴 글(업무명·댓글·사유·이름)은 번역하지 않는다.
- 언어 정하는 곳: 계정 있음 = `users.language`(개인 프로필) · 계정 없는 주소 = `emailService.resolveRecipientLang`(계정 → 워크스페이스 기본 언어 → ko). **보내는 사람 화면 언어를 쓰지 않는다**(고객 링크 메일이 그랬다).
- 플랫폼 관리자(우리 운영자)에게만 가는 알림은 한국어 그대로 — 호출 위에 `// notifylang-exempt: 까닭`.
- 가드가 못 보는 것: 다른 파일 함수가 만들어 돌려준 문자열. 그런 문구는 영어 계정으로 실제 알림 행을 만들어 확인한다.

## 우리 문제로 AI 가 멈추면 관리자에게 바로 긴급 (2026-12-23 박제 · D83 · Fable 설계)

> Irene *"api 토큰 다써서 안되는게 우리 문제면 관리자에게 빨리 알려야지. 긴급으로"* — 운영 잔액 0 으로 41분 멈춘 동안 알림 0건이었다.

- **판정·사건·알림은 `services/aiOutage.js` 한 곳** — 잔액 0(`credit`)은 1번, 키 오류(`auth` 401)는 성공 없이 2번 연속이면 열린다. 일시 429·5xx·시간 초과는 사건이 아니다. 코드 목록은 `q-note/services/ai_outage.py` 와 **같이** 고친다.
- 사건은 `ai_outage_incidents`(제공사+종류+키 지문당 열린 것 하나). 발송은 즉시→30분→2시간→24시간×3, 최대 6통. 성공 호출이 오면 닫고 복구 1통. 10분 안 재발은 같은 사건. 개발서버는 1통만.
- 새로 AI 를 직접 부르는 코드를 만들면(게이트웨이 `services/llm.js` 밖) 실패·성공을 `reportFail`/`reportOk` 로 알린다. 안 그러면 그 길은 조용히 죽는다.
- 키 원문은 어디에도 남기지 않는다(지문 8자리만). 우리 문제로 막힌 고객 화면에 추가 구매·한도 문구를 쓰지 않는다.

## AI 비용은 누구 몫인지 적는다 · 시험은 이름을 남긴다 (2026-12-25 박제 · `docs/AI_COST_UNIFIED_DESIGN.md`)

- **AI 를 부르는 곳은 늘 `ctx` 를 준다**(`{ businessId, userId }` · 우리 일이면 `{ platform: true }` · 요청 문맥을 따르면 `{}`). 가드 `aiowner` 가 0건으로 막는다. `businessId` 는 DB 행이나 권한 확인을 거친 값만 — 요청 본문 값을 그대로 넣지 않는다.
- **진짜 AI 를 부르는 시험은 이름을 남긴다** — `scripts/e2e/lib/gate-header.js` 를 쓰면(run.js·lib/browser.js) 저절로 붙고, 손으로 돌리는 스크립트는 파일 이름이 붙는다. 그 밖(curl·Python 클라이언트)은 머리글 `X-PlanQ-Ai-Test: 이름`([a-z0-9_-] 30자). 장부에 `용도@이름` 으로 남고 **운영은 버린다**(`aiBudget.record` 한 곳).
- **다른 서버 비용을 `ai_usage_daily` 에 넣지 않는다** — 그 표를 더해 하루 한도를 판정하므로 고객 AI 가 멈춘다. 받은 것은 `ai_usage_external_daily` 에만, 날짜를 통째로 바꿔(더하지 않고) 저장한다. 회사·사람·질문 내용은 보내지 않는다.

## 새 알림을 만들 때 — 종류·칸·상한 (2026-12-31 · `docs/NOTICE_FATIGUE_DESIGN.md` §5)
- 종류의 «있는 칸·못 끄는 칸·처음부터 꺼진 칸» 은 `services/notificationPrefs.js` 한 곳에서 정한다. 화면(자물쇠·«—»)은 서버가 준 값을 그리기만 한다.
- PlanQ 가 **묻지 않은 사람에게 먼저** 보내는 알림은 `planq_guide·planq_news` 종류이거나 `planqInitiated: true` 를 준다 — 푸시 상한(하루 1·주 2·밤 보류)·바로 메일 없음이 저절로 걸린다. 5분 안 읽음 메일은 사람이 직접 쓴 안내방 글(`planq_support`)만 간다(D76). 광고·혜택(`planq_promo`)은 동의 칸이 생기기 전까지 보내지 않는다.
- `payment·subscription·trial` 은 **PlanQ 이용 요금** 전용(메일을 못 끈다). 고객 입금 같은 Q Bill 소식은 `invoice`.

