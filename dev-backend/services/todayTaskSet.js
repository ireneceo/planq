// «오늘 내 업무» 판정 — 서버 미러 (2026-12-08 아이폰 위젯 · docs/IOS_WIDGET_DESIGN.md · Fable 설계 A안).
//
// ★ 정본은 화면 쪽 `dev-frontend/src/utils/todayTaskSet.ts` 의 inTodaySet·isUnackedRequestToMe·completedDateLocal 이다.
//   이 파일은 **줄 단위로 그대로 옮긴 것**이다 — 위젯 숫자가 앱 «오늘» 탭과 갈라지면 사용자는 둘 다 못 믿는다(배지 계약과 같은 이유).
//   한쪽만 고치면 `node scripts/guard-invariants.js --category=todayparity` 가 빨개진다
//   (같은 픽스처 scripts/fixtures/today-task-set.json 을 두 함수에 넣고 결과를 비교한다).
//
// 호출측이 먼저 주간 정본 집합(services/weekTaskSet.myWeekWhere)으로 고른 뒤 이 필터를 건다 — 오늘 ⊆ 이번 주.

/** 확인필요 ① 과 같은 상태 집합 (services/urgentTaskNotify.UNACKED_STATUSES) */
const UNACKED_REQUEST_STATUSES = ['not_started', 'waiting', 'in_progress'];

/** 나에게 온, 아직 확인하지 않은 업무요청인가 — 확인필요 ① 버킷과 같은 술어. */
function isUnackedRequestToMe(t, myId) {
  if (!myId || t.assignee_id !== myId) return false;
  if (t.request_by_user_id == null || t.request_by_user_id === myId) return false;
  if (t.request_ack_at) return false;
  return UNACKED_REQUEST_STATUSES.includes(t.status);
}

/** 완료 시각을 워크스페이스 로컬 날짜로 (UTC 저장값의 slice(0,10) 금지 — KST 오전 9시 전 완료가 전날로 간다) */
function completedDateLocal(completedAt, tz) {
  if (!completedAt) return '';
  const d = new Date(completedAt);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

const dateStr = (v) => {
  if (!v) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};

/**
 * 오늘 해야 하는 일인가 — 화면 inTodaySet 과 같은 규칙·같은 순서.
 * @param t           업무(plain object — reviewers: [{user_id, state}])
 * @param today       'YYYY-MM-DD' 워크스페이스 기준 오늘
 * @param myId        나
 * @param tz          워크스페이스 시간대
 * @param includeDone 오늘 완료한 업무를 포함할지 (위젯은 false)
 */
function inTodaySet(t, today, myId, tz, includeDone) {
  const isDone = t.status === 'completed' || t.status === 'canceled';
  if (isDone) {
    if (!includeDone) return false;
    return completedDateLocal(t.completed_at, tz) === today;
  }

  // ⓪ 미확인 받은 요청 — 날짜와 무관하게 오늘 먼저 확인할 일
  if (isUnackedRequestToMe(t, myId)) return true;

  const due = dateStr(t.due_date);
  const start = dateStr(t.start_date);

  // ⑦ 내가 지금 해야 하는 컨펌
  const myRev = (t.reviewers || []).find((rv) => rv.user_id === myId);
  if (myRev && myRev.state === 'pending' && (t.status === 'reviewing' || t.status === 'revision_requested')) return true;

  // ① 지연
  if (due && due < today) return true;
  // ② 오늘 마감
  if (due && due === today) return true;
  // ③ 기간이 오늘을 낌
  if (start && due && start <= today && today <= due) return true;
  // ④ 시작일이 지난(오늘 포함) 마감 없는 일
  if (start && !due && start <= today) return true;
  // ⑤ 날짜가 없어도 지금 손에 잡고 있는 일
  if (!due && !start && (t.status === 'in_progress' || t.status === 'revision_requested')) return true;

  // ⑥ 남을 기다리는 중(reviewing·waiting·external_review 등)이면서 날짜 조건을 못 넘긴 것은 제외
  return false;
}

module.exports = { inTodaySet, isUnackedRequestToMe, completedDateLocal, UNACKED_REQUEST_STATUSES };
