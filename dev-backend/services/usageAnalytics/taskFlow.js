// 사용 통계 — 메뉴별 사용량 탭의 «업무 흐름» (2026-12-22, Irene «빅 워크스페이스가 업무추가나 요청들이 들어와 있어?»)
//   tasks 표를 그때 센다(쌓는 표 없음). 건수만 — 제목·사람 이름·user_id 를 내보내지 않는다.
//   창 안 숫자(날짜 = 한국 시각, menuVolume 의 감사 기록 창과 같은 기준):
//     created   새로 생긴 업무
//     to_others 만든 사람이 아닌 사람에게 맡긴 업무(담당자 있음 ∧ 담당자 ≠ 만든 사람)
//     requests  요청으로 들어온 업무(요청자 있음 또는 출처가 내부 요청·대화에서 뽑음)
//     completed 창 안에 «최종 완료» 된 업무(completed_at)
//   지금 숫자(창과 무관): open_now 끝나지 않은 업무 · overdue_now 그중 마감 지남 · unacked_now 그중 요청을 담당자가 아직 확인 안 함
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { addDays } = require('./tz');

const CLOSED = ['completed', 'canceled'];

async function taskFlow({ ids, since, until, today }) {
  if (!ids || !ids.length) return null;
  const from = new Date(Date.parse(`${since}T00:00:00+09:00`));
  const to = new Date(Date.parse(`${addDays(until, 1)}T00:00:00+09:00`));
  const [w] = await sequelize.query(
    `SELECT
       SUM(created_at >= :from AND created_at < :to) created,
       SUM(created_at >= :from AND created_at < :to AND assignee_id IS NOT NULL AND assignee_id <> created_by) to_others,
       SUM(created_at >= :from AND created_at < :to AND (request_by_user_id IS NOT NULL OR source <> 'manual')) requests,
       SUM(completed_at >= :from AND completed_at < :to) completed,
       SUM(status IS NULL OR status NOT IN (:closed)) open_now,
       SUM((status IS NULL OR status NOT IN (:closed)) AND due_date IS NOT NULL AND due_date < :today) overdue_now,
       SUM((status IS NULL OR status NOT IN (:closed)) AND request_by_user_id IS NOT NULL AND request_by_user_id <> assignee_id AND request_ack_at IS NULL) unacked_now
     FROM tasks WHERE business_id IN (:ids)`,
    { replacements: { ids, from, to, today, closed: CLOSED }, type: QueryTypes.SELECT });
  const num = (v) => Number(v || 0);
  return {
    created: num(w.created), to_others: num(w.to_others), requests: num(w.requests), completed: num(w.completed),
    open_now: num(w.open_now), overdue_now: num(w.overdue_now), unacked_now: num(w.unacked_now),
  };
}

module.exports = { taskFlow };
