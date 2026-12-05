// 주간 업무 집합 — **정본 단일 원천** (Fable 설계 게이트 2026-07-31, 피드백 #223)
//
// 왜 이 파일이 생겼나:
//   "이번 주 내 업무" 의 정의가 세 곳에 따로 적혀 있었다 —
//     ① routes/tasks.js `/my-week` (WORK_FLOW §5 정본, QTaskPage weekSet 과 미러)
//     ② services/weeklyReviewSnapshot.js buildSnapshot (개인 주간보고)
//     ③ services/reportUnitSnapshot.js buildMemberSnapshot (실제 화면인 보고서)
//   ②는 "날짜가 하나도 없는 미완료 업무는 무조건 포함" 이라는 catch-all 을 갖고 있어,
//   **오늘 만든 날짜 없는 업무가 모든 과거 주 보고서에 소급 포함**됐다(운영 실측: 한 사용자의
//   25건 전부가 주 종료 후 생성분). ③은 아예 주 스코프가 없어 그 사용자의 **전체 업무**를 넘겼다.
//   task_daily_progress 행은 업무별 *일생 누적치*라, 스코프가 없으면 Σ 가 포트폴리오 총합(~200h)이 되어
//   주간 진척(수 h)이 y축에 묻힌다 — 그게 #223 "진척 그래프가 제대로 표시되지 않음" 의 실체다.
//   (같은 병리를 routes/tasks.js:1855 가 한 번 잡았었다: "안 좁히면 전체 업무를 합산해 153h 로 박힌다".
//    /daily-progress 만 고쳐졌고 보고서 빌더는 그 교훈을 못 받았다.)
//
// 규칙은 §5 하나로 통일한다. 사본을 늘리지 말고 여기서 조립해 쓸 것.
const { Op, literal } = require('sequelize');

/**
 * 담당자 관점 "그 주 무대에 오르는 업무" where 조각.
 *
 *   완료/취소 — completed_at 이 그 주
 *   미착수    — 계획 주간 · 그 주 마감 · 지연(마감 지남) · 시작~마감 기간이 그 주와 겹침 · 마감 없이 그 주 시작.
 *               **날짜 없거나 시작만 지난 마감 없는 backlog 는 제외**(flood 차단)
 *   착수한 것 — in_progress·reviewing·revision_requested·external_review 는 날짜 무관
 *   진행대기  — waiting 은 날짜 무관, 단 «미래 전용»(notFutureOnly)이면 제외 (2026-11-17)
 *               (on_hold 는 의도적 제외 — 보류는 이번 주 무대에서 퇴장)
 *
 * @param uid    사용자 id (정수 강제 — literal 삽입 전 인젝션 차단)
 * @param monday 'YYYY-MM-DD'
 * @param sunday 'YYYY-MM-DD'
 * @param opts.createdBefore  이 시각까지 존재했던 업무만 (과거 주 재구성 시 phantom 봉쇄).
 *                            지나간 주를 뒤늦게 스냅샷할 때 필수 — 없으면 오늘 만든 업무가 섞인다.
 */
