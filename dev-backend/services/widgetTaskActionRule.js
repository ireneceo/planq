// 아이폰 위젯 «완료 체크» 순수 판정 — DB 를 부르지 않는다(가드 widgetaction 이 화면 판정과 대조한다). 규칙 설명은 services/widgetTaskAction.js 머리말.
const { isUnackedRequestToMe } = require('./todayTaskSet');

/** 화면 popoutQuickAction.SUBMIT_FROM 과 같은 집합 */
const ACTIVE_FROM = ['not_started', 'waiting', 'in_progress', 'revision_requested'];

/** 이 업무를 처리하면 알림을 받을 사람들(나 제외) — 요청자 + 컨펌자 + 이어지는 업무 담당자. 참조자는 멤버만 될 수 있어 뺀다. */
function audienceOf(t, nextAssigneeIds = []) {
  return [t.request_by_user_id || t.created_by, ...(t.reviewers || []).map((r) => r.user_id), ...nextAssigneeIds]
    .filter(Boolean).map(Number).filter((id) => id !== Number(t.assignee_id));
}

/**
 * @param t      업무(plain) — reviewers: [{user_id, is_client}] 필수
 * @param myId   누르는 사람
 * @param ctx    { insideIds:Set<number>, nextAssigneeIds:number[] }
 */
function actionOf(t, myId, { insideIds, nextAssigneeIds = [] }) {
  if (!Array.isArray(t.reviewers)) return null;   // 컨펌자를 안 실은 행은 판정하지 않는다(완료로 새지 않게)
  if (Number(t.assignee_id) !== Number(myId)) return null;
  if (t.security_level && t.security_level !== 'general') return null;
  if (!ACTIVE_FROM.includes(t.status)) return null;
  if (isUnackedRequestToMe(t, Number(myId)) && t.source !== 'manual') return null;   // 화면 rowAckPending
  if (t.reviewers.some((r) => r.is_client)) return null;
  if (audienceOf(t, nextAssigneeIds).some((id) => !insideIds.has(id))) return null;
  return t.reviewers.length === 0 ? 'complete' : 'submit';
}

module.exports = { actionOf, audienceOf, ACTIVE_FROM };
