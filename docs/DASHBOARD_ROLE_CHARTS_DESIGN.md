# 역할별 대시보드 그래프 (2026-12-22 · Fable 설계 · 방 57afc28c)

Irene: «대시보드 좀 역할별로 업데이트 좀 해줘. 그래프들 필요한 것도 좀 추가하고»

| 역할 | 보는 곳 | 그래프 |
|---|---|---|
| 모두 | `/dashboard` 개인 | A 주간 완료 업무(8주 막대) · B «이번 주 내 업무» 띠(완료·남음·지연) |
| 대표·관리자 | 개인 보기의 회사 현황 카드 | C 최근 6개월 수금 |
| 대표·관리자 | 회사 보기 | A′ 회사 주간 완료 · 부서별(부서가 있을 때만) · D 사람별 업무량 |
| 부서원·부서장 | 내 부서 보기 | A′ 부서 주간 완료 · D 사람별 업무량 |
| 플랫폼 관리자 | `/admin/dashboard` | E 최근 6개월 결제 완료 수익 |
| 고객 | `/home` | 없음 — 뜻있는 시계열이 없다. 넣으려면 «내 프로젝트 진행» 을 따로 설계 |

## 숫자 정의 — 불변식이 곧 검사
- **A/A′** `GET /api/org/:biz/overview` 의 `weekly[8]`. 담당자 ∈ 그 범위 ∧ `status=completed`, 워크스페이스 시간대 월요일 0시 경계(그 주의 시차). `weekly[7].done === doneThisWeek`. 주간 결산(사람이 «확정» 해야 생김)은 쓰지 않는다.
- **B** 화면 계산. 내 담당 ∧ 취소 아님. 지연 = 완료 아님 ∧ 마감 < 오늘. 남음+지연 = 카드 머리 숫자.
- **C** `dashboard-kpis` 의 `trend[6]`(새 주소 없음) ← `stats.monthlyRevenueSeries` 한 벌. `trend[5] === revenue.value` · `trend[4] === revenue.prev`. 홈 통화 순액만, 외화가 있으면 `trend_has_foreign`. 통계 개요 12개월 추이도 이 함수를 쓴다 — 옛 식은 말일 0시까지만 세어 **말일 낮 수금을 빠뜨렸다**.
- **D** `byMember.active/overdue`. 합계(진행 중 등)는 Cue 담당분을 포함하고 `members` 수만 사람. Cue 는 목록 맨 끝. 줄을 누르면 `/tasks/workspace?assignee=<id>`.
- **E** `/api/admin/overview` 의 `revenue_trend[6]`. `month_paid` 와 같은 술어, `[5].paid === month_paid`.

## 지킬 것
- recharts 는 `components/Dashboard/DashboardCharts.tsx` 만 부르고, 그 파일은 `DashboardChartSlot` 이 늦게 부른다(로그인 첫 화면 무게). 자리 높이는 먼저 잡는다.
- 자료가 없으면 0 막대가 아니라 안내 한 줄, 못 읽으면 못 읽었다고 말한다.
- 회사 돈은 대표·관리자 화면만(멤버 화면은 `dashboard-kpis` 를 부르지도 않는다).
- 달 경계는 서버 시간(UTC) 그대로 — 통계·PDF·관리자 수익이 함께 바뀌는 결정이라 이번에 건드리지 않았다.

검사: `scripts/e2e/canary-dashboard-upgrade.js`(3폭 × 대표/멤버/플랫폼 관리자).
