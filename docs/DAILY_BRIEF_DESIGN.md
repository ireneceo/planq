# 매일 아침 요약 알림 (`daily_brief`) — 설계 (2026-12-14 · Fable 설계 판정 DESIGN-READY)

Irene 원문: «정기업무 알림도 매일아침 받을지 말지 설정 있어? … 확인필요에 매일아침 알림받기 체크하거나. 업무 몇 개 요청 몇 개. 이런거? 워크스페이스마다 각각.»
정찰 계획: `.claude/plans/qmxmjabya.md` · 구현 [Opus] · 설계 [Fable]

## 결론
정기업무 아침 알림을 새 종류 `daily_brief`(매일 아침 요약)로 합친다. (사람 × 워크스페이스)당 하루 최대 1건, 0건이면 안 보냄,
종(inbox)+푸시만, 기본 켜짐, 확인필요 «오늘 리뷰» 머리 체크와 설정 매트릭스 줄이 같은 값.

## 결정
1. **기본 켜짐**(행 없음 = 켜짐, 다른 종류와 같은 계약). 0건 건너뜀·비근무일 규칙·하루 1건으로 의미 없는 알림을 막는다.
   → 배포 다음 날 아침부터 정기업무가 없던 멤버도 할 일이 있으면 요약 1건을 받는다.
2. **합친다.** 매일 자동 생성(`runDailyRecurringTaskGen`)의 회차 알림은 요약의 «새 정기업무 N건» 으로 들어간다. 요약을 끄면 정기업무 아침 알림도 꺼진다('task' 로 되살리지 않음).
   - 예외 ① 시리즈를 만들 때 즉시 생성되는 회차(generateOneSeries 자체 버킷)는 지금처럼 'task'.
   - 예외 ② 담당자가 그 워크스페이스 활성 멤버가 아니면 매일 생성 때도 옛 'task' 알림(조용한 상실 0).
   - 옮겨 심기: 'task' 를 inbox/push 에서 꺼 둔 사람은 같은 채널 daily_brief 도 꺼 둔다.
3. **채널 = inbox + push 만.** `notificationPrefs.KIND_CHANNELS` 한 곳. 매트릭스 지원 밖 칸 «—», PUT 400 `channel_not_supported`, 모두 켜기에서 건너뜀, isAllowed false(이중 잠금).
4. **시각.** 근무시간 맞춤 알림을 켠 사람 = 그 시간표의 오늘 시작 시각(그 설정의 시간대), 근무 중일 때만, 비근무일·휴일·휴가 건너뜀.
   그 밖 = 워크스페이스 시간대 09:00. 창 = 시작~+3시간, 놓치면 그날 안 보냄. 사람별 시각 선택 없음.
   근무시간 설정 없는 사람의 비근무일(토·일·휴일): 오늘 업무 + 새 정기업무 > 0 일 때만. 승인된 종일 휴가는 모두 건너뜀.
5. **내용(숫자만 — 제목·자유 텍스트 금지).** 제목 «오늘 업무 N개 · 확인 필요 M개»(0 토막 뺌, 둘 다 0이면 «새 정기업무 R건»).
   본문 «오늘 일정 K개 · 새 정기업무 R건»(0 뺌, 비면 «확인 필요에서 오늘 할 일을 확인하세요»). 링크 `/todo`, tag `daily-brief-<ws>`.
   N = 오늘 리뷰 today_tasks 와 같은 식 · M = computeTodo().total(배지) · K = todayEventsOf 길이 · R = 지난 24시간 매일 생성이 만든 내 담당 회차.
   보내는 조건(근무일): N + M + R > 0.
6. **스위치 = notification_prefs**(daily_brief × inbox/push). 오늘 리뷰 체크: 켜짐 = push 또는 inbox 켜짐, 누르면 둘 다 같은 값.
7. **멱등 = 표 `daily_brief_sends`** (user_id, business_id, brief_date, status, counts, created_at · UNIQUE(user,business,date)). 먼저 INSERT 선점, 성공 때만 notify.
   0건도 skipped_zero 로 남김(늦게 보내지 않음). 최근 12시간 안 같은 (사람, ws) 행(skipped_rollout 제외)이 있으면 건너뜀. 30일 지난 행 정리.
   UNIQUE·인덱스는 모델에도 선언(배포 sync 가 먼저 만들어도 생김) + 마이그레이션이 빠진 것을 채움.
   대상: 활성 BusinessMember × 살아 있는 Business. 고객·게스트·AI 제외.
8. **순서.** 크론 `5,35 * * * *`. 매일 생성이 끝난 서버 날짜 `lastDailyRunDate`. 서버 자정 뒤 30분 안인데 오늘 생성이 아직이면 그 틱 쉼(30분 넘으면 진행).

## 하면 안 되는 것
메일·카카오·대화 발송 · 푸시 실패 메일 재알림 · 업무 제목 등 자유 텍스트 · 숫자 식 두 벌 · 끈 사람에게 'task' 로 되살리기 ·
notify() 근무시간 게이트에 맡겨 잡아 두기 · 사람별 시각 UI · 새 설정 표 · 기본 꺼짐 예외 · 개발 검증 중 실사용자 발송.

## 마이그레이션 `scripts/migrate-daily-brief.js` (멱등 · --dry · 배포 슬롯은 sync-database 앞)
① 두 표 ENUM 끝 'daily_brief' ② CREATE TABLE daily_brief_sends(이미 있으면 빠진 UNIQUE·인덱스 채움) ③ 옮겨 심기
④ 표가 비어 있을 때만 skipped_rollout — 날짜 = «옛 정기업무 알림이 이미 간 요약 날짜»: 가장 최근 서버 자정(UTC 00:00)이 워크스페이스 벽시계로 12:00 전이면 그 날짜, 아니면 다음 날짜.
   배포 시각으로 정하지 않는다(KST 00~09시 배포면 다음 생성은 새 코드라 옛 알림이 없다). 크론의 최근 가드는 rollout 행을 보지 않는다(저녁 배포가 다음 날을 막지 않게).

## Fable 완료 검증 1차 FAIL (2026-12-14) → 고침
① 운영 배포 순서상 sync-database 가 모델로 표를 먼저 만들어 UNIQUE 가 없었다 → 모델 indexes + 슬롯 sync 앞 + 마이그레이션이 채움.
② rollout 행 created_at(배포 시각)이 20시간 가드에 걸려 저녁 배포 다음 날 아침 요약·정기업무 알림이 통째로 사라졌다 → 가드에서 rollout 제외 · 날짜는 서버 자정 기준.
롤백: 코드 revert 만.