// ★ 2026-08-24 — `completed_at` 은 **서버(UTC) 시각**으로 저장되는데 주간 경계(monday~sunday)는
//   **워크스페이스 tz** 로 계산된다. 두 축을 그대로 비교하면 KST 00:00~09:00 에 완료한 업무가
//   UTC 로는 전날이라 **한 주 밀려 사라진다**.
//   운영 실측(2026-08-24): 사용자가 방금 완료한 #123·#220·#121 의 completed_at 이 UTC 8/23 이라
//   이번 주(8/24~8/30) 집합에서 빠졌다 — "완료한 게 안 나온다" 의 정체.
//   → 비교 시 completed_at 을 워크스페이스 tz 로 환산한다. tzOffset 미지정이면 옛 동작 유지(무해).
function completedInWeek(monday, sunday, tzOffset) {
  if (!tzOffset) return { completed_at: { [Op.between]: [`${monday} 00:00:00`, `${sunday} 23:59:59`] } };
  const off = String(tzOffset).replace(/'/g, '');   // '+09:00' 형태만 허용(인젝션 차단)
  if (!/^[+-]\d{2}:\d{2}$/.test(off)) return { completed_at: { [Op.between]: [`${monday} 00:00:00`, `${sunday} 23:59:59`] } };
  return {
    [Op.and]: literal(
      `DATE(CONVERT_TZ(\`completed_at\`, '+00:00', '${off}')) BETWEEN '${monday}' AND '${sunday}'`,
    ),
  };
}

/**
 * «미래 전용» 이 아닌 업무 — 그 주에 계획됐거나, 시작일이 그 주 끝 이전이거나, 시작일 없이 마감이 그 주 끝 이전(또는 날짜 없음).
 * 미래 전용 = planned_week_start ≠ 그 주 ∧ (start_date > 일요일 ∨ (start_date 없음 ∧ due_date > 일요일)).
 * waiting·미확인 요청 두 갈래만 쓴다. 프론트 미러 `utils/todayTaskSet.isFutureOnly` — 한쪽만 바꾸지 말 것.
 */
function notFutureOnly(monday, sunday) {
  return {
    [Op.or]: [
      { planned_week_start: monday },
      { start_date: { [Op.lte]: sunday } },
      { start_date: null, [Op.or]: [{ due_date: null }, { due_date: { [Op.lte]: sunday } }] },
    ],
  };
}

/** 담당자가 «이번 주» 로 보는 날짜·상태 규칙 — 담당자 갈래와 함께 하는 사람 갈래가 **같이 쓴다**(사본 금지, 2026-12-05 설계 2.3) */
function weekStageOr(monday, sunday, opts = {}) {
  return [
      {
        status: { [Op.in]: ['completed', 'canceled'] },
        ...completedInWeek(monday, sunday, opts.tzOffset),
      },
      {
        status: 'not_started',
        [Op.or]: [
          { planned_week_start: monday },
          { due_date: { [Op.between]: [monday, sunday] } },
          // ★ 지연(마감 지난 미착수)도 포함 — Irene 2026-07-05.
          //   null 마감은 NULL 비교로 자동 제외 (backlog flood 차단 유지)
          { due_date: { [Op.lt]: monday } },
          // ★ 2026-10-29 Irene «시작되는 일이면 리스트업은 그래야» (Fable 설계 GO-WITH-CHANGES) —
          //   시작일~마감일 기간이 이 주와 겹치면 포함(마감 다음 주라도). 마감 없는 것은 이 주 시작일 때만
          //   (시작만 과거인 마감 없는 미착수는 제외 유지 — flood 차단).
          { start_date: { [Op.lte]: sunday }, due_date: { [Op.gte]: monday } },
          { due_date: null, start_date: { [Op.between]: [monday, sunday] } },
        ],
      },
      // #206 external_review 는 이번 주에 남긴다 (외부를 채근할 책임이 담당자에게 있다).
      // ★ 2026-09-12 done_feedback(승인완료·마무리 대기)도 남긴다 — 컨펌은 끝났지만 **닫는 것은
      //   담당자**다. 빼면 "확인필요에는 뜨는데 이번 주 목록에서는 사라진" 상태가 되는데,
      //   그건 외부컨펌 때 Irene 이 신고한 것과 같은 모양이다(2026-09-11 services/reviewStage 참조).
      { status: { [Op.in]: ['in_progress', 'reviewing', 'revision_requested', 'external_review', 'done_feedback'] } },
      // ★ 2026-11-17 waiting(진행대기 — 요청을 «확인» 하면 not_started 가 여기로 온다)은 **날짜가 전부 다음 주 이후면 뺀다**.
      //   옛: 착수한 것과 같이 날짜 무관이라, 1월 일을 확인하는 순간 1월까지 매주 이번 주 목록에 남았다
      //   (Irene «기간에 맞지 않게 … 1월 달건데 리스트에 다 나와» · Fable decision B). 날짜 없는 것·이번 주·지연은 그대로 남는다.
      { status: 'waiting', ...notFutureOnly(monday, sunday) },
  ];
}

function myAssignedWeekWhere(uid, monday, sunday, opts = {}) {
  const branch = { assignee_id: Number(uid), [Op.or]: weekStageOr(monday, sunday, opts) };
  if (opts.createdBefore) branch.created_at = { [Op.lte]: opts.createdBefore };
  return branch;
}

/**
 * 내가 «함께 하는 사람» 인 업무 — 담당자와 같은 날짜·상태 규칙(weekStageOr).
 * ★ 목록(myWeekWhere)에만 든다. 집계(myAssignedWeekWhere → 가용시간·주간보고·today_review)는 대표 담당만(v1).
 *   프론트 미러: QTaskPage inWeekCanonical · utils/todayTaskSet.inTodaySet — 한쪽만 바꾸지 말 것.
 */
function myCollabWeekWhere(uid, monday, sunday, opts = {}) {
  const id = Number(uid);
  const branch = {
    id: { [Op.in]: literal(`(SELECT task_id FROM task_watchers WHERE user_id = ${id} AND role = 'collaborator')`) },
    [Op.or]: weekStageOr(monday, sunday, opts),
  };
  if (opts.createdBefore) branch.created_at = { [Op.lte]: opts.createdBefore };
  return branch;
}

/**
 * 나에게 온 **미확인 업무요청** — 확인필요 ① 버킷(routes/dashboard.js unconfirmed)·urgentTaskNotify.isUnackedRequest 와 같은 술어.
 * ★ 2026-11-14 Irene «업무요청 들어온 건 바로 오늘 업무리스트에도 … 오늘 업무로 가정해서 확인은 먼저 하게» (Fable 설계 GO-WITH-CHANGES):
 *   날짜 무관 이번 주 **목록**(myWeekWhere)에 든다. myAssignedWeekWhere(주간보고 빌더·today_review)에는 넣지 않는다 —
 *   그래프·가용시간·보고서는 주간 기준 유지. 확인(ack)하면 빠지고 그 뒤는 위 날짜 규칙.
 */
function unackedRequestWhere(uid, monday, sunday) {
  const id = Number(uid);
  const { UNACKED_STATUSES } = require('./urgentTaskNotify');
  // ★ 2026-11-17 — 날짜가 전부 다음 주 이후인 요청은 이번 주 목록에 넣지 않는다(Fable decision B).
  //   확인은 확인필요 ① 버킷·알림이 받는다(그쪽 술어는 그대로). monday/sunday 없이 부르면 옛 동작(날짜 무관).
  const and = [{ request_by_user_id: { [Op.ne]: id } }, { request_by_user_id: { [Op.not]: null } }];
  if (monday && sunday) and.push(notFutureOnly(monday, sunday));
  return {
    assignee_id: id,
    [Op.and]: and,
    request_ack_at: null,
    status: { [Op.in]: UNACKED_STATUSES },
  };
}

/**
 * `/my-week` 풀셋 — 담당자 분기 + 내가 pending 컨펌자인 활성 업무 + 내가 관여한 그 주 완료.
 * QTaskPage 의 weekSet memo 와 **미러**다. 한쪽만 고치면 두 화면의 우선순위 번호가 갈린다
 * (2026-07-28 실사고: reviewer·관여완료 분기 누락으로 팝아웃 번호가 메인과 어긋남).
 */
function myWeekWhere(uid, businessId, monday, sunday, opts = {}) {
  const id = Number(uid);
  return {
    business_id: businessId,
    [Op.or]: [
      myAssignedWeekWhere(id, monday, sunday, opts),
      // 내가 함께 하는 사람인 업무 — 담당자와 같은 날짜 규칙(2026-12-05)
      myCollabWeekWhere(id, monday, sunday, opts),
      // 미확인 받은 요청 — 날짜 무관, 단 날짜가 전부 다음 주 이후면 제외 (위 unackedRequestWhere 머리말). 프론트 QTaskPage inWeekCanonical 미러.
      unackedRequestWhere(id, monday, sunday),
      // 내가 pending 컨펌자인 활성 업무 — 날짜 무관 (메인 filtered 의 myRev pending 분기 미러).
      //   담당자가 아니어도 "내가 행동해야 하는 것"이라 이번 주 무대에 오른다.
      //   ★ 2026-09-11 — 컨펌 단계에서 외부컨펌으로 넘어간 업무도 남긴다(services/reviewStage). 컨펌자가 외부컨펌을
      //     누르는 순간 자기 목록에서 사라졌다(운영 task 352). 외부컨펌은 단계 표시이지 리스트업 조건이 아니다.
      {
        [Op.and]: [require('./reviewStage').stageWhere()],
        id: { [Op.in]: literal(`(SELECT task_id FROM task_reviewers WHERE user_id = ${id} AND state = 'pending')`) },
      },
      // 운영 #375 — "내가 외부컨펌 누르면 그냥 업무리스트에 있어야 해. …컨펌 완료시점을 관리하는
      //   것이 나니까." 외부컨펌은 활성 상태 어디서든 걸 수 있고, 거는 사람은 담당자만이 아니다
      //   (canChangeStatus = 담당자·작성자·owner·admin). 그런데 잔류 규칙이 **담당자 분기에만**
      //   있어서, 의뢰자가 자기가 건 외부컨펌을 자기 주간에서 잃었다.
      //   → 의뢰자/작성자에게도 남긴다. 날짜 무관 — 외부 답을 채근할 책임에 마감일이 없다.
      //   ※ on_hold 는 넣지 않는다(보류는 이번 주 무대에서 퇴장 — 위 담당자 분기와 같은 규칙).
      //   ※ 집계(mine)는 여전히 assignee_id 기준이라 가용시간·진척 그래프는 불변이다.
      {
        status: 'external_review',
        [Op.or]: [{ request_by_user_id: id }, { created_by: id }],
      },
      // 내가 관여한 이번 주 완료 — 의뢰자/작성자/리뷰어(state 무관). 메인의 involved 분기 미러.
      {
        status: { [Op.in]: ['completed', 'canceled'] },
        ...completedInWeek(monday, sunday, opts.tzOffset),
        [Op.or]: [
          { request_by_user_id: id },
          { created_by: id },
          { id: { [Op.in]: literal(`(SELECT task_id FROM task_reviewers WHERE user_id = ${id})`) } },
        ],
      },
    ],
  };
}

module.exports = { myAssignedWeekWhere, myCollabWeekWhere, weekStageOr, myWeekWhere, completedInWeek, unackedRequestWhere, notFutureOnly };
