# 업무 마감 알림 — 설계 (2026-12-15)

> Irene: «업무마다 알림설정도 되나? 중요한 건 일정처럼 알림설정 넣으면 어때?»
> Fable 설계 판정 **DESIGN-READY** (2026-12-15, 방 082af4b3). 아래 1~13 이 판정 원문 요약이다. 조건을 바꿀 때는 Fable `design` 다시.

## 원칙
«일정처럼» = **업무 한 건에 설정 하나(공유)** · 기본 꺼짐 · 기준 = **마감일 오전 9시(워크스페이스 시간대)**. 종일 일정과 같은 값·같은 말.

## 1. 데이터 — `tasks` 칸 3개(백필 없음)
- `reminder_minutes INT NULL` — 허용값 `1`(당일 아침)·`1440`·`2880`·`10080`. 그 밖은 400.
- `reminder_sent_at DATETIME NULL` — «이 설정 몫은 끝남».
- `reminder_set_by INT NULL` — 마지막으로 켠 사람.
- 발송 시각 = `wallToUtc(due_date, 9, tz) − reminder_minutes분`. `wallToUtc` 정본 `dev-backend/utils/wallClock.js`(일정 크론과 같이 씀) · 화면 `utils/timezones.wallToUtcMs`.
- 인덱스 `idx_tasks_reminder (reminder_minutes, reminder_sent_at, due_date)`. 운영 `scripts/migrate-task-reminder.js`(배포 슬롯, PM2 reload 앞).

## 2. 저장 규칙 — 한 곳 `services/taskReminder.applyOnSave` (Task 모델 beforeSave 훅)
- 마감일 또는 설정이 바뀐 저장에서만: 발송 시각 ≤ 지금이면 `reminder_sent_at = 지금`(늦게 쏘지 않음), 아니면 null.
  (일정은 updated_at 과 비교하지만 업무는 다른 편집으로도 바뀌어 쓰지 않는다.)
- 마감일 없이 켜면 400 · 마감일을 지우면 같은 저장에서 세 칸 null.
- 훅이라 마감일이 바뀌는 모든 길(상세 저장·일정 옮기기·반복 회차·복사)이 같은 판정을 탄다. 묶음 `Task.update(…, {where})` 는 훅을 안 타므로 마감일·알림을 묶음으로 바꾸는 새 코드는 행 단위로 저장한다.

## 3. 권한
`FIELD_RULES.reminder_minutes = !고객 ∧ (담당자 ∨ 작성자 ∨ owner/admin)` — 마감일과 같은 집합에서 고객만 뺌. 이력(TaskStatusHistory)·알림 없음.

## 4. 받는 사람
발송 때의 `담당자 ∪ 켠 사람`. `filterWorkspaceMemberIds`(해제·Cue 제외, 고객은 멤버 행이 없어 빠짐) → 각자 `canAccessTask` 다시. 요청자·컨펌자·참조·함께 하는 사람은 받지 않는다(원하면 본인이 켜서 «켠 사람» 이 된다).

## 5. 기본값 — 없음. 긴급·마일스톤 자동 켜기 없음.

## 6. 크론 `services/taskReminderCron.js` (5분)
- 후보: 켜짐 ∧ `reminder_sent_at IS NULL` ∧ 마감일 어제~8일 뒤 · `workspaceAlive.filterAliveRows` · 500건.
- 완료·취소·승인완료·확인 중 = 건너뛰고 표시 안 함(다시 열리면 그때 보냄).
- 마감일이 끝났으면 보내지 않고 닫음. 서버가 멈춰 놓친 것은 마감일 안이면 늦게라도.
- 선점 `UPDATE … SET reminder_sent_at=? WHERE id=? AND reminder_sent_at IS NULL` 1행일 때만 발송(updated_at 불변). 받는 사람 0명이어도 닫음.

## 7. 알림
종류 `'task'`(업무 알림 설정의 종·푸시·메일 채널을 그대로 탐 — 메일도 나간다 · 업무 알림을 끄면 같이 꺼짐 · ENUM 추가 없음) · `bypassQuiet:'reminder'`(근무시간 밖에도 — 일정 알림과 같다).
제목 `Q Task · 오늘 마감 / 내일 마감 / N일 뒤 마감 · "제목"`(`notifyTitle` task_due_today·tomorrow·in_days) · 본문 «마감 12월 21일 (월) · 프로젝트명(없으면 워크스페이스명)» · 링크 `/tasks?task=id` · tag `task-reminder-<id>-<마감일>`.
제목 노출은 기존 `task_due_changed` 와 같은 길(기밀 업무 새 규칙 없음).

## 8. 아침 요약과 겹침 — 억제 안 함(요약은 숫자, 이건 직접 켠 그 업무 이름).

## 9. 반복·복사
회차가 `reminder_minutes`·`reminder_set_by` 를 물려받고 몫은 훅이 그 회차 마감일로. 시리즈 범위 수정은 중요도와 같은 목록(`SERIES_CONTENT_FIELDS` ↔ 화면 `TASK_SERIES_FIELDS`) — 다른 회차는 한 행씩 저장해 훅을 탄다. 복사는 마감일을 복사하므로 설정도, 켠 사람 = 복사한 사람.

## 10. 화면
업무 상세 «기간» 바로 다음 «마감 알림» 셀렉트(`components/QTask/TaskReminderField`) + 새 업무 폼(멤버 이상).
옵션 «당일 아침 (오전 9시) / 1일 전 / 2일 전 / 7일 전 (오전 9시) / 알림 없음» — 라벨은 `reminderOptions.reminderLabel(v, true)` 한 벌.
마감일 없으면 비활성 + «마감일을 먼저 정하세요» · 발송 시각이 지난 선택지 비활성 · 권한 없으면 읽기 전용 · 고객 화면·고객 응답엔 없음(`taskClientView.BLOCKED_FIELDS`).

## 11. AI 에이전트 — v1 제외(`create_task`·`update_task` 는 칸을 받지 않는다 — strict 스키마).

## 13. 회귀
`node dev-backend/scripts/check-task-reminder.js` — 실 HTTP + 크론 now 주입 30항목(저장·권한·400 · 발송 1회 · 저장 때 지난 시각 · 마감 변경 · 완료/다시 열기/마감 지남 · 비멤버 · 알림 끔 · 시간대 · 회차 · 동시 실행 · 만들 때).
양성 대조 2: 저장 판정 우회 → 즉시 발송(검사 안에 있음) · 선점 조건 `IS NULL` 을 빼면 동시 3회 → 3건(손으로 확인, 2026-12-15).

## 완료 검증
Fable `/fable-검증` **PASS** (2026-12-15, 방 082af4b3) — 차단 0. 비차단: ① 고객의 업무 PUT·POST **응답**이 `serializeTaskForClient` 를 안 지나 BLOCKED_FIELDS(share_token 포함, 이번 칸 포함)가 실린다 — 이번 변경 전부터의 구멍, 따로 고칠 일 ② fields 좁힌 save 금지(규칙에 적음) ③ 입력 타입 좁힘(반영) ④ 크론 500건 상한 due_date ASC(지금 규모 무관) ⑤ 메일 채널도 탐(§7 에 적음).
